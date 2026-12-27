(function (root, document) {
  'use strict';

  var OffPrint = root.OffPrint;
  var token = OffPrint._boot.viewerToken;
  var site = OffPrint._site;
  var html = document.documentElement;
  var routePrefix = '#offprint-page=';
  var channel = 'offprint-viewer';
  var drawerQuery = '(max-width: 860px), (any-hover: none)';

  function documentURL(href) {
    var url = new URL(href);
    url.hash = '';
    return url.href;
  }

  function siteURL(href) {
    if (typeof href !== 'string') return;
    try {
      var url = new URL(href);
      if (!['file:', 'https:', 'http:'].includes(url.protocol) || url.origin !== new URL(OffPrint._page).origin) return;
      if (site.order.some(function (page) { return OffPrint._pageKey(page.href) === OffPrint._pageKey(url.href); })) return url;
    } catch (error) { /* Invalid links keep their native behavior. */ }
  }

  function clickedLink(event) {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    var link = event.target.closest?.('a[href]');
    if (link && (!link.target || link.target === '_self') && !link.hasAttribute('download')) return link;
  }

  function send(target, origin, key, action, value) {
    target.postMessage({ channel: channel, token: key, action: action, value: value },
      origin === 'null' || origin === 'file://' ? '*' : origin);
  }

  function message(event, source, origin, key) {
    var local = origin === 'null' || origin === 'file://';
    return event.source === source && (event.origin === origin || local && ['null', 'file://'].includes(event.origin)) &&
      event.data?.channel === channel && event.data.token === key;
  }

  if (token) {
    var sections = [];
    var navigationListener;
    // The parent must be able to send to an opaque file document. The source window and per-frame token also match.
    var origin = new URL(OffPrint._page).origin;
    function tell(action, value) { send(root.parent, origin, token, action, value); }

    document.addEventListener('click', function (event) {
      var link = clickedLink(event);
      if (!link) return;
      var url = siteURL(link.href);
      if (url && documentURL(url.href) !== documentURL(root.location.href)) {
        var here = new URL(root.location.href);
        here.searchParams.delete('offprint-viewer');
        if (documentURL(url.href) === documentURL(here.href)) {
          event.preventDefault();
          root.location.hash = url.hash;
        } else {
          event.preventDefault();
          tell('navigate', url.href);
        }
      } else if (!url && /^(?:https?|file):/.test(link.href)) {
        link.target = '_top';
        setTimeout(function () { link.removeAttribute('target'); }, 0);
      }
    });
    root.addEventListener('message', function (event) {
      if (!message(event, root.parent, origin, token)) return;
      if (event.data.action === 'navigation') {
        var state = event.data.value;
        if (state && ['drawer', 'shown', 'hidden', 'auto'].includes(state.mode) && typeof state.open === 'boolean') {
          navigationListener?.(state);
        }
      } else if (event.data.action === 'fragment') {
        var fragment = event.data.value;
        if (typeof fragment !== 'string' || fragment && !fragment.startsWith('#')) return;
        if (!fragment && !root.location.hash) root.scrollTo(0, 0);
        else root.location.replace(fragment || '#');
      }
    });
    var edge;
    document.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch') return;
      var near = event.clientX <= 8;
      if (near === edge) return;
      edge = near;
      tell('pointer', near);
    }, { passive: true });
    html.addEventListener('pointerleave', function () { edge = undefined; });
    OffPrint._viewer = {
      mountPage: function (headings) {
        sections = headings.map(function (heading) { return { level: 1, id: heading.id, title: heading.text }; });
      },
      navigate: function (href) {
        var url = siteURL(href);
        if (!url) return false;
        tell('navigate', url.href);
        return true;
      },
      toggleNavigation: function () { tell('toggle-navigation'); },
      onNavigation: function (fn) { navigationListener = fn; }
    };
    OffPrint.ready(function () {
      OffPrint._theme?.subscribe(function (next) { tell('theme', next.mode); });
      tell('ready', {
        title: document.title, sections: sections, theme: html.getAttribute('data-op-theme'),
        controls: !!navigationListener
      });
    });
    return;
  }

  OffPrint._viewer = {
    mountHost: function (sidebar, selectPage) {
      if (!root.history?.pushState || !root.location.assign) return;
      var home = new URL(OffPrint._page);
      if (home.hash.startsWith(routePrefix)) home.hash = '';
      var homeTitle = document.title;
      var active;
      var pending;
      var serial = 0;
      var viewport = root.matchMedia(drawerQuery);
      var drawer = OffPrint._navigation.drawer;
      var navMode;
      var navOpen;

      function syncNavigation() {
        if (!active) return;
        var narrow = viewport.matches;
        var open = narrow ? drawer.isOpen() : navOpen;
        html.classList.toggle('op-nav-hidden', !open && !narrow);
        sidebar.inert = !narrow && !open;
        send(active.frame.contentWindow, active.url.origin, active.token, 'navigation', {
          mode: narrow ? 'drawer' : navMode, open: open
        });
      }

      function theme(mode) {
        if (mode === 'light' || mode === 'dark') html.setAttribute('data-op-theme', mode);
      }

      function toggleNavigation() {
        if (viewport.matches) {
          drawer.toggle();
        } else {
          navMode = { shown: 'hidden', hidden: 'auto', auto: 'shown' }[navMode];
          navOpen = navMode === 'shown';
          OffPrint._controls?.setNavMode(navMode);
          syncNavigation();
          if (!navOpen && sidebar.contains(document.activeElement)) active.frame.focus();
        }
      }
      OffPrint._viewer.toggleFromHost = function () {
        if (!active) return false;
        toggleNavigation();
        return true;
      };

      function cancelPending() {
        if (!pending) return;
        clearTimeout(pending.timeout);
        pending.frame.remove();
        pending = null;
      }

      function record(url) {
        var hash = routePrefix + encodeURIComponent(url.href);
        if (root.location.hash !== hash) root.history.pushState(null, '', hash);
      }

      function showHome() {
        cancelPending();
        active?.frame.remove();
        active = null;
        html.removeAttribute('data-op-viewer-active');
        html.removeAttribute('data-op-viewer-controls');
        drawer._refresh();
        var mode = OffPrint._controls?.snapshot().navMode;
        if (mode) OffPrint._controls.setNavMode(mode);
        theme(OffPrint._theme?.current());
        document.title = homeTitle;
        selectPage(home.href);
      }

      function showPage(url, push, focus) {
        if (active && documentURL(active.url.href) === documentURL(url.href)) {
          cancelPending();
          if (push) record(url);
          if (active.url.hash !== url.hash) {
            send(active.frame.contentWindow, active.url.origin, active.token, 'fragment', url.hash);
            active.url = url;
          }
          return;
        }
        if (pending?.url.href === url.href) return;
        cancelPending();
        var frame = document.createElement('iframe');
        var key = Date.now().toString(36) + '-' + (++serial).toString(36);
        var src = new URL(url);
        src.searchParams.set('offprint-viewer', key);
        frame.className = 'op-site-viewer';
        frame.title = 'Loading page';
        frame.inert = true;
        frame.allowFullscreen = true;
        frame.src = src.href;
        var next = pending = { url: url, frame: frame, token: key, push: push, focus: focus };
        function fallback() {
          if (pending !== next) return;
          cancelPending();
          root.location.assign(url.href);
        }
        frame.addEventListener('error', fallback, { once: true });
        frame.addEventListener('load', function () {
          next.loaded = true;
          commit(next);
        }, { once: true });
        next.timeout = setTimeout(fallback, 20000);
        document.body.appendChild(frame);
      }

      function commit(next) {
        if (pending !== next || !next.loaded || !next.ready) return;
        if (next.push) {
          try { record(next.url); }
          catch (error) {
            cancelPending();
            root.location.assign(next.url.href);
            return;
          }
        }
        clearTimeout(next.timeout);
        pending = null;
        var previous = active;
        active = next;
        if (!previous) {
          navMode = OffPrint._controls?.snapshot().navMode || 'shown';
          navOpen = drawer.isOpen() || !html.classList.contains('op-nav-hidden');
          html.setAttribute('data-op-viewer-active', '');
          drawer._refresh();
        }
        theme(next.ready.theme);
        html.toggleAttribute('data-op-viewer-controls', next.ready.controls);
        document.title = next.frame.title = next.ready.title || homeTitle;
        selectPage(next.url.href, next.ready.sections);
        syncNavigation();
        next.frame.setAttribute('data-op-current', '');
        next.frame.inert = false;
        previous?.frame.remove();
        if (next.focus) next.frame.focus();
      }

      function followHistory() {
        var hash = root.location.hash;
        if (hash.startsWith(routePrefix)) {
          try {
            var url = siteURL(decodeURIComponent(hash.slice(routePrefix.length)));
            if (url) { showPage(url, false, false); return; }
          } catch (error) { /* Treat invalid routes as the original page. */ }
        }
        if (active || pending) showHome();
      }

      document.addEventListener('click', function (event) {
        var link = clickedLink(event);
        if (!link?.closest('.op-sidebar, .op-pager, .op-controls-pager')) return;
        var url = siteURL(link.href);
        if (!url || !active && !pending && documentURL(url.href) === documentURL(home.href)) return;
        event.preventDefault();
        showPage(url, true, false);
      }, true);
      root.addEventListener('message', function (event) {
        if (pending && message(event, pending.frame.contentWindow, pending.url.origin, pending.token) &&
            event.data.action === 'ready') {
          var data = event.data.value;
          if (typeof data?.title !== 'string' || !Array.isArray(data.sections)) return;
          pending.ready = { title: data.title, theme: data.theme, controls: data.controls === true, sections: data.sections.filter(function (section) {
            return section?.level === 1 && typeof section.id === 'string' && typeof section.title === 'string';
          }) };
          commit(pending);
        } else if (active && message(event, active.frame.contentWindow, active.url.origin, active.token)) {
          if (event.data.action === 'navigate') {
            var url = siteURL(event.data.value);
            if (url) showPage(url, true, true);
          } else if (event.data.action === 'toggle-navigation') {
            toggleNavigation();
          } else if (event.data.action === 'theme') {
            var mode = event.data.value;
            if (mode === 'light' || mode === 'dark') {
              if (OffPrint._theme) OffPrint._theme.set(mode);
              else theme(mode);
            }
          } else if (event.data.action === 'pointer' && navMode === 'auto' && !viewport.matches) {
            var open = !navOpen && event.data.value === true;
            if (open !== navOpen) {
              navOpen = open;
              syncNavigation();
            }
          }
        }
      });
      viewport.addEventListener('change', syncNavigation);
      drawer.subscribe?.(syncNavigation);
      root.addEventListener('popstate', followHistory);
      root.addEventListener('hashchange', followHistory);
      OffPrint.ready(followHistory);
    }
  };
})(window, document);
