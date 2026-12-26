'use strict';
// Drawing tools (left toolbar) painted on a canvas above the price chart. Points are stored as (time, price) so they stay put across zoom, pan and timeframes.
(() => {
const OT = window.OT, { $, toast, esc } = OT, main = OT.chart.main;
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
const TOOLS = [
  ['Cursor', [['cursor', 'Cursor / select', '\u2196', 0]]],
  ['Lines', [['trend', 'Trend line', '\u2571', 2], ['ray', 'Ray', '\u27cb', 2], ['extended', 'Extended line', '\u27f7', 2], ['info', 'Info line', '\u24d8', 2], ['hline', 'Horizontal line', '\u2500', 1], ['hray', 'Horizontal ray', '\u21e5', 1], ['vline', 'Vertical line', '\u2502', 1], ['cross', 'Cross line', '\u253c', 1], ['channel', 'Parallel channel', '\u25b1', 3], ['pitchfork', 'Pitchfork', '\u03c8', 3]]],
  ['Fib & Gann', [['fib', 'Fib retracement', 'Fib', 2], ['fibext', 'Trend-based fib extension', 'Fx', 3], ['fibtz', 'Fib time zones', 'Ft', 2], ['gannfan', 'Gann fan', '\u2733', 2]]],
  ['Shapes', [['rect', 'Rectangle', '\u25ad', 2], ['ellipse', 'Ellipse', '\u25ef', 2], ['triangle', 'Triangle', '\u25b3', 3], ['arrow', 'Arrow', '\u279a', 2], ['brush', 'Brush', '\u270e', 0], ['highlighter', 'Highlighter', '\u25ac', 0]]],
  ['Text', [['text', 'Text', 'T', 1], ['label', 'Price label', '\u2691', 1]]],
  ['Measure', [['measure', 'Measure (price, %, bars)', '\u2194', 2], ['long', 'Long position', '\u2b06', 2], ['short', 'Short position', '\u2b07', 2], ['zoom', 'Zoom into area', '\u2315', 2]]],
];
const INFO = {}; for (const [, items] of TOOLS) for (const [id, name, ico, pts] of items) INFO[id] = { id, name, ico, pts };
const FREE = new Set(['brush', 'highlighter']);
const COLORS = { fill: '#5b45d6', def: '#a65308' };
const FIB = [[0, '#62657d'], [0.236, '#c9304e'], [0.382, '#ff9800'], [0.5, '#087f5b'], [0.618, '#00bcd4'], [0.786, '#5b45d6'], [1, '#62657d']];
const FIBX = [[0, '#62657d'], [0.618, '#00bcd4'], [1, '#087f5b'], [1.272, '#ff9800'], [1.618, '#c9304e'], [2, '#b06cff'], [2.618, '#e91e63']];
const FIBN = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144];
const GANN = [8, 4, 3, 2, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 8];
const D = { list: [], sel: null, tool: 'cursor', cre: null, drag: null, hover: null, magnet: ls.get('ot.magnet', false), keep: ls.get('ot.keep', false), lock: false, hide: false, ver: 0, undo: [], redo: [], sym: null };
const cv = $('draw'), g = cv.getContext('2d'), host = $('main');
const rgba = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const ts = () => main.timeScale(), series = () => OT.chart.getSeries();
const key = () => 'ot.draw.' + D.sym;
const dirty = () => { D.ver++; };
const price = (p) => (Math.abs(p) >= 100 ? p.toFixed(2) : p.toFixed(3));

// ---------- coordinates ----------
function frame() {
  const st = OT.chart.state, bars = st.bars, s = series(); if (!bars.length || !s || ['pnf', 'renko'].includes(st.type) || st.pct) return null;
  const n = bars.length, x = ts().timeToCoordinate(bars[n - 1].t + 19800); if (x == null) return null;
  const l0 = ts().coordinateToLogical(x); if (l0 == null) return null;
  let off = 0; try { off = main.priceScale('left').options().visible ? main.priceScale('left').width() : 0; } catch (e) { off = 0; }
  let W = host.clientWidth, H = host.clientHeight, pw = W - 74 - off, ph = H - 28;
  try { const sz = main.paneSize(); pw = sz.width; ph = sz.height; } catch (e) { /* older build */ }
  return { bars, n, dt: OT.getDt(), l0: Math.round(l0), off, s, W, H, pw, ph };
}
function idxOfTime(t, f) {
  const b = f.bars, n = f.n; if (t <= b[0].t) return (t - b[0].t) / f.dt; if (t >= b[n - 1].t) return n - 1 + (t - b[n - 1].t) / f.dt;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m].t <= t) lo = m; else hi = m; }
  return lo + (t - b[lo].t) / (b[hi].t - b[lo].t);
}
function timeOfIdx(i, f) {
  const b = f.bars, n = f.n; if (i <= 0) return Math.round(b[0].t + i * f.dt); if (i >= n - 1) return Math.round(b[n - 1].t + (i - (n - 1)) * f.dt);
  const lo = Math.floor(i); return Math.round(b[lo].t + (i - lo) * (b[lo + 1].t - b[lo].t));
}
const xOfIdx = (i, f) => { const x = ts().logicalToCoordinate(f.l0 + i - (f.n - 1)); return x == null ? null : x + f.off; };
function toPx(pt, f) { const i = idxOfTime(pt.t, f), x = xOfIdx(i, f), y = f.s.priceToCoordinate(pt.p); return x == null || y == null ? null : { x, y, i, p: pt.p }; }
function fromPx(x, y, f, magnet) {
  const lg = ts().coordinateToLogical(x - f.off); let p = f.s.coordinateToPrice(y); if (lg == null || p == null) return null; let i = f.n - 1 + (lg - f.l0);
  if (magnet) { const k = Math.max(0, Math.min(f.n - 1, Math.round(i))), b = f.bars[k]; let best = null, bd = 1e9; for (const v of [b.o, b.h, b.l, b.c]) { const yy = f.s.priceToCoordinate(v); if (yy != null && Math.abs(yy - y) < bd) { bd = Math.abs(yy - y); best = v; } } if (bd < 28) { i = k; p = best; } }
  return { t: timeOfIdx(i, f), p };
}

// ---------- geometry: every drawing becomes primitives (used for painting and hit testing) ----------
const far = (a, b, k = 1e4) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: a.x + (dx / l) * k, y: a.y + (dy / l) * k }; };
function geom(d, q, f, tmp) {
  const c = d.style.color, out = [], ln = (a, b, o = {}) => out.push({ k: 'line', a, b, ...o }), tx = (x, y, s, o = {}) => out.push({ k: 'text', x, y, s, ...o }), right = f.off + f.pw;
  const [a, b, e] = q;
  switch (d.type) {
    case 'trend': case 'info': if (b) ln(a, b); if (d.type === 'info' && b) { const dp = b.p - a.p; tx((a.x + b.x) / 2, (a.y + b.y) / 2 - 8, `${dp >= 0 ? '+' : ''}${price(dp)} (${((dp / a.p) * 100).toFixed(2)}%) \u00b7 ${Math.round(Math.abs(b.i - a.i))} bars`, { align: 'center', bg: true }); } break;
    case 'ray': if (b) ln(a, far(a, b)); break;
    case 'extended': if (b) { ln(far(a, b, -1e4), far(a, b)); } break;
    case 'arrow': if (b) { ln(a, b); const ang = Math.atan2(b.y - a.y, b.x - a.x), h = 11; ln(b, { x: b.x - h * Math.cos(ang - 0.4), y: b.y - h * Math.sin(ang - 0.4) }); ln(b, { x: b.x - h * Math.cos(ang + 0.4), y: b.y - h * Math.sin(ang + 0.4) }); } break;
    case 'hline': ln({ x: f.off, y: a.y }, { x: right, y: a.y }); tx(right - 4, a.y - 3, price(a.p), { align: 'right', bg: true }); break;
    case 'hray': ln(a, { x: right, y: a.y }); tx(right - 4, a.y - 3, price(a.p), { align: 'right', bg: true }); break;
    case 'vline': ln({ x: a.x, y: 0 }, { x: a.x, y: f.ph }); break;
    case 'cross': ln({ x: f.off, y: a.y }, { x: right, y: a.y }); ln({ x: a.x, y: 0 }, { x: a.x, y: f.ph }); break;
    case 'channel': if (b) { ln(a, b); if (e) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, u = ((e.x - a.x) * dx + (e.y - a.y) * dy) / l2, ox = e.x - (a.x + u * dx), oy = e.y - (a.y + u * dy); const a2 = { x: a.x + ox, y: a.y + oy }, b2 = { x: b.x + ox, y: b.y + oy }; ln(a2, b2); ln({ x: a.x + ox / 2, y: a.y + oy / 2 }, { x: b.x + ox / 2, y: b.y + oy / 2 }, { dash: 1, alpha: 0.5 }); out.push({ k: 'poly', pts: [a, b, b2, a2], fill: 0.08 }); } } break;
    case 'pitchfork': if (b) { if (e) { const m = { x: (b.x + e.x) / 2, y: (b.y + e.y) / 2 }; ln(a, far(a, m)); const dx = m.x - a.x, dy = m.y - a.y, l = Math.hypot(dx, dy) || 1, ux = (dx / l) * 1e4, uy = (dy / l) * 1e4; ln(b, { x: b.x + ux, y: b.y + uy }); ln(e, { x: e.x + ux, y: e.y + uy }); ln(b, e, { dash: 1, alpha: 0.6 }); } else ln(a, b, { dash: 1 }); } break;
    case 'fib': if (b) { const x1 = Math.min(a.x, b.x), x2 = right; ln(a, b, { dash: 2, alpha: 0.6 }); let prev = null; for (const [lv, col] of FIB) { const p = b.p + (a.p - b.p) * lv, y = f.s.priceToCoordinate(p); if (y == null) continue; ln({ x: x1, y }, { x: x2, y }, { color: col }); tx(x1 + 4, y - 3, `${lv} (${price(p)})`, { color: col }); if (prev) out.push({ k: 'rect', x: x1, y: Math.min(prev.y, y), w: x2 - x1, h: Math.abs(y - prev.y), color: col, fill: 0.06, nostroke: true }); prev = { y }; } } break;
    case 'fibext': if (b) { ln(a, b, { dash: 2, alpha: 0.6 }); if (e) { ln(b, e, { dash: 2, alpha: 0.6 }); for (const [lv, col] of FIBX) { const p = e.p + (b.p - a.p) * lv, y = f.s.priceToCoordinate(p); if (y == null) continue; ln({ x: e.x, y }, { x: right, y }, { color: col }); tx(e.x + 4, y - 3, `${lv} (${price(p)})`, { color: col }); } } } break;
    case 'fibtz': if (b) { const step = b.i - a.i || 1; for (const k of FIBN) { const x = xOfIdx(a.i + k * step, f); if (x == null || x > right + 5 || x < f.off - 5) continue; ln({ x, y: 0 }, { x, y: f.ph }, { alpha: 0.55 }); tx(x + 3, 12, String(k)); } } break;
    case 'gannfan': if (b && b.i !== a.i) { const base = (b.p - a.p) / (b.i - a.i); for (const k of GANN) { const y2 = f.s.priceToCoordinate(a.p + base * k * 20), x2 = xOfIdx(a.i + 20, f); if (y2 == null || x2 == null) continue; ln(a, far(a, { x: x2, y: y2 }), { alpha: k === 1 ? 1 : 0.55, color: k === 1 ? c : '#62657d' }); } } break;
    case 'rect': if (b) out.push({ k: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), fill: 0.12 }); break;
    case 'ellipse': if (b) out.push({ k: 'ellipse', cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, rx: Math.abs(b.x - a.x) / 2, ry: Math.abs(b.y - a.y) / 2, fill: 0.12 }); break;
    case 'triangle': if (b) out.push({ k: 'poly', pts: e ? [a, b, e] : [a, b], fill: 0.12, closed: !!e }); break;
    case 'brush': case 'highlighter': out.push({ k: 'path', pts: q, wide: d.type === 'highlighter' }); break;
    case 'text': tx(a.x, a.y, d.text || 'Text', { size: 14, color: c, bg: true }); break;
    case 'label': tx(a.x + 6, a.y - 6, price(a.p) + (d.text ? '  ' + d.text : ''), { bg: true, flag: true }); out.push({ k: 'dot', x: a.x, y: a.y }); break;
    case 'measure': if (b) { const dp = b.p - a.p, up = dp >= 0, col = up ? '#087f5b' : '#c9304e', bars = Math.round(Math.abs(b.i - a.i)), secs = Math.abs(timeOfIdx(b.i, f) - timeOfIdx(a.i, f)), days = secs / 86400; out.push({ k: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), color: col, fill: 0.14 }); ln({ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, { color: col }); tx((a.x + b.x) / 2, Math.min(a.y, b.y) - 8, `${dp >= 0 ? '+' : ''}${price(dp)} (${((dp / a.p) * 100).toFixed(2)}%) \u00b7 ${bars} bars${days >= 1 ? ' \u00b7 ' + days.toFixed(days < 10 ? 1 : 0) + ' d' : ''}`, { align: 'center', bg: true }); } break;
    case 'long': case 'short': if (b) {
      const sgn = d.type === 'long' ? 1 : -1, tgt = b.p, stop = a.p - (tgt - a.p) / 2, ys = f.s.priceToCoordinate(stop), x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x) + (Math.abs(b.x - a.x) < 40 ? 80 : 0);
      if (ys != null) { out.push({ k: 'rect', x: x1, y: Math.min(a.y, b.y), w: x2 - x1, h: Math.abs(b.y - a.y), color: '#087f5b', fill: 0.18 }); out.push({ k: 'rect', x: x1, y: Math.min(a.y, ys), w: x2 - x1, h: Math.abs(ys - a.y), color: '#c9304e', fill: 0.18 }); ln({ x: x1, y: a.y }, { x: x2, y: a.y }, { color: '#1d1b34' });
        const pt = ((tgt - a.p) / a.p) * 100 * sgn, ps = ((stop - a.p) / a.p) * 100 * sgn; tx(x1 + 4, b.y + (b.y < a.y ? 12 : -4), `Target ${price(tgt)} (${pt >= 0 ? '+' : ''}${pt.toFixed(2)}%)`, { color: '#087f5b' }); tx(x1 + 4, ys + (ys > a.y ? -4 : 12), `Stop ${price(stop)} (${ps >= 0 ? '+' : ''}${ps.toFixed(2)}%) \u00b7 R:R 2.0`, { color: '#c9304e' }); tx(x1 + 4, a.y - 4, `Entry ${price(a.p)}`, { color: '#1d1b34' }); }
    } break;
    default: break;
  }
  return out;
}
const dseg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)); };
const inPoly = (p, pts) => { let r = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i].y > p.y) !== (pts[j].y > p.y) && p.x < ((pts[j].x - pts[i].x) * (p.y - pts[i].y)) / (pts[j].y - pts[i].y) + pts[i].x) r = !r; return r; };
function hit(prims, p, tol = 6) {
  for (const o of prims) {
    if (o.k === 'line' && dseg(p, o.a, o.b) <= tol) return true;
    if (o.k === 'path') for (let i = 1; i < o.pts.length; i++) if (dseg(p, o.pts[i - 1], o.pts[i]) <= tol + (o.wide ? 6 : 0)) return true;
    if (o.k === 'rect' && (o.fill && p.x >= o.x && p.x <= o.x + o.w && p.y >= o.y && p.y <= o.y + o.h)) return true;
    if (o.k === 'ellipse') { const nx = (p.x - o.cx) / (o.rx || 1), ny = (p.y - o.cy) / (o.ry || 1); if (nx * nx + ny * ny <= 1.1) return true; }
    if (o.k === 'poly') { if (inPoly(p, o.pts)) return true; for (let i = 0; i < o.pts.length; i++) if (dseg(p, o.pts[i], o.pts[(i + 1) % o.pts.length]) <= tol) return true; }
    if (o.k === 'text') { const w = (o.s || '').length * 6.6 + 8, x = o.align === 'center' ? o.x - w / 2 : o.align === 'right' ? o.x - w : o.x; if (p.x >= x - 2 && p.x <= x + w && p.y >= o.y - 14 && p.y <= o.y + 4) return true; }
  }
  return false;
}

// ---------- painting ----------
function paintPrims(prims, d, sel) {
  const col = d.style.color, w = d.style.w || 1.5;
  for (const o of prims) {
    const c = o.color || col;
    g.setLineDash(o.dash === 2 ? [2, 4] : o.dash === 1 || d.style.dash === 1 ? [6, 4] : d.style.dash === 2 ? [2, 4] : []);
    g.strokeStyle = o.alpha ? rgba(c, o.alpha) : c; g.fillStyle = rgba(c, o.fill || 0.1); g.lineWidth = sel ? w + 0.6 : w; g.lineJoin = 'round'; g.lineCap = 'round';
    if (o.k === 'line') { g.beginPath(); g.moveTo(o.a.x, o.a.y); g.lineTo(o.b.x, o.b.y); g.stroke(); }
    else if (o.k === 'rect') { if (o.fill) g.fillRect(o.x, o.y, o.w, o.h); if (!o.nostroke) g.strokeRect(o.x, o.y, o.w, o.h); }
    else if (o.k === 'ellipse') { g.beginPath(); g.ellipse(o.cx, o.cy, Math.max(0.5, o.rx), Math.max(0.5, o.ry), 0, 0, Math.PI * 2); if (o.fill) g.fill(); g.stroke(); }
    else if (o.k === 'poly') { g.beginPath(); o.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); if (o.closed !== false) g.closePath(); if (o.fill && o.pts.length > 2) g.fill(); g.stroke(); }
    else if (o.k === 'path') { g.beginPath(); o.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.lineWidth = o.wide ? w * 6 : w; if (o.wide) g.strokeStyle = rgba(col, 0.28); g.stroke(); }
    else if (o.k === 'dot') { g.fillStyle = col; g.beginPath(); g.arc(o.x, o.y, 3, 0, Math.PI * 2); g.fill(); }
    else if (o.k === 'text') {
      g.setLineDash([]); g.font = `${o.size || 11}px -apple-system, Segoe UI, sans-serif`; const tw = g.measureText(o.s).width, x = o.align === 'center' ? o.x - tw / 2 : o.align === 'right' ? o.x - tw : o.x;
      if (o.bg) { g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(x - 3, o.y - (o.size || 11) - 1, tw + 6, (o.size || 11) + 5); }
      g.fillStyle = o.color || col; g.fillText(o.s, x, o.y);
    }
  }
  g.setLineDash([]);
}
function px(d, f) { const q = []; for (const pt of d.pts) { const p = toPx(pt, f); if (!p) return null; q.push(p); } return q; }
function paint() {
  const W = host.clientWidth, H = host.clientHeight, dpr = window.devicePixelRatio || 1;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const f = frame(); if (!f || D.hide) { return; }
  g.save(); g.beginPath(); g.rect(f.off, 0, f.pw, f.ph); g.clip();
  const all = D.cre ? [...D.list, { ...D.cre.d, pts: [...D.cre.d.pts, ...(D.cre.cur ? [D.cre.cur] : [])], tmp: true }] : D.list;
  for (const d of all) {
    if (d.hidden) continue; const q = px(d, f); if (!q || !q.length) continue; const prims = geom(d, q, f), sel = d === D.sel || d === D.hover;
    paintPrims(prims, d, sel);
    if (d === D.sel && !d.tmp) for (const p of q) { g.fillStyle = '#ffffff'; g.strokeStyle = d.style.color; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, 4.5, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
  if (D.box) { g.strokeStyle = '#5b45d6'; g.fillStyle = 'rgba(91,69,214,.12)'; g.setLineDash([4, 3]); const b = D.box; g.fillRect(Math.min(b.x1, b.x2), Math.min(b.y1, b.y2), Math.abs(b.x2 - b.x1), Math.abs(b.y2 - b.y1)); g.strokeRect(Math.min(b.x1, b.x2), Math.min(b.y1, b.y2), Math.abs(b.x2 - b.x1), Math.abs(b.y2 - b.y1)); g.setLineDash([]); }
  g.restore();
}
let lastSig = '';
function loop() {
  requestAnimationFrame(loop); const f = frame(), on = !!f && !D.hide; $('drawBar').classList.toggle('off', !f); $('dstyle').style.display = f ? '' : 'none';
  if (!f) { if (lastSig !== 'off') { lastSig = 'off'; g.clearRect(0, 0, cv.width, cv.height); } return; }
  const r = ts().getVisibleLogicalRange(), s = series();
  const sig = [r ? r.from.toFixed(2) + r.to.toFixed(2) : '', s.priceToCoordinate(f.bars[f.n - 1].c), s.priceToCoordinate(f.bars[f.n - 1].c * 1.1), f.W, f.H, f.off, D.ver, on].join('|');
  if (sig === lastSig) return; lastSig = sig; paint();
}

// ---------- state, history, persistence ----------
const snap = () => JSON.stringify(D.list);
function commit() { D.undo.push(D.snapPrev); if (D.undo.length > 100) D.undo.shift(); D.redo = []; D.snapPrev = snap(); ls.set(key(), D.list); dirty(); styleBar(); }
function restore(js) { D.list = JSON.parse(js); D.sel = null; D.snapPrev = js; ls.set(key(), D.list); dirty(); styleBar(); }
function undo() { if (!D.undo.length) return; D.redo.push(snap()); restore(D.undo.pop()); }
function redo() { if (!D.redo.length) return; D.undo.push(snap()); restore(D.redo.pop()); }
function setSymbol(sym) { D.sym = sym; D.list = ls.get(key(), []); D.sel = D.cre = D.drag = null; D.undo = []; D.redo = []; D.snapPrev = snap(); dirty(); styleBar(); }

// ---------- tools & mouse ----------
function setTool(id) { D.tool = id; D.cre = null; if (id !== 'cursor') D.sel = null; for (const b of $('drawBar').querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === id); host.style.cursor = id === 'cursor' ? '' : 'crosshair'; dirty(); styleBar(); }
function newDrawing(type, pt) { return { id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), type, pts: [pt], style: { color: ['fib', 'fibext', 'fibtz', 'gannfan', 'rect', 'ellipse', 'triangle', 'channel', 'pitchfork', 'highlighter'].includes(type) ? '#5b45d6' : type === 'arrow' ? '#1d1b34' : COLORS.def, w: type === 'highlighter' ? 3 : 1.5, dash: 0 } }; }
const rel = (e) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function finish() {
  const c = D.cre; if (!c) return; D.cre = null;
  if (c.d.type === 'zoom') { dirty(); return; }
  if (c.d.type === 'text') { askText(c.d); return; }
  D.list.push(c.d); D.sel = D.keep ? null : c.d; commit(); if (!D.keep) setTool('cursor'); else dirty();
}
function askText(d) {
  const f = frame(), p = f && toPx(d.pts[0], f); if (!p) return;
  const inp = document.createElement('input'); inp.className = 'dtext'; inp.style.left = p.x + 'px'; inp.style.top = p.y - 12 + 'px'; inp.placeholder = 'Type text, Enter'; $('mainBox').appendChild(inp); inp.focus();
  let done = false; const end = (ok) => { if (done) return; done = true; const v = inp.value.trim(); inp.remove(); if (ok && v) { d.text = v; D.list.push(d); D.sel = d; commit(); } if (!D.keep) setTool('cursor'); dirty(); };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); }; inp.onblur = () => end(true);
}
function pick(x, y, f) { for (let i = D.list.length - 1; i >= 0; i--) { const d = D.list[i]; if (d.hidden) continue; const q = px(d, f); if (q && q.length && hit(geom(d, q, f), { x, y })) return d; } return null; }
function handleAt(d, x, y, f) { const q = px(d, f); if (!q) return -1; for (let i = 0; i < q.length; i++) if (Math.hypot(q[i].x - x, q[i].y - y) <= 8) return i; return -1; }
host.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || e.target.closest('.dtext') || OT.S.placing) return; const f = frame(); if (!f) return; const { x, y } = rel(e);
  if (D.tool !== 'cursor') {
    e.stopPropagation(); e.preventDefault(); const info = INFO[D.tool], pt = fromPx(x, y, f, D.magnet && D.tool !== 'zoom'); if (!pt) return;
    if (D.tool === 'zoom') { D.box = { x1: x, y1: y, x2: x, y2: y }; D.zoom = true; return; }
    if (!D.cre) { D.cre = { d: newDrawing(D.tool, pt), start: { x, y }, cur: null, need: info.pts }; if (FREE.has(D.tool)) { D.cre.free = true; D.cre.d.pts = [pt]; } else if (info.pts === 1) { finish(); return; } }
    else { D.cre.d.pts.push(pt); D.cre.cur = null; if (D.cre.d.pts.length >= D.cre.need) { finish(); return; } D.cre.start = { x, y }; }
    dirty(); return;
  }
  if (D.lock) return;
  const sel = D.sel && !D.sel.locked ? handleAt(D.sel, x, y, f) : -1;
  if (sel >= 0) { e.stopPropagation(); e.preventDefault(); D.drag = { d: D.sel, h: sel, snap: JSON.stringify(D.sel.pts), mode: 'point' }; return; }
  const d = pick(x, y, f);
  if (d) { e.stopPropagation(); e.preventDefault(); D.sel = d; D.drag = d.locked ? null : { d, snap: JSON.stringify(d.pts), x0: x, y0: y, mode: 'move', q0: px(d, f) }; styleBar(); dirty(); }
  else if (D.sel) { D.sel = null; styleBar(); dirty(); }
}, true);
window.addEventListener('mousemove', (e) => {
  const f = frame(); if (!f) return; const { x, y } = rel(e);
  if (D.zoom && D.box) { D.box.x2 = x; D.box.y2 = y; dirty(); return; }
  if (D.cre) {
    const c = D.cre; if (c.free) { const pt = fromPx(x, y, f, false); if (pt && Math.hypot(x - c.start.x, y - c.start.y) > 2) { c.d.pts.push(pt); c.start = { x, y }; dirty(); } return; }
    c.cur = fromPx(x, y, f, D.magnet); dirty(); return;
  }
  if (D.drag) {
    const dr = D.drag, orig = JSON.parse(dr.snap);
    if (dr.mode === 'point') { const pt = fromPx(x, y, f, D.magnet); if (pt) { dr.d.pts[dr.h] = pt; dirty(); } }
    else { const dx = x - dr.x0, dy = y - dr.y0; dr.d.pts = orig.map((o, i) => { const q = dr.q0[i], pt = fromPx(q.x + dx, q.y + dy, f, false); return pt || o; }); dirty(); }
    return;
  }
  if (D.tool === 'cursor' && !D.lock && e.target.closest && e.target.closest('#main')) {
    const hd = D.sel && handleAt(D.sel, x, y, f) >= 0 ? D.sel : pick(x, y, f); if (hd !== D.hover) { D.hover = hd; host.style.cursor = hd ? 'pointer' : ''; dirty(); }
  }
});
window.addEventListener('mouseup', () => {
  if (D.zoom && D.box) { const b = D.box, f = frame(); D.zoom = false; D.box = null; if (f && Math.abs(b.x2 - b.x1) > 12) { const a = ts().coordinateToLogical(Math.min(b.x1, b.x2) - f.off), z = ts().coordinateToLogical(Math.max(b.x1, b.x2) - f.off); if (a != null && z != null) ts().setVisibleLogicalRange({ from: a, to: z }); } setTool('cursor'); dirty(); return; }
  if (D.cre) { const c = D.cre; if (c.free) { if (c.d.pts.length > 1) finish(); else D.cre = null; return; } const f = frame(); if (f && c.d.pts.length === 1 && c.cur && Math.hypot(c.start.x - (toPx(c.cur, f) || c.start).x, c.start.y - (toPx(c.cur, f) || c.start).y) > 8) { c.d.pts.push(c.cur); c.cur = null; if (c.d.pts.length >= c.need) finish(); else c.start = { x: toPx(c.d.pts[c.d.pts.length - 1], f).x, y: toPx(c.d.pts[c.d.pts.length - 1], f).y }; } return; }
  if (D.drag) { const moved = JSON.stringify(D.drag.d.pts) !== D.drag.snap; D.drag = null; if (moved) commit(); }
});
host.addEventListener('dblclick', (e) => { const f = frame(); if (!f || D.tool !== 'cursor') return; const { x, y } = rel(e), d = pick(x, y, f); if (d && d.type === 'text') { const t = prompt('Edit text', d.text || ''); if (t != null && t.trim()) { d.text = t.trim(); commit(); } } }, true);
document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && D.sel && !D.sel.locked) { D.list = D.list.filter((x) => x !== D.sel); D.sel = null; commit(); e.preventDefault(); }
  else if (e.key === 'Escape') { D.cre = null; D.sel = null; D.box = null; D.zoom = false; setTool('cursor'); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
});

// ---------- toolbar + style bar ----------
function buildBar() {
  let h = '';
  for (const [grp, items] of TOOLS) { h += `<div class="dg" title="${grp}"></div>`; for (const [id, name, ico] of items) h += `<button data-tool="${id}" class="${id === 'cursor' ? 'on' : ''}" title="${esc(name)}">${ico}</button>`; }
  h += `<div class="dg"></div><button data-act="magnet" class="${D.magnet ? 'on' : ''}" title="Magnet: snap to open / high / low / close">\u{1F9F2}</button><button data-act="keep" class="${D.keep ? 'on' : ''}" title="Keep drawing: stay on the tool after each drawing">\u221e</button><button data-act="lock" title="Lock all drawings">\u{1F512}</button><button data-act="hide" title="Hide / show all drawings">\u{1F441}</button><button data-act="undo" title="Undo (Ctrl+Z)">\u21b6</button><button data-act="redo" title="Redo (Ctrl+Shift+Z)">\u21b7</button><button data-act="clear" title="Remove all drawings on this stock">\u{1F5D1}</button>`;
  $('drawBar').innerHTML = h;
}
$('drawBar').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tool) return setTool(b.dataset.tool);
  const a = b.dataset.act;
  if (a === 'magnet') { D.magnet = !D.magnet; ls.set('ot.magnet', D.magnet); b.classList.toggle('on', D.magnet); }
  else if (a === 'keep') { D.keep = !D.keep; ls.set('ot.keep', D.keep); b.classList.toggle('on', D.keep); }
  else if (a === 'lock') { D.lock = !D.lock; b.classList.toggle('on', D.lock); toast(D.lock ? 'Drawings locked' : 'Drawings unlocked'); }
  else if (a === 'hide') { D.hide = !D.hide; b.classList.toggle('on', D.hide); lastSig = ''; dirty(); }
  else if (a === 'undo') undo(); else if (a === 'redo') redo();
  else if (a === 'clear') { if (D.list.length && confirm(`Remove all ${D.list.length} drawings on ${D.sym}?`)) { D.list = []; D.sel = null; commit(); } }
};
function styleBar() {
  const d = D.sel, el = $('dstyle'); el.hidden = !d; if (!d) return;
  el.innerHTML = `<span class="dn">${esc(INFO[d.type].name)}</span><input type="color" id="dsc" value="${d.style.color}" title="Colour"><select id="dsw" title="Thickness">${[1, 1.5, 2, 3, 4].map((w) => `<option ${w === d.style.w ? 'selected' : ''}>${w}</option>`).join('')}</select><select id="dsd" title="Line style"><option value="0" ${!d.style.dash ? 'selected' : ''}>Solid</option><option value="1" ${d.style.dash === 1 ? 'selected' : ''}>Dashed</option><option value="2" ${d.style.dash === 2 ? 'selected' : ''}>Dotted</option></select><button id="dsl" title="Lock this drawing" class="${d.locked ? 'on' : ''}">\u{1F512}</button><button id="dsk" title="Duplicate">\u29c9</button><button id="dsx" title="Delete (Del)">\u{1F5D1}</button>`;
  $('dsc').oninput = (e) => { d.style.color = e.target.value; dirty(); }; $('dsc').onchange = commit; $('dsw').onchange = (e) => { d.style.w = +e.target.value; commit(); }; $('dsd').onchange = (e) => { d.style.dash = +e.target.value; commit(); };
  $('dsl').onclick = () => { d.locked = !d.locked; commit(); }; $('dsx').onclick = () => { D.list = D.list.filter((x) => x !== d); D.sel = null; commit(); };
  $('dsk').onclick = () => { const f = frame(), c = JSON.parse(JSON.stringify(d)); c.id = 'd' + Date.now().toString(36); c.pts = c.pts.map((p) => ({ t: p.t + (f ? f.dt * 3 : 86400), p: p.p })); D.list.push(c); D.sel = c; commit(); };
}
buildBar(); requestAnimationFrame(loop);
OT.draw = { setSymbol, refresh: dirty, state: D, setTool, undo, redo, geom, frame, fromPx, toPx };
})();
