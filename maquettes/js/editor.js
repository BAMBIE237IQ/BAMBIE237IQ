'use strict';
/* ============================================================
   Maquettes : le plan de travail
   Caméra, sélection, déplacement, taille, rotation, guides, écrans, liaisons, dessin à main levée, texte,
   presse-papiers, glisser-déposer. Base reprise de Mockup Studio ; écrans façon Figma et gestes du doigt ajoutés.
   ============================================================ */
const Ed = (() => {
  const E = {
    cv: null, ctx: null, dpr: 1, W: 0, H: 0, tool: 'select', sel: [], drag: null, guides: [], hoverId: null, alt: false,
    space: false, dirty: true, clip: null, clipMark: null, pastes: 0, editingId: null, connTo: null, dropTo: null,
    measure: null, nodeId: null, nodeSel: null, anim: null, screen: ['iPhone 15, 16', 393, 852],
  };
  const COARSE = matchMedia('(pointer: coarse)').matches;
  const BLUE = '#2F80FF', RED = '#E51C2C', LAB = 22;            // LAB : hauteur du nom au-dessus d'un écran
  const fingers = new Map();
  let lastTap = null, hold = null;

  /* ---------------- Caméra ---------------- */
  const page = () => Store.page();
  const els = () => page().elements;
  const byId = id => els().find(e => e.id === id);
  const selected = () => (Store.project ? E.sel.map(byId).filter(Boolean) : []);
  function view() {
    const id = Store.project.activePageId, vs = Store.views;
    if (!vs[id]) { vs[id] = { x: E.W / 2, y: E.H / 2, zoom: 1 }; fitView(true); }
    return vs[id];
  }
  const toWorld = (sx, sy) => { const v = view(); return { x: (sx - v.x) / v.zoom, y: (sy - v.y) / v.zoom }; };
  const toScreen = (wx, wy) => { const v = view(); return { x: wx * v.zoom + v.x, y: wy * v.zoom + v.y }; };
  const ZMIN = 0.006;                                                    // une très grande carte doit tenir en entier sur un téléphone
  function moved() { E.dirty = true; UI.updateZoom(view().zoom); if (E.editingId) placeEditor(); }
  function zoomAt(sx, sy, factor) {
    E.anim = null;
    const v = view(), z = clamp(v.zoom * factor, ZMIN, 16);
    v.x = sx - (sx - v.x) * (z / v.zoom); v.y = sy - (sy - v.y) * (z / v.zoom); v.zoom = z;
    moved();
  }
  const setZoom = z => zoomAt(E.W / 2, E.H / 2, z / view().zoom);
  /** Caméra qui montre une boîte du plan ; read = lecture d'un écran long : pleine largeur, en partant du haut. */
  function aim(b, { read = false, max = 2 } = {}) {
    if (!b || !E.W) return { x: E.W / 2, y: E.H / 2, zoom: 1 };
    const px = E.W < 640 ? 16 : 56, py = E.W < 640 ? 44 : 64, w = Math.max(b.w, 1), h = Math.max(b.h, 1);
    let z = clamp(Math.min((E.W - px * 2) / w, (E.H - py * 2) / h), ZMIN, max);
    if (read && h / w > (E.H - py) / (E.W - px * 2) * 1.05) {
      const zr = clamp(Math.min((E.W - px * 2) / w, E.W < 640 ? 3 : 1), ZMIN, max);
      if (zr > z * 1.15) { z = zr; return { zoom: z, x: E.W / 2 - (b.x + b.w / 2) * z, y: py - b.y * z }; }
    }
    return { zoom: z, x: E.W / 2 - (b.x + b.w / 2) * z, y: E.H / 2 - (b.y + b.h / 2) * z };
  }
  function goto(to, silent) {
    const id = Store.project.activePageId, v = Store.views[id];
    if (silent || matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(v, to); E.anim = null; if (!silent) moved(); E.dirty = true; return; }
    E.anim = { t0: performance.now(), ms: 260, from: { ...v }, to, page: id };
    E.dirty = true;
  }
  function fitView(silent) {
    const id = Store.project.activePageId;
    if (!Store.views[id]) Store.views[id] = { x: 0, y: 0, zoom: 1 };
    goto(aim(R.pageBounds(page()), { max: 1 }), silent);
  }
  function zoomTo(el, opt) { if (el) goto(aim(R.bounds(el, page()), { read: el.type === 'frame', ...opt })); }
  function zoomSel() { const s = selected(); if (s.length) goto(aim(R.unionBounds(s.map(e => R.bounds(e, page()))), { read: s.length === 1 && s[0].type === 'frame' })); else fitView(); }
  function step() {
    const a = E.anim; if (!a) return;
    if (a.page !== Store.project.activePageId) { E.anim = null; return; }
    const v = Store.views[a.page];
    if (a.kind === 'glide') {
      v.x += a.vx * 16; v.y += a.vy * 16; a.vx *= 0.93; a.vy *= 0.93;
      if (Math.hypot(a.vx, a.vy) < 0.02) E.anim = null;
    } else {
      const t = Math.min(1, (performance.now() - a.t0) / a.ms), k = 1 - Math.pow(1 - t, 3);
      // on garde fixe le centre de l'image pendant le zoom : le mouvement reste lisible
      v.zoom = a.from.zoom * Math.pow(a.to.zoom / a.from.zoom, k);
      const cw = p => ({ x: (E.W / 2 - p.x) / p.zoom, y: (E.H / 2 - p.y) / p.zoom }), c0 = cw(a.from), c1 = cw(a.to);
      const q = Math.abs(a.to.zoom - a.from.zoom) < 1e-6 ? k : (1 / a.from.zoom - 1 / v.zoom) / (1 / a.from.zoom - 1 / a.to.zoom);
      v.x = E.W / 2 - (c0.x + (c1.x - c0.x) * q) * v.zoom; v.y = E.H / 2 - (c0.y + (c1.y - c0.y) * q) * v.zoom;
      if (t >= 1) { Object.assign(v, a.to); E.anim = null; }
    }
    moved();
  }

  /* ---------------- Sélection ---------------- */
  function setSel(ids) { E.sel = [...new Set(ids)].filter(id => byId(id)); E.dirty = true; UI.selectionChanged(); }
  function validateSel() { E.sel = E.sel.filter(id => byId(id)); if (E.nodeId && !byId(E.nodeId)) E.nodeId = null; E.dirty = true; }
  function pick(w, o = {}) {
    const tol = (o.touch ? 12 : 6) / view().zoom, list = els();
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i];
      if (el.hidden || (o.exclude && o.exclude.includes(el.id)) || (o.noConn && el.type === 'connector') || (o.only && !o.only(el))) continue;
      if (el.locked && !o.locked && el.type !== 'frame') continue;       // un écran verrouillé se choisit mais ne bouge pas
      if (el.section) continue;                                          // une zone se prend par son nom
      if (R.hit(el, w.x, w.y, R.holds(el) ? 0 : tol, page())) return el;
    }
    return null;
  }
  /** Nom d'écran sous le pointeur. */
  function labelAt(s) {
    const list = els(), z = view().zoom;
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i];
      if (el.type !== 'frame' || el.hidden) continue;
      const p = toScreen(el.x, el.y), w = labelRoom(el, z), big = el.section ? 30 : LAB;
      if (!w) continue;
      if (s.x >= p.x - 2 && s.x <= p.x + Math.min(w, labelWidth(el) + 16) && s.y >= p.y - big - 4 && s.y <= p.y + 2) return el;
    }
    return null;
  }
  /** Largeur (à l'écran) qu'un nom peut occuper. 0 = pas de nom : de très loin, seuls les noms des zones restent lisibles. */
  function labelRoom(el, z) {
    const w = el.w * z;
    if (!el.section) return w >= 64 || E.sel.includes(el.id) || E.hoverId === el.id ? Math.max(w, E.sel.includes(el.id) || E.hoverId === el.id ? 160 : 0) : 0;
    if (w < 24) return 0;
    let room = 900;                                                      // une zone étroite garde son nom entier tant que la zone d'à côté n'est pas gênée
    els().forEach(o => { if (o !== el && o.type === 'frame' && o.section && !o.hidden && o.x > el.x && Math.abs(o.y - el.y) * z < 30) room = Math.min(room, (o.x - el.x) * z - 12); });
    return Math.max(w, room);
  }
  const labelFont = el => (el.section ? (view().zoom < 0.028 ? '700 13px ' : '700 16px ') : '600 12px ') + R.fontCss(FONT);
  function labelWidth(el) { E.ctx.save(); E.ctx.setTransform(1, 0, 0, 1, 0, 0); E.ctx.font = labelFont(el); const w = E.ctx.measureText(elName(el)).width; E.ctx.restore(); return w; }

  /* ---------------- Démarrage ---------------- */
  function init(canvas) {
    E.cv = canvas; E.ctx = canvas.getContext('2d');
    Assets.onLoad = () => { E.dirty = true; UI.imagesChanged(); };
    new ResizeObserver(resize).observe(canvas.parentElement);
    canvas.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });      // pas de clic fantôme, de loupe ni de sélection de texte
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('dblclick', e => { if (e.pointerType !== 'touch' && !COARSE) onDouble(localPt(e)); });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', e => { e.preventDefault(); if (!fingers.size || e.pointerType === 'mouse') context(localPt(e), e.clientX, e.clientY); });
    canvas.addEventListener('pointerleave', () => { if (!E.drag && E.hoverId) { E.hoverId = null; E.dirty = true; } });
    ['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault()));    // Safari : pas de zoom de la page
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', e => { if (e.code === 'Space') { E.space = false; cursor(); } if (e.key === 'Alt') { E.alt = false; E.dirty = true; } });
    window.addEventListener('blur', () => { E.space = false; E.alt = false; });
    document.addEventListener('paste', onPaste);
    const copy = cut => e => { if (!Store.project || typing(e.target) || !E.sel.length) return; copySel(true); e.preventDefault(); e.clipboardData.setData('text/plain', E.clipMark); if (cut) deleteSel(); };
    document.addEventListener('copy', copy(false));
    document.addEventListener('cut', copy(true));
    initDrop(canvas.parentElement);
    initTextEditor();
    resize();
    requestAnimationFrame(frame);
  }
  function resize() {
    const r = E.cv.parentElement.getBoundingClientRect(), oldW = E.W, oldH = E.H;
    if (!r.width || !r.height) return;
    E.dpr = Math.min(3, window.devicePixelRatio || 1);
    E.W = Math.max(1, r.width); E.H = Math.max(1, r.height);
    E.cv.width = Math.round(E.W * E.dpr); E.cv.height = Math.round(E.H * E.dpr);
    if (Store.project && oldW > 1) { const v = Store.views[Store.project.activePageId]; if (v) { v.x += (E.W - oldW) / 2; v.y += (E.H - oldH) / 2; } }
    E.dirty = true;
    if (Store.project) draw();
  }

  /* ---------------- Dessin ---------------- */
  function frame() {
    if (Store.project && E.W > 1) { if (E.anim) step(); if (E.dirty) { E.dirty = false; draw(); } }
    requestAnimationFrame(frame);
  }
  function draw() {
    const ctx = E.ctx, v = view(), pg = page();
    ctx.setTransform(E.dpr, 0, 0, E.dpr, 0, 0);
    ctx.fillStyle = pg.bg; ctx.fillRect(0, 0, E.W, E.H);
    if (Store.project.settings.grid) drawGrid(ctx, v, pg.bg);
    ctx.setTransform(E.dpr * v.zoom, 0, 0, E.dpr * v.zoom, E.dpr * v.x, E.dpr * v.y);
    ctx.imageSmoothingQuality = 'high';
    R.scale = v.zoom * E.dpr;
    const a = toWorld(0, 0), b = toWorld(E.W, E.H);
    R.drawPage(ctx, pg, { view: { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }, skip: E.editingId });
    const d = E.drag;
    if (d && d.kind === 'connect') { ctx.globalAlpha = 0.85; R.drawElement(ctx, makeElement('connector', { fromId: d.fromId, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, toId: E.connTo }), pg); ctx.globalAlpha = 1; }
    if (d && d.kind === 'pencil' && d.pts.length > 1) {
      const st = UI.pen(); ctx.strokeStyle = st.stroke; ctx.lineWidth = st.strokeWidth; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); d.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    }
    Assets.settle();
    ctx.setTransform(E.dpr, 0, 0, E.dpr, 0, 0);
    overlay(ctx, v, pg);
    UI.placeComments();
  }
  function drawGrid(ctx, v, bg) {
    let st = 8 * v.zoom; while (st < 12) st *= 4;
    ctx.fillStyle = R.luminance(bg) < 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
    const ox = ((v.x % st) + st) % st, oy = ((v.y % st) + st) % st;
    for (let x = ox; x < E.W; x += st) for (let y = oy; y < E.H; y += st) ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
  }
  const poly = el => R.corners(el).map(p => toScreen(p.x, p.y));
  function outline(ctx, el, color, width = 1.5, dash = []) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
    const pts = el.type === 'line' ? [toScreen(el.x1, el.y1), toScreen(el.x2, el.y2)] : el.type === 'connector' ? R.connGeom(el, page()).pts.map(p => toScreen(p.x, p.y)) : poly(el);
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (el.type !== 'line' && el.type !== 'connector') ctx.closePath();
    ctx.stroke(); ctx.setLineDash([]);
  }
  const slack = el => (COARSE && !R.holds(el) && el.type !== 'line' && el.type !== 'connector' && Math.min(el.w, el.h) * view().zoom < 64 ? 12 : 0);
  function handles(el) {
    if (el.type === 'line') return [{ id: 'p1', ...toScreen(el.x1, el.y1) }, { id: 'p2', ...toScreen(el.x2, el.y2) }];
    if (el.type === 'connector') { const g = R.connGeom(el, page()); return [{ id: 'p1', ...toScreen(g.p1.x, g.p1.y) }, { id: 'p2', ...toScreen(g.p2.x, g.p2.y) }]; }
    const c = R.center(el), a = (el.rotation || 0) * R.DEG, z = view().zoom, w = el.w * z, h = el.h * z, room = COARSE ? 72 : 40;
    let loc = el.type === 'text' ? { w: [0, el.h / 2], e: [el.w, el.h / 2] } : { nw: [0, 0], ne: [el.w, 0], se: [el.w, el.h], sw: [0, el.h] };
    if (el.type !== 'text') { if (w > room) Object.assign(loc, { n: [el.w / 2, 0], s: [el.w / 2, el.h] }); if (h > room) Object.assign(loc, { e: [el.w, el.h / 2], w: [0, el.h / 2] }); }
    if (w < 14 && h < 14) loc = { se: [el.w, el.h] };
    // au doigt, les poignées d'un petit élément s'écartent : on voit ce qu'on déplace. (tx, ty) = le vrai bord.
    const pz = slack(el) / z, far = (v, max) => (v === 0 ? -pz : v === max ? pz : 0);
    const out = Object.entries(loc).map(([id, [lx, ly]]) => { const p = R.rotPt(el.x + lx + far(lx, el.w), el.y + ly + far(ly, el.h), c.x, c.y, a), t = R.rotPt(el.x + lx, el.y + ly, c.x, c.y, a), ts = toScreen(t.x, t.y); return { id, ...toScreen(p.x, p.y), tx: ts.x, ty: ts.y }; });
    if (el.type !== 'frame') { const p = R.rotPt(el.x + el.w / 2, el.y - (COARSE ? 34 : 26) / z, c.x, c.y, a); out.push({ id: 'rot', ...toScreen(p.x, p.y) }); }
    return out;
  }
  function overlay(ctx, v, pg) {
    const z = v.zoom, sel = selected(), dark = R.luminance(pg.bg) < 0.5;
    // noms des écrans, à taille constante
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    pg.elements.forEach(el => {
      if (el.type !== 'frame' || el.hidden) return;
      const p = toScreen(el.x, el.y), w = labelRoom(el, z);
      if (!w || p.x > E.W || p.x + w < 0 || p.y < -20 || p.y > E.H + 30) return;
      ctx.font = labelFont(el);
      ctx.fillStyle = E.sel.includes(el.id) || E.hoverId === el.id ? (dark ? '#7FB2FF' : '#1D63D8') : el.section ? (dark ? '#FFFFFF' : '#16181D') : dark ? '#C9CDD6' : '#4B515C';
      let t = elName(el);
      if (ctx.measureText(t).width > w) { while (t.length > 1 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1); t = t.trim() + '…'; }
      ctx.fillText(t, p.x, p.y - (el.section ? (z < 0.028 ? 6 : 10) : 7));
    });
    if (E.hoverId && !E.sel.includes(E.hoverId) && !E.drag) { const h = byId(E.hoverId); if (h) outline(ctx, h, BLUE, 1.5); }
    [E.connTo, E.dropTo].forEach(id => { const t = id && byId(id); if (t) outline(ctx, t, BLUE, 3); });
    // liens « au toucher, aller à… » de la sélection
    sel.forEach(el => { const t = el.link && byId(el.link); if (t) linkLine(ctx, el, t); });
    sel.forEach(el => { const p = sel.length === 1 && !el.locked && !E.drag ? slack(el) / z : 0; outline(ctx, p ? { ...el, x: el.x - p, y: el.y - p, w: el.w + 2 * p, h: el.h + 2 * p } : el, el.locked ? '#7B8494' : BLUE, 1.5, el.locked ? [4, 3] : []); });
    if (sel.length > 1) {
      const b = R.unionBounds(sel.map(e => R.bounds(e, pg))), a = toScreen(b.x, b.y);
      ctx.strokeStyle = BLUE; ctx.lineWidth = 1; ctx.setLineDash([5, 4]); ctx.strokeRect(a.x - 4, a.y - 4, b.w * z + 8, b.h * z + 8); ctx.setLineDash([]);
    }
    if (sel.length === 1 && !sel[0].locked && !E.nodeId && E.tool !== 'hand' && !(E.drag && (E.drag.kind === 'move' || E.drag.kind === 'pan' && E.drag.far))) {
      const hs = handles(sel[0]), s = COARSE ? 12 : 8;
      const rot = hs.find(h => h.id === 'rot');
      if (rot) { const c = R.center(sel[0]), t = R.rotPt(sel[0].x + sel[0].w / 2, sel[0].y, c.x, c.y, (sel[0].rotation || 0) * R.DEG), q = toScreen(t.x, t.y); ctx.strokeStyle = BLUE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(rot.x, rot.y); ctx.stroke(); }
      hs.forEach(h => {
        ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = BLUE; ctx.lineWidth = 1.5; ctx.beginPath();
        if (h.id === 'rot' || h.id[0] === 'p') ctx.arc(h.x, h.y, COARSE ? 8 : 5.5, 0, Math.PI * 2); else ctx.rect(h.x - s / 2, h.y - s / 2, s, s);
        ctx.fill(); ctx.stroke();
      });
    }
    // distances avec Alt, comme dans Figma
    if (E.alt && sel.length && E.hoverId && !E.sel.includes(E.hoverId) && !E.drag) { const h = byId(E.hoverId); if (h) distances(ctx, R.unionBounds(sel.map(e => R.bounds(e, pg))), R.bounds(h, pg)); }
    E.guides.forEach(g => {
      ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.beginPath();
      if (g.axis === 'x') { const a = toScreen(g.v, g.from), b = toScreen(g.v, g.to); ctx.moveTo(Math.round(a.x) + 0.5, a.y); ctx.lineTo(Math.round(b.x) + 0.5, b.y); }
      else { const a = toScreen(g.from, g.v), b = toScreen(g.to, g.v); ctx.moveTo(a.x, Math.round(a.y) + 0.5); ctx.lineTo(b.x, Math.round(b.y) + 0.5); }
      ctx.stroke();
    });
    const ne = E.nodeId && byId(E.nodeId);
    if (ne) ne.nodes.forEach((n, i) => {
      const a = nodeScr(ne, n.x, n.y), on = E.nodeSel === i;
      ctx.strokeStyle = BLUE; ctx.lineWidth = 1;
      [[n.ix, n.iy], [n.ox, n.oy]].forEach(([x, y]) => { const q = nodeScr(ne, x, y); if (Math.hypot(q.x - a.x, q.y - a.y) > 1) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(q.x, q.y, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); } });
      ctx.fillStyle = on ? BLUE : '#FFFFFF'; ctx.lineWidth = 1.5; ctx.fillRect(a.x - 5, a.y - 5, 10, 10); ctx.strokeRect(a.x - 5, a.y - 5, 10, 10);
    });
    const d = E.drag;
    if (d && d.kind === 'marquee' && d.rect) {
      const a = toScreen(d.rect.x, d.rect.y);
      ctx.fillStyle = 'rgba(47,128,255,0.1)'; ctx.strokeStyle = BLUE; ctx.lineWidth = 1;
      ctx.fillRect(a.x, a.y, d.rect.w * z, d.rect.h * z); ctx.strokeRect(a.x + 0.5, a.y + 0.5, d.rect.w * z, d.rect.h * z);
    }
    if (E.measure) tag(ctx, E.measure.text, E.measure.x, E.measure.y, BLUE);
  }
  function tag(ctx, text, x, y, color) {
    ctx.font = `600 12px ${R.fontCss(FONT)}`;
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = color; R.rrect(ctx, x - w / 2, y, w, 20, 4, true);
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 10.5);
  }
  function linkLine(ctx, el, t) {
    const a = R.bounds(el, page()), b = R.bounds(t, page()), right = b.x + b.w / 2 >= a.x + a.w / 2;
    const p = toScreen(right ? a.x + a.w : a.x, a.y + a.h / 2), q = toScreen(right ? b.x : b.x + b.w, b.y + Math.min(b.h / 2, 200)), k = Math.max(40, Math.abs(q.x - p.x) / 2) * (right ? 1 : -1);
    ctx.strokeStyle = BLUE; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.bezierCurveTo(p.x + k, p.y, q.x - k, q.y, q.x, q.y); ctx.stroke();
    R.arrowHead(ctx, q.x, q.y, right ? 0 : Math.PI, 10, BLUE);
  }
  function distances(ctx, a, b) {
    const z = view().zoom, line = (x1, y1, x2, y2, n) => { if (n < 0.5) return; const p = toScreen(x1, y1), q = toScreen(x2, y2); ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); tag(ctx, String(Math.round(n)), (p.x + q.x) / 2, (p.y + q.y) / 2 - 10, RED); };
    const inside = a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h, cy = a.y + a.h / 2, cx = a.x + a.w / 2;
    if (inside) { line(b.x, cy, a.x, cy, a.x - b.x); line(a.x + a.w, cy, b.x + b.w, cy, b.x + b.w - a.x - a.w); line(cx, b.y, cx, a.y, a.y - b.y); line(cx, a.y + a.h, cx, b.y + b.h, b.y + b.h - a.y - a.h); return z; }
    if (b.x >= a.x + a.w) line(a.x + a.w, cy, b.x, cy, b.x - a.x - a.w); else if (a.x >= b.x + b.w) line(b.x + b.w, cy, a.x, cy, a.x - b.x - b.w);
    if (b.y >= a.y + a.h) line(cx, a.y + a.h, cx, b.y, b.y - a.y - a.h); else if (a.y >= b.y + b.h) line(cx, b.y + b.h, cx, a.y, a.y - b.y - b.h);
    return z;
  }
  function setMeasure(el, kind) {
    const b = R.bounds(el, page()), p = toScreen(b.x + b.w / 2, b.y + b.h);
    const text = kind === 'rot' ? Math.round(el.rotation) + '°' : kind === 'move' ? `${Math.round(b.x)}, ${Math.round(b.y)}` : el.type === 'line' ? String(Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1))) : `${Math.round(el.w)} × ${Math.round(el.h)}`;
    E.measure = { x: p.x, y: Math.min(p.y + 10, E.H - 28), text };
  }

  /* ---------------- Pointeurs ---------------- */
  function localPt(e) { const r = E.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function handleAt(s, touch) {
    const sel = selected();
    if (sel.length !== 1 || sel[0].locked || E.nodeId) return null;
    const tol = touch ? 20 : 8;
    let best = null;
    handles(sel[0]).forEach(h => { const d = Math.hypot(h.x - s.x, h.y - s.y); if (d <= tol && (!best || d < best.d)) best = { d, el: sel[0], id: h.id, gx: h.tx == null ? 0 : s.x - h.tx, gy: h.ty == null ? 0 : s.y - h.ty }; });
    // au doigt, un petit élément doit rester déplaçable : le centre gagne sur les poignées
    if (best && touch && best.id !== 'rot' && best.id[0] !== 'p') { const b = R.bounds(sel[0], page()), a = toScreen(b.x, b.y), z = view().zoom, mx = Math.abs(s.x - (a.x + b.w * z / 2)) < b.w * z * 0.3, my = Math.abs(s.y - (a.y + b.h * z / 2)) < b.h * z * 0.3; if (mx && my) return null; }
    return best;
  }
  const startPan = (s, o) => { const v = view(); E.anim = null; return { kind: 'pan', sx: s.x, sy: s.y, vx: v.x, vy: v.y, track: [{ ...s, t: performance.now() }], ...o }; };
  function clearHold() { clearTimeout(hold); hold = null; }

  function onDown(e) {
    if (!Store.project) return;
    if (E.editingId) endEdit();
    UI.closePopups();
    const s = localPt(e), touch = e.pointerType === 'touch';
    fingers.set(e.pointerId, s);
    try { E.cv.setPointerCapture(e.pointerId); } catch (_) { /* pointeur de test */ }
    if (fingers.size === 2) { startPinch(); return; }
    if (fingers.size > 2) return;
    const w = toWorld(s.x, s.y);
    E.anim = null;
    if (e.button === 1 || (e.button === 0 && !touch && (E.space || E.tool === 'hand'))) {
      E.drag = startPan(s, { tap: E.tool === 'hand' && !E.space && e.button === 0 });
      cursor('grabbing'); e.preventDefault(); return;
    }
    if (e.button !== 0) return;
    if (touch) { clearHold(); hold = setTimeout(() => { if (E.drag && !E.drag.moved && !E.drag.far && fingers.size === 1 && (E.tool === 'select' || E.tool === 'hand')) { E.drag = null; lastTap = null; if (navigator.vibrate) navigator.vibrate(8); context(s, e.clientX, e.clientY); } }, 520); }

    if (E.nodeId && E.tool === 'select') {
      const el = byId(E.nodeId), hn = el && nodeAt(el, s, touch);
      if (hn) { E.nodeSel = hn.i; E.drag = { kind: 'node', id: el.id, i: hn.i, part: hn.part }; E.dirty = true; return; }
      if (el && R.hit(el, w.x, w.y, 6 / view().zoom, page())) { E.nodeSel = null; E.dirty = true; return; }
      exitNodes();
    }
    switch (E.tool) {
      case 'hand': E.drag = startPan(s, { tap: true }); break;
      case 'select': {
        const h = handleAt(s, touch);
        if (h) { startHandle(h); break; }
        const lab = labelAt(s), el = lab || pick(w, { touch });
        if (touch) {
          const mine = el && E.sel.includes(el.id) && !el.locked;
          if (mine) startMove(w, false, el.id); else E.drag = startPan(s, { tap: true });
          break;
        }
        if (el && el.locked) { E.drag = { kind: 'marquee', x0: w.x, y0: w.y, base: [], click: el.id }; break; }
        if (el && (lab || !R.holds(el) || el.type === 'device' || E.sel.includes(el.id))) {
          const grp = el.groupId && !e.ctrlKey ? els().filter(o => o.groupId === el.groupId && !o.locked).map(o => o.id) : [el.id];
          if (e.shiftKey) {
            if (E.sel.includes(el.id)) { setSel(E.sel.filter(i => !grp.includes(i))); break; }
            setSel([...E.sel, ...grp]);
          } else if (!E.sel.includes(el.id)) setSel(grp);
          startMove(w, e.altKey, el.id);
          break;
        }
        // dans un écran pas encore choisi, tirer entoure ses éléments ; un simple clic choisit l'écran
        if (!e.shiftKey && !el) setSel([]);
        E.drag = { kind: 'marquee', x0: w.x, y0: w.y, base: e.shiftKey ? E.sel.slice() : [], click: el ? el.id : null };
        break;
      }
      case 'frame': case 'section': case 'rect': case 'ellipse': case 'line': case 'arrow': case 'zone': case 'note':
        E.drag = { kind: 'create', type: E.tool, x0: w.x, y0: w.y, el: null }; break;
      case 'pencil': E.drag = { kind: 'pencil', pts: [w] }; break;
      case 'text': E.drag = { kind: 'type', w }; break;
      case 'comment': E.drag = { kind: 'comment', w }; break;
      case 'connector': { const src = pick(w, { noConn: true, locked: true, touch }); E.drag = { kind: 'connect', fromId: src ? src.id : null, x1: w.x, y1: w.y, x2: w.x, y2: w.y, sx: s.x, sy: s.y }; break; }
    }
    E.dirty = true;
  }

  function startPinch() {
    clearHold(); lastTap = null;
    const d = E.drag;
    if (d && d.kind !== 'pan' && d.kind !== 'pinch') { E.drag = null; E.guides = []; E.measure = null; Store.revert(); validateSel(); }
    const [a, b] = [...fingers.values()], v = view();
    E.drag = { kind: 'pinch', d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z0: v.zoom, vx: v.x, vy: v.y };
  }

  function startHandle(h) {
    const el = h.el, orig = clone(el);
    if (h.id === 'rot') E.drag = { kind: 'rotate', id: el.id, orig };
    else if (h.id === 'p1' || h.id === 'p2') {
      if (el.type === 'connector') { const g = R.connGeom(el, page()); el.x1 = g.p1.x; el.y1 = g.p1.y; el.x2 = g.p2.x; el.y2 = g.p2.y; }
      E.drag = { kind: 'endpoint', id: el.id, which: h.id, orig };
    } else E.drag = { kind: 'resize', id: el.id, handle: h.id, orig, gx: h.gx, gy: h.gy, targets: guideTargets([el.id]) };
  }
  /** Éléments et commentaires posés sur une surface : ils la suivent quand elle bouge. */
  function riders(host, skip = new Set()) {
    const s = R.inner(host), list = els(), hi = list.indexOf(host), out = [];
    list.forEach((o, i) => {
      if (o === host || skip.has(o.id) || (o.type === 'connector' && (o.fromId || o.toId))) return;
      const b = R.bounds(o, page()), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      if (host.section ? false : i < hi) return;
      if (R.holds(o) && b.w * b.h >= s.w * s.h) return;
      if (cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h) out.push(o.id);
    });
    return { ids: out, notes: page().comments.filter(c => c.x >= s.x && c.x <= s.x + s.w && c.y >= s.y && c.y <= s.y + s.h).map(c => c.id) };
  }
  function startMove(w, duplicate, grabbedId) {
    let ids = E.sel.filter(id => { const el = byId(id); return el && !el.locked; });
    if (!ids.length) return;
    if (duplicate) {
      const src = new Set(ids);
      ids.map(byId).filter(R.holds).forEach(h => riders(h, src).ids.forEach(id => src.add(id)));
      const list = els().filter(o => src.has(o.id)), copies = cloneEls(list, 0), map = {};
      list.forEach((o, i) => { map[o.id] = copies[i].id; });
      els().push(...copies);
      grabbedId = map[grabbedId]; ids = ids.map(i => map[i]);
      setSel(ids);
    }
    const moving = new Set(ids), notes = new Set();
    ids.map(byId).filter(R.holds).forEach(h => { const r = riders(h, moving); r.ids.forEach(i => moving.add(i)); r.notes.forEach(i => notes.add(i)); });
    [...moving].map(byId).filter(o => o && R.holds(o) && !ids.includes(o.id)).forEach(h => { const r = riders(h, moving); r.ids.forEach(i => moving.add(i)); r.notes.forEach(i => notes.add(i)); });
    const orig = {}, cm = {};
    moving.forEach(id => { const el = byId(id); orig[id] = { x: el.x, y: el.y, x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2 }; });
    page().comments.forEach(c => { if (notes.has(c.id)) cm[c.id] = { x: c.x, y: c.y }; });
    E.drag = { kind: 'move', w0: w, orig, cm, ids: [...moving], primary: ids, bbox: R.unionBounds(ids.map(id => R.bounds(byId(id), page()))), moved: false, grabbedId, targets: guideTargets([...moving]) };
  }

  /* ---------------- Guides ---------------- */
  function guideTargets(excludeIds) {
    const ex = new Set(excludeIds), out = { x: [], y: [] }, pg = page(), a = toWorld(-200, -200), z = toWorld(E.W + 200, E.H + 200);
    const add = b => { out.x.push({ v: b.x, b }, { v: b.x + b.w / 2, c: true, b }, { v: b.x + b.w, b }); out.y.push({ v: b.y, b }, { v: b.y + b.h / 2, c: true, b }, { v: b.y + b.h, b }); };
    pg.elements.forEach(el => {
      if (el.hidden || ex.has(el.id) || el.type === 'connector' || el.section) return;
      const b = R.bounds(el, pg);
      if (b.x > z.x || b.y > z.y || b.x + b.w < a.x || b.y + b.h < a.y) return;       // seulement ce que l'on voit
      add(b); if (el.type === 'device') add(R.deviceScreenWorld(el));
    });
    return out;
  }
  function snapAxis(vals, targets, tol) {
    let best = null;
    vals.forEach(m => targets.forEach(t => { const d = t.v - m.v; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d) - 0.01 || (Math.abs(Math.abs(d) - Math.abs(best.d)) < 0.01 && t.c && m.c))) best = { d, m, t }; }));
    return best ? best.d : 0;
  }
  const edges = (p, l) => [{ v: p }, { v: p + l / 2, c: true }, { v: p + l }];
  function buildGuides(b, targets) {
    const g = [];
    [['x', edges(b.x, b.w), targets.x, 'y', 'h'], ['y', edges(b.y, b.h), targets.y, 'x', 'w']].forEach(([axis, ms, ts, o, len]) => ms.forEach(m => ts.forEach(t => {
      if (Math.abs(t.v - m.v) >= 0.6) return;
      const k = axis + Math.round(t.v), from = Math.min(b[o], t.b[o]), to = Math.max(b[o] + b[len], t.b[o] + t.b[len]), prev = g.find(x => x.k === k);
      if (prev) { prev.from = Math.min(prev.from, from); prev.to = Math.max(prev.to, to); } else g.push({ k, axis, v: t.v, from, to });
    })));
    return g;
  }
  const snapOn = e => Store.project.settings.snap && !(e && e.ctrlKey);

  /* ---------------- Mouvement ---------------- */
  function onMove(e) {
    if (!Store.project) return;
    const s = localPt(e), touch = e.pointerType === 'touch';
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, s);
    const d = E.drag;
    if (d && d.kind === 'pinch') {
      if (fingers.size < 2) return;
      const [a, b] = [...fingers.values()], v = view(), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, z = clamp(d.z0 * Math.hypot(a.x - b.x, a.y - b.y) / d.d0, ZMIN, 16);
      v.x = mx - (d.mx - d.vx) * (z / d.z0); v.y = my - (d.my - d.vy) * (z / d.z0); v.zoom = z;
      moved(); return;
    }
    const w = toWorld(s.x, s.y);
    if (!d) {
      if (touch) return;
      if (E.nodeId) { const el = byId(E.nodeId); cursor(el && nodeAt(el, s) ? 'pointer' : 'default'); return; }
      if ((E.tool === 'select' || E.tool === 'hand') && !E.space) {
        const h = E.tool === 'select' && handleAt(s), el = h ? null : labelAt(s) || pick(w), id = el ? el.id : null;
        if (id !== E.hoverId) { E.hoverId = id; E.dirty = true; }
        if (h) cursor(cursorFor(h)); else cursor(E.tool === 'hand' ? null : 'default');
      } else if (E.tool === 'connector') { const el = pick(w, { noConn: true, locked: true }), id = el ? el.id : null; if (id !== E.connTo) { E.connTo = id; E.dirty = true; } }
      return;
    }
    const z = view().zoom, tol = 6 / z, slop = touch ? 7 : 3;
    switch (d.kind) {
      case 'pan': {
        if (!d.far) { if (Math.hypot(s.x - d.sx, s.y - d.sy) < slop) return; d.far = true; clearHold(); if (touch) { d.sx = s.x; d.sy = s.y; } }
        const v = view(); v.x = d.vx + (s.x - d.sx); v.y = d.vy + (s.y - d.sy);
        d.track.push({ ...s, t: performance.now() }); if (d.track.length > 6) d.track.shift();
        moved(); break;
      }
      case 'move': {
        let dx = w.x - d.w0.x, dy = w.y - d.w0.y;
        if (!d.moved && Math.hypot(dx * z, dy * z) < slop) return;
        d.moved = true; clearHold();
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        E.guides = [];
        if (snapOn(e) && d.bbox) {
          const b = { x: d.bbox.x + dx, y: d.bbox.y + dy, w: d.bbox.w, h: d.bbox.h };
          if (!(e.shiftKey && dx === 0)) dx += snapAxis(edges(b.x, b.w), d.targets.x, tol);
          if (!(e.shiftKey && dy === 0)) dy += snapAxis(edges(b.y, b.h), d.targets.y, tol);
          E.guides = buildGuides({ x: d.bbox.x + dx, y: d.bbox.y + dy, w: d.bbox.w, h: d.bbox.h }, d.targets);
        }
        d.ids.forEach(id => { const el = byId(id), o = d.orig[id]; if (el) shift(el, o, dx, dy); });
        page().comments.forEach(c => { const o = d.cm[c.id]; if (o) { c.x = o.x + dx; c.y = o.y + dy; } });
        const g = byId(d.grabbedId) || byId(d.primary[0]); if (g) setMeasure(g, 'move');
        UI.liveUpdate(); break;
      }
      case 'resize': { const k = view().zoom; doResize(d, { x: w.x - d.gx / k, y: w.y - d.gy / k }, e); break; }
      case 'pencil': d.pts.push(w); clearHold(); break;
      case 'type': case 'comment': break;
      case 'node': {
        const el = byId(d.id), n = el.nodes[d.i], l = R.toLocal(el, w.x, w.y), p = { x: l.x / el.w, y: l.y / el.h };
        if (d.part === 'a') { const dx = p.x - n.x, dy = p.y - n.y; n.x += dx; n.y += dy; n.ix += dx; n.iy += dy; n.ox += dx; n.oy += dy; }
        else {
          const me = d.part === 'in' ? ['ix', 'iy'] : ['ox', 'oy'], ot = d.part === 'in' ? ['ox', 'oy'] : ['ix', 'iy'];
          n[me[0]] = p.x; n[me[1]] = p.y;
          const far = Math.hypot(n[ot[0]] - n.x, n[ot[1]] - n.y);
          if (!e.altKey && far > 1e-4) { const vx = n.x - p.x, vy = n.y - p.y, k = Math.hypot(vx, vy) || 1; n[ot[0]] = n.x + (vx / k) * far; n[ot[1]] = n.y + (vy / k) * far; }
        }
        UI.liveUpdate(); break;
      }
      case 'rotate': {
        const el = byId(d.id), c = R.center(el);
        let a = Math.atan2(w.y - c.y, w.x - c.x) / R.DEG + 90;
        if (e.shiftKey) a = Math.round(a / 15) * 15; else { const n = Math.round(a / 90) * 90; if (Math.abs(a - n) < 4) a = n; }
        el.rotation = round2(((a % 360) + 540) % 360 - 180);
        setMeasure(el, 'rot'); UI.liveUpdate(); break;
      }
      case 'endpoint': {
        const el = byId(d.id), ox = d.which === 'p1' ? el.x2 : el.x1, oy = d.which === 'p1' ? el.y2 : el.y1;
        let p = { x: w.x, y: w.y };
        if (e.shiftKey) { const an = Math.round(Math.atan2(p.y - oy, p.x - ox) / (Math.PI / 4)) * (Math.PI / 4), k = Math.hypot(p.x - ox, p.y - oy); p = { x: ox + Math.cos(an) * k, y: oy + Math.sin(an) * k }; }
        if (d.which === 'p1') { el.x1 = p.x; el.y1 = p.y; } else { el.x2 = p.x; el.y2 = p.y; }
        if (el.type === 'connector') { if (d.which === 'p1') el.fromId = null; else el.toId = null; const t = pick(w, { noConn: true, locked: true, exclude: [el.id], touch }); E.connTo = t ? t.id : null; }
        else setMeasure(el, 'size');
        UI.liveUpdate(); break;
      }
      case 'marquee': {
        const r = { x: Math.min(d.x0, w.x), y: Math.min(d.y0, w.y), w: Math.abs(w.x - d.x0), h: Math.abs(w.y - d.y0) };
        if (!d.rect && Math.hypot(r.w * z, r.h * z) < 4) return;
        d.rect = r;
        const ids = els().filter(el => {
          if (el.hidden || el.locked) return false;
          const b = R.bounds(el, page()), inside = b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
          return R.holds(el) ? inside : b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
        });
        // un écran pris en entier emporte déjà ce qu'il contient : on ne choisit pas ses éléments en plus
        const par = R.parents(page()), got = new Set(ids.map(x => x.id)), keep = ids.filter(el => { const p = par.get(el.id); return !(p && got.has(p.id)); }).map(x => x.id);
        E.sel = [...new Set([...d.base, ...keep])];
        UI.selectionChanged(true); break;
      }
      case 'create': {
        if (!d.el && Math.hypot((w.x - d.x0) * z, (w.y - d.y0) * z) < 6) return;
        if (!d.el) { d.el = born(d.type); els().push(d.el); E.sel = [d.el.id]; clearHold(); }
        const el = d.el;
        if (el.type === 'line') {
          let x2 = w.x, y2 = w.y;
          if (e.shiftKey) { const an = Math.round(Math.atan2(y2 - d.y0, x2 - d.x0) / (Math.PI / 4)) * (Math.PI / 4), k = Math.hypot(x2 - d.x0, y2 - d.y0); x2 = d.x0 + Math.cos(an) * k; y2 = d.y0 + Math.sin(an) * k; }
          el.x1 = d.x0; el.y1 = d.y0; el.x2 = x2; el.y2 = y2;
        } else {
          let ww = w.x - d.x0, hh = w.y - d.y0;
          if (e.shiftKey) { const m = Math.max(Math.abs(ww), Math.abs(hh)); ww = Math.sign(ww || 1) * m; hh = Math.sign(hh || 1) * m; }
          el.x = Math.round(Math.min(d.x0, d.x0 + ww)); el.y = Math.round(Math.min(d.y0, d.y0 + hh)); el.w = Math.max(1, Math.round(Math.abs(ww))); el.h = Math.max(1, Math.round(Math.abs(hh)));
          if (el.note) R.fitText(el);
        }
        setMeasure(el, 'size'); UI.liveUpdate(); break;
      }
      case 'connect': { d.x2 = w.x; d.y2 = w.y; const t = pick(w, { noConn: true, locked: true, exclude: d.fromId ? [d.fromId] : [], touch }); E.connTo = t ? t.id : null; break; }
    }
    E.dirty = true;
  }
  function shift(el, o, dx, dy) {
    if (el.type === 'line' || el.type === 'connector') { el.x1 = o.x1 + dx; el.y1 = o.y1 + dy; el.x2 = o.x2 + dx; el.y2 = o.y2 + dy; } else { el.x = round2(o.x + dx); el.y = round2(o.y + dy); }
  }

  /** Élément neuf selon l'outil, avec le dernier style utilisé. */
  function born(tool) {
    const st = UI.style();
    switch (tool) {
      case 'frame': return makeElement('frame', { name: nextName('Écran') });
      case 'section': return makeElement('frame', { name: nextName('Zone'), section: true, fill: '#8A93A3' });
      case 'zone': return makeElement('rect', { hot: true, name: '', fill: 'transparent', radius: 0 });
      case 'note': return makeElement('text', { note: true, text: '', w: 220, h: 60, bg: '#FFE28A', padding: 12, fontSize: 18, radius: 6 });
      case 'arrow': return makeElement('line', { arrowEnd: true, stroke: st.stroke, strokeWidth: st.strokeWidth });
      case 'line': return makeElement('line', { stroke: st.stroke, strokeWidth: st.strokeWidth });
      default: return makeElement(tool, { fill: st.fill });
    }
  }
  function nextName(base) { const n = els().map(e => (e.name || '').match(new RegExp('^' + base + ' (\\d+)$'))).filter(Boolean).map(m => +m[1]); return base + ' ' + ((n.length ? Math.max(...n) : 0) + 1); }

  function doResize(d, w, e) {
    const el = byId(d.id), o = d.orig, a = (o.rotation || 0) * R.DEG, c0 = { x: o.x + o.w / 2, y: o.y + o.h / 2 }, lp = R.rotPt(w.x, w.y, c0.x, c0.y, -a), lx = lp.x - c0.x, ly = lp.y - c0.y, H = d.handle, MIN = 4;
    let l = -o.w / 2, r = o.w / 2, t = -o.h / 2, b = o.h / 2;
    if (H.includes('e')) r = lx; if (H.includes('w')) l = lx; if (H.includes('n')) t = ly; if (H.includes('s')) b = ly;
    if (r - l < MIN) { if (H.includes('w')) l = r - MIN; else r = l + MIN; }
    if (b - t < MIN) { if (H.includes('n')) t = b - MIN; else b = t + MIN; }
    E.guides = [];
    const text = el.type === 'text';
    if (!o.rotation && snapOn(e) && !text) {
      const tol = 6 / view().zoom;
      if (H.includes('e')) r += snapAxis([{ v: c0.x + r }], d.targets.x, tol); if (H.includes('w')) l += snapAxis([{ v: c0.x + l }], d.targets.x, tol);
      if (H.includes('s')) b += snapAxis([{ v: c0.y + b }], d.targets.y, tol); if (H.includes('n')) t += snapAxis([{ v: c0.y + t }], d.targets.y, tol);
    }
    if (!text && !!o.keepRatio !== !!e.shiftKey) {
      const ratio = o.w / o.h; let nw = r - l, nh = b - t;
      if (H.length === 2) { if (nw / o.w > nh / o.h) nh = nw / ratio; else nw = nh * ratio; if (H.includes('w')) l = r - nw; else r = l + nw; if (H.includes('n')) t = b - nh; else b = t + nh; }
      else if (H === 'e' || H === 'w') { nh = nw / ratio; t = -nh / 2; b = nh / 2; } else { nw = nh * ratio; l = -nw / 2; r = nw / 2; }
    }
    if (e.altKey) { const hw = Math.max(Math.abs(l), Math.abs(r)), hh = Math.max(Math.abs(t), Math.abs(b)); if (/[ew]/.test(H)) { l = -hw; r = hw; } if (/[ns]/.test(H)) { t = -hh; b = hh; } }
    const nw = r - l, nh = b - t, lc = R.rotPt(c0.x + (l + r) / 2, c0.y + (t + b) / 2, c0.x, c0.y, a), rd = o.rotation ? round2 : Math.round;
    el.w = Math.max(1, rd(nw)); el.h = Math.max(1, rd(nh)); el.x = rd(lc.x - nw / 2); el.y = rd(lc.y - nh / 2);
    if (text) { const y = o.y; el.auto = 0; R.fitText(el); el.y = y; }
    else if (!o.rotation && snapOn(e)) E.guides = buildGuides({ x: el.x, y: el.y, w: el.w, h: el.h }, d.targets);
    setMeasure(el, 'size'); UI.liveUpdate();
  }

  function onCancel(e) { fingers.delete(e.pointerId); clearHold(); const d = E.drag; E.drag = null; E.guides = []; E.measure = null; if (d && !['pan', 'pinch', 'marquee'].includes(d.kind)) { Store.revert(); validateSel(); } E.dirty = true; }
  function onUp(e) {
    if (!Store.project) { fingers.clear(); return; }
    clearHold();
    const had = fingers.size, touch = e.pointerType === 'touch';
    fingers.delete(e.pointerId);
    try { E.cv.releasePointerCapture(e.pointerId); } catch (_) { /* déjà relâché */ }
    const d = E.drag;
    if (d && d.kind === 'pinch') { if (fingers.size === 1) { E.drag = startPan([...fingers.values()][0], { far: true }); } else if (!fingers.size) E.drag = null; return; }
    if (had > 1) return;
    E.drag = null; E.guides = []; E.measure = null;
    if (!d) return;
    const s = localPt(e), w = toWorld(s.x, s.y);
    switch (d.kind) {
      case 'pan':
        cursor();
        if (d.far) {
          const a = d.track[0], b = d.track[d.track.length - 1], dt = b.t - a.t;
          if (touch && dt > 0 && performance.now() - b.t < 60 && Math.hypot(b.x - a.x, b.y - a.y) / dt > 0.35) E.anim = { kind: 'glide', page: Store.project.activePageId, vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
          saveView();
        } else if (d.tap) tap(s, w, touch);
        break;
      case 'move':
        if (d.moved) Store.commit('move');
        else if (touch) tap(s, w, true);
        else if (!e.shiftKey && d.grabbedId && E.sel.length > 1 && !(byId(d.grabbedId) || {}).groupId) setSel([d.grabbedId]);
        break;
      case 'resize': case 'rotate': Store.commit(d.kind); break;
      case 'node': { const el = byId(d.id); if (el) Shapes.normalize(el); Store.commit('node'); break; }
      case 'pencil':
        if (d.pts.length > 2) { const st = UI.pen(), el = Shapes.fromStroke(d.pts, 1.2 / view().zoom, { stroke: st.stroke, strokeWidth: st.strokeWidth }); els().push(el); Store.commit('pencil'); }
        break;
      case 'endpoint': {
        const el = byId(d.id);
        if (el && el.type === 'connector' && E.connTo) { const other = d.which === 'p1' ? el.toId : el.fromId; if (E.connTo !== other) { if (d.which === 'p1') el.fromId = E.connTo; else el.toId = E.connTo; } }
        E.connTo = null; Store.commit('endpoint'); break;
      }
      case 'marquee': if (!d.rect && d.click) setSel([d.click]); else UI.selectionChanged(); break;
      case 'create': finishCreate(d); break;
      case 'type': {
        const st = UI.style(), el = makeElement('text', { x: Math.round(d.w.x), y: Math.round(d.w.y - 13), text: '', color: st.text });
        const box = parentAt(d.w.x, d.w.y), room = box ? R.inner(box).x + R.inner(box).w - el.x - 8 : 640; el.auto = clamp(Math.round(room), 60, 640);
        R.fitText(el); els().push(el); setTool('select'); setSel([el.id]); startEdit(el, true); break;
      }
      case 'comment': setTool('select'); UI.newComment(d.w); break;
      case 'connect': {
        const toId = E.connTo; E.connTo = null;
        if ((Math.hypot(s.x - d.sx, s.y - d.sy) < 6 && !toId) || (toId && toId === d.fromId)) break;
        const el = makeElement('connector', { fromId: d.fromId, toId, x1: d.x1, y1: d.y1, x2: w.x, y2: w.y });
        els().push(el); Store.commit('connector'); setTool('select'); setSel([el.id]); break;
      }
    }
    E.dirty = true;
  }
  function finishCreate(d) {
    let el = d.el;
    if (!el) {                                            // simple clic : taille par défaut
      el = born(d.type);
      if (d.type === 'frame') { el.w = E.screen[1]; el.h = E.screen[2]; el.x = Math.round(d.x0); el.y = Math.round(d.y0); }
      else if (d.type === 'section') { el.w = 900; el.h = 700; el.x = Math.round(d.x0); el.y = Math.round(d.y0); }
      else if (el.type === 'line') { el.x1 = d.x0 - 60; el.y1 = el.y2 = d.y0; el.x2 = d.x0 + 60; }
      else { el.x = Math.round(d.x0 - el.w / 2); el.y = Math.round(d.y0 - el.h / 2); }
      els().push(el);
    }
    if (el.type === 'frame') tuck(el);
    if (el.note) { R.fitText(el); setTool('select'); setSel([el.id]); startEdit(el, true); return; }
    Store.commit('create');
    setTool('select'); setSel([el.id]);
    if (el.hot) UI.chooseLink(el);
  }
  /** Un écran neuf passe sous les éléments qu'il recouvre : il les contient, comme dans Figma. */
  function tuck(f) {
    const list = els(), s = R.bounds(f); list.splice(list.indexOf(f), 1);
    const i = f.section ? 0 : list.findIndex(o => { if (o.section) return false; const b = R.bounds(o, page()), cx = b.x + b.w / 2, cy = b.y + b.h / 2; return cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h && !(R.holds(o) && b.w * b.h > s.w * s.h); });
    if (i < 0) list.push(f); else list.splice(i, 0, f);
  }
  /** Un texte neuf tient dans la largeur de l'écran où on le pose. */
  function fitInParent(el) { const p = parentAt(el.x + 1, el.y + 1); if (p) { const s = R.inner(p); el.w = Math.max(60, Math.min(el.w, s.x + s.w - el.x - 16)); } }

  function tap(s, w, touch) {
    const t = performance.now(), dbl = touch && lastTap && t - lastTap.t < 320 && Math.hypot(lastTap.x - s.x, lastTap.y - s.y) < 26;
    lastTap = dbl ? null : { t, x: s.x, y: s.y };
    if (dbl) { onDouble(s); return; }
    const el = labelAt(s) || pick(w, { touch });
    const grp = el && el.groupId ? els().filter(o => o.groupId === el.groupId && !o.locked).map(o => o.id) : el ? [el.id] : [];
    setSel(grp);
  }

  function onDouble(s) {
    const w = toWorld(s.x, s.y);
    if (E.nodeId) {
      const pe = byId(E.nodeId); if (!pe) { exitNodes(); return; }
      const hn = nodeAt(pe, s);
      if (hn && hn.part === 'a') {
        const n = pe.nodes[hn.i], N = pe.nodes.length, sharp = Math.hypot(n.ix - n.x, n.iy - n.y) < 1e-4 && Math.hypot(n.ox - n.x, n.oy - n.y) < 1e-4;
        if (sharp) { const a = pe.nodes[(hn.i - 1 + N) % N], b = pe.nodes[(hn.i + 1) % N], tx = (b.x - a.x) / 6, ty = (b.y - a.y) / 6; n.ix = n.x - tx; n.iy = n.y - ty; n.ox = n.x + tx; n.oy = n.y + ty; } else { n.ix = n.ox = n.x; n.iy = n.oy = n.y; }
      } else {
        const l = R.toLocal(pe, w.x, w.y), p = { x: l.x / pe.w, y: l.y / pe.h }; let best = null;
        Shapes.segs(pe.nodes, pe.closed !== false).forEach(([a, b], i) => { for (let k = 1; k < 20; k++) { const q = Shapes.bez(a, b, k / 20), dd = Math.hypot((q.x - p.x) * pe.w, (q.y - p.y) * pe.h); if (!best || dd < best.d) best = { d: dd, i, t: k / 20 }; } });
        if (!best || best.d * view().zoom >= 14) return;
        Shapes.splitSegment(pe.nodes, best.i, best.t, pe.closed !== false); E.nodeSel = best.i + 1;
      }
      Shapes.normalize(pe); Store.commit('node'); return;
    }
    const el = labelAt(s) || pick(w, { locked: true });
    if (!el) { fitView(); return; }
    if (el.type === 'frame') { if (labelAt(s) && !el.locked && !COARSE) { setSel([el.id]); UI.focusName(); return; } setSel([el.id]); const v = view(), t = aim(R.bounds(el), { read: true }); if (Math.abs(v.zoom / t.zoom - 1) < 0.05 && Math.abs(v.x - t.x) < 8) fitView(); else goto(t); return; }
    if (el.locked) return;
    setSel([el.id]);
    if (el.type === 'text') startEdit(el, false);
    else if (el.type === 'path' && !COARSE) editNodes(el);
    else if (el.type === 'device' || el.type === 'image') UI.pickImage(el);
    else if (el.type === 'widget' && ['switch', 'checkbox', 'dropdown'].includes(el.widget)) { const k = { switch: 'on', checkbox: 'checked', dropdown: 'open' }[el.widget]; el.props[k] = !el.props[k]; Store.commit('widget'); UI.selectionChanged(); }
    else UI.openProps();
  }

  let wheel = { t: 0, pad: false };
  function onWheel(e) {
    e.preventDefault();
    if (!Store.project) return;
    const s = localPt(e), k = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? E.H : 1, dx = e.deltaX * k, dy = e.deltaY * k, t = performance.now();
    // pavé tactile : deux doigts déplacent le plan ; molette de souris : zoom (le pincement arrive avec Ctrl)
    if (t - wheel.t > 250) wheel.pad = !e.ctrlKey && (dx !== 0 || Math.abs(dy) < 50);
    wheel.t = t; E.anim = null;
    if (e.ctrlKey) zoomAt(s.x, s.y, Math.exp(-(Math.abs(dy) < 50 ? dy * 0.01 : clamp(dy, -120, 120) * 0.0022)));
    else if (e.shiftKey && !wheel.pad) { const v = view(); v.x -= dy || dx; moved(); }
    else if (wheel.pad) { const v = view(); v.x -= dx; v.y -= dy; moved(); }
    else zoomAt(s.x, s.y, Math.exp(-dy * 0.0016));
    saveView();
  }
  let viewT;
  function saveView() { clearTimeout(viewT); viewT = setTimeout(() => { if (Store.project) Cloud.views.put(Store.project.id, clone({ page: Store.project.activePageId, views: Store.views })); }, 600); }

  function cursorFor(h) {
    if (h.id === 'rot') return 'grab';
    if (h.id === 'p1' || h.id === 'p2') return 'pointer';
    const a = ((({ n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 }[h.id] + (h.el.rotation || 0)) % 180) + 180) % 180;
    return ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'][Math.round(a / 45) % 4];
  }
  function cursor(c) { E.cv.style.cursor = E.space || E.tool === 'hand' ? (c === 'grabbing' ? 'grabbing' : 'grab') : E.tool === 'select' ? c || 'default' : c === 'grabbing' ? c : 'crosshair'; }

  /* ---------------- Points d'une forme libre ---------------- */
  function nodeScr(el, nx, ny) { const c = R.center(el), p = R.rotPt(el.x + nx * el.w, el.y + ny * el.h, c.x, c.y, (el.rotation || 0) * R.DEG); return toScreen(p.x, p.y); }
  function nodeAt(el, s, touch) {
    for (let i = 0; i < el.nodes.length; i++) {
      const n = el.nodes[i];
      for (const [part, x, y] of [['in', n.ix, n.iy], ['out', n.ox, n.oy], ['a', n.x, n.y]]) {
        if (part !== 'a' && Math.hypot(x - n.x, y - n.y) < 1e-4) continue;
        const p = nodeScr(el, x, y); if (Math.hypot(p.x - s.x, p.y - s.y) <= (touch ? 18 : 7)) return { i, part };
      }
    }
    return null;
  }
  function editNodes(el) {
    el = el || selected()[0];
    if (!el || el.locked || el.hot || !['path', 'rect', 'ellipse'].includes(el.type)) return;
    if (el.type !== 'path') { Shapes.convertToPath(el); Store.commit('to-path'); }
    E.nodeId = el.id; E.nodeSel = null; setSel([el.id]);
    UI.toast('Tire les carrés pour déformer. Double-clic : ajouter un point ou arrondir un coin. Échap pour finir.');
  }
  function exitNodes() { if (!E.nodeId) return; E.nodeId = null; E.nodeSel = null; E.dirty = true; UI.selectionChanged(); }

  /* ---------------- Outils ---------------- */
  function setTool(t) { if (t !== 'select') exitNodes(); if (E.editingId) endEdit(); E.tool = t; E.connTo = null; E.hoverId = null; if (t !== 'select' && t !== 'hand') E.sel = []; cursor(); UI.toolChanged(t); UI.selectionChanged(); E.dirty = true; }

  /* ---------------- Texte ---------------- */
  let ta;
  function initTextEditor() {
    ta = document.getElementById('type');
    ta.addEventListener('input', () => { const el = byId(E.editingId); if (!el) return; el.text = ta.value; R.fitText(el); placeEditor(); });
    ta.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); endEdit(); } });
    ta.addEventListener('blur', () => endEdit());
  }
  function startEdit(el, isNew) {
    if (COARSE) { UI.editText(el, isNew); return; }                       // au doigt : une vraie zone de saisie, lisible
    E.editingId = el.id; ta.value = el.text; ta.style.display = 'block'; placeEditor(); E.dirty = true; UI.selectionChanged();
    setTimeout(() => { ta.focus(); if (!isNew) ta.select(); }, 0);
  }
  function placeEditor() {
    const el = byId(E.editingId); if (!el) return;
    const z = view().zoom, p = toScreen(el.x, el.y);
    Object.assign(ta.style, { left: p.x + 'px', top: p.y + 'px', width: el.w * z + 2 + 'px', height: Math.max(el.h, el.fontSize * el.lineHeight) * z + 'px', font: `${el.italic ? 'italic ' : ''}${el.bold ? 700 : 400} ${el.fontSize * z}px ${R.fontCss(el.fontFamily)}`, lineHeight: el.lineHeight, color: el.color, textAlign: el.align, padding: (el.padding || 0) * z + 'px', transform: `rotate(${el.rotation || 0}deg)`, background: R.isTransparent(el.bg) ? 'transparent' : el.bg });
  }
  function endEdit() {
    if (!E.editingId) return;
    const el = byId(E.editingId); E.editingId = null; ta.style.display = 'none';
    finishText(el);
  }
  function finishText(el) {
    if (el) { if (!el.text.trim()) { page().elements = els().filter(x => x !== el); setSel([]); } else R.fitText(el); }
    Store.commit('text'); E.dirty = true; UI.selectionChanged();
  }

  /* ---------------- Copier, coller, dupliquer, supprimer ---------------- */
  function cloneEls(list, off = 16) {
    const copies = Store.remapIds(list);
    copies.forEach((c, i) => {
      if (c.type === 'connector') { const src = list[i]; if (!c.fromId && src.fromId && byId(src.fromId)) c.fromId = src.fromId; if (!c.toId && src.toId && byId(src.toId)) c.toId = src.toId; }
      if (off) shift(c, c, off, off);
    });
    return copies;
  }
  /** Sélection + tout ce qui est posé dans les écrans choisis, dans l'ordre du plan. */
  function withChildren(list) { const ids = new Set(list.map(e => e.id)); list.filter(R.holds).forEach(h => riders(h, ids).ids.forEach(i => ids.add(i))); return els().filter(e => ids.has(e.id)); }
  function duplicateSel() {
    const tops = selected(); if (!tops.length) return;
    const list = withChildren(tops), only = tops.length === 1 && R.holds(tops[0]), copies = cloneEls(list, only ? 0 : 20);
    if (only) { const dx = R.bounds(tops[0], page()).w + 80; copies.forEach(c => shift(c, c, dx, 0)); }     // un écran se copie à côté, pas dessus
    copies.forEach((c, i) => { c.locked = false; if (R.holds(c) && list[i].name) c.name = list[i].name + ' (copie)'; });
    els().push(...copies); Store.commit('duplicate');
    const map = {}; list.forEach((o, i) => { map[o.id] = copies[i].id; });
    setSel(tops.map(t => map[t.id]));
    if (only) { const b = R.bounds(byId(E.sel[0]), page()), q = toScreen(b.x + b.w, b.y); if (q.x > E.W) zoomSel(); }
  }
  function deleteSel() {
    if (E.nodeId) { const el = byId(E.nodeId); if (el && E.nodeSel != null && el.nodes.length > 3) { el.nodes.splice(E.nodeSel, 1); E.nodeSel = null; Shapes.normalize(el); Store.commit('node-del'); return; } exitNodes(); }
    const tops = selected().filter(e => !e.locked);
    if (!tops.length) { if (E.sel.length) UI.toast('Cet élément est verrouillé.'); return; }
    const ids = new Set(withChildren(tops).map(e => e.id)), pg = page();
    pg.elements.forEach(el => {
      if (el.type !== 'connector' || ids.has(el.id)) return;
      const a = el.fromId && ids.has(el.fromId), b = el.toId && ids.has(el.toId);
      if (a && b) { ids.add(el.id); return; }
      if (a || b) { const g = R.connGeom(el, pg); el.x1 = g.p1.x; el.y1 = g.p1.y; el.x2 = g.p2.x; el.y2 = g.p2.y; if (a) el.fromId = null; if (b) el.toId = null; }
    });
    pg.elements = pg.elements.filter(el => !ids.has(el.id));
    Store.project.pages.forEach(p => p.elements.forEach(el => { if (el.link && ids.has(el.link)) el.link = null; }));
    Store.commit('delete'); setSel([]);
  }
  function copySel(quiet) {
    const list = withChildren(selected()); if (!list.length) return false;
    const pg = page(), data = clone(list), ids = new Set(list.map(e => e.id));
    data.forEach(c => { if (c.type === 'connector') { const g = R.connGeom(list.find(x => x.id === c.id), pg); c.x1 = g.p1.x; c.y1 = g.p1.y; c.x2 = g.p2.x; c.y2 = g.p2.y; if (c.fromId && !ids.has(c.fromId)) c.fromId = null; if (c.toId && !ids.has(c.toId)) c.toId = null; } });
    E.clip = { els: data, page: pg.id, assets: Object.fromEntries(data.map(d => d.assetId).filter(Boolean).map(a => [a, Store.project.assets[a]])) };
    E.clipMark = 'maquettes:' + Date.now(); E.pastes = 0;
    if (!quiet) { try { navigator.clipboard.writeText(E.clipMark).catch(() => { E.clipMark = null; }); } catch (_) { E.clipMark = null; } }
    UI.toast(list.length > 1 ? list.length + ' éléments copiés' : 'Copié');
    return true;
  }
  function paste(at) {
    if (!E.clip) return false;
    E.pastes++;
    const copies = Store.remapIds(E.clip.els), b = R.unionBounds(copies.map(c => R.bounds(c, { elements: copies }))), same = E.clip.page === page().id;
    let dx = 20 * E.pastes, dy = dx;
    if (at || !same) { const c = at || toWorld(E.W / 2, E.H / 2); dx = Math.round(c.x - b.x - b.w / 2); dy = Math.round(c.y - b.y - b.h / 2); }
    Object.assign(Store.project.assets, E.clip.assets);
    copies.forEach(c => { shift(c, c, dx, dy); c.locked = false; });
    els().push(...copies); Store.commit('paste');
    const par = R.parents({ elements: copies }); setSel(copies.filter(c => !par.has(c.id)).map(c => c.id));
    return true;
  }
  function onPaste(e) {
    if (!Store.project || typing(e.target)) return;
    const cd = e.clipboardData; if (!cd) return;
    const files = [...cd.files].filter(f => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); const s = selected(), host = s.length === 1 && R.holds(s[0]) && !s[0].locked && !s[0].section && !s[0].assetId && s[0].type === 'device' ? s[0] : null; importImages(files, null, host); return; }
    const txt = cd.getData('text/plain');
    if (E.clip && (!txt || txt === E.clipMark || !E.clipMark)) { e.preventDefault(); paste(); return; }
    if (txt && txt.trim()) { e.preventDefault(); const c = centre(), el = makeElement('text', { text: txt.slice(0, 5000), x: Math.round(c.x - 150), y: Math.round(c.y), w: 300 }); R.fitText(el); els().push(el); Store.commit('paste'); setSel([el.id]); }
  }
  async function pasteMenu(at) {
    if (E.clip) return paste(at);
    try {
      for (const it of await navigator.clipboard.read()) { const t = it.types.find(x => x.startsWith('image/')); if (t) { await importImages([new File([await it.getType(t)], 'Image', { type: t })], at); return true; } }
      UI.toast('Rien à coller : copie d’abord une image ou un élément.');
    } catch (err) { UI.toast('Le navigateur bloque le collage ici. Utilise le bouton Image.'); }
    return false;
  }

  /* ---------------- Ordre, groupes, alignement ---------------- */
  function zOrder(front) {
    const pg = page(), ids = new Set(withChildren(selected()).map(e => e.id)); if (!ids.size) return;
    const a = pg.elements.filter(e => !ids.has(e.id)), b = pg.elements.filter(e => ids.has(e.id));
    if (front) pg.elements = [...a, ...b];
    else {                                                              // derrière, mais jamais sous l'écran qui le contient
      const p = R.parents(pg).get(b[0].id), i = p && !ids.has(p.id) ? a.indexOf(p) + 1 : 0;
      pg.elements = [...a.slice(0, i), ...b, ...a.slice(i)];
    }
    Store.commit('zorder'); E.dirty = true; UI.selectionChanged();
  }
  function group() { const l = selected().filter(e => !e.locked); if (l.length < 2) return; const g = uid('g'); l.forEach(e => { e.groupId = g; }); Store.commit('group'); UI.selectionChanged(); UI.toast(l.length + ' éléments groupés'); }
  function ungroup() { const g = new Set(selected().map(e => e.groupId).filter(Boolean)); if (!g.size) return; els().forEach(e => { if (g.has(e.groupId)) delete e.groupId; }); Store.commit('ungroup'); UI.selectionChanged(); UI.toast('Groupe défait'); }
  function toggle(key) { const l = selected(); if (!l.length) return; const v = !l.every(e => e[key]); l.forEach(e => { e[key] = v; }); Store.commit(key); UI.selectionChanged(); if (key === 'locked') UI.toast(v ? 'Verrouillé' : 'Déverrouillé'); else if (v) UI.toast('Masqué. Il reste dans la liste des calques.'); }
  function nudge(dx, dy) {
    const l = selected().filter(e => !e.locked); if (!l.length) return;
    withChildren(l).forEach(el => shift(el, el, dx, dy)); E.dirty = true; UI.liveUpdate();
    clearTimeout(E.nudgeT); E.nudgeT = setTimeout(() => Store.commit('nudge'), 350);
  }
  function parentAt(x, y, skip) { let best = null; els().forEach(d => { if (!R.holds(d) || d.hidden || d.section || d === skip) return; const s = R.inner(d); if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h && (!best || s.w * s.h < best.a)) best = { d, a: s.w * s.h }; }); return best ? best.d : null; }
  /** Déplace un élément et, si c'est un écran, tout ce qu'il contient. */
  function moveBy(el, dx, dy) { if (!dx && !dy) return; const l = R.holds(el) ? withChildren([el]) : [el]; const n = R.holds(el) ? riders(el).notes : []; l.forEach(o => shift(o, o, dx, dy)); page().comments.forEach(c => { if (n.includes(c.id)) { c.x += dx; c.y += dy; } }); }
  function align(mode) {
    const l = selected().filter(e => !e.locked && e.type !== 'connector'), pg = page(); if (!l.length) return;
    let ref;
    if (l.length === 1) { const p = R.parents(pg).get(l[0].id); if (!p) { UI.toast('Choisis plusieurs éléments, ou un élément posé dans un écran.'); return; } ref = R.inner(p); }
    else ref = R.unionBounds(l.map(e => R.bounds(e, pg)));
    if (mode === 'distH' || mode === 'distV') {
      if (l.length < 3) { UI.toast('Il faut au moins 3 éléments pour répartir.'); return; }
      const hz = mode === 'distH', it = l.map(el => ({ el, b: R.bounds(el, pg) })).sort((a, b) => (hz ? a.b.x - b.b.x : a.b.y - b.b.y)), gap = ((hz ? ref.w : ref.h) - it.reduce((s, i) => s + (hz ? i.b.w : i.b.h), 0)) / (it.length - 1);
      let pos = hz ? ref.x : ref.y; it.forEach(i => { moveBy(i.el, hz ? pos - i.b.x : 0, hz ? 0 : pos - i.b.y); pos += (hz ? i.b.w : i.b.h) + gap; });
    } else l.forEach(el => {
      const b = R.bounds(el, pg);
      if (mode === 'left') moveBy(el, ref.x - b.x, 0); if (mode === 'centerH') moveBy(el, ref.x + ref.w / 2 - b.x - b.w / 2, 0); if (mode === 'right') moveBy(el, ref.x + ref.w - b.x - b.w, 0);
      if (mode === 'top') moveBy(el, 0, ref.y - b.y); if (mode === 'middle') moveBy(el, 0, ref.y + ref.h / 2 - b.y - b.h / 2); if (mode === 'bottom') moveBy(el, 0, ref.y + ref.h - b.y - b.h);
    });
    Store.commit('align'); E.dirty = true; UI.liveUpdate();
  }
  /** Ranger : garde les rangées, aligne les hauts et met le même espace partout. */
  function tidy() {
    const pg = page(), list = (selected().filter(R.holds).length > 1 ? selected() : els()).filter(e => R.holds(e) && !e.section && !e.locked && !e.hidden);
    if (list.length < 2) { UI.toast('Il faut au moins 2 écrans déverrouillés à ranger.'); return; }
    const it = list.map(el => ({ el, b: R.bounds(el, pg) })).sort((a, b) => a.b.y - b.b.y), rows = [];
    it.forEach(i => { const r = rows.find(x => i.b.y < x.y + Math.min(x.h, i.b.h) * 0.6); if (r) { r.l.push(i); r.h = Math.max(r.h, i.b.h); } else rows.push({ y: i.b.y, h: i.b.h, l: [i] }); });
    const x0 = Math.min(...it.map(i => i.b.x)); let y = rows[0].y;
    rows.forEach(r => { let x = x0, h = 0; r.l.sort((a, b) => a.b.x - b.b.x).forEach(i => { moveBy(i.el, x - i.b.x, y - i.b.y); x += i.b.w + 80; h = Math.max(h, i.b.h); }); y += h + 120; });
    Store.commit('tidy'); E.dirty = true; UI.liveUpdate(); UI.toast('Écrans rangés');
  }

  /* ---------------- Ajouter ---------------- */
  const centre = () => { const s = selected(), p = s[0] && (R.holds(s[0]) && !s[0].section ? s[0] : R.parents(page()).get(s[0].id)); if (p && !p.section) { const b = R.inner(p), a = toWorld(0, 0), z = toWorld(E.W, E.H); return { x: b.x + b.w / 2, y: clamp(b.y + b.h / 2, Math.max(a.y, b.y) + 40, Math.max(Math.min(z.y, b.y + b.h) - 40, b.y + 40)) }; } return toWorld(E.W / 2, E.H / 2); };
  function place(el, at) {
    const p = at || centre();
    if (el.type === 'line') { el.x1 = p.x - 80; el.x2 = p.x + 80; el.y1 = el.y2 = p.y; } else { el.x = Math.round(p.x - el.w / 2); el.y = Math.round(p.y - el.h / 2); }
    const same = els().filter(o => o.type === el.type && o.x === el.x && o.y === el.y).length; if (same && el.type !== 'line') { el.x += same * 16; el.y += same * 16; }
    els().push(el); Store.commit('add'); setTool('select'); setSel([el.id]);
    return el;
  }
  /** Nouvel écran : à droite du dernier, sur la même ligne. */
  function addScreen(w, h, over = {}, device, quiet) {
    const pg = page(), hosts = pg.elements.filter(e => R.holds(e) && !e.section && !e.hidden), el = makeElement(device ? 'device' : 'frame', device ? { device, ...over } : { w, h, ...over });
    el.name = over.name || nextName(device ? 'Appareil' : 'Écran');
    const ref = selected().find(e => R.holds(e) && !e.section) || hosts[hosts.length - 1];
    if (ref) {
      const b = R.bounds(ref, pg); let x = b.x + b.w + 80;
      const row = hosts.map(o => R.bounds(o, pg)).filter(o => o.y < b.y + el.h && o.y + o.h > b.y);
      for (let i = 0; i < 200; i++) { const hit = row.find(o => o.x < x + el.w + 40 && o.x + o.w > x - 40); if (!hit) break; x = hit.x + hit.w + 80; }
      el.x = Math.round(x); el.y = Math.round(b.y);
    } else { const c = toWorld(E.W / 2, E.H / 2); el.x = Math.round(c.x - el.w / 2); el.y = Math.round(c.y - el.h / 2); }
    if (!device) E.screen = [el.name, w, h];
    pg.elements.push(el); if (!quiet) Store.commit('add'); setTool('select'); setSel([el.id]);
    if (!quiet) goto(aim(R.bounds(el, pg), { max: 1 }));
    return el;
  }
  async function importImages(files, at, host) {
    const list = [...files].filter(f => f && f.type && f.type.startsWith('image/'));
    if (!list.length) { UI.toast('Aucune image reconnue (PNG, JPG, WebP, GIF).'); return; }
    const pg = page(), ids = []; UI.busy(true);
    for (let i = 0; i < list.length; i++) {
      try {
        const im = await Assets.add(list[i]);
        if (host && i === 0) { host.assetId = im.id; ids.push(host.id); continue; }
        const p = at || centre(), box = parentAt(p.x, p.y), s = box ? R.inner(box) : null, k = Math.min(1, (s ? s.w : 900) / im.w, s ? s.h / im.h : 1);
        const el = makeElement('image', { assetId: im.id, w: Math.round(im.w * k), h: Math.round(im.h * k), name: list[i].name.replace(/\.[^.]+$/, '').slice(0, 60) });
        el.x = Math.round(p.x - el.w / 2 + i * 24); el.y = Math.round(p.y - el.h / 2 + i * 24);
        if (s && el.w === Math.round(s.w)) el.x = Math.round(s.x);
        pg.elements.push(el); ids.push(el.id);
      } catch (err) { console.warn(err); UI.toast('Image illisible : ' + list[i].name); }
    }
    UI.busy(false);
    if (Store.page() !== pg) { Store.commit('image'); return; }
    Store.commit('image'); setTool('select'); setSel(ids);
  }
  /** Chaque image devient un écran à sa taille : pratique pour des captures. */
  async function imagesAsScreens(files) {
    const list = [...files].filter(f => f && f.type && f.type.startsWith('image/')); if (!list.length) return;
    UI.busy(true);
    for (const f of list) { try { const im = await Assets.add(f), k = im.w >= 640 && im.h > im.w * 1.5 ? 393 / im.w : im.w > 2000 ? 1440 / im.w : 1;      // capture de téléphone : ramenée à sa vraie largeur
      addScreen(Math.round(im.w * k), Math.round(im.h * k), { assetId: im.id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 60) }, null, true); } catch (e) { UI.toast('Image illisible : ' + f.name); } }
    UI.busy(false); Store.commit('add'); if (list.length > 1) fitView(); else zoomSel();      // un seul « annuler » pour tout l'import
  }
  function initDrop(host) {
    const has = (e, t) => e.dataTransfer && [...e.dataTransfer.types].includes(t);
    host.addEventListener('dragover', e => {
      if (!Store.project || (!has(e, 'Files') && !has(e, 'application/x-maquettes'))) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      const s = localPt(e), t = has(e, 'Files') ? pick(toWorld(s.x, s.y), { only: x => x.type === 'device' }) : null, id = t ? t.id : null;
      if (id !== E.dropTo) { E.dropTo = id; E.dirty = true; }
    });
    host.addEventListener('dragleave', () => { E.dropTo = null; E.dirty = true; });
    host.addEventListener('drop', e => {
      if (!Store.project) return;
      e.preventDefault(); const s = localPt(e), w = toWorld(s.x, s.y), dev = E.dropTo && byId(E.dropTo); E.dropTo = null;
      const spec = e.dataTransfer.getData('application/x-maquettes'); if (spec) { UI.addSpec(JSON.parse(spec), w); return; }
      if (e.dataTransfer.files.length) importImages(e.dataTransfer.files, w, dev);
    });
  }

  /* ---------------- Menu du clic droit ou de l'appui long ---------------- */
  function context(s, cx, cy) {
    if (!Store.project) return;
    const w = toWorld(s.x, s.y), el = labelAt(s) || pick(w, { locked: true, touch: COARSE });
    if (el && !E.sel.includes(el.id)) setSel([el.id]); if (!el) setSel([]);
    UI.contextMenu(cx, cy, el, w);
  }
  const selectAll = () => setSel((() => { const l = els().filter(e => !e.hidden && !e.locked), par = R.parents(page()); return l.filter(e => { const p = par.get(e.id); return !p || p.section || p.locked; }).map(e => e.id); })());

  /* ---------------- Clavier ---------------- */
  const typing = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  function onKey(e) {
    if (!Store.project || UI.playing()) return;
    if (typing(e.target)) { if (e.key === 'Escape') e.target.blur(); return; }
    if (UI.modalOpen()) { if (e.key === 'Escape') UI.closePopups(); return; }
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), c = e.code, stop = f => { e.preventDefault(); f(); };
    if (e.key === 'Alt') { e.preventDefault(); E.alt = true; E.dirty = true; return; }
    if (c === 'Space') { e.preventDefault(); if (!E.space) { E.space = true; cursor(); } return; }
    if (ctrl) {
      if (k === 'z') stop(e.shiftKey ? redo : undo); else if (k === 'y') stop(redo);
      else if (k === 'd') stop(duplicateSel); else if (k === 'a') stop(selectAll);
      else if (k === 'g') stop(e.shiftKey ? ungroup : group); else if (k === 's') stop(() => UI.toast('Tout est enregistré au fur et à mesure.'));
      else if (e.shiftKey && k === 'l') stop(() => toggle('locked')); else if (e.shiftKey && k === 'h') stop(() => toggle('hidden'));
      else if (k === '0' || c === 'Digit0' || c === 'Numpad0') stop(() => setZoom(1));
      else if (k === '=' || k === '+' || c === 'NumpadAdd') stop(() => zoomAt(E.W / 2, E.H / 2, 1.25)); else if (k === '-' || c === 'NumpadSubtract') stop(() => zoomAt(E.W / 2, E.H / 2, 0.8));
      else if (c === 'BracketRight' || c === 'ArrowUp') stop(() => zOrder(true)); else if (c === 'BracketLeft' || c === 'ArrowDown') stop(() => zOrder(false));
      return;
    }
    if (e.altKey) return;
    if (e.shiftKey && (c === 'Digit1' || e.key === '!')) { fitView(); return; } if (e.shiftKey && c === 'Digit2') { zoomSel(); return; } if (e.shiftKey && c === 'Digit0') { setZoom(1); return; }
    const n = e.shiftKey ? 10 : 1;
    switch (e.key) {
      case 'Delete': case 'Backspace': stop(deleteSel); return;
      case 'Escape': if (E.nodeId) { exitNodes(); return; } if (E.drag) { E.drag = null; E.guides = []; E.measure = null; Store.revert(); validateSel(); return; } if (E.tool !== 'select') setTool('select'); else setSel([]); return;
      case 'Enter': { const s = selected(); if (s.length === 1 && s[0].type === 'text' && !s[0].locked) stop(() => startEdit(s[0], false)); return; }
      case 'ArrowLeft': stop(() => nudge(-n, 0)); return; case 'ArrowRight': stop(() => nudge(n, 0)); return; case 'ArrowUp': stop(() => nudge(0, -n)); return; case 'ArrowDown': stop(() => nudge(0, n)); return;
      case '+': case '=': zoomAt(E.W / 2, E.H / 2, 1.25); return; case '-': zoomAt(E.W / 2, E.H / 2, 0.8); return;
    }
    const tools = { v: 'select', h: 'hand', f: 'frame', r: 'rect', o: 'ellipse', l: e.shiftKey ? 'arrow' : 'line', t: 'text', p: 'pencil', n: 'note', c: 'comment', k: 'connector', z: 'zone' };
    if (tools[k]) setTool(tools[k]);
  }
  function undo() { if (E.editingId) endEdit(); if (!Store.undo()) UI.toast('Rien à annuler'); }
  function redo() { if (!Store.redo()) UI.toast('Rien à rétablir'); }

  return {
    init, E, view, fitView, zoomTo, zoomSel, setZoom, zoomAt, setTool, setSel, selected, validateSel, byId, toWorld, toScreen, redraw: () => { E.dirty = true; }, drawNow: () => { if (Store.project && E.W > 1) { E.dirty = false; draw(); } },
    duplicateSel, deleteSel, copySel, paste, pasteMenu, zOrder, group, ungroup, toggle, align, tidy, place, addScreen, importImages, imagesAsScreens, startEdit, finishText, endEdit, editNodes, exitNodes, undo, redo, selectAll, moveBy, resize, saveView, born, coarse: COARSE,
    get tool() { return E.tool; },
  };
})();
