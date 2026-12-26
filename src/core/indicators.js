'use strict';
// Every function returns an array the same length as its input, with null where a value is not defined yet.
const nul = (n) => new Array(n).fill(null);
function sma(v, n) {
  const o = nul(v.length); let s = 0;
  for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) o[i] = s / n; }
  return o;
}
function ema(v, n) {
  const o = nul(v.length); if (v.length < n) return o;
  const k = 2 / (n + 1); let e = 0;
  for (let i = 0; i < n; i++) e += v[i];
  e /= n; o[n - 1] = e;
  for (let i = n; i < v.length; i++) { e = v[i] * k + e * (1 - k); o[i] = e; }
  return o;
}
function rsi(c, n = 14) {
  const o = nul(c.length); if (c.length <= n) return o;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= n; l /= n;
  const val = () => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
  o[n] = val();
  for (let i = n + 1; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = val();
  }
  return o;
}
function macd(c, f = 12, s = 26, sg = 9) {
  const ef = ema(c, f), es = ema(c, s);
  const m = c.map((_, i) => (ef[i] != null && es[i] != null ? ef[i] - es[i] : null));
  const st = m.findIndex((x) => x != null), sig = nul(c.length), hist = nul(c.length);
  if (st >= 0) ema(m.slice(st), sg).forEach((x, j) => { if (x != null) { sig[st + j] = x; hist[st + j] = m[st + j] - x; } });
  return { macd: m, signal: sig, hist };
}
function bollinger(c, n = 20, k = 2) {
  const mid = sma(c, n), up = nul(c.length), lo = nul(c.length);
  for (let i = n - 1; i < c.length; i++) {
    let s = 0; for (let j = i - n + 1; j <= i; j++) s += (c[j] - mid[i]) ** 2;
    const sd = Math.sqrt(s / n); up[i] = mid[i] + k * sd; lo[i] = mid[i] - k * sd;
  }
  return { mid, upper: up, lower: lo };
}
function atr(cs, n = 14) {
  const o = nul(cs.length); if (cs.length < n) return o;
  const tr = cs.map((b, i) => (i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - cs[i - 1].c), Math.abs(b.l - cs[i - 1].c))));
  let a = 0; for (let i = 0; i < n; i++) a += tr[i];
  a /= n; o[n - 1] = a;
  for (let i = n; i < cs.length; i++) { a = (a * (n - 1) + tr[i]) / n; o[i] = a; }
  return o;
}
// Supertrend: line = trailing stop; dir = +1 (uptrend) / -1 (downtrend).
function supertrend(cs, n = 10, mult = 3) {
  const L = cs.length, a = atr(cs, n), line = nul(L), dir = nul(L);
  let fu = null, fl = null, d = 1;
  for (let i = 0; i < L; i++) {
    if (a[i] == null) continue;
    const hl2 = (cs[i].h + cs[i].l) / 2, bu = hl2 + mult * a[i], bl = hl2 - mult * a[i];
    if (fu == null) { fu = bu; fl = bl; d = cs[i].c >= hl2 ? 1 : -1; }
    else {
      const pc = cs[i - 1].c;
      const nfu = bu < fu || pc > fu ? bu : fu, nfl = bl > fl || pc < fl ? bl : fl;
      if (cs[i].c > fu) d = 1; else if (cs[i].c < fl) d = -1;
      fu = nfu; fl = nfl;
    }
    line[i] = d === 1 ? fl : fu; dir[i] = d;
  }
  return { line, dir };
}
function adx(cs, n = 14) {
  const L = cs.length, o = nul(L); if (L < 2 * n + 1) return o;
  const tr = [], pdm = [], mdm = [];
  for (let i = 1; i < L; i++) {
    const up = cs[i].h - cs[i - 1].h, dn = cs[i - 1].l - cs[i].l;
    pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0);
    tr.push(Math.max(cs[i].h - cs[i].l, Math.abs(cs[i].h - cs[i - 1].c), Math.abs(cs[i].l - cs[i - 1].c)));
  }
  let st = 0, sp = 0, sm = 0;
  for (let i = 0; i < n; i++) { st += tr[i]; sp += pdm[i]; sm += mdm[i]; }
  const dx = [], push = () => { const p = (100 * sp) / st, m = (100 * sm) / st; dx.push(p + m === 0 ? 0 : (100 * Math.abs(p - m)) / (p + m)); };
  push();
  for (let i = n; i < tr.length; i++) { st = st - st / n + tr[i]; sp = sp - sp / n + pdm[i]; sm = sm - sm / n + mdm[i]; push(); }
  let a = 0; for (let k = 0; k < n; k++) a += dx[k];
  a /= n; o[2 * n - 1] = a;
  for (let k = n; k < dx.length; k++) { a = (a * (n - 1) + dx[k]) / n; o[n + k] = a; }
  return o;
}
module.exports = { sma, ema, rsi, macd, bollinger, atr, supertrend, adx };
