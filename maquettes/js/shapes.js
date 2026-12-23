'use strict';
/* ============================================================
   Maquettes : formes libres (courbes de Bézier), reprises de Mockup Studio
   Un « path » garde ses points en coordonnées 0..1 : { x, y, ix, iy, ox, oy } (ancre, poignée entrante, poignée sortante)
   ============================================================ */
const Shapes = (() => {
  const K = 0.5523;
  const node = (x, y) => ({ x, y, ix: x, iy: y, ox: x, oy: y });

  /** Lisse une suite de points. sharp[i] = coin anguleux. */
  function chain(points, closed = true, sharp = [], tension = 1) {
    const n = points.length;
    return points.map((p, i) => {
      const nd = node(p[0], p[1]);
      if (sharp[i]) return nd;
      const prev = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
      const next = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
      const tx = ((next[0] - prev[0]) / 6) * tension, ty = ((next[1] - prev[1]) / 6) * tension;
      nd.ix = p[0] - tx; nd.iy = p[1] - ty; nd.ox = p[0] + tx; nd.oy = p[1] + ty;
      return nd;
    });
  }
  function rectNodes(w, h, r) {
    if (!r) return [node(0, 0), node(1, 0), node(1, 1), node(0, 1)];
    const rx = Math.min(r / w, 0.5), ry = Math.min(r / h, 0.5), kx = rx * K, ky = ry * K;
    const n = (x, y, ix, iy, ox, oy) => ({ x, y, ix, iy, ox, oy });
    return [
      n(rx, 0, rx - kx, 0, rx, 0), n(1 - rx, 0, 1 - rx, 0, 1 - rx + kx, 0),
      n(1, ry, 1, ry - ky, 1, ry), n(1, 1 - ry, 1, 1 - ry, 1, 1 - ry + ky),
      n(1 - rx, 1, 1 - rx + kx, 1, 1 - rx, 1), n(rx, 1, rx, 1, rx - kx, 1),
      n(0, 1 - ry, 0, 1 - ry + ky, 0, 1 - ry), n(0, ry, 0, ry, 0, ry - ky),
    ];
  }
  function ellipseNodes() {
    const k = K / 2;
    return [
      { x: 0.5, y: 0, ix: 0.5 - k, iy: 0, ox: 0.5 + k, oy: 0 },
      { x: 1, y: 0.5, ix: 1, iy: 0.5 - k, ox: 1, oy: 0.5 + k },
      { x: 0.5, y: 1, ix: 0.5 + k, iy: 1, ox: 0.5 - k, oy: 1 },
      { x: 0, y: 0.5, ix: 0, iy: 0.5 + k, ox: 0, oy: 0.5 - k },
    ];
  }
  /** Rectangle ou rond → forme libre que l'on peut déformer point par point. */
  function convertToPath(el) {
    if (el.type === 'path') return el;
    el.nodes = el.type === 'ellipse' ? ellipseNodes() : rectNodes(el.w, el.h, el.radius || 0);
    el.closed = true;
    el.type = 'path';
    delete el.radius;
    return el;
  }
  function segs(nodes, closed) {
    const out = [], n = nodes.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) out.push([nodes[i], nodes[(i + 1) % n]]);
    return out;
  }
  function path2D(el, w = el.w, h = el.h) {
    const p = new Path2D(), ns = el.nodes;
    if (!ns || !ns.length) return p;
    p.moveTo(ns[0].x * w, ns[0].y * h);
    segs(ns, el.closed !== false).forEach(([a, b]) => p.bezierCurveTo(a.ox * w, a.oy * h, b.ix * w, b.iy * h, b.x * w, b.y * h));
    if (el.closed !== false) p.closePath();
    return p;
  }
  function bez(a, b, t) {
    const u = 1 - t;
    return {
      x: u * u * u * a.x + 3 * u * u * t * a.ox + 3 * u * t * t * b.ix + t * t * t * b.x,
      y: u * u * u * a.y + 3 * u * u * t * a.oy + 3 * u * t * t * b.iy + t * t * t * b.y,
    };
  }
  function curveBounds(nodes, closed = true) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    segs(nodes, closed).forEach(([a, b]) => { for (let i = 0; i <= 16; i++) { const p = bez(a, b, i / 16); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } });
    if (nodes.length === 1) { x0 = x1 = nodes[0].x; y0 = y1 = nodes[0].y; }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /** Ramène les points dans la boîte 0..1 et ajuste la taille de l'élément (rotation comprise). */
  function normalize(el) {
    const b = curveBounds(el.nodes, el.closed !== false);
    if (b.w < 1e-4 || b.h < 1e-4) return;
    if (Math.abs(b.x) < 1e-4 && Math.abs(b.y) < 1e-4 && Math.abs(b.w - 1) < 1e-4 && Math.abs(b.h - 1) < 1e-4) return;
    const c0 = { x: el.x + el.w / 2, y: el.y + el.h / 2 }, nw = b.w * el.w, nh = b.h * el.h;
    const lcx = (b.x + b.w / 2) * el.w - el.w / 2, lcy = (b.y + b.h / 2) * el.h - el.h / 2;
    const a = (el.rotation || 0) * Math.PI / 180;
    const cx = c0.x + lcx * Math.cos(a) - lcy * Math.sin(a), cy = c0.y + lcx * Math.sin(a) + lcy * Math.cos(a);
    el.nodes.forEach(n => {
      ['x', 'ix', 'ox'].forEach(k => { n[k] = (n[k] - b.x) / b.w; });
      ['y', 'iy', 'oy'].forEach(k => { n[k] = (n[k] - b.y) / b.h; });
    });
    el.w = nw; el.h = nh; el.x = cx - nw / 2; el.y = cy - nh / 2;
  }
  /** Coupe le segment i en deux au paramètre t : ajoute un point. */
  function splitSegment(nodes, i, t = 0.5, closed = true) {
    const n = nodes.length, a = nodes[i], b = nodes[(i + 1) % n];
    if (!closed && i >= n - 1) return nodes;
    const L = (p, q) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    const p0 = { x: a.x, y: a.y }, p1 = { x: a.ox, y: a.oy }, p2 = { x: b.ix, y: b.iy }, p3 = { x: b.x, y: b.y };
    const q0 = L(p0, p1), q1 = L(p1, p2), q2 = L(p2, p3), r0 = L(q0, q1), r1 = L(q1, q2), s = L(r0, r1);
    a.ox = q0.x; a.oy = q0.y; b.ix = q2.x; b.iy = q2.y;
    nodes.splice(i + 1, 0, { x: s.x, y: s.y, ix: r0.x, iy: r0.y, ox: r1.x, oy: r1.y });
    return nodes;
  }
  /** Trait à main levée : enlève les points inutiles (Douglas-Peucker). */
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop(), a = pts[i], b = pts[j], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
      let far = -1, dm = tol;
      for (let k = i + 1; k < j; k++) {
        const t = l ? clamp(((pts[k].x - a.x) * dx + (pts[k].y - a.y) * dy) / l, 0, 1) : 0, d = Math.hypot(pts[k].x - a.x - t * dx, pts[k].y - a.y - t * dy);
        if (d > dm) { dm = d; far = k; }
      }
      if (far > 0) { keep[far] = true; stack.push([i, far], [far, j]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  /** Trait (points du plan) → élément « path » ouvert et lissé. */
  function fromStroke(pts, tol, over) {
    const s = simplify(pts, tol);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    s.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    const el = makeElement('path', Object.assign({ x: x0, y: y0, w, h, closed: false, fillMode: 'stroke', nodes: chain(s.map(p => [(p.x - x0) / w, (p.y - y0) / h]), false) }, over));
    normalize(el);
    return el;
  }

  return { chain, rectNodes, ellipseNodes, convertToPath, path2D, bez, curveBounds, normalize, splitSegment, fromStroke, segs };
})();
