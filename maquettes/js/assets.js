'use strict';
/* ============================================================
   Maquettes : images
   Chaque image existe en deux tailles : une petite (vue d'ensemble) et la grande (quand on zoome dessus).
   Les grandes sont chargées à la demande et oubliées quand la mémoire se remplit : une carte de 70 écrans reste fluide.
   ============================================================ */
const Assets = (() => {
  const mem = new Map();
  const LIMIT = (matchMedia('(pointer: coarse)').matches ? 110 : 340) * 1e6;      // octets d'images décodées gardées
  let onLoad = () => {}, wishes = new Map(), full = 0, small = 0;
  const now = () => performance.now();
  function rec(id) { let r = mem.get(id); if (!r) mem.set(id, r = { t: null, f: null, busy: {}, wait: {}, used: 0 }); return r; }
  function decode(src) { return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('Image illisible')); im.src = src; }); }

  function load(id, kind) {
    const r = rec(id);
    if (r[kind]) return Promise.resolve(r[kind]);
    if (r.busy[kind]) return r.busy[kind];
    if ((r.wait[kind] || 0) > now()) return Promise.resolve(null);
    if (kind === 'f') full++; else small++;
    return (r.busy[kind] = Cloud.image(id, kind).then(src => (src ? decode(src) : null)).then(im => {
      if (im) { r[kind] = im; r.used = now(); free(); } else r.wait[kind] = now() + 15000;
      return im;
    }).catch(() => { r.wait[kind] = now() + 8000; return null; }).finally(() => { r.busy[kind] = null; if (kind === 'f') full--; else small--; onLoad(); }));
  }
  /** Meilleure image disponible pour une largeur donnée en pixels réels. Demande la suite si besoin. */
  function get(id, px) {
    const r = rec(id); r.used = now();
    if (!r.t) { if (small < 8) load(id, 't'); if (!r.f) return null; }
    const enough = r.t && px <= r.t.naturalWidth * 1.15;
    if (enough) return r.t;
    if (r.f) return r.f;
    wishes.set(id, Math.max(wishes.get(id) || 0, px));
    return r.t;
  }
  /** À la fin d'un dessin : lance le chargement des grandes images vues, les plus grandes à l'écran d'abord. */
  function settle() {
    [...wishes.entries()].sort((a, b) => b[1] - a[1]).forEach(([id]) => { if (full < 3) load(id, 'f'); });
    wishes = new Map();
  }
  const weight = im => im.naturalWidth * im.naturalHeight * 4;
  function free() {
    const big = [...mem.values()].filter(r => r.f);
    let total = big.reduce((n, r) => n + weight(r.f), 0);
    big.sort((a, b) => a.used - b.used).forEach(r => { if (total > LIMIT && now() - r.used > 400) { total -= weight(r.f); r.f = null; } });
  }
  const busy = () => full + small;

  /* ---------- Préparer une image choisie, collée ou déposée ---------- */
  const readFile = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(file); });
  function draw(im, w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c; }
  function seeThrough(im) { const c = draw(im, 48, 48), d = c.getContext('2d').getImageData(0, 0, 48, 48).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true; return false; }
  function encode(c, q, alpha) {
    const u = c.toDataURL('image/webp', q);
    if (u.startsWith('data:image/webp')) return u;                  // Safari ne sait pas écrire le WebP
    return alpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', q);
  }
  async function prepare(src) {
    if (typeof src !== 'string') src = await readFile(src);
    const im = await decode(src);
    let w = im.naturalWidth, h = im.naturalHeight;
    if (!w || !h) throw new Error('Image vide');
    const k = Math.min(1, 14000 / h, 4000 / w, Math.sqrt(14e6 / (w * h))), alpha = /^data:image\/(png|webp|gif|svg)/.test(src) && seeThrough(im);
    let f = src;
    if (k < 1 || src.length > 900000 || /^data:image\/(svg|gif|bmp|tiff|heic)/.test(src)) f = encode(draw(im, w * k, h * k), 0.86, alpha);
    w = Math.round(w * k); h = Math.round(h * k);
    const s = Math.min(1, 320 / w, Math.sqrt(200000 / (w * h)));
    return { f, t: encode(draw(im, w * s, h * s), 0.72, alpha), w, h };
  }
  /** Range une image dans la maquette ouverte et renvoie son numéro. */
  async function add(file) {
    const im = await prepare(file), id = uid('i');
    await Cloud.putImage(id, im.f, im.t);
    Store.project.assets[id] = { w: im.w, h: im.h };
    await load(id, 't');
    return { id, w: im.w, h: im.h };
  }
  /** Attend les grandes images (export, mode Voir). */
  const ensure = ids => Promise.all([...new Set(ids)].filter(Boolean).map(id => load(id, 'f').then(f => f || load(id, 't'))));
  /** Grande image si elle est là, sinon la petite : pour l'export et le mode Voir, sans rien demander. */
  const best = id => { const r = mem.get(id); return r ? r.f || r.t : null; };
  const forget = () => { mem.clear(); wishes = new Map(); };

  return { get, settle, load, add, prepare, ensure, best, busy, forget, set onLoad(fn) { onLoad = fn; } };
})();
