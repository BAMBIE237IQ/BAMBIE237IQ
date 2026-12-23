'use strict';
/* ============================================================
   Maquettes : sortir quelque chose de la maquette (image, fichier de secours, liste des commentaires)
   ============================================================ */
const Exp = (() => {
  const MAX = Ed.coarse ? 16e6 : 120e6, SIDE = Ed.coarse ? 8000 : 16000;
  const clean = s => String(s || 'maquette').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  /** Écran + tout ce qui est posé dedans. */
  function inside(frame, pg) { const par = R.parents(pg), ids = new Set([frame.id]); pg.elements.forEach(e => { let p = par.get(e.id); while (p) { if (p === frame) { ids.add(e.id); break; } p = par.get(p.id); } }); return ids; }
  const assetsOf = (pg, only) => pg.elements.filter(e => e.assetId && (!only || only.has(e.id))).map(e => e.assetId);

  /** Place pour le nom d'une zone : jusqu'à la zone voisine à droite, sinon jusqu'au bord de l'image. */
  const roomFor = (z, pg, b) => Math.min(b.x + b.w, ...pg.elements.filter(o => o !== z && o.section && !o.hidden && o.x > z.x && o.y < z.y + 60 && o.y + o.h > z.y).map(o => o.x - 60)) - z.x;
  async function canvasOf(pg, b, k, { only = null, bg = null, names = false } = {}) {
    k = Math.min(k, SIDE / b.w, SIDE / b.h, Math.sqrt(MAX / (b.w * b.h)));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.w * k)); c.height = Math.max(1, Math.round(b.h * k));
    const x = c.getContext('2d'); if (!x) throw new Error('Image trop grande');
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); }
    x.imageSmoothingQuality = 'high'; x.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
    const old = R.scale;
    const list = pg.elements.filter(e => !only || only.has(e.id)), withImg = list.filter(e => e.assetId), paint = o => { R.scale = k; R.drawPage(x, pg, { only: o, zones: false }); R.scale = old; };
    if (withImg.length <= 12) { await Assets.ensure(withImg.map(e => e.assetId)); paint(only); }
    else for (const e of list) {                                          // grande carte : une image à la fois, la mémoire ne déborde pas et tout reste net
      if (e.assetId) { await Assets.load(e.assetId, 't'); if (e.w * k > 340) await Assets.load(e.assetId, 'f'); }
      paint(new Set([e.id]));
    }
    if (names) pg.elements.forEach(e => { if (e.type !== 'frame' || e.hidden) return; const s = e.section ? clamp(b.w * 0.009, 26, 200) : clamp(e.w * 0.045, 18, 44); x.font = `700 ${s}px ${R.fontCss(FONT)}`; x.textBaseline = 'alphabetic'; x.fillStyle = R.luminance(bg || '#FFFFFF') < 0.5 ? '#FFFFFF' : '#16181D'; const room = e.section ? roomFor(e, pg, b) : e.w; let t = elName(e); while (t.length > 2 && x.measureText(t).width > room) t = t.slice(0, -2) + '…'; x.fillText(t, e.x, e.y - s * 0.6); });
    return c;
  }
  const toBlob = (c, type = 'image/png', q) => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Image trop grande'))), type, q));
  async function give(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    if (Ed.coarse && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  /** Image de la sélection. */
  async function png() {
    const s = Ed.selected(), pg = Store.page(); if (!s.length) return page();
    UI.busy(true);
    try {
      const one = s.length === 1 ? s[0] : null, only = new Set(); s.forEach(e => (R.holds(e) ? inside(e, pg) : [e.id]).forEach(i => only.add(i)));
      const b = one && one.type === 'frame' ? { x: one.x, y: one.y, w: one.w, h: one.h } : R.unionBounds(s.map(e => R.bounds(e, pg)));
      const c = await canvasOf(pg, b, b.w > 1500 ? 1 : 2, { only }); await give(await toBlob(c), clean(one ? elName(one) : Store.project.name) + '.png');
    } catch (e) { console.warn(e); UI.toast('L’image n’a pas pu être créée : elle est trop grande.'); }
    UI.busy(false);
  }
  async function page() {
    const pg = Store.page(), b = R.pageBounds(pg); if (!b) { UI.toast('La page est vide.'); return; }
    UI.busy(true);
    try { const c = await canvasOf(pg, { x: b.x - 60, y: b.y - 100, w: b.w + 120, h: b.h + 160 }, 1, { bg: pg.bg, names: true }); await give(await toBlob(c), clean(Store.project.name + (Store.project.pages.length > 1 ? ' ' + pg.name : '')) + '.png'); } catch (e) { console.warn(e); UI.toast('L’image n’a pas pu être créée : elle est trop grande.'); }
    UI.busy(false);
  }
  async function file() {
    UI.busy(true);
    try { const p = await Cloud.pack(Store.project); p.cover = cover(); await give(new Blob([JSON.stringify(p)], { type: 'application/json' }), clean(Store.project.name) + '.maquette'); } catch (e) { UI.toast('Le fichier n’a pas pu être créé.'); }
    UI.busy(false);
  }
  /** Liste des commentaires, prête à coller dans une conversation avec Claude. */
  function commentsText() {
    const p = Store.project, out = ['Maquette « ' + p.name + ' »'];
    p.pages.forEach(pg => {
      const l = pg.comments.filter(c => !c.done); if (!l.length) return;
      if (p.pages.length > 1) out.push('', 'Page « ' + pg.name + ' »');
      l.forEach(c => { let best = null; pg.elements.forEach(e => { if (!R.holds(e) || e.section) return; const s = R.inner(e); if (c.x >= s.x && c.x <= s.x + s.w && c.y >= s.y && c.y <= s.y + s.h && (!best || s.w * s.h < best.a)) best = { e, s, a: s.w * s.h }; });
        out.push(`${pg.comments.indexOf(c) + 1}. ${best ? `Écran « ${elName(best.e)} », à ${Math.round((c.y - best.s.y) / best.s.h * 100)} % de la hauteur` : 'Sur le plan'} : ${c.text}`); });
    });
    return out.length > 1 ? out.join('\n') : '';
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* autre méthode */ }
    const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } a.remove(); return ok;
  }
  async function copyComments() { const t = commentsText(); if (!t) { UI.toast('Aucun commentaire à copier.'); return; } UI.toast(await copyText(t) ? 'Commentaires copiés. Colle-les à Claude.' : 'Copie refusée par le navigateur.'); }

  function menu(b) {
    const s = Ed.selected();
    UI.menu({ title: 'Exporter', anchor: b }, [
      s.length && ['png', 'image', s.length === 1 ? 'Image de « ' + elName(s[0]) + ' »' : 'Image de la sélection', { sub: 'PNG, prête à envoyer' }], ['page', 'pages', 'Image de toute la page', { sub: 'La carte complète, avec les noms' }],
      ['cms', 'comment', 'Copier les commentaires', { sub: 'Pour les coller à Claude' }], ['file', 'file', 'Fichier de secours', { sub: 'Toute la maquette dans un fichier' }]], a => ({ png, page, cms: copyComments, file })[a]());
  }

  /** Petite image de la première page, pour la liste. Dessinée avec ce qui est déjà en mémoire. */
  function cover() {
    const pg = Store.project.pages[0], b = R.pageBounds(pg), W = 640, H = 400, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = pg.bg; x.fillRect(0, 0, W, H);
    if (b) {
      const fr = pg.elements.filter(e => R.holds(e) && !e.section && !e.hidden).sort((p, q) => (Math.abs(p.y - q.y) > 200 ? p.y - q.y : p.x - q.x));
      // trop d'écrans pour une petite image : on cadre les premiers
      const box = fr.length > 5 ? (() => { const f = R.unionBounds(fr.slice(0, 5).map(e => R.bounds(e))); f.h = Math.min(f.h, f.w * 0.6); return f; })() : b;
      const k = Math.min((W - 48) / box.w, fr.length > 5 ? 9 : (H - 48) / box.h, 1.2), ox = (W - box.w * k) / 2 - box.x * k, oy = (fr.length > 5 ? 32 : (H - box.h * k) / 2) - box.y * k, old = R.scale;
      x.imageSmoothingQuality = 'high'; x.setTransform(k, 0, 0, k, ox, oy); R.scale = 0.01; R.drawPage(x, pg, { zones: false }); R.scale = old;
    }
    const u = c.toDataURL('image/webp', 0.8); return u.startsWith('data:image/webp') ? u : c.toDataURL('image/jpeg', 0.8);
  }
  return { menu, png, page, file, copyComments, commentsText, cover, inside, assetsOf, canvasOf };
})();
