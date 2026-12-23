'use strict';
/* ============================================================
   Maquettes : mode Voir. On essaie la maquette comme une vraie appli : un écran à la fois,
   les éléments reliés répondent au toucher. Toucher ailleurs montre où l'on peut appuyer.
   ============================================================ */
const Play = (() => {
  const P = { id: null, back: [], order: [], turn: 0 };
  const box = $('#play');
  function open(id) {
    const pg = Store.page(), fr = pg.elements.filter(e => R.holds(e) && !e.section && !e.hidden).sort((a, b) => (Math.abs(a.y - b.y) > 200 ? a.y - b.y : a.x - b.x));
    if (!fr.length) { UI.toast('Ajoute d’abord un écran.'); return; }
    P.order = fr.map(e => e.id); P.back = [];
    const s = Ed.selected().find(e => R.holds(e) && !e.section);
    box.hidden = false;
    box.innerHTML = `<header><button class="ic" data-x aria-label="Fermer">${Icons.svg('close', 20)}</button><h2></h2><button class="ic" data-p aria-label="Écran précédent">${Icons.svg('chevronLeft', 20)}</button><button class="ic" data-n aria-label="Écran suivant">${Icons.svg('chevronRight', 20)}</button></header><div class="sc" tabindex="0"></div>`;
    $('[data-x]', box).onclick = close; $('[data-p]', box).onclick = () => step(-1); $('[data-n]', box).onclick = () => step(1);
    show(id || (s && s.id) || P.order[0]);
  }
  function close() { P.turn++; box.hidden = true; box.innerHTML = ''; P.id = null; }
  function step(d) { const i = P.order.indexOf(P.id); if (d < 0 && P.back.length) { show(P.back.pop(), true); return; } const n = P.order[i + d]; if (n) show(n); }
  function show(id, back) {
    const f = Store.findFrame(id); if (!f) return;
    if (P.id && !back && P.id !== id) P.back.push(P.id);
    P.id = id;
    const turn = ++P.turn, { el, page } = f, b = R.inner(el), sc = $('.sc', box), W = sc.clientWidth, H = sc.clientHeight, ids = Exp.inside(el, page), long = b.h / b.w > 2.6;
    if (el.type === 'device') ids.delete(el.id);
    $('h2', box).textContent = elName(el);
    const i = P.order.indexOf(id); $('[data-p]', box).disabled = i <= 0 && !P.back.length; $('[data-n]', box).disabled = i < 0 || i >= P.order.length - 1;
    let k = Math.min(W / b.w, Ed.coarse || W < 700 ? 4 : 1); if (!long && W >= 700) k = Math.min(k, Math.max(0.4, (H - 48) / b.h));
    const w = Math.round(b.w * k), h = Math.round(b.h * k), pgBox = document.createElement('div'); pgBox.className = 'pg'; pgBox.style.cssText = `width:${w}px;height:${h}px;${W >= 700 ? 'margin:24px;' : ''}`;
    const T = 1400, tiles = [], dpr = Math.min(3, devicePixelRatio || 1);
    for (let y = 0; y < h; y += T) { const c = document.createElement('canvas'), th = Math.min(T, h - y); c.width = Math.round(w * dpr); c.height = Math.round(th * dpr); c.style.cssText = `width:${w}px;height:${th}px`; pgBox.append(c); tiles.push([c, y]); }
    const paint = () => {
      if (turn !== P.turn) return; const old = R.scale;
      tiles.forEach(([c, y]) => {
        const x = c.getContext('2d'), q = dpr * k; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.setTransform(q, 0, 0, q, -b.x * q, -b.y * q - y * dpr); R.scale = q;
        if (el.type === 'device') { if (!R.isTransparent(el.screenColor)) { x.fillStyle = el.screenColor; x.fillRect(b.x, b.y, b.w, b.h); } const im = el.assetId && (Assets.best(el.assetId)); if (im) R.drawImageFit(x, im, b.x, b.y, b.w, b.h, el.fit || 'cover'); }
        R.drawPage(x, page, { only: ids, zones: false, view: { x: b.x, y: b.y + y / k, w: b.w, h: T / k } });
      });
      R.scale = old;
    };
    const zone = (x, y, w, h, to) => { const t = Store.findFrame(to), z = document.createElement('button'); if (!t) return; z.className = 'hz'; z.setAttribute('aria-label', 'Aller à ' + elName(t.el)); z.style.cssText = `left:${x * k}px;top:${y * k}px;width:${w * k}px;height:${h * k}px`; z.onclick = ev => { ev.stopPropagation(); show(to); }; pgBox.append(z); };
    const r1 = el.hotsW ? b.w / el.hotsW : 1; (el.hots || []).forEach(([x, y, w, h, to]) => zone(x * r1, y * r1, w * r1, h * r1, to));      // capture cliquable : zones mesurées sur la vraie page
    page.elements.filter(e => e.link && ids.has(e.id) && !e.hidden).forEach(e => { const r = R.bounds(e, page); zone(r.x - b.x, r.y - b.y, r.w, r.h, e.link); });
    pgBox.onclick = () => { pgBox.classList.add('flash'); setTimeout(() => pgBox.classList.remove('flash'), 500); };
    sc.replaceChildren(pgBox); sc.scrollTop = 0; paint();
    Assets.ensure(Exp.assetsOf(page, ids).concat(el.assetId || [])).then(paint);
  }
  document.addEventListener('keydown', e => { if (box.hidden) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } }, true);
  window.addEventListener('resize', () => { if (P.id) show(P.id, true); });
  return { open, close, show };
})();
