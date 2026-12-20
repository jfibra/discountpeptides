/*
 * Purity, Origin & COA module — shared by the legacy pages.
 *
 * lib/legacy-page.ts runs this ahead of each page's own scripts, right after
 * `window.DP_AUDIT = <data/vendor_audit.json>`. It exposes window.DPPO:
 *
 *   DPPO.originBadge(vendor)              origin pill (flag right of the text) + "?" tooltip
 *   DPPO.purityBlock(vendor, item, opts)  95–100% purity bar for one vendor row
 *   DPPO.pureMgHtml(vendor, item, price)  purity-adjusted $/mg (3rd-party verified only)
 *   DPPO.supplierRollup(vendor, count)    catalog roll-up block for the Suppliers page
 *   DPPO.openDossier({vendor, peptide, format, size, simulate})
 *
 * The COA upload simulator keeps submissions in this browser's localStorage
 * only (nothing is uploaded or shown to anyone else). After every change it
 * fires a `dppo-change` event on window so each page can redraw its rows.
 */
(function () {
  if (window.DPPO) return;

  var AUDIT = (window.DP_AUDIT && window.DP_AUDIT.vendors) || {};
  var AUDIT_META = (window.DP_AUDIT && window.DP_AUDIT._meta) || {};
  var STORE_KEY = 'dppo.sim.v1';
  var SCALE_MIN = 95;
  var SCALE_MAX = 100;
  var GUIDE_URL = '/origin-coa-guide';
  var EXT = { catalog: null, config: null };
  var FILE_URLS = {};

  var ORIGINS = {
    us: {
      label: 'US-Made', flags: ['us'],
      title: 'US-Made (synthesized & lyophilized in the US)',
      def: 'Domestically synthesized/compounded in the US.',
      rule: 'Requires domestic batch synthesis and lyophilization documentation on file.',
      api: 'US synthesis (documented)', vial: 'US lyophilization & fill',
    },
    cn_us: {
      label: 'CN API \u00b7 US Vial', flags: ['cn', 'us'],
      title: 'CN API \u2192 US Vial (hybrid supply chain)',
      def: 'Raw API sourced overseas (commonly China), with domestic US handling, lyophilization and/or fulfillment.',
      rule: 'Raw API synthesis is not the same as domestic US finishing. Independent 3rd-party testing is shown separately on the purity bar.',
      api: 'Overseas (commonly China)', vial: 'US handling / lyophilization / fulfillment',
    },
    cn: {
      label: 'CN-Made', flags: ['cn'],
      title: 'CN-Made (imported finished vial)',
      def: 'Overseas/imported finished vials or bulk kits (e.g. multi-vial kits).',
      rule: 'Independent post-import lab testing is shown when available.',
      api: 'China', vial: 'Imported finished vials / bulk kits',
    },
    eu: {
      label: 'EU-Made', flags: ['eu'],
      title: 'EU-Made (EU / UK / Swiss fulfillment)',
      def: 'EU, UK or Swiss fulfillment, priced in \u20ac.',
      rule: 'Shown on European catalog listings with regional fulfillment notes.',
      api: 'Not yet disclosed', vial: 'EU / UK / Swiss fulfillment',
    },
    pending: {
      label: 'Origin Pending', flags: ['pending'],
      title: 'Origin pending',
      def: 'Origin not yet confirmed; outreach/verification pending.',
      rule: 'An origin disclosure questionnaire has been sent to the vendor.',
      api: 'Not yet disclosed', vial: 'Not yet disclosed',
    },
  };
  var ORIGIN_ORDER = ['us', 'cn_us', 'cn', 'eu', 'pending'];
  var SHIPPING_CAVEAT = 'Domestic shipping alone does not prove US raw-API synthesis without batch/origin verification.';

  var TIERS = {
    verified: { label: '3rd-Party Lab Verified', short: '3rd-party verified' },
    listed: { label: '3rd-Party COAs Listed', short: '3rd-party listed' },
    vendor: { label: 'Vendor / In-House COA Only', short: 'Vendor COA only' },
    on_request: { label: 'COA on Request', short: 'COA on request' },
    pending: { label: 'COA Pending \u00b7 Outreach Sent', short: 'COA pending' },
  };
  var TIER_ORDER = ['verified', 'listed', 'vendor', 'on_request', 'pending'];

  var KNOWN_LABS = ['Janoshik Analytical', 'Freedom Diagnostics', 'Kovera Labs', 'MZ Biolabs', 'Proof Point Analytical',
    'Accumark Labs', 'Vanguard Laboratory', 'BioViridian', 'BT Labs', 'ILS Laboratories', 'SafeCert Labs', 'Finnrick',
    'Analytical Formulations', 'AV Analytics', 'BioRegen'];

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtPct(v) {
    var s = Number(v).toFixed(2);
    if (s.charAt(s.length - 1) === '0') s = s.slice(0, -1);
    return s + '%';
  }
  function scalePos(v) {
    return Math.max(0, Math.min(100, ((v - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100));
  }
  function skuKey(vendor, peptide, format, size) {
    return [vendor, peptide, format, size].join('|||');
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function catalogItems() {
    try { if (typeof DATA !== 'undefined' && DATA && DATA.included) return DATA.included; } catch (e) { /* not on this page */ }
    return EXT.catalog;
  }
  function vendorConfig(vendor) {
    try { if (typeof VENDOR_CONFIG !== 'undefined' && VENDOR_CONFIG) return VENDOR_CONFIG[vendor] || {}; } catch (e) { /* not on this page */ }
    return (EXT.config && EXT.config[vendor]) || {};
  }
  function findItem(peptide, format, size) {
    var items = catalogItems() || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.peptide === peptide && it.format === format && it.size === size) return it;
    }
    return null;
  }
  function ensureCatalog() {
    var have = catalogItems();
    var needCfg = false;
    try { needCfg = typeof VENDOR_CONFIG === 'undefined'; } catch (e) { needCfg = true; }
    var jobs = [];
    if (!have) {
      jobs.push(fetch('/data/catalog.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.included) EXT.catalog = j.included; })
        .catch(function () {}));
    }
    if (needCfg && !EXT.config) {
      jobs.push(fetch('/vendor_config.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j) EXT.config = j; })
        .catch(function () {}));
    }
    return Promise.all(jobs);
  }

  // ---------- simulator store (this browser only) ----------
  var _store = null;
  function store() {
    if (_store) return _store;
    try { _store = JSON.parse(window.localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { _store = null; }
    if (!_store || typeof _store !== 'object') _store = {};
    if (!_store.sku || typeof _store.sku !== 'object') _store.sku = {};
    if (!_store.origin || typeof _store.origin !== 'object') _store.origin = {};
    return _store;
  }
  function saveStore() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(store())); } catch (e) { /* private mode: keep in memory */ }
  }
  function notifyChange(detail) {
    try { window.dispatchEvent(new CustomEvent('dppo-change', { detail: detail || {} })); } catch (e) { /* old browsers */ }
  }
  function skuCount(vendor) {
    var n = 0, prefix = vendor + '|||';
    Object.keys(store().sku).forEach(function (k) { if (k.indexOf(prefix) === 0) n++; });
    return n;
  }

  // ---------- origin ----------
  function originKey(vendor) {
    var o = store().origin[vendor] || (AUDIT[vendor] && AUDIT[vendor].origin);
    return ORIGINS[o] ? o : 'pending';
  }

  function starPoints(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var rad = (Math.PI / 5) * i - Math.PI / 2;
      var rr = i % 2 === 0 ? r : r * 0.4;
      pts.push((cx + rr * Math.cos(rad)).toFixed(2) + ',' + (cy + rr * Math.sin(rad)).toFixed(2));
    }
    return pts.join(' ');
  }
  var FLAG_SVG = (function () {
    var usStripes = '';
    for (var y = 0; y < 13; y += 2) usStripes += '<rect y="' + y + '" width="19" height="1" fill="#B22234"/>';
    var euStars = '';
    for (var i = 0; i < 12; i++) {
      var a = (Math.PI / 6) * i;
      euStars += '<circle cx="' + (9.5 + 4 * Math.cos(a)).toFixed(2) + '" cy="' + (6.5 + 4 * Math.sin(a)).toFixed(2) + '" r="0.62" fill="#FFCC00"/>';
    }
    var open = '<svg class="dppo-flag" viewBox="0 0 19 13" aria-hidden="true" focusable="false">';
    return {
      us: open + '<rect width="19" height="13" fill="#fff"/>' + usStripes + '<rect width="7.6" height="7" fill="#3C3B6E"/></svg>',
      cn: open + '<rect width="19" height="13" fill="#DE2910"/><polygon points="' + starPoints(3.3, 3.4, 2.1) + '" fill="#FFDE00"/>' +
        '<polygon points="' + starPoints(6.6, 1.3, 0.6) + '" fill="#FFDE00"/><polygon points="' + starPoints(7.7, 2.6, 0.6) + '" fill="#FFDE00"/>' +
        '<polygon points="' + starPoints(7.7, 4.3, 0.6) + '" fill="#FFDE00"/><polygon points="' + starPoints(6.6, 5.6, 0.6) + '" fill="#FFDE00"/></svg>',
      eu: open + '<rect width="19" height="13" fill="#003399"/>' + euStars + '</svg>',
      pending: '<svg class="dppo-flag dppo-flag-white" viewBox="0 0 13 13" aria-hidden="true" focusable="false"><path d="M2.2 1v11.4" stroke="#CBD5E1" stroke-width="1.1" stroke-linecap="round"/><path d="M2.8 1.4h8.2L9.3 4.1l1.7 2.7H2.8z" fill="#F1F5F9" stroke="#CBD5E1" stroke-width=".55" stroke-linejoin="round"/></svg>',
    };
  })();
  function flagsHtml(o) {
    var f = (ORIGINS[o] || ORIGINS.pending).flags;
    if (f.length === 2) return FLAG_SVG[f[0]] + '<span class="dppo-arrow" aria-hidden="true">\u2192</span>' + FLAG_SVG[f[1]];
    return FLAG_SVG[f[0]];
  }
  function originPill(o, extraClass) {
    var def = ORIGINS[o] || ORIGINS.pending;
    return '<span class="dppo-origin dppo-o-' + o + (extraClass ? ' ' + extraClass : '') + '">' + esc(def.label) +
      '<span class="dppo-flags">' + flagsHtml(o) + '</span></span>';
  }
  function originBadge(vendor, opts) {
    var o = originKey(vendor);
    var def = ORIGINS[o];
    var help = opts && opts.noHelp ? '' :
      '<span class="dppo-q" role="button" tabindex="0" data-dppo-tip="' + o + '" aria-label="What does ' + esc(def.label) + ' mean?">?</span>';
    return '<span class="dppo-origin-wrap">' + originPill(o) + help + '</span>';
  }

  // ---------- purity ----------
  function tierKey(vendor) {
    var a = AUDIT[vendor];
    return a && TIERS[a.coa] ? a.coa : 'pending';
  }
  function purityInfo(vendor, item) {
    var sim = item ? store().sku[skuKey(vendor, item.peptide, item.format, item.size)] : null;
    if (sim) {
      return {
        source: 'sku', tier: sim.tier === 'vendor' ? 'vendor' : 'verified',
        min: sim.purity, max: null, basis: 'exact', labs: sim.lab ? [sim.lab] : [], sim: sim, audit: AUDIT[vendor] || {},
      };
    }
    var a = AUDIT[vendor] || {};
    return {
      source: 'vendor', tier: tierKey(vendor),
      min: isNum(a.purity_min) ? a.purity_min : null, max: isNum(a.purity_max) ? a.purity_max : null,
      basis: a.purity_basis || null, labs: a.labs || [], sim: null, audit: a,
    };
  }
  function numericPurity(info) {
    return isNum(info.min) ? info.min : null;
  }
  function purityValueLabel(info) {
    if (!isNum(info.min)) return '';
    if (info.source === 'sku') return fmtPct(info.min);
    if (info.basis === 'floor') return '\u2265' + fmtPct(info.min);
    if (info.basis === 'avg') return fmtPct(info.min) + ' avg';
    if (isNum(info.max) && info.max > info.min) return fmtPct(info.min).replace('%', '') + '\u2013' + fmtPct(info.max);
    return fmtPct(info.min);
  }
  function labShort(labs) {
    if (!labs || !labs.length) return '';
    return labs[0] + (labs.length > 1 ? ' +' + (labs.length - 1) : '');
  }
  function compactLabel(info) {
    var val = purityValueLabel(info);
    switch (info.tier) {
      case 'verified':
        return '<span class="dppo-p-val">' + esc(val) + ' Purity</span><span class="dppo-p-sep">\u00b7</span>' +
          '<span class="dppo-p-tag">3rd-Party Lab' + (info.labs.length ? ' (' + esc(labShort(info.labs)) + ')' : '') + '</span>';
      case 'vendor':
        return (val ? '<span class="dppo-p-val dppo-amber">' + esc(val) + ' Purity</span><span class="dppo-p-sep">\u00b7</span>' : '') +
          '<span class="dppo-p-tag">Vendor COA only \u00b7 not 3rd-party verified</span>';
      case 'listed':
        return '<span class="dppo-p-tag">3rd-party COAs listed \u00b7 lot keys requested</span>';
      case 'on_request':
        return '<span class="dppo-p-tag">COA on request \u00b7 no public archive</span>';
      default:
        return '<span class="dppo-p-tag">COA Pending \u2014 Purity Sheet Requested</span>';
    }
  }
  function barHtml(info, detailed) {
    var cls = 'dppo-bar dppo-bar-' + info.tier + (detailed ? ' dppo-bar-lg' : '');
    var inner = '';
    var hasValue = isNum(info.min) && (info.tier === 'verified' || info.tier === 'vendor');
    if (hasValue) {
      var lo = scalePos(info.min);
      inner += '<span class="dppo-fill" style="width:' + lo.toFixed(1) + '%"></span>';
      if (info.basis === 'floor') {
        inner += '<span class="dppo-band dppo-band-open" style="left:' + lo.toFixed(1) + '%;width:' + (100 - lo).toFixed(1) + '%"></span>';
      } else if (isNum(info.max) && info.max > info.min) {
        inner += '<span class="dppo-band" style="left:' + lo.toFixed(1) + '%;width:' + (scalePos(info.max) - lo).toFixed(1) + '%"></span>';
      }
    } else {
      cls += ' is-empty';
    }
    inner += '<span class="dppo-tick" style="left:20%"></span><span class="dppo-tick" style="left:40%"></span>' +
      '<span class="dppo-tick" style="left:60%"></span><span class="dppo-tick" style="left:80%"></span>';
    var aria = hasValue ? 'Purity ' + purityValueLabel(info) + ' on a 95 to 100 percent scale' : TIERS[info.tier].label;
    return '<span class="' + cls + '" role="img" aria-label="' + esc(aria) + '">' + inner + '</span>';
  }
  function detailHead(info) {
    var val = purityValueLabel(info);
    var a = info.audit || {};
    switch (info.tier) {
      case 'verified':
        return {
          left: '<span class="dppo-p-val">' + esc(val) + (info.source === 'sku' ? ' HPLC' : '') + '</span>',
          chip: '<span class="dppo-chip dppo-chip-ok">\u2713 3rd-Party COA' + (info.labs.length ? ' \u00b7 ' + esc(labShort(info.labs)) : '') + '</span>',
          foot: info.source === 'sku'
            ? 'Lot: <strong>' + esc(info.sim.lot || '\u2014') + '</strong>' + (info.sim.date ? ' \u00b7 tested ' + esc(info.sim.date) : '')
            : (info.basis === 'range' ? 'Vendor-wide range' : info.basis === 'avg' ? 'Vendor-stated average' : 'Vendor-wide floor') +
              (a.coa_count_label ? ' \u00b7 ' + esc(a.coa_count_label) : ''),
          cta: 'Inspect COA \u2192',
        };
      case 'vendor':
        return {
          left: '<span class="dppo-p-val dppo-amber">' + (val ? esc(val) + (info.source === 'sku' ? ' HPLC' : '') : 'Vendor / In-House COA') + '</span>',
          chip: '<span class="dppo-chip dppo-chip-warn">In-house sheet \u00b7 not 3rd-party</span>',
          foot: info.source === 'sku' ? 'Lot: <strong>' + esc(info.sim.lot || '\u2014') + '</strong>' : '3rd-party report requested',
          cta: 'Inspect COA \u2192',
        };
      case 'listed':
        return {
          left: '<span class="dppo-p-val">3rd-Party COAs Listed</span>',
          chip: '<span class="dppo-chip dppo-chip-ok">Public COA data indexed</span>',
          foot: 'Direct lot verification keys requested',
          cta: 'Inspect COA \u2192',
        };
      case 'on_request':
        return {
          left: '<span class="dppo-p-val dppo-muted">COA on Request</span>',
          chip: '<span class="dppo-chip">No public archive</span>',
          foot: 'Purity sheet requested from vendor',
          cta: 'Request / Attach COA \u2192',
        };
      default:
        return {
          left: '<span class="dppo-p-val dppo-muted">COA Pending \u00b7 Request Sent</span>',
          chip: '<span class="dppo-chip">\u2709 Sheet Requested</span>',
          foot: 'Awaiting HPLC/MS submission',
          cta: 'Request / Attach COA \u2192',
        };
    }
  }
  function dataAttrs(vendor, item) {
    var s = ' data-v="' + esc(vendor) + '"';
    if (item) s += ' data-p="' + esc(item.peptide) + '" data-f="' + esc(item.format) + '" data-s="' + esc(item.size) + '"';
    return s;
  }
  /**
   * opts.detailed  — larger bar with head/foot lines (compound pages, dossier)
   * opts.static    — not clickable (inside the dossier itself)
   */
  function purityBlock(vendor, item, opts) {
    opts = opts || {};
    var info = purityInfo(vendor, item);
    var clickable = !opts.static;
    var open = clickable
      ? '<span class="dppo-purity dppo-t-' + info.tier + (opts.detailed ? ' dppo-detailed' : '') + '" role="button" tabindex="0" data-dppo-dossier' +
        dataAttrs(vendor, item) + ' aria-label="Open COA dossier for ' + esc(vendor) + (item ? ', ' + esc(item.peptide) + ' ' + esc(item.size) : '') + '">'
      : '<span class="dppo-purity dppo-t-' + info.tier + ' dppo-detailed is-static">';
    if (!opts.detailed) {
      var ctaShort = (info.tier === 'pending' || info.tier === 'on_request') ? 'Attach COA' : 'View COA';
      return open + '<span class="dppo-p-line">' + compactLabel(info) +
        (clickable ? '<span class="dppo-p-cta">' + ctaShort + ' \u2192</span>' : '') + '</span>' + barHtml(info, false) + '</span>';
    }
    var h = detailHead(info);
    return open +
      '<span class="dppo-p-head">' + h.left + h.chip + '</span>' +
      barHtml(info, true) +
      '<span class="dppo-p-scale" aria-hidden="true"><span>95%</span><span>96</span><span>97</span><span>98</span><span>99</span><span>100%</span></span>' +
      '<span class="dppo-p-foot"><span>' + h.foot + '</span>' + (clickable ? '<span class="dppo-p-cta">' + h.cta + '</span>' : '') + '</span>' +
      '</span>';
  }
  /** Purity-adjusted $/mg. Only for 3rd-party verified purity, only for plain-mg sizes. */
  function pureMgValue(vendor, item, price) {
    if (!item || !(item.amount_mg > 0) || /[\/+]/.test(item.size || '') || !(price > 0)) return null;
    var info = purityInfo(vendor, item);
    var p = numericPurity(info);
    if (info.tier !== 'verified' || p == null) return null;
    return { value: price / (item.amount_mg * (p / 100)), purity: p, info: info };
  }
  function pureMgHtml(vendor, item, price, opts) {
    var r = pureMgValue(vendor, item, price);
    if (!r) {
      if (opts && opts.showPending && item && item.amount_mg > 0) return '<span class="per-mg dppo-pure-mg is-pending">Pure $/mg pending COA</span>';
      return '';
    }
    var basis = r.info.source === 'sku'
      ? 'the measured ' + fmtPct(r.purity) + ' purity for this lot'
      : r.info.basis === 'range' ? fmtPct(r.purity) + ', the low end of the vendor\u2019s 3rd-party range'
        : fmtPct(r.purity) + ' (vendor-wide 3rd-party figure)';
    return '<span class="per-mg dppo-pure-mg" title="Price \u00f7 (mg \u00d7 purity), at ' + esc(basis) + '">$' + r.value.toFixed(2) + '/pure mg</span>';
  }
  function tierChip(vendor, item) {
    var info = purityInfo(vendor, item);
    return '<span class="dppo-tier dppo-tier-' + info.tier + '">' + esc(TIERS[info.tier].short) + '</span>';
  }

  // ---------- Suppliers page roll-up ----------
  function supplierRollup(vendor, productCount) {
    var info = purityInfo(vendor, null);
    var val = purityValueLabel(info);
    var n = skuCount(vendor);
    var headVal = info.tier === 'verified' ? esc(val)
      : info.tier === 'vendor' ? 'In-house only'
        : info.tier === 'listed' ? 'Listed'
          : info.tier === 'on_request' ? 'On request' : 'Pending';
    return '<div class="dppo-rollup dppo-t-' + info.tier + '">' +
      '<div class="dppo-rollup-head"><span>Catalog purity</span><strong>' + headVal + '</strong></div>' +
      barHtml(info, false) +
      '<div class="dppo-rollup-meta"><span>Lab: ' + (info.labs.length ? esc(labShort(info.labs)) : '\u2014') + '</span>' + tierChip(vendor) + '</div>' +
      (n ? '<div class="dppo-rollup-meta"><span>SKU COAs on file: <strong>' + n + ' / ' + (productCount || 0) + '</strong></span><span class="dppo-sim-tag">simulator</span></div>' : '') +
      '<button type="button" class="dppo-inspect" data-dppo-dossier' + dataAttrs(vendor, null) + '>Inspect COA &amp; Origin</button>' +
      '</div>';
  }

  // ---------- stats ----------
  function stats() {
    var out = { total: 0, origin: {}, tier: {} };
    ORIGIN_ORDER.forEach(function (o) { out.origin[o] = 0; });
    TIER_ORDER.forEach(function (t) { out.tier[t] = 0; });
    Object.keys(AUDIT).forEach(function (v) {
      out.total++;
      out.origin[originKey(v)]++;
      out.tier[tierKey(v)]++;
    });
    return out;
  }

  // ---------- tooltip ----------
  var tipEl = null, tipFor = null;
  function showTip(target) {
    var o = target.getAttribute('data-dppo-tip');
    var def = ORIGINS[o];
    if (!def) return;
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'dppo-tip';
      tipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(tipEl);
    }
    tipEl.innerHTML = '<div class="dppo-tip-head">' + originPill(o) + '</div>' +
      '<p>' + esc(def.def) + '</p><p>' + esc(def.rule) + '</p><p class="dppo-tip-caveat">' + esc(SHIPPING_CAVEAT) + '</p>';
    tipEl.style.display = 'block';
    tipFor = target;
    positionTip();
    target.setAttribute('aria-describedby', 'dppo-tip');
  }
  function positionTip() {
    if (!tipEl || !tipFor) return;
    var r = tipFor.getBoundingClientRect();
    var tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - tw / 2), window.innerWidth - tw - 8);
    var top = r.top - th - 8;
    if (top < 8) top = r.bottom + 8;
    tipEl.style.left = left + 'px';
    tipEl.style.top = top + 'px';
  }
  function hideTip() {
    if (tipEl) tipEl.style.display = 'none';
    if (tipFor) tipFor.removeAttribute('aria-describedby');
    tipFor = null;
  }

  // ---------- dossier drawer ----------
  var overlay = null, lastFocus = null, current = null;
  function ensureDrawer() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'dppo-overlay';
    overlay.hidden = true;
    overlay.innerHTML =
      '<aside class="dppo-drawer" role="dialog" aria-modal="true" aria-labelledby="dppoTitle">' +
      '<header class="dppo-d-head"><div class="dppo-d-titles"><p class="dppo-d-kicker">COA Dossier</p><h2 id="dppoTitle"></h2><div class="dppo-d-sub"></div></div>' +
      '<button type="button" class="dppo-d-close" aria-label="Close COA dossier">\u00d7</button></header>' +
      '<div class="dppo-d-body"></div></aside>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('.dppo-d-close')) { closeDossier(); return; }
      var copy = e.target.closest('[data-dppo-copy]');
      if (copy) {
        var code = copy.getAttribute('data-dppo-copy');
        try { navigator.clipboard && navigator.clipboard.writeText(code).catch(function () {}); } catch (err) { /* ignore */ }
        copy.textContent = 'Copied';
        setTimeout(function () { copy.textContent = code; }, 1300);
        return;
      }
      if (e.target.closest('[data-dppo-open-sim]')) { toggleSim(true); return; }
      if (e.target.closest('[data-dppo-clear-sku]')) { clearSku(); return; }
    });
    overlay.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      var list = Array.prototype.filter.call(f, function (el) { return !el.disabled && el.offsetParent !== null; });
      if (!list.length) return;
      var first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    return overlay;
  }
  function field(label, value, cls) {
    var missing = value == null || value === '';
    return '<div class="dppo-field"><dt>' + esc(label) + '</dt><dd class="' + (missing ? 'is-missing' : (cls || '')) + '">' +
      (missing ? 'Not on file' : value) + '</dd></div>';
  }
  function dossierHtml(vendor, item) {
    var info = purityInfo(vendor, item);
    var a = AUDIT[vendor] || {};
    var o = originKey(vendor);
    var odef = ORIGINS[o];
    var cfg = vendorConfig(vendor);
    var sim = info.sim;
    var html = '';

    // Compound & strength
    if (item) {
      var price = item.prices && item.prices[vendor];
      var perMg = '';
      var pm = price != null ? pureMgValue(vendor, item, price) : null;
      if (price != null && item.amount_mg > 0 && !/[\/+]/.test(item.size || '')) {
        perMg = ' \u00b7 $' + (price / item.amount_mg).toFixed(2) + '/mg' + (pm ? ' \u00b7 <strong>$' + pm.value.toFixed(2) + '/pure mg</strong>' : '');
      }
      html += '<section class="dppo-sec"><h3>Compound &amp; strength</h3><div class="dppo-compound"><strong>' + esc(item.peptide) +
        ' (' + esc(item.size) + ')</strong><span>' + esc(item.format) + (price != null ? ' \u00b7 list $' + Number(price).toFixed(2) : '') + perMg + '</span></div></section>';
    } else {
      html += '<section class="dppo-sec"><h3>Scope</h3><div class="dppo-compound"><strong>Vendor-wide catalog roll-up</strong>' +
        '<span>Open a vendor row on the price list to see one compound and strength.</span></div></section>';
    }

    // Purity
    html += '<section class="dppo-sec"><h3>Purity &amp; verification</h3>' + purityBlock(vendor, item, { detailed: true, static: true }) + '</section>';

    // Analytical fields
    var identity = sim && sim.identity ? '<span class="' + (sim.identity === 'PASS' ? 'dppo-pass' : sim.identity === 'FAIL' ? 'dppo-fail' : '') + '">' + esc(sim.identity) + '</span>' : null;
    var fileVal = null;
    if (sim && sim.file) {
      var url = FILE_URLS[skuKey(vendor, item.peptide, item.format, item.size)];
      fileVal = url ? '<a href="' + url + '" target="_blank" rel="noopener">' + esc(sim.file.name) + '</a>' : esc(sim.file.name) + ' <span class="dppo-dim">(preview this session only)</span>';
    }
    html += '<section class="dppo-sec"><h3>Analytical fields' + (sim ? ' <span class="dppo-sim-tag">simulator</span>' : '') + '</h3><dl class="dppo-fields">' +
      field('HPLC purity', sim ? esc(fmtPct(sim.purity)) : (info.tier === 'verified' && isNum(info.min) ? esc(purityValueLabel(info)) + ' <span class="dppo-dim">vendor-wide</span>' : null)) +
      field('LC-MS identity', identity) +
      field('Measured net fill', sim && isNum(sim.fill_mg) ? esc(sim.fill_mg) + ' mg' + (item && item.amount_mg ? ' <span class="dppo-dim">of ' + esc(item.amount_mg) + ' mg label</span>' : '') : null) +
      field('Endotoxin (LAL)', sim && sim.endotoxin ? esc(sim.endotoxin) : null) +
      field('Heavy metals (ICP-MS)', sim && sim.metals ? esc(sim.metals) : null) +
      field('Lab name', sim ? esc(sim.lab) : (info.labs.length ? esc(info.labs.join(', ')) : null)) +
      field('Lot #', sim ? esc(sim.lot) : null) +
      field('Lab verification key', sim && sim.key ? '<code>' + esc(sim.key) + '</code>' : null) +
      field('Test date', sim && sim.date ? esc(sim.date) : null) +
      field('COA file', fileVal) +
      '</dl>' +
      (sim ? '<p class="dppo-note">Submitted ' + esc(new Date(sim.submitted).toLocaleString()) + ' with the COA upload simulator in this browser. ' +
        '<button type="button" class="dppo-linkbtn" data-dppo-clear-sku>Remove this simulated COA</button></p>' : '') +
      '</section>';

    // Vendor audit
    html += '<section class="dppo-sec"><h3>Vendor audit</h3><dl class="dppo-fields dppo-fields-1">' +
      field('COA status', esc(TIERS[tierKey(vendor)].label)) +
      field('Testing lab(s)', a.labs && a.labs.length ? esc(a.labs.join(', ')) : null) +
      field('Vendor-wide purity', tierKey(vendor) === 'verified' ? esc(purityValueLabel(purityInfo(vendor, null))) : null) +
      field('Public COA archive', a.coa_count_label ? esc(a.coa_count_label) : null) +
      field('Audit notes', a.notes ? esc(a.notes) : null) +
      '</dl><p class="dppo-note">From the ' + esc(AUDIT_META.audited || '') + ' origin &amp; COA audit.</p></section>';

    // Origin & fulfillment
    var ship = cfg.ships_to_label || cfg.shipping_info || '';
    var code = cfg.status === 'approved' && cfg.promo_code ? cfg.promo_code : '';
    html += '<section class="dppo-sec"><h3>Origin &amp; fulfillment</h3>' +
      '<div class="dppo-origin-card">' + originBadge(vendor, { noHelp: true }) +
      '<p>' + esc(odef.def) + ' ' + esc(odef.rule) + '</p><p class="dppo-tip-caveat">' + esc(SHIPPING_CAVEAT) + '</p></div>' +
      '<dl class="dppo-fields">' +
      field('Raw material (API)', esc(odef.api)) +
      field('Finished vial', esc(odef.vial)) +
      field('Shipping region', ship ? esc(ship) : null) +
      field('Affiliate code', code ? '<button type="button" class="dppo-code" data-dppo-copy="' + esc(code) + '">' + esc(code) + '</button>' : null) +
      '</dl></section>';

    // Actions + simulator
    html += '<div class="dppo-actions"><button type="button" class="dppo-btn" data-dppo-open-sim>' +
      (sim ? 'Replace COA (simulator)' : 'Attach / submit COA (simulator)') + '</button>' +
      '<a class="dppo-btn dppo-btn-ghost" href="' + GUIDE_URL + '">Origin &amp; COA guide \u2192</a></div>' +
      '<section class="dppo-sec dppo-sim" hidden></section>';
    return html;
  }
  function renderDossier() {
    if (!current) return;
    var item = current.peptide ? (findItem(current.peptide, current.format, current.size) ||
      { peptide: current.peptide, format: current.format, size: current.size, prices: {} }) : null;
    overlay.querySelector('#dppoTitle').textContent = current.vendor;
    overlay.querySelector('.dppo-d-sub').innerHTML = originBadge(current.vendor) + tierChip(current.vendor, item);
    overlay.querySelector('.dppo-d-body').innerHTML = dossierHtml(current.vendor, item);
    current.item = item;
  }
  function openDossier(opts) {
    if (!opts || !opts.vendor) return;
    ensureDrawer();
    hideTip();
    current = { vendor: opts.vendor, peptide: opts.peptide || null, format: opts.format || null, size: opts.size || null };
    lastFocus = document.activeElement;
    renderDossier();
    overlay.hidden = false;
    document.documentElement.classList.add('dppo-lock');
    requestAnimationFrame(function () { overlay.classList.add('is-open'); });
    overlay.querySelector('.dppo-d-body').scrollTop = 0;
    overlay.querySelector('.dppo-d-close').focus();
    if (opts.simulate) toggleSim(true);
  }
  function closeDossier() {
    if (!overlay || overlay.hidden) return;
    overlay.classList.remove('is-open');
    document.documentElement.classList.remove('dppo-lock');
    setTimeout(function () { overlay.hidden = true; }, 180);
    current = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* gone after redraw */ } }
  }
  function clearSku() {
    if (!current || !current.item) return;
    var key = skuKey(current.vendor, current.item.peptide, current.item.format, current.item.size);
    delete store().sku[key];
    saveStore();
    renderDossier();
    notifyChange({ vendor: current.vendor });
  }

  // ---------- COA upload simulator ----------
  function simFormHtml(pre) {
    pre = pre || {};
    var vendors = Object.keys(AUDIT).sort(function (a, b) { return a.localeCompare(b); });
    var o = pre.vendor ? originKey(pre.vendor) : 'pending';
    var today = new Date().toISOString().slice(0, 10);
    return '<form class="dppo-form" novalidate>' +
      '<div class="dppo-sim-banner"><strong>Live COA upload simulator</strong> Admin / vendor submission flow. ' +
      'Submissions update the rows straight away but are saved <em>in this browser only</em>: nothing is uploaded or shown to other visitors.</div>' +
      '<div class="dppo-grid">' +
      '<label class="dppo-span2">Vendor<select name="vendor" required>' + vendors.map(function (v) {
        return '<option' + (v === pre.vendor ? ' selected' : '') + '>' + esc(v) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="dppo-span2">Compound &amp; mg<select name="sku" required><option value="">Loading catalog\u2026</option></select></label>' +
      '<label>Verification<select name="tier"><option value="verified">3rd-party lab</option><option value="vendor">Vendor in-house</option></select></label>' +
      '<label>Lab name<input name="lab" list="dppoLabs" required placeholder="e.g. Janoshik Analytical" autocomplete="off"></label>' +
      '<label>HPLC purity %<input name="purity" type="number" inputmode="decimal" min="80" max="100" step="0.01" required placeholder="99.41"></label>' +
      '<label>LC-MS identity<select name="identity"><option>PASS</option><option>FAIL</option><option value="">Not tested</option></select></label>' +
      '<label>Measured net fill (mg)<input name="fill_mg" type="number" inputmode="decimal" min="0" step="0.01" placeholder="10.12"></label>' +
      '<label>Lot #<input name="lot" required placeholder="LV-5A10-1188" autocomplete="off"></label>' +
      '<label>Endotoxin (LAL)<input name="endotoxin" placeholder="e.g. &lt;0.5 EU/mg" autocomplete="off"></label>' +
      '<label>Heavy metals (ICP-MS)<input name="metals" placeholder="e.g. Pass (USP &lt;232&gt;)" autocomplete="off"></label>' +
      '<label>Lab verification key<input name="key" placeholder="Key printed on the COA" autocomplete="off"></label>' +
      '<label>Test date<input name="date" type="date" required max="' + today + '"></label>' +
      '<label>Origin badge<select name="origin">' + ORIGIN_ORDER.map(function (k) {
        return '<option value="' + k + '"' + (k === o ? ' selected' : '') + '>' + esc(ORIGINS[k].label) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="dppo-span2">COA file (PDF / PNG / JPG)<input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"></label>' +
      '</div>' +
      '<datalist id="dppoLabs">' + KNOWN_LABS.map(function (l) { return '<option value="' + esc(l) + '">'; }).join('') + '</datalist>' +
      '<p class="dppo-form-msg" role="status" aria-live="polite"></p>' +
      '<div class="dppo-actions"><button type="submit" class="dppo-btn">Publish to row</button>' +
      '<button type="button" class="dppo-btn dppo-btn-ghost" data-dppo-reset-all>Clear all simulator data</button></div>' +
      '</form>';
  }
  function fillSkuOptions(form, vendor, preKey) {
    var sel = form.querySelector('select[name="sku"]');
    var items = (catalogItems() || []).filter(function (i) { return i.prices && vendor in i.prices; });
    items.sort(function (a, b) {
      return a.peptide.localeCompare(b.peptide) || a.format.localeCompare(b.format) || (a.amount_mg || 0) - (b.amount_mg || 0);
    });
    if (!items.length) {
      sel.innerHTML = '<option value="">No listings for this vendor</option>';
      return;
    }
    sel.innerHTML = items.map(function (i) {
      var k = skuKey(vendor, i.peptide, i.format, i.size);
      var done = store().sku[k] ? ' \u2713' : '';
      return '<option value="' + esc(JSON.stringify([i.peptide, i.format, i.size])) + '"' + (k === preKey ? ' selected' : '') + '>' +
        esc(i.peptide + ' \u2014 ' + i.size + ' (' + i.format + ')' + done) + '</option>';
    }).join('');
  }
  function wireSimForm(form, pre) {
    var vendorSel = form.querySelector('select[name="vendor"]');
    var preKey = pre && pre.peptide ? skuKey(pre.vendor, pre.peptide, pre.format, pre.size) : null;
    ensureCatalog().then(function () { fillSkuOptions(form, vendorSel.value, preKey); });
    vendorSel.addEventListener('change', function () {
      fillSkuOptions(form, vendorSel.value, null);
      form.querySelector('select[name="origin"]').value = originKey(vendorSel.value);
    });
    form.querySelector('[data-dppo-reset-all]').addEventListener('click', function () {
      if (!window.confirm('Clear every simulated COA and origin change saved in this browser?')) return;
      _store = { sku: {}, origin: {} };
      saveStore();
      notifyChange({ reset: true });
      if (current) renderDossier();
      var msg = form.querySelector('.dppo-form-msg');
      if (msg) { msg.textContent = 'Simulator data cleared.'; msg.className = 'dppo-form-msg ok'; }
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = form.querySelector('.dppo-form-msg');
      var fd = new FormData(form);
      var vendor = String(fd.get('vendor') || '');
      var skuRaw = String(fd.get('sku') || '');
      var purity = parseFloat(fd.get('purity'));
      var lab = String(fd.get('lab') || '').trim();
      var lot = String(fd.get('lot') || '').trim();
      var date = String(fd.get('date') || '');
      var problems = [];
      if (!vendor || !AUDIT[vendor]) problems.push('vendor');
      if (!skuRaw) problems.push('compound & mg');
      if (!lab) problems.push('lab name');
      if (!(purity >= 80 && purity <= 100)) problems.push('purity (80\u2013100%)');
      if (!lot) problems.push('lot #');
      if (!date) problems.push('test date');
      var file = form.querySelector('input[name="file"]').files[0] || null;
      if (file) {
        var okType = /\.(pdf|png|jpe?g)$/i.test(file.name);
        if (!okType) problems.push('COA file type (PDF, PNG or JPG)');
        if (file.size > 15 * 1024 * 1024) problems.push('COA file size (15 MB max)');
      }
      if (problems.length) {
        msg.textContent = 'Please check: ' + problems.join(', ') + '.';
        msg.className = 'dppo-form-msg err';
        return;
      }
      var sku;
      try { sku = JSON.parse(skuRaw); } catch (err) { sku = null; }
      if (!sku || sku.length !== 3) { msg.textContent = 'Please pick a compound.'; msg.className = 'dppo-form-msg err'; return; }
      var key = skuKey(vendor, sku[0], sku[1], sku[2]);
      var before = purityInfo(vendor, { peptide: sku[0], format: sku[1], size: sku[2] });
      var fill = parseFloat(fd.get('fill_mg'));
      var rec = {
        tier: fd.get('tier') === 'vendor' ? 'vendor' : 'verified',
        purity: Math.round(purity * 100) / 100,
        lab: lab, lot: lot, date: date,
        identity: String(fd.get('identity') || ''),
        fill_mg: isFinite(fill) ? Math.round(fill * 100) / 100 : null,
        endotoxin: String(fd.get('endotoxin') || '').trim(),
        metals: String(fd.get('metals') || '').trim(),
        key: String(fd.get('key') || '').trim(),
        file: file ? { name: file.name, type: file.type, size: file.size } : null,
        submitted: new Date().toISOString(),
      };
      store().sku[key] = rec;
      var origin = String(fd.get('origin') || '');
      if (ORIGINS[origin]) {
        if (origin === (AUDIT[vendor] && AUDIT[vendor].origin)) delete store().origin[vendor];
        else store().origin[vendor] = origin;
      }
      if (file) {
        if (FILE_URLS[key]) { try { URL.revokeObjectURL(FILE_URLS[key]); } catch (err) { /* ignore */ } }
        try { FILE_URLS[key] = URL.createObjectURL(file); } catch (err) { /* ignore */ }
      }
      saveStore();
      var after = TIERS[rec.tier].label + ' (' + fmtPct(rec.purity) + ')';
      notifyChange({ vendor: vendor, key: key });
      if (current && overlay && !overlay.hidden) {
        current = { vendor: vendor, peptide: sku[0], format: sku[1], size: sku[2] };
        renderDossier();
        var note = document.createElement('div');
        note.className = 'dppo-flash';
        note.textContent = 'Row updated: ' + TIERS[before.tier].label + ' \u2192 ' + after + '.';
        overlay.querySelector('.dppo-d-body').prepend(note);
        overlay.querySelector('.dppo-d-body').scrollTop = 0;
      } else {
        msg.textContent = 'Published: ' + vendor + ' \u2014 ' + sku[0] + ' ' + sku[2] + ' is now ' + after + '.';
        msg.className = 'dppo-form-msg ok';
        fillSkuOptions(form, vendor, key);
      }
    });
  }
  function toggleSim(open) {
    if (!overlay || !current) return;
    var sec = overlay.querySelector('.dppo-sim');
    if (!sec) return;
    if (open && sec.hidden) {
      sec.innerHTML = '<h3>Attach COA</h3>' + simFormHtml(current);
      sec.hidden = false;
      wireSimForm(sec.querySelector('form'), current);
      var sim = current.item ? store().sku[skuKey(current.vendor, current.item.peptide, current.item.format, current.item.size)] : null;
      if (sim) prefillForm(sec.querySelector('form'), sim);
    }
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    var first = sec.querySelector('input[name="lab"]');
    if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 250);
  }
  function prefillForm(form, sim) {
    ['lab', 'purity', 'lot', 'date', 'endotoxin', 'metals', 'key', 'fill_mg', 'identity', 'tier'].forEach(function (k) {
      var el = form.elements[k];
      if (el && sim[k] != null) el.value = sim[k];
    });
  }
  /** Mounts the simulator form inline (used by the Origin & COA guide page). */
  function mountSimulator(container, pre) {
    if (!container) return;
    container.innerHTML = simFormHtml(pre || {});
    wireSimForm(container.querySelector('form'), pre || {});
  }

  // ---------- global events (capture: these controls sit inside vendor <a> rows) ----------
  function readTarget(el) {
    return {
      vendor: el.getAttribute('data-v'),
      peptide: el.getAttribute('data-p'),
      format: el.getAttribute('data-f'),
      size: el.getAttribute('data-s'),
    };
  }
  function activate(el, e) {
    if (el.hasAttribute('data-dppo-tip')) {
      e.preventDefault(); e.stopPropagation();
      if (tipFor === el) hideTip(); else showTip(el);
      return true;
    }
    if (el.hasAttribute('data-dppo-dossier')) {
      e.preventDefault(); e.stopPropagation();
      var t = readTarget(el);
      var info = t.peptide ? purityInfo(t.vendor, { peptide: t.peptide, format: t.format, size: t.size }) : null;
      t.simulate = Boolean(info && (info.tier === 'pending' || info.tier === 'on_request') && el.classList.contains('dppo-detailed'));
      openDossier(t);
      return true;
    }
    return false;
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-dppo-tip], [data-dppo-dossier]');
    if (el && (!overlay || !overlay.contains(el) || el.hasAttribute('data-dppo-tip'))) { activate(el, e); return; }
    if (tipFor && !(e.target.closest && e.target.closest('#dppo-tip'))) hideTip();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (tipFor) { hideTip(); return; }
      if (overlay && !overlay.hidden) { closeDossier(); return; }
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var el = e.target.closest && e.target.closest('[data-dppo-tip], [data-dppo-dossier]');
    if (el && el.tagName !== 'BUTTON') activate(el, e);
  }, true);
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest('[data-dppo-tip]');
    if (el && el !== tipFor) showTip(el);
  });
  document.addEventListener('mouseout', function (e) {
    var el = e.target.closest && e.target.closest('[data-dppo-tip]');
    if (el && el === tipFor && !(e.relatedTarget && el.contains(e.relatedTarget))) hideTip();
  });
  document.addEventListener('focusin', function (e) {
    var el = e.target.closest && e.target.closest('[data-dppo-tip]');
    if (el) showTip(el);
  });
  document.addEventListener('focusout', function (e) {
    if (tipFor && e.target === tipFor) hideTip();
  });
  window.addEventListener('scroll', positionTip, { passive: true });

  window.DPPO = {
    ORIGINS: ORIGINS, ORIGIN_ORDER: ORIGIN_ORDER, TIERS: TIERS, TIER_ORDER: TIER_ORDER,
    AUDIT: AUDIT, AUDIT_META: AUDIT_META, SHIPPING_CAVEAT: SHIPPING_CAVEAT,
    esc: esc, fmtPct: fmtPct,
    originKey: originKey, originBadge: originBadge, originPill: originPill, flagsHtml: flagsHtml,
    tierKey: tierKey, tierChip: tierChip, purityInfo: purityInfo, purityValueLabel: purityValueLabel,
    purityBlock: purityBlock, pureMgHtml: pureMgHtml, supplierRollup: supplierRollup, skuCount: skuCount,
    stats: stats, openDossier: openDossier, closeDossier: closeDossier, mountSimulator: mountSimulator,
    ensureCatalog: ensureCatalog,
  };
})();
