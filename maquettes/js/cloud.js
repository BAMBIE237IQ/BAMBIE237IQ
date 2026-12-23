'use strict';
/* ============================================================
   Maquettes : sauvegarde
   1. Tout de suite sur l'appareil (IndexedDB « handy-maquettes »), donc rien ne se perd sans réseau.
   2. Puis dans la base privée de Handy, nœud « maquettes » (réservé au compte du propriétaire) :
        maquettes/index/<id>   nom, date, nombre d'écrans, images utilisées   (écouté en direct, très léger)
        maquettes/docs/<id>    la maquette elle-même (texte JSON)
        maquettes/covers/<id>  petite image pour la liste
        maquettes/thumbs/<img> et maquettes/images/<img>  images : petite et grande, lues une par une puis gardées sur l'appareil
   Rien n'est écrit dans « userData » ni dans le stockage local de Handy.
   ============================================================ */
const Cloud = (() => {
  const host = (() => { try { return window.parent !== window && window.parent.document ? window.parent : null; } catch (e) { return null; } })();
  const ME = uid('s');                       // cette ouverture de l'outil : sert à ignorer mes propres échos
  const st = { index: {}, local: {}, ready: false, ref: null, user: null, listeners: [], state: 'local', got: false, pushT: null, pushing: null, again: false };

  /* ---------- Sur l'appareil ---------- */
  let dbp = null;
  function db() {
    return dbp || (dbp = new Promise((ok, no) => {
      if (!window.indexedDB) return no(new Error('Stockage indisponible'));
      const r = indexedDB.open('handy-maquettes', 1);
      r.onupgradeneeded = () => ['docs', 'images', 'views'].forEach(n => r.result.createObjectStore(n));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('Stockage occupé'));
    }));
  }
  const memory = { docs: {}, images: {}, views: {} };      // secours si le navigateur refuse le stockage (navigation privée)
  async function tx(store, mode, fn, fallback) {
    try {
      const d = await db();
      return await new Promise((ok, no) => {
        const t = d.transaction(store, mode), q = fn(t.objectStore(store));
        t.oncomplete = () => ok(q ? q.result : undefined);
        t.onerror = () => no(t.error); t.onabort = () => no(t.error);
      });
    } catch (e) { console.warn('Maquettes, stockage :', e && e.message); return fallback(memory[store]); }
  }
  const L = {
    get: (s, k) => tx(s, 'readonly', o => o.get(k), m => m[k]),
    put: (s, k, v) => tx(s, 'readwrite', o => o.put(v, k), m => { m[k] = v; }),
    del: (s, k) => tx(s, 'readwrite', o => o.delete(k), m => { delete m[k]; }),
    all: s => tx(s, 'readonly', o => o.getAll(), m => Object.values(m)),
  };

  /* ---------- Dans le nuage (Firebase ouvert par Handy) ---------- */
  const fb = () => { try { return host && host.firebase && host.firebase.apps && host.firebase.apps.length ? host.firebase : null; } catch (e) { return null; } };
  const root = p => fb().database().ref('maquettes/' + p);
  const signed = () => { try { const f = fb(); return !!(f && f.auth && f.auth().currentUser); } catch (e) { return false; } };
  const online = () => navigator.onLine !== false;
  function setState(s) { if (st.state !== s) { st.state = s; emit('state', s); } }
  function on(fn) { st.listeners.push(fn); }
  function emit(t, d) { st.listeners.forEach(f => f(t, d)); }
  const late = (p, ms, msg) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(msg || 'Trop long')), ms))]);

  /** Démarre : lit l'appareil, puis suit la liste en ligne dès que le compte est connecté. */
  async function start() {
    (await L.all('docs') || []).forEach(d => { st.local[d.id] = d; });
    st.ready = true;
    emit('list');
    attach();
    const f = fb();
    if (f && f.auth) f.auth().onAuthStateChanged(() => attach());
    window.addEventListener('online', () => { attach(); pushAll(); });
    window.addEventListener('offline', () => setState('wait'));
  }
  function attach() {
    if (!signed()) { if (st.ref) { st.ref.off(); st.ref = null; } setState('local'); return; }
    if (st.ref) return;
    st.ref = root('index');
    st.ref.on('value', snap => {
      st.index = snap.val() || {}; st.got = true;
      if (!anyDirty()) setState('saved');
      emit('list'); emit('remote', st.index);
      pushAll();
    }, err => { console.warn('Maquettes', err && err.code); st.ref = null; setState('local'); emit('denied', err); });
  }
  const anyDirty = () => Object.values(st.local).some(d => d.dirty);

  /* ---------- Liste ---------- */
  function list() {
    const ids = new Set([...Object.keys(st.index), ...Object.keys(st.local)]);
    return [...ids].map(id => {
      const c = st.index[id], l = st.local[id];
      if (l && !l.dirty && !c && st.got && l.synced) return null;           // supprimée depuis un autre appareil
      const m = c && (!l || (c.updatedAt || 0) >= (l.updatedAt || 0)) ? c : l;
      return { id, name: m.name || 'Sans nom', updatedAt: m.updatedAt || 0, screens: m.screens || 0, comments: m.comments || 0, trashed: m.trashed || 0, here: !!l, waiting: !!(l && l.dirty) };
    }).filter(Boolean).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  const covers = {};
  async function cover(id) {
    const l = st.local[id], c = st.index[id], stamp = Math.max((l && l.updatedAt) || 0, (c && c.updatedAt) || 0);
    if (covers[id] && covers[id].stamp === stamp) return covers[id].src;
    let src = l && l.cover && (l.updatedAt || 0) >= stamp ? l.cover : null;
    if (!src && signed()) { try { src = (await late(root('covers/' + id).once('value'), 20000)).val(); } catch (e) { src = null; } }
    if (!src && l) src = l.cover || null;
    if (src) covers[id] = { stamp, src };
    return src;
  }

  /* ---------- Ouvrir, enregistrer ---------- */
  async function open(id) {
    const c = st.index[id], l = st.local[id];
    if (c && signed() && (!l || !l.data || (!l.dirty && (c.updatedAt || 0) > (l.updatedAt || 0)))) {
      try {
        const v = (await late(root('docs/' + id).once('value'), l && l.data ? 8000 : 40000, 'réseau trop lent')).val();
        if (v) {
          const data = JSON.parse(v);
          await keep(data, { dirty: false, synced: true, meta: c });
          return data;
        }
      } catch (e) { if (!(l && l.data)) throw e; }
    }
    if (l && l.data) return clone(l.data);
    throw new Error(signed() ? 'Maquette introuvable' : 'Connecte-toi à Google dans Handy pour ouvrir cette maquette');
  }
  async function keep(data, { dirty = true, synced, cover: cv, meta } = {}) {
    const old = st.local[data.id] || {};
    const rec = { id: data.id, name: data.name, updatedAt: data.updatedAt, createdAt: data.createdAt, screens: countScreens(data), comments: countComments(data),
      base: meta ? meta.updatedAt || 0 : old.base || 0, assets: Object.keys(data.assets || {}), trashed: meta ? meta.trashed || 0 : old.trashed || 0, dirty, synced: synced != null ? synced : !!old.synced, cover: cv || old.cover || null, data: clone(data) };
    st.local[data.id] = rec;
    await L.put('docs', data.id, rec);
    return rec;
  }
  const countScreens = d => d.pages.reduce((n, p) => n + p.elements.filter(e => (e.type === 'frame' && !e.section) || e.type === 'device').length, 0);
  const countComments = d => d.pages.reduce((n, p) => n + (p.comments || []).filter(c => !c.done).length, 0);

  /** Enregistre sur l'appareil, puis en ligne un peu après. */
  async function save(data, cv) {
    await keep(data, { cover: cv });
    setState(signed() ? 'wait' : 'local');
    clearTimeout(st.pushT);
    st.pushT = setTimeout(pushAll, 1500);
  }
  /** Envoie tout ce qui attend. Un seul envoi à la fois ; ce qui change pendant l'envoi repart après. */
  function pushAll() {
    if (!signed() || !online()) return Promise.resolve();
    if (st.pushing) { st.again = true; return st.pushing; }
    const todo = Object.values(st.local).filter(d => d.dirty);
    if (!todo.length) { if (st.ref) setState('saved'); return Promise.resolve(); }
    setState('wait');
    st.pushing = (async () => {
      for (const d of todo) {
        try { await pushOne(d); } catch (e) { console.warn('Maquettes, envoi :', e && (e.code || e.message)); setState('wait'); setTimeout(pushAll, 20000); }
      }
    })().finally(() => { st.pushing = null; if (st.again) { st.again = false; pushAll(); } else if (!anyDirty()) setState('saved'); });
    return st.pushing;
  }
  async function pushOne(d) {
    const c = st.index[d.id];
    if (c && c.by !== ME && d.base && (c.updatedAt || 0) > d.base && !d.trashed && !c.trashed) {      // changée ailleurs entre-temps : on garde les deux versions
      const copy = clone(d.data); copy.id = uid('m'); copy.name += matchMedia('(pointer: coarse)').matches ? ' (version du téléphone)' : ' (version du PC)'; copy.updatedAt = Date.now();
      const rec = await keep(copy, { dirty: true, synced: false, cover: d.cover });
      delete st.local[d.id]; await L.del('docs', d.id);
      emit('conflict', { id: d.id, copy }); emit('list');
      return pushOne(rec);
    }
    const stamp = d.updatedAt;
    if (!d.trashed) for (const a of d.assets || []) {                     // les images d'abord : la maquette ne pointe jamais dans le vide
      const im = await L.get('images', a);
      if (im && !im.up && im.f) {
        await root('thumbs/' + a).set(im.t || im.f);
        await root('images/' + a).set(im.f);
        im.up = true; await L.put('images', a, im);
      }
    }
    await root('docs/' + d.id).set(JSON.stringify(d.data));
    if (d.cover) await root('covers/' + d.id).set(d.cover);
    await root('index/' + d.id).set({ name: d.name, updatedAt: d.updatedAt, createdAt: d.createdAt || d.updatedAt, screens: d.screens || 0, comments: d.comments || 0, assets: (d.assets || []).join(','), trashed: d.trashed || 0, by: ME });
    const now = st.local[d.id];
    if (now) now.base = stamp;
    if (now && now.updatedAt === stamp) { now.dirty = false; now.synced = true; await L.put('docs', d.id, now); }
  }

  /* ---------- Images ---------- */
  async function putImage(id, full, thumb) { await L.put('images', id, { id, f: full, t: thumb, up: false }); }
  const asking = {};
  /** kind : 't' (petite) ou 'f' (grande). Renvoie une adresse « data: » ou null. */
  function image(id, kind) {
    const k = kind + id;
    return asking[k] || (asking[k] = (async () => {
      const im = await L.get('images', id);
      if (im && im[kind]) return im[kind];
      if (!signed()) return im ? im.f || im.t || null : null;
      const v = (await late(root((kind === 't' ? 'thumbs/' : 'images/') + id).once('value'), 90000)).val();
      if (v) { const cur = (await L.get('images', id)) || { id, up: true }; cur[kind] = v; if (cur.up == null) cur.up = true; await L.put('images', id, cur); }
      return v || null;
    })().finally(() => { delete asking[k]; }));
  }

  /* ---------- Corbeille, copie, suppression ---------- */
  async function setTrashed(id, on) {
    let l = st.local[id];
    if (!l) { await open(id); l = st.local[id]; }
    l.trashed = on ? Date.now() : 0; l.updatedAt = Date.now(); l.data.updatedAt = l.updatedAt; l.dirty = true;
    await L.put('docs', id, l);
    emit('list'); pushAll();
  }
  /** Efface pour de bon la maquette et les images qui ne servent plus à aucune autre. */
  async function purge(id) {
    const l = st.local[id], c = st.index[id];
    const mine = l ? l.assets || [] : String((c && c.assets) || '').split(',').filter(Boolean);
    if (signed()) { await root('index/' + id).remove(); await root('docs/' + id).remove(); await root('covers/' + id).remove(); }
    await dropImages(mine, id);
    delete st.local[id]; delete st.index[id];
    await L.del('docs', id); await L.del('views', id);
    emit('list');
  }
  /** Enlève des images que la maquette `id` n'utilise plus, sauf si une autre maquette s'en sert. */
  async function dropImages(ids, id) {
    const others = new Set();
    Object.keys({ ...st.index, ...st.local }).filter(k => k !== id).forEach(k => {
      (st.local[k] ? st.local[k].assets || [] : []).forEach(a => others.add(a));
      String((st.index[k] && st.index[k].assets) || '').split(',').filter(Boolean).forEach(a => others.add(a));
    });
    for (const a of ids) {
      if (others.has(a)) continue;
      if (signed()) { await root('thumbs/' + a).remove(); await root('images/' + a).remove(); }
      await L.del('images', a);
    }
  }
  async function duplicate(id) {
    const d = await open(id), now = Date.now();
    d.id = uid('m'); d.name = d.name + ' (copie)'; d.createdAt = d.updatedAt = now;
    await keep(d, { dirty: true, synced: false, cover: await cover(id) });
    emit('list'); pushAll();
    return d;
  }
  async function rename(id, name) {
    const d = await open(id); d.name = name; d.updatedAt = Date.now();
    await keep(d, { dirty: true }); emit('list'); pushAll();
  }

  /* ---------- Fichier « .maquette » (copie de secours, ou pour passer une maquette à quelqu'un) ---------- */
  async function pack(data) {
    const images = {};
    for (const a of Object.keys(data.assets || {})) { const f = await image(a, 'f').catch(() => null), t = await image(a, 't').catch(() => null); if (f || t) images[a] = { f: f || t, t: t || f }; }
    return { app: 'handy-maquettes', v: 1, data, images };
  }
  async function unpack(p) {
    if (p && p.pages && p.assets && !p.app) return fromMockupStudio(p);
    if (!p || p.app !== 'handy-maquettes' || !p.data) throw new Error('Ce fichier n’est pas une maquette');
    const d = Store.normalize(clone(p.data));
    if (st.local[d.id] || st.index[d.id]) { d.id = uid('m'); d.name += ' (importée)'; }
    for (const [a, im] of Object.entries(p.images || {})) await putImage(a, im.f, im.t);
    d.updatedAt = Date.now();
    await keep(d, { dirty: true, synced: false, cover: p.cover });
    emit('list'); pushAll();
    return d;
  }
  /** Projet enregistré par Mockup Studio (l'outil du PC) → maquette. */
  async function fromMockupStudio(p) {
    const d = Store.newProject(p.name || 'Projet Mockup Studio');
    const known = new Set(['device', 'rect', 'ellipse', 'line', 'text', 'image', 'icon', 'widget', 'badge', 'connector', 'path']);
    d.pages = p.pages.map(pg => { const n = Store.newPage(pg.name); n.bg = pg.bg || n.bg; n.elements = clone(pg.elements || []).filter(e => known.has(e.type)); n.elements.forEach(e => { if (e.type === 'rect' || e.type === 'image') e.radius = e.radius || 0; }); return n; });
    d.activePageId = d.pages[0].id;
    for (const [a, src] of Object.entries(p.assets || {})) { try { const im = await Assets.prepare(src); d.assets[a] = { w: im.w, h: im.h }; await putImage(a, im.f, im.t); } catch (e) { /* image illisible */ } }
    await keep(d, { dirty: true, synced: false });
    emit('list'); pushAll();
    return d;
  }

  return {
    ME, start, on, list, cover, open, save, keep, pushAll, putImage, image, setTrashed, purge, dropImages, duplicate, rename, pack, unpack, signed,
    get state() { return st.state; }, get ready() { return st.ready; }, entry: id => st.index[id], local: id => st.local[id],
    views: { get: id => L.get('views', id), put: (id, v) => L.put('views', id, v) },
  };
})();
