/*
 * Purity, Origin & COA module — shared by the legacy pages.
 *
 * lib/legacy-page.ts runs this ahead of each page's own scripts, right after
 * `window.DP_AUDIT = <data/vendor_audit.json>`. It exposes window.DPPO:
 *
 *   DPPO.originBadge(vendor)              origin pill (flag right of the text) + "?" tooltip
 *   DPPO.purityBlock(vendor, item, opts)  95–100% purity bar for one vendor row
 *   DPPO.pureMgHtml(vendor, item, price)  purity-adjusted $/mg (3rd-party verified only)
 *   DPPO.supplierRollup(vendor)           catalog roll-up block for the Suppliers page
 *   DPPO.openDossier({vendor, peptide, format, size})
 *   DPPO.aboutOriginHtml()                the "About origin" panel (client-approved wording)
 *
 * Everything shown comes from the audit data; nothing is stored in the browser.
 */
(function () {
  if (window.DPPO) return;

  var AUDIT = (window.DP_AUDIT && window.DP_AUDIT.vendors) || {};
  var AUDIT_META = (window.DP_AUDIT && window.DP_AUDIT._meta) || {};
  var SCALE_MIN = 95;
  var SCALE_MAX = 100;
  var GUIDE_URL = '/origin-coa-guide';
  var EXT_CONFIG = null;

  // Client-approved wording, used verbatim by the "?" tooltip, the dossier's
  // About origin panel and the About origin panel on /origin-coa-guide.
  var ABOUT_ORIGIN = 'The origin shown is our assumption based on public info, not confirmed by the vendor. Ask the seller for their COA to check.';

  var ORIGINS = {
    us: {
      label: 'US-Made', flags: ['us'],
      title: 'US-Made (synthesized & lyophilized in the US)',
      def: 'Domestically synthesized/compounded in the US.',
      rule: 'Our assumption from public info, not confirmed by the vendor. Ask the seller for their COA to check.',
      api: 'US synthesis (assumed)', vial: 'US lyophilization & fill (assumed)',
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
      def: 'Not enough public info to assume an origin yet.',
      rule: 'Ask the seller where the raw API is made and where the vials are filled.',
      api: 'Not yet disclosed', vial: 'Not yet disclosed',
    },
  };
  var ORIGIN_ORDER = ['us', 'cn_us', 'cn', 'eu', 'pending'];
  var SHIPPING_CAVEAT = 'Domestic shipping alone does not prove US raw-API synthesis without batch/origin verification.';
  // The US-shipping warning only makes sense for origins that involve the US.
  var SHIPPING_CAVEAT_ORIGINS = { us: true, cn_us: true };

  var TIERS = {
    verified: { label: '3rd-Party Lab Verified', short: '3rd-party verified' },
    listed: { label: '3rd-Party COAs Listed', short: '3rd-party listed' },
    vendor: { label: 'Vendor / In-House COA Only', short: 'Vendor COA only' },
    on_request: { label: 'COA on Request', short: 'COA on request' },
    pending: { label: 'COA not on file \u2014 ask the seller', short: 'COA not on file' },
  };
  var TIER_ORDER = ['verified', 'listed', 'vendor', 'on_request', 'pending'];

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
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function catalogItems() {
    try { if (typeof DATA !== 'undefined' && DATA && DATA.included) return DATA.included; } catch (e) { /* not on this page */ }
    return null;
  }
  function hasPageConfig() {
    try { return typeof VENDOR_CONFIG !== 'undefined' && Boolean(VENDOR_CONFIG); } catch (e) { return false; }
  }
  function vendorConfig(vendor) {
    if (hasPageConfig()) return VENDOR_CONFIG[vendor] || {};
    return (EXT_CONFIG && EXT_CONFIG[vendor]) || {};
  }
  // Prices use the vendor's own currency (vendor_config `currency`, USD when
  // absent), formatted like the price rows' fmtMoney: never converted.
  var CURRENCY_PREFIX = { USD: '$', CAD: 'CA$', AUD: 'A$', NZD: 'NZ$', EUR: '\u20ac', GBP: '\u00a3' };
  function vendorCurrency(vendor) {
    return String(vendorConfig(vendor).currency || 'USD').toUpperCase();
  }
  function fmtMoney(v, vendor) {
    var cur = vendorCurrency(vendor);
    var prefix = CURRENCY_PREFIX[cur];
    return prefix ? prefix + Number(v).toFixed(2).replace(/\.00$/, '') : cur + ' ' + Number(v).toFixed(2);
  }
  // Pages without VENDOR_CONFIG (the guide page) load it for the dossier's
  // shipping region and code fields.
  function loadConfig() {
    if (hasPageConfig() || EXT_CONFIG) return Promise.resolve(false);
    return fetch('/vendor_config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) { EXT_CONFIG = j; return true; } return false; })
      .catch(function () { return false; });
  }
  function findItem(peptide, format, size) {
    var items = catalogItems() || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.peptide === peptide && it.format === format && it.size === size) return it;
    }
    return null;
  }

  // ---------- origin ----------
  function originKey(vendor) {
    var o = AUDIT[vendor] && AUDIT[vendor].origin;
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
    var help = opts && opts.noHelp ? '' :
      '<span class="dppo-q" role="button" tabindex="0" data-dppo-tip="' + o + '" aria-label="About origin">?</span>';
    return '<span class="dppo-origin-wrap">' + originPill(o) + help + '</span>';
  }
  /** The "About origin" panel, used in the dossier and on /origin-coa-guide. */
  function aboutOriginHtml(opts) {
    var id = opts && opts.id ? ' id="' + esc(opts.id) + '"' : '';
    return '<div class="dppo-about"' + id + ' role="note" aria-label="About origin">' +
      '<p class="dppo-about-title"><span class="dppo-about-icon" aria-hidden="true">i</span>About origin</p>' +
      '<p class="dppo-about-text">' + esc(ABOUT_ORIGIN) + '</p></div>';
  }

  // ---------- purity ----------
  function tierKey(vendor) {
    var a = AUDIT[vendor];
    return a && TIERS[a.coa] ? a.coa : 'pending';
  }
  function purityInfo(vendor) {
    var a = AUDIT[vendor] || {};
    return {
      tier: tierKey(vendor),
      min: isNum(a.purity_min) ? a.purity_min : null, max: isNum(a.purity_max) ? a.purity_max : null,
      basis: a.purity_basis || null, labs: a.labs || [], audit: a,
    };
  }
  function purityValueLabel(info) {
    if (!isNum(info.min)) return '';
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
        return '<span class="dppo-p-tag">3rd-party COAs listed \u00b7 no lot keys on file</span>';
      case 'on_request':
        return '<span class="dppo-p-tag">COA on request \u00b7 no public archive</span>';
      default:
        return '<span class="dppo-p-tag">COA not on file \u2014 ask the seller</span>';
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
          left: '<span class="dppo-p-val">' + esc(val) + '</span>',
          chip: '<span class="dppo-chip dppo-chip-ok">\u2713 3rd-Party COA' + (info.labs.length ? ' \u00b7 ' + esc(labShort(info.labs)) : '') + '</span>',
          foot: (info.basis === 'range' ? 'Vendor-wide range' : info.basis === 'avg' ? 'Vendor-stated average' : 'Vendor-wide floor') +
            (a.coa_count_label ? ' \u00b7 ' + esc(a.coa_count_label) : ''),
          cta: 'Inspect COA \u2192',
        };
      case 'vendor':
        return {
          left: '<span class="dppo-p-val dppo-amber">' + (val ? esc(val) : 'Vendor / In-House COA') + '</span>',
          chip: '<span class="dppo-chip dppo-chip-warn">In-house sheet \u00b7 not 3rd-party</span>',
          foot: 'No 3rd-party report on file',
          cta: 'Inspect COA \u2192',
        };
      case 'listed':
        return {
          left: '<span class="dppo-p-val">3rd-Party COAs Listed</span>',
          chip: '<span class="dppo-chip dppo-chip-ok">Public COA data indexed</span>',
          foot: 'No lot verification keys on file',
          cta: 'Inspect COA \u2192',
        };
      case 'on_request':
        return {
          left: '<span class="dppo-p-val dppo-muted">COA on Request</span>',
          chip: '<span class="dppo-chip">No public archive</span>',
          foot: 'Ask the seller for the purity sheet',
          cta: 'COA status \u2192',
        };
      default:
        return {
          left: '<span class="dppo-p-val dppo-muted">COA not on file</span>',
          chip: '<span class="dppo-chip">Ask the seller</span>',
          foot: 'No HPLC/MS report on file',
          cta: 'COA status \u2192',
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
    var info = purityInfo(vendor);
    var clickable = !opts.static;
    var open = clickable
      ? '<span class="dppo-purity dppo-t-' + info.tier + (opts.detailed ? ' dppo-detailed' : '') + '" role="button" tabindex="0" data-dppo-dossier' +
        dataAttrs(vendor, item) + ' aria-label="Open COA dossier for ' + esc(vendor) + (item ? ', ' + esc(item.peptide) + ' ' + esc(item.size) : '') + '">'
      : '<span class="dppo-purity dppo-t-' + info.tier + ' dppo-detailed is-static">';
    if (!opts.detailed) {
      var ctaShort = (info.tier === 'pending' || info.tier === 'on_request') ? 'COA status' : 'View COA';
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
    var info = purityInfo(vendor);
    if (info.tier !== 'verified' || !isNum(info.min)) return null;
    return { value: price / (item.amount_mg * (info.min / 100)), purity: info.min, info: info };
  }
  function pureMgHtml(vendor, item, price, opts) {
    var r = pureMgValue(vendor, item, price);
    if (!r) {
      if (opts && opts.showPending && item && item.amount_mg > 0) return '<span class="per-mg dppo-pure-mg is-pending">Pure $/mg needs a COA</span>';
      return '';
    }
    var basis = r.info.basis === 'range'
      ? fmtPct(r.purity) + ', the low end of the vendor\u2019s 3rd-party range'
      : fmtPct(r.purity) + ' (vendor-wide 3rd-party figure)';
    return '<span class="per-mg dppo-pure-mg" title="Price \u00f7 (mg \u00d7 purity), at ' + esc(basis) + '">' + esc(fmtMoney(r.value, vendor)) + '/pure mg</span>';
  }
  function tierChip(vendor) {
    var t = tierKey(vendor);
    return '<span class="dppo-tier dppo-tier-' + t + '">' + esc(TIERS[t].short) + '</span>';
  }

  // ---------- Suppliers page roll-up ----------
  function supplierRollup(vendor) {
    var info = purityInfo(vendor);
    var headVal = info.tier === 'verified' ? esc(purityValueLabel(info))
      : info.tier === 'vendor' ? 'In-house only'
        : info.tier === 'listed' ? 'Listed'
          : info.tier === 'on_request' ? 'On request' : 'Not on file';
    return '<div class="dppo-rollup dppo-t-' + info.tier + '">' +
      '<div class="dppo-rollup-head"><span>Catalog purity</span><strong>' + headVal + '</strong></div>' +
      barHtml(info, false) +
      '<div class="dppo-rollup-meta"><span>Lab: ' + (info.labs.length ? esc(labShort(info.labs)) : '\u2014') + '</span>' + tierChip(vendor) + '</div>' +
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

  // ---------- tooltip ("?" next to each origin badge) ----------
  var tipEl = null, tipFor = null, tipShownAt = 0;
  function showTip(target) {
    if (tipFor !== target) tipShownAt = Date.now();
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'dppo-tip';
      tipEl.setAttribute('role', 'tooltip');
      tipEl.innerHTML = '<p class="dppo-tip-title">About origin</p><p>' + esc(ABOUT_ORIGIN) + '</p>';
      document.body.appendChild(tipEl);
    }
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
      }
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
    var info = purityInfo(vendor);
    var a = AUDIT[vendor] || {};
    var odef = ORIGINS[originKey(vendor)];
    var cfg = vendorConfig(vendor);
    var verifiedVal = info.tier === 'verified' && isNum(info.min) ? esc(purityValueLabel(info)) : null;
    var html = '';

    // Compound & strength
    if (item) {
      var price = item.prices && item.prices[vendor];
      var perMg = '';
      var pm = price != null ? pureMgValue(vendor, item, price) : null;
      if (price != null && item.amount_mg > 0 && !/[\/+]/.test(item.size || '')) {
        perMg = ' \u00b7 ' + esc(fmtMoney(price / item.amount_mg, vendor)) + '/mg' +
          (pm ? ' \u00b7 <strong>' + esc(fmtMoney(pm.value, vendor)) + '/pure mg</strong>' : '');
      }
      html += '<section class="dppo-sec"><h3>Compound &amp; strength</h3><div class="dppo-compound"><strong>' + esc(item.peptide) +
        ' (' + esc(item.size) + ')</strong><span>' + esc(item.format) + (price != null ? ' \u00b7 list ' + esc(fmtMoney(price, vendor)) : '') + perMg + '</span></div></section>';
    } else {
      html += '<section class="dppo-sec"><h3>Scope</h3><div class="dppo-compound"><strong>Vendor-wide catalog roll-up</strong>' +
        '<span>Open a vendor row on the price list to see one compound and strength.</span></div></section>';
    }

    // Purity
    html += '<section class="dppo-sec"><h3>Purity &amp; verification</h3>' + purityBlock(vendor, item, { detailed: true, static: true }) + '</section>';

    // Analytical fields: only what the audit holds; the rest is "Not on file".
    html += '<section class="dppo-sec"><h3>Analytical fields</h3><dl class="dppo-fields">' +
      field('HPLC purity', verifiedVal ? verifiedVal + ' <span class="dppo-dim">vendor-wide</span>' : null) +
      field('LC-MS identity', null) +
      field('Measured net fill', null) +
      field('Endotoxin (LAL)', null) +
      field('Heavy metals (ICP-MS)', null) +
      field('Lab name', info.labs.length ? esc(info.labs.join(', ')) : null) +
      field('Lot #', null) +
      field('Lab verification key', null) +
      field('Test date', null) +
      field('COA file', null) +
      '</dl></section>';

    // Vendor audit
    html += '<section class="dppo-sec"><h3>Vendor audit</h3><dl class="dppo-fields dppo-fields-1">' +
      field('COA status', esc(TIERS[info.tier].label)) +
      field('Testing lab(s)', a.labs && a.labs.length ? esc(a.labs.join(', ')) : null) +
      field('Vendor-wide purity', verifiedVal) +
      field('Public COA archive', a.coa_count_label ? esc(a.coa_count_label) : null) +
      field('Audit notes', a.notes ? esc(a.notes) : null) +
      '</dl><p class="dppo-note">From the ' + esc(AUDIT_META.audited || '') + ' origin &amp; COA audit.</p></section>';

    // About origin + origin & fulfillment
    var ship = cfg.ships_to_label || cfg.shipping_info || '';
    var code = cfg.status === 'approved' && cfg.promo_code ? cfg.promo_code : '';
    html += '<section class="dppo-sec">' + aboutOriginHtml() + '</section>';
    html += '<section class="dppo-sec"><h3>Origin &amp; fulfillment</h3>' +
      '<div class="dppo-origin-card">' + originBadge(vendor, { noHelp: true }) +
      '<p>' + esc(odef.def) + ' ' + esc(odef.rule) + '</p>' +
      (SHIPPING_CAVEAT_ORIGINS[originKey(vendor)] ? '<p class="dppo-tip-caveat">' + esc(SHIPPING_CAVEAT) + '</p>' : '') + '</div>' +
      '<dl class="dppo-fields">' +
      field('Raw material (API)', esc(odef.api)) +
      field('Finished vial', esc(odef.vial)) +
      field('Shipping region', ship ? esc(ship) : null) +
      field('Affiliate code', code ? '<button type="button" class="dppo-code" data-dppo-copy="' + esc(code) + '">' + esc(code) + '</button>' : null) +
      '</dl></section>';

    html += '<div class="dppo-actions"><a class="dppo-btn dppo-btn-ghost" href="' + GUIDE_URL + '">Origin &amp; COA guide \u2192</a></div>';
    return html;
  }
  function renderDossier() {
    if (!current) return;
    var item = current.peptide ? (findItem(current.peptide, current.format, current.size) ||
      { peptide: current.peptide, format: current.format, size: current.size, prices: {} }) : null;
    overlay.querySelector('#dppoTitle').textContent = current.vendor;
    overlay.querySelector('.dppo-d-sub').innerHTML = originBadge(current.vendor) + tierChip(current.vendor);
    overlay.querySelector('.dppo-d-body').innerHTML = dossierHtml(current.vendor, item);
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
    var opened = current;
    loadConfig().then(function (loaded) { if (loaded && current === opened) renderDossier(); });
  }
  function closeDossier() {
    if (!overlay || overlay.hidden) return;
    overlay.classList.remove('is-open');
    document.documentElement.classList.remove('dppo-lock');
    setTimeout(function () { overlay.hidden = true; }, 180);
    current = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* gone after redraw */ } }
  }

  // ---------- global events (capture: these controls sit inside vendor <a> rows) ----------
  function activate(el, e) {
    e.preventDefault(); e.stopPropagation();
    if (el.hasAttribute('data-dppo-tip')) {
      // A tap fires mouseover/focus (which show the tip) just before click,
      // so only a later click on an open tip closes it.
      if (tipFor === el && Date.now() - tipShownAt > 500) hideTip(); else showTip(el);
      return;
    }
    openDossier({
      vendor: el.getAttribute('data-v'),
      peptide: el.getAttribute('data-p'),
      format: el.getAttribute('data-f'),
      size: el.getAttribute('data-s'),
    });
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
    AUDIT: AUDIT, AUDIT_META: AUDIT_META, ABOUT_ORIGIN: ABOUT_ORIGIN, SHIPPING_CAVEAT: SHIPPING_CAVEAT,
    esc: esc, fmtPct: fmtPct,
    originKey: originKey, originBadge: originBadge, originPill: originPill, flagsHtml: flagsHtml, aboutOriginHtml: aboutOriginHtml,
    tierKey: tierKey, tierChip: tierChip, purityInfo: purityInfo, purityValueLabel: purityValueLabel,
    purityBlock: purityBlock, pureMgHtml: pureMgHtml, supplierRollup: supplierRollup,
    stats: stats, openDossier: openDossier, closeDossier: closeDossier,
  };
})();
