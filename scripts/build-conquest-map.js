/*
 * Builds public/js/conquest-map.js: the World Conquest map, drawn from real coastlines and borders.
 *
 *   npm i --no-save world-atlas@2 && node scripts/build-conquest-map.js
 *
 * Source: Natural Earth 1:50m admin-0 countries (public domain) via the world-atlas package.
 * Every country is assigned to one of the game's 42 territories (some large countries are cut
 * along a meridian or parallel). Borders between countries of the same territory are kept as
 * faint detail lines; borders between territories are drawn bold. Land adjacency is computed
 * here and checked against the rules in conquest.js by scripts/test-conquest.js.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SRC = process.argv[2] || path.join(__dirname, '..', 'node_modules', 'world-atlas', 'countries-50m.json');
const OUT = path.join(__dirname, '..', 'public', 'js', 'conquest-map.js');

// ------------------------------------------------------------------ projection (Miller cylindrical)
const W = 1600, LON0 = -169, TOP = 83.8, BOT = -56.2;
const mil = lat => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * Math.PI / 180));
const K = W / (2 * Math.PI);
const H = Math.round(K * (mil(TOP) - mil(BOT)));
const shift = lon => (lon < LON0 ? lon + 360 : lon);
const P = (lon, lat) => [(lon - LON0) * Math.PI / 180 * K, K * (mil(TOP) - mil(lat))];
// Move points west of LON0 to the east edge. A ring or line that straddles LON0 (the Aleutians,
// St Lawrence Island) moves as a whole, by its mean longitude, so it is never torn across the map.
function shiftPts(pts) {
  const lo = pts.some(p => p[0] < LON0), hi = pts.some(p => p[0] >= LON0 && p[0] < LON0 + 90);
  if (lo && hi) { const m = pts.reduce((a, p) => a + p[0], 0) / pts.length; return pts.map(p => [m < LON0 ? p[0] + 360 : p[0], p[1]]); }
  return pts.map(p => [shift(p[0]), p[1]]);
}

// ------------------------------------------------------------------ territories: country name -> territory key, or a function of (lon, lat)
const T = {
  // North America
  'United States of America': (x, y) => x > 0 ? null : y > 50 ? 'beringia' : (y < 25 && x < -140) ? null : x < -98 ? 'frontier' : 'seaboard',
  Canada: x => x < -110 ? 'yukon' : x < -80 ? 'hudson' : 'laurentia',
  Greenland: 'greenland',
  Mexico: 'mesoamerica', Guatemala: 'mesoamerica', Belize: 'mesoamerica', Honduras: 'mesoamerica', 'El Salvador': 'mesoamerica',
  Nicaragua: 'mesoamerica', 'Costa Rica': 'mesoamerica', Panama: 'mesoamerica', Cuba: 'mesoamerica', Haiti: 'mesoamerica',
  'Dominican Rep.': 'mesoamerica', Jamaica: 'mesoamerica', 'Puerto Rico': 'mesoamerica', Bahamas: 'mesoamerica',
  // South America
  Colombia: 'caribe', Venezuela: 'caribe', Guyana: 'caribe', Suriname: 'caribe', 'Trinidad and Tobago': 'caribe',
  Ecuador: 'andes', Peru: 'andes', Bolivia: 'andes', Chile: (x, y) => y > -27 ? 'andes' : 'pampas',
  Brazil: 'brazil',
  Argentina: 'pampas', Uruguay: 'pampas', Paraguay: 'pampas', 'Falkland Is.': 'pampas',
  // Europe
  Norway: 'nordic', Sweden: 'nordic', Finland: 'nordic', Denmark: 'nordic', Iceland: 'nordic',
  'United Kingdom': 'britannia', Ireland: 'britannia',
  Spain: (x, y) => y < 34 ? null : 'iberia', Portugal: (x, y) => x < -12 ? null : 'iberia',
  France: (x, y) => x < -40 ? 'caribe' : y > 40 ? 'gallia' : null, Belgium: 'gallia', Netherlands: 'gallia', Luxembourg: 'gallia', Switzerland: 'gallia',
  Germany: 'mittel', Poland: 'mittel', Czechia: 'mittel', Austria: 'mittel', Slovakia: 'mittel', Hungary: 'mittel',
  Italy: 'adriatic', Slovenia: 'adriatic', Croatia: 'adriatic', 'Bosnia and Herz.': 'adriatic', Serbia: 'adriatic', Montenegro: 'adriatic',
  Kosovo: 'adriatic', Macedonia: 'adriatic', 'North Macedonia': 'adriatic', Albania: 'adriatic', Greece: 'adriatic', Bulgaria: 'adriatic',
  Romania: 'adriatic', Moldova: 'adriatic', Malta: 'adriatic',
  Ukraine: 'ruthenia', Belarus: 'ruthenia', Lithuania: 'ruthenia', Latvia: 'ruthenia', Estonia: 'ruthenia',
  Russia: x => x < 45 ? 'ruthenia' : x < 88 ? 'urals' : x < 130 ? 'tunguska' : 'okhotsk',
  // Africa
  Morocco: 'maghreb', 'W. Sahara': 'maghreb', Algeria: 'maghreb', Tunisia: 'maghreb', Libya: 'maghreb',
  Egypt: 'nile', Sudan: 'nile', 'S. Sudan': 'nile',
  Mauritania: 'sahel', Mali: 'sahel', Niger: 'sahel', Chad: 'sahel', Senegal: 'sahel', Gambia: 'sahel', 'Guinea-Bissau': 'sahel', Guinea: 'sahel',
  'Sierra Leone': 'sahel', Liberia: 'sahel', "Côte d'Ivoire": 'sahel', 'Burkina Faso': 'sahel', Ghana: 'sahel', Togo: 'sahel', Benin: 'sahel', Nigeria: 'sahel',
  Cameroon: 'congo', 'Central African Rep.': 'congo', 'Eq. Guinea': 'congo', Gabon: 'congo', Congo: 'congo', 'Dem. Rep. Congo': 'congo', Angola: 'congo',
  'São Tomé and Principe': 'congo',
  Ethiopia: 'horn', Eritrea: 'horn', Djibouti: 'horn', Somalia: 'horn', Somaliland: 'horn', Kenya: 'horn', Uganda: 'horn', Tanzania: 'horn', Rwanda: 'horn', Burundi: 'horn',
  'South Africa': 'cape', Lesotho: 'cape', eSwatini: 'cape', Namibia: 'cape', Botswana: 'cape', Zimbabwe: 'cape', Zambia: 'cape', Malawi: 'cape', Mozambique: 'cape', Madagascar: 'cape',
  // Asia
  Turkey: 'levant', Cyprus: 'levant', 'N. Cyprus': 'levant', Syria: 'levant', Lebanon: 'levant', Israel: 'levant', Palestine: 'levant', Jordan: 'levant',
  Georgia: 'levant', Armenia: 'levant', Azerbaijan: 'levant',
  'Saudi Arabia': 'arabia', Yemen: 'arabia', Oman: 'arabia', 'United Arab Emirates': 'arabia', Qatar: 'arabia', Kuwait: 'arabia', Iraq: 'arabia', Bahrain: 'arabia',
  Iran: 'persia', Afghanistan: 'persia', Turkmenistan: 'persia', Pakistan: 'persia',
  Kazakhstan: 'steppe', Uzbekistan: 'steppe', Kyrgyzstan: 'steppe', Tajikistan: 'steppe',
  India: 'hindustan', Nepal: 'hindustan', Bhutan: 'hindustan', Bangladesh: 'hindustan', 'Sri Lanka': 'hindustan',
  Mongolia: 'mongolia',
  China: x => x < 98 ? 'tibet' : 'cathay', Taiwan: 'cathay', 'North Korea': 'cathay', 'South Korea': 'cathay',
  Japan: 'japan',
  Myanmar: 'indochina', Thailand: 'indochina', Laos: 'indochina', Cambodia: 'indochina', Vietnam: 'indochina',
  // Oceania
  Malaysia: 'sunda', Brunei: 'sunda', Philippines: 'sunda', 'Timor-Leste': 'sunda', Indonesia: x => x < 130 ? 'sunda' : 'papua',
  'Papua New Guinea': 'papua', 'Solomon Is.': 'papua', Vanuatu: 'papua', 'New Caledonia': 'papua',
  Australia: x => x < 135 ? 'westralia' : 'eastralia', 'New Zealand': 'eastralia',
};
// cut lines used by the functions above, per country: [meridians], [parallels]
// enclaves and specks inside or next to a territory
Object.assign(T, { Liechtenstein: 'gallia', Monaco: 'gallia', Andorra: 'iberia', 'San Marino': 'adriatic', Vatican: 'adriatic', 'Hong Kong': 'cathay', Macao: 'cathay',
  Singapore: 'sunda', 'Siachen Glacier': 'hindustan', 'Åland': 'nordic', 'Faeroe Is.': 'nordic', 'Isle of Man': 'britannia', Jersey: 'britannia', Guernsey: 'britannia' });
const CUTS = {
  'United States of America': [[-98, -140, 0], [50, 25]], Canada: [[-110, -80], []], Chile: [[], [-27]], Spain: [[], [34]], Portugal: [[-12], []],
  France: [[-40], [40]], Russia: [[45, 88, 130], []], China: [[98], []], Indonesia: [[130], []], Australia: [[135], []],
};
const CONTS = {
  na: 'beringia yukon hudson laurentia greenland frontier seaboard mesoamerica',
  sa: 'caribe andes brazil pampas',
  eu: 'nordic britannia iberia gallia mittel adriatic ruthenia',
  af: 'maghreb nile sahel congo horn cape',
  as: 'levant arabia persia steppe hindustan urals tunguska okhotsk mongolia tibet cathay japan indochina',
  oc: 'sunda papua westralia eastralia',
};
const CONT = {}, contOf = t => CONT[t];
for (const [c, ks] of Object.entries(CONTS)) for (const k of ks.split(' ')) CONT[k] = c;
const MIN_AREA = 9; // px²: smaller islands are dropped

// ------------------------------------------------------------------ topology
const topo = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const tf = topo.transform;
const arcsLL = topo.arcs.map(a => {
  let x = 0, y = 0;
  return a.map(p => { x += p[0]; y += p[1]; return tf ? [x * tf.scale[0] + tf.translate[0], y * tf.scale[1] + tf.translate[1]] : [p[0], p[1]]; });
});
// Douglas–Peucker in projected space, per arc (so shared borders stay identical on both sides)
function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const pr = pts.map(p => P(p[0], p[1])), keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let best = -1, bd = tol;
    const [ax, ay] = pr[a], [bx, by] = pr[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const d = L < 1e-9 ? Math.hypot(pr[i][0] - ax, pr[i][1] - ay) : Math.abs(dx * (ay - pr[i][1]) - dy * (ax - pr[i][0])) / L;
      if (d > bd) { bd = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; st.push([a, best], [best, b]); }
  }
  return pts.filter((p, i) => keep[i]);
}
// closed arcs (islands) need at least 4 points to stay a polygon
const arcs = arcsLL.map(a => { const s = dp(a, 0.75); return s.length < 4 && a.length >= 4 && a[0][0] === a[a.length - 1][0] && a[0][1] === a[a.length - 1][1] ? dp(a, 0.15) : s; });
const arcPts = i => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());

const geoms = topo.objects.countries.geometries.filter(g => g.type);
const unknown = [];
const countries = geoms.map((g, gi) => {
  const name = g.properties.name;
  const rule = T[name];
  if (rule === undefined && name !== 'Antarctica' && name !== 'Fr. S. Antarctic Lands') unknown.push(name);
  const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
  const rings = [];
  for (const poly of polys) for (const ring of poly) {
    let pts = [];
    ring.forEach((ai, k) => { const a = arcPts(ai); pts = pts.concat(k ? a.slice(1) : a); });
    rings.push({ arcs: ring, pts: shiftPts(pts) });
  }
  return { gi, name, rule, rings, at: (x, y) => (typeof rule === 'function' ? rule(x, y) : rule || null) };
});
if (unknown.length) console.warn('unassigned (dropped):', unknown.join(', '));

const proj = pts => pts.map(p => P(p[0], p[1]));
const area = pr => { let a = 0; for (let i = 0, j = pr.length - 1; i < pr.length; j = i++) a += (pr[j][0] + pr[i][0]) * (pr[j][1] - pr[i][1]); return Math.abs(a / 2); };
// Sutherland–Hodgman against one axis-aligned half-plane in lon/lat: axis 0 = lon, 1 = lat; keep side: +1 (>= c) or -1 (<= c)
function clipHalf(pts, axis, c, keep) {
  const out = [], inside = p => (p[axis] - c) * keep >= 0;
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i], B = pts[(i + 1) % pts.length], ia = inside(A), ib = inside(B);
    if (ia) out.push(A);
    if (ia !== ib) { const t = (c - A[axis]) / (B[axis] - A[axis]); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
  }
  return out;
}

// ------------------------------------------------------------------ fills: country rings, cut into cells for split countries
const fills = {}; // terr -> [ring (projected)]
const keptRing = new Map(); // country gi -> Set(ring index) kept (big enough)
for (const c of countries) {
  if (!c.rule) continue;
  const cuts = CUTS[c.name] || [[], []];
  const xs = [-1e9, ...cuts[0].map(shift).sort((a, b) => a - b), 1e9], ys = [-1e9, ...cuts[1].slice().sort((a, b) => a - b), 1e9];
  const kept = new Set();
  c.rings.forEach((r, ri) => {
    if (area(proj(r.pts)) < MIN_AREA) return;
    kept.add(ri);
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
      let pts = r.pts;
      if (xs[i] > -1e9) pts = clipHalf(pts, 0, xs[i], 1);
      if (xs[i + 1] < 1e9) pts = clipHalf(pts, 0, xs[i + 1], -1);
      if (ys[j] > -1e9) pts = clipHalf(pts, 1, ys[j], 1);
      if (ys[j + 1] < 1e9) pts = clipHalf(pts, 1, ys[j + 1], -1);
      if (pts.length < 3) continue;
      // a point strictly inside this cell decides the piece's territory
      const mid = pts[0];
      const px = xs.length > 2 ? (xs[i] > -1e9 && xs[i + 1] < 1e9 ? (xs[i] + xs[i + 1]) / 2 : xs[i] > -1e9 ? xs[i] + 1e-3 : xs[i + 1] - 1e-3) : mid[0];
      const py = ys.length > 2 ? (ys[j] > -1e9 && ys[j + 1] < 1e9 ? (ys[j] + ys[j + 1]) / 2 : ys[j] > -1e9 ? ys[j] + 1e-3 : ys[j + 1] - 1e-3) : mid[1];
      const t = c.at(px, py);
      if (!t) continue;
      const pr = proj(pts);
      if (area(pr) < 0.5) continue;
      (fills[t] = fills[t] || []).push(pr);
    }
  });
  keptRing.set(c.gi, kept);
}

// ------------------------------------------------------------------ lines: classify every arc segment
const use = new Map(); // arc index -> [{ c, ri }]
for (const c of countries) c.rings.forEach((r, ri) => r.arcs.forEach(ai => { const k = ai < 0 ? ~ai : ai; if (!use.has(k)) use.set(k, []); use.get(k).push({ c, ri }); }));
const CUT_X = [...new Set(Object.values(CUTS).flatMap(c => c[0].map(shift)))], CUT_Y = [...new Set(Object.values(CUTS).flatMap(c => c[1]))];
// insert a point wherever a segment crosses a cut line, so each piece is classified on the right side
function splitAtCuts(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const A = pts[i - 1], B = pts[i], ts = [];
    for (const c of CUT_X) if ((A[0] - c) * (B[0] - c) < 0) ts.push((c - A[0]) / (B[0] - A[0]));
    for (const c of CUT_Y) if ((A[1] - c) * (B[1] - c) < 0) ts.push((c - A[1]) / (B[1] - A[1]));
    ts.sort((a, b) => a - b).forEach(t => out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]));
    out.push(B);
  }
  return out;
}
const lines = { coast: [], border: [], inner: [], cont: [] };
const outline = {}; // terr -> [polyline]
const adj = new Set();
function push(list, poly) { if (poly.length > 1) list.push(poly); }
function addOutline(t, poly) { if (t && poly.length > 1) (outline[t] = outline[t] || []).push(poly); }
for (const [ai, us] of use) {
  const pts = splitAtCuts(shiftPts(arcs[ai]));
  const live = us.filter(u => u.c.rule && keptRing.get(u.c.gi).has(u.ri));
  if (!live.length) continue;
  // walk the segments, grouping runs with the same classification
  let run = [pts[0]], key = null;
  const flush = () => {
    if (run.length > 1 && key) {
      const pr = proj(run), [kind, ta, tb] = key.split('|');
      if (kind === 'coast') { push(lines.coast, pr); addOutline(ta, pr); }
      else if (kind === 'inner') push(lines.inner, pr);
      else { push(lines.border, pr); addOutline(ta, pr); addOutline(tb, pr); if (contOf(ta) !== contOf(tb)) push(lines.cont, pr); }
    }
  };
  for (let i = 1; i < pts.length; i++) {
    const m = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
    const ts = live.map(u => u.c.at(m[0], m[1]));
    let k;
    if (live.length === 1 || us.length === 1) k = ts[0] ? 'coast|' + ts[0] : null;
    else if (!ts[0] || !ts[1]) k = ts[0] || ts[1] ? 'coast|' + (ts[0] || ts[1]) : null;
    else if (ts[0] === ts[1]) k = 'inner';
    else { k = 'border|' + [ts[0], ts[1]].sort().join('|'); adj.add([ts[0], ts[1]].sort().join('-')); }
    if (k !== key) { flush(); run = [pts[i - 1]]; key = k; }
    run.push(pts[i]);
  }
  flush();
}
// cut lines inside split countries
function insideLL(x, y, rings) {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
for (const c of countries) {
  const cuts = CUTS[c.name];
  if (!cuts || !c.rule) continue;
  const rings = c.rings.filter((r, ri) => keptRing.get(c.gi).has(ri)).map(r => r.pts);
  for (let axis = 0; axis < 2; axis++) for (const c0 of cuts[axis]) {
    const cv = axis === 0 ? shift(c0) : c0, other = 1 - axis, hits = [];
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const A = r[i], B = r[(i + 1) % r.length];
      if ((A[axis] - cv) * (B[axis] - cv) < 0 || (A[axis] === cv && B[axis] !== cv)) {
        const t = (cv - A[axis]) / (B[axis] - A[axis]);
        hits.push(A[other] + (B[other] - A[other]) * t);
      }
    }
    hits.sort((a, b) => a - b);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const lo = hits[i], hi = hits[i + 1];
      // split the segment where the territory on either side changes (other cuts cross it)
      const steps = Math.max(2, Math.ceil((hi - lo) / 0.25));
      let run = null, key = null;
      const at = v => (axis === 0 ? [cv, v] : [v, cv]);
      const flushCut = () => {
        if (run && key && run[1] - run[0] > 1e-9) {
          const [ta, tb] = key.split('|'), pr = [P(...at(run[0])), P(...at(run[1]))];
          push(lines.border, pr); addOutline(ta, pr); addOutline(tb, pr);
          if (contOf(ta) !== contOf(tb)) push(lines.cont, pr);
          adj.add([ta, tb].sort().join('-'));
        }
      };
      for (let s = 0; s < steps; s++) {
        const v0 = lo + (hi - lo) * s / steps, v1 = lo + (hi - lo) * (s + 1) / steps, vm = (v0 + v1) / 2;
        const p = at(vm), e = 1e-4;
        const ta = axis === 0 ? c.at(cv - e, p[1]) : c.at(p[0], cv - e), tb = axis === 0 ? c.at(cv + e, p[1]) : c.at(p[0], cv + e);
        const k = ta && tb && ta !== tb && insideLL(p[0], p[1], rings) ? [ta, tb].sort().join('|') : null;
        if (k !== key || !run) { flushCut(); run = [v0, v1]; key = k; } else run[1] = v1;
      }
      flushCut();
    }
  }
}

// ------------------------------------------------------------------ continents (for continent edges) and label points
const missing = Object.keys(CONT).filter(k => !fills[k]);
if (missing.length) throw new Error('no land for ' + missing.join(', '));

function inside(x, y, rings) {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segDist(x, y, rings, limit) {
  let best = limit;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((x - ax) * dx + (y - ay) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (d < best) best = d;
  }
  return best;
}
const LABEL_HINT = { eastralia: 'largest', cape: 'largest', nordic: 'largest', britannia: 'largest', sunda: 'largest', papua: 'largest', japan: 'largest', caribe: 'largest', mesoamerica: 'largest', levant: 'largest', laurentia: 'largest', hudson: 'largest', yukon: 'largest', okhotsk: 'largest', tunguska: 'largest', urals: 'largest', beringia: 'largest', gallia: 'largest', adriatic: 'largest', pampas: 'largest', cathay: 'largest', hindustan: 'largest', seaboard: 'largest' };
const labels = {};
for (const [t, rings] of Object.entries(fills)) {
  const target = LABEL_HINT[t] ? [rings.reduce((a, r) => (area(r) > area(a) ? r : a))] : rings;
  let xs = [], ys = [];
  for (const r of target) for (const p of r) { xs.push(p[0]); ys.push(p[1]); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best = null, bd = -1;
  const step = Math.max(1, Math.min(x1 - x0, y1 - y0) / 40);
  for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
    if (!inside(x, y, target)) continue;
    const d = segDist(x, y, rings, 1e9);
    if (d > bd) { bd = d; best = [x, y]; }
  }
  labels[t] = best.map(v => Math.round(v * 10) / 10);
}

// ------------------------------------------------------------------ output
// relative path data from coordinates rounded to 0.1: short, and no drift
const q = v => Math.round(v * 10);
const f1 = n => { const v = n / 10; return (v < 0 ? '-' : '') + String(Math.abs(v)).replace(/^0\./, '.'); };
function rel(r, close) {
  const pts = r.map(p => [q(p[0]), q(p[1])]).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  let d = 'M' + f1(pts[0][0]) + ' ' + f1(pts[0][1]);
  if (pts.length > 1) d += 'l' + pts.slice(1).map((p, i) => { const dx = p[0] - pts[i][0], dy = p[1] - pts[i][1]; return f1(dx) + (dy < 0 ? '' : ' ') + f1(dy); }).join(' ').replace(/ -/g, '-');
  return d + (close ? 'z' : '');
}
const ringD = rings => rings.map(r => rel(r, true)).join('');
const lineD = polys => polys.map(r => rel(r, false)).join('');
const terr = {};
for (const t of Object.keys(CONT)) terr[t] = { d: ringD(fills[t]), x: labels[t][0], y: labels[t][1] };
const out = { w: W, h: H, terr, border: lineD(lines.border), inner: lineD(lines.inner), cont: lineD(lines.cont),
  adj: [...adj].sort(), lon0: LON0, top: TOP };
const js = '/* Generated by scripts/build-conquest-map.js from Natural Earth 1:50m (public domain). Do not edit. */\n' +
  '(function (root) { root.ConquestMap = ' + JSON.stringify(out) + '; })(typeof self !== \'undefined\' ? self : this);\n' +
  'if (typeof module === \'object\' && module.exports) module.exports = (typeof self !== \'undefined\' ? self : this).ConquestMap;\n';
fs.writeFileSync(OUT, js);
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${(js.length / 1024).toFixed(0)} KB, ${W}x${H}, ${Object.keys(terr).length} territories`);
console.log('land borders:', out.adj.join(' '));
