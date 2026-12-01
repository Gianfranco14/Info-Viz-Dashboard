/* Authored story: one D3 chart whose 49 state marks morph between six views. */
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DUR = reduce ? 0 : 900;
  let current = 'map', W, H, svg, gMarks, gLabels, gX, gY, gAnn, gGridY, states, meta, color;

  const STEPS = {
    map: {
      title: 'Adults ever diagnosed with depression, by state',
      sub: '% of adults, crude rates · darker = higher · gray = no data',
      coverage: 'Modeled estimates (CDC PLACES 2025). No data: KY, PA.'
    },
    rank: {
      title: 'States ranked by depression',
      sub: '% of adults ever diagnosed, crude rates · each dot is a state',
      coverage: 'Modeled estimates (CDC PLACES 2025). Not shown: KY, PA (no data).'
    },
    count: {
      title: 'Adults with diagnosed depression',
      sub: 'Same ranking; dot area = number of adults affected',
      coverage: 'Modeled estimates (CDC PLACES 2025). Counts rounded. Not shown: KY, PA (no data).'
    },
    weather: {
      title: '2023 summer temperature and diagnosed depression',
      sub: 'Each dot is a state · temperature weighted by where adults live',
      coverage: 'Association only, 2023 weather (not climate). Excluded: KY, PA (no PLACES data); CT (no weather match); AK, HI, DC (no NOAA coverage). n = 45.'
    },
    gap: {
      title: 'Frequent distress and diagnosed depression',
      sub: '% of adults, crude rates · lines mark the U.S. rates',
      coverage: 'Modeled estimates (CDC PLACES 2025). Not shown: KY, PA (no data). Distress compared with diagnosed depression, not a screening gap.'
    },
    end: {
      title: 'Adults ever diagnosed with depression, by state',
      sub: '% of adults, crude rates · darker = higher · gray = no data',
      coverage: 'Modeled estimates (CDC PLACES 2025). No data: KY, PA.'
    }
  };

  const LABELS = {
    rank: ['WV', 'NJ', 'TN', 'HI', 'FL'],
    count: ['CA', 'TX', 'FL', 'WV'],
    weather: ['LA', 'FL', 'AZ', 'TX', 'WV', 'NJ'],
    gap: ['CA', 'GA', 'MS', 'NV', 'TX', 'WV', 'NJ']
  };

  const NUDGE = { gap: { GA: [-12, 10], MS: [4, 0] } };

  function heroTiles() {
    const m = meta;
    const have = states.filter(s => s.dep != null);
    const lo = d3.least(have, s => s.dep), hi = d3.greatest(have, s => s.dep);
    const depAdults = d3.sum(have, s => s.dep / 100 * s.adults);
    const tiles = [
      { v: `${App.fmt1(lo.dep)}% – ${App.fmt1(hi.dep)}%`, l: `Depression rate, ${lo.name} to ${hi.name}` },
      { v: App.fmtPeople(depAdults).replace(' million', 'M'), l: 'Adults ever diagnosed with depression' },
      { v: 'r = +0.04 to −0.32', l: '2023 temperature vs depression across 45 states: weak and inconsistent' },
      { v: '5 states', l: 'Where distress is above the U.S. rate but diagnosis is below it' }
    ];
    d3.select('#hero-tiles').selectAll('.tile').data(tiles).join('div').attr('class', 'tile')
      .html(d => `<div class="v">${d.v}</div><div class="l">${d.l}</div>`);
  }

  function build() {
    const box = document.getElementById('story-chart');
    W = App.width(box, 640);
    H = Math.round(Math.min(W * 0.72, window.innerHeight * 0.58));
    H = Math.max(H, 300);
    svg = App.svg(box, W, H).attr('aria-label', 'Story chart');
    gGridY = svg.append('g').attr('class', 'grid');
    gX = svg.append('g').attr('class', 'axis x');
    gY = svg.append('g').attr('class', 'axis y');
    gAnn = svg.append('g');
    gMarks = svg.append('g');
    gLabels = svg.append('g');

    gMarks.selectAll('rect').data(states, d => d.abbr).join('rect')
      .attr('tabindex', 0)
      .on('mouseenter focus', (ev, d) => App.tip.show(tipHtml(d), ev))
      .on('mousemove', ev => App.tip.move(ev))
      .on('mouseleave blur', () => App.tip.hide());
    gLabels.selectAll('text').data(states, d => d.abbr).join('text')
      .attr('class', 'tile-label').attr('text-anchor', 'middle').text(d => d.abbr);
    render(current, true);
  }

  function tipHtml(d) {
    if (d.dep == null) return `<b>${d.name}</b><br><span class="muted">No PLACES depression or distress data</span>`;
    let s = `<b>${d.name}</b><br>Depression: ${App.fmt1(d.dep)}%<br>Frequent distress: ${App.fmt1(d.mh)}%<br>Adults with depression: ${App.fmtPeople(d.dep / 100 * d.adults)}`;
    if (d.summer_f != null) s += `<br>2023 summer: ${App.fmt1(d.summer_f)} °F · winter: ${App.fmt1(d.winter_f)} °F`;
    else if (d.no_weather) s += `<br><span class="muted">No weather match</span>`;
    return s;
  }

  const M = { t: 16, r: 20, b: 46, l: 50 };

  function layout(step) {
    const have = states.filter(s => s.dep != null);
    const pos = new Map();
    const xA = { show: false }, yA = { show: false };
    const ann = [];
    if (step === 'map' || step === 'end') {
      const cols = 12, rows = 8;
      const cell = Math.min((W - 10) / cols, (H - 6) / rows);
      const ox = (W - cell * cols) / 2, oy = (H - cell * rows) / 2;
      states.forEach(s => pos.set(s.abbr, {
        x: ox + s.col * cell + 2, y: oy + s.row * cell + 2, w: cell - 4, h: cell - 4, rx: 5,
        fill: s.dep == null ? App.NODATA : color(s.dep), op: 1, label: true, lx: ox + s.col * cell + cell / 2, ly: oy + s.row * cell + cell / 2 + 4
      }));
      return { pos, xA, yA, ann };
    }
    const iw = W - M.l - M.r, ih = H - M.t - M.b;
    const y = d3.scaleLinear([13, 32], [M.t + ih, M.t]);
    if (step === 'rank' || step === 'count') {
      const ranked = have.slice().sort((a, b) => d3.ascending(a.dep, b.dep));
      const x = d3.scalePoint(ranked.map(d => d.abbr), [M.l, M.l + iw]).padding(0.5);
      const r = d3.scaleSqrt([0, d3.max(have, d => d.dep / 100 * d.adults)], [0, Math.min(30, iw / 18)]);
      states.forEach(s => {
        if (s.dep == null) { pos.set(s.abbr, { hide: true }); return; }
        const sz = step === 'count' ? Math.max(5, r(s.dep / 100 * s.adults)) * 2 : 11;
        const hl = step === 'rank' ? ['WV', 'NJ'].includes(s.abbr) : false;
        pos.set(s.abbr, {
          cx: x(s.abbr), cy: y(s.dep), w: sz, h: sz, rx: sz / 2,
          fill: hl ? App.S2 : App.S1, op: step === 'count' ? 0.72 : 1,
          label: LABELS[step].includes(s.abbr), lx: x(s.abbr), ly: y(s.dep) - sz / 2 - 6
        });
      });
      const us = meta.US.dep;
      ann.push({ type: 'hline', y: y(us), x1: M.l, x2: M.l + iw, text: `U.S. ${App.fmt1(us)}%` });
      Object.assign(xA, { show: true, title: 'States, ranked from lowest to highest depression rate', none: true });
      Object.assign(yA, { show: true, scale: y, title: 'Depression, % of adults' });
      return { pos, xA, yA, ann };
    }
    if (step === 'weather') {
      const wx = have.filter(s => s.summer_f != null);
      const x = d3.scaleLinear().domain(d3.extent(wx, d => d.summer_f)).nice().range([M.l, M.l + iw]);
      states.forEach(s => {
        if (s.dep == null || s.summer_f == null) { pos.set(s.abbr, { hide: true }); return; }
        pos.set(s.abbr, { cx: x(s.summer_f), cy: y(s.dep), w: 11, h: 11, rx: 5.5, fill: App.S1, op: 1,
          label: LABELS.weather.includes(s.abbr), lx: x(s.summer_f), ly: y(s.dep) - 11 });
      });
      ann.push({ type: 'text', x: M.l + iw, y: M.t + 6, anchor: 'end', text: 'r = −0.32 (95% CI −0.56 to −0.03)', sub: 'Winter: r = −0.17 (CI −0.45 to +0.13)' });
      Object.assign(xA, { show: true, scale: x, title: 'Average 2023 summer temperature (°F)' });
      Object.assign(yA, { show: true, scale: y, title: 'Depression, % of adults' });
      return { pos, xA, yA, ann };
    }
    if (step === 'gap') {
      const x = d3.scaleLinear([13, 32], [M.l, M.l + iw]);
      const yy = d3.scaleLinear([13.5, 22], [M.t + ih, M.t]);
      const usD = meta.US.dep, usM = meta.US.mh;
      states.forEach(s => {
        if (s.dep == null) { pos.set(s.abbr, { hide: true }); return; }
        const q = s.mh > usM && s.dep < usD;
        pos.set(s.abbr, { cx: x(s.dep), cy: yy(s.mh), w: 11, h: 11, rx: 5.5, fill: q ? App.S2 : App.S1, op: q ? 1 : 0.55,
          label: LABELS.gap.includes(s.abbr), lx: x(s.dep), ly: yy(s.mh) - 10 });
      });
      ann.push({ type: 'vline', x: x(usD), y1: M.t, y2: M.t + ih, text: `U.S. depression ${App.fmt1(usD)}%` });
      ann.push({ type: 'hline', y: yy(usM), x1: M.l, x2: M.l + iw, text: `U.S. distress ${App.fmt1(usM)}%` });
      ann.push({ type: 'text', x: M.l + 8, y: M.t + 6, anchor: 'start', text: 'More distress, less diagnosis', sub: 'distress above U.S., depression below' });
      Object.assign(xA, { show: true, scale: x, title: 'Depression (ever diagnosed), % of adults' });
      Object.assign(yA, { show: true, scale: yy, title: 'Frequent mental distress, % of adults' });
      return { pos, xA, yA, ann };
    }
  }

  function render(step, instant) {
    const t = svg.transition().duration(instant ? 0 : DUR).ease(d3.easeCubicInOut);
    const { pos, xA, yA, ann } = layout(step);
    const info = STEPS[step];
    d3.select('#story-title').text(info.title);
    d3.select('#story-sub').text(info.sub);
    d3.select('#story-coverage').text(info.coverage);
    legend(step);

    gMarks.selectAll('rect').transition(t)
      .attr('x', d => { const p = pos.get(d.abbr); return p.hide ? null : (p.x != null ? p.x : p.cx - p.w / 2); })
      .attr('y', d => { const p = pos.get(d.abbr); return p.hide ? null : (p.y != null ? p.y : p.cy - p.h / 2); })
      .attr('width', d => pos.get(d.abbr).hide ? 0 : pos.get(d.abbr).w)
      .attr('height', d => pos.get(d.abbr).hide ? 0 : pos.get(d.abbr).h)
      .attr('rx', d => pos.get(d.abbr).hide ? 0 : pos.get(d.abbr).rx)
      .attr('fill', d => pos.get(d.abbr).hide ? App.NODATA : pos.get(d.abbr).fill)
      .attr('fill-opacity', d => pos.get(d.abbr).hide ? 0 : pos.get(d.abbr).op)
      .attr('stroke', '#fff').attr('stroke-width', step === 'map' || step === 'end' ? 0 : 1.5);
    gMarks.selectAll('rect').style('pointer-events', d => pos.get(d.abbr).hide ? 'none' : null);

    gLabels.selectAll('text').transition(t)
      .attr('x', d => (pos.get(d.abbr).lx || 0) + (NUDGE[step] && NUDGE[step][d.abbr] ? NUDGE[step][d.abbr][0] : 0))
      .attr('y', d => (pos.get(d.abbr).ly || 0) + (NUDGE[step] && NUDGE[step][d.abbr] ? NUDGE[step][d.abbr][1] : 0))
      .attr('opacity', d => { const p = pos.get(d.abbr); return !p.hide && p.label ? 1 : 0; })
      .style('fill', d => {
        const p = pos.get(d.abbr);
        if (step === 'map' || step === 'end') return d.dep == null ? App.INK2 : App.textOn(p.fill);
        return App.INK;
      })
      .style('font-size', step === 'map' || step === 'end' ? Math.max(9, Math.min(12, W / 55)) + 'px' : '11px');

    // axes
    const iw = W - M.l - M.r, ih = H - M.t - M.b;
    gX.attr('transform', `translate(0,${M.t + ih})`);
    gY.attr('transform', `translate(${M.l},0)`);
    if (xA.show && xA.scale) gX.transition(t).attr('opacity', 1).call(d3.axisBottom(xA.scale).ticks(6).tickSizeOuter(0));
    else if (xA.show) { gX.selectAll('*').remove(); gX.transition(t).attr('opacity', 1); gX.append('line').attr('x1', M.l).attr('x2', M.l + iw).attr('stroke', '#c2c2c2'); }
    else gX.transition(t).attr('opacity', 0);
    if (yA.show) {
      gY.transition(t).attr('opacity', 1).call(d3.axisLeft(yA.scale).ticks(6).tickSizeOuter(0));
      gGridY.attr('transform', `translate(${M.l},0)`).transition(t).attr('opacity', 1)
        .call(d3.axisLeft(yA.scale).ticks(6).tickSize(-iw).tickFormat(''));
    } else { gY.transition(t).attr('opacity', 0); gGridY.transition(t).attr('opacity', 0); }

    // axis titles
    svg.selectAll('.axis-title').remove();
    if (xA.show) svg.append('text').attr('class', 'axis-title').attr('x', M.l + iw / 2).attr('y', H - 8).attr('text-anchor', 'middle').text(xA.title).attr('opacity', 0).transition(t).attr('opacity', 1);
    if (yA.show) svg.append('text').attr('class', 'axis-title').attr('transform', `translate(13,${M.t + ih / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(yA.title).attr('opacity', 0).transition(t).attr('opacity', 1);

    // annotations
    gAnn.selectAll('*').remove();
    ann.forEach(a => {
      const g = gAnn.append('g').attr('opacity', 0);
      if (a.type === 'hline') {
        g.append('line').attr('class', 'ref-line').attr('x1', a.x1).attr('x2', a.x2).attr('y1', a.y).attr('y2', a.y);
        g.append('text').attr('class', 'annot-sub').attr('x', a.x2).attr('y', a.y - 5).attr('text-anchor', 'end').text(a.text);
      } else if (a.type === 'vline') {
        g.append('line').attr('class', 'ref-line').attr('x1', a.x).attr('x2', a.x).attr('y1', a.y1).attr('y2', a.y2);
        g.append('text').attr('class', 'annot-sub').attr('x', a.x + 5).attr('y', a.y2 - 6).text(a.text);
      } else {
        g.append('text').attr('class', 'annot').attr('x', a.x).attr('y', a.y + 8).attr('text-anchor', a.anchor).text(a.text);
        if (a.sub) g.append('text').attr('class', 'annot-sub').attr('x', a.x).attr('y', a.y + 24).attr('text-anchor', a.anchor).text(a.sub);
      }
      g.transition().delay(instant ? 0 : DUR * 0.6).duration(reduce ? 0 : 400).attr('opacity', 1);
    });
    current = step;
  }

  function legend(step) {
    const L = d3.select('#story-legend').html('');
    if (step === 'map' || step === 'end') {
      const w = 220, h = 34;
      const s = L.append('svg').attr('width', w + 20).attr('height', h).attr('viewBox', `0 0 ${w + 20} ${h}`);
      const id = 'story-grad';
      const grad = s.append('defs').append('linearGradient').attr('id', id);
      const [a, b] = color.domain();
      d3.range(0, 1.01, 0.1).forEach(t => grad.append('stop').attr('offset', t).attr('stop-color', color(a + t * (b - a))));
      s.append('rect').attr('x', 10).attr('y', 4).attr('width', w).attr('height', 10).attr('rx', 2).attr('fill', `url(#${id})`);
      const x = d3.scaleLinear([a, b], [10, 10 + w]);
      s.append('g').attr('transform', 'translate(0,16)').call(d3.axisBottom(x).ticks(5).tickSize(3).tickFormat(d => d + '%')).call(g => g.select('.domain').remove()).selectAll('text').style('font-size', '10px').style('fill', '#5c5c5c');
      L.append('span').html('<span class="sw" style="background:' + App.NODATA + '"></span>No data');
    } else if (step === 'rank') {
      L.html(`<span><span class="sw" style="background:${App.S2}"></span>Highest and lowest states</span><span><span class="sw" style="background:${App.S1}"></span>Other states</span>`);
    } else if (step === 'count') {
      L.html(`<span><span class="sw" style="background:${App.S1};opacity:.72;border-radius:50%"></span>Dot area = adults with diagnosed depression (largest: California, about 6.3 million)</span>`);
    } else if (step === 'weather') {
      L.html(`<span><span class="sw" style="background:${App.S1};border-radius:50%"></span>State (n = 45)</span>`);
    } else if (step === 'gap') {
      L.html(`<span><span class="sw" style="background:${App.S2};border-radius:50%"></span>Distress above U.S., depression below (5 states)</span><span><span class="sw" style="background:${App.S1};opacity:.55;border-radius:50%"></span>Other states</span>`);
    }
  }

  App.ready.then(({ states: s, meta: m }) => {
    states = s; meta = m;
    const vals = states.filter(d => d.dep != null).map(d => d.dep);
    color = App.colorScale([Math.floor(d3.min(vals)), Math.ceil(d3.max(vals))]);
    heroTiles();
    build();
    const steps = document.querySelectorAll('.step');
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        steps.forEach(x => x.classList.toggle('active', x === e.target));
        const st = e.target.dataset.step;
        if (st !== current) render(st);
      });
    }, { rootMargin: window.matchMedia('(max-width: 900px)').matches ? '-72% 0px -24% 0px' : '-45% 0px -45% 0px' });
    steps.forEach(s => io.observe(s));
    steps[0].classList.add('active');
    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 200); });
  });
})();
