// Figure PNG export: OffPrint.figure.toPNG(el, options) paints a copy of a figure onto a canvas without dependencies.
// A clone renders beside the figure under the chosen theme so its computed styles can be written inline. Fonts and
// images become data URLs, and the clone is drawn through an SVG foreignObject at the chosen scale.
(function (root) {
  'use strict';

  var OffPrint = root.OffPrint;
  if (!OffPrint) {
    if (typeof console !== 'undefined') console.warn('[offprint] figure-png.js needs core.js loaded before it.');
    return;
  }

  var XHTML = 'http://www.w3.org/1999/xhtml';
  var SVG = 'http://www.w3.org/2000/svg';
  var THEMES = ['current', 'light', 'dark'];
  var MAX_SIDE = 16384;
  var MAX_AREA = 16384 * 16384;
  // Interaction-only properties are not painted.
  var SKIP = new RegExp('^(?:--|transition|animation|cursor$|pointer-events$|will-change$|user-select$|' +
    '-webkit-user-select$|caret-color$|touch-action$|scroll-|overscroll-|view-transition)');
  // Written even when they match the defaults, because user-agent defaults for them can be relative.
  var ALWAYS = new Set(['display', 'position', 'font-size', 'font-weight', 'line-height', 'width', 'height',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom',
    'padding-left']);
  var DROP = 'script, noscript, template, iframe, frame, object, embed, portal, fencedframe, audio';
  var PAPER_PIPELINE = '.op-pipeline-ready[data-op-pipe-style="paper"]';
  var CSS_URL = /url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)"'\s]*))\s*\)/g;
  var SRC_ENTRY = /url\([^)]*\)(?:\s*format\([^)]*\))?(?:\s*tech\([^)]*\))?|local\([^)]*\)/g;
  var PSEUDOS = ['::before', '::after'];

  function failure(code, message, extra) {
    var error = new Error(message);
    error.code = code;
    if (extra) Object.keys(extra).forEach(function (key) { error[key] = extra[key]; });
    return error;
  }

  function unquote(value) {
    value = String(value).trim();
    return /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value;
  }

  // Lower-cased family names from a font-family list.
  function families(value) {
    return String(value || '').split(',').map(function (part) { return unquote(part).toLowerCase(); })
      .filter(Boolean);
  }

  // Inline declarations for one element: every paintable property, or, with a sample, only values that differ from
  // the default for the tag or from the parent, plus the properties whose defaults are relative.
  function declarations(style, sample, parent, skip) {
    var out = [];
    for (var i = 0; i < style.length; i++) {
      var name = style[i];
      if (SKIP.test(name) || (skip && skip(name))) continue;
      var value = style.getPropertyValue(name);
      if (sample && !ALWAYS.has(name) && value === sample.getPropertyValue(name) &&
          (!parent || value === parent.getPropertyValue(name))) continue;
      out.push(name + ':' + value);
    }
    return out.join(';');
  }

  // Computed defaults per tag, from elements in a closed shadow root that page styles cannot reach.
  function sampler(doc, view) {
    var host = doc.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('style', 'all:initial;position:fixed;left:-100000px;top:0;width:100px;height:100px;' +
      'overflow:hidden');
    var shadow = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'closed' }) : null;
    var svg = shadow && doc.createElementNS(SVG, 'svg');
    if (shadow) shadow.appendChild(svg);
    doc.body.appendChild(host);
    var cache = new Map();
    return {
      get: function (el) {
        if (!shadow) return null;
        var ns = el.namespaceURI || XHTML;
        var key = ns + ' ' + el.localName;
        if (!cache.has(key)) {
          var sample = doc.createElementNS(ns, el.localName);
          (ns === SVG && el.localName !== 'svg' ? svg : shadow).appendChild(sample);
          cache.set(key, view.getComputedStyle(sample));
        }
        return cache.get(key);
      },
      remove: function () { host.remove(); }
    };
  }

  function readData(blob, view) {
    return new Promise(function (resolve, reject) {
      var reader = new view.FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsDataURL(blob);
    });
  }

  async function fetchData(url, view) {
    if (/^data:/i.test(url)) return url;
    if (/^file:/i.test(url) || typeof view.fetch !== 'function') return null;
    try {
      var response = await view.fetch(url);
      return response.ok ? await readData(await response.blob(), view) : null;
    } catch (error) {
      return null;
    }
  }

  // Copies live state the clone does not carry: form values and canvas pixels.
  function carry(original, copy, doc) {
    var tag = original.localName;
    if (tag === 'input') {
      if (original.type === 'checkbox' || original.type === 'radio') copy.toggleAttribute('checked', original.checked);
      else copy.setAttribute('value', original.value);
    } else if (tag === 'textarea') copy.textContent = original.value;
    else if (tag === 'option') copy.toggleAttribute('selected', original.selected);
    else if (tag === 'canvas') {
      var img = doc.createElement('img');
      try { img.setAttribute('src', original.toDataURL('image/png')); } catch (error) { return copy; }
      img.setAttribute('class', copy.getAttribute('class') || '');
      img.setAttribute('style', (copy.getAttribute('style') || '') + ';width:' + original.offsetWidth + 'px;height:' +
        original.offsetHeight + 'px');
      copy.replaceWith(img);
      return img;
    }
    return copy;
  }

  // Each original element paired with its clone, minus content that cannot paint inside an image.
  function pair(el, live, doc) {
    var originals = [el].concat(Array.from(el.querySelectorAll('*')));
    var copies = [live].concat(Array.from(live.querySelectorAll('*')));
    var pairs = [];
    for (var i = 0; i < copies.length; i++) {
      if (!live.contains(copies[i])) continue;
      var copy = copies[i];
      var paper = copy.closest(PAPER_PIPELINE);
      if (i && (copy.matches(DROP) || paper && copy.parentElement === paper &&
          copy.matches('.op-pipe-toolbar, .op-detail-pane'))) {
        copy.remove();
        continue;
      }
      if (paper && live.contains(paper)) {
        if (copy === paper) copy.classList.remove('op-pipe-tracing');
        if (copy.matches('.op-pipe-block, .op-pipe-group, .op-pipe-op')) {
          copy.removeAttribute('aria-current');
          copy.removeAttribute('data-op-pipe-current');
        }
      }
      pairs.push({ original: originals[i], copy: carry(originals[i], copy, doc) });
    }
    return pairs;
  }

  function layoutWidth(el) {
    if (el.offsetWidth) return el.offsetWidth;
    var scale = OffPrint._presentation?.scaleFor?.(el) || 1;
    return el.getBoundingClientRect().width / scale;
  }

  function layoutHeight(el) {
    if (el.offsetHeight) return el.offsetHeight;
    var scale = OffPrint._presentation?.scaleFor?.(el) || 1;
    return el.getBoundingClientRect().height / scale;
  }

  function transparent(color) {
    return !color || color === 'transparent' || /^rgba\(.*,\s*0\)$/.test(color);
  }

  function place(live, width) {
    var set = function (name, value) { live.style.setProperty(name, value, 'important'); };
    set('position', 'fixed');
    set('left', '-100000px');
    set('top', '0px');
    set('width', width + 'px');
    ['max-width', 'max-height'].forEach(function (name) { set(name, 'none'); });
    set('height', 'auto');
    set('min-height', '0px');
    set('overflow', 'visible');
    set('margin', '0px');
    ['translate', 'transform', 'scale', 'filter'].forEach(function (name) { set(name, 'none'); });
    set('opacity', '1');
    set('visibility', 'visible');
  }

  function fitPipelines(live, width) {
    var views = Array.from(live.querySelectorAll('.op-pipe-scroll'));
    views.forEach(function (view) {
      view.removeAttribute('data-op-pipe-overflow');
      view.firstElementChild.style.zoom = '';
    });
    if (live.matches(PAPER_PIPELINE) && views.length === 1) {
      width += views[0].firstElementChild.offsetWidth - views[0].clientWidth;
      live.style.setProperty('width', width + 'px', 'important');
    }
    // A combined figure can have several viewports. Widen the capture until none pans.
    for (var i = 0; i < 5; i++) {
      var extra = views.reduce(function (max, view) {
        return Math.max(max, view.firstElementChild.offsetWidth - view.clientWidth);
      }, 0);
      if (!extra) break;
      width += extra;
      live.style.setProperty('width', width + 'px', 'important');
    }
    return width;
  }

  // Reads every computed style while the clone is in the page, then leaves the page untouched.
  function capture(pairs, live, view, samples) {
    var styles = new Map();
    pairs.forEach(function (item) { styles.set(item.copy, view.getComputedStyle(item.copy)); });
    var used = new Set();
    var hiddenSet = new Set();
    var entries = pairs.map(function (item, index) {
      var copy = item.copy;
      var style = styles.get(copy);
      var hidden = hiddenSet.has(copy.parentElement) ||
        copy.namespaceURI === XHTML && style.getPropertyValue('display') === 'none';
      if (hidden) hiddenSet.add(copy);
      if (!hidden) families(style.getPropertyValue('font-family')).forEach(function (name) { used.add(name); });
      var skip = copy.hasAttribute('d') ? function (name) { return name === 'd'; } : null;
      var entry = { copy: copy, original: item.original, hidden: hidden,
        text: hidden ? '' : declarations(style, index ? samples.get(copy) : null, styles.get(copy.parentElement), skip),
        pseudo: [] };
      if (!hidden && copy.namespaceURI === XHTML) PSEUDOS.forEach(function (name) {
        var pseudo = view.getComputedStyle(copy, name);
        var content = pseudo.getPropertyValue('content');
        if (!content || content === 'none' || content === 'normal') return;
        families(pseudo.getPropertyValue('font-family')).forEach(function (family) { used.add(family); });
        entry.pseudo.push({ name: name, text: declarations(pseudo, samples.get(copy), style) });
      });
      return entry;
    });
    return { entries: entries, families: used };
  }

  // A url() value as an absolute URL, or as a fragment when it points into the page itself (markers, clips).
  function cssURL(value, base, page) {
    if (!value || value[0] === '#') return { fragment: value || '#' };
    try {
      var url = new URL(value, base);
      if (url.hash && url.href.slice(0, -url.hash.length) === page) return { fragment: url.hash };
      return { url: url.href };
    } catch (error) {
      return {};
    }
  }

  function cssURLs(text, base, found, page) {
    text.replace(CSS_URL, function (match, a, b, c) {
      var url = cssURL(unquote(a ?? b ?? c ?? ''), base, page).url;
      if (url) found.add(url);
      return match;
    });
  }

  function swapURLs(text, base, data, page) {
    return text.replace(CSS_URL, function (match, a, b, c) {
      var ref = cssURL(unquote(a ?? b ?? c ?? ''), base, page);
      if (ref.fragment) return 'url("' + ref.fragment + '")';
      return ref.url && data.has(ref.url) ? 'url("' + data.get(ref.url) + '")' : 'none';
    });
  }

  function imageSource(entry, base) {
    var copy = entry.copy;
    var raw = copy.localName === 'img' ? (entry.original.currentSrc || copy.getAttribute('src')) :
      copy.namespaceURI === SVG && copy.localName === 'image' ?
        copy.getAttribute('href') || copy.getAttributeNS('http://www.w3.org/1999/xlink', 'href') : null;
    if (!raw) return null;
    try { return new URL(raw, base).href; } catch (error) { return null; }
  }

  function rasterize(img, doc) {
    if (!img || img.localName !== 'img' || !img.complete || !img.naturalWidth) return null;
    try {
      var canvas = doc.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      return canvas.toDataURL('image/png');
    } catch (error) {
      return null;
    }
  }

  // Data URLs for every image the figure paints: authored data URLs, the caller's resolver, a same-origin fetch,
  // then the loaded image itself where the browser allows reading it.
  async function inlineImages(model, base, page, resolver, doc, view) {
    var urls = new Set();
    var holders = new Map();
    model.entries.forEach(function (entry) {
      if (entry.hidden) return;
      var src = imageSource(entry, base);
      if (src) {
        urls.add(src);
        if (!holders.has(src)) holders.set(src, entry.original);
      }
      cssURLs(entry.text, base, urls, page);
      entry.pseudo.forEach(function (pseudo) { cssURLs(pseudo.text, base, urls, page); });
    });
    var data = new Map();
    var missing = [];
    for (var url of urls) {
      var value = /^data:/i.test(url) ? url : null;
      if (!value && resolver) {
        var given = await resolver(url);
        if (typeof given === 'string' && /^data:/i.test(given)) value = given;
        else if (given && typeof given === 'object' && typeof given.size === 'number') {
          value = await readData(given, view);
        }
      }
      value ||= await fetchData(url, view) || rasterize(holders.get(url), doc);
      if (value) data.set(url, value);
      else missing.push(url);
    }
    if (missing.length) {
      throw failure('images', missing.length === 1 ? 'A local image in the figure could not be read.' :
        missing.length + ' local images in the figure could not be read.', { urls: missing });
    }
    return data;
  }

  // Rewrites a readable @font-face rule with data URLs, dropping sources that cannot be read.
  async function inlineFace(rule, base, view) {
    var style = rule.style;
    var parts = [];
    for (var i = 0; i < style.length; i++) {
      if (style[i] !== 'src') parts.push(style[i] + ':' + style.getPropertyValue(style[i]));
    }
    var sources = [];
    for (var entry of style.getPropertyValue('src').match(SRC_ENTRY) || []) {
      if (/^local\(/i.test(entry)) {
        sources.push(entry);
        continue;
      }
      var url = cssURL(unquote(entry.replace(/^url\(\s*|\s*\).*$/g, '')), base, '').url;
      var value = url && await fetchData(url, view);
      if (value) sources.push(entry.replace(/^url\([^)]*\)/, 'url("' + value + '")'));
    }
    return sources.length ? '@font-face{' + parts.concat('src:' + sources.join(',')).join(';') + '}' : null;
  }

  async function sheetFaces(sheet, base, wanted, found, faces, view) {
    var rules;
    try { rules = sheet.cssRules; } catch (error) { return; }
    for (var rule of Array.from(rules || [])) {
      if (rule.styleSheet) await sheetFaces(rule.styleSheet, rule.styleSheet.href || base, wanted, found, faces, view);
      else if (rule.cssRules) await sheetFaces(rule, base, wanted, found, faces, view);
      else if (/^@font-face/i.test(rule.cssText || '')) {
        var family = unquote(rule.style.getPropertyValue('font-family')).toLowerCase();
        if (!wanted.has(family)) continue;
        var face = await inlineFace(rule, base, view);
        if (face) {
          faces.push(face);
          found.add(family);
        }
      }
    }
  }

  // KaTeX @font-face rules from the bundled export library, for families the page's styles could not supply.
  function katexFaces(library, needed) {
    var css = library?.styles?.['vendor/katex/katex.min.css'] || '';
    var faces = [];
    (css.match(/@font-face\s*\{[^}]*\}/g) || []).forEach(function (face) {
      var family = /font-family:\s*([^;}]+)/.exec(face);
      var file = /url\(\s*["']?(fonts\/[^"')]+\.woff2)["']?\s*\)/.exec(face);
      var bytes = file && library.fonts?.['vendor/katex/' + file[1]];
      if (!family || !bytes || !needed.has(unquote(family[1]).toLowerCase())) return;
      faces.push(face.replace(/src:[^;}]*/, 'src:url(data:font/woff2;base64,' + bytes + ') format("woff2")'));
    });
    return faces;
  }

  async function fontCSS(wanted, doc, view) {
    var faces = [];
    var found = new Set();
    for (var sheet of Array.from(doc.styleSheets || [])) {
      await sheetFaces(sheet, sheet.href || doc.baseURI, wanted, found, faces, view);
    }
    var needed = new Set(Array.from(wanted).filter(function (name) {
      return name.startsWith('katex_') && !found.has(name);
    }));
    if (needed.size) {
      if (!OffPrint._exportLibrary && OffPrint._boot?.loadExport) {
        try { await OffPrint._boot.loadExport('js/export-library.js'); } catch (error) {}
      }
      faces = faces.concat(katexFaces(OffPrint._exportLibrary, needed));
    }
    return faces.join('\n');
  }

  function xmlText(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // The SVG document that draws the serialized clone at width × height CSS pixels, scaled into the image size.
  function svgImage(markup, css, width, height, scale) {
    return '<svg xmlns="' + SVG + '" width="' + Math.round(width * scale) + '" height="' + Math.round(height * scale) +
      '" viewBox="0 0 ' + width + ' ' + height + '"><foreignObject x="0" y="0" width="' + width + '" height="' +
      height + '"><div xmlns="' + XHTML + '" style="margin:0;padding:0;width:' + width + 'px;height:' + height +
      'px;overflow:hidden"><style>' + xmlText(css) + '</style>' + markup + '</div></foreignObject></svg>';
  }

  function load(src, view) {
    return new Promise(function (resolve, reject) {
      var img = new view.Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(failure('render', 'The figure image could not be drawn.')); };
      img.src = src;
    });
  }

  function blocked(el, error) {
    OffPrint._boot?.report?.('figure-png', 'zoom', el, 'The browser blocked reading the drawn figure, so it could ' +
      'not be saved as a PNG.', 'Use a current Chrome, Edge, or Firefox, or take a screenshot of the zoom view.',
      'blocked');
    return failure('blocked', 'The browser blocked reading the drawn figure.', { cause: error });
  }

  function toBlob(canvas, el) {
    return new Promise(function (resolve, reject) {
      try {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(failure('render', 'The figure image could not be encoded.'));
        }, 'image/png');
      } catch (error) {
        reject(error && error.name === 'SecurityError' ? blocked(el, error) : error);
      }
    });
  }

  function target(value) {
    var el = typeof value === 'string' ? root.document.getElementById(value) : value;
    if (!el || el.nodeType !== 1 || !el.isConnected || !el.parentNode) {
      throw failure('target', 'OffPrint.figure.toPNG needs a connected element or the ID of one.');
    }
    return el;
  }

  function settings(options) {
    options = options || {};
    var scale = options.scale == null ? 2 : Number(options.scale);
    var theme = options.theme == null ? 'current' : options.theme;
    if (!(scale > 0 && scale <= 8)) throw failure('options', 'The PNG scale must be a number above 0 and at most 8.');
    if (THEMES.indexOf(theme) < 0) throw failure('options', 'The PNG theme must be current, light, or dark.');
    if (options.images != null && typeof options.images !== 'function') {
      throw failure('options', 'The PNG images option must be a function.');
    }
    return { scale: scale, theme: theme, background: options.background, images: options.images };
  }

  async function toPNG(value, options) {
    var el = target(value);
    var opts = settings(options);
    var doc = el.ownerDocument;
    var view = doc.defaultView || root;
    var live = el.cloneNode(true);
    var pairs = pair(el, live, doc);
    live.setAttribute('aria-hidden', 'true');
    live.setAttribute('inert', '');
    live.setAttribute('data-op-no-zoom', '');
    live.classList.remove('op-zoomable');
    if (opts.theme !== 'current') live.setAttribute('data-op-theme', opts.theme);
    var width = Math.ceil(layoutWidth(el));
    place(live, width);
    if (typeof opts.background === 'string') live.style.setProperty('background-color', opts.background, 'important');
    el.parentNode.insertBefore(live, el.nextSibling);
    var samples = sampler(doc, view);
    var model;
    var height;
    try {
      if (opts.background == null && transparent(view.getComputedStyle(live).getPropertyValue('background-color'))) {
        live.style.setProperty('background-color', 'var(--op-bg)', 'important');
      }
      width = fitPipelines(live, width);
      height = Math.ceil(layoutHeight(live));
      model = capture(pairs, live, view, samples);
    } finally {
      live.remove();
      samples.remove();
    }
    var pixels = [Math.round(width * opts.scale), Math.round(height * opts.scale)];
    if (!width || !height) throw failure('size', 'The figure has no size to draw.');
    if (pixels[0] > MAX_SIDE || pixels[1] > MAX_SIDE || pixels[0] * pixels[1] > MAX_AREA) {
      throw failure('size', 'The figure is too large for a PNG at ' + opts.scale + '×. Choose a smaller scale.');
    }

    var base = doc.baseURI;
    var page = doc.URL.split('#')[0];
    var data = await inlineImages(model, base, page, opts.images, doc, view);
    var rules = [];
    model.entries.forEach(function (entry, index) {
      var copy = entry.copy;
      if (entry.hidden) {
        if (index) copy.remove();
        return;
      }
      var text = swapURLs(entry.text, base, data, page);
      if (!index) {
        text += ';position:relative;left:0px;top:0px;margin:0px;box-shadow:none;border-radius:0px;width:' + width +
          'px;height:' + height + 'px;max-width:none;max-height:none;overflow:hidden';
      }
      copy.setAttribute('style', text);
      var src = imageSource(entry, base);
      if (src && data.has(src)) {
        if (copy.localName === 'img') {
          copy.removeAttribute('srcset');
          copy.removeAttribute('sizes');
          copy.removeAttribute('loading');
          copy.setAttribute('src', data.get(src));
        } else {
          copy.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
          copy.setAttribute('href', data.get(src));
        }
      }
      if (entry.pseudo.length) {
        copy.setAttribute('data-op-png', String(index));
        entry.pseudo.forEach(function (pseudo) {
          rules.push('[data-op-png="' + index + '"]' + pseudo.name + '{' +
            swapURLs(pseudo.text, base, data, page) + '}');
        });
      }
    });
    var css = (await fontCSS(model.families, doc, view)) + '\n' + rules.join('\n');
    var markup = new view.XMLSerializer().serializeToString(live);
    var image = await load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgImage(markup, css, width,
      height, opts.scale)), view);
    if (typeof image.decode === 'function') await image.decode().catch(function () {});
    var canvas = doc.createElement('canvas');
    canvas.width = pixels[0];
    canvas.height = pixels[1];
    canvas.getContext('2d').drawImage(image, 0, 0, pixels[0], pixels[1]);
    return toBlob(canvas, el);
  }

  // A file name from the figure's ID or caption, with the scale.
  function filename(el, scale) {
    var caption = el.querySelector?.('figcaption');
    var text = (caption ? caption.textContent : el.getAttribute('aria-label') || '').trim();
    var base = (el.id || (text ? OffPrint.util.slug(text).slice(0, 60) : '')).replace(/[^\w.-]+/g, '-')
      .replace(/^[-.]+|-+$/g, '') || 'figure';
    return base + (scale ? '-' + scale + 'x' : '') + '.png';
  }

  OffPrint.figure = { toPNG: toPNG };
  OffPrint._figurePNG = { declarations: declarations, families: families, katexFaces: katexFaces,
    svgImage: svgImage, filename: filename };
})(typeof window !== 'undefined' ? window : globalThis);
