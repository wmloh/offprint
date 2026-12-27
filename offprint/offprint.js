// Synchronous entry for offline pages. Feature scripts are loaded after the author scripts have registered.
(function (root, doc) {
  'use strict';

  if (root.OffPrint) return;

  var entry = doc.currentScript;
  var exportContext = doc.documentElement.hasAttribute('data-op-export-replay') && root.OffPrintExportContext;
  var replaying = !!exportContext;
  var pageURL = exportContext && exportContext.pageURL || root.location.href;
  var viewerToken;
  if (!replaying && root.parent && root.parent !== root) {
    var framedURL = new URL(pageURL);
    var token = framedURL.searchParams.get('offprint-viewer');
    if (/^[a-z0-9-]{1,64}$/.test(token || '')) {
      viewerToken = token;
      framedURL.searchParams.delete('offprint-viewer');
      pageURL = framedURL.href;
      doc.documentElement.setAttribute('data-op-viewer-page', '');
    }
  }
  var library = new URL('.', exportContext?.entryURL || entry.src);
  var siteScript = doc.querySelector('script[data-op-site]');
  var siteURL = exportContext && exportContext.siteURL || siteScript && siteScript.src || pageURL;
  var authoredTheme = doc.documentElement.getAttribute('data-op-theme');
  var appliedTheme;
  // Fixed-canvas page modes share the stage chrome and the laser; each loads its own script and styles on demand.
  var stageModes = {
    presentation: { script: 'js/presentation.js', styles: ['css/presentation.css'], api: '_presentation' },
    infographic: { script: 'js/infographic.js', styles: ['css/nav.css', 'css/controls.css', 'css/infographic.css'],
      api: '_infographic' }
  };
  var stageScripts = ['js/stage.js'];
  var stageStyles = ['css/stage.css'];
  var laserScript = 'js/laser.js';
  var laserStyle = 'css/laser.css';

  // Declaration order is startup order. Shared files still load just once.
  var catalog = {
    tokens: { markup: '[data-op-theme]', css: ['tokens'] },
    base: { markup: '.op-page, .op-button, .op-fields', needs: ['tokens'], css: ['base', 'text', 'sections', 'buttons'] },
    tags: { markup: '.op-tag', needs: ['base'], css: ['blocks'] },
    callouts: { markup: '.op-callout', needs: ['base'], css: ['blocks'] },
    blocks: { markup: '[data-op-blocks]', needs: ['tags', 'callouts'] },
    'concept-tables': { markup: 'table[data-op-concept]', needs: ['base'] },
    // Presentation and infographic pages enable grid unless their features turn it off, since its presets lay out
    // their fixed canvases.
    grid: { markup: '[data-op-grid], [data-op-grid-preset], .op-tiles, .op-stat, .op-content-card, .op-banner, .op-billboard',
      needs: ['base'], css: ['grid'], script: 'grid' },
    theme: { markup: '[data-op-theme-toggle]', option: function (options) { return own(options.theme || {}, 'mode'); },
      needs: ['tokens'], css: ['theme'], script: 'theme', api: '_theme' },
    roles: { markup: '[data-op-role], [data-op-color], [data-op-legend]',
      needs: ['base'], css: ['roles'], script: 'roles', api: '_roles' },
    math: { markup: '.op-math', needs: ['base'], css: ['vendor/katex/katex.min.css', 'math'],
      vendor: ['vendor/katex/katex.min.js', 'katex'], script: 'math', api: '_math' },
    tooltips: { markup: '[data-op-tip], [data-op-term], [data-op-autolink], [data-op-tag-class]',
      option: function (options) { return options.tooltips?.autoLink === true; },
      needs: ['base'], css: ['tooltip'], script: 'tooltip', api: '_tooltips' },
    selection: { markup: '[data-op-selection-group]', scope: 'selectionGroups',
      needs: ['base'], css: ['highlight'], script: 'highlight', api: 'selection' },
    animation: { markup: 'figure > script[data-op-animation]', needs: ['base'], css: ['anim'], script: 'anim', api: '_animation' },
    dropdowns: { markup: '.op-dropdown', needs: ['base'], css: ['dropdowns'], script: 'dropdowns', api: '_dropdowns' },
    choices: { markup: 'fieldset[data-op-choice]', needs: ['base'], css: ['choices'], script: 'choices', api: '_choices' },
    parameters: { markup: '[data-op-parameter-scope], [data-op-scope], [data-op-parameter], [data-op-choice], ' +
      '[data-op-preset], [data-op-bind], [data-op-template], [data-op-show-when], [data-op-chart-bind]', scope: 'parameterScopes',
      needs: ['base', 'dropdowns', 'choices'], css: ['params'], script: 'params', api: '_parameters' },
    code: { markup: 'pre > code, .op-diff, pre[data-op-diff], [data-op-editable][data-op-lang]', view: 'code',
      needs: ['base'], css: ['code'], script: 'code', api: '_code' },
    'editable-text': { markup: 'input[data-op-editable], textarea[data-op-editable]',
      needs: ['base'], css: ['editable-text'], script: 'editable-text', api: '_editableText' },
    tree: { view: 'tree', needs: ['base'], css: ['tree'], script: 'tree', api: '_tree' },
    markdown: { view: 'markdown', needs: ['base'], css: ['markdown'], script: 'markdown', api: '_markdown' },
    data: { markup: '[data-op-source], [data-op-target-source]', scope: 'sources',
      vendor: ['vendor/js-yaml/js-yaml.min.js', 'jsyaml'], script: 'data', api: 'data' },
    'data-view': { markup: '[data-op-data-view]:not([data-op-dropzone])', needs: ['base', 'data'], css: ['data'] },
    chart: { markup: '[data-op-chart]', needs: ['base', 'choices'], css: ['chart'], script: 'chart', api: '_chart' },
    dropzone: { markup: '[data-op-dropzone]', needs: ['base', 'data'], css: ['dropzone', 'data'], script: 'dropzone', api: '_dropzone' },
    'chart-playback': { markup: 'ol[data-op-chart-playback]',
      needs: ['chart'], css: ['chart-playback'], script: 'chart-playback', api: '_chartPlayback' },
    // Chart add-ons register the chart types they list with OffPrint.chart.addon as their script loads.
    'chart-intervals': { needs: ['chart'], css: ['chart-intervals'], script: 'chart-intervals', chartTypes: ['interval'] },
    'chart-histogram': { needs: ['chart'], css: ['chart-histogram'], script: 'chart-histogram', chartTypes: ['histogram'] },
    'chart-heatmap': { needs: ['chart'], css: ['chart-heatmap'], script: 'chart-heatmap', chartTypes: ['heatmap'] },
    'chart-combo': { needs: ['chart'], css: ['chart-combo'], script: 'chart-combo', chartTypes: ['combo'] },
    'chart-grid': { needs: ['chart'], css: ['chart-grid'], script: 'chart-grid', chartTypes: ['grid'] },
    'chart-sankey': { needs: ['chart'], css: ['chart-sankey'], script: 'chart-sankey', chartTypes: ['sankey'] },
    'chart-venn': { needs: ['chart'], css: ['chart-venn'], script: 'chart-venn', chartTypes: ['venn'] },
    // Layer add-ons draw over every chart type from the spec field named after the layer, in declaration order.
    'chart-fits': { needs: ['chart'], css: ['chart-fits'], script: 'chart-fits', chartLayers: ['fits', 'residuals'] },
    'chart-annotations': { needs: ['chart'], css: ['chart-annotations'], script: 'chart-annotations', chartLayers: ['annotations'] },
    // Facets mount their own hosts of panel charts and keep matrix brushing in a layer.
    'chart-facets': { markup: '[data-op-facets]',
      needs: ['chart'], css: ['chart-facets'], script: 'chart-facets', chartLayers: ['facets-brush'] },
    results: { markup: 'table[data-op-results]', needs: ['base', 'choices'], css: ['results'], script: 'results', api: '_results' },
    matrix: { markup: 'table[data-op-matrix]', needs: ['base', 'data', 'choices'], css: ['matrix'], script: 'matrix', api: '_matrix' },
    scenarios: { markup: 'table[data-op-scenarios]', needs: ['chart'], css: ['scenarios'], script: 'scenarios' },
    tabs: { markup: '.op-tabs, [data-op-tabs]', needs: ['base'], css: ['tabs'], script: 'tabs', api: '_tabs' },
    'detail-pane': { markup: '.op-detail-pane', needs: ['base'], css: ['detail'], script: 'detail', api: '_detailPane' },
    cards: { markup: '.op-card-panel', needs: ['detail-pane'], css: ['steps'], script: 'steps', api: '_cards' },
    quiz: { markup: '[data-op-quiz]',
      needs: ['base', 'choices', 'dropdowns', 'chart', 'cards'], css: ['quiz'], script: 'quiz', api: 'quiz' },
    'figure-steps': { markup: '.op-figure-steps', needs: ['detail-pane'], css: ['steps'], script: 'steps', module: 'figure-steps' },
    stepper: { markup: 'ol[data-op-stepper], [data-op-stepper-view]', needs: ['base'], css: ['stepper'], script: 'stepper' },
    'diagram-core': { markup: '.op-pipeline, .op-timeline, .op-gantt, .op-sequence, .op-tree-diagram',
      needs: ['detail-pane'], script: 'diagram', api: '_diagram' },
    pipeline: { markup: '.op-pipeline', needs: ['diagram-core'], css: ['pipeline'], script: 'pipeline', api: '_pipeline' },
    timeline: { markup: '.op-timeline', needs: ['diagram-core'], css: ['timeline'], script: 'timeline', api: '_timeline' },
    gantt: { markup: '.op-gantt', needs: ['diagram-core', 'choices'], css: ['gantt'], script: 'gantt', api: '_gantt' },
    sequence: { markup: '.op-sequence',
      needs: ['diagram-core'], css: ['sequence'], script: 'sequence-diagram', api: '_sequenceDiagram' },
    'tree-diagram': { markup: '.op-tree-diagram',
      needs: ['diagram-core'], css: ['tree-diagram'], script: 'tree-diagram', api: '_treeDiagram' },
    'split-views': { markup: '.op-split', needs: ['base'], css: ['reveal'], script: 'reveal', module: 'split-views' },
    reveals: { markup: '[data-op-reveal]:not([data-op-no-reveal])',
      needs: ['base'], css: ['reveal'], script: 'reveal', api: '_reveals' },
    'peek-bubbles': { markup: '[data-op-peek-bubbles]',
      needs: ['base'], css: ['blocks', 'bubble'], script: 'bubble', api: '_peekBubbles' },
    search: { option: function (options, site) {
      return Boolean(own(options.search || {}, 'index') ? options.search.index : site.assets?.search?.output);
    },
      needs: ['base'], css: ['search'], script: 'search', api: '_search' },
    glossary: { markup: '[data-op-glossary]', needs: ['tooltips'], css: ['glossary'], script: 'glossary', api: '_glossary' },
    references: { markup: '[data-op-number], [data-op-references]',
      option: function (options) { return options.references?.equations === 'all'; },
      needs: ['base'], css: ['refs'], script: 'refs', api: '_references' },
    citations: { markup: '[data-op-cite], [data-op-bibliography]',
      needs: ['tooltips'], css: ['refs'], script: 'refs', api: '_citations' },
    navigation: { markup: '[data-op-nav], .op-sidebar', option: function (options, site) { return !!site.pages?.length; },
      needs: ['base'], css: ['nav'], script: 'nav', api: '_navigation' },
    sidenotes: { markup: '.op-note', needs: ['base'], css: ['notes'], script: 'notes', api: '_sidenotes' },
    sections: { markup: '[data-op-section-role]', option: function (options, site) { return !!site.sectionColors; },
      needs: ['base'], script: 'sections', api: '_sections' },
    controls: { option: function (options) { return object(options.controls); },
      needs: ['base'], css: ['controls'], script: 'controls', api: '_controls' },
    // Images and figures showing a chart, diagram, or SVG zoom by default; data-op-no-zoom or data-op-zoom="false" opts out.
    zoom: { markup: ['.op-page img', '.op-page figure svg', '.op-page figure canvas', '.op-page figure video',
      '.op-page figure [data-op-chart]', '.op-page figure [data-op-facets]', '[data-op-zoom]'].concat(
      ['pipeline', 'timeline', 'gantt', 'sequence', 'tree-diagram'].map(function (name) { return '.op-page .op-' + name; }))
      .map(function (s) { return s + ':not([data-op-zoom="false"], [data-op-no-zoom])'; }).join(', '),
      needs: ['base'], css: ['zoom'], scripts: ['figure-png', 'zoom'], api: '_zoom' },
    'zoom-tools': { markup: '[data-op-zoom-tools]',
      needs: ['zoom'], css: ['laser', 'zoomtools'], scripts: ['laser', 'zoomtools'], api: '_zoomTools' }
  };
  var reading = ['base', 'blocks', 'theme', 'roles', 'navigation', 'controls', 'tooltips',
    'references', 'citations', 'sidenotes', 'search', 'glossary'];
  var readingStyles = new Set(['tokens', 'base', 'text', 'sections', 'buttons', 'blocks', 'theme', 'roles', 'tooltip', 'search',
    'refs', 'nav', 'notes', 'controls']);
  var moduleFeatures = {
    tooltip: 'tooltips', params: 'parameters',
    reveal: 'reveals', bubble: 'peek-bubbles', refs: 'references', nav: 'navigation', notes: 'sidenotes'
  };
  var setup = [];
  var ready = [];
  var diagnostics = [];
  var reported = new Map();
  var parsed = new WeakMap();
  var assets = new Map();
  var active = new Set();
  var failed = new Set();
  var after = [];
  var setupClosed = false;
  var readyComplete = false;
  var readyScheduled = false;
  var combinedStyles = false;

  function object(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function own(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
  }

  function merge() {
    var out = Object.create(null);
    Array.prototype.forEach.call(arguments, function (layer) {
      if (!object(layer)) return;
      Object.keys(layer).forEach(function (key) {
        var value = layer[key];
        out[key] = object(value) ? merge(out[key], value) : Array.isArray(value) ? value.map(copy) : value;
      });
    });
    return out;
  }

  function copy(value) {
    return Array.isArray(value) ? value.map(copy) : object(value) ? merge(value) : value;
  }

  function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }

  function report(code, feature, target, message, correction, input) {
    var key = JSON.stringify([code, feature, input]);
    if (!reported.has(key)) reported.set(key, new Set());
    var targets = reported.get(key);
    if (targets.has(target)) return;
    targets.add(target);
    var detail = Object.freeze({ code: code, feature: feature, target: target, message: message, correction: correction });
    diagnostics.push(detail);
    root.console.warn('[offprint] ' + message + ' ' + correction, target);
    doc.dispatchEvent(new root.CustomEvent('op:diagnostic', { detail: detail }));
  }

  function run(name, fn) {
    try {
      fn(OP);
    } catch (error) {
      report(name + '-failed', null, null, 'OffPrint.' + name + ' callback failed: ' + String(error),
        'Fix the callback in the author script.', String(fn));
    }
  }

  var OP = root.OffPrint = {
    _page: pageURL,
    _site: null,
    diagnostics: { list: function () { return diagnostics.slice(); } },
    setup: function (fn) {
      if (setupClosed || typeof fn !== 'function') {
        report('setup-registration', null, null, 'OffPrint.setup could not register the callback.',
          'Pass a function before startup from an ordered classic script.');
        return false;
      }
      setup.push(fn);
      return true;
    },
    ready: function (fn) {
      if (typeof fn !== 'function') {
        report('ready-registration', null, null, 'OffPrint.ready needs a callback.', 'Pass a function.');
        return false;
      }
      ready.push(fn);
      if (readyComplete && !readyScheduled) {
        readyScheduled = true;
        root.queueMicrotask(function () {
          readyScheduled = false;
          ready.splice(0).forEach(function (callback) { run('ready', callback); });
        });
      }
      return true;
    }
  };

  function pageConfig() {
    var nodes = doc.querySelectorAll('script[data-op-page]');
    if (nodes.length > 1) report('page-config-count', null, nodes[1], 'Multiple page configuration blocks.',
      'Keep a single script[data-op-page].');
    var node = nodes[0];
    if (!node) return {};
    if (!parsed.has(node)) {
      var value = {};
      try {
        if (node.type !== 'application/json') throw new Error('Expected type="application/json".');
        value = JSON.parse(node.textContent);
        if (!object(value)) throw new Error('Expected a JSON object.');
      } catch (error) {
        report('page-config', null, node, 'Invalid page configuration: ' + error.message,
          'Use a JSON object in script[type="application/json"][data-op-page].');
        value = {};
      }
      parsed.set(node, value);
    }
    return parsed.get(node);
  }

  function profile(value, target, notify) {
    if (value === 'none' || value === 'reading') return value;
    if (value !== undefined) notify('profile', null, target, 'Unknown OffPrint profile.',
      'Choose "reading" or "none".', value);
  }

  function configuration(source) {
    var site = siteScript && object(root.OffPrintSite) ? root.OffPrintSite : {};
    var config = resolveConfiguration(site, pageConfig(), entry.getAttribute('data-op-profile') ?? undefined,
      source ? report : function () {}, source);
    if (exportContext?.interactive) config.enabled = new Set(exportContext.features);
    return config;
  }

  function optionLayers(options, feature, id) {
    var layers = options.map(function (layer) {
      return object(layer?.[feature]) ? layer[feature] : {};
    });
    return layers.concat(id ? layers.map(function (layer) {
      return object(layer.instances) && own(layer.instances, id) ? layer.instances[id] : {};
    }) : []);
  }

  function inlineSpec(host) {
    var script = Array.from(host.children).find(function (child) {
      return child.matches('script[type="application/json"]');
    });
    if (script) {
      try { return JSON.parse(script.textContent); }
      catch (error) { /* The chart reports invalid specs during initialization. */ }
    }
  }

  function parameterSources(scopes) {
    var names = new Set();
    Object.values(scopes).forEach(function (scope) {
      if (!object(scope)) return;
      Object.values(scope).forEach(function (parameter) {
        if (!['select', 'multiselect'].includes(parameter?.type) || !object(parameter.choices)) return;
        var name = parameter.choices.source;
        if (typeof name === 'string' && name.trim()) names.add(name.trim());
      });
    });
    return names;
  }

  function detectFeatures(source, site, page, options) {
    var detected = new Map();
    function detect(id, target) {
      if (id && !detected.has(id)) detected.set(id, target);
    }
    var layers = [site.options, page.options];
    Object.keys(catalog).forEach(function (id) {
      var item = catalog[id];
      var host = item.markup && source?.querySelectorAll(item.markup)[0];
      if (host) detect(id, host);
      else if (item.scope && [site, page].some(function (layer) {
        return object(layer[item.scope]) && Object.keys(layer[item.scope]).length;
      })) detect(id, item.scope);
      else if (item.option?.(options, site)) detect(id, 'options.' + id);
    });
    var scopes = merge(site.parameterScopes, page.parameterScopes);
    if (parameterSources(scopes).size) detect('data', 'parameterScopes');
    if (Object.values(scopes).some(function (scope) {
      return object(scope) && Object.values(scope).some(function (parameter) { return parameter?.selectionGroup; });
    })) detect('selection', 'parameterScopes');
    if (!source) return detected;
    var namedQuiz = Array.from(source.querySelectorAll('[data-op-quiz]')).find(function (host) {
      return host.getAttribute('data-op-quiz').trim();
    });
    if (namedQuiz) detect('data', namedQuiz);

    var addOns = Object.keys(catalog).filter(function (id) { return catalog[id].chartLayers; });
    source.querySelectorAll('[data-op-chart], [data-op-facets]').forEach(function (host) {
      var inline = inlineSpec(host);
      var facets = host.hasAttribute('data-op-facets');
      var feature = facets ? 'chart-facets' : 'chart';
      var spec = merge(...optionLayers(layers, feature, host.id), inline);
      var type = host.getAttribute('data-op-chart');
      var typedAddOn = boot.chartFeature(type);
      if (typedAddOn) detect(typedAddOn, host);
      else if (!['line', 'bar', 'scatter', 'pie'].includes(type)) detect(boot.chartFeature(spec.type), host);
      if (facets && inline?.diagonal === 'histogram') detect('chart-histogram', host);
      addOns.forEach(function (id) {
        if (catalog[id].chartLayers.some(function (field) {
          return host.hasAttribute('data-op-' + field) || spec[field] != null;
        })) detect(id, host);
      });
      if (spec.selectionGroup) detect('selection', host);
      if (object(spec.bind) && Object.keys(spec.bind).length) detect('parameters', host);
    });

    var consumers = ['results', 'scenarios', 'matrix', 'chart', 'chart-facets',
      'timeline', 'gantt', 'sequence', 'tree-diagram', 'quiz', 'data-view'];
    source.querySelectorAll('[data-op-source]').forEach(function (host) {
      var consumer = consumers.find(function (id) { return host.matches(catalog[id].markup); });
      if (!consumer) return;
      var configured = merge(...optionLayers(layers, consumer, host.id));
      if (object(configured.filter?.fields) && Object.keys(configured.filter.fields).length) detect('parameters', host);
    });

    var viewFeatures = Object.keys(catalog).filter(function (id) { return catalog[id].view; });
    var markdown = /^(?:markdown|md|text\/(?:x-)?markdown)$/i;
    var inlineMarkdown = new Set(Array.from(source.querySelectorAll('script[data-op-source], pre[data-op-source]'))
      .filter(function (node) {
        return markdown.test(node.getAttribute('data-op-source-type') || node.getAttribute('type') || '');
      })
      .map(function (node) { return node.getAttribute('data-op-source').trim(); }));
    source.querySelectorAll('[data-op-data-view], [data-op-dropzone]').forEach(function (host) {
      var viewFeature = host.hasAttribute('data-op-dropzone') ? 'dropzone' : 'data-view';
      var viewOptions = merge(...optionLayers(layers, viewFeature, host.id));
      var view = host.getAttribute('data-op-data-view') || viewOptions.view || 'auto';
      var name = host.getAttribute('data-op-source')?.trim();
      var asset = name && site.assets?.data?.[name];
      if (view === 'auto' && (inlineMarkdown.has(name) || markdown.test(asset?.type || '') ||
          /\.(md|markdown)$/i.test(asset?.source || ''))) view = 'markdown';
      viewFeatures.forEach(function (id) {
        if (catalog[id].view === view) detect(id, host);
      });
    });
    return detected;
  }

  function resolveConfiguration(site, page, requestedProfile, notify, source) {
    var mode = page.mode;
    if (mode !== undefined && mode !== 'reading' && !own(stageModes, mode)) {
      notify('page-mode', null, 'page', 'Unknown OffPrint page mode.', 'Choose "reading", "presentation", or "infographic".', mode);
    }
    var siteProfile = profile(site.profile, siteScript, notify);
    var entryProfile = profile(requestedProfile, entry, notify);
    var pageProfile = profile(page.profile, 'page', notify);
    var selected = new Map();
    var wanted = new Map();
    if ((pageProfile || entryProfile || siteProfile || 'reading') === 'reading') {
      reading.forEach(function (id) { wanted.set(id, true); });
    }
    function applyFeatures(features, target) {
      if (features === undefined) return;
      if (!object(features)) {
        notify('features', null, target, 'Feature choices must be an object.', 'Map feature names to true or false.');
        return;
      }
      Object.keys(features).forEach(function (id) {
        if (!own(catalog, id) || typeof features[id] !== 'boolean') {
          notify('feature-choice', id, target, 'Invalid choice for feature "' + id + '".',
            'Use a supported feature name and a boolean value.', features[id]);
        } else if (pageProfile !== 'none' || target === 'page' || features[id] === false) {
          wanted.set(id, features[id]);
        }
      });
    }
    applyFeatures(site.features, siteScript);
    applyFeatures(page.features, 'page');
    var options = merge(site.options, page.options);
    detectFeatures(source, site, page, options).forEach(function (target, id) {
      if (wanted.get(id) === false) {
        notify('feature-disabled', id, target, 'Page content needs the disabled feature "' + id + '".',
          'Remove the false setting for "' + id + '" or remove the content that uses it.');
      } else wanted.set(id, true);
    });
    if (own(stageModes, mode) && !wanted.has('grid')) wanted.set('grid', true);
    // The full-screen view always carries its tool pill, so zoom brings its tools even when they are turned off.
    if (wanted.get('zoom')) wanted.set('zoom-tools', true);

    function include(id) {
      if (selected.has(id)) return selected.get(id);
      if (wanted.get(id) === false) return false;
      var missing = (catalog[id].needs || []).find(function (dep) { return !include(dep); });
      if (missing && notify === report) dependency(id, missing);
      selected.set(id, !missing);
      return !missing;
    }
    wanted.forEach(function (on, id) { if (on) include(id); });
    // A failed root can have visited prerequisites. Keep only the closure of successful roots.
    var enabled = new Set();
    function add(id) {
      if (enabled.has(id)) return;
      enabled.add(id);
      (catalog[id].needs || []).forEach(add);
    }
    wanted.forEach(function (on, id) { if (on && selected.get(id)) add(id); });
    if (enabled.has('base') && wanted.get('sections') !== false) add('sections');
    return { site: site, page: page, options: options, enabled: enabled,
      mode: own(stageModes, mode) ? mode : 'reading' };
  }

  function dependency(id, missing) {
    report('dependency', id, missing, 'Feature "' + id + '" requires "' + missing + '".',
      'Enable "' + missing + '" and restore its assets if they are missing.');
  }

  function themeMode(config) {
    for (var layer of [config.page, config.site]) {
      var mode = layer.options && layer.options.theme && layer.options.theme.mode;
      if (mode === undefined) continue;
      if (mode === null || mode === 'light' || mode === 'dark') return mode;
      report('theme-mode', 'theme', 'options.theme.mode', 'Unknown initial theme.',
        'Choose "light", "dark", or null for the system preference.', mode);
    }
    if (authoredTheme === 'light' || authoredTheme === 'dark') return authoredTheme;
  }

  function earlyTheme(config) {
    if (!config.enabled.has('theme')) {
      if (appliedTheme && doc.documentElement.getAttribute('data-op-theme') === appliedTheme) {
        if (authoredTheme === null) doc.documentElement.removeAttribute('data-op-theme');
        else doc.documentElement.setAttribute('data-op-theme', authoredTheme);
      }
      appliedTheme = undefined;
      return;
    }
    var stored;
    var dark = false;
    try { if (!replaying) stored = root.localStorage.getItem('offprint-theme'); } catch (error) {}
    try { dark = root.matchMedia('(prefers-color-scheme: dark)').matches; } catch (error) {}
    var defaultMode = themeMode(config);
    appliedTheme = stored === 'light' || stored === 'dark' ? stored : defaultMode || (dark ? 'dark' : 'light');
    doc.documentElement.setAttribute('data-op-theme', appliedTheme);
  }

  var sidebarReservation = 'data-op-sidebar-expected';
  var pageScrollbar = 'data-op-page-scrollbar';

  function takeSidebarArrival() {
    try {
      var key = 'offprint-sidebar:' + siteURL;
      var saved = root.sessionStorage.getItem(key);
      if (!saved) return;
      root.sessionStorage.removeItem(key);
      var arrival = JSON.parse(saved);
      var age = Date.now() - arrival?.at;
      if (arrival?.href === pageURL && age >= 0 && age <= 60000 && Number.isFinite(arrival.top) &&
          Number.isFinite(arrival.offset)) return arrival;
    } catch (error) { /* Storage can be unavailable for local pages. */ }
  }

  function preparePageScrollbar(config) {
    if (!replaying) doc.documentElement.toggleAttribute(pageScrollbar,
      config.mode === 'reading' && config.enabled.has('controls'));
  }

  function reserveSidebar(config) {
    if (!replaying && !viewerToken && Array.isArray(config.site.pages) && config.site.pages.length && config.enabled.has('navigation')) {
      boot.sidebarArrival = takeSidebarArrival();
      doc.documentElement.setAttribute(sidebarReservation, boot.sidebarArrival && config.mode === 'reading' ? 'returning' : '');
    }
  }

  function keyOf(href) {
    var url = new URL(href);
    url.hash = '';
    return url.href;
  }

  function seedAssets() {
    if (exportContext?.interactive) {
      combinedStyles = exportContext.combinedStyles;
      return;
    }
    doc.querySelectorAll('link[rel~="stylesheet"][href]:not([disabled]), script[src]:not([type="module"])')
      .forEach(function (node) {
        var key = keyOf(node.href || node.src);
        if (node.href && key === keyOf(new URL('offprint.css', library).href)) combinedStyles = true;
        assets.set(key, Promise.resolve(true));
      });
  }

  function load(url, css, exportUI) {
    var key = keyOf(url);
    if (!assets.has(key)) {
      if (exportContext?.interactive) {
        assets.set(key, Promise.resolve().then(function () { return exportContext.loadModule(key, css); }));
        return assets.get(key);
      }
      assets.set(key, new Promise(function (resolve) {
        var el = doc.createElement(css ? 'link' : 'script');
        el.onload = function () { resolve(true); };
        el.onerror = function () {
          if (exportUI) {
            assets.delete(key);
            el.remove();
          }
          resolve(false);
        };
        el.setAttribute('data-op-runtime-asset', '');
        if (exportUI) el.setAttribute('data-op-export-control', '');
        if (css) {
          el.rel = 'stylesheet';
          el.href = url;
        } else {
          el.async = false;
          if (replaying) el.nonce = entry.nonce;
          el.src = url;
        }
        doc.head.appendChild(el);
      }));
    }
    return assets.get(key);
  }

  function loadExport(path, css) {
    return load(new URL(path, library).href, css, true);
  }

  function mountExport(parent, iconOnly) {
    if (replaying) return;
    var button = doc.createElement('button');
    button.type = 'button';
    button.className = iconOnly ? 'op-controls-btn' : 'op-button';
    button.setAttribute('data-op-export-control', '');
    button.setAttribute('aria-haspopup', 'dialog');
    if (iconOnly) {
      button.setAttribute('aria-label', 'Export');
      button.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" ' +
        'fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M8 2v8m-3-3 3 3 3-3M2.5 10v3.5h11V10"/></svg>';
    } else button.textContent = 'Export';
    button.addEventListener('click', async function () {
      if (button.hasAttribute('aria-busy')) return;
      button.setAttribute('aria-busy', 'true');
      try {
        var loaded = await Promise.all([loadExport('js/export-dialog.js'), loadExport('css/export-dialog.css', true)]);
        if (!loaded.every(Boolean) || !OP._exportDialog) throw Error('The OffPrint export dialog could not load.');
        OP._exportDialog.open(button);
      } catch (error) {
        root.alert(error.message + ' Check the local OffPrint files and try again.');
      } finally {
        button.removeAttribute('aria-busy');
      }
    });
    parent.appendChild(button);
    boot.exportMounted = true;
    return button;
  }

  function assetFailure(feature, url) {
    report('asset', feature, url, 'Could not load a required asset for "' + feature + '".',
      'Restore the local file or correct its path.');
  }

  function modeFiles(mode) {
    var item = stageModes[mode];
    return { styles: stageStyles.concat(item.styles), scripts: stageScripts.concat(item.script) };
  }

  // Returns the mode's controller once the shared stage and the mode's own files load.
  async function stageAssets(mode) {
    var files = modeFiles(mode);
    for (var style of files.styles) {
      var href = new URL(style, library).href;
      if (!await load(href, true)) return assetFailure(mode, href);
    }
    for (var path of files.scripts) {
      var script = new URL(path, library).href;
      var present = path === stageScripts[0] ? function () { return !!OP._stage; } : function () { return !!OP[stageModes[mode].api]; };
      if (!await load(script, false) || !present()) return assetFailure(mode, script);
    }
    return OP[stageModes[mode].api];
  }

  async function laserAssets(mode) {
    var style = new URL(laserStyle, library).href;
    var script = new URL(laserScript, library).href;
    if (!await load(style, true)) assetFailure(mode, style);
    else if (!await load(script, false) || !OP._laser) assetFailure(mode, script);
    else return OP._laser;
  }

  function featureScripts(item) {
    return item.scripts || (item.script ? [item.script] : []);
  }

  async function featureAssets(id) {
    var item = catalog[id];
    for (var style of item.css || []) {
      if (combinedStyles && readingStyles.has(style)) continue;
      var href = new URL(stylePath(style), library).href;
      if (!await load(href, true)) {
        assetFailure(id, href);
        return false;
      }
    }
    if (item.vendor) {
      var vendor = new URL(item.vendor[0], library).href;
      if (!await load(vendor, false) || !root[item.vendor[1]]) {
        assetFailure(id, vendor);
        return false;
      }
    }
    var scripts = featureScripts(item);
    for (var name of scripts) {
      var script = new URL('js/' + name + '.js', library).href;
      var loaded = await load(script, false);
      var present = name !== scripts.at(-1) || (item.chartTypes || item.chartLayers ?
        !!OP.chart && OP.chart.addons().indexOf(id) >= 0 : item.api ? !!OP[item.api] : boot.registered(item.module || name));
      if (!loaded || !present) {
        assetFailure(id, script);
        return false;
      }
    }
    return true;
  }

  function stylePath(style) {
    return style.endsWith('.css') ? style : 'css/' + style + '.css';
  }

  function exportPlan(site, page, requestedProfile, combined, source) {
    var config = resolveConfiguration(site, page, requestedProfile ?? undefined, function () {}, source);
    var shell = new Set(['navigation', 'controls', 'theme', 'search']);
    var features = Object.keys(catalog).filter(function (id) { return config.enabled.has(id) && !shell.has(id); });
    var scripts = new Set(['offprint.js', 'js/core.js', 'js/reader-state.js']);
    var styles = new Set();
    features.forEach(function (id) {
      var item = catalog[id];
      (item.css || []).forEach(function (style) {
        if (!combined || !readingStyles.has(style)) styles.add(stylePath(style));
      });
      if (item.vendor) scripts.add(item.vendor[0]);
      featureScripts(item).forEach(function (script) { scripts.add('js/' + script + '.js'); });
    });
    if (own(stageModes, config.mode)) {
      var files = modeFiles(config.mode);
      files.scripts.concat(laserScript).forEach(function (path) { scripts.add(path); });
      files.styles.concat(laserStyle).forEach(function (path) { styles.add(path); });
    }
    return { mode: config.mode, features: features, scripts: Array.from(scripts), styles: Array.from(styles) };
  }

  function localPath(path, base, feature, target) {
    if (path == null) return null;
    if (typeof path === 'string' && path.trim()) {
      try {
        var url = new URL(path, base);
        var origin = new URL(base);
        if (url.protocol === origin.protocol && url.host === origin.host) return url.href;
      } catch (error) {}
    }
    report('asset-path', feature, target, 'Invalid local asset path for "' + feature + '".',
      'Use a path relative to the site root or page, according to where the path is configured.', path);
    return null;
  }

  function siteConfig(config) {
    var site = config.site;
    var options = config.options;
    function optionMap(feature, field, accept) {
      var map;
      [site, config.page].forEach(function (layer) {
        var values = layer.options && layer.options[feature];
        if (!object(values) || !own(values, field)) return;
        var path = 'options.' + feature + '.' + field;
        var raw = values[field];
        if (!object(raw)) {
          report('feature-option', feature, path, 'Invalid ' + path + '.', 'Supply a keyed object.', raw);
          return;
        }
        if (!map) map = Object.create(null);
        Object.keys(raw).forEach(function (key) {
          var value = object(raw[key]) ? merge(map[key], raw[key]) : raw[key];
          if (accept(value)) map[key] = value;
          else report('feature-option', feature, path + '.' + key, 'Invalid entry "' + key + '" in ' + path + '.',
            'Check the feature’s supported entry format.', raw[key]);
        });
      });
      if (map !== undefined) {
        if (!object(options[feature])) options[feature] = {};
        options[feature][field] = map;
      } else if (object(options[feature])) delete options[feature][field];
    }
    optionMap('roles', 'colors', function (value) {
      return typeof value === 'string' && OP._colors.includes(value.trim().toLowerCase());
    });
    optionMap('roles', 'tips', function (value) { return typeof value === 'string' && value.trim() !== ''; });
    optionMap('tags', 'glossary', function (value) {
      return typeof value === 'string' ? value.trim() !== '' : object(value) && typeof value.tip === 'string';
    });
    optionMap('tags', 'classes', function (value) {
      return object(value) && typeof value.shape === 'string' && (!own(value, 'tags') || Array.isArray(value.tags));
    });
    optionMap('math', 'macros', function (value) { return typeof value === 'string'; });
    optionMap('tooltips', 'terms', function (value) {
      return typeof value === 'string' || (object(value) && typeof value.text === 'string' &&
        (!own(value, 'more') || typeof value.more === 'string') &&
        (!own(value, 'title') || typeof value.title === 'string'));
    });
    optionMap('citations', 'entries', function (value) { return typeof value === 'string' || object(value); });
    var hasManifest = !!siteScript && object(root.OffPrintSite);
    var normalized = OP._normalizeSite(hasManifest ? copy(site) : undefined, siteURL, options, function (message, input) {
      report('manifest-root', null, siteScript, message, 'Using the manifest folder instead.', input);
    });
    var declared = object(site.assets) ? site.assets : {};
    var pageSearch = config.page.options && config.page.options.search;
    var localSearch = localPath(pageSearch && pageSearch.index, pageURL, 'search', 'options.search.index');
    var search = pageSearch && pageSearch.index === null ? null : localSearch ||
      localPath(declared.search && declared.search.output, normalized.root, 'search', 'assets.search.output');
    var data = Object.create(null);
    if (object(declared.data)) Object.keys(declared.data).forEach(function (name) {
      var item = declared.data[name];
      var output = localPath(item && item.output, normalized.root, 'data', name);
      if (!output) return;
      data[name] = {
        source: localPath(item.source, normalized.root, 'data', name),
        output: output,
        type: item.type || null
      };
    });
    normalized.search = search;
    normalized.searchBase = localSearch ? pageURL : siteURL;
    normalized.assets = { search: { output: search }, data: data };
    normalized.options = options;
    normalized.selectionGroups = merge(site.selectionGroups, config.page.selectionGroups);
    normalized.parameterScopes = merge(site.parameterScopes, config.page.parameterScopes);
    normalized.sources = merge(site.sources, config.page.sources);
    return freeze(normalized);
  }

  function finish() {
    readyComplete = true;
    ready.splice(0).forEach(function (callback) { run('ready', callback); });
  }

  var boot = OP._boot = {
    entryURL: exportContext?.entryURL || entry.src,
    replaying: replaying,
    viewerToken: viewerToken,
    // Only the Reader capture freezes the page; Interactive export frames keep the live page's motion.
    capturing: replaying && !exportContext.interactive,
    presentationRoute: exportContext?.presentationRoute,
    presentationSlides: exportContext?.presentationSlides,
    // Interactive export frames cannot download, so the export shell saves files for them.
    saveFile: exportContext?.save || null,
    enabled: function (id) { return active.has(id) && !failed.has(id); },
    canInitialize: function (name) {
      var id = own(moduleFeatures, name) ? moduleFeatures[name] : name;
      if (!own(catalog, id)) return true;
      if (!active.has(id)) return false;
      var missing = (catalog[id].needs || []).find(function (dep) { return failed.has(dep); });
      if (!missing) return true;
      failed.add(id);
      dependency(id, missing);
      return false;
    },
    after: function (name, fn) { after.push({ name: name, fn: fn }); },
    chartFeature: function (type) {
      return Object.keys(catalog).find(function (id) { return (catalog[id].chartTypes || []).indexOf(type) >= 0; }) || null;
    },
    chartLayerFeature: function (name) {
      return Object.keys(catalog).find(function (id) { return (catalog[id].chartLayers || []).indexOf(name) >= 0; }) || null;
    },
    load: function (url) {
      return replaying ? exportContext.loadAsset('search', url) : load(url, false);
    },
    loadExport: loadExport,
    exportPlan: exportPlan,
    parameterSources: function (site, page) { return parameterSources(merge(site?.parameterScopes, page.parameterScopes)); },
    mountExport: mountExport,
    report: report,
    merge: merge,
    optionLayers: function (feature, id) {
      return optionLayers(boot.configOptions, feature, id);
    },
    moduleFailed: function (name, error) {
      var id = own(moduleFeatures, name) ? moduleFeatures[name] : name;
      failed.add(id);
      report('feature-init', id, null, 'Feature "' + id + '" failed to initialize: ' + String(error),
        'Check the feature markup and configuration, then reload.');
    }
  };

  async function start() {
    var config = configuration(exportContext?.source || doc);
    boot.pageMode = config.mode;
    preparePageScrollbar(config);
    earlyTheme(config);
    seedAssets();
    var core = new URL('js/core.js', library).href;
    if (!await load(core, false) || !boot.initialize) {
      assetFailure('core', core);
      doc.documentElement.removeAttribute(sidebarReservation);
      if (!replaying) doc.documentElement.removeAttribute(pageScrollbar);
      setupClosed = true;
      finish();
      return;
    }
    Object.defineProperty(OP, '_site', { value: siteConfig(config), writable: false });
    if (!replaying && (viewerToken || config.enabled.has('navigation') && OP._site.order.length)) {
      await load(new URL('js/viewer.js', library).href, false);
    }
    OP._pageChrome(doc, OP._site, pageURL);
    if (!replaying) OP._checkStyles(doc);
    boot.configOptions = [config.site, config.page].map(function (layer) { return freeze(merge(layer.options)); });
    boot.themeDefault = config.enabled.has('theme') ? themeMode(config) : undefined;
    var readerState = new URL('js/reader-state.js', library).href;
    if (await load(readerState, false) && OP._readerState) {
      var revisions = [config.page, config.options, config.site.selectionGroups, config.site.parameterScopes, config.site.assets];
      if (object(config.site.sources) && Object.keys(config.site.sources).length) revisions.push(config.site.sources);
      OP._readerState.prepare(doc, pageURL, OP._site.provided ? siteURL : pageURL, revisions);
    } else assetFailure('reader-state', readerState);
    for (var id of Object.keys(catalog)) {
      if (!config.enabled.has(id)) continue;
      var missing = (catalog[id].needs || []).find(function (dep) { return !active.has(dep); });
      if (missing) dependency(id, missing);
      else if (await featureAssets(id)) active.add(id);
    }
    var staged = own(stageModes, config.mode);
    var surface = staged && !boot.capturing ? await stageAssets(config.mode) : null;
    var laser = surface ? await laserAssets(config.mode) : null;
    if (!active.has('theme') && appliedTheme) earlyTheme({ enabled: active });
    if (active.has('data')) {
      for (var name of Object.keys(OP._site.assets.data)) {
        if (exportContext?.interactive && !exportContext.hasData?.(name)) continue;
        var url = OP._site.assets.data[name].output;
        var loaded = replaying ? await exportContext.loadAsset('data', url, name) : await load(url, false);
        if (!loaded) assetFailure('data', url);
        else if (!boot.registerData(name)) report('data-wrapper', 'data', url,
          'Data wrapper did not register "' + name + '".', 'Regenerate the classic data wrapper with that name.', name);
      }
      try { boot.readData(); } catch (error) { boot.moduleFailed('data', error); }
    }
    boot.prepareParameters?.();
    boot.prepareSelection();
    setupClosed = true;
    setup.splice(0).forEach(function (callback) { run('setup', callback); });
    boot.prepareParameters?.(true);
    if (surface) surface.prepare();
    else if (staged && boot.capturing) {
      var page = doc.querySelector('.op-page');
      // Reader handouts place each infographic canvas after its parent, depth-first, as the live stage orders them.
      if (config.mode === 'infographic') OP._infographicCanvases(doc, page).slice(1).forEach(function (item) {
        page.appendChild(item.canvas);
      });
      if (page) OP._searchHeadingIds(doc, page);
    }
    boot.setupComplete = true;
    boot.initialize();
    doc.documentElement.removeAttribute(sidebarReservation);
    if (!replaying && !boot.enabled('controls')) doc.documentElement.removeAttribute(pageScrollbar);
    after.forEach(function (item) {
      try { item.fn(); } catch (error) { boot.moduleFailed(item.name, error); }
    });
    surface?.mount(laser);
    OP._readerState?.start();
    finish();
  }

  var initialConfig = configuration();
  earlyTheme(initialConfig);
  preparePageScrollbar(initialConfig);
  reserveSidebar(initialConfig);
  function begin() {
    start().catch(function (error) {
      doc.documentElement.removeAttribute(sidebarReservation);
      if (!replaying) doc.documentElement.removeAttribute(pageScrollbar);
      boot.moduleFailed('core', error);
      setupClosed = true;
      finish();
    });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', begin, { once: true });
  else begin();
})(window, document);
