/* Shared helpers: data loading, formats, color, tooltip, downloads. */
const App = {
  data: {},
  fmtPct: d3.format('.1f'),
  fmt1: d3.format('.1f'),
  fmtSigned: d => (d > 0 ? '+' : d < 0 ? '−' : '') + d3.format('.1f')(Math.abs(d)),
  fmtR: d => (d < 0 ? '−' : d > 0 ? '+' : '') + d3.format('.2f')(Math.abs(d)),
  RAMP: ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'],
  NODATA: '#dedcd6',
  S1: '#257de0', S2: '#f47230', INK: '#191919', INK2: '#5c5c5c',
  MEASURES: {
    dep: { short: 'Depression', long: 'Adults ever diagnosed with depression', noun: 'diagnosed depression' },
    mh: { short: 'Frequent distress', long: 'Adults with frequent mental distress', noun: 'frequent mental distress' }
  },
  EXCLUDED_TEXT: 'No data: KY, PA (PLACES has no values).',
};

/* Round adult counts: "6.4 million", "870,000" */
App.fmtPeople = n => {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1e6) return d3.format('.1f')(n / 1e6) + ' million';
  if (n >= 1e4) return d3.format(',')(Math.round(n / 1e3) * 1e3);
  return d3.format(',')(Math.round(n / 100) * 100);
};
App.fmtPeopleShort = n => n >= 1e6 ? d3.format('.1f')(n / 1e6) + 'M' : d3.format(',')(Math.round(n / 1e3)) + 'K';

App.colorScale = (domain) => {
  const interp = d3.piecewise(d3.interpolateRgb, App.RAMP);
  return d3.scaleSequential(domain, interp).clamp(true);
};
App.textOn = (fill) => (d3.hsl(fill).l < 0.55 ? '#ffffff' : App.INK);

/* ---------------- tooltip ---------------- */
App.tip = {
  el: null,
  show(html, ev) {
    if (!this.el) this.el = document.getElementById('tooltip');
    this.el.innerHTML = html; this.el.hidden = false; this.move(ev);
  },
  move(ev) {
    if (!this.el || this.el.hidden) return;
    let x, y;
    if (ev && ev.clientX != null) { x = ev.clientX; y = ev.clientY; }
    else if (ev && ev.target && ev.target.getBoundingClientRect) {
      const r = ev.target.getBoundingClientRect(); x = r.right; y = r.top;
    } else return;
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    let left = x + 14, top = y - h - 10;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    if (top < 8) top = y + 16;
    this.el.style.left = left + 'px'; this.el.style.top = top + 'px';
  },
  hide() { if (this.el) this.el.hidden = true; }
};

/* ---------------- responsive svg ---------------- */
App.svg = (container, width, height) => {
  const sel = d3.select(container);
  sel.selectAll('svg').remove();
  return sel.append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', width).attr('height', height)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .attr('role', 'img');
};
App.width = (container, fallback = 700) => {
  const w = d3.select(container).node().getBoundingClientRect().width;
  return Math.max(320, Math.round(w || fallback));
};

/* ---------------- downloads ---------------- */
App.downloads = {}; // id -> { csv: () => rows, title: () => string, note: () => string }

App.saveBlob = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
};

App.downloadCSV = (id, name) => {
  const spec = App.downloads[id]; if (!spec) return;
  const rows = spec.csv();
  App.saveBlob(new Blob([d3.csvFormat(rows)], { type: 'text/csv' }), name + '.csv');
};

const STYLE_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
  'opacity', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'display', 'visibility'];

App.exportSVG = (id) => {
  const holder = document.getElementById(id);
  const src = holder.querySelector('svg'); if (!src) return null;
  const clone = src.cloneNode(true);
  const srcEls = src.querySelectorAll('*'), cloneEls = clone.querySelectorAll('*');
  srcEls.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const style = STYLE_PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(';');
    cloneEls[i].setAttribute('style', style);
  });
  const vb = src.viewBox.baseVal;
  const W = vb.width, H = vb.height;
  const spec = App.downloads[id] || {};
  const title = spec.title ? spec.title() : '';
  let note = spec.note ? spec.note() : '';
  if (!/Modeled estimates/i.test(note)) note += ' Modeled estimates (CDC PLACES 2025).';
  const top = title ? 40 : 10, bottom = 46;
  const ns = 'http://www.w3.org/2000/svg';
  const out = document.createElementNS(ns, 'svg');
  out.setAttribute('xmlns', ns);
  out.setAttribute('width', W + 40); out.setAttribute('height', H + top + bottom);
  out.setAttribute('viewBox', `0 0 ${W + 40} ${H + top + bottom}`);
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#ffffff');
  out.appendChild(bg);
  const addText = (txt, y, size, weight, fill) => {
    const t = document.createElementNS(ns, 'text');
    t.setAttribute('x', 20); t.setAttribute('y', y);
    t.setAttribute('style', `font:${weight} ${size}px system-ui, -apple-system, Segoe UI, sans-serif;fill:${fill}`);
    t.textContent = txt; out.appendChild(t);
  };
  if (title) addText(title, 26, 16, 700, '#191919');
  const g = document.createElementNS(ns, 'g');
  g.setAttribute('transform', `translate(20,${top})`);
  clone.removeAttribute('width'); clone.removeAttribute('height');
  clone.setAttribute('width', W); clone.setAttribute('height', H);
  g.appendChild(clone); out.appendChild(g);
  // wrap note into two lines max
  const words = note.trim().split(' '); const lines = ['']; const maxChars = Math.floor((W + 20) / 6.2);
  words.forEach(w => { if ((lines[lines.length - 1] + ' ' + w).length > maxChars) lines.push(w); else lines[lines.length - 1] += (lines[lines.length - 1] ? ' ' : '') + w; });
  lines.slice(0, 3).forEach((l, i) => addText(l, H + top + 18 + i * 14, 11, 400, '#5c5c5c'));
  return new XMLSerializer().serializeToString(out);
};

App.downloadSVG = (id, name) => {
  const s = App.exportSVG(id); if (!s) return;
  App.saveBlob(new Blob([s], { type: 'image/svg+xml' }), name + '.svg');
};
App.downloadPNG = (id, name) => {
  const s = App.exportSVG(id); if (!s) return;
  const img = new Image();
  img.onload = () => {
    const scale = 2, c = document.createElement('canvas');
    c.width = img.width * scale; c.height = img.height * scale;
    const ctx = c.getContext('2d'); ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
    c.toBlob(b => App.saveBlob(b, name + '.png'));
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
};

App.initDownloadButtons = () => {
  document.querySelectorAll('.dl').forEach(el => {
    const id = el.dataset.target, name = el.dataset.name;
    const csvOnly = el.dataset.csvOnly;
    const btn = (label, fn) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
      b.setAttribute('aria-label', `Download ${name.replace(/_/g, ' ')} as ${label}`);
      b.addEventListener('click', fn); el.appendChild(b);
    };
    btn('CSV', () => App.downloadCSV(id, name + App.fileSuffix()));
    if (!csvOnly) {
      btn('PNG', () => App.downloadPNG(id, name + App.fileSuffix()));
      btn('SVG', () => App.downloadSVG(id, name + App.fileSuffix()));
    }
  });
};
App.fileSuffix = () => '';

/* ---------------- load ---------------- */
App.load = async () => {
  const [states, meta, counties] = await Promise.all([
    d3.json('data/states.json?v=age1'),
    d3.json('data/meta.json?v=age1'),
    d3.csv('data/counties.csv?v=age1', d3.autoType)
  ]);
  counties.forEach(c => { c.fips = String(c.fips).padStart(5, '0'); });
  App.data = { states, meta, counties, byAbbr: new Map(states.map(s => [s.abbr, s])) };
  return App.data;
};

App.ready = App.load().catch(err => {
  console.error(err);
  const msg = document.createElement('p');
  msg.className = 'banner';
  msg.textContent = 'The data could not be loaded. If you opened this file directly from your computer, run it from a web server instead (for example: python3 -m http.server).';
  document.querySelector('.hero').appendChild(msg);
  throw err;
});
