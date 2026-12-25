/* Downtown Parking Footprint - the guided story shown in front of the map.
   13 full-screen slides: the question, the measurement, transit, policy, patterns, screening, the AI gap-filling,
   checks, limits, then the map. One wheel gesture, swipe, arrow key or Space moves one slide; F toggles full screen;
   the URL carries #slide-N.
   Motion uses GSAP (vendored in vendor/gsap): Observer for paging, SplitText word masks for headlines and DrawSVG for
   chart lines. With prefers-reduced-motion every slide shows its final state and the map jumps instead of flying.
   Every figure is read from the site's data files when the page loads; the map is driven through window.DPF (app.js). */
(function () {
  'use strict';
  var root = document.getElementById('story');
  if (!root) { return; }
  var G = window.gsap, D = window.DPF || null, html = document.documentElement;
  if (G) { G.registerPlugin.apply(G, [window.Observer, window.SplitText, window.DrawSVGPlugin].filter(Boolean)); }
  var hasSplit = !!(G && window.SplitText), hasDraw = !!(G && window.DrawSVGPlugin);
  var RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function still() { return !G || RM.matches; }
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('s-stage'), dotsEl = $('s-dots'), countEl = $('s-count'), barEl = $('s-bar'), hintEl = $('s-hint'), tipEl = $('s-tip');
  var prevBtn = $('s-prev'), nextBtn = $('s-next');
  var BLUE = '#8fcbff', WARM = '#ffc98a', RISK = '#ff9a66', LOT = '#e9a577', CAND = '#a9d4e6', BG = '#04070d';
  var FIELD_ACRES = 1.322;
  var ROUNDS = [[43, null, 467], [61, null, 450], [53, null, 190], [80, null, 250], [76, null, 51], [87, 58, 74], [94, 61, 300], [92, 60, 300]];
  var WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

  function fmt(n, d) { return Number(n).toLocaleString('en-US', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); }
  function pct(x, d) { return fmt(x * 100, d == null ? 1 : d) + '%'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function attr(s) { return esc(s); }
  function num(v, d) { return (v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(d == null ? 2 : d); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function A(o) { var s = ''; for (var k in o) { if (o[k] != null && o[k] !== false) { s += ' ' + k + '="' + o[k] + '"'; } } return s; }
  function narrow() { return window.innerWidth <= 760; }
  function phoneLandscape() { return window.innerHeight <= 520 && window.innerWidth > window.innerHeight; }
  function nm(c) { return c.id === 'newyork' ? 'Manhattan' : c.name; }
  function month(iso) { var m = /^(\d{4})-(\d{2})/.exec(iso || ''); return m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + m[1] : ''; }
  function clip(s, px, fs) { var n = Math.floor(px / (fs * 0.54)); return s.length > n ? s.slice(0, Math.max(1, n - 1)).replace(/[\s·/,-]+$/, '') + '\u2026' : s; }
  function getJSON(u) { return fetch(u).then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); }); }

  /* ---------------- data: everything the slides say is computed here ---------------- */
  var X = null;
  function compute(idx, tr, pl, bench) {
    var cs = idx.cities, by = {};
    cs.forEach(function (c) { by[c.id] = c; });
    function sum(f) { return cs.reduce(function (a, c) { return a + (f(c) || 0); }, 0); }
    return {
      cities: cs, by: by, n: cs.length, median: idx.medianShare, osm: month(idx.osmFetched),
      acres: sum(function (c) { return c.stats.parkingAcres; }), lots: sum(function (c) { return c.stats.lots; }),
      aiLots: sum(function (c) { return c.stats.aiLots; }), aiAcres: sum(function (c) { return c.stats.aiAcres; }),
      lowCov: cs.filter(function (c) { return c.lowCoverage; }).length,
      sorted: cs.slice().sort(function (a, b) { return b.stats.share - a.stats.share; }),
      tr: tr, pl: pl, bench: bench,
      trDate: tr ? month((/\d{4}-\d{2}-\d{2}/.exec(tr.summary.stations) || [''])[0]) : '',
      plDate: pl ? (/\d{4}-\d{2}-\d{2}/.exec(pl.sources.policy) || [''])[0] : ''
    };
  }
  function longDate(iso) { var d = new Date(iso + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  var dataP = Promise.all([
    D ? new Promise(function (res) { D.onReady(res); }).then(function () { return { cities: D.S.cities, medianShare: D.S.medianShare, osmFetched: D.S.osmFetched }; }) : getJSON('data/index.json'),
    D ? D.loadTransit() : getJSON('data/transit.json').catch(function () { return null; }),
    D ? D.loadPlanning() : getJSON('data/planning.json').catch(function () { return null; }),
    D ? D.loadBench().then(function (b) { return b && b.all; }) : getJSON('data/benchmark.json').catch(function () { return null; })
  ]).then(function (r) { X = compute(r[0], r[1], r[2], r[3]); return X; });

  /* ---------------- slide content helpers ---------------- */
  function big(to, dec, suf, unit, pre) {
    var v = (pre || '') + fmt(to, dec) + (suf || '');
    return '<div class="s-big"><span class="s-num"' + A({ 'data-to': to, 'data-dec': dec || 0, 'data-suf': suf || null, 'data-pre': pre || null }) + '>' + v + '</span>' + (unit ? '<span class="s-unit">' + unit + '</span>' : '') + '</div>';
  }
  function P(h) { return '<p class="s-p">' + h + '</p>'; }
  function more(h) { return '<p class="s-p s-more">' + h + '</p>'; }
  function src(h) { return '<p class="s-src">' + h + '</p>'; }
  function chart(k) { return '<div class="s-chart" data-chart="' + k + '"></div>'; }
  function swatch(kind, color) {
    var s = '<svg viewBox="0 0 14 14" aria-hidden="true">';
    if (kind === 'sq') { s += '<rect x="2" y="2" width="10" height="10" rx="2" fill="' + color + '"/>'; }
    else if (kind === 'sqo') { s += '<rect x="2" y="2" width="10" height="10" rx="2" fill="' + LOT + '" stroke="#fff" stroke-width="1.6"/>'; }
    else if (kind === 'dash') { s += '<line x1="1" x2="13" y1="7" y2="7" stroke="#fff" stroke-width="1.6" stroke-dasharray="3 2"/>'; }
    else if (kind === 'dot') { s += '<circle cx="7" cy="7" r="5" fill="' + color + '" stroke="' + BG + '" stroke-width="1"/>'; }
    else if (kind === 'ring') { s += '<circle cx="7" cy="7" r="4.4" fill="none" stroke="' + color + '" stroke-width="1.7"/>'; }
    else if (kind === 'line') { s += '<line x1="1" x2="13" y1="7" y2="7" stroke="' + color + '" stroke-width="2.4" stroke-linecap="round"/>'; }
    else if (kind === 'dashl') { s += '<line x1="1" x2="13" y1="7" y2="7" stroke="' + color + '" stroke-width="1.6" stroke-dasharray="2.5 2"/>'; }
    else if (kind === 'dashsq') { s += '<rect x="2" y="2" width="10" height="10" rx="1.5" fill="' + color + '" fill-opacity=".25" stroke="' + color + '" stroke-width="1.4" stroke-dasharray="2.5 1.6"/>'; }
    return s + '</svg>';
  }
  function legend(items) { return '<div class="s-legend">' + items.map(function (it) { return '<span>' + swatch(it[0], it[1]) + it[2] + '</span>'; }).join('') + '</div>'; }
  var ICON_ARROW = '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  /* ---------------- the slides ---------------- */
  // color: label color. blue = measurement and method, orange = the parking itself, warm = policy and opportunity, risk = limits
  var SL = [
    { key: 'cover', label: 'Start', static: true, scene: { view: 'us', dots: 'share' } },
    { key: 'definition', label: '1 · Definition', color: BLUE, title: 'First, where is downtown?',
      scene: { view: 'city', id: 'stlouis', show: { outline: 'strong', core: true } },
      body: function (x) {
        var c = x.by.stlouis, s = c.stats;
        return P('Every city gets the same rule: the connected area where jobs reach at least <b>25 per acre</b>, from census-block data on a 250 m grid. In St. Louis that covers ' +
            fmt(s.downtownSqMi, 2) + ' square miles and ' + fmt(Math.round(s.jobs / 1000)) + ',000 jobs.') +
          legend([['line', '#f5f7fa', 'Downtown boundary'], ['ring', '#f5f7fa', 'Core: densest job cell']]) +
          more('City-drawn downtown boundaries differ in size and purpose, so one job-density rule keeps 50 cities comparable.') +
          src('U.S. Census Bureau, LEHD LODES 8 workplace jobs (' + s.lodesYear + ')');
      } },
    { key: 'footprint', label: '2 · Footprint', color: LOT, title: 'Surface lots cover 18% of downtown St. Louis',
      titleFn: function (x) { return 'Surface lots cover ' + pct(x.by.stlouis.stats.share, 0) + ' of downtown St. Louis'; },
      scene: { view: 'city', id: 'stlouis', show: { outline: 'soft', core: true, lots: true } },
      body: function (x) {
        var c = x.by.stlouis, s = c.stats;
        return big(s.share * 100, 1, '%', 'of downtown land, rank ' + c.rank + ' of ' + x.n) +
          P(fmt(s.parkingAcres, 1) + ' acres in ' + fmt(s.lots) + ' lots, about ' + fmt(s.parkingAcres / FIELD_ACRES) + ' football fields. Each orange shape is a lot mapped in OpenStreetMap.') +
          more('Garages, underground and street parking are not counted, and lots missing from the map are missing here, so this is a lower bound.') +
          src('OpenStreetMap, amenity=parking (surface), fetched ' + x.osm);
      } },
    { key: 'fifty', label: '3 · Fifty downtowns', color: LOT, wide: true, title: 'Across 50 downtowns, about 1 acre in 11',
      titleFn: function (x) { return 'Across ' + x.n + ' downtowns, about 1 acre in ' + Math.round(1 / x.median); },
      scene: { view: 'us', dots: 'share' },
      body: function (x) {
        var s = x.sorted, n = s.length;
        return P('The median downtown gives <b>' + pct(x.median) + '</b> of its land to surface lots. ' + nm(s[0]) + ', ' + nm(s[1]) + ' and ' + nm(s[2]) + ' are highest; ' +
            nm(s[n - 1]) + ', ' + nm(s[n - 2]) + ' and ' + nm(s[n - 3]) + ' lowest.') +
          chart('rank') + legend([['sqo', '', 'St. Louis'], ['dash', '', 'Median']]) +
          src('Share = mapped surface-lot area ÷ all downtown land, streets included. Hover or tap a bar.');
      } },
    { key: 'transit', label: '4 · Transit', color: BLUE, wide: true, title: '30% of it is a 5\u2011minute walk from rail',
      titleFn: function (x) { return pct(x.tr.summary.w5Share, 0) + ' of it is a 5\u2011minute walk from rail'; },
      scene: { view: 'city', id: 'stlouis', show: { outline: 'soft', lots: true, stations: true, walk: true } },
      body: function (x) {
        var t = x.tr.summary;
        return P('<b>' + fmt(t.w5ParkingAcres) + ' acres</b> of downtown surface parking lie within 400 m of a metro, light-rail, commuter-rail or people-mover station, and ' +
            fmt(t.w10ParkingAcres) + ' acres (' + pct(t.w10Share, 0) + ') within 800 m. ' + t.citiesWithoutRail + ' of the ' + x.n + ' downtowns have no such station.') +
          chart('transit') +
          legend([['dot', BLUE, 'Rail station'], ['sq', 'rgba(143,203,255,.38)', 'Within 400 m'], ['dashl', BLUE, '800 m edge'], ['ring', BLUE, 'Streetcar stop (not counted)']]) +
          more('Counting streetcar stops too, ' + pct(t.w5WithStreetcarShare, 0) + ' is within 400 m. The map shows downtown St. Louis and its MetroLink stations.') +
          src('Stations: OpenStreetMap, ' + x.trDate + '. Straight-line distance; Amtrak-only stations left out. Shares use ' + fmt(t.parkingAcres) + ' acres of lots with overlaps counted once.');
      } },
    { key: 'stations', label: '5 · Station areas', color: WARM, wide: true, title: 'Some stations are ringed by parking',
      scene: function (x) { var t = x.tr.topStations[0]; return { view: 'city', id: t.city, at: [t.lon, t.lat], radius: 720, show: { outline: 'soft', lots: true, stations: true, ring: true } }; },
      body: function (x) {
        var top = x.tr.topStations, t = top[0], cnt = {}, best = null;
        top.slice(0, 6).forEach(function (s) { cnt[s.city] = (cnt[s.city] || 0) + 1; if (!best || cnt[s.city] > cnt[best]) { best = s.city; } });
        return P('Around ' + esc(t.name) + ' in ' + esc(t.cityName) + ', <b>' + fmt(t.parkingAcres400, 1) + ' acres</b> of the 400 m circle are surface lots, ' + pct(t.parkingShare400, 0) +
            ' of its area. These are the ten station areas with the most parking; select one to fly there.') +
          chart('stations') +
          legend([['ring', '#f5f7fa', '400 m around the station'], ['dot', BLUE, 'Station'], ['sq', LOT, 'Surface lot']]) +
          (cnt[best] > 1 ? more(esc(x.by[best].name) + ' has ' + WORDS[cnt[best]] + ' of the top six. Land this close to a station is where transit-oriented development is usually aimed.') : '') +
          src('Acres of surface parking within 400 m of each station. Circles can overlap, so station figures do not add up.');
      } },
    { key: 'policy', label: '6 · Policy', color: WARM, wide: true, title: 'Most of these downtowns no longer require parking',
      scene: { view: 'us', dots: 'policy' },
      body: function (x) {
        var p = x.pl.policySummary, k = { citywide: 0, removed: 0, near: 0, reduced: 0 };
        x.cities.forEach(function (c) { var q = x.pl.cities[c.id].policy; if (q.citywideRemoval) { k.citywide++; } else if (q.downtownMinimums === 'removed') { k.removed++; } else if (q.downtownMinimums === 'removed near transit') { k.near++; } else { k.reduced++; } });
        return big(p.downtownRemoved, 0, '', 'of ' + x.n + ' downtowns have removed minimum parking requirements') +
          P(p.downtownNearTransit + ' more removed them near transit. <b>' + p.citywide + ' cities</b> have ended them citywide, ' + p.citywideSince2017 + ' since 2017:') +
          chart('policy') +
          legend([['dot', WARM, 'Ended citywide (' + k.citywide + ')'], ['dot', BLUE, 'Ended for downtown (' + k.removed + ')'], ['ring', BLUE, 'Near transit only (' + k.near + ')'], ['ring', '#9ba7b6', 'Reduced (' + k.reduced + ')']]) +
          more('Ending a requirement does not remove a lot that already exists; it stops requiring new ones.') +
          src('Parking Reform Network, Parking Reform Map, reforms adopted as of ' + longDate(x.plDate) + '. Map dots use the same symbols.');
      } },
    { key: 'patterns', label: '7 · Patterns', color: BLUE, wide: true, title: 'Parking share falls as job density rises',
      scene: { view: 'us', dots: 'share' },
      body: function (x) {
        var c = x.pl.correlations.jobsPerAcre, p = x.pl.policySummary;
        return P('Downtowns with more jobs per acre give less land to surface lots (Spearman ρ = ' + num(c.rho) + ', 95% CI ' + num(c.ci95[0]) + ' to ' + num(c.ci95[1]) + ', n = ' + c.n + '). ' +
            'Cities that ended minimums citywide have a median share of ' + pct(p.shareCitywide.median) + ', the rest ' + pct(p.shareOthers.median) + ': a gap that could be chance (p = ' + p.permutationP.toFixed(2) + ').') +
          chart('scatter') +
          legend([['dot', WARM, 'Ended minimums citywide'], ['ring', BLUE, 'Other cities']]) +
          more('This is correlation, not cause: job density, land value and parking shape each other. Manhattan is left out as a special case.') +
          src('LODES 8 jobs, PRN reform map. Spearman correlation with 2,000 bootstrap resamples; permutation test with 10,000 shuffles.');
      } },
    { key: 'screening', label: '8 · Screening', color: BLUE, wide: true, title: '13,346 lots in, 98 candidates out',
      titleFn: function (x) { var f = x.pl.funnel.counts; return fmt(f[0]) + ' lots in, ' + fmt(f[f.length - 1]) + ' candidates out'; },
      scene: { view: 'city', id: 'indianapolis', show: { outline: 'soft', core: true, lots: 'cand' } },
      body: function (x) {
        var ind = x.by.indianapolis;
        return P('Four checks, each adjustable on the map: size, distance to the job core, a transit stop nearby, and denser surroundings than the downtown median. ' +
            'In ' + ind.name + ', ' + WORDS[ind.stats.candidates['4']] + ' lots pass all four (blue on the map).') +
          chart('funnel') +
          legend([['sq', CAND, 'Passes all four checks'], ['sq', '#4a4a50', 'Other mapped lots']]) +
          more('A candidate is a lot worth a closer look, not a feasible site: zoning, ownership and contamination are not checked.') +
          src('OpenStreetMap lots, buildings and stops; job core from LODES 8. Thresholds are the map\u2019s defaults.');
      } },
    { key: 'ai', label: '9 · Filling gaps', color: BLUE, wide: true, title: 'An AI model found 534 lots the map was missing',
      titleFn: function (x) { return 'An AI model found ' + fmt(x.aiLots) + ' lots the map was missing'; },
      scene: { view: 'city', id: 'atlanta', show: { outline: 'soft', lots: 'dim', ai: true } },
      body: function (x) {
        var a = x.by.atlanta.stats, tot = ROUNDS.reduce(function (s, r) { return s + r[2]; }, 0);
        return P('A U-Net segmentation model on aerial imagery proposed lots that OpenStreetMap lacks. Over 8 review rounds it made ' + fmt(tot) +
            ' proposals; each round\u2019s answers retrained it, and the share of real lots rose from ' + ROUNDS[0][0] + '% to ' + ROUNDS[7][0] + '%.') +
          chart('rounds') +
          legend([['dashsq', LOT, 'Found by the model, confirmed by a reviewer'], ['sq', 'rgba(233,165,119,.35)', 'Lots already in OpenStreetMap']]) +
          more('Confirmed lots (' + fmt(x.aiAcres) + ' acres in all) are reported separately, never mixed into the main figure. In Atlanta, ' + a.aiLots + ' of them (dashed) add ' + fmt(a.aiAcres) +
            ' acres and raise the share from ' + pct(a.share) + ' to ' + pct(a.shareWithAi) + '.') +
          src('USDA NAIP imagery. U-Net with a MobileNet encoder, trained in the browser with TensorFlow.js.');
      } },
    { key: 'checks', label: '10 · Checks', color: BLUE, wide: true, title: 'The ranking holds under other rules',
      scene: { view: 'us', dots: 'share' },
      body: function (x) {
        var b = x.bench, ss = x.pl.sensitivitySummary;
        return P('Measured the Parking Reform Network\u2019s way, on its boundaries, this data ranks the ' + b.cities.length + ' shared cities much like PRN\u2019s published figures (Spearman <b>' +
            b.summary.prnMethodOurData.spearman.toFixed(2) + '</b>). Moving every downtown edge by one grid cell barely changes the site\u2019s own ranking:') +
          chart('prn') +
          '<div class="s-chips"><span>Edges out 1 cell · ρ <b>' + ss.dilated.spearman.toFixed(2) + '</b></span><span>Edges in 1 cell · ρ <b>' + ss.eroded.spearman.toFixed(2) +
          '</b></span><span>PRN boundaries · ρ <b>' + ss.prnBoundary.spearman.toFixed(2) + '</b></span></div>' +
          src('Parking Reform Network parking lot map (MIT License). PRN counts garages too and divides by 75% of its boundary.');
      } },
    { key: 'limits', label: '11 · Limits', color: RISK, title: 'What this cannot tell you',
      scene: { view: 'us', dots: 'share' },
      body: function (x) {
        return '<ul class="s-list">' +
          '<li><b>A lower bound.</b> Only lots in OpenStreetMap count, and ' + x.lowCov + ' downtowns may be under-mapped.</li>' +
          '<li><b>Straight lines.</b> Walk zones are circles, not street routes, and train frequency is not considered.</li>' +
          '<li><b>Stations as mapped.</b> The station list comes from OpenStreetMap and was checked by hand only for obvious errors.</li>' +
          '<li><b>No occupancy, ownership or zoning.</b> A candidate is a lot to look at, not a feasible site.</li>' +
          '<li><b>Adoption, not effect.</b> Reform dates come from one tracker and say nothing about what was built afterwards.</li></ul>' +
          src('The full list is under Limitations on the map page.');
      } },
    { key: 'yourturn', label: '12 · Your turn', color: WARM, title: 'Explore any of the 50 downtowns',
      scene: { view: 'us', dots: 'share' },
      body: function () {
        return P('Pick a city, turn on the walk zones around its stations, and change the screening thresholds. Every figure traces back to open data and a script in the repository.') +
          '<div class="s-btns"><button class="s-glass s-btn primary" data-act="map">Open the map ' + ICON_ARROW + '</button>' +
          '<a class="s-glass s-btn" href="case-study/index.html">Case study</a><button class="s-glass s-btn" data-act="method">Method</button>' +
          '<a class="s-glass s-btn" href="data/summary.csv" download>Data (CSV)</a></div>' +
          src('Code and data: <a href="https://github.com/terryboxuanxu/downtown-parking-footprint" target="_blank" rel="noopener">github.com/terryboxuanxu/downtown-parking-footprint</a>');
      } }
  ];
  var N = SL.length;

  /* ---------------- charts (SVG drawn at the column's pixel width, so text stays readable on phones) ---------------- */
  function svgOpen(w, h, label) { return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + attr(label) + '">'; }
  function chartH(base) {
    var h = window.innerHeight;
    if (narrow()) { return Math.round(Math.max(88, Math.min(base * 0.62, h * 0.16))); }
    if (phoneLandscape()) { return Math.round(Math.max(76, Math.min(base * 0.55, h * 0.28))); }
    return Math.round(Math.max(118, Math.min(base, h * 0.26)));
  }
  function gridY(s, ticks, y, x0, x1, f) {
    ticks.forEach(function (t) { var yy = r1(y(t)); s.push('<line' + A({ x1: x0, x2: x1, y1: yy, y2: yy, stroke: 'rgba(255,255,255,.08)' }) + '/><text' + A({ x: x0 - 6, y: yy + 4, 'text-anchor': 'end' }) + '>' + f(t) + '</text>'); });
  }
  var CH = {};
  CH.rank = function (x, w) {
    var h = chartH(196), m = { l: 30, r: 2, t: 22, b: 18 }, cs = x.sorted, n = cs.length, s = [];
    var max = Math.ceil(cs[0].stats.share * 20 + 1e-6) / 20, iw = w - m.l - m.r, ih = h - m.t - m.b, bw = iw / n, gap = Math.min(2, bw * 0.3);
    function y(v) { return m.t + ih - v / max * ih; }
    s.push(svgOpen(w, h, 'Bar chart of the share of downtown land in surface parking for ' + n + ' downtowns, from ' + pct(cs[0].stats.share) + ' in ' + nm(cs[0]) + ' to ' +
      pct(cs[n - 1].stats.share) + ' in ' + nm(cs[n - 1]) + '. Median ' + pct(x.median) + '.'));
    var ticks = []; for (var t = 0; t <= max + 1e-9; t += 0.1) { ticks.push(t); }
    gridY(s, ticks, y, m.l, w - m.r, function (t) { return Math.round(t * 100) + '%'; });
    cs.forEach(function (c, i) {
      var v = c.stats.share, x0 = m.l + i * bw, me = c.id === 'stlouis';
      s.push('<g class="bar"' + A({ 'data-tip': attr('<b>' + esc(nm(c)) + '</b><br>' + pct(v) + ' of downtown land · rank ' + (i + 1) + ' of ' + n) }) + '><rect' +
        A({ x: r1(x0), y: m.t, width: r1(bw), height: ih, fill: 'transparent' }) + '/><rect class="b a-bar-y"' +
        A({ x: r1(x0 + gap / 2), y: r1(y(v)), width: r1(Math.max(1, bw - gap)), height: r1(m.t + ih - y(v)), rx: r1(Math.min(2, bw / 4)), fill: LOT, 'fill-opacity': me ? 1 : 0.6,
          stroke: me ? '#fff' : null, 'stroke-width': me ? 1.3 : null }) + '/></g>');
    });
    var ym = r1(y(x.median));
    s.push('<line class="a-grow-x"' + A({ x1: m.l, x2: w - m.r, y1: ym, y2: ym, stroke: '#fff', 'stroke-opacity': 0.85, 'stroke-dasharray': '4 3', 'pointer-events': 'none' }) + '/>');
    s.push('<text class="lab a-fade"' + A({ x: w - m.r, y: ym - 6, 'text-anchor': 'end' }) + '>Median ' + pct(x.median) + '</text>');
    s.push('<text class="lab a-fade"' + A({ x: m.l + 1, y: r1(y(cs[0].stats.share) - 7) }) + '>' + esc(nm(cs[0])) + ' ' + pct(cs[0].stats.share) + '</text>');
    s.push('<text class="a-fade"' + A({ x: m.l, y: h - 3 }) + '>Highest</text><text class="a-fade"' + A({ x: w - m.r, y: h - 3, 'text-anchor': 'end' }) + '>Lowest: ' + esc(nm(cs[n - 1])) + ' ' + pct(cs[n - 1].stats.share) + '</text>');
    return s.join('') + '</svg>';
  };
  CH.transit = function (x, w) {
    var su = x.tr.summary, tot = su.parkingAcres, a = su.w5ParkingAcres, b = su.w10ParkingAcres - a, c = tot - su.w10ParkingAcres;
    var sm = narrow(), h = sm ? 70 : 82, by = 26, bh = sm ? 18 : 22, x0 = 0, s = [];
    s.push(svgOpen(w, h, 'Stacked bar: ' + pct(a / tot, 0) + ' of downtown surface parking is within 400 m of a rail station, ' + pct(b / tot, 0) + ' between 400 and 800 m, ' + pct(c / tot, 0) + ' farther away or in downtowns without rail.'));
    [{ v: a, k: 'Within 400 m', f: BLUE, o: 1 }, { v: b, k: '400\u2013800 m', f: BLUE, o: 0.42 }, { v: c, k: sm ? 'Farther / no rail' : 'Farther, or no rail', f: '#ffffff', o: 0.13 }].forEach(function (g) {
      var sw = g.v / tot * w;
      s.push('<g' + A({ 'data-tip': attr('<b>' + g.k + '</b><br>' + fmt(g.v) + ' acres · ' + pct(g.v / tot, 1) + ' of downtown surface parking') }) + '>' +
        '<rect' + A({ x: r1(x0), y: 0, width: r1(sw), height: h, fill: 'transparent' }) + '/>' +
        '<rect class="a-bar-x"' + A({ x: r1(x0), y: by, width: r1(Math.max(0, sw - 3)), height: bh, rx: 3, fill: g.f, 'fill-opacity': g.o }) + '/>' +
        '<text class="big a-fade"' + A({ x: r1(x0), y: by - 9 }) + '>' + pct(g.v / tot, 0) + '</text>' +
        '<text class="lab a-fade"' + A({ x: r1(x0), y: by + bh + 16 }) + '>' + g.k + '</text></g>');
      x0 += sw;
    });
    return s.join('') + '</svg>';
  };
  CH.stations = function (x, w) {
    var top = x.tr.topStations.slice(0, 10), sm = narrow(), rh = sm ? 19 : 24, fs = sm ? 11 : 12, h = top.length * rh + 2, s = [];
    var lw = Math.round(Math.min(250, w * 0.5)), bwid = w - lw - 52, max = top[0].parkingAcres400;
    s.push(svgOpen(w, h, 'Bar chart of the ten rail stations with the most surface parking within 400 m, led by ' + top[0].name + ' in ' + top[0].cityName + ' with ' + fmt(top[0].parkingAcres400, 1) + ' acres.'));
    top.forEach(function (t, i) {
      var y0 = i * rh, bl = Math.max(2, t.parkingAcres400 / max * bwid), label = clip(t.name + ' · ' + t.cityName, lw - 10, fs);
      s.push('<g class="row click' + (i === 0 ? ' on' : '') + '"' + A({ 'data-st': i, tabindex: 0, role: 'button', 'aria-label': attr('Fly to ' + t.name + ', ' + t.cityName),
        'data-tip': attr('<b>' + esc(t.name) + '</b> · ' + esc(t.cityName) + '<br>' + esc(t.modes.join(', ')) + (t.network ? ' · ' + esc(t.network) : '') + '<br>' + fmt(t.parkingAcres400, 1) +
          ' acres of surface parking within 400 m (' + pct(t.parkingShare400, 0) + ' of the circle)<br>' + t.lots400 + ' lots, ' + t.lotsOver1Acre + ' over 1 acre') }) + '>' +
        '<rect' + A({ x: 0, y: y0, width: w, height: rh, fill: 'transparent' }) + '/>' +
        '<text class="lab"' + A({ x: 0, y: y0 + rh / 2 + 4, style: sm ? 'font-size:11px' : 'font-size:12px' }) + '>' + esc(label) + '</text>' +
        '<rect class="b a-bar-x"' + A({ x: lw, y: y0 + (sm ? 4 : 5), width: r1(bl), height: rh - (sm ? 8 : 10), rx: 3, fill: LOT, 'fill-opacity': 0.62 }) + '/>' +
        '<text class="a-fade"' + A({ x: r1(lw + bl + 6), y: y0 + rh / 2 + 4 }) + '>' + fmt(t.parkingAcres400, 1) + ' ac</text></g>');
    });
    return s.join('') + '</svg>';
  };
  CH.policy = function (x, w) {
    var rows = [];
    x.cities.forEach(function (c) { var q = x.pl.cities[c.id] && x.pl.cities[c.id].policy; if (q && q.citywideRemoval) { rows.push({ c: c, y: q.citywideRemovalYear || 0 }); } });
    rows.sort(function (a, b) { return a.y - b.y || (a.c.name < b.c.name ? -1 : 1); });
    var yrs = rows.filter(function (r) { return r.y; }).map(function (r) { return r.y; }), y0 = Math.min.apply(null, yrs), y1 = Math.max.apply(null, yrs), cols = [0];
    for (var yr = y0; yr <= y1; yr++) { cols.push(yr); }
    var stack = {}, maxS = 0; rows.forEach(function (r) { r.k = stack[r.y] = (stack[r.y] || 0) + 1; maxS = Math.max(maxS, r.k); });
    var sm = narrow(), R = sm ? 5.5 : 7, step = R * 2 + 3, cw = w / cols.length, base = maxS * step + 4, h = base + 22, s = [];
    s.push(svgOpen(w, h, 'Dot timeline: one dot per city that ended minimum parking requirements citywide, by year, from ' + y0 + ' to ' + y1 + '.'));
    s.push('<line' + A({ x1: 0, x2: w, y1: base + 1, y2: base + 1, stroke: 'rgba(255,255,255,.18)' }) + '/>');
    s.push('<line' + A({ x1: r1(cw), x2: r1(cw), y1: 2, y2: base + 16, stroke: 'rgba(255,255,255,.1)', 'stroke-dasharray': '2 3' }) + '/>');
    cols.forEach(function (c, i) { s.push('<text' + A({ x: r1((i + 0.5) * cw), y: base + 16, 'text-anchor': 'middle' }) + '>' + (c ? (sm || cw < 40 ? '\u2019' + String(c).slice(2) : c) : 'n.d.') + '</text>'); });
    rows.forEach(function (r) {
      var ci = cols.indexOf(r.y);
      s.push('<circle class="a-pt"' + A({ cx: r1((ci + 0.5) * cw), cy: r1(base - R - (r.k - 1) * step), r: R, fill: WARM, stroke: BG, 'stroke-width': 1.5,
        'data-tip': attr('<b>' + esc(r.c.name) + '</b><br>Ended parking minimums citywide' + (r.y ? ', ' + r.y : ' (year not listed in the tracker)')) }) + '/>');
    });
    return s.join('') + '</svg>';
  };
  CH.scatter = function (x, w) {
    var dr = x.pl.drivers, pts = [];
    x.cities.forEach(function (c) { var d = dr[c.id]; if (d && d.jobsPerAcre) { pts.push({ c: c, j: d.jobsPerAcre, v: d.share, cw: d.citywideRemoval }); } });
    pts.sort(function (a, b) { return a.j - b.j; });
    var h = chartH(236), m = { l: 32, r: 10, t: 20, b: 30 }, iw = w - m.l - m.r, ih = h - m.t - m.b, s = [];
    var jmin = Math.min.apply(null, pts.map(function (p) { return p.j; })), jmax = Math.max.apply(null, pts.map(function (p) { return p.j; }));
    var l0 = Math.log(jmin * 0.9), l1 = Math.log(jmax * 1.08), vmax = Math.ceil(Math.max.apply(null, pts.map(function (p) { return p.v; })) * 20 + 1e-6) / 20;
    function X_(v) { return m.l + (Math.log(v) - l0) / (l1 - l0) * iw; }
    function Y_(v) { return m.t + ih - v / vmax * ih; }
    s.push(svgOpen(w, h, 'Scatter plot of parking share against jobs per acre for ' + pts.length + ' downtowns; share tends to fall as job density rises.'));
    var ticks = []; for (var t = 0; t <= vmax + 1e-9; t += 0.1) { ticks.push(t); }
    gridY(s, ticks, Y_, m.l, w - m.r, function (t) { return Math.round(t * 100) + '%'; });
    [25, 50, 100, 200, 400].forEach(function (v) { if (v >= jmin * 0.9 && v <= jmax * 1.08) { var xx = r1(X_(v)); s.push('<line' + A({ x1: xx, x2: xx, y1: m.t, y2: m.t + ih, stroke: 'rgba(255,255,255,.06)' }) + '/><text' + A({ x: xx, y: m.t + ih + 15, 'text-anchor': 'middle' }) + '>' + v + '</text>'); } });
    s.push('<text' + A({ x: m.l + iw / 2, y: h - 2, 'text-anchor': 'middle' }) + '>Jobs per acre (log scale)</text><text' + A({ x: 0, y: 10 }) + '>Parking share</text>');
    var topV = pts.reduce(function (a, p) { return p.v > a.v ? p : a; }), topJ = pts[pts.length - 1];
    pts.forEach(function (p) {
      var tip = attr('<b>' + esc(p.c.name) + '</b><br>' + pct(p.v) + ' of downtown in surface lots<br>' + fmt(p.j) + ' jobs per acre' + (p.cw ? '<br>Ended parking minimums citywide' : ''));
      var cx = r1(X_(p.j)), cy = r1(Y_(p.v));
      s.push(p.cw ? '<circle class="a-pt"' + A({ cx: cx, cy: cy, r: 5, fill: WARM, stroke: BG, 'stroke-width': 1.2, 'data-tip': tip }) + '/>'
        : '<circle class="a-pt"' + A({ cx: cx, cy: cy, r: 4.3, fill: 'rgba(4,7,13,.55)', stroke: BLUE, 'stroke-width': 1.6, 'data-tip': tip }) + '/>');
    });
    s.push('<text class="lab a-fade"' + A({ x: r1(X_(topV.j) + 9), y: r1(Y_(topV.v) + 4) }) + '>' + esc(topV.c.name) + '</text>');
    s.push('<text class="lab a-fade"' + A({ x: r1(X_(topJ.j) - 8), y: r1(Y_(topJ.v) - 9), 'text-anchor': 'end' }) + '>' + esc(topJ.c.name) + '</text>');
    return s.join('') + '</svg>';
  };
  CH.funnel = function (x) {
    var f = x.pl.funnel, c0 = f.counts[0], L = f.counts.length;
    return '<div class="s-fun">' + f.counts.map(function (n, i) {
      var last = i === L - 1, label = esc(f.steps[i]) + (last ? ': pass all four' : '');
      return '<div class="r' + (last ? ' last' : '') + '"' + A({ 'data-tip': attr('<b>' + fmt(n) + ' lots</b> ' + (i ? 'left after this check (' + pct(n / c0, 1) + ' of all mapped lots)' : 'mapped in the ' + x.n + ' downtowns')) }) + '>' +
        '<span class="n s-cnt"' + A({ 'data-to': n }) + '>' + fmt(n) + '</span><span class="t">' + (i ? '+ ' : '') + label + '</span>' +
        '<span class="trk"><i class="a-bar-x" style="width:' + Math.max(0.5, n / c0 * 100).toFixed(2) + '%"></i></span></div>';
    }).join('') + '</div>';
  };
  CH.rounds = function (x, w) {
    var sm = narrow(), h = chartH(196), m = { l: 34, r: sm ? 92 : 130, t: 12, b: 30 }, iw = w - m.l - m.r, ih = h - m.t - m.b, n = ROUNDS.length, s = [];
    function X_(i) { return m.l + i / (n - 1) * iw; }
    function Y_(v) { return m.t + ih - v / 100 * ih; }
    s.push(svgOpen(w, h, 'Line chart: share of model proposals that were real lots rose from 43% in round 1 to 92% in round 8; outline acceptance was 58 to 61% in rounds 6 to 8.'));
    gridY(s, [0, 0.5, 1], function (v) { return Y_(v * 100); }, m.l, X_(n - 1), function (t) { return Math.round(t * 100) + '%'; });
    ROUNDS.forEach(function (r, i) { s.push('<text' + A({ x: r1(X_(i)), y: m.t + ih + 15, 'text-anchor': 'middle' }) + '>' + (i + 1) + '</text>'); });
    s.push('<text' + A({ x: m.l + iw / 2, y: h - 2, 'text-anchor': 'middle' }) + '>Review round</text>');
    var pa = ROUNDS.map(function (r, i) { return r1(X_(i)) + ',' + r1(Y_(r[0])); }).join(' ');
    var pb = ROUNDS.map(function (r, i) { return r[1] == null ? null : r1(X_(i)) + ',' + r1(Y_(r[1])); }).filter(Boolean).join(' ');
    s.push('<polyline class="a-line"' + A({ points: pa, fill: 'none', stroke: WARM, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }) + '/>');
    s.push('<polyline class="a-line"' + A({ points: pb, fill: 'none', stroke: BLUE, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }) + '/>');
    ROUNDS.forEach(function (r, i) {
      s.push('<circle class="a-pt"' + A({ cx: r1(X_(i)), cy: r1(Y_(r[0])), r: 4, fill: WARM, stroke: BG, 'stroke-width': 1.5 }) + '/>');
      if (r[1] != null) { s.push('<circle class="a-pt"' + A({ cx: r1(X_(i)), cy: r1(Y_(r[1])), r: 4, fill: BLUE, stroke: BG, 'stroke-width': 1.5 }) + '/>'); }
    });
    var last = ROUNDS[n - 1];
    s.push('<text class="a-fade"' + A({ x: r1(X_(n - 1) + 9), y: r1(Y_(last[0]) + 4), fill: WARM, style: 'fill:' + WARM }) + '>Real lots ' + last[0] + '%</text>');
    s.push('<text class="a-fade"' + A({ x: r1(X_(n - 1) + 9), y: r1(Y_(last[1]) + 4), style: 'fill:' + BLUE }) + '>' + (sm ? 'Outline ' : 'Outline accepted ') + last[1] + '%</text>');
    ROUNDS.forEach(function (r, i) {
      var cw = iw / (n - 1);
      s.push('<rect' + A({ x: r1(X_(i) - cw / 2), y: m.t, width: r1(cw), height: ih + 18, fill: 'transparent', 'data-tip': attr('<b>Round ' + (i + 1) + '</b> · ' + r[2] + ' proposals<br>Real lots: ' + r[0] + '%' +
        (i === 1 ? ' (visible outlines only)' : '') + (r[1] != null ? '<br>Outline accepted: ' + r[1] + '%' : '')) }) + '/>');
    });
    return s.join('') + '</svg>';
  };
  CH.prn = function (x, w) {
    var pts = x.bench.cities.slice().sort(function (a, b) { return a.prnPublished - b.prnPublished; }), s = [];
    var mx = Math.ceil(Math.max.apply(null, pts.map(function (p) { return Math.max(p.prnPublished, p.prnMethodOurData); })) * 20 + 1e-6) / 20;
    var h = Math.min(chartH(236), Math.round(w * 0.62)), m = { l: 32, r: 12, t: 20, b: 30 }, iw = w - m.l - m.r, ih = h - m.t - m.b;
    function X_(v) { return m.l + v / mx * iw; }
    function Y_(v) { return m.t + ih - v / mx * ih; }
    s.push(svgOpen(w, h, 'Scatter plot of PRN published parking shares against the PRN method applied to this site\u2019s data for ' + pts.length + ' cities; most points lie near the diagonal.'));
    var ticks = []; for (var t = 0; t <= mx + 1e-9; t += 0.1) { ticks.push(t); }
    gridY(s, ticks, Y_, m.l, w - m.r, function (t) { return Math.round(t * 100) + '%'; });
    ticks.forEach(function (t) { s.push('<text' + A({ x: r1(X_(t)), y: m.t + ih + 15, 'text-anchor': 'middle' }) + '>' + Math.round(t * 100) + '%</text>'); });
    s.push('<line class="a-line"' + A({ x1: r1(X_(0)), y1: r1(Y_(0)), x2: r1(X_(mx)), y2: r1(Y_(mx)), stroke: '#fff', 'stroke-opacity': 0.35, 'stroke-width': 1.2 }) + '/>');
    if (!narrow()) { s.push('<text class="a-fade"' + A({ x: r1(X_(mx) - 4), y: r1(Y_(mx) + 14), 'text-anchor': 'end' }) + '>Same value</text>'); }
    s.push('<text' + A({ x: m.l + iw / 2, y: h - 2, 'text-anchor': 'middle' }) + '>PRN published share</text><text' + A({ x: 0, y: 10 }) + '>PRN method, this site\u2019s data</text>');
    pts.forEach(function (p) {
      s.push('<circle class="a-pt"' + A({ cx: r1(X_(p.prnPublished)), cy: r1(Y_(p.prnMethodOurData)), r: 4.2, fill: BLUE, 'fill-opacity': 0.85, stroke: BG, 'stroke-width': 1.2,
        'data-tip': attr('<b>' + esc(p.name) + '</b><br>PRN published: ' + pct(p.prnPublished, 0) + '<br>PRN method on this data: ' + pct(p.prnMethodOurData)) }) + '/>');
    });
    pts.slice().sort(function (a, b) { return Math.abs(b.prnMethodOurData - b.prnPublished) - Math.abs(a.prnMethodOurData - a.prnPublished); }).slice(0, 2).forEach(function (p) {
      s.push('<text class="lab a-fade"' + A({ x: r1(X_(p.prnPublished) - 8), y: r1(Y_(p.prnMethodOurData) + 4), 'text-anchor': 'end' }) + '>' + esc(p.name) + '</text>');
    });
    return s.join('') + '</svg>';
  };

  /* ---------------- building the slides ---------------- */
  var els = [], built = false, splits = [];
  els[0] = stage.querySelector('.s-slide[data-i="0"]');
  function buildSlide(i) {
    var d = SL[i], a = document.createElement('article');
    a.className = 's-slide'; a.setAttribute('data-i', i); a.setAttribute('aria-roledescription', 'slide'); a.setAttribute('aria-label', (i + 1) + ' of ' + N); a.setAttribute('aria-hidden', 'true');
    var body = '';
    try { body = d.body(X); } catch (e) { body = '<p class="s-p">This part of the story could not be loaded.</p>'; }
    a.innerHTML = '<div class="s-col' + (d.wide ? ' wide' : '') + '"><p class="s-label" style="--c:' + d.color + '">' + d.label + '</p><h2 class="s-title">' +
      esc(d.titleFn ? safe(d.titleFn, d.title) : d.title) + '</h2>' + body + '</div>';
    return a;
  }
  function safe(f, dflt) { try { return f(X); } catch (e) { return dflt; } }
  function drawCharts(a) {
    Array.prototype.forEach.call(a.querySelectorAll('.s-chart[data-chart]'), function (c) {
      var k = c.getAttribute('data-chart'), w = Math.max(220, Math.floor(c.clientWidth || c.parentNode.clientWidth || 300));
      try { c.innerHTML = CH[k](X, w); } catch (e) { c.innerHTML = ''; }
    });
    var row = a.querySelector('[data-st].on'); if (row && SC_ST != null) { markStation(SC_ST, a); }
  }
  function split(a) {
    if (!hasSplit) { return; }
    var t = a.querySelector('.s-title');
    try { splits[+a.getAttribute('data-i')] = window.SplitText.create(t, { type: 'words', mask: 'words', wordsClass: 's-w', tag: 'span' }); } catch (e) {}
  }
  function build() {
    if (built || !X) { return; }
    built = true;
    for (var i = 1; i < N; i++) { els[i] = buildSlide(i); stage.appendChild(els[i]); }
    for (i = 1; i < N; i++) { drawCharts(els[i]); split(els[i]); }
    fillCover();
  }
  function fillCover() {
    var b = $('s-cover-big'), n = $('s-cover-n'); if (!b || !X) { return; }
    n.setAttribute('data-to', Math.round(X.acres)); n.textContent = fmt(X.acres);
    $('s-cover-u').textContent = 'acres of mapped surface parking in ' + X.n + ' downtowns, about ' + fmt(X.acres / FIELD_ACRES) + ' football fields';
    var src0 = $('s-cover-src'); if (src0) { src0.textContent = 'OpenStreetMap lots fetched ' + X.osm + ' · U.S. Census LODES 8 jobs · Parking Reform Network policy data'; }
    b.hidden = false;
    if (cur === 0 && isOpen && !still()) {
      var o = { v: 0 };
      G.fromTo(b, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', delay: introDone ? 0 : 0.5 });
      G.to(o, { v: X.acres, duration: 1.8, ease: 'power2.out', delay: introDone ? 0.1 : 0.6, onUpdate: function () { n.textContent = fmt(o.v); } });
    }
  }

  /* ---------------- dots, counter, progress bar, URL ---------------- */
  var dots = SL.map(function (d, i) {
    var b = document.createElement('button');
    b.setAttribute('aria-label', 'Slide ' + (i + 1) + ': ' + (i ? d.label.replace(/^\d+ · /, '') : 'Start'));
    b.setAttribute('data-label', i ? d.label : 'Start');
    b.innerHTML = '<i></i>';
    b.addEventListener('click', function () { go(i); });
    dotsEl.appendChild(b); return b;
  });
  function chrome() {
    countEl.innerHTML = '<b>' + (cur + 1) + '</b> / ' + N;
    barEl.style.width = ((cur + 1) / N * 100) + '%';
    dots.forEach(function (b, i) { b.classList.toggle('on', i === cur); if (i === cur) { b.setAttribute('aria-current', 'step'); } else { b.removeAttribute('aria-current'); } });
    prevBtn.disabled = cur === 0; nextBtn.disabled = cur === N - 1;
    hintEl.classList.toggle('gone', cur !== 0);
    if (isOpen) {
      var h = '#slide-' + (cur + 1);
      if (location.hash !== h && !(cur === 0 && !location.hash)) { history.replaceState(null, '', h); }
    }
  }

  /* ---------------- the map behind each slide ---------------- */
  var SC_ST = null, ST_I = 0;
  SL.forEach(function (d, i) { if (d.key === 'stations') { ST_I = i; } });
  function camPad() {
    var w = window.innerWidth, h = window.innerHeight, col = els[cur] && els[cur].querySelector('.s-col'), r = col ? col.getBoundingClientRect() : null;
    var p;
    if (narrow()) { p = { top: 58, bottom: Math.round(Math.max(90, h - (r && r.height ? r.top : h * 0.5) + 14)), left: 18, right: 18 }; }
    else if (phoneLandscape()) { p = { top: 30, bottom: 20, left: Math.round(r && r.width ? r.right + 16 : w * 0.5), right: 20 }; }
    else { p = { top: 84, bottom: 84, left: Math.round(Math.min(r && r.width ? r.right + 48 : w * 0.45, w * 0.62)), right: 84 }; }
    if (p.left + p.right > w - 120) { p.left = Math.max(0, w - 120 - p.right); }
    if (p.top + p.bottom > h - 100) { p.bottom = Math.max(0, h - 100 - p.top); }
    return p;
  }
  function sceneOf(i) { var s = SL[i].scene; return typeof s === 'function' ? (X ? safe(s, null) : null) : s; }
  function play(i, instant) {
    if (!D || !isOpen) { return; }
    var s = sceneOf(i); if (!s) { return; }
    var o = {}; for (var k in s) { o[k] = s[k]; }
    o.instant = instant || still(); o.pad = camPad();
    SC_ST = i === ST_I ? 0 : null;
    if (SC_ST === 0 && els[ST_I]) { markStation(0); }
    D.scene(o);
    // load the next city early so its flight is not followed by a wait
    [i + 1, i + 2].forEach(function (j) { var t = j < N ? sceneOf(j) : null; if (t && t.view === 'city') { D.loadCity(t.id).catch(function () {}); } });
  }
  function markStation(k, a) {
    var el = a || els[ST_I]; if (!el) { return; }
    Array.prototype.forEach.call(el.querySelectorAll('[data-st]'), function (r) { r.classList.toggle('on', +r.getAttribute('data-st') === k); });
  }
  function flyStation(k) {
    if (!X || !D) { return; }
    var t = X.tr.topStations[k]; if (!t) { return; }
    SC_ST = k; markStation(k);
    D.scene({ view: 'city', id: t.city, at: [t.lon, t.lat], radius: 720, show: { outline: 'soft', lots: true, stations: true, ring: true }, instant: still(), pad: camPad() });
  }

  /* ---------------- moving between slides ---------------- */
  var cur = 0, tl = null, isOpen = true, introDone = false, pending = null;
  function kidsOf(a) { return a ? a.querySelector('.s-col').children : []; }
  function settle(a) { if (G && a) { G.set(kidsOf(a), { clearProps: 'opacity,visibility,transform' }); } }
  function finalState(a) {
    if (!a) { return; }
    settle(a);
    if (G) {
      G.set(a.querySelectorAll('.s-w'), { clearProps: 'transform' });
      G.set(a.querySelectorAll('.a-bar-x, .a-bar-y, .a-pt, .a-grow-x, .a-fade'), { clearProps: 'transform,opacity,visibility' });
      if (hasDraw) { G.set(a.querySelectorAll('.a-line'), { drawSVG: '100%' }); }
    }
    Array.prototype.forEach.call(a.querySelectorAll('[data-to]'), function (n) { n.textContent = (n.getAttribute('data-pre') || '') + fmt(+n.getAttribute('data-to'), +n.getAttribute('data-dec') || 0) + (n.getAttribute('data-suf') || ''); });
  }
  function count(t, n, at) {
    var to = +n.getAttribute('data-to'), dec = +n.getAttribute('data-dec') || 0, pre = n.getAttribute('data-pre') || '', suf = n.getAttribute('data-suf') || '', o = { v: 0 };
    n.textContent = pre + fmt(0, dec) + suf;
    t.to(o, { v: to, duration: 1.5, ease: 'power2.out', onUpdate: function () { n.textContent = pre + fmt(o.v, dec) + suf; } }, at);
  }
  function animateIn(t, a, dir, at) {
    var col = a.querySelector('.s-col'), kids = [].slice.call(col.children);
    var label = col.querySelector('.s-label'), title = col.querySelector('.s-title'), words = a.querySelectorAll('.s-w');
    var rest = kids.filter(function (k) { return k !== label && k !== title && !k.hidden; });
    // every group stays hidden until its own tween starts (fromTo renders its start state at once),
    // so the new slide never flashes on screen before it animates in
    t.fromTo(label, { autoAlpha: 0, y: 12 * dir }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power2.out' }, at);
    if (words.length) {
      t.set(title, { autoAlpha: 1, y: 0 }, at);
      t.fromTo(words, { yPercent: 118 * dir }, { yPercent: 0, duration: 0.95, ease: 'power4.out', stagger: 0.045 }, at + 0.04);
    }
    else { t.fromTo(title, { autoAlpha: 0, y: 24 * dir }, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out' }, at + 0.04); }
    if (rest.length) { t.fromTo(rest, { autoAlpha: 0, y: 22 * dir }, { autoAlpha: 1, y: 0, duration: 0.75, ease: 'power3.out', stagger: 0.09 }, at + 0.32); }
    var c0 = at + 0.5;
    Array.prototype.forEach.call(a.querySelectorAll('.s-num[data-to], .s-cnt[data-to]'), function (n) { count(t, n, c0 - 0.1); });
    var q = function (s) { return a.querySelectorAll(s); };
    var by = q('.a-bar-y'), bx = q('.a-bar-x'), pts = q('.a-pt'), lines = q('.a-line'), grow = q('.a-grow-x'), fades = q('.a-fade');
    if (by.length) { t.from(by, { scaleY: 0, transformOrigin: '50% 100%', duration: 0.7, ease: 'power3.out', stagger: { amount: 0.6 } }, c0); }
    if (bx.length) { t.from(bx, { scaleX: 0, transformOrigin: '0% 50%', duration: 0.85, ease: 'power3.out', stagger: 0.07 }, c0); }
    if (lines.length && hasDraw) { t.from(lines, { drawSVG: '0%', duration: 1.2, ease: 'power2.inOut', stagger: 0.3 }, c0 + 0.05); }
    if (pts.length) { t.from(pts, { scale: 0, transformOrigin: '50% 50%', duration: 0.45, ease: 'back.out(2.2)', stagger: { amount: Math.min(0.9, pts.length * 0.06) } }, c0 + 0.1); }
    if (grow.length) { t.from(grow, { scaleX: 0, transformOrigin: '0% 50%', duration: 0.9, ease: 'power2.inOut' }, c0 + 0.35); }
    if (fades.length) { t.from(fades, { autoAlpha: 0, duration: 0.5, stagger: 0.06 }, c0 + 0.6); }
  }
  function go(n, how) {
    how = how || {};
    n = Math.max(0, Math.min(N - 1, n));
    if (n > 0 && !built) { pending = n; return; }
    if (n === cur && !how.force) { return; }
    var dir = n >= cur ? 1 : -1, from = how.fresh ? null : els[cur], to = els[n];
    if (tl) { tl.progress(1); tl.kill(); tl = null; }
    cur = n; lockWheel(); hideTip(); chrome();
    root.style.setProperty('--s-colw', SL[n].wide ? '600px' : '460px');
    if (window.DPFTrack && isOpen) { window.DPFTrack('story/' + (n + 1) + '-' + SL[n].key); }
    els.forEach(function (a, i) { if (a) { a.setAttribute('aria-hidden', i === n ? 'false' : 'true'); } });
    to.classList.add('on');
    play(n, how.instant);
    if (still() || how.instant) {
      if (from && from !== to) { from.classList.remove('on'); settle(from); }
      finalState(to); return;
    }
    tl = G.timeline();
    if (from && from !== to) {
      from.classList.add('leaving');
      // fade early, move late: the old text is mostly gone before the new headline rises
      tl.to(kidsOf(from), { y: -34 * dir, duration: 0.42, ease: 'power2.in', stagger: 0.02 }, 0);
      tl.to(kidsOf(from), { autoAlpha: 0, duration: 0.3, ease: 'power1.out', stagger: 0.02 }, 0);
      tl.add(function () { from.classList.remove('on', 'leaving'); settle(from); }, 0.5);
      animateIn(tl, to, dir, 0.24);
    } else { animateIn(tl, to, dir, 0); }
  }
  function next() { go(cur + 1); }
  function prev() { go(cur - 1); }

  /* ---------------- input: one gesture = one slide ---------------- */
  var wheelLocked = false, wheelT = 0, lastWheel = 0, touchUsed = false;
  window.addEventListener('wheel', function () { lastWheel = performance.now(); }, { passive: true, capture: true });
  // after a slide change, ignore the wheel until the animation has played and the trackpad's momentum has stopped
  function lockWheel() {
    wheelLocked = true; clearTimeout(wheelT);
    var t0 = performance.now();
    (function check() {
      wheelT = setTimeout(function () { var now = performance.now(); if (now - t0 < 800 || now - lastWheel < 220) { check(); } else { wheelLocked = false; } }, 90);
    })();
  }
  function sheetOpen() { return !!document.querySelector('.sheet.show'); }
  function gesture(self, dir) {
    if (!isOpen || sheetOpen()) { return; }
    var wheel = self.event && self.event.type === 'wheel';
    if (wheel ? wheelLocked : touchUsed) { return; }
    if (!wheel) { touchUsed = true; }
    if (dir > 0) { next(); } else { prev(); }
  }
  var obs = null;
  if (G && window.Observer) {
    obs = window.Observer.create({ target: window, type: 'wheel,touch', wheelSpeed: -1, tolerance: 12, preventDefault: true, ignore: '.sheet',
      onUp: function (self) { gesture(self, 1); }, onDown: function (self) { gesture(self, -1); },
      onPress: function () { touchUsed = false; } });
  }
  prevBtn.addEventListener('click', prev);
  nextBtn.addEventListener('click', next);
  $('s-skip').addEventListener('click', function () { if (D) { D.enter(false); } });
  function toggleFull() {
    var d = document, e = d.documentElement;
    try {
      if (!(d.fullscreenElement || d.webkitFullscreenElement)) { var r = (e.requestFullscreen || e.webkitRequestFullscreen).call(e); if (r && r.catch) { r.catch(function () {}); } }
      else { (d.exitFullscreen || d.webkitExitFullscreen).call(d); }
    } catch (err) {}
  }
  document.addEventListener('keydown', function (e) {
    if (!isOpen || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || sheetOpen()) { return; }
    var tg = e.target, tag = tg.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { return; }
    var onCtl = tg.closest && tg.closest('button, a, [role="button"]');
    if (onCtl && (e.key === 'Enter' || e.key === ' ')) {
      var st = tg.closest('[data-st]'); if (st) { e.preventDefault(); flyStation(+st.getAttribute('data-st')); }
      return;
    }
    var k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); next(); }
    else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); prev(); }
    else if (k === 'Home') { e.preventDefault(); go(0); }
    else if (k === 'End') { e.preventDefault(); go(N - 1); }
    else if (k === 'f' || k === 'F') { e.preventDefault(); toggleFull(); }
    else if (k === 'Enter' && cur === N - 1 && D) { e.preventDefault(); D.enter(false); }
  });
  root.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act], [data-st]'); if (!b) { return; }
    if (b.hasAttribute('data-st')) { flyStation(+b.getAttribute('data-st')); return; }
    var act = b.getAttribute('data-act');
    if (act === 'next') { next(); } else if (act === 'map' && D) { D.enter(false); } else if (act === 'method' && D) { D.openSheet('method'); }
  });
  window.addEventListener('hashchange', function () {
    var m = /^#slide-(\d+)$/.exec(location.hash); if (!m) { return; }
    var i = Math.max(1, Math.min(N, +m[1])) - 1;
    if (isOpen) { go(i); } else if (D) { D.showStory(i); }
  });

  /* ---------------- chart tooltips (hover on desktop, tap on touch screens) ---------------- */
  var tipOn = null;
  function placeTip(cx, cy) {
    var r = tipEl.getBoundingClientRect(), w = window.innerWidth, h = window.innerHeight;
    var x = cx + 14, y = cy - r.height - 12;
    if (x + r.width > w - 8) { x = cx - r.width - 14; }
    if (y < 8) { y = cy + 18; }
    tipEl.style.left = Math.round(Math.max(8, x)) + 'px'; tipEl.style.top = Math.round(Math.max(8, Math.min(y, h - r.height - 8))) + 'px';
  }
  function showTip(t, cx, cy) {
    if (tipOn !== t) { tipEl.innerHTML = t.getAttribute('data-tip'); tipOn = t; }
    tipEl.classList.add('show'); placeTip(cx, cy);
  }
  function hideTip() { tipEl.classList.remove('show'); tipOn = null; }
  document.addEventListener('pointermove', function (e) {
    if (!isOpen || e.pointerType !== 'mouse') { return; }
    var t = e.target.closest && e.target.closest('.s-slide.on [data-tip]');
    if (t) { showTip(t, e.clientX, e.clientY); } else if (tipOn) { hideTip(); }
  }, { passive: true });
  document.addEventListener('pointerdown', function (e) {
    if (!isOpen || e.pointerType === 'mouse') { return; }
    var t = e.target.closest && e.target.closest('.s-slide.on [data-tip]');
    if (t) { var r = t.getBoundingClientRect(); showTip(t, r.left + r.width / 2, r.top); } else { hideTip(); }
  }, { passive: true });

  /* ---------------- resize ---------------- */
  var lastW = window.innerWidth, lastH = window.innerHeight, rT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rT);
    rT = setTimeout(function () {
      var w = window.innerWidth, h = window.innerHeight;
      if (w === lastW && Math.abs(h - lastH) < 120) { return; }   // phone toolbars showing and hiding
      lastW = w; lastH = h;
      if (built) { for (var i = 1; i < N; i++) { drawCharts(els[i]); } finalState(els[cur]); }
      if (isOpen) { play(cur, true); }
    }, 220);
  });

  /* ---------------- opening and closing (app.js calls these) ---------------- */
  function pause() {
    isOpen = false; hideTip();
    if (tl) { tl.progress(1); tl.kill(); tl = null; }
    if (obs) { obs.disable(); }
    root.setAttribute('aria-hidden', 'true');
  }
  function open(i) {
    isOpen = true; root.removeAttribute('aria-hidden');
    if (obs) { obs.enable(); }
    var n = i == null ? (cur === N - 1 ? 0 : cur) : i;
    if (n > 0 && !built) { pending = n; n = 0; }
    els.forEach(function (a, k) { if (a && k !== n) { a.classList.remove('on', 'leaving'); settle(a); } });
    go(n, { force: true, fresh: true });
  }
  window.DPFStory = { open: open, pause: pause, go: go };

  /* ---------------- start ---------------- */
  var coverCol = els[0].querySelector('.s-col');
  coverCol.style.animation = 'none';
  els[0].setAttribute('aria-roledescription', 'slide'); els[0].setAttribute('aria-label', '1 of ' + N);
  split(els[0]);
  var startAt = (function () { var m = /^#slide-(\d+)$/.exec(location.hash); return m ? Math.max(1, Math.min(N, +m[1])) - 1 : 0; })();
  var deep = html.classList.contains('deeplink');
  if (deep) { isOpen = false; if (obs) { obs.disable(); } }
  chrome();
  if (!deep && startAt === 0) {
    if (still()) { finalState(els[0]); introDone = true; }
    else { tl = G.timeline({ onComplete: function () { introDone = true; } }); animateIn(tl, els[0], 1, 0.15); }
    play(0, true);
  } else if (!deep && G) { G.set(kidsOf(els[0]), { autoAlpha: 0 }); }
  dataP.then(function () {
    build();
    if (deep) {
      // a #/city link: app.js opens the map; if that city does not exist, show the story instead
      if (D && !D.S.entered) { html.classList.remove('deeplink'); open(0); }
      return;
    }
    if (pending != null) { var p = pending; pending = null; go(p); }
    else if (startAt > 0 && cur === 0) { go(startAt); }
  }).catch(function () {
    if (deep && D && !D.S.entered) { html.classList.remove('deeplink'); open(0); }
  });
})();
