/* Exploration dashboard: tile map <-> sortable table, toggles, state panel, drill-down, tabs. */
(function () {
  const S = { measure: 'dep', rate: 'crude', sel: null, sortKey: 'val', sortDir: -1, season: 'summer', tab: 'states', county: null };
  let D, hasAge, color;
  const tractCache = new Map();

  const sfx = () => (S.rate === 'age' ? '_age' : '');
  const val = (o, m = S.measure) => (o ? o[m + sfx()] : null);
  const rateWord = () => (S.rate === 'age' ? 'age-adjusted' : 'crude');
  const usVal = (m = S.measure) => D.meta.US[m + sfx()];
  const regVal = (r, m = S.measure) => D.meta.regions[r][m + sfx()];
  const withData = () => D.states.filter(s => val(s) != null);
  App.fileSuffix = () => `_${S.measure === 'dep' ? 'depression' : 'distress'}_${rateWord().replace('-', '')}`;

  function coverageText() {
    return `Modeled estimates (CDC PLACES 2025), ${rateWord()} rates, adults 18+. No data: KY, PA. ` +
      `Associations only; values describe places, not people. Do not compare with earlier PLACES releases as a trend.`;
  }

  function gapRows() {
    const usD = usVal('dep'), usM = usVal('mh');
    return withData().map(s => {
      const d = val(s, 'dep'), m = val(s, 'mh');
      const depVs = (d / usD - 1) * 100, mhVs = (m / usM - 1) * 100;
      return { s, depVs, mhVs, gap: mhVs - depVs, qualifies: mhVs > 0 && depVs < 0 };
    });
  }

  /* ================= controls ================= */
  function initControls() {
    const seg = (id, key, after) => {
      d3.selectAll(`#${id} button`).on('click', function () {
        if (this.disabled) return;
        S[key] = this.dataset.v;
        d3.selectAll(`#${id} button`).classed('on', function () { return this.dataset.v === S[key]; });
        (after || renderAll)();
      });
    };
    seg('ctl-measure', 'measure', () => { S.sortKey = 'val'; S.sortDir = -1; renderAll(); });
    seg('ctl-rate', 'rate');
    seg('ctl-season', 'season', renderWeather);
    d3.selectAll('#ctl-rate button').classed('on', function () { return this.dataset.v === S.rate; });
    if (!hasAge) {
      d3.select('#ctl-rate button[data-v="age"]').property('disabled', true)
        .attr('title', 'Needs the PLACES 2025 county file, which has age-adjusted rates');
      d3.select('#age-banner').attr('hidden', null)
        .html('<strong>Showing crude rates.</strong> Age-adjusted rates (the planned default) need the PLACES 2025 county file; ' +
          'this view switches to them automatically once it is added. States with older populations look somewhat higher in crude rates.');
    }
    const sel = d3.select('#ctl-state');
    sel.selectAll('option.st').data(D.states.slice().sort((a, b) => d3.ascending(a.name, b.name))).join('option')
      .attr('class', 'st').attr('value', d => d.abbr).text(d => d.name + (d.dep == null ? ' (no data)' : ''))
      .property('disabled', d => d.dep == null);
    sel.on('change', function () { select(this.value || null); });

    d3.selectAll('.tabs button').on('click', function () { setTab(this.dataset.tab); });
    d3.select('.tabs').on('keydown', ev => {
      const tabs = [...document.querySelectorAll('.tabs button')];
      const i = tabs.findIndex(t => t.dataset.tab === S.tab);
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        const n = tabs[(i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        setTab(n.dataset.tab); n.focus();
      }
    });
  }

  function setTab(tab) {
    S.tab = tab;
    d3.selectAll('.tabs button').attr('aria-selected', function () { return this.dataset.tab === tab; })
      .attr('tabindex', function () { return this.dataset.tab === tab ? 0 : -1; });
    d3.selectAll('.tabpanel').attr('hidden', function () { return this.id === 'tab-' + tab ? null : true; });
    renderAll();
  }

  function select(abbr) {
    const s = abbr ? D.byAbbr.get(abbr) : null;
    if (s && s.dep == null) return;
    S.sel = abbr; S.county = null;
    document.getElementById('ctl-state').value = abbr || '';
    renderAll();
  }

  /* ================= map ================= */
  function renderMap() {
    const box = '#map', W = App.width(box, 640), cols = 12, rows = 8;
    const cell = Math.min(W / cols, 62), H = cell * rows + 4;
    const ox = (W - cell * cols) / 2;
    const svg = App.svg(box, W, H).attr('aria-label', `Tile map of ${App.MEASURES[S.measure].noun} by state`);
    const nb = S.sel ? new Set(D.byAbbr.get(S.sel).neighbors) : new Set();
    const g = svg.selectAll('g.t').data(D.states, d => d.abbr).join('g').attr('class', 't')
      .attr('transform', d => `translate(${ox + d.col * cell + 2},${d.row * cell + 2})`)
      .style('cursor', d => (val(d) == null ? 'default' : 'pointer'))
      .attr('tabindex', d => (val(d) == null ? -1 : 0))
      .attr('role', 'button')
      .attr('aria-label', d => val(d) == null ? `${d.name}: no data` : `${d.name}: ${App.fmt1(val(d))}%`)
      .on('click', (ev, d) => select(S.sel === d.abbr ? null : d.abbr))
      .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(d.abbr); } })
      .on('mouseenter focus', (ev, d) => App.tip.show(stateTip(d), ev))
      .on('mousemove', ev => App.tip.move(ev))
      .on('mouseleave blur', () => App.tip.hide());
    const sz = cell - 4;
    g.append('rect').attr('width', sz).attr('height', sz).attr('rx', 5)
      .attr('fill', d => (val(d) == null ? App.NODATA : color(val(d))));
    g.append('text').attr('class', 'tile-label').attr('x', sz / 2).attr('y', sz / 2 - (cell > 44 ? 2 : -4)).attr('text-anchor', 'middle')
      .style('font-size', Math.max(9, Math.min(12.5, cell / 4.2)) + 'px')
      .style('fill', d => (val(d) == null ? App.INK2 : App.textOn(color(val(d))))).text(d => d.abbr);
    if (cell > 44) g.append('text').attr('class', 'tile-label').attr('x', sz / 2).attr('y', sz / 2 + 12).attr('text-anchor', 'middle')
      .style('font-size', '10px').style('font-weight', 400)
      .style('fill', d => (val(d) == null ? App.INK2 : App.textOn(color(val(d))))).text(d => (val(d) == null ? 'no data' : App.fmt1(val(d))));
    // outlines on top: neighbors then selected
    const ring = svg.append('g').style('pointer-events', 'none');
    D.states.filter(d => nb.has(d.abbr)).forEach(d => ring.append('rect')
      .attr('x', ox + d.col * cell + 3).attr('y', d.row * cell + 3).attr('width', sz - 2).attr('height', sz - 2).attr('rx', 5)
      .attr('fill', 'none').attr('stroke', App.S2).attr('stroke-width', 3));
    if (S.sel) { const d = D.byAbbr.get(S.sel); ring.append('rect')
      .attr('x', ox + d.col * cell + 1).attr('y', d.row * cell + 1).attr('width', sz + 2).attr('height', sz + 2).attr('rx', 6)
      .attr('fill', 'none').attr('stroke', App.INK).attr('stroke-width', 3); }

    // legend
    const L = d3.select('#map-legend').html('');
    const lw = 220, ls = L.append('svg').attr('width', lw + 20).attr('height', 34).attr('viewBox', `0 0 ${lw + 20} 34`);
    const grad = ls.append('defs').append('linearGradient').attr('id', 'map-grad');
    const [a, b] = color.domain();
    d3.range(0, 1.01, 0.1).forEach(t => grad.append('stop').attr('offset', t).attr('stop-color', color(a + t * (b - a))));
    ls.append('rect').attr('x', 10).attr('y', 4).attr('width', lw).attr('height', 10).attr('rx', 2).attr('fill', 'url(#map-grad)');
    ls.append('g').attr('transform', 'translate(0,16)').call(d3.axisBottom(d3.scaleLinear([a, b], [10, 10 + lw])).ticks(5).tickSize(3).tickFormat(d => d + '%'))
      .call(g => g.select('.domain').remove()).selectAll('text').style('font-size', '10px').style('fill', '#5c5c5c');
    L.append('span').html(`<span class="sw" style="background:${App.NODATA}"></span>No data`);
    if (S.sel) {
      L.append('span').html('<span class="sw ring"></span>Selected');
      L.append('span').html('<span class="sw ring2"></span>Neighbors');
    }

    const m = App.MEASURES[S.measure];
    d3.select('#card-map .dyn-title').text(`${m.long}, by state`);
    d3.select('#card-map .dyn-sub').text(`% of adults, ${rateWord()} · click a tile to select a state and outline its neighbors`);
    App.downloads.map = {
      title: () => `${m.long}, by state (% of adults, ${rateWord()})`,
      note: coverageText,
      csv: tableRows
    };
  }

  function stateTip(d) {
    if (val(d) == null) return `<b>${d.name}</b><br><span class="muted">No PLACES depression or distress data</span>`;
    const r = rankOf(d);
    return `<b>${d.name}</b> <span class="muted">${d.region}</span><br>${App.MEASURES[S.measure].short}: <b>${App.fmt1(val(d))}%</b> (${rateWord()})` +
      `<br>Rank ${r.rank} of ${r.n} (1 = highest)<br>U.S.: ${App.fmt1(usVal())}% · ${d.region}: ${App.fmt1(regVal(d.region))}%` +
      `<br>Adults affected: ${App.fmtPeople(val(d) / 100 * d.adults)}`;
  }
  function rankOf(d, m = S.measure) {
    const list = withData().map(s => val(s, m)).sort((a, b) => b - a);
    return { rank: list.indexOf(val(d, m)) + 1, n: list.length };
  }

  /* ================= table ================= */
  function tableRows() {
    const gaps = new Map(gapRows().map(g => [g.s.abbr, g]));
    return D.states.map(s => {
      const g = gaps.get(s.abbr);
      return {
        state: s.name, abbr: s.abbr, region: s.region,
        rate_type: rateWord(),
        depression_pct: val(s, 'dep') != null ? +val(s, 'dep').toFixed(1) : null,
        distress_pct: val(s, 'mh') != null ? +val(s, 'mh').toFixed(1) : null,
        distress_vs_us_pct: g ? +g.mhVs.toFixed(1) : null,
        depression_vs_us_pct: g ? +g.depVs.toFixed(1) : null,
        distress_ahead_of_diagnosis: g ? (g.qualifies ? 'yes' : 'no') : null,
        adults_with_depression_rounded: val(s, 'dep') != null ? App.fmtPeople(val(s, 'dep') / 100 * s.adults) : null,
        adults_with_distress_rounded: val(s, 'mh') != null ? App.fmtPeople(val(s, 'mh') / 100 * s.adults) : null,
        note: s.missing || ''
      };
    });
  }

  function renderTable() {
    const gaps = new Map(gapRows().map(g => [g.s.abbr, g]));
    const m = S.measure;
    const cols = [
      { k: 'name', label: 'State', get: s => s.name, fmt: (v, s) => s.name },
      { k: 'region', label: 'Region', get: s => s.region, fmt: v => v },
      { k: 'dep', label: 'Depression %', get: s => val(s, 'dep'), fmt: v => App.fmt1(v), bar: m === 'dep' },
      { k: 'mh', label: 'Frequent distress %', get: s => val(s, 'mh'), fmt: v => App.fmt1(v), bar: m === 'mh' },
      { k: 'gap', label: 'Distress vs diagnosis', get: s => gaps.get(s.abbr) ? gaps.get(s.abbr).gap : null,
        fmt: (v, s) => { const g = gaps.get(s.abbr); return `${App.fmtSigned(v)}${g.qualifies ? '<span class="pill" title="Distress above U.S. rate, depression below">ahead</span>' : ''}`; },
        title: 'Distress % above/below the U.S. rate minus depression % above/below the U.S. rate. "ahead" = distress above U.S. and depression below.' },
      { k: 'adults', label: `Adults affected (${App.MEASURES[m].short.toLowerCase()})`, get: s => val(s) != null ? val(s) / 100 * s.adults : null, fmt: v => App.fmtPeople(v) }
    ];
    if (S.sortKey === 'val') S.sortKey = m;
    const col = cols.find(c => c.k === S.sortKey) || cols[2];
    const rows = D.states.slice().sort((a, b) => {
      const va = col.get(a), vb = col.get(b);
      const ma = val(a) == null, mb = val(b) == null;
      if (ma !== mb) return ma ? 1 : -1;
      if (ma && mb) return d3.ascending(a.name, b.name);
      return (typeof va === 'string' ? d3.ascending(va, vb) : d3.ascending(va, vb)) * S.sortDir;
    });
    const maxBar = d3.max(withData(), s => val(s));
    const tbl = d3.select('#state-table');
    tbl.selectAll('thead').data([0]).join('thead').selectAll('tr').data([0]).join('tr')
      .selectAll('th').data(cols).join('th')
      .attr('class', c => (c.k === S.sortKey ? 'sorted' : null))
      .attr('title', c => c.title || null)
      .attr('aria-sort', c => (c.k === S.sortKey ? (S.sortDir > 0 ? 'ascending' : 'descending') : 'none'))
      .attr('tabindex', 0)
      .html(c => c.label + (c.k === S.sortKey ? (S.sortDir > 0 ? ' ▲' : ' ▼') : ''))
      .on('click keydown', (ev, c) => {
        if (ev.type === 'keydown' && ev.key !== 'Enter') return;
        if (S.sortKey === c.k) S.sortDir *= -1; else { S.sortKey = c.k; S.sortDir = (c.k === 'name' || c.k === 'region') ? 1 : -1; }
        renderTable();
      });
    const nb = S.sel ? new Set(D.byAbbr.get(S.sel).neighbors) : new Set();
    const tr = tbl.selectAll('tbody').data([0]).join('tbody').selectAll('tr').data(rows, d => d.abbr).join('tr')
      .attr('class', d => (val(d) == null ? 'missing' : d.abbr === S.sel ? 'sel' : nb.has(d.abbr) ? 'nb' : null))
      .on('click', (ev, d) => select(S.sel === d.abbr ? null : d.abbr))
      .order();
    tr.selectAll('td').data(d => cols.map(c => ({ c, d }))).join('td')
      .html(({ c, d }) => {
        if (val(d) == null && c.k !== 'name' && c.k !== 'region') return c.k === 'dep' ? '<em>No PLACES data</em>' : '';
        const v = c.get(d);
        let h = c.fmt(v, d);
        if (c.bar) h += `<span class="bar-cell" style="width:${Math.round(v / maxBar * 80)}px"></span>`;
        return h;
      });
    App.downloads['state-table'] = { csv: tableRows };
  }

  /* ================= panel ================= */
  function renderPanel() {
    const body = d3.select('#panel-body');
    if (!S.sel) { d3.select('#panel-empty').attr('hidden', null); body.attr('hidden', true); return; }
    d3.select('#panel-empty').attr('hidden', true); body.attr('hidden', null).html('');
    const s = D.byAbbr.get(S.sel), m = App.MEASURES[S.measure], r = rankOf(s);
    const v = val(s), us = usVal(), rg = regVal(s.region);
    body.append('h3').attr('class', 'state-name').html(`${s.name}<span class="pill">${s.region}</span>`);
    body.append('p').attr('class', 'sub').text(`${m.long}, ${rateWord()}`);
    body.append('div').attr('class', 'big').text(App.fmt1(v) + '%');
    const diff = v - us;
    body.append('p').attr('class', 'sub').html(`${App.fmt1(Math.abs(diff))} points ${diff >= 0 ? 'above' : 'below'} the U.S. rate (${App.fmt1(us)}%) · ` +
      `rank <b>${r.rank}</b> of ${r.n} (1 = highest)`);

    // comparison dot chart (D3)
    const comp = [{ label: s.name, v, kind: 'sel' }]
      .concat(s.neighbors.map(a => D.byAbbr.get(a)).map(n => ({ label: n.name, v: val(n), kind: 'nb', missing: val(n) == null })))
      .concat([{ label: `${s.region} region`, v: rg, kind: 'ref' }, { label: 'United States', v: us, kind: 'ref' }]);
    const holder = body.append('div').attr('id', 'panel-chart').attr('class', 'chart');
    const W = App.width('#panel-body', 360), rowH = 22, M = { t: 6, r: 44, b: 34, l: 128 };
    const H = M.t + comp.length * rowH + M.b;
    const svg = App.svg('#panel-chart', W, H).attr('aria-label', `${s.name} compared with neighbors, region and U.S.`);
    const vals = withData().map(x => val(x));
    const x = d3.scaleLinear([Math.floor(d3.min(vals) - 1), Math.ceil(d3.max(vals) + 1)], [M.l, W - M.r]);
    const y = d3.scaleBand(comp.map((d, i) => i), [M.t, M.t + comp.length * rowH]);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - M.b})`)
      .call(d3.axisBottom(x).ticks(5).tickSize(-(H - M.b - M.t)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(5).tickFormat(d => d + '%').tickSizeOuter(0));
    svg.append('text').attr('class', 'axis-title').attr('x', (M.l + W - M.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').text(`${m.short}, % of adults`);
    svg.append('line').attr('class', 'ref-line').attr('x1', x(us)).attr('x2', x(us)).attr('y1', M.t).attr('y2', H - M.b);
    const row = svg.selectAll('g.row').data(comp).join('g').attr('class', 'row').attr('transform', (d, i) => `translate(0,${y(i) + y.bandwidth() / 2})`);
    row.append('text').attr('x', M.l - 8).attr('y', 4).attr('text-anchor', 'end')
      .style('font-weight', d => (d.kind === 'sel' ? 700 : 400)).style('fill', d => (d.kind === 'sel' ? App.INK : App.INK2))
      .text(d => (d.label.length > 20 ? d.label.slice(0, 19) + '…' : d.label));
    row.filter(d => !d.missing).append('line').attr('x1', x.range()[0]).attr('x2', d => x(d.v)).attr('stroke', '#e7e7e7').attr('stroke-width', 1);
    row.filter(d => !d.missing).append('circle').attr('cx', d => x(d.v)).attr('r', d => (d.kind === 'sel' ? 6.5 : 5))
      .attr('fill', d => (d.kind === 'sel' ? App.INK : d.kind === 'nb' ? App.S2 : '#ffffff'))
      .attr('stroke', d => (d.kind === 'ref' ? App.INK2 : '#fff')).attr('stroke-width', 2);
    row.filter(d => !d.missing).append('text').attr('x', d => x(d.v) + 10).attr('y', 4).style('fill', App.INK).text(d => App.fmt1(d.v));
    row.filter(d => d.missing).append('text').attr('x', M.l).attr('y', 4).style('fill', '#8a8a8a').style('font-style', 'italic').text('no data');
    body.append('div').attr('class', 'legend').html(`<span><span class="sw" style="background:${App.INK};border-radius:50%"></span>${s.abbr}</span>` +
      (s.neighbors.length ? `<span><span class="sw" style="background:${App.S2};border-radius:50%"></span>Neighbors</span>` : '<span>No bordering states</span>') +
      `<span><span class="sw" style="border:2px solid ${App.INK2};border-radius:50%"></span>Region, U.S.</span>`);

    // tract spread
    const p10 = s[S.measure + '_p10'], p90 = s[S.measure + '_p90'];
    const facts = body.append('div').attr('class', 'facts');
    facts.append('div').html(`<span>Adults affected</span><b>${App.fmtPeople(v / 100 * s.adults)}</b>`);
    facts.append('div').html(`<span>Spread between tracts (10th–90th pct.)</span><b>${App.fmt1(p10)}% – ${App.fmt1(p90)}%</b>`);
    facts.append('div').html(`<span>Census tracts</span><b>${d3.format(',')(s.n_tracts)}</b>`);
    facts.append('div').html(`<span>Counties</span><b>${s.n_counties}</b>`);
    body.append('p').attr('class', 'spread-label').text('Spread between tracts, not uncertainty: 8 in 10 of the state\'s neighborhoods fall in this range (crude rates).' +
      (s.no_weather ? ` No 2023 weather for ${s.abbr}: ${s.no_weather.toLowerCase()}.` : ''));
    const actions = body.append('div').attr('class', 'dl').style('margin-top', '8px');
    actions.append('button').text('See counties and tracts →').on('click', () => { setTab('drill'); document.querySelector('.tabs').scrollIntoView({ behavior: 'smooth' }); });
    actions.append('button').text('CSV').attr('aria-label', 'Download this comparison as CSV').on('click', () => App.downloadCSV('panel-chart', `${s.abbr}_comparison${App.fileSuffix()}`));
    actions.append('button').text('PNG').on('click', () => App.downloadPNG('panel-chart', `${s.abbr}_comparison${App.fileSuffix()}`));
    App.downloads['panel-chart'] = {
      title: () => `${s.name}: ${m.short.toLowerCase()} vs neighbors, region and U.S. (${rateWord()})`,
      note: coverageText,
      csv: () => comp.map(d => ({ place: d.label, type: d.kind === 'sel' ? 'selected' : d.kind === 'nb' ? 'neighbor' : 'reference', value_pct: d.v != null ? +d.v.toFixed(2) : 'no data', rate_type: rateWord() }))
        .concat([{ place: s.name, type: 'rank (1 = highest)', value_pct: `${r.rank} of ${r.n}`, rate_type: rateWord() },
          { place: s.name, type: 'tract spread p10-p90 (crude, not uncertainty)', value_pct: `${p10}-${p90}`, rate_type: 'crude' }])
    };
  }

  /* ================= drill-down ================= */
  async function renderDrill() {
    if (S.tab !== 'drill') return;
    if (!S.sel) { d3.select('#drill-hint').attr('hidden', null); d3.select('#drill-body').attr('hidden', true); return; }
    d3.select('#drill-hint').attr('hidden', true); d3.select('#drill-body').attr('hidden', null);
    const s = D.byAbbr.get(S.sel), m = App.MEASURES[S.measure];
    const cv = c => c[S.measure + sfx()];
    const cs = D.counties.filter(c => c.state === S.sel && cv(c) != null).sort((a, b) => d3.descending(cv(a), cv(b)));
    d3.select('#county-title').text(`${m.long}: counties in ${s.name} (${cs.length})`);
    d3.select('#county-sub').text(`% of adults, ${rateWord()}. Each dot is a county` + (S.measure === 'dep' ? '; the gray line runs from its lowest to highest tract (crude).' : '.') + ` Dark vertical line: ${s.name} (${App.fmt1(val(s))}%); light line: U.S. (${App.fmt1(usVal())}%). Click a county to see its tracts.`);
    const W = App.width('#county-chart', 700), rowH = 17, M = { t: 26, r: 40, b: 10, l: 160 };
    const H = M.t + cs.length * rowH + M.b;
    const svg = App.svg('#county-chart', W, H).attr('aria-label', `Counties in ${s.name}`);
    const lo = d3.min(cs, c => (S.measure === 'dep' ? Math.min(c.dep_min, cv(c)) : cv(c)));
    const hi = d3.max(cs, c => (S.measure === 'dep' ? Math.max(c.dep_max, cv(c)) : cv(c)));
    const x = d3.scaleLinear([Math.floor(lo - 1), Math.ceil(hi + 1)], [M.l, W - M.r]);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${M.t})`).call(d3.axisTop(x).ticks(6).tickSize(-(H - M.t - M.b)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${M.t})`).call(d3.axisTop(x).ticks(6).tickFormat(d => d + '%').tickSizeOuter(0));
    const sv = val(s), us = usVal();
    [[sv, `${s.abbr} ${App.fmt1(sv)}%`], [us, `U.S. ${App.fmt1(us)}%`]].forEach(([v, t], i) => {
      svg.append('line').attr('x1', x(v)).attr('x2', x(v)).attr('y1', M.t).attr('y2', H - M.b)
        .style('stroke', i ? '#a8a8a8' : App.INK).style('stroke-width', i ? 1 : 1.5);
    });
    svg.append('text').attr('class', 'axis-title').attr('x', M.l - 8).attr('y', M.t - 12).attr('text-anchor', 'end').text(`${m.short}, % of adults`);
    const g = svg.selectAll('g.c').data(cs, d => d.fips).join('g').attr('class', 'c')
      .attr('transform', (d, i) => `translate(0,${M.t + i * rowH + rowH / 2 + 2})`).style('cursor', 'pointer')
      .attr('tabindex', 0)
      .on('click', (ev, d) => { S.county = d.fips; renderDrill(); })
      .on('keydown', (ev, d) => { if (ev.key === 'Enter') { S.county = d.fips; renderDrill(); } })
      .on('mouseenter focus', (ev, d) => App.tip.show(`<b>${d.name} County</b>, ${d.state}<br>${m.short}: <b>${App.fmt1(cv(d))}%</b> (${rateWord()})` +
        (S.measure === 'dep' ? `<br>Tracts: ${d.n_tracts}, ranging ${App.fmt1(d.dep_min)}–${App.fmt1(d.dep_max)}% (crude)` : `<br>Tracts: ${d.n_tracts}`) +
        `<br>Adults: ${App.fmtPeople(d.adults)} · affected: ${App.fmtPeople(cv(d) / 100 * d.adults)}` +
        (d.winter_f != null ? `<br>2023 winter ${App.fmt1(d.winter_f)} °F · summer ${App.fmt1(d.summer_f)} °F` : '<br><span class="muted">No 2023 weather match</span>'), ev))
      .on('mousemove', ev => App.tip.move(ev)).on('mouseleave blur', () => App.tip.hide());
    g.append('rect').attr('x', 0).attr('y', -rowH / 2).attr('width', W).attr('height', rowH).attr('fill', d => (d.fips === S.county ? '#eaf2fc' : 'transparent'));
    g.append('text').attr('x', M.l - 8).attr('y', 4).attr('text-anchor', 'end').style('fill', d => (d.fips === S.county ? App.INK : App.INK2))
      .style('font-weight', d => (d.fips === S.county ? 700 : 400)).text(d => (d.name.length > 24 ? d.name.slice(0, 23) + '…' : d.name));
    if (S.measure === 'dep') g.append('line').attr('x1', d => x(d.dep_min)).attr('x2', d => x(d.dep_max)).attr('stroke', '#c9c9c9').attr('stroke-width', 2).attr('stroke-linecap', 'round');
    g.append('circle').attr('cx', d => x(cv(d))).attr('r', 4.5).attr('fill', d => (d.fips === S.county ? App.S2 : App.S1)).attr('stroke', '#fff').attr('stroke-width', 1.5);
    App.downloads['county-chart'] = {
      title: () => `${m.long}: counties in ${s.name} (% of adults, ${rateWord()})`, note: coverageText,
      csv: () => cs.map(c => ({ county_fips: c.fips, county: c.name, state: c.state, rate_type: rateWord(), value_pct: +cv(c).toFixed(2),
        adults: c.adults, adults_affected_rounded: App.fmtPeople(cv(c) / 100 * c.adults), n_tracts: c.n_tracts,
        tract_min_dep_crude: c.dep_min, tract_max_dep_crude: c.dep_max, winter_2023_f: c.winter_f, summer_2023_f: c.summer_f }))
    };

    // tracts
    if (!S.county) { d3.select('#tract-card').attr('hidden', true); return; }
    let tracts = tractCache.get(S.sel);
    if (!tracts) { tracts = await d3.csv(`data/tracts/${S.sel}.csv`, d3.autoType); tracts.forEach(t => { t.tract = String(t.tract).padStart(11, '0'); t.county = String(t.county).padStart(5, '0'); }); tractCache.set(S.sel, tracts); }
    const c = D.counties.find(c => c.fips === S.county);
    const k = S.measure, ts = tracts.filter(t => t.county === S.county).sort((a, b) => d3.ascending(a[k], b[k]));
    d3.select('#tract-card').attr('hidden', null);
    d3.select('#tract-title').text(`${m.long}: ${ts.length} tracts in ${c.name} County, ${s.abbr} (crude, with 95% CIs)`);
    const TW = App.width('#tract-chart', 700), TM = { t: 14, r: 20, b: 40, l: 50 }, TH = 300;
    const tsvg = App.svg('#tract-chart', TW, TH).attr('aria-label', `Tracts in ${c.name} County`);
    const tx = d3.scaleBand(ts.map(t => t.tract), [TM.l, TW - TM.r]).padding(0.15);
    const ty = d3.scaleLinear([d3.min(ts, t => t[k + '_lo']) - 1, d3.max(ts, t => t[k + '_hi']) + 1], [TH - TM.b, TM.t]).nice();
    tsvg.append('g').attr('class', 'grid').attr('transform', `translate(${TM.l},0)`).call(d3.axisLeft(ty).ticks(6).tickSize(-(TW - TM.l - TM.r)).tickFormat(''));
    tsvg.append('g').attr('class', 'axis').attr('transform', `translate(${TM.l},0)`).call(d3.axisLeft(ty).ticks(6).tickFormat(d => d + '%').tickSizeOuter(0));
    tsvg.append('line').attr('x1', TM.l).attr('x2', TW - TM.r).attr('y1', TH - TM.b).attr('y2', TH - TM.b).attr('stroke', '#c2c2c2');
    tsvg.append('text').attr('class', 'axis-title').attr('x', (TM.l + TW - TM.r) / 2).attr('y', TH - 10).attr('text-anchor', 'middle').text('Census tracts, sorted from lowest to highest estimate');
    tsvg.append('text').attr('class', 'axis-title').attr('transform', `translate(12,${(TH - TM.b + TM.t) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(`${m.short}, % of adults (crude)`);
    const cc = k === 'dep' ? (c.dep) : (c.mh);
    tsvg.append('line').attr('class', 'ref-line').attr('x1', TM.l).attr('x2', TW - TM.r).attr('y1', ty(cc)).attr('y2', ty(cc));
    tsvg.append('text').attr('class', 'annot-sub').attr('x', TW - TM.r).attr('y', ty(cc) - 5).attr('text-anchor', 'end').text(`County ${App.fmt1(cc)}% (crude)`);
    const bw = tx.bandwidth(), cx = t => tx(t.tract) + bw / 2;
    const tg = tsvg.selectAll('g.tr').data(ts, d => d.tract).join('g').attr('class', 'tr');
    tg.append('line').attr('x1', cx).attr('x2', cx).attr('y1', t => ty(t[k + '_lo'])).attr('y2', t => ty(t[k + '_hi']))
      .attr('stroke', App.S1).attr('stroke-opacity', 0.45).attr('stroke-width', Math.max(1, Math.min(3, bw * 0.6)));
    tg.append('circle').attr('cx', cx).attr('cy', t => ty(t[k])).attr('r', Math.max(1.5, Math.min(4, bw / 2))).attr('fill', App.S1);
    tg.append('rect').attr('x', t => tx(t.tract) - tx.step() * tx.paddingInner() / 2).attr('width', tx.step()).attr('y', TM.t).attr('height', TH - TM.b - TM.t)
      .attr('fill', 'transparent')
      .on('mouseenter', (ev, t) => App.tip.show(`<b>Tract ${t.tract}</b><br>${m.short}: <b>${App.fmt1(t[k])}%</b><br>95% CI ${App.fmt1(t[k + '_lo'])}–${App.fmt1(t[k + '_hi'])}%<br>Adults: ${App.fmtPeople(t.adults)}`, ev))
      .on('mousemove', ev => App.tip.move(ev)).on('mouseleave', () => App.tip.hide());
    App.downloads['tract-chart'] = {
      title: () => `${m.long}: tracts in ${c.name} County, ${s.abbr} (% of adults, crude, 95% CI)`, note: coverageText,
      csv: () => ts.map(t => ({ tract_fips: t.tract, county_fips: t.county, adults: t.adults, value_pct_crude: t[k], ci95_low: t[k + '_lo'], ci95_high: t[k + '_hi'] }))
    };
  }

  /* ================= distress vs diagnosis ================= */
  function renderGap() {
    if (S.tab !== 'gap') return;
    const rows = gapRows().filter(g => g.qualifies).sort((a, b) => d3.descending(a.gap, b.gap));
    const W = App.width('#gap-chart', 700), rowH = 46, M = { t: 30, r: 60, b: 44, l: 120 };
    const H = M.t + rows.length * rowH + M.b;
    const svg = App.svg('#gap-chart', W, H).attr('aria-label', 'Distress compared with diagnosed depression, qualifying states');
    const ext = d3.max(rows, r => Math.max(Math.abs(r.mhVs), Math.abs(r.depVs)));
    const x = d3.scaleLinear([-Math.ceil(ext + 1), Math.ceil(ext + 1)], [M.l, W - M.r]);
    const y = d3.scaleBand(rows.map(r => r.s.abbr), [M.t, M.t + rows.length * rowH]).padding(0.2);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(8).tickSize(-(H - M.b - M.t)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(8).tickFormat(d => (d > 0 ? '+' : '') + d + '%').tickSizeOuter(0));
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', M.t - 8).attr('y2', H - M.b).attr('stroke', App.INK).attr('stroke-width', 1.2);
    svg.append('text').attr('class', 'annot-sub').attr('x', x(0) - 8).attr('y', M.t - 14).attr('text-anchor', 'end').text('← below the U.S. rate');
    svg.append('text').attr('class', 'annot-sub').attr('x', x(0) + 8).attr('y', M.t - 14).text('above the U.S. rate →');
    svg.append('text').attr('class', 'axis-title').attr('x', (M.l + W - M.r) / 2).attr('y', H - 8).attr('text-anchor', 'middle').text(`% difference from the U.S. rate (${rateWord()})`);
    const bh = y.bandwidth() / 2 - 1;
    const g = svg.selectAll('g.r').data(rows).join('g').attr('class', 'r').attr('transform', r => `translate(0,${y(r.s.abbr)})`);
    g.append('text').attr('x', M.l - 10).attr('y', y.bandwidth() / 2 + 4).attr('text-anchor', 'end').style('fill', App.INK).style('font-weight', 600).style('font-size', '12px').text(r => r.s.name);
    const bar = (sel, key, off, fill, lab) => {
      sel.append('rect').attr('x', r => Math.min(x(0), x(r[key]))).attr('y', off).attr('height', bh)
        .attr('width', r => Math.abs(x(r[key]) - x(0))).attr('fill', fill).attr('rx', 3)
        .on('mouseenter', (ev, r) => App.tip.show(`<b>${r.s.name}</b><br>${lab}: ${App.fmtSigned(r[key])}% vs U.S.`, ev))
        .on('mousemove', ev => App.tip.move(ev)).on('mouseleave', () => App.tip.hide());
      sel.append('text').attr('x', r => x(r[key]) + (r[key] >= 0 ? 5 : -5)).attr('y', off + bh / 2 + 4)
        .attr('text-anchor', r => (r[key] >= 0 ? 'start' : 'end')).style('fill', App.INK).style('font-size', '10.5px')
        .text(r => App.fmtSigned(r[key]) + '%');
    };
    bar(g, 'mhVs', 0, App.S2, 'Frequent distress');
    bar(g, 'depVs', bh + 2, App.S1, 'Diagnosed depression');
    d3.select('#gap-legend').html(`<span><span class="sw" style="background:${App.S2}"></span>Frequent distress vs U.S.</span><span><span class="sw" style="background:${App.S1}"></span>Diagnosed depression vs U.S.</span>`);
    d3.select('#gap-sub').text(`The ${rows.length} states where frequent distress is above the U.S. rate but diagnosed depression is below it (${rateWord()} rates). Bars show % difference from the U.S. rate.`);
    d3.select('#gap-text').html('<p>' + rows.map(r => `<strong>${r.s.name}</strong>: frequent distress is ${App.fmt1(r.mhVs)}% above the U.S. rate (${App.fmt1(val(r.s, 'mh'))}% of adults), while diagnosed depression is ${App.fmt1(-r.depVs)}% below it (${App.fmt1(val(r.s, 'dep'))}%).`).join('<br>') + '</p>');
    App.downloads['gap-chart'] = {
      title: () => `Distress compared with diagnosed depression (${rateWord()})`, note: () => coverageText() + ' Internal use; no screening data.',
      csv: () => rows.map(r => ({ state: r.s.name, distress_pct: +val(r.s, 'mh').toFixed(2), depression_pct: +val(r.s, 'dep').toFixed(2),
        distress_vs_us_pct: +r.mhVs.toFixed(1), depression_vs_us_pct: +r.depVs.toFixed(1), rate_type: rateWord() }))
    };
  }

  /* ================= weather ================= */
  function renderWeather() {
    if (S.tab !== 'weather') return;
    const season = S.season, key = season + '_f';
    const pts = D.states.filter(s => val(s, 'dep') != null && s[key] != null);
    const W = App.width('#wx-chart', 640), H = Math.round(Math.min(440, W * 0.7)), M = { t: 20, r: 20, b: 46, l: 52 };
    const svg = App.svg('#wx-chart', W, H).attr('aria-label', `2023 ${season} temperature vs depression`);
    const x = d3.scaleLinear().domain(d3.extent(pts, d => d[key])).nice().range([M.l, W - M.r]);
    const y = d3.scaleLinear().domain(d3.extent(pts, d => val(d, 'dep'))).nice().range([H - M.b, M.t]);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(6).tickSize(-(W - M.l - M.r)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(7).tickFormat(d => d + '°').tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat(d => d + '%').tickSizeOuter(0));
    svg.append('text').attr('class', 'axis-title').attr('x', (M.l + W - M.r) / 2).attr('y', H - 8).attr('text-anchor', 'middle')
      .text(`Average 2023 ${season} temperature (°F, ${season === 'summer' ? 'Jun–Aug' : 'Jan–Feb'}), adult-weighted`);
    svg.append('text').attr('class', 'axis-title').attr('transform', `translate(13,${(H - M.b + M.t) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(`Depression, % of adults (${rateWord()})`);
    const label = new Set(['LA', 'FL', 'AZ', 'WV', 'NJ', 'TX'].concat(S.sel ? [S.sel] : []));
    const g = svg.selectAll('g.p').data(pts, d => d.abbr).join('g').attr('class', 'p')
      .attr('transform', d => `translate(${x(d[key])},${y(val(d, 'dep'))})`).style('cursor', 'pointer')
      .on('click', (ev, d) => select(S.sel === d.abbr ? null : d.abbr))
      .on('mouseenter', (ev, d) => App.tip.show(`<b>${d.name}</b><br>2023 ${season}: ${App.fmt1(d[key])} °F<br>Depression: ${App.fmt1(val(d, 'dep'))}% (${rateWord()})`, ev))
      .on('mousemove', ev => App.tip.move(ev)).on('mouseleave', () => App.tip.hide());
    g.append('circle').attr('r', 12).attr('fill', 'transparent');
    g.append('circle').attr('r', d => (d.abbr === S.sel ? 7 : 5.5)).attr('fill', d => (d.abbr === S.sel ? App.S2 : App.S1)).attr('stroke', '#fff').attr('stroke-width', 2);
    g.filter(d => label.has(d.abbr)).append('text').attr('x', 8).attr('y', -6).style('fill', App.INK).style('font-weight', d => (d.abbr === S.sel ? 700 : 500)).text(d => d.abbr);
    const c = D.meta.correlations.find(c => c.version.startsWith(season === 'summer' ? 'Summer, population' : 'Winter, population') && c.measure === (S.rate === 'age' ? 'age' : 'crude'))
      || D.meta.correlations.find(c => c.version.startsWith(season === 'summer' ? 'Summer, population' : 'Winter, population'));
    svg.append('text').attr('class', 'annot').attr('x', W - M.r).attr('y', M.t + 4).attr('text-anchor', 'end').text(`r = ${App.fmtR(c.r)} (95% CI ${App.fmtR(c.lo)} to ${App.fmtR(c.hi)})`);
    svg.append('text').attr('class', 'annot-sub').attr('x', W - M.r).attr('y', M.t + 20).attr('text-anchor', 'end').text(`n = ${c.n} states · Spearman ρ = ${App.fmtR(c.rho)}`);
    d3.select('#wx-title').text(`2023 ${season} temperature and diagnosed depression`);
    App.downloads['wx-chart'] = {
      title: () => `2023 ${season} temperature vs diagnosed depression by state (${rateWord()})`,
      note: () => `r = ${App.fmtR(c.r)} (95% CI ${App.fmtR(c.lo)} to ${App.fmtR(c.hi)}), n = ${c.n}. Association only; one year of weather. Excluded: KY, PA, CT, AK, HI, DC.`,
      csv: () => pts.map(d => ({ state: d.name, [`${season}_2023_f`]: +d[key].toFixed(2), depression_pct: +val(d, 'dep').toFixed(2), rate_type: rateWord() }))
    };

    // CI forest plot
    const cr = D.meta.correlations.filter(c => c.measure === (S.rate === 'age' ? 'age' : 'crude'));
    const CW = App.width('#wx-ci', 360), rowH = 40, CM = { t: 10, r: 16, b: 40, l: 16 };
    const CH = CM.t + cr.length * rowH + CM.b;
    const csvg = App.svg('#wx-ci', CW, CH).attr('aria-label', 'Correlation estimates with 95% confidence intervals');
    const cx = d3.scaleLinear([-0.7, 0.5], [CM.l, CW - CM.r]);
    csvg.append('g').attr('class', 'grid').attr('transform', `translate(0,${CH - CM.b})`).call(d3.axisBottom(cx).ticks(6).tickSize(-(CH - CM.b - CM.t)).tickFormat(''));
    csvg.append('g').attr('class', 'axis').attr('transform', `translate(0,${CH - CM.b})`).call(d3.axisBottom(cx).ticks(6).tickFormat(App.fmtR).tickSizeOuter(0));
    csvg.append('line').attr('x1', cx(0)).attr('x2', cx(0)).attr('y1', CM.t).attr('y2', CH - CM.b).attr('stroke', App.INK).attr('stroke-width', 1);
    csvg.append('text').attr('class', 'axis-title').attr('x', (CM.l + CW - CM.r) / 2).attr('y', CH - 8).attr('text-anchor', 'middle').text('Correlation r with 95% CI (0 = no association)');
    const isCur = d => d.version.toLowerCase().startsWith(season) && d.version.includes('weighted');
    const rg = csvg.selectAll('g.ci').data(cr).join('g').attr('class', 'ci').attr('transform', (d, i) => `translate(0,${CM.t + i * rowH})`);
    rg.append('text').attr('x', CM.l).attr('y', 12).style('fill', d => (isCur(d) ? App.INK : App.INK2)).style('font-weight', d => (isCur(d) ? 650 : 400))
      .text(d => d.version.replace(' (Round 1)', '').replace(' (Round 2)', '') + (d.measure === 'age' ? '' : ''));
    rg.append('line').attr('x1', d => cx(d.lo)).attr('x2', d => cx(d.hi)).attr('y1', 25).attr('y2', 25).attr('stroke', d => (isCur(d) ? App.S2 : App.S1)).attr('stroke-width', 2).attr('stroke-linecap', 'round');
    rg.append('circle').attr('cx', d => cx(d.r)).attr('cy', 25).attr('r', 5).attr('fill', d => (isCur(d) ? App.S2 : App.S1)).attr('stroke', '#fff').attr('stroke-width', 2);
    rg.append('text').attr('x', CW - CM.r).attr('y', 12).attr('text-anchor', 'end').style('fill', App.INK).style('font-variant-numeric', 'tabular-nums')
      .text(d => `${App.fmtR(d.r)} [${App.fmtR(d.lo)}, ${App.fmtR(d.hi)}]`);
    rg.on('mouseenter', (ev, d) => App.tip.show(`<b>${d.version}</b><br>r = ${App.fmtR(d.r)}, 95% CI ${App.fmtR(d.lo)} to ${App.fmtR(d.hi)}, p = ${d.p.toFixed(3)}<br>Spearman ρ = ${App.fmtR(d.rho)}` +
      (d.loo ? `<br>Leave-one-state-out range: ${d.loo}<br><span class="muted">${d.influential}</span>` : ''), ev))
      .on('mousemove', ev => App.tip.move(ev)).on('mouseleave', () => App.tip.hide());
  }

  /* ================= rural to urban ================= */
  function renderRural() {
    if (S.tab !== 'rural') return;
    const BINS = D.meta.rural_urban.map(b => b.bin);
    const key = S.measure + sfx();
    const cs = D.counties.filter(c => c[key] != null);
    const W = App.width('#ru-chart', 800), H = 440, M = { t: 20, r: 20, b: 52, l: 54 };
    const svg = App.svg('#ru-chart', W, H).attr('aria-label', 'Counties by population size');
    const x = d3.scaleBand(BINS, [M.l, W - M.r]).padding(0.25);
    const y = d3.scaleLinear().domain(d3.extent(cs, c => c[key])).nice().range([H - M.b, M.t]);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(7).tickSize(-(W - M.l - M.r)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - M.b})`).call(d3.axisBottom(x).tickSizeOuter(0)
      .tickFormat(b => `${b} (${cs.filter(c => c.size === b).length})`));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(7).tickFormat(d => d + '%').tickSizeOuter(0));
    svg.append('text').attr('class', 'axis-title').attr('x', (M.l + W - M.r) / 2).attr('y', H - 10).attr('text-anchor', 'middle').text('County total population (number of counties)');
    svg.append('text').attr('class', 'axis-title').attr('transform', `translate(13,${(H - M.b + M.t) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(`${App.MEASURES[S.measure].short}, % of adults (${rateWord()})`);
    const rnd = d3.randomLcg(42);
    const jit = new Map(cs.map(c => [c.fips, (rnd() - 0.5)]));
    const bw = x.bandwidth();
    const stats = BINS.map(b => { const v = cs.filter(c => c.size === b).map(c => c[key]).sort(d3.ascending); return { b, n: v.length, med: d3.median(v), q1: d3.quantile(v, .25), q3: d3.quantile(v, .75) }; });
    svg.selectAll('rect.iqr').data(stats).join('rect').attr('class', 'iqr').attr('x', s => x(s.b)).attr('width', bw)
      .attr('y', s => y(s.q3)).attr('height', s => y(s.q1) - y(s.q3)).attr('fill', '#eef1f5').attr('rx', 4);
    const others = cs.filter(c => c.state !== S.sel), mine = cs.filter(c => c.state === S.sel);
    svg.append('g').selectAll('circle').data(others).join('circle')
      .attr('cx', c => x(c.size) + bw / 2 + jit.get(c.fips) * bw * 0.85).attr('cy', c => y(c[key])).attr('r', 2.2)
      .attr('fill', App.S1).attr('fill-opacity', 0.32);
    svg.selectAll('line.med').data(stats).join('line').attr('class', 'med').attr('x1', s => x(s.b) - 4).attr('x2', s => x(s.b) + bw + 4)
      .attr('y1', s => y(s.med)).attr('y2', s => y(s.med)).attr('stroke', App.INK).attr('stroke-width', 2.5);
    svg.selectAll('text.med').data(stats).join('text').attr('class', 'annot').attr('x', s => x(s.b) + bw + 6).attr('y', s => y(s.med) + 4).text(s => App.fmt1(s.med) + '%');
    svg.append('g').selectAll('circle').data(mine).join('circle')
      .attr('cx', c => x(c.size) + bw / 2 + jit.get(c.fips) * bw * 0.85).attr('cy', c => y(c[key])).attr('r', 4)
      .attr('fill', App.S2).attr('stroke', '#fff').attr('stroke-width', 1.5);
    // nearest-point hover layer
    const delaunay = d3.Delaunay.from(cs, c => x(c.size) + bw / 2 + jit.get(c.fips) * bw * 0.85, c => y(c[key]));
    svg.append('rect').attr('x', M.l).attr('y', M.t).attr('width', W - M.l - M.r).attr('height', H - M.t - M.b).attr('fill', 'transparent')
      .on('mousemove', ev => {
        const [mx, my] = d3.pointer(ev); const i = delaunay.find(mx, my); const c = cs[i];
        App.tip.show(`<b>${c.name}</b>, ${c.state}<br>Population ${d3.format(',')(c.pop)}<br>${App.MEASURES[S.measure].short}: ${App.fmt1(c[key])}%`, ev);
      }).on('mouseleave', () => App.tip.hide());
    d3.select('#ru-title').text(`${App.MEASURES[S.measure].long}, by county size`);
    d3.select('#tab-rural .sub').text('Each dot is a county, grouped by total population. The black bar marks the median; the shaded band is the middle half of counties.' +
      (S.sel ? ` Orange dots are counties in ${D.byAbbr.get(S.sel).name}.` : ' Select a state to highlight its counties.'));
    App.downloads['ru-chart'] = {
      title: () => `${App.MEASURES[S.measure].long} by county size (${rateWord()})`, note: coverageText,
      csv: () => stats.map(s => ({ county_population: s.b, n_counties: s.n, median_pct: +s.med.toFixed(2), q1_pct: +s.q1.toFixed(2), q3_pct: +s.q3.toFixed(2), rate_type: rateWord() }))
    };
  }

  /* ================= about tables ================= */
  async function renderAboutTables() {
    const [log, un] = await Promise.all([d3.csv('data/cleaning_log.csv'), d3.csv('data/unmatched_counties.csv')]);
    const draw = (id, rows, cols, labels) => {
      const t = d3.select(id);
      t.append('thead').append('tr').selectAll('th').data(labels).join('th').text(d => d);
      t.append('tbody').selectAll('tr').data(rows).join('tr').selectAll('td').data(r => cols.map(c => r[c])).join('td').text(d => d);
    };
    draw('#log-table', log, ['step', 'issue', 'rows_affected', 'action', 'alternative_rejected'], ['Step', 'Issue', 'Rows', 'Action taken', 'Alternative rejected']);
    draw('#unmatched-table', un.map(r => ({ ...r, place: r.CountyName ? `${r.CountyName}, ${r.StateAbbr}` : `${r.state} (FIPS ${r.CountyFIPS})` })),
      ['CountyFIPS', 'place', 'side', 'reason'], ['FIPS', 'County', 'Present in', 'Reason']);
  }

  let doms;
  function renderAll() {
    color = App.colorScale(doms[S.measure]);
    d3.selectAll('.dyn-coverage').text(coverageText());
    renderMap(); renderTable(); renderPanel();
    renderDrill(); renderGap(); renderWeather(); renderRural();
  }

  App.ready.then(data => {
    D = data; hasAge = !!D.meta.has_age_adjusted; S.rate = 'crude';
    // fixed color domain per measure across both rate types, so switching keeps the legend honest
    const domainFor = m => {
      const v = D.states.flatMap(s => [s[m], s[m + '_age']]).filter(x => x != null);
      return [Math.floor(d3.min(v)), Math.ceil(d3.max(v))];
    };
    doms = { dep: domainFor('dep'), mh: domainFor('mh') };
    initControls(); App.initDownloadButtons(); renderAboutTables();
    setTab('states');
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(renderAll, 200); });
  });
})();
