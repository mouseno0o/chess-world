/* World Conquest: lobby, map and game screen (vs bots, pass & play, online rooms). Rules live in conquest.js. */
(function () {
  'use strict';
  const h = CW.h, Q = window.Conquest, T = Q.TERRITORIES, store = CW.store;
  const btn = (label, cls, onclick, attrs) => h('button', Object.assign({ class: 'btn ' + (cls || ''), onclick }, attrs || {}), label);
  const LS_KEY = 'cw_conquest';
  const KIND_COLOR = { brilliant: '#1fbfa5', best: '#6cbf4a', excellent: '#7fb34d', good: '#9aa77a', inaccuracy: '#e6b84a', mistake: '#ef8a3c', blunder: '#e2524a' };
  const COACH = CW.COACH;
  const pcolor = i => Q.COLORS[i].hex;

  // ------------------------------------------------------------------ map geometry
  // Coarse coastlines in lon/lat (equirectangular). Regions on a shared landmass are Voronoi cells of their label points.
  const X = lon => (lon + 170) * 4, Y = lat => (84 - lat) * 4;
  const LAND = [
    { t: 'alaska arctic cascadia prairies laurentia heartland appalachia mexico', p: [[-168, 66, -163, 69, -156, 71.5, -148, 70.5, -140, 69.8, -130, 70, -120, 69, -110, 68.5, -100, 68.5, -92, 69.5, -85, 69.8, -80, 73, -72, 71, -65, 66, -61, 60, -56, 53, -59, 48, -64, 47, -67, 45, -70, 42, -74, 40.5, -76, 37, -76, 35, -80.5, 32, -81, 30, -80, 26.5, -81, 25, -82.5, 27.5, -83, 29.5, -85, 30, -89, 30.2, -94, 29.6, -97, 27.5, -97.5, 24, -97.5, 21.5, -95, 18.5, -91, 19, -90.5, 21, -87, 21.5, -88.5, 17, -88, 15.8, -84, 15.9, -83.3, 13, -83.6, 10.5, -81.5, 8.8, -77.5, 8.5, -78.2, 7.2, -80.5, 7.5, -82.5, 8.2, -85.7, 10.2, -86, 12, -89, 13.4, -92, 14.5, -95, 16, -99, 16.8, -104.5, 19, -105.7, 22.5, -109, 24.5, -112, 29, -114.8, 31.8, -117, 32.5, -120.5, 34.5, -122.5, 37.5, -124, 40.5, -124.5, 43, -124, 46.5, -124.8, 48.5, -127, 50.5, -130, 54, -133, 57, -137, 58.8, -140, 59.8, -146, 61, -150, 59.5, -152, 58, -156, 57, -162, 55, -164, 55, -158.5, 57.5, -157.5, 58.8, -162, 59, -165, 61, -164, 63, -161, 64.5, -166, 65]] },
    { t: 'greenland', p: [[-73, 78, -65, 80.5, -50, 82.3, -32, 83, -22, 81.5, -18, 79, -19, 76, -21, 72, -22, 70, -26, 68.5, -32, 67.5, -37, 65.5, -41, 63, -43, 60.5, -46, 60.8, -49, 62, -51, 64.5, -53, 67, -54, 69.5, -55, 71.5, -58, 75.5, -66, 76.5, -71, 77.5]] },
    { t: 'colombia amazonia andes highlands pampas', p: [[-77.5, 8.5, -75.5, 10.8, -72, 12, -70, 11.5, -68, 10.6, -63, 10.6, -60, 8.4, -57, 6, -52, 4.8, -51, 3.5, -50, 1, -48.5, -1, -44.5, -2.5, -40, -3, -35.2, -5.5, -35, -9, -37, -11.5, -39, -15, -39.2, -19, -41, -22, -44, -23.2, -48, -25.8, -48.6, -28.5, -51, -31, -53.5, -34, -57, -35, -56.8, -36.6, -57.6, -38.3, -62, -39, -62.2, -41, -65, -41.5, -63.5, -42.8, -65.5, -45, -67.5, -46.5, -66, -48, -68.5, -50.5, -69, -52.3, -68.4, -54.4, -71, -54.6, -74, -52.5, -75.4, -48, -73.8, -43, -73.5, -38, -71.5, -32.5, -71.4, -28, -70.4, -23, -70.2, -18.4, -75, -15.3, -77.2, -12, -79.6, -7.5, -81.2, -5, -80.3, -3.5, -80.9, -1, -80, 0.8, -78.8, 1.5, -77.5, 4, -77.3, 7]] },
    { t: 'scandinavia iberia gaul alpine italia balkans plains anatolia caucasus levant arabia persia wsiberia taiga fareast kazakh mongolia manchuria china tibet india indochina', p: [[-9, 43.2, -9.3, 39, -8.9, 37, -6.3, 36.3, -5.4, 36, -2.1, 36.7, -0.5, 38.3, 0.2, 39.7, 3.2, 42, 4.5, 43.4, 7, 43.6, 8.8, 44.4, 10.5, 43.5, 11.2, 42.3, 13.8, 41, 15.8, 40, 16, 38, 15.7, 37.9, 16.6, 38.9, 17.2, 39.4, 16.5, 40.2, 18.5, 40.1, 17, 41, 14.2, 42.2, 12.3, 44.3, 13.7, 45.6, 15, 44.5, 16.5, 43.4, 19.3, 41.8, 19.4, 40.4, 20.3, 39.4, 21.7, 36.8, 23, 36.5, 22.8, 37.9, 24, 38.2, 22.8, 39.4, 24, 40.8, 26, 40.8, 26.2, 39.5, 27.1, 38.4, 27.3, 37, 28.5, 36.6, 30.5, 36.3, 32.5, 36.1, 34.6, 36.8, 36, 36.2, 35.8, 35, 35.6, 33.9, 35, 33, 34.3, 31.4, 32.5, 31.1, 32.3, 30, 34.3, 28, 34.9, 29.5, 36.6, 26.5, 38.6, 23.6, 39.2, 21.5, 40.6, 19, 42.5, 16.4, 43.2, 13.3, 45, 12.8, 48.5, 13.9, 52, 15.6, 55, 17.4, 57, 18.9, 58.6, 20.4, 59.8, 22.5, 58.7, 23.6, 56.4, 24.9, 56.3, 26.3, 55.5, 25.5, 54, 24.1, 51.6, 24.3, 51.2, 26.1, 50, 26.6, 48.8, 28, 48, 29.9, 50, 30.1, 51.5, 27.9, 53.6, 26.8, 56.3, 27.1, 57.3, 25.7, 61.6, 25.2, 66.6, 25.4, 67.5, 24, 68.8, 23, 70.2, 22.6, 72.6, 21.3, 73, 19, 73.5, 16, 74.8, 12.9, 76.3, 9.5, 77.5, 8, 78.2, 8.9, 79.9, 10.4, 80.3, 13.5, 80.2, 15.5, 82.3, 16.6, 85, 19.5, 87, 21.6, 88.8, 21.6, 90.5, 22.3, 91.8, 22.4, 92.3, 20.7, 94.3, 18.2, 94.2, 16, 95.4, 15.8, 97.6, 16.5, 98.5, 13.1, 98.6, 10, 98.3, 8.4, 100.3, 6.3, 101, 4.2, 103.4, 1.3, 104.2, 1.4, 103.3, 4.3, 102.2, 6.2, 100.4, 7.4, 99.2, 9.3, 99.9, 12.9, 100.9, 13.4, 102.6, 12.2, 104.4, 10.4, 105, 8.6, 106.7, 10.4, 109.2, 11.6, 109.3, 13.5, 108.4, 15.4, 106.6, 17.4, 105.7, 19, 106.7, 20.7, 108, 21.5, 110.4, 21.3, 111.8, 21.6, 114.3, 22.4, 116.6, 23, 118.6, 24.6, 120.2, 26.7, 121.6, 28.6, 121.9, 30.8, 120.9, 32.5, 120.3, 34.3, 119.2, 35, 120.4, 36.2, 122.5, 36.9, 121, 37.8, 118.9, 37.3, 117.8, 38.7, 118.3, 39.2, 121.1, 40.9, 121.6, 39.4, 124.4, 39.9, 125.4, 37.7, 126.6, 34.6, 129.4, 35.2, 129.6, 37, 128.4, 38.6, 129.7, 40.9, 131, 42.6, 133.1, 42.8, 135.5, 43.9, 138.2, 46.4, 140.4, 48.8, 140.6, 51.2, 141.4, 53, 139.8, 54.2, 137.2, 54, 138.4, 56.2, 141.2, 58.7, 146, 59.3, 151.3, 59.4, 155, 59.2, 156.8, 57.4, 156, 52.6, 158.2, 51.8, 160.4, 54.3, 162.4, 56.4, 163.4, 58.2, 163.8, 59.9, 166.3, 60.4, 170.5, 60, 172.8, 61.4, 177.4, 62.5, 179.9, 64.6, 179.9, 68.9, 175, 69.8, 170, 70.1, 166, 69.5, 160.6, 70.1, 156, 71, 150, 71.6, 143, 72.6, 139, 71.5, 135, 71.6, 130, 71, 128, 72.5, 122, 73, 113, 73.6, 110, 74.5, 112.5, 76.2, 104, 77.7, 100, 76.3, 97, 76, 90, 75.6, 86.8, 74, 82, 73.6, 80.5, 72.3, 78, 72.4, 74, 73, 72.5, 72.8, 70.5, 73.2, 68.3, 71.8, 66.7, 70.7, 68.5, 68.2, 64.3, 69.2, 60.5, 69.9, 58, 68.8, 54.5, 68.3, 47, 67.7, 44, 66.2, 41.1, 67, 37, 68.9, 33, 69.4, 28.6, 70.8, 25.7, 71.1, 20.6, 69.9, 17, 69, 14.7, 67.6, 12.9, 66, 11.3, 64.2, 8.5, 63.4, 5.3, 62, 5, 60, 5.6, 58.6, 7.1, 58, 8.4, 58.3, 10.3, 59.3, 11.1, 58.9, 11.6, 57.5, 12.7, 56.3, 12.9, 55.4, 12.4, 56, 10.6, 57.7, 8.2, 56.8, 8.6, 55, 8.7, 53.9, 7, 53.5, 4.8, 53, 3.5, 51.4, 1.6, 50.9, 1.3, 50.1, -1.3, 49.7, -1.9, 48.7, -4.7, 48.5, -2.2, 47.2, -1.2, 46, -1.4, 44.5, -1.8, 43.4, -4, 43.4]] },
    { t: 'maghreb egypt westafrica sahel horn congo eastafrica southafrica', p: [[-5.9, 35.8, -2, 35.1, 1, 36.5, 3.5, 36.8, 8.6, 36.9, 10.2, 37.2, 11.1, 36.8, 10.2, 34.3, 11.5, 33.1, 15.2, 32.3, 18.6, 30.4, 20.1, 30.9, 20, 32.2, 23, 32.6, 25.2, 31.6, 29, 30.9, 31.9, 31.5, 32.5, 29.9, 33.6, 27.6, 35.5, 24, 36.9, 21.9, 37.4, 18.6, 38.5, 17.9, 39.7, 15.5, 41.2, 14.6, 42.8, 12.6, 43.3, 11.9, 44.6, 10.4, 47.6, 11.2, 51.2, 11.9, 51.1, 10.5, 50.1, 8.1, 48.6, 5.4, 46.6, 2.8, 43.1, 0, 41.6, -1.7, 40.1, -3.3, 39.2, -4.7, 38.8, -6.5, 39.3, -8.8, 40.4, -10.6, 40.6, -14.2, 40.2, -16.1, 37.4, -17.6, 35.2, -21.3, 35.5, -24.1, 32.6, -25.7, 32.9, -28, 31.3, -29.4, 30, -31.3, 27.5, -33.2, 25.6, -33.9, 22.6, -33.9, 20, -34.8, 18.4, -34.1, 18.2, -32.4, 17.4, -30.7, 16.3, -28.6, 15.2, -27.1, 14.5, -22.9, 13.4, -20.9, 11.8, -17.3, 11.7, -15.8, 12.2, -14.4, 13.6, -12, 13.2, -9, 12.3, -6.1, 11.9, -5, 10.1, -2.9, 9.3, -1, 9.4, 1, 9.8, 3, 8.4, 4.6, 5.9, 4.3, 4.3, 6.3, 1.9, 6.1, -1, 5, -3.3, 5.1, -7.5, 4.4, -9.5, 5.5, -11.4, 6.8, -13.2, 8.9, -14.8, 10.9, -16.6, 12.2, -17.5, 14.7, -16.5, 16.1, -16.1, 18.2, -17, 21, -16.4, 22.6, -14.8, 25.1, -13, 27.6, -9.8, 29.9, -9.6, 32.4, -6.8, 34]] },
    { t: 'iceland', p: [[-24, 65.5, -22.4, 66.4, -18.5, 66.1, -15, 66.4, -13.6, 65.1, -14.5, 64.3, -18.8, 63.4, -22.6, 63.8]] },
    { t: 'britain', p: [[-5.7, 50.1, -3, 50.7, 1.3, 51.2, 1.7, 52.7, 0.2, 53.5, -0.6, 54.5, -1.6, 55.6, -2.6, 56.4, -1.8, 57.6, -3.4, 58.7, -5, 58.6, -6.2, 57.5, -5.6, 56.3, -6.3, 56, -4.9, 55.1, -3.4, 54.8, -3.4, 53.4, -4.7, 53.3, -4.3, 52.3, -5.2, 51.7, -3, 51.4, -4.4, 50.9],
      [-10.1, 51.6, -6.3, 52.2, -6, 53.3, -5.6, 54.6, -7.4, 55.3, -8.5, 54.3, -10, 54.2, -9.9, 53.1]] },
    { t: 'madagascar', p: [[44.1, -25, 47.1, -25, 50.5, -15.5, 49.3, -12, 48.6, -13.4, 47.7, -14.7, 44.4, -16.4, 43.2, -21.9]] },
    { t: 'japan', p: [[130.2, 31.2, 131.4, 31.4, 132.1, 33.8, 135.3, 33.5, 136.9, 34.3, 139.2, 34.9, 140.8, 35.7, 140.9, 38.2, 141.9, 39.4, 141.4, 41.4, 141.6, 42.6, 143.3, 42, 145.6, 43.3, 144.4, 44.1, 141.9, 45.5, 141.3, 43.4, 140.4, 43.3, 139.9, 42.2, 140, 40.3, 139.8, 38.6, 138.5, 37.4, 136.8, 37.2, 136.1, 35.8, 133.2, 35.5, 131, 34.4, 129.8, 33.3]] },
    { t: 'sunda', p: [[95.3, 5.6, 97.5, 5.2, 100.4, 2.2, 104, -1.1, 106, -3, 105.9, -5.8, 104.6, -5.9, 102.3, -4, 100.9, -2.1, 98.7, 1.7],
      [105.2, -6.8, 108.4, -6.4, 111, -6.4, 114.5, -7.8, 114.4, -8.7, 110.4, -8.2, 106.4, -7.4],
      [109, 1.5, 109.6, 2, 111.6, 2.8, 113.9, 4.6, 116.1, 6.9, 119.2, 5.4, 118.1, 4.4, 117.9, 1.8, 119, 1, 117.6, 0.8, 116.6, -1.5, 116.2, -4, 114.6, -4.2, 110.2, -2.9, 110, -1.7, 109.2, 0.2],
      [119, -0.5, 120.9, 1.2, 124.8, 1.4, 121.5, -0.9, 122.5, -4.5, 120.3, -5.5, 119.5, -3.5],
      [120, 18.5, 122.3, 18.5, 122.2, 16.3, 124, 13, 126, 9.5, 126.4, 7, 125.4, 5.6, 123.5, 7.7, 122, 7, 122.2, 9, 119.9, 10.6, 120.6, 14.4, 119.8, 16.3]] },
    { t: 'newguinea', p: [[131, -1, 134.1, -0.9, 135, -3.3, 137.9, -1.5, 141, -2.6, 144.5, -3.8, 145.8, -5.4, 147.6, -6.1, 148, -8, 150.8, -10.2, 147.3, -10.1, 146, -8.1, 143.3, -9.1, 142.6, -9.4, 141, -9.1, 139.2, -8.1, 138, -8.4, 137.7, -5.2, 135.2, -4.4, 133.7, -3.6, 132.2, -2.2]] },
    { t: 'waustralia eaustralia', p: [[113.6, -22, 113.4, -26.2, 114.3, -28.6, 115, -33.6, 116.7, -35, 118, -35.1, 121.9, -33.8, 124, -33, 126.1, -32.3, 129.6, -31.6, 131.3, -31.5, 134.2, -32.9, 135.6, -34.9, 137.8, -32.9, 137.5, -35.6, 138.6, -34.8, 140, -37.9, 141.6, -38.4, 144.6, -38.1, 146.4, -39.1, 148, -37.8, 150, -37.4, 150.7, -34.8, 152.9, -31.1, 153.6, -28.1, 153, -25.2, 150.8, -22.6, 149.4, -21.6, 146.4, -19, 145.4, -16, 143.6, -14.3, 142.5, -10.7, 141.5, -12.9, 141.6, -15.4, 140.6, -17.4, 139.3, -17.4, 137.1, -15.9, 135.5, -14.8, 136.9, -12.3, 135.9, -11.9, 132.6, -11.5, 131.1, -12.2, 130.1, -13.4, 129.4, -14.9, 127.8, -14.3, 125.9, -14.4, 124.4, -16.3, 122.3, -17.9, 121.3, -19.4, 118.8, -20.3, 116.7, -20.6, 114.6, -21.8]] },
    { t: 'newzealand', p: [[172.7, -34.4, 174.3, -35.6, 175.9, -37.4, 178.5, -37.7, 177.9, -39.2, 176.9, -39.6, 175.2, -41.6, 174.6, -41.3, 174.8, -39.9, 173.8, -39.3, 174.6, -38.7, 174.6, -36.8],
      [172.7, -40.5, 174.3, -41.7, 173.4, -43.8, 171.2, -44.4, 170.6, -45.9, 168.6, -46.6, 166.5, -46, 167.6, -44.6, 170.6, -43, 172.1, -41.2]] },
  ];
  let GEO = null;
  function geometry() {
    if (GEO) return GEO;
    const KEY = {};
    T.forEach(t => { KEY[t.key] = t.id; });
    const cells = T.map(() => []), landOf = [];
    const pt = t => [X(T[t].lon), Y(T[t].lat)];
    // keep the part of poly closer to a than to b
    function clip(poly, a, b) {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = b[0] - a[0], ny = b[1] - a[1];
      const side = p => (p[0] - mx) * nx + (p[1] - my) * ny, out = [];
      for (let i = 0; i < poly.length; i++) {
        const P = poly[i], R = poly[(i + 1) % poly.length], sp = side(P), sr = side(R);
        if (sp <= 0) out.push(P);
        if ((sp <= 0) !== (sr <= 0)) { const k = sp / (sp - sr); out.push([P[0] + (R[0] - P[0]) * k, P[1] + (R[1] - P[1]) * k]); }
      }
      return out;
    }
    LAND.forEach((L, li) => {
      const ids = L.t.split(' ').map(k => KEY[k]);
      const polys = L.p.map(flat => { const r = []; for (let i = 0; i < flat.length; i += 2) r.push([X(flat[i]), Y(flat[i + 1])]); return r; });
      ids.forEach(id => {
        landOf[id] = li;
        for (const poly of polys) {
          let c = poly;
          for (const o of ids) if (o !== id && c.length) c = clip(c, pt(id), pt(o));
          if (c.length > 2) cells[id].push(c);
        }
      });
    });
    const d = cells.map(cs => cs.map(c => 'M' + c.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'Z').join(''));
    const sea = [];
    T.forEach(t => t.adj.forEach(u => { if (u > t.id && landOf[u] !== landOf[t.id]) sea.push([t.id, u]); }));
    GEO = { d, sea, pt, landOf };
    return GEO;
  }

  // ------------------------------------------------------------------ map view
  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, parent) => {
    const el = document.createElementNS(SVGNS, tag);
    for (const k in attrs || {}) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  };
  function MapView(container, onClick) {
    const G = geometry();
    const svg = sv('svg', { viewBox: '0 0 1400 560', class: 'cq-map', role: 'img', 'aria-label': 'World map' });
    sv('rect', { x: 0, y: 0, width: 1400, height: 560, class: 'cq-sea' }, svg);
    const seaG = sv('g', { class: 'cq-links' }, svg);
    for (const [a, b] of G.sea) {
      const [x1, y1] = G.pt(a), [x2, y2] = G.pt(b);
      if (Math.abs(x1 - x2) > 700) { // across the date line: two stubs off the map edges
        const [l, r] = x1 < x2 ? [[x1, y1], [x2, y2]] : [[x2, y2], [x1, y1]];
        sv('line', { x1: l[0], y1: l[1], x2: 0, y2: (l[1] + r[1]) / 2 }, seaG);
        sv('line', { x1: r[0], y1: r[1], x2: 1400, y2: (l[1] + r[1]) / 2 }, seaG);
      } else sv('line', { x1, y1, x2, y2 }, seaG);
    }
    const terrG = sv('g', null, svg), labelG = sv('g', { class: 'cq-labels' }, svg), badgeG = sv('g', null, svg);
    const paths = T.map(t => {
      const p = sv('path', { d: G.d[t.id], class: 'cq-terr', 'data-t': t.id, tabindex: 0, 'aria-label': t.name }, terrG);
      const title = sv('title', null, p); title.textContent = t.name;
      p.addEventListener('click', () => onClick(t.id));
      p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(t.id); } });
      return p;
    });
    const labels = T.map(t => {
      const [x, y] = G.pt(t.id);
      const g = sv('g', { transform: `translate(${x},${y})`, class: 'cq-army' }, labelG);
      g.addEventListener('click', () => onClick(t.id));
      const c = sv('circle', { r: 12 }, g);
      const tx = sv('text', { y: 4.5, 'text-anchor': 'middle' }, g);
      const nm = sv('text', { y: 23, 'text-anchor': 'middle', class: 'cq-name' }, g);
      nm.textContent = t.name;
      return { g, c, tx };
    });
    container.appendChild(svg);
    let badge = null;
    return {
      svg,
      paint(s, sel) {
        sel = sel || {};
        T.forEach(t => {
          const o = s.owner[t.id], p = paths[t.id], L = labels[t.id];
          p.style.fill = pcolor(o);
          p.classList.toggle('sel', sel.from === t.id || sel.to === t.id);
          p.classList.toggle('target', !!(sel.targets && sel.targets.has(t.id)));
          p.classList.toggle('dim', !!(sel.targets && sel.from !== t.id && !sel.targets.has(t.id)));
          p.classList.toggle('flash', sel.flash === t.id);
          L.c.setAttribute('stroke', pcolor(o));
          L.tx.textContent = s.armies[t.id];
          L.tx.setAttribute('font-size', s.armies[t.id] > 999 ? 8.5 : s.armies[t.id] > 99 ? 10.5 : 13);
        });
      },
      setBadge(t, kind) {
        if (badge) badge.remove();
        badge = null;
        if (t == null || !kind) return;
        const [x, y] = G.pt(t);
        badge = sv('g', { transform: `translate(${x + 13},${y - 13})`, class: 'cq-badge' }, badgeG);
        sv('circle', { r: 10, fill: KIND_COLOR[kind] }, badge);
        const tx = sv('text', { y: 4, 'text-anchor': 'middle' }, badge);
        tx.textContent = COACH[kind].sym;
      },
    };
  }

  // ------------------------------------------------------------------ game view
  /**
   * opts: { mode: 'local' | 'online', me: () => index of the human who may act now (or -1),
   *         send: async action -> new state, onLeave, title }
   */
  function GameView(view, initial, opts) {
    let s = initial, sel = {}, amount = 1, pendingCards = new Set(), destroyed = false, lastSeq = s.seq;
    const labels = opts.labels || [];
    const wrap = h('div', { class: 'cq-wrap' });
    const bar = h('div', { class: 'cq-bar' });
    const mapBox = h('div', { class: 'cq-mapbox' });
    const zoomEl = h('div', { class: 'cq-zoom' });
    const side = h('div', { class: 'cq-side' });
    const coachEl = h('div', { class: 'coach-line hidden' });
    const diceEl = h('div', { class: 'cq-dice' });
    const playersEl = h('div', { class: 'card cq-players' });
    const handEl = h('div', { class: 'card cq-hand' });
    const logEl = h('div', { class: 'card cq-log' });
    wrap.append(h('div', { class: 'cq-main' }, bar, h('div', { class: 'cq-mapwrap' }, mapBox, zoomEl), diceEl), side);
    side.append(coachEl, playersEl, handEl, h('div', { class: 'card small muted cq-conts' }, contLegend()), logEl);
    view.appendChild(wrap);
    const map = MapView(mapBox, click);
    // zoom: the whole world is too small to tap on a phone, so start zoomed in there and scroll
    let zoom = mapBox.clientWidth < 700 ? 2 : 1;
    function setZoom(z) {
      const box = mapBox, cx = (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth, cy = (box.scrollTop + box.clientHeight / 2) / box.scrollHeight;
      zoom = Math.max(1, Math.min(3, z));
      map.svg.style.width = zoom * 100 + '%';
      box.scrollLeft = cx * box.scrollWidth - box.clientWidth / 2; box.scrollTop = cy * box.scrollHeight - box.clientHeight / 2;
    }
    zoomEl.append(h('button', { 'aria-label': 'Zoom in', onclick: () => setZoom(zoom + 0.5) }, '+'), h('button', { 'aria-label': 'Zoom out', onclick: () => setZoom(zoom - 0.5) }, '−'));
    setZoom(zoom);

    function contLegend() {
      return [h('div', { class: 'cq-sub' }, 'Continent bonuses'), ...Q.CONTINENTS.map(c => h('div', { class: 'cq-cont', 'data-c': c.id }, h('span', null, c.name), h('b', null, '+' + c.bonus)))];
    }
    const me = () => opts.me(s);
    const myTurn = () => s.phase !== 'over' && me() === s.turn;
    const name = i => s.players[i].name;
    const chip = i => h('span', { class: 'cq-dot', style: { background: pcolor(i) } });

    function click(t) {
      if (!myTurn()) return;
      const p = s.turn;
      if (s.phase === 'setup' || s.phase === 'reinforce') {
        if (s.owner[t] !== p) return CW.toast('Place armies on your own territories', 'bad');
        if (!s.pool) return CW.toast('Trade a card set first — you hold 5 or more cards', 'bad');
        const n = amount === 'all' ? s.pool : Math.min(amount, s.pool);
        return act({ type: 'place', t, n });
      }
      if (s.phase === 'attack') {
        if (s.owner[t] === p) {
          if (s.armies[t] < 2) return CW.toast('You need at least 2 armies to attack from there', 'bad');
          const targets = new Set(T[t].adj.filter(u => s.owner[u] !== p));
          if (!targets.size) return CW.toast('No enemies border ' + T[t].name, 'bad');
          sel = { from: t, targets, mode: 'attack' };
        } else if (sel.from != null && sel.targets.has(t)) {
          sel.to = t;
        } else return;
        return render();
      }
      if (s.phase === 'fortify') {
        if (s.owner[t] !== p) return;
        if (sel.from != null && sel.targets && sel.targets.has(t)) { sel.to = t; sel.n = s.armies[sel.from] - 1; return render(); }
        if (s.armies[t] < 2) return CW.toast('Leave at least one army: pick a territory with 2 or more', 'bad');
        const targets = Q.connected(s, t);
        if (!targets.size) return CW.toast('No connected territories to move to', 'bad');
        sel = { from: t, targets, mode: 'fortify' };
        return render();
      }
    }

    let busy = false;
    async function act(a) {
      if (busy) return;
      const p = s.turn, rating = Q.rate(s, p, a);
      busy = true;
      try {
        const next = await opts.send(a, s);
        if (destroyed) return;
        if (rating) {
          labels.push({ p, kind: rating.kind, drop: rating.drop });
          showCoach(rating);
          if (opts.onLabels) opts.onLabels(labels);
        }
        // after a roll that did not decide the fight, keep it selected so you can roll again
        if (!(a.type === 'attack' && next.phase === 'attack' && next.owner[a.to] !== p && next.armies[a.from] > 1)) sel = {};
        update(next);
      } catch (e) {
        CW.toast(e.message, 'bad');
      } finally { busy = false; render(); }
    }

    function showCoach(r) {
      const c = COACH[r.kind];
      let say = r.kind === 'brilliant' ? 'A bold, winning choice!' : r.kind === 'best' ? 'The strongest option here.' :
        r.kind === 'excellent' ? 'Nearly the best option.' : r.kind === 'good' ? 'A solid choice.' : '';
      if (['inaccuracy', 'mistake', 'blunder'].includes(r.kind)) {
        say = r.action === 'attack' && r.win < 35 ? `Only a ${r.win}% chance to win that fight.` : '';
        if (r.bestText) say += (say ? ' ' : '') + `Better: ${r.bestText}.`;
      }
      coachEl.className = 'coach-line ck-' + r.kind;
      coachEl.innerHTML = '';
      coachEl.append(h('b', null, c.sym + ' ' + c.name), ' ', say);
      map.setBadge(r.t != null ? r.t : null, r.kind);
      if (r.kind === 'brilliant') CW.sound.play('unlock');
    }

    /** Takes a new state and animates what happened since the last one (battles, placements). */
    function update(next) {
      const fresh = next.log.filter(e => e.seq > lastSeq);
      lastSeq = next.seq;
      s = next;
      const battles = fresh.filter(e => e.type === 'battle');
      if (battles.length) showDice(battles[battles.length - 1]);
      const shown = fresh.filter(e => e.type === 'battle' || e.type === 'eliminated' || e.type === 'win');
      if (shown.some(e => e.type === 'battle')) CW.sound.play(shown.some(e => e.won) ? 'capture' : 'move');
      if (fresh.some(e => e.type === 'eliminated')) CW.sound.play('check');
      render();
      if (s.phase === 'over' && fresh.some(e => e.type === 'win')) setTimeout(gameOver, 500);
    }
    function showDice(e) {
      const last = e.rolls[e.rolls.length - 1] || [[], []];
      diceEl.innerHTML = '';
      diceEl.append(
        h('span', { class: 'cq-dlabel' }, `${T[e.from].name} → ${T[e.to].name}${e.n > 1 ? ` · ${e.n} rolls` : ''}`),
        h('span', { class: 'cq-dset' }, last[0].map(v => h('span', { class: 'cq-die', style: { background: pcolor(e.p) } }, v))),
        h('span', { class: 'muted' }, 'vs'),
        h('span', { class: 'cq-dset' }, last[1].map(v => h('span', { class: 'cq-die', style: { background: pcolor(e.def) } }, v))),
        h('span', { class: e.won ? 'good' : 'muted' }, e.won ? `Conquered! (−${e.aLoss} / −${e.dLoss})` : `−${e.aLoss} attacker, −${e.dLoss} defender`));
    }

    function render() {
      if (destroyed) return;
      map.paint(s, Object.assign({}, sel, { flash: s.lastAttack && s.phase === 'occupy' ? s.occupy.to : null }));
      renderBar(); renderPlayers(); renderHand(); renderLog();
    }
    function renderBar() {
      bar.innerHTML = '';
      const p = s.turn;
      if (s.phase === 'over') {
        bar.append(h('div', { class: 'cq-phase' }, chip(s.winner), h('b', null, `${name(s.winner)} conquered the world!`)),
          btn('Summary', 'btn-sm btn-primary', gameOver), opts.again ? btn('Play again', 'btn-sm', opts.again) : null);
        return;
      }
      const who = h('div', { class: 'cq-phase' }, chip(p), h('b', null, name(p)));
      if (!myTurn()) {
        const waiting = Q.isBot(s, p) ? 'is thinking…' : opts.mode === 'online' ? 'is playing…' : '';
        bar.append(who, h('span', { class: 'muted' }, ` ${waiting}`), opts.deadline ? opts.deadline() : null);
        return;
      }
      if (opts.mode === 'local' && opts.humans() > 1) who.append(h('span', { class: 'muted' }, ' — your turn'));
      bar.append(who);
      if (s.phase === 'setup' || s.phase === 'reinforce') {
        bar.append(h('span', null, s.phase === 'setup' ? `Setup: place ${s.pool} starting armies` : s.pool ? `Place ${s.pool} armies` : 'Trade a card set to continue'));
        const seg = h('div', { class: 'seg' });
        for (const v of [1, 3, 5, 'all']) seg.appendChild(h('button', { class: amount === v ? 'on' : '', onclick: () => { amount = v; renderBar(); } }, v === 'all' ? 'All' : '+' + v));
        bar.append(seg);
        if (s.phase === 'reinforce' && Q.sets(s, p).length) bar.append(btn('Trade cards', 'btn-sm', () => tradeAuto()));
        if (s.phase === 'setup') bar.append(btn('Auto-place', 'btn-sm', autoPlace));
        bar.append(h('span', { class: 'muted small' }, 'Click your territories'));
      } else if (s.phase === 'attack') {
        if (sel.to != null) {
          const max = Math.min(3, s.armies[sel.from] - 1);
          const dice = sel.dice && sel.dice <= max ? sel.dice : max;
          const seg = h('div', { class: 'seg' });
          for (let d = 1; d <= max; d++) seg.appendChild(h('button', { class: d === dice ? 'on' : '', onclick: () => { sel.dice = d; renderBar(); } }, d + '🎲'));
          const odds = Q.battle(s.armies[sel.from] - 1, s.armies[sel.to]).win;
          bar.append(h('span', null, `${T[sel.from].name} (${s.armies[sel.from]}) → ${T[sel.to].name} (${s.armies[sel.to]})`), seg,
            btn('Roll', 'btn-sm btn-primary', () => act({ type: 'attack', from: sel.from, to: sel.to, dice })),
            btn(`Blitz · ${Math.round(odds * 100)}%`, 'btn-sm', () => act({ type: 'attack', from: sel.from, to: sel.to, blitz: true })),
            btn('Cancel', 'btn-sm', () => { sel = {}; render(); }));
        } else {
          bar.append(h('span', null, sel.from != null ? `Attack from ${T[sel.from].name}: pick a highlighted enemy` : 'Attack: pick one of your territories (2+ armies)'),
            btn('End attacks', 'btn-sm', () => act({ type: 'endAttack' })));
        }
      } else if (s.phase === 'occupy') {
        const o = s.occupy;
        let n = o.max;
        const out = h('b', null, String(n));
        const range = h('input', { type: 'range', min: o.min, max: o.max, value: n, oninput: e => { n = +e.target.value; out.textContent = n; } });
        bar.append(h('span', null, `Move into ${T[o.to].name}:`), range, out, btn('Move', 'btn-sm btn-primary', () => act({ type: 'occupy', n })));
      } else if (s.phase === 'fortify') {
        if (sel.to != null) {
          const max = s.armies[sel.from] - 1;
          let n = Math.min(sel.n || max, max);
          const out = h('b', null, String(n));
          const range = h('input', { type: 'range', min: 1, max, value: n, oninput: e => { n = +e.target.value; out.textContent = n; } });
          bar.append(h('span', null, `${T[sel.from].name} → ${T[sel.to].name}:`), range, out,
            btn('Move & end turn', 'btn-sm btn-primary', () => act({ type: 'fortify', from: sel.from, to: sel.to, n })), btn('Cancel', 'btn-sm', () => { sel = {}; render(); }));
        } else {
          bar.append(h('span', null, sel.from != null ? 'Pick where to move them' : 'Fortify: move armies once between connected territories'),
            btn('End turn', 'btn-sm btn-primary', () => act({ type: 'endTurn' })));
        }
      }
    }
    async function autoPlace() {
      while (myTurn() && s.phase === 'setup') {
        const bot = Q.botAction(Object.assign({}, s, { players: s.players.map((pl, i) => i === s.turn ? Object.assign({}, pl, { bot: 'normal' }) : pl) }));
        await act(bot);
        if (opts.mode === 'online') break; // the server answers with the next state; one batch is enough
      }
    }
    function tradeAuto() {
      const p = s.turn, all = Q.sets(s, p), chosen = [...pendingCards];
      const set = chosen.length === 3 && Q.validSet(chosen.map(i => s.players[p].cards[i])) ? chosen : all[0];
      pendingCards.clear();
      if (set) act({ type: 'trade', cards: set });
    }
    function renderPlayers() {
      playersEl.innerHTML = '';
      playersEl.append(h('div', { class: 'cq-sub' }, `Round ${s.round}`));
      const sh = Q.shares(s);
      s.players.forEach((pl, i) => {
        const terr = s.owner.filter(o => o === i).length, arm = s.armies.reduce((a, x, t) => a + (s.owner[t] === i ? x : 0), 0);
        playersEl.append(h('div', { class: 'cq-pl' + (i === s.turn && s.phase !== 'over' ? ' turn' : '') + (pl.out ? ' out' : '') },
          chip(i), h('span', { class: 'cq-pn' }, pl.name, pl.bot ? h('span', { class: 'muted small' }, ` · ${pl.bot} bot`) : pl.left ? h('span', { class: 'muted small' }, ' · left (bot plays)') : null, i === me() ? h('span', { class: 'muted small' }, ' · you') : null),
          pl.out ? h('span', { class: 'muted small' }, 'out') : h('span', { class: 'cq-ps' }, `${terr}🏳 ${arm}⚔ ${pl.cards.length}🃏 +${Q.income(s, i)}`),
          h('div', { class: 'cq-strength', style: { width: (pl.out ? 0 : sh[i]) + '%', background: pcolor(i) } })));
      });
      CW.$$('.cq-cont', side).forEach(el => {
        const c = Q.CONTINENTS.find(x => x.id === el.dataset.c);
        const o = c.members.every(t => s.owner[t] === s.owner[c.members[0]]) ? s.owner[c.members[0]] : null;
        el.style.color = o == null ? '' : pcolor(o);
      });
    }
    function renderHand() {
      const m = me();
      handEl.innerHTML = '';
      if (m < 0 || !s.players[m]) { handEl.classList.add('hidden'); return; }
      handEl.classList.remove('hidden');
      const hand = s.players[m].cards;
      handEl.append(h('div', { class: 'cq-sub' }, `Your cards (${hand.length})`, h('span', { class: 'muted small' }, ` · next set: +${Q.tradeValue(s.trades)}`)));
      if (!hand.length) handEl.append(h('div', { class: 'muted small' }, 'Conquer a territory during your turn to earn a card.'));
      const icons = { infantry: '🪖', cavalry: '🐎', artillery: '💣', wild: '⭐' };
      const row = h('div', { class: 'cq-cards' });
      hand.forEach((c, i) => {
        if (!c) return;
        row.append(h('button', {
          class: 'cq-card' + (pendingCards.has(i) ? ' on' : ''), title: c.t >= 0 ? T[c.t].name : 'Wild',
          onclick: () => { if (pendingCards.has(i)) pendingCards.delete(i); else if (pendingCards.size < 3) pendingCards.add(i); renderHand(); },
        }, h('span', null, icons[c.sym]), h('small', null, c.t >= 0 ? T[c.t].name : 'Wild')));
      });
      handEl.append(row);
      if (myTurn() && s.phase === 'reinforce' && hand.length >= 3)
        handEl.append(btn(pendingCards.size === 3 ? 'Trade selected' : 'Trade best set', 'btn-sm btn-primary', tradeAuto, { disabled: Q.sets(s, m).length ? null : true }));
    }
    function renderLog() {
      logEl.innerHTML = '';
      logEl.append(h('div', { class: 'cq-sub' }, 'Battle log'));
      const lines = s.log.slice(-14).reverse().map(e => {
        const who = e.p != null && s.players[e.p] ? s.players[e.p].name : '';
        switch (e.type) {
          case 'turn': return `— ${e.p === me() ? 'Your' : who + "'s"} turn: +${e.income} armies`;
          case 'battle': return `${who}: ${T[e.from].name} → ${T[e.to].name}, ${e.won ? 'conquered' : `−${e.aLoss}/−${e.dLoss}`}`;
          case 'trade': return `${who} traded cards for +${e.value}`;
          case 'eliminated': return `☠ ${who} was eliminated by ${s.players[e.by].name}`;
          case 'fortify': return `${who} moved ${e.n} to ${T[e.to].name}`;
          case 'resign': return `${who} left the game`;
          case 'win': return `🏆 ${who} wins!`;
          default: return null;
        }
      }).filter(Boolean);
      for (const l of lines) logEl.append(h('div', { class: 'small' }, l));
    }
    function gameOver() {
      const m = me() >= 0 ? me() : opts.humans && opts.humanList ? opts.humanList()[0] : 0;
      const mine = labels.filter(l => l.p === m);
      const counts = {};
      mine.forEach(l => { counts[l.kind] = (counts[l.kind] || 0) + 1; });
      const acc = Q.accuracy(mine.map(l => l.drop));
      const won = s.winner === m;
      if (won) CW.sound.play('unlock'); else CW.sound.play('end');
      CW.modal({
        title: won ? '🏆 You conquered the world!' : `${name(s.winner)} wins`,
        body: h('div', null,
          h('p', null, `Game over after ${s.round} rounds.`),
          acc != null ? h('div', { class: 'coach-summary' }, h('div', { class: 'sum-acc' }, h('div', { class: 'muted small' }, 'Your accuracy'), h('div', { class: 'big-stat' }, acc + '%')),
            h('div', { class: 'sum-counts' }, Q.KINDS.filter(k => counts[k]).map(k => h('span', { class: 'sum-chip ck-' + k }, h('b', null, COACH[k].sym), ' ', String(counts[k]), ' ', counts[k] > 1 ? COACH[k].plural : COACH[k].name)))) : null),
        actions: [{ label: 'Close' }].concat(opts.again ? [{ label: 'Play again', cls: 'btn-primary', onClick: opts.again }] : []),
      });
    }

    render();
    return {
      get state() { return s; },
      update(next) { if (next.seq !== s.seq) update(next); else { s = next; render(); } },
      destroy() { destroyed = true; },
      render, renderBar: () => { if (!destroyed && !busy) renderBar(); },
    };
  }

  // ------------------------------------------------------------------ local games (vs bots / pass & play)
  function saveLocal(state, labels) { CW.LS.set(LS_KEY, { state, labels, at: Date.now() }); }
  function startLocal(players) {
    const state = Q.newGame(players);
    saveLocal(state, []);
    CW.go('#/conquest/play?t=' + Date.now());
  }
  CW.route('conquest', (view, parts, q) => {
    if (parts[0] === 'play') return localGame(view);
    if (parts[0] === 'room' && parts[1]) return roomPage(view, parts[1].toUpperCase());
    return lobby(view, q);
  });

  function localGame(view) {
    const saved = CW.LS.get(LS_KEY);
    if (!saved || !saved.state) { CW.go('#/conquest'); return; }
    const humanIdx = () => saved.state.players.map((p, i) => (p.bot ? -1 : i)).filter(i => i >= 0);
    let timer = null, gv = null;
    const labels = saved.labels || [];
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🌍 World Conquest'), h('p', { class: 'muted' }, humanIdx().length > 1 ? 'Pass & play' : 'Vs bots')),
      h('div', { class: 'btn-row' }, btn('Rules', 'btn-sm', rulesModal), btn('Quit', 'btn-sm', async () => { if (await CW.confirm('Quit this game?', 'The game will be deleted.', 'Quit', 'btn-danger')) { CW.LS.del(LS_KEY); CW.go('#/conquest'); } }))));
    gv = GameView(view, saved.state, {
      mode: 'local', labels,
      me: s => (s.players[s.turn] && !Q.isBot(s, s.turn) ? s.turn : humanIdx().length === 1 ? humanIdx()[0] : -1),
      humans: () => humanIdx().length, humanList: humanIdx,
      send: async a => { const next = Q.apply(gv.state, gv.state.turn, a); saveLocal(next, labels); schedule(); return next; },
      again: () => { const st = gv.state; startLocal(st.players.map(p => ({ name: p.name, bot: p.bot }))); },
    });
    // bots move one action at a time so you can follow them on the map
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const s = gv.state;
        if (s.phase === 'over' || !Q.isBot(s, s.turn)) return;
        const a = Q.botAction(s);
        const next = Q.apply(s, s.turn, a);
        saveLocal(next, labels);
        gv.update(next);
        schedule();
      }, gv.state.phase === 'setup' ? 60 : gv.state.phase === 'attack' || gv.state.phase === 'occupy' ? 380 : 220);
    }
    schedule();
    return () => { clearTimeout(timer); gv.destroy(); };
  }

  function rulesModal() {
    CW.modal({
      title: 'How to play World Conquest',
      body: h('div', { class: 'cq-rules' },
        h('p', null, 'Conquer all 53 territories to win. Territories are dealt out at random and everyone places their starting armies.'),
        h('p', null, h('b', null, '1. Reinforce. '), 'Get armies equal to your territories ÷ 3 (at least 3), plus a bonus for every whole continent you hold. Trade 3 cards (three of a kind, one of each, or any with a wild) for 4, 6, 8, 10, 12, 15, then 5 more each time. Holding 5+ cards, you must trade.'),
        h('p', null, h('b', null, '2. Attack. '), 'From a territory with 2+ armies, attack a bordering enemy. You roll up to 3 dice, the defender up to 2. Highest dice are compared in pairs; ties go to the defender. Win the territory and move in at least as many armies as dice you rolled. Dashed lines are sea routes.'),
        h('p', null, h('b', null, '3. Fortify. '), 'Once per turn, move armies between two of your territories that are connected through your own land.'),
        h('p', null, 'Conquer at least one territory in a turn to earn a card. Knock a player out and you take their cards.'),
        h('p', { class: 'muted small' }, 'Your choices are rated like chess moves — Brilliant, Best, Excellent, Good, Inaccuracy, Mistake or Blunder — by comparing them with the strongest option the computer finds.')),
      actions: [{ label: 'Got it', cls: 'btn-primary' }],
    });
  }

  // ------------------------------------------------------------------ lobby
  function lobby(view, q) {
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🌍 World Conquest'), h('p', { class: 'muted' }, 'Command armies, take continents and conquer the world. Play bots, friends on one device, or people online.')),
      btn('📖 Rules', 'btn-sm', rulesModal)));
    const saved = CW.LS.get(LS_KEY);
    if (saved && saved.state && saved.state.phase !== 'over')
      view.appendChild(h('div', { class: 'banner', style: { marginBottom: '14px' } }, h('b', null, 'You have a game in progress. '), btn('Resume', 'btn-sm btn-primary', () => CW.go('#/conquest/play'))));
    const grid = h('div', { class: 'grid grid-2' });
    view.appendChild(grid);
    const me = store.profile.username || 'You';

    // vs bots
    let nBots = 3, level = 'normal';
    const botsSeg = h('div', { class: 'seg' }), lvSeg = h('div', { class: 'seg' });
    const paintSeg = () => {
      botsSeg.innerHTML = ''; lvSeg.innerHTML = '';
      for (let n = 1; n <= 5; n++) botsSeg.append(h('button', { class: n === nBots ? 'on' : '', onclick: () => { nBots = n; paintSeg(); } }, String(n)));
      for (const l of ['easy', 'normal', 'hard']) lvSeg.append(h('button', { class: l === level ? 'on' : '', onclick: () => { level = l; paintSeg(); } }, l[0].toUpperCase() + l.slice(1)));
    };
    paintSeg();
    const botNames = ['Atlas', 'Boudica', 'Cyrus', 'Dido', 'Ezana', 'Fenna'];
    grid.append(h('div', { class: 'card' }, h('h3', null, '🤖 Vs bots'),
      h('label', { class: 'field' }, h('span', null, 'Opponents'), botsSeg), h('label', { class: 'field' }, h('span', null, 'Difficulty'), lvSeg),
      btn('Start game', 'btn-primary', () => startLocal([{ name: me }].concat(botNames.slice(0, nBots).map(n => ({ name: n, bot: level })))))));

    // pass & play
    const seats = [{ name: 'Player 1', bot: false }, { name: 'Player 2', bot: false }];
    const seatBox = h('div');
    const paintSeats = () => {
      seatBox.innerHTML = '';
      seats.forEach((st, i) => {
        const nameIn = h('input', { value: st.name, maxlength: 16, oninput: e => { st.name = e.target.value; } });
        const kind = h('select', { onchange: e => { st.bot = e.target.value === 'human' ? false : e.target.value; } },
          ['human', 'easy', 'normal', 'hard'].map(v => h('option', { value: v, selected: (st.bot || 'human') === v ? true : null }, v === 'human' ? 'Human' : v[0].toUpperCase() + v.slice(1) + ' bot')));
        seatBox.append(h('div', { class: 'cq-seat' }, h('span', { class: 'cq-dot', style: { background: pcolor(i) } }), nameIn, kind,
          seats.length > 2 ? h('button', { class: 'x-btn', 'aria-label': 'Remove seat', onclick: () => { seats.splice(i, 1); paintSeats(); } }, '×') : null));
      });
    };
    paintSeats();
    grid.append(h('div', { class: 'card' }, h('h3', null, '👥 Pass & play'), h('p', { class: 'muted small' }, 'Take turns on this device. Mix in bots if you like.'), seatBox,
      h('div', { class: 'btn-row' }, btn('+ Seat', 'btn-sm', () => { if (seats.length < 6) { seats.push({ name: 'Player ' + (seats.length + 1), bot: false }); paintSeats(); } }),
        btn('Start', 'btn-primary', () => startLocal(seats.map((st, i) => ({ name: (st.name || '').trim().slice(0, 16) || Q.COLORS[i].name, bot: st.bot })))))));

    // online
    let max = 4, fill = 'normal';
    const maxSeg = h('div', { class: 'seg' }), fillSel = h('select', { onchange: e => { fill = e.target.value; } },
      [['', 'Wait for people'], ['easy', 'Fill with easy bots'], ['normal', 'Fill with normal bots'], ['hard', 'Fill with hard bots']].map(([v, l]) => h('option', { value: v, selected: v === fill ? true : null }, l)));
    const paintMax = () => { maxSeg.innerHTML = ''; for (let n = 2; n <= 6; n++) maxSeg.append(h('button', { class: n === max ? 'on' : '', onclick: () => { max = n; paintMax(); } }, String(n))); };
    paintMax();
    const codeIn = h('input', { placeholder: 'Room code', maxlength: 6, style: { textTransform: 'uppercase' } });
    const openList = h('div', { class: 'cq-open' }, h('div', { class: 'muted small' }, 'Loading open rooms…'));
    grid.append(h('div', { class: 'card' }, h('h3', null, '🌐 Online'),
      h('label', { class: 'field' }, h('span', null, 'Players'), maxSeg), h('label', { class: 'field' }, h('span', null, 'Empty seats'), fillSel),
      btn('Create room', 'btn-primary', async () => {
        try { await CW.online.ensure(); const d = await CW.api.req('/api/conquest/create', { token: CW.online.token, body: { max, bots: fill || null } }); CW.go('#/conquest/room/' + d.code); }
        catch (e) { CW.toast(e.message, 'bad'); }
      }),
      h('div', { class: 'row', style: { marginTop: '12px', gap: '8px' } }, codeIn, btn('Join', '', () => { const c = codeIn.value.trim().toUpperCase(); if (c) CW.go('#/conquest/room/' + c); })),
      h('div', { class: 'cq-sub', style: { marginTop: '12px' } }, 'Open rooms'), openList));
    (async () => {
      try {
        await CW.online.ensure();
        const d = await CW.api.req('/api/conquest/open', { token: CW.online.token });
        openList.innerHTML = '';
        if (!d.rooms.length) openList.append(h('div', { class: 'muted small' }, 'No open rooms right now — create one!'));
        for (const r of d.rooms) openList.append(h('a', { class: 'cq-room', href: '#/conquest/room/' + r.code }, h('b', null, r.host), h('span', { class: 'muted small' }, ` ${r.seats}/${r.max} players`), h('span', { class: 'badge' }, 'Join')));
      } catch (e) { openList.innerHTML = ''; openList.append(h('div', { class: 'muted small' }, e.message)); }
    })();
  }

  // ------------------------------------------------------------------ online room
  function roomPage(view, code) {
    let alive = true, gv = null, room = null, timer = null, joinTried = false;
    const head = h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🌍 World Conquest'), h('p', { class: 'muted' }, 'Room ' + code)),
      h('div', { class: 'btn-row' }, btn('Rules', 'btn-sm', rulesModal), btn('Leave', 'btn-sm', leave)));
    const body = h('div');
    view.append(head, body);
    const req = (path, b) => CW.api.req(path, { token: CW.online.token, body: b });
    const labels = [];
    async function poll() {
      if (!alive) return;
      try {
        if (!CW.online.token) await CW.online.ensure();
        let d = await req(`/api/conquest/room/${code}${gv ? '?seq=' + gv.state.seq : ''}`);
        if (d.room.me < 0 && d.room.status === 'waiting' && !joinTried) { joinTried = true; d = await req('/api/conquest/join', { code }); }
        show(d);
      } catch (e) {
        if (e.status === 404) { body.innerHTML = ''; body.append(h('div', { class: 'card' }, 'This room does not exist or has closed. ', h('a', { href: '#/conquest' }, 'Back to the lobby'))); return; }
        CW.toast(e.message, 'bad');
      }
      timer = setTimeout(poll, room && room.status === 'playing' ? 1500 : 2500);
    }
    function show(d) {
      room = d.room;
      if (room.status === 'waiting') return waiting();
      if (!d.state) return; // unchanged since our last poll
      if (!gv) {
        body.innerHTML = '';
        gv = GameView(body, d.state, {
          mode: 'online', labels,
          me: () => room.me,
          send: async a => { const r = await req('/api/conquest/act', { code, action: a, seq: gv.state.seq }); room = r.room; return r.state; },
          deadline: () => room.deadline ? h('span', { class: 'muted small' }, ` · ${Math.max(0, Math.round((room.deadline - Date.now()) / 1000))}s left`) : null,
        });
      } else gv.update(d.state);
    }
    function waiting() {
      body.innerHTML = '';
      const link = location.origin + location.pathname + '#/conquest/room/' + code;
      const isHost = room.me === 0;
      body.append(h('div', { class: 'card cq-waiting' },
        h('h3', null, `Waiting for players (${room.seats.length}/${room.max})`),
        room.seats.map((st, i) => h('div', { class: 'cq-pl' }, h('span', { class: 'cq-dot', style: { background: pcolor(i) } }), h('span', null, st.name, i === 0 ? h('span', { class: 'muted small' }, ' · host') : null, i === room.me ? h('span', { class: 'muted small' }, ' · you') : null))),
        room.bots ? h('p', { class: 'muted small' }, `Empty seats will be filled with ${room.bots} bots when the game starts.`) : null,
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, h('code', { class: 'cq-code' }, code),
          btn('Copy invite link', 'btn-sm', () => CW.copy(link)), btn('Share', 'btn-sm', () => CW.share(link, 'Join my World Conquest game'))),
        isHost ? btn(room.seats.length + (room.bots ? room.max - room.seats.length : 0) >= 2 ? 'Start game' : 'Need 2+ players', 'btn-primary', async () => {
          try { show(await req('/api/conquest/start', { code })); } catch (e) { CW.toast(e.message, 'bad'); }
        }, { disabled: room.seats.length + (room.bots ? room.max - room.seats.length : 0) >= 2 ? null : true, style: { marginTop: '12px' } })
          : h('p', { class: 'muted' }, room.me >= 0 ? 'Waiting for the host to start…' : 'This room is full.')));
    }
    async function leave() {
      if (room && room.status === 'playing' && room.me >= 0 && gv && gv.state.phase !== 'over' && !(await CW.confirm('Leave the game?', 'A bot will take over your armies.', 'Leave', 'btn-danger'))) return;
      try { if (room && room.me >= 0) await req('/api/conquest/leave', { code }); } catch (e) { /* leaving anyway */ }
      CW.go('#/conquest');
    }
    poll();
    const tick = setInterval(() => { if (gv && room && room.deadline && room.status === 'playing') gv.renderBar(); }, 1000); // turn countdown
    return () => { alive = false; clearTimeout(timer); clearInterval(tick); if (gv) gv.destroy(); };
  }

  CW.conquest = { geometry, GameView };
})();
