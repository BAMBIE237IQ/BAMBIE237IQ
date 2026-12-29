// ==================== STUDIO VIDÉO ====================
// Fabrique des Reels « émotion » : une image (ou quelques images dessinées, image par image),
// une musique coupée au bon moment avec fondus, un personnage dont la bouche suit ta voix,
// des sous-titres placés où tu veux, animés, avec des écritures fantaisie. Export vidéo (MP4 si possible).
// Fichiers (images, musiques, voix) : une copie sur chaque appareil (IndexedDB), synchronisée par studio-sync.js.
// Projets, prompts, clés API : Firebase « studio » (privé), donc les mêmes sur téléphone et PC.

let ST = { keys: {}, prompts: {}, projects: {}, files: {} };
let stLoaded = false;             // les projets du compte sont-ils arrivés ? (l'accueil affiche « Chargement… » avant)
let stRef = null, stTab = 'projects', stOpenId = null, stPanel = 'scenes', stSelSub = null, stT = 0, stPlay = null, stRec = null;
const ST_MEDIA = {}, stBlobs = {}, stUrls = {}, stImgs = {}, stBufs = {}, stEnv = {}, stPeaksC = {};
let stMediaLoaded = false, stAC = null, stRefSel = new Set(), stSaveTimer = null, stExportCancel = null;

const ST_FONTS = [['Special Elite', 'Machine à écrire'], ['Patrick Hand', 'Main levée'], ['Permanent Marker', 'Feutre'], ['Caveat', 'Manuscrit'], ['Gloria Hallelujah', 'Crayon d’enfant'], ['Bebas Neue', 'Affiche'], ['Figtree', 'Simple gras']];
const ST_ANIMS = [['none', 'Apparaît d’un coup'], ['fade', 'Fondu'], ['typewriter', 'Machine à écrire'], ['words', 'Mot par mot'], ['up', 'Monte doucement'], ['pop', 'Rebond'], ['boil', 'Trait qui tremble (dessin)'], ['karaoke', 'Karaoké (se colore)']];
const ST_MOTIONS = [['none', 'Fixe'], ['zoom-in', 'Zoom lent avant'], ['zoom-out', 'Zoom lent arrière'], ['pan', 'Glisse sur le côté'], ['shake', 'Caméra qui tremble']];

function stId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function stFmt(s) { s = Math.max(0, +s || 0); const m = Math.floor(s / 60); return m + ':' + (s % 60).toFixed(1).padStart(4, '0'); }
function stCtx() { if (!stAC) stAC = new (window.AudioContext || window.webkitAudioContext)(); return stAC; }
function stRand(n) { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }

// ---------- Sauvegarde : tout de suite en local, puis Firebase ----------
function stSet(path, val) {
    const parts = path.split('/'); let o = ST;
    parts.slice(0, -1).forEach(k => { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    if (val === null) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = val;
    try { localStorage.setItem('handy-studio', JSON.stringify(ST)); } catch (e) {}
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && firebase.auth().currentUser) {
        firebase.database().ref('studio/' + path).set(val === undefined ? null : JSON.parse(JSON.stringify(val))).catch(err => toast('⚠️ Studio pas enregistré en ligne : ' + (err && err.code || err)));
    }
}
try { const c = JSON.parse(localStorage.getItem('handy-studio')); if (c) ST = { keys: c.keys || {}, prompts: c.prompts || {}, projects: c.projects || {}, files: c.files || {} }; } catch (e) {}
function attachStudioSync() {
    if (typeof firebase === 'undefined' || !firebase.apps.length) return;
    if (stRef) stRef.off('value');
    stRef = firebase.database().ref('studio');
    stRef.on('value', snap => {
        const d = snap.val() || {};
        const editing = stOpenId && ST.projects[stOpenId];
        ST = { keys: d.keys || {}, prompts: d.prompts || {}, projects: d.projects || {}, files: d.files || {} };
        stLoaded = true;
        if (editing && stSaveTimer) ST.projects[stOpenId] = editing;   // ne pas écraser ce que tu es en train de modifier
        try { localStorage.setItem('handy-studio', JSON.stringify(ST)); } catch (e) {}
        if (S.currentView === 'studio' && !stPlay && !document.querySelector('#studioView :focus')) renderStudio();
        homeTouch();
        stSync();
    }, err => console.warn('Studio', err && err.code));
}

// ---------- Fichiers sur l'appareil (IndexedDB) ----------
let stDbP = null;
function stDb() {
    return stDbP || (stDbP = new Promise((res, rej) => {
        const r = indexedDB.open('handy-studio', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('media', { keyPath: 'id' });
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
}
async function stDbDo(mode, fn) {
    const db = await stDb();
    return new Promise((res, rej) => { const tx = db.transaction('media', mode); const q = fn(tx.objectStore('media')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); });
}
async function stLoadMedia() {
    if (stMediaLoaded) return;
    try {
        const all = await stDbDo('readonly', s => s.getAll()) || [];
        all.forEach(r => { stBlobs[r.id] = r.blob; const { blob, ...m } = r; ST_MEDIA[r.id] = m; });
    } catch (e) { console.warn('studio media', e); }
    stMediaLoaded = true;
}
function stUrl(id) { if (!stUrls[id] && stBlobs[id]) stUrls[id] = URL.createObjectURL(stBlobs[id]); return stUrls[id] || ''; }
function stImgP(id) {
    if (!id || !stBlobs[id]) return Promise.resolve(null);
    if (!stImgs[id]) { const im = new Image(); stImgs[id] = im; im._p = new Promise(r => { im.onload = () => { r(im); stRedraw(); }; im.onerror = () => r(null); }); im.src = stUrl(id); }
    return stImgs[id]._p;
}
function stImg(id) { if (!id || !stBlobs[id]) return null; stImgP(id); const im = stImgs[id]; return im && im.complete && im.naturalWidth ? im : null; }
async function stBuf(id) {
    if (!id || !stBlobs[id]) return null;
    if (stBufs[id]) return stBufs[id];
    const b = await stCtx().decodeAudioData(await stBlobs[id].arrayBuffer());
    stBufs[id] = b; stEnv[id] = stEnvelope(b);
    return b;
}
// Volume de la voix, 60 fois par seconde (sert à faire bouger la bouche)
function stEnvelope(b) {
    const ch = b.getChannelData(0), step = Math.max(1, Math.floor(b.sampleRate / 60)), n = Math.ceil(ch.length / step), e = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = i * step; j < Math.min(ch.length, (i + 1) * step); j += 4) { s += ch[j] * ch[j]; c++; } e[i] = Math.sqrt(s / Math.max(1, c)); }
    const sorted = Array.from(e).sort((a, b) => a - b); const ref = sorted[Math.floor(sorted.length * .95)] || 1;
    for (let i = 0; i < n; i++) e[i] = Math.min(1, e[i] / (ref || 1));
    return e;
}
function stPeaks(id, n = 500) {
    const b = stBufs[id]; if (!b) return null;
    if (stPeaksC[id]) return stPeaksC[id];
    const ch = b.getChannelData(0), step = Math.floor(ch.length / n), p = new Float32Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step; j += 16) m = Math.max(m, Math.abs(ch[j] || 0)); p[i] = m; }
    return stPeaksC[id] = p;
}
async function stAddMedia(file, kind) {
    const id = stId();
    const rec = { id, kind, name: (file.name || kind).replace(/\.[^.]+$/, '').slice(0, 80), mime: file.type, size: file.size, at: Date.now(), blob: file };
    if (kind !== 'image') {
        try { const b = await stCtx().decodeAudioData(await file.arrayBuffer()); rec.dur = b.duration; stBufs[id] = b; stEnv[id] = stEnvelope(b); }
        catch (e) { toast(`« ${file.name} » : ce son ne peut pas être lu`); return null; }
    }
    try { await stDbDo('readwrite', s => s.put(rec)); } catch (e) { toast('Mémoire de l’appareil pleine'); return null; }
    stBlobs[id] = file; const { blob, ...m } = rec; ST_MEDIA[id] = m;
    stSync();
    return id;
}
async function stImport(files, kind) {
    const list = [...(files || [])].filter(f => kind === 'image' ? /^image\//.test(f.type) : /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|wav|ogg|aac|opus|flac|webm)$/i.test(f.name));
    if (!list.length) { toast(kind === 'image' ? 'Choisis des images' : 'Choisis des fichiers audio (mp3, m4a, wav…)'); return []; }
    toast(`⏳ Import de ${list.length} fichier${list.length > 1 ? 's' : ''}…`);
    const ids = [];
    for (const f of list) { const id = await stAddMedia(f, kind); if (id) ids.push(id); }
    if (ids.length) toast(`✓ ${ids.length} ajouté${ids.length > 1 ? 's' : ''}`);
    renderStudio();
    return ids;
}
function stPickFiles(kind, cb) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true;
    inp.accept = kind === 'image' ? 'image/*' : 'audio/*,.mp3,.m4a,.wav,.ogg,.aac,.opus,.flac';
    inp.onchange = async () => { const ids = await stImport(inp.files, kind); if (cb) cb(ids); };
    inp.click();
}
async function stDelMedia(id) {
    const m = ST_MEDIA[id]; if (!m) return;
    const used = Object.values(ST.projects || {}).filter(P => JSON.stringify(P).includes(id)).map(P => P.name);
    if (!confirm(`Supprimer « ${m.name} » de tous tes appareils ?${used.length ? `\nIl est utilisé dans : ${used.join(', ')}` : ''}`)) return;
    await stForget(id);
    if ((ST.files || {})[id]) { stSet('files/' + id, { del: Date.now() }); if (stSyncUser()) stCloud('DELETE', id).catch(() => {}); }
    renderStudio();
}
function stMediaList(kind) { return Object.values(ST_MEDIA).filter(m => m.kind === kind).sort((a, b) => b.at - a.at); }

// ---------- Projets ----------
function stSub(o) { return { id: stId(), text: 'Ton texte ici', start: 0, end: 3, x: .5, y: .3, size: .05, width: .8, font: 'Special Elite', color: '#ffffff', hl: '#f5b544', stroke: '#000000', strokeW: 0, shadow: true, box: false, upper: false, anim: 'fade', ...o }; }
function stScene(o) { return { id: stId(), imgs: [], fps: 3, dur: 3, motion: 'none', bw: false, grain: true, vignette: false, boil: false, mouth: { on: false, x: .5, y: .45, size: .07 }, ...o }; }
function stNewProject(style) {
    const id = stId();
    const still = style === 'still';
    const P = {
        id, style, name: still ? 'Image + musique' : 'Scène parlée', at: Date.now(), ratio: '9:16', trans: still ? 'cut' : 'fade', transDur: .25, fadeStart: .5, fadeEnd: 1.5, bitrate: 8,
        scenes: still ? [stScene({ dur: 15, motion: 'zoom-in', grain: true, vignette: true })]
            : [stScene({ dur: 2.5, boil: true, bg: '#9e9ea1', mouth: { on: true, x: .5, y: .42, size: .06 } }), stScene({ dur: 3, boil: true, bg: '#9e9ea1', mouth: { on: true, x: .5, y: .42, size: .06 } }), stScene({ dur: 12, boil: true, bg: '#9e9ea1' })],
        music: { id: '', from: 0, at: still ? 0 : 5.5, vol: .9, fadeIn: still ? 1.5 : 2.5, fadeOut: 2 },
        voices: [],
        mouthStyle: { kind: 'ink', color: '#111111', patch: '', tongue: true, subs: true, imgs: {} },
        subs: still ? [stSub({ text: 'It’s only that I don’t want you here', start: 1.5, end: 7, y: .3, size: .032, width: .62, anim: 'typewriter' })]
            : [stSub({ text: 'And all I am', start: 6.5, end: 11, y: .56, size: .07, font: 'Patrick Hand', color: '#111111', shadow: false, upper: true, anim: 'boil' })]
    };
    stSet('projects/' + id, P);
    stOpen(id);
}
function stNorm(P) {
    P.scenes = (P.scenes || []).filter(Boolean).map(s => ({ ...stScene(), ...s, imgs: (s.imgs || []).filter(Boolean), mouth: { on: false, x: .5, y: .45, size: .07, ...(s.mouth || {}) } }));
    if (!P.scenes.length) P.scenes.push(stScene());
    P.voices = (P.voices || []).filter(Boolean); P.subs = (P.subs || []).filter(Boolean).map(s => ({ ...stSub(), ...s }));
    P.music = { id: '', from: 0, at: 0, vol: .9, fadeIn: 1, fadeOut: 2, ...(P.music || {}) };
    P.mouthStyle = { kind: 'ink', color: '#111111', patch: '', tongue: true, subs: true, ...(P.mouthStyle || {}), imgs: { ...((P.mouthStyle || {}).imgs || {}) } };
    return P;
}
function stP() { const P = ST.projects[stOpenId]; return P ? stNorm(P) : null; }
function stSave() {
    const P = ST.projects[stOpenId]; if (!P) return;
    P.at = Date.now();
    try { localStorage.setItem('handy-studio', JSON.stringify(ST)); } catch (e) {}
    clearTimeout(stSaveTimer);
    stSaveTimer = setTimeout(() => { stSaveTimer = null; stSet('projects/' + P.id, P); }, 700);
}
function stOpen(id) { stOpenId = id; stT = 0; stPanel = 'scenes'; stSelSub = null; renderStudio(); }
function stClose() { stStop(); if (stSaveTimer) { clearTimeout(stSaveTimer); stSaveTimer = null; const P = ST.projects[stOpenId]; if (P) stSet('projects/' + P.id, P); } stOpenId = null; renderStudio(); }
function stDupProject(id) { const P = JSON.parse(JSON.stringify(ST.projects[id])); P.id = stId(); P.name += ' (copie)'; P.at = Date.now(); stSet('projects/' + P.id, P); renderStudio(); }
function stDelProject(id) { if (!confirm(`Supprimer le projet « ${ST.projects[id].name} » ?`)) return; stSet('projects/' + id, null); renderStudio(); }

function stDims(P) { return P.ratio === '1:1' ? [1080, 1080] : P.ratio === '4:5' ? [1080, 1350] : [1080, 1920]; }
function stTotal(P) { return Math.max(.5, P.scenes.reduce((a, s) => a + Math.max(0, +s.dur || 0), 0)); }
function stSceneAt(P, t) {
    let a = 0;
    for (let i = 0; i < P.scenes.length; i++) { const s = P.scenes[i], d = Math.max(0, +s.dur || 0); if (t < a + d || i === P.scenes.length - 1) return { s, i, start: a, local: t - a }; a += d; }
    return null;
}

// ---------- Dessin d'une image de la vidéo ----------
let stGrain = null;
function stGrainTile() {
    if (stGrain) return stGrain;
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const d = x.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0); return stGrain = c;
}
function stDrawFrame(ctx, P, t, W, H, boxes) {
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const total = stTotal(P), cur = stSceneAt(P, t);
    if (cur) {
        stDrawScene(ctx, cur.s, cur.local, W, H, 1, t);
        const td = +P.transDur || .25;
        if (P.trans === 'fade' && cur.i > 0 && cur.local < td) { const prev = P.scenes[cur.i - 1]; stDrawScene(ctx, prev, (+prev.dur || 0) + cur.local, W, H, 1 - cur.local / td, t); }
        stDrawMouth(ctx, P, cur.s, t, W, H, boxes, cur.local);
    }
    P.subs.forEach(s => { if (t >= +s.start && t < +s.end) stDrawSub(ctx, s, t, W, H, boxes); });
    const fs = +P.fadeStart || 0, fe = +P.fadeEnd || 0; let k = 0;
    if (fs > 0 && t < fs) k = 1 - t / fs;
    if (fe > 0 && t > total - fe) k = Math.max(k, (t - (total - fe)) / fe);
    if (k > 0) { ctx.globalAlpha = Math.min(1, k); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    ctx.restore();
}
/** Zoom, glissement et tremblement de l'image à cet instant (la bouche suit le même mouvement). */
function stMove(s, local, t, W) {
    const d = Math.max(.1, +s.dur || 1), p = Math.min(1, Math.max(0, local / d)), e = p * p * (3 - 2 * p);
    let sc = 1, dx = 0, dy = 0, rot = 0;
    if (s.motion === 'zoom-in') sc = 1 + .12 * e; else if (s.motion === 'zoom-out') sc = 1.12 - .12 * e;
    else if (s.motion === 'pan') { sc = 1.12; dx = (e - .5) * .09 * W; }
    else if (s.motion === 'shake') { const n = Math.floor(t * 12); dx = (stRand(n) - .5) * W * .012; dy = (stRand(n + 7) - .5) * W * .012; sc = 1.03; }
    if (s.boil) { const n = Math.floor(t * 8); dx += (stRand(n + 3) - .5) * W * .004; dy += (stRand(n + 11) - .5) * W * .004; rot = (stRand(n + 5) - .5) * .005; sc = Math.max(sc, 1.012); }
    return { sc, dx, dy, rot };
}
function stDrawScene(ctx, s, local, W, H, alpha, t) {
    const imgs = s.imgs || []; let id = imgs[0];
    if (imgs.length > 1) id = imgs[Math.floor(Math.max(0, local) * Math.max(.5, +s.fps || 3)) % imgs.length];
    const im = stImg(id);
    const { sc, dx, dy, rot } = stMove(s, local, t, W);
    ctx.save(); ctx.globalAlpha = alpha;
    if (s.bw) ctx.filter = 'grayscale(1) contrast(1.06)';
    ctx.translate(W / 2 + dx, H / 2 + dy); ctx.rotate(rot); ctx.scale(sc, sc);
    if (im) { const r = Math.max(W / im.naturalWidth, H / im.naturalHeight), iw = im.naturalWidth * r, ih = im.naturalHeight * r; ctx.drawImage(im, -iw / 2, -ih / 2, iw, ih); }
    else if (s.bg && !id) { ctx.fillStyle = s.bg; ctx.fillRect(-W / 2 - 20, -H / 2 - 20, W + 40, H + 40); }
    else {
        const g = ctx.createLinearGradient(0, -H / 2, 0, H / 2); g.addColorStop(0, '#2b2d42'); g.addColorStop(1, '#0d0d10');
        ctx.fillStyle = g; ctx.fillRect(-W / 2, -H / 2, W, H);
        ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = `700 ${W * .038}px Figtree, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText(id ? stMissing(id, 'L’image arrive…', 'Image absente sur cet appareil') : '+ Ajoute une image (onglet Images)', 0, 0);
    }
    ctx.restore();
    ctx.save(); ctx.globalAlpha = alpha;
    if (s.vignette) { const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .32, W / 2, H / 2, Math.max(W, H) * .72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.6)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    if (s.grain) {
        const n = Math.floor(t * 24), k = W / 540;
        ctx.globalAlpha = alpha * .08; ctx.globalCompositeOperation = 'overlay';
        ctx.scale(k, k); ctx.translate(-stRand(n) * 256, -stRand(n + 1) * 256);
        ctx.fillStyle = ctx.createPattern(stGrainTile(), 'repeat'); ctx.fillRect(0, 0, W / k + 256, H / k + 256);
    }
    ctx.restore();
}
// Niveau de la voix à l'instant t (0 = bouche fermée, 1 = grande ouverte)
function stVoiceLevel(P, t) {
    let lv = 0, any = false;
    for (const v of P.voices) {
        const env = stEnv[v.id]; if (!env) { if (v.id && stBlobs[v.id]) stBuf(v.id).catch(() => {}); continue; }
        const lt = t - (+v.at || 0);
        if (lt >= 0 && lt < env.length / 60) { any = true; lv = Math.max(lv, env[Math.floor(lt * 60)] || 0); }
    }
    if (!any && P.mouthStyle.music) { any = true; lv = stSingLevel(P, t); }
    if (!any && P.mouthStyle.subs && !P.voices.length) {
        const s = P.subs.find(s => t >= +s.start && t < +s.end);
        if (s) { any = true; lv = [.1, .7, 1, .35, .85, .15, .6][Math.floor(stRand(Math.floor(t * 9)) * 7)]; }
    }
    return any ? lv : 0;
}
function stMouthShape(lv, t) { if (lv < .12) return 'closed'; if (lv < .42) return 'mid'; return stRand(Math.floor(t * 7)) < .3 ? 'o' : 'open'; }
function stDrawMouth(ctx, P, s, t, W, H, boxes, local) {
    const m = s.mouth; if (!m || !m.on) return;
    const ms = P.mouthStyle, sh = stMouthShape(stVoiceLevel(P, t), t);
    const mv = stMove(s, local, t, W), ox = (m.x - .5) * W * mv.sc, oy = (m.y - .5) * H * mv.sc, co = Math.cos(mv.rot), si = Math.sin(mv.rot);
    const cx = W / 2 + mv.dx + ox * co - oy * si, cy = H / 2 + mv.dy + ox * si + oy * co, w = (+m.size || .06) * W * mv.sc;
    if (boxes) boxes.push({ type: 'mouth', id: s.id, x: cx - w * .8, y: cy - w * .6, w: w * 1.6, h: w * 1.2 });
    ctx.save();
    if (ms.patch) { ctx.fillStyle = ms.patch; ctx.beginPath(); ctx.ellipse(cx, cy, w * .62, w * .42, 0, 0, 7); ctx.fill(); }
    if (ms.kind === 'img') {
        const id = ms.imgs[sh] || (sh === 'o' ? ms.imgs.open : sh === 'mid' ? ms.imgs.open : '') || ms.imgs.closed, im = stImg(id);
        if (im) { const r = w * 1.2 / im.naturalWidth; ctx.drawImage(im, cx - im.naturalWidth * r / 2, cy - im.naturalHeight * r / 2, im.naturalWidth * r, im.naturalHeight * r); }
        ctx.restore(); return;
    }
    const col = ms.color || '#111';
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(1.5, w * .09); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (sh === 'closed') { ctx.moveTo(cx - w * .42, cy); ctx.quadraticCurveTo(cx, cy + w * .07, cx + w * .42, cy); ctx.stroke(); }
    else {
        if (sh === 'mid') ctx.ellipse(cx, cy, w * .3, w * .12, 0, 0, 7);
        else if (sh === 'open') ctx.ellipse(cx, cy + w * .04, w * .32, w * .25, 0, 0, 7);
        else ctx.ellipse(cx, cy, w * .15, w * .2, 0, 0, 7);
        ctx.fill();
        if (ms.tongue && sh !== 'mid') { ctx.save(); ctx.clip(); ctx.fillStyle = '#b4493a'; ctx.beginPath(); ctx.ellipse(cx, cy + w * (sh === 'o' ? .16 : .22), w * .2, w * .1, 0, 0, 7); ctx.fill(); ctx.restore(); }
    }
    ctx.restore();
}
function stWrap(ctx, text, maxW) {
    const out = [];
    String(text).split('\n').forEach(par => {
        let line = '';
        par.split(/\s+/).filter(Boolean).forEach(w => { const tr = line ? line + ' ' + w : w; if (ctx.measureText(tr).width > maxW && line) { out.push(line); line = w; } else line = tr; });
        out.push(line);
    });
    return out;
}
function stRound(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function stDrawSub(ctx, s, t, W, H, boxes) {
    const local = t - s.start, rest = s.end - t, dur = Math.max(.05, s.end - s.start);
    const px = Math.max(6, (+s.size || .05) * W), font = s.font || 'Figtree';
    ctx.save();
    ctx.font = `${font === 'Figtree' ? 800 : 400} ${px}px "${font}", sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const txt = s.upper ? String(s.text || '').toUpperCase() : String(s.text || '');
    const lines = stWrap(ctx, txt, (+s.width || .8) * W), lh = px * 1.25, cx = s.x * W, cy = s.y * H, top = cy - (lines.length - 1) * lh / 2;
    let alpha = 1, dy = 0, sc = 1, jx = 0, jy = 0, rot = 0, chars = Infinity, words = Infinity, kp = -1;
    const ein = Math.min(1, local / .35), eo = Math.min(1, rest / .25);
    switch (s.anim) {
        case 'fade': alpha = Math.min(ein, eo); break;
        case 'typewriter': chars = Math.floor(local * 17); alpha = eo; break;
        case 'words': words = Math.floor(local / .24) + 1; alpha = eo; break;
        case 'up': alpha = Math.min(ein, eo); dy = Math.pow(1 - ein, 3) * px * .9; break;
        case 'pop': { const x = ein - 1; sc = 1 + 2.7 * x * x * x + 1.7 * x * x; alpha = Math.min(1, local / .1, eo); break; }
        case 'boil': { const n = Math.floor(t * 8) * 3 + String(s.id).length; jx = (stRand(n) - .5) * px * .07; jy = (stRand(n + 1) - .5) * px * .07; rot = (stRand(n + 2) - .5) * .035; alpha = eo; break; }
        case 'karaoke': kp = Math.min(1, local / (dur * .9)); alpha = Math.min(ein, eo); break;
    }
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(cx + jx, cy + dy + jy); ctx.rotate(rot); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    let maxw = 0; lines.forEach(l => maxw = Math.max(maxw, ctx.measureText(l).width));
    const bx = cx - maxw / 2 - px * .4, by = top - lh / 2 - px * .1, bw = maxw + px * .8, bh = lines.length * lh + px * .2;
    if (boxes) boxes.push({ type: 'sub', id: s.id, x: bx, y: by, w: bw, h: bh });
    if (s.box) { ctx.fillStyle = s.boxColor || 'rgba(0,0,0,.55)'; stRound(ctx, bx, by, bw, bh, px * .25); ctx.fill(); }
    if (s.shadow) { ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = px * .25; ctx.shadowOffsetY = px * .05; }
    const totalChars = lines.join('').length || 1;
    let left = chars, wi = 0, cc = 0;
    lines.forEach((line, i) => {
        const y = top + i * lh, x0 = cx - ctx.measureText(line).width / 2;
        let L = line;
        if (chars !== Infinity) { if (left <= 0) return; L = line.slice(0, left); left -= line.length; }
        if (words !== Infinity) { const ws = line.split(' '), k = Math.min(ws.length, words - wi); wi += ws.length; if (k <= 0) return; L = ws.slice(0, k).join(' '); }
        if (+s.strokeW > 0) { ctx.save(); ctx.shadowColor = 'transparent'; ctx.lineWidth = +s.strokeW * px * .1; ctx.strokeStyle = s.stroke || '#000'; ctx.lineJoin = 'round'; ctx.strokeText(L, x0, y); ctx.restore(); }
        ctx.fillStyle = s.color || '#fff';
        if (kp >= 0) {
            ctx.fillText(line, x0, y);
            const n = Math.floor(kp * totalChars - cc);
            if (n > 0) { ctx.save(); ctx.shadowColor = 'transparent'; ctx.fillStyle = s.hl || '#f5b544'; ctx.fillText(line.slice(0, n), x0, y); ctx.restore(); }
            cc += line.length;
        } else ctx.fillText(L, x0, y);
    });
    ctx.restore();
}

// ---------- Aperçu, lecture ----------
let stBoxes = [];
function stRedraw() {
    const c = document.getElementById('stCanvas'), P = stOpenId && stP(); if (!c || !P) return;
    const [W, H] = stDims(P), w = Math.round(W / 2), h = Math.round(H / 2);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    stBoxes = [];
    stDrawFrame(c.getContext('2d'), P, stT, w, h, stBoxes);
    const sel = stBoxes.find(b => b.type === 'sub' && b.id === stSelSub) || (stPanel === 'mouth' && stBoxes.find(b => b.type === 'mouth'));
    if (sel && !stPlay) { const x = c.getContext('2d'); x.save(); x.strokeStyle = '#f5b544'; x.setLineDash([6, 4]); x.lineWidth = 2; x.strokeRect(sel.x, sel.y, sel.w, sel.h); x.restore(); }
    const total = stTotal(P);
    const lab = document.getElementById('stTime'); if (lab) lab.textContent = `${stFmt(stT)} / ${stFmt(total)}`;
    const rg = document.getElementById('stSeek'); if (rg && document.activeElement !== rg) { rg.max = total; rg.value = stT; }
    const ph = document.getElementById('stPlayhead'); if (ph) ph.style.left = `calc(64px + (100% - 64px) * ${Math.min(1, stT / total)})`;
}
async function stPrepare(P) {
    const ids = new Set(); P.scenes.forEach(s => s.imgs.forEach(i => ids.add(i)));
    Object.values(P.mouthStyle.imgs || {}).forEach(i => i && ids.add(i));
    await Promise.all([...ids].map(stImgP));
    await Promise.all([P.music.id, ...P.voices.map(v => v.id)].filter(Boolean).map(id => stBuf(id).catch(() => null)));
    if (document.fonts) await Promise.all([...new Set(P.subs.map(s => s.font))].map(f => document.fonts.load(`40px "${f}"`).catch(() => {})));
}
function stSchedule(ac, dest, P, t0) {
    const nodes = [], now = ac.currentTime + .06, total = stTotal(P), m = P.music;
    const b = m.id && stBufs[m.id];
    if (b) {
        const at = +m.at || 0, from = +m.from || 0, vol = +m.vol, fi = +m.fadeIn || 0, fo = +m.fadeOut || 0, end = total;
        const val = x => { if (x < at) return 0; let v = vol; if (fi > 0 && x < at + fi) v = vol * (x - at) / fi; if (fo > 0 && x > end - fo) v = Math.min(v, vol * Math.max(0, (end - x) / fo)); return Math.max(0, v); };
        const st = Math.max(t0, at), off = from + (st - at);
        if (off < b.duration && st < end) {
            const g = ac.createGain(); g.connect(dest);
            const src = ac.createBufferSource(); src.buffer = b; src.connect(g);
            const when = now + (st - t0);
            g.gain.setValueAtTime(val(st), when);
            [at + fi, end - fo, end].filter(x => x > st).sort((a, c) => a - c).forEach(x => g.gain.linearRampToValueAtTime(val(x), now + (x - t0)));
            src.start(when, off); src.stop(now + (end - t0) + .05); nodes.push(src);
        }
    }
    P.voices.forEach(v => {
        const vb = stBufs[v.id]; if (!vb) return;
        const at = +v.at || 0; if (t0 >= at + vb.duration || at >= total) return;
        const g = ac.createGain(); g.gain.value = v.vol == null ? 1 : +v.vol; g.connect(dest);
        const src = ac.createBufferSource(); src.buffer = vb; src.connect(g);
        if (t0 < at) src.start(now + (at - t0)); else src.start(now, t0 - at);
        src.stop(now + (total - t0) + .05); nodes.push(src);
    });
    return { nodes, start: now, t0 };
}
async function stTogglePlay() {
    if (stPlay) { stStop(); return; }
    const P = stP(); if (!P) return;
    const ac = stCtx(); ac.resume();
    await stPrepare(P);
    if (stT >= stTotal(P) - .05) stT = 0;
    stPlay = { ...stSchedule(ac, ac.destination, P, stT), ac };
    stPlayBtn(); stLoop();
}
function stLoop() {
    if (!stPlay) return;
    const P = stP(); if (!P) { stStop(); return; }
    stT = Math.max(stPlay.t0, stPlay.t0 + (stPlay.ac.currentTime - stPlay.start));
    if (stT >= stTotal(P)) { stT = stTotal(P); stStop(); return; }
    stRedraw(); requestAnimationFrame(stLoop);
}
function stStop() { if (stPlay) { stPlay.nodes.forEach(n => { try { n.stop(); } catch (e) {} }); stPlay = null; } stPlayBtn(); stRedraw(); }
function stPlayBtn() { const b = document.getElementById('stPlayBtn'); if (b) b.innerHTML = `<span class="material-icons-outlined">${stPlay ? 'pause' : 'play_arrow'}</span>`; }
function stSeek(v) { const was = !!stPlay; if (was) stStop(); stT = Math.max(0, +v || 0); stRedraw(); if (was) stTogglePlay(); }
function stSeekBy(d) { stSeek(stT + d); }

// Glisser les sous-titres et la bouche directement sur l'aperçu
function stCanvasEvents(c) {
    let drag = null;
    const pos = e => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * c.width, y: (e.clientY - r.top) / r.height * c.height }; };
    c.addEventListener('pointerdown', e => {
        if (stPlay) stStop();
        const p = pos(e), P = stP();
        const hit = [...stBoxes].reverse().find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
        if (!hit) return;
        e.preventDefault(); c.setPointerCapture(e.pointerId);
        const obj = hit.type === 'sub' ? P.subs.find(s => s.id === hit.id) : (P.scenes.find(s => s.id === hit.id) || {}).mouth;
        if (!obj) return;
        drag = { obj, sx: p.x, sy: p.y, ox: obj.x, oy: obj.y };
        if (hit.type === 'sub' && stSelSub !== hit.id) { stSelSub = hit.id; stPanel = 'subs'; renderStudioPanel(); }
        stRedraw();
    });
    c.addEventListener('pointermove', e => {
        if (!drag) return; const p = pos(e);
        drag.obj.x = Math.min(1, Math.max(0, drag.ox + (p.x - drag.sx) / c.width));
        drag.obj.y = Math.min(1, Math.max(0, drag.oy + (p.y - drag.sy) / c.height));
        stRedraw();
    });
    const up = () => { if (drag) { drag = null; stSave(); } };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
}

// ---------- Modifier une valeur depuis un champ (data-k="scenes.0.dur") ----------
function stSetPath(obj, path, val) { const k = path.split('.'); let o = obj; k.slice(0, -1).forEach(x => { if (o[x] == null) o[x] = {}; o = o[x]; }); o[k[k.length - 1]] = val; }
function stBind(el) {
    const P = ST.projects[stOpenId]; if (!P) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.t === 'num') { v = parseFloat(String(v).replace(',', '.')); if (isNaN(v)) return; if (el.dataset.min != null) v = Math.max(+el.dataset.min, v); }
    stSetPath(P, el.dataset.k, v); if (el.dataset.k === 'ratio') stPackRatio(P);
    const out = el.parentElement && el.parentElement.querySelector('output'); if (out) out.textContent = el.dataset.fmt === 'pct' ? Math.round(v * 100) + ' %' : el.dataset.fmt === 's' ? (+v).toFixed(1) + ' s' : v;
    stSave(); stRedraw(); stRenderTimeline();
    if (el.dataset.re) renderStudioPanel();
}
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#studioView') && e.target.dataset && e.target.dataset.k) stBind(e.target); });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#studioView') && e.target.dataset && e.target.dataset.k && (e.target.tagName === 'SELECT' || e.target.type === 'checkbox' || e.target.dataset.re)) stBind(e.target); });

// ---------- Écran principal ----------
function renderStudio() {
    const v = document.getElementById('studioView'); if (!v) return;
    stLoadFonts();
    if (!stMediaLoaded) { v.innerHTML = '<p class="st-empty">Chargement…</p>'; stLoadMedia().then(() => { renderStudio(); stSync(); }); return; }
    if (stOpenId && ST.projects[stOpenId]) { renderStudioEditor(v); return; }
    stOpenId = null;
    const tabs = [['projects', 'movie', 'Projets'], ['images', 'image', 'Images'], ['music', 'library_music', 'Musiques'], ['voice', 'mic', 'Voix'], ['prompts', 'auto_awesome', 'Prompts'], ['keys', 'key', 'Clés API']];
    v.innerHTML = `<div class="section-header"><div><h2 class="section-title"><span class="material-icons-outlined">movie_filter</span> Studio vidéo</h2>
        <p class="st-sub">Une image, une musique qui touche, un personnage qui parle, des sous-titres. Export en vidéo pour Instagram / TikTok.</p></div></div>
        <div class="st-tabs">${tabs.map(([k, i, l]) => `<button class="${stTab === k ? 'active' : ''}" onclick="stTab='${k}';renderStudio()"><span class="material-icons-outlined">${i}</span>${l}</button>`).join('')}</div>
        <div class="st-tabbody">${({ projects: stProjectsHtml, images: stImagesHtml, music: () => stAudioHtml('music'), voice: () => stAudioHtml('voice'), prompts: stPromptsHtml, keys: stKeysHtml })[stTab]()}</div>${stSyncHtml()}`;
}
function stProjectsHtml() {
    const list = Object.values(ST.projects || {}).filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
    return `<div class="st-row"><button class="btn-primary" onclick="stQuick()"><span class="material-icons-outlined">add</span> Nouvelle vidéo : une image et un son</button></div>
    <div class="st-templates">
        <button class="st-tpl st-tpl-still" onclick="stNewProject('still')"><span class="st-tpl-art"><i></i></span><b>Style 1 · Image + musique</b><small>Une belle image qui bouge à peine (zoom lent, grain, vignette), une musique triste coupée au bon moment avec fondus, une phrase qui s’écrit.</small><em>+ Nouveau</em></button>
        <button class="st-tpl st-tpl-scene" onclick="stNewProject('scene')"><span class="st-tpl-art"><i></i></span><b>Style 2 · Scène parlée</b><small>2 ou 3 dessins image par image, ton personnage parle (sa bouche suit ta voix), puis la musique démarre et le texte au trait apparaît.</small><em>+ Nouveau</em></button>
    </div>
    <h3 class="st-h3">Mes projets <span>${list.length}</span></h3>
    ${list.length ? `<div class="st-plist">${list.map(P => { stNorm(P); const im = P.scenes[0].imgs[0];
        return `<div class="st-pcard"><button class="st-pthumb" onclick="stOpen('${P.id}')">${im && stBlobs[im] ? `<img src="${stUrl(im)}" alt="">` : '<span class="material-icons-outlined">movie</span>'}</button>
        <div class="st-pinfo" onclick="stOpen('${P.id}')"><b>${escHtml(P.name)}</b><small>${P.style === 'still' ? 'Image + musique' : 'Scène parlée'} · ${stFmt(stTotal(P))} · ${P.subs.length} sous-titre${P.subs.length > 1 ? 's' : ''}</small></div>
        <button class="icon-btn" onclick="stDupProject('${P.id}')" title="Dupliquer"><span class="material-icons-outlined">content_copy</span></button>
        <button class="icon-btn" onclick="stDelProject('${P.id}')" title="Supprimer"><span class="material-icons-outlined">delete</span></button></div>`; }).join('')}</div>` : '<p class="st-empty">Choisis un style ci-dessus pour commencer ta première vidéo.</p>'}
`;
}
function stImagesHtml() {
    const imgs = stMediaList('image'), prompts = Object.values(ST.prompts || {}).filter(Boolean);
    return `<div class="st-row"><button class="btn-primary" onclick="stPickFiles('image')"><span class="material-icons-outlined">upload</span> Importer des images</button>${stPackButton()}</div>
    <div class="st-card st-gen">
        <b><span class="material-icons-outlined">auto_awesome</span> Créer une image avec l’IA</b>
        ${prompts.length ? `<select id="stGenPick" class="fin-input" onchange="if(this.value){document.getElementById('stGenPrompt').value=ST.prompts[this.value].text}"><option value="">Choisir un de mes prompts…</option>${prompts.map(p => `<option value="${p.id}">${escHtml(p.title)}</option>`).join('')}</select>` : ''}
        <textarea id="stGenPrompt" class="fin-input" rows="3" placeholder="Décris l’image : ex. « mon personnage au sweat jaune, assis seul au bord d’une piscine la nuit, ville au loin, couleurs violettes, aplats doux »"></textarea>
        <p class="st-hint">${stRefSel.size ? `🎯 ${stRefSel.size} image${stRefSel.size > 1 ? 's' : ''} de référence choisie${stRefSel.size > 1 ? 's' : ''} (ton personnage) : l’IA garde son style. ` : 'Astuce : touche ⭐ sur tes dessins ci-dessous pour que l’IA garde ton personnage. '}Format vertical 9:16.</p>
        <button class="btn-primary" id="stGenBtn" onclick="stGenImage()"><span class="material-icons-outlined">brush</span> Créer l’image</button>
    </div>
    ${imgs.length ? `<div class="st-grid">${imgs.map(m => `<div class="st-tile ${stRefSel.has(m.id) ? 'ref' : ''}"><button class="st-tile-open" onclick="stImageSheet('${m.id}')" aria-label="Ouvrir ${escAttr(m.name)}"><img src="${stUrl(m.id)}" alt="" loading="lazy"></button><span class="st-tile-name">${escHtml(m.name)}</span>
        <button class="st-tile-ref" onclick="stToggleRef('${m.id}')" title="Référence pour l’IA (ton personnage)">⭐</button>
        <button class="st-tile-del" onclick="stDelMedia('${m.id}')" title="Supprimer"><span class="material-icons-outlined">close</span></button></div>`).join('')}</div>` : '<p class="st-empty">Aucune image pour l’instant. Importe tes dessins (personnage, décors, bouches…) ou crée-en avec l’IA.</p>'}`;
}
function stToggleRef(id) { if (stRefSel.has(id)) stRefSel.delete(id); else stRefSel.add(id); renderStudio(); }
let stListen = null;
function stAudioHtml(kind) {
    const list = stMediaList(kind);
    return `<div class="st-row"><button class="btn-primary" onclick="stPickFiles('${kind}')"><span class="material-icons-outlined">upload</span> Importer ${kind === 'music' ? 'des musiques' : 'des voix'}</button>
        ${kind === 'voice' ? `<button class="btn ${stRec ? 'st-recording' : ''}" onclick="stRecord()"><span class="material-icons-outlined">${stRec ? 'stop_circle' : 'mic'}</span> ${stRec ? 'Arrêter l’enregistrement' : 'Enregistrer ma voix'}</button>` : ''}</div>
    ${list.length ? `<div class="st-alist">${list.map(m => `<div class="st-arow"><button class="icon-btn" onclick="stListenTo('${m.id}')"><span class="material-icons-outlined">${stListen && stListen.id === m.id ? 'stop' : 'play_arrow'}</span></button>
        <div class="st-ainfo"><input class="st-aname" value="${escAttr(m.name)}" onchange="stRename('${m.id}',this.value)" aria-label="Nom"><small>${stFmt(m.dur)} · ${(m.size / 1048576).toFixed(1)} Mo</small></div>
        ${kind === 'music' ? `<button class="icon-btn" onclick="stQuick({ music: '${m.id}' })" title="Faire une vidéo avec ce son"><span class="material-icons-outlined">movie</span></button>` : ''}
        <button class="icon-btn" onclick="stSaveFile('${m.id}')" title="Télécharger"><span class="material-icons-outlined">save_alt</span></button>
        <button class="icon-btn" onclick="stDelMedia('${m.id}')" title="Supprimer"><span class="material-icons-outlined">delete</span></button></div>`).join('')}</div>`
        : `<p class="st-empty">${kind === 'music' ? 'Importe tes musiques (mp3, m4a, wav…). Dans chaque projet tu choisis le passage qui se joue et les fondus.' : 'Importe ou enregistre la voix de ton personnage. Sa bouche bougera toute seule au rythme de la voix.'}</p>`}`;
}
async function stRename(id, name) { const m = ST_MEDIA[id]; if (!m) return; m.name = name.trim().slice(0, 80) || m.name; await stDbDo('readwrite', s => s.put({ ...m, blob: stBlobs[id] })); if ((ST.files || {})[id]) stSet('files/' + id + '/name', m.name); }
function stListenTo(id) {
    if (stListen) { stListen.a.pause(); const same = stListen.id === id; stListen = null; if (same) { renderStudio(); return; } }
    const a = new Audio(stUrl(id)); a.play(); a.onended = () => { stListen = null; renderStudio(); };
    stListen = { id, a }; renderStudio();
}
async function stRecord() {
    if (stRec) { stRec.stop(); return; }
    let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast('Micro refusé : autorise le micro pour Handy'); return; }
    const r = new MediaRecorder(s), ch = [];
    r.ondataavailable = e => e.data.size && ch.push(e.data);
    r.onstop = async () => {
        s.getTracks().forEach(t => t.stop()); stRec = null;
        const blob = new Blob(ch, { type: r.mimeType || 'audio/webm' });
        await stAddMedia(new File([blob], 'Voix ' + new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '.webm', { type: blob.type }), 'voice');
        toast('🎙️ Voix enregistrée'); renderStudio();
    };
    r.start(); stRec = r; renderStudio();
}
function stPromptsHtml() {
    const list = Object.values(ST.prompts || {}).filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
    return `<div class="st-card"><b>Nouveau prompt</b>
        <input id="stPrTitle" class="fin-input" placeholder="Titre (ex : Décor nuit violette)">
        <textarea id="stPrText" class="fin-input" rows="3" placeholder="Le texte du prompt…"></textarea>
        <div class="st-row"><button class="btn-primary" onclick="stAddPrompt()"><span class="material-icons-outlined">add</span> Enregistrer</button>${list.length ? '' : '<button class="btn" onclick="stSeedPrompts()">Ajouter 4 prompts d’exemple</button>'}</div></div>
    ${list.map(p => `<div class="st-card st-prompt"><div class="st-prompt-head"><input class="st-aname" value="${escAttr(p.title)}" onchange="stSet('prompts/${p.id}/title',this.value)">
        <button class="icon-btn" onclick="stUsePrompt('${p.id}')" title="Créer une image avec"><span class="material-icons-outlined">brush</span></button>
        <button class="icon-btn" onclick="navigator.clipboard.writeText(ST.prompts['${p.id}'].text);toast('Copié')" title="Copier"><span class="material-icons-outlined">content_copy</span></button>
        <button class="icon-btn" onclick="if(confirm('Supprimer ce prompt ?'))stSet('prompts/${p.id}',null),renderStudio()" title="Supprimer"><span class="material-icons-outlined">delete</span></button></div>
        <textarea class="fin-input" rows="3" onchange="stSet('prompts/${p.id}/text',this.value)">${escHtml(p.text)}</textarea></div>`).join('')}`;
}
function stAddPrompt() {
    const t = document.getElementById('stPrTitle').value.trim(), x = document.getElementById('stPrText').value.trim();
    if (!x) { toast('Écris le prompt'); return; }
    const id = stId(); stSet('prompts/' + id, { id, title: t || x.slice(0, 40), text: x, at: Date.now() }); renderStudio();
}
function stSeedPrompts() {
    [['Décor nuit mélancolique', 'Illustration verticale 9:16, ville la nuit vue d’un toit, ciel violet et rose, lumières douces, ambiance mélancolique et calme, style dessin animé doux, beaucoup d’espace vide en haut pour un texte.'],
    ['Décor noir et blanc pluie', 'Illustration verticale 9:16 en noir et blanc, chambre sombre devant une grande fenêtre, pluie, ville au loin, ombres douces, style dessin à l’encre, ambiance triste.'],
    ['Dessin au trait sur papier', 'Dessin simple au feutre noir sur papier gris clair, traits tremblés faits à la main, personnage bâton, perspective d’une chambre avec une porte ouverte, aucun texte, format vertical 9:16.'],
    ['Mon personnage (fiche)', 'Mon personnage : garçon à la peau brune, cheveux noirs en vanilles, yeux fermés et calmes, sweat à capuche jaune moutarde, pantalon bleu nuit, baskets blanches, petite radio rouge à côté de lui. Aplats de couleur sans contour, lumière douce sur le bord. Garde exactement ce style et ces proportions.']]
        .forEach(([title, text], i) => { const id = stId() + i; stSet('prompts/' + id, { id, title, text, at: Date.now() - i }); });
    renderStudio();
}
function stUsePrompt(id) { stTab = 'images'; renderStudio(); const t = document.getElementById('stGenPrompt'); if (t) { t.value = ST.prompts[id].text; t.focus(); } }
function stKeysHtml() {
    const list = Object.values(ST.keys || {}).filter(Boolean);
    const vault = String(((typeof VAULT === 'object' && VAULT.settings) || {}).geminiKey || '').split(/[\s,;]+/).filter(k => k.length > 10).length;
    return `<div class="st-card"><b>Ajouter une clé API Google Gemini</b>
        <p class="st-hint">Gratuite sur aistudio.google.com → « Get API key ». Mets-en autant que tu veux : si une clé est épuisée, la suivante prend le relais. Elles servent à créer les images et les sous-titres automatiques.</p>
        <input id="stKeyLabel" class="fin-input" placeholder="Nom (ex : Compte perso 2)" autocomplete="off">
        <input id="stKeyVal" class="fin-input" type="password" placeholder="Colle la clé ici (AIza…)" autocomplete="off" spellcheck="false">
        <button class="btn-primary" onclick="stAddKey()"><span class="material-icons-outlined">add</span> Ajouter la clé</button></div>
    ${list.map(k => `<div class="st-arow"><label class="st-switch"><input type="checkbox" ${k.on !== false ? 'checked' : ''} onchange="stSet('keys/${k.id}/on',this.checked)"></label>
        <div class="st-ainfo"><b>${escHtml(k.label || 'Clé')}</b><small>•••• ${escHtml(String(k.key).slice(-4))}${k.test ? ' · ' + escHtml(k.test) : ''}</small></div>
        <button class="btn" onclick="stTestKey('${k.id}')">Tester</button>
        <button class="icon-btn" onclick="if(confirm('Supprimer cette clé ?'))stSet('keys/${k.id}',null),renderStudio()"><span class="material-icons-outlined">delete</span></button></div>`).join('')}
    <p class="st-note"><span class="material-icons-outlined">info</span> ${list.length} clé${list.length > 1 ? 's' : ''} ici${vault ? ` + ${vault} clé${vault > 1 ? 's' : ''} de Reels Vault, utilisée${vault > 1 ? 's' : ''} aussi` : ''}. Elles sont gardées dans ta base privée, jamais affichées en entier.</p>`;
}
function stAddKey() {
    const key = document.getElementById('stKeyVal').value.trim(), label = document.getElementById('stKeyLabel').value.trim();
    if (key.length < 20) { toast('Cette clé semble incomplète'); return; }
    if (Object.values(ST.keys || {}).some(k => k && k.key === key)) { toast('Cette clé est déjà là'); return; }
    const id = stId(); stSet('keys/' + id, { id, label: label || 'Clé ' + (Object.keys(ST.keys || {}).length + 1), key, on: true, at: Date.now() });
    toast('🔑 Clé ajoutée'); renderStudio();
}
async function stTestKey(id) {
    const k = ST.keys[id]; toast('⏳ Test…');
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': k.key } }).catch(() => null);
    const ok = r && r.ok; stSet('keys/' + id + '/test', ok ? '✓ marche' : '✗ refusée'); toast(ok ? '✓ La clé marche' : '✗ Clé refusée'); renderStudio();
}

// ---------- IA (Gemini, avec toutes tes clés à tour de rôle) ----------
function stKeys() {
    const own = Object.values(ST.keys || {}).filter(k => k && k.on !== false && k.key).map(k => k.key);
    const vault = String(((typeof VAULT === 'object' && VAULT.settings) || {}).geminiKey || '').split(/[\s,;]+/).filter(k => k.length > 10);
    return [...new Set([...own, ...vault])];
}
async function stGemini(models, body) {
    const keys = stKeys(); if (!keys.length) throw new Error('Ajoute une clé API (onglet Clés API)');
    let last = '';
    for (const key of keys) for (const model of models) {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }).catch(() => null);
        if (!r) { last = 'pas de réseau'; continue; }
        const j = await r.json().catch(() => ({}));
        if (r.ok) return j;
        last = (j.error && j.error.message) || ('erreur ' + r.status);
        if (/API key not valid/i.test(last)) break;
    }
    throw new Error(last);
}
function stB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
async function stImgB64(id) {
    const im = await stImgP(id); if (!im) return null;
    const k = Math.min(1, 1024 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .85).split(',')[1];
}
async function stGenImage() {
    const ta = document.getElementById('stGenPrompt'), prompt = ta.value.trim(); if (!prompt) { toast('Écris ce que tu veux voir'); ta.focus(); return; }
    const btn = document.getElementById('stGenBtn'); btn.disabled = true; btn.innerHTML = '<span class="material-icons-outlined">hourglass_top</span> L’IA dessine… (30 s environ)';
    try {
        const parts = [{ text: prompt + (stRefSel.size ? '\nUtilise le personnage et le style des images jointes (même tête, mêmes proportions, même trait).' : '') + '\nImage verticale au format 9:16, sans texte écrit.' }];
        for (const id of [...stRefSel].slice(0, 3)) { const d = await stImgB64(id); if (d) parts.push({ inlineData: { mimeType: 'image/jpeg', data: d } }); }
        const j = await stGemini(['gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview', 'gemini-2.0-flash-preview-image-generation'], { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } });
        const p = ((j.candidates || [])[0]?.content?.parts || []).find(x => x.inlineData || x.inline_data);
        if (!p) throw new Error('l’IA n’a pas renvoyé d’image (essaie un autre prompt)');
        const d = p.inlineData || p.inline_data, bin = atob(d.data), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        await stAddMedia(new File([u8], 'IA ' + prompt.slice(0, 40) + '.png', { type: d.mimeType || d.mime_type || 'image/png' }), 'image');
        toast('🎨 Image créée'); renderStudio();
        const t = document.getElementById('stGenPrompt'); if (t) t.value = prompt;
    } catch (e) { toast('⚠️ ' + String(e.message || e).slice(0, 160)); btn.disabled = false; btn.innerHTML = '<span class="material-icons-outlined">brush</span> Créer l’image'; }
}
// WAV mono 16 kHz d'un passage (petit, pour l'envoyer à l'IA)
function stWav(b, start, len) {
    const sr = 16000, n = Math.max(1, Math.floor(len * sr)), s0 = Math.floor(start * b.sampleRate), r = b.sampleRate / sr;
    const c0 = b.getChannelData(0), c1 = b.numberOfChannels > 1 ? b.getChannelData(1) : null;
    const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const k = s0 + Math.floor(i * r); let x = c0[k] || 0; if (c1) x = (x + (c1[k] || 0)) / 2; v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true); }
    return new Uint8Array(buf);
}
async function stAutoSubs(kind, idx) {
    const P = stP(); let id, from, len, offset;
    const total = stTotal(P);
    if (kind === 'music') { id = P.music.id; from = +P.music.from || 0; offset = +P.music.at || 0; len = total - offset; }
    else { const v = P.voices[idx]; id = v.id; from = 0; offset = +v.at || 0; len = 0; }
    if (!id) { toast('Choisis d’abord le son'); return; }
    const b = await stBuf(id); if (!b) { toast(stMissing(id, 'Le son arrive, réessaie dans un instant', 'Son absent sur cet appareil')); return; }
    if (!len) len = b.duration;
    len = Math.min(len, b.duration - from, 300);
    toast('⏳ L’IA écoute et écrit les sous-titres…');
    try {
        const j = await stGemini(['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash'], {
            contents: [{ role: 'user', parts: [{ text: 'Transcris les paroles chantées ou dites dans cet extrait audio, avec les temps. Réponds uniquement en JSON : [{"start": secondes, "end": secondes, "text": "..."}]. Lignes courtes (7 mots maximum), temps précis au dixième de seconde, comptés depuis le début de l’extrait. Garde la langue d’origine. S’il n’y a aucune parole, renvoie [].' }, { inlineData: { mimeType: 'audio/wav', data: stB64(stWav(b, from, len)) } }] }],
            generationConfig: { temperature: 0, maxOutputTokens: 4096, responseMimeType: 'application/json' }
        });
        const txt = ((j.candidates || [])[0]?.content?.parts || []).map(p => p.text || '').join('');
        let arr = JSON.parse(txt.replace(/^```json|```$/g, '').trim());
        if (!Array.isArray(arr)) arr = arr.lines || arr.subtitles || [];
        arr = arr.filter(x => x && x.text && x.end > x.start);
        if (!arr.length) { toast('Aucune parole entendue dans ce passage'); return; }
        const base = P.subs.find(s => s.id === stSelSub) || P.subs[P.subs.length - 1] || stSub({ y: .75, anim: kind === 'music' ? 'karaoke' : 'fade' });
        arr.forEach(x => P.subs.push({ ...base, id: stId(), text: String(x.text).trim(), start: +(offset + +x.start).toFixed(2), end: +(offset + +x.end).toFixed(2) }));
        P.subs.sort((a, c) => a.start - c.start);
        stSave(); stPanel = 'subs'; renderStudioPanel(); stRenderTimeline(); stRedraw();
        toast(`✓ ${arr.length} sous-titres ajoutés`);
    } catch (e) { toast('⚠️ ' + String(e.message || e).slice(0, 160)); }
}

// ---------- Éditeur ----------
function renderStudioEditor(v) {
    const P = stP();
    v.innerHTML = `<div class="st-ed">
        <div class="st-ed-top">
            <button class="icon-btn" onclick="stClose()" title="Retour"><span class="material-icons-outlined">arrow_back</span></button>
            <input class="st-ed-name" value="${escAttr(P.name)}" data-k="name" aria-label="Nom du projet">
            <button class="btn-primary st-exp-btn" onclick="stExport()"><span class="material-icons-outlined">save_alt</span><span>Exporter la vidéo</span></button>
        </div>
        <div class="st-ed-grid">
            <div class="st-stage">
                <div class="st-canvas-wrap r${P.ratio.replace(':', '-')}"><canvas id="stCanvas"></canvas></div>
                <div class="st-controls">
                    <button class="icon-btn" onclick="stSeekBy(-2)" title="-2 s"><span class="material-icons-outlined">replay</span></button>
                    <button class="st-play" id="stPlayBtn" onclick="stTogglePlay()"></button>
                    <button class="icon-btn" onclick="stSeekBy(2)" title="+2 s"><span class="material-icons-outlined">forward</span></button>
                    <input type="range" id="stSeek" min="0" step="0.05" oninput="stSeek(this.value)">
                    <span id="stTime" class="st-time"></span>
                </div>
                <div class="st-timeline" id="stTimeline"></div>
                <p class="st-hint st-drag-hint">✋ Fais glisser les sous-titres${P.scenes.some(s => s.mouth.on) ? ' et la bouche' : ''} directement sur l’image.</p>
            </div>
            <div class="st-panel">
                <div class="st-ptabs" id="stPtabs"></div>
                <div class="st-pbody" id="stPanelBody"></div>
            </div>
        </div></div>`;
    const c = document.getElementById('stCanvas'); stCanvasEvents(c);
    stPlayBtn(); renderStudioPanel(); stRenderTimeline();
    stPrepare(P).then(stRedraw); stRedraw();
}
function stRenderTimeline() {
    const el = document.getElementById('stTimeline'), P = stOpenId && stP(); if (!el || !P) return;
    const total = stTotal(P), pc = x => (Math.max(0, Math.min(total, x)) / total * 100).toFixed(3) + '%';
    let a = 0;
    const scenes = P.scenes.map((s, i) => { const h = `<i style="left:${pc(a)};width:${pc(+s.dur)}" class="tl-scene" title="Scène ${i + 1}">${i + 1}${s.mouth.on ? ' 👄' : ''}</i>`; a += +s.dur || 0; return h; }).join('');
    const mdur = P.music.id && ST_MEDIA[P.music.id] ? Math.min(total - P.music.at, (ST_MEDIA[P.music.id].dur || 0) - P.music.from) : 0;
    const music = mdur > 0 ? `<i class="tl-music" style="left:${pc(P.music.at)};width:${pc(mdur)}">♪ ${escHtml(ST_MEDIA[P.music.id].name)}</i>` : '';
    const voices = P.voices.map(v => { const d = (ST_MEDIA[v.id] || {}).dur || 0; return d ? `<i class="tl-voice" style="left:${pc(v.at)};width:${pc(d)}">🎙</i>` : ''; }).join('');
    const subs = P.subs.map(s => `<i class="tl-sub ${s.id === stSelSub ? 'sel' : ''}" style="left:${pc(s.start)};width:${pc(s.end - s.start)}" data-sid="${s.id}"></i>`).join('');
    el.innerHTML = `<div class="tl-row"><span>Images</span><div>${scenes}</div></div><div class="tl-row"><span>Voix</span><div>${voices}</div></div><div class="tl-row"><span>Musique</span><div>${music}</div></div><div class="tl-row"><span>Textes</span><div>${subs}</div></div><b id="stPlayhead" style="left:calc(64px + (100% - 64px) * ${Math.min(1, stT / total)})"></b>`;
    el.onclick = e => {
        const sid = e.target.dataset && e.target.dataset.sid;
        if (sid) { stSelSub = sid; stPanel = 'subs'; const s = P.subs.find(x => x.id === sid); renderStudioPanel(); stRenderTimeline(); stSeek(s.start + .01); return; }
        const r = el.querySelector('.tl-row > div').getBoundingClientRect();
        stSeek((e.clientX - r.left) / r.width * total);
    };
}
const ST_PANELS = [['scenes', 'collections', 'Images'], ['music', 'music_note', 'Musique'], ['voices', 'mic', 'Voix'], ['subs', 'subtitles', 'Sous-titres'], ['mouth', 'sentiment_satisfied', 'Bouche'], ['export', 'tune', 'Réglages']];
function renderStudioPanel() {
    const tabs = document.getElementById('stPtabs'), body = document.getElementById('stPanelBody'), P = stP(); if (!tabs || !P) return;
    tabs.innerHTML = ST_PANELS.map(([k, i, l]) => `<button class="${stPanel === k ? 'active' : ''}" onclick="stPanel='${k}';renderStudioPanel();stRedraw()"><span class="material-icons-outlined">${i}</span>${l}</button>`).join('');
    body.innerHTML = ({ scenes: stPanScenes, music: stPanMusic, voices: stPanVoices, subs: stPanSubs, mouth: stPanMouth, export: stPanExport })[stPanel](P);
    if (stPanel === 'music') stDrawWave();
}
const stNum = (k, v, step, unit, min) => `<input class="fin-input st-num" type="number" step="${step}" ${min != null ? `min="${min}" data-min="${min}"` : ''} data-k="${k}" data-t="num" value="${+(+v).toFixed(2)}">${unit ? `<span class="st-unit">${unit}</span>` : ''}`;
const stRange = (k, v, min, max, step, fmt) => `<span class="st-rng"><input type="range" min="${min}" max="${max}" step="${step}" data-k="${k}" data-t="num" data-fmt="${fmt || ''}" value="${v}"><output>${fmt === 'pct' ? Math.round(v * 100) + ' %' : fmt === 's' ? (+v).toFixed(1) + ' s' : v}</output></span>`;
const stChk = (k, v, label) => `<label class="st-chk"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}> ${label}</label>`;
const stSel = (k, v, opts, re) => `<select class="fin-input" data-k="${k}" ${re ? 'data-re="1"' : ''}>${opts.map(([a, b]) => `<option value="${escAttr(a)}" ${String(v) === String(a) ? 'selected' : ''}>${escHtml(b)}</option>`).join('')}</select>`;

function stPanScenes(P) {
    let a = 0;
    return `${P.scenes.map((s, i) => { const st = a; a += +s.dur || 0; return `<div class="st-scene">
        <div class="st-scene-head"><b>Image ${i + 1}</b><small>${stFmt(st)} → ${stFmt(a)}</small>
            <button class="icon-btn" onclick="stSeek(${st + .01})" title="Aller ici"><span class="material-icons-outlined">play_circle</span></button>
            <button class="icon-btn" onclick="stMoveScene(${i},-1)" ${i ? '' : 'disabled'} title="Monter"><span class="material-icons-outlined">arrow_upward</span></button>
            <button class="icon-btn" onclick="stDupScene(${i})" title="Dupliquer"><span class="material-icons-outlined">content_copy</span></button>
            <button class="icon-btn" onclick="stDelScene(${i})" ${P.scenes.length > 1 ? '' : 'disabled'} title="Supprimer"><span class="material-icons-outlined">delete</span></button></div>
        <div class="st-frames">${s.imgs.map((id, j) => `<span class="st-frame">${stBlobs[id] ? `<img src="${stUrl(id)}" alt="">` : `<em>${stMissing(id, 'arrive…', 'absente')}</em>`}<button onclick="stDelFrame(${i},${j})" title="Retirer">×</button></span>`).join('')}
            <button class="st-frame st-frame-add" onclick="stPickFor(${i})"><span class="material-icons-outlined">add_photo_alternate</span>${s.imgs.length ? 'Image suivante' : 'Choisir l’image'}</button></div>
        ${s.imgs.length > 1 ? `<p class="st-hint">${s.imgs.length} images qui s’enchaînent en boucle (animation image par image).</p><div class="st-f"><span>Vitesse</span>${stNum(`scenes.${i}.fps`, s.fps, .5, 'images / s', .5)}</div>` : ''}
        <div class="st-f"><span>Durée</span>${stNum(`scenes.${i}.dur`, s.dur, .1, 's', .2)}</div>
        ${s.imgs.length ? '' : `<div class="st-f"><span>Fond sans image</span><label class="st-chk"><input type="checkbox" ${s.bg ? 'checked' : ''} onchange="stMut(P=>P.scenes[${i}].bg=this.checked?'#9e9ea1':'')"> couleur unie (papier, noir…)</label>${s.bg ? `<input type="color" data-k="scenes.${i}.bg" value="${s.bg}">` : ''}</div>`}
        <div class="st-f"><span>Mouvement</span>${stSel(`scenes.${i}.motion`, s.motion, ST_MOTIONS)}</div>
        <div class="st-chks">${stChk(`scenes.${i}.bw`, s.bw, 'Noir et blanc')}${stChk(`scenes.${i}.grain`, s.grain, 'Grain de film')}${stChk(`scenes.${i}.vignette`, s.vignette, 'Bords sombres')}${stChk(`scenes.${i}.boil`, s.boil, 'Trait vivant (dessin)')}</div>
        <div class="st-chks"><label class="st-chk st-chk-mouth"><input type="checkbox" data-k="scenes.${i}.mouth.on" data-re="1" ${s.mouth.on ? 'checked' : ''}> 👄 Le personnage parle sur cette image</label></div>
        ${s.mouth.on ? `<div class="st-f"><span>Taille bouche</span>${stRange(`scenes.${i}.mouth.size`, s.mouth.size, .02, .2, .005, 'pct')}</div><p class="st-hint">Glisse la bouche sur le visage, directement sur l’aperçu.</p>` : ''}
    </div>`; }).join('')}
    <button class="btn st-add" onclick="stAddScene()"><span class="material-icons-outlined">add</span> Ajouter une image</button>`;
}
function stMut(fn) { const P = ST.projects[stOpenId]; stNorm(P); fn(P); stSave(); renderStudioPanel(); stRenderTimeline(); stRedraw(); }
function stAddScene() { stMut(P => { const last = P.scenes[P.scenes.length - 1]; P.scenes.push(stScene({ boil: last.boil, grain: last.grain, bw: last.bw, mouth: { ...last.mouth } })); }); }
function stDupScene(i) { stMut(P => P.scenes.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(P.scenes[i])), id: stId() })); }
function stDelScene(i) { stMut(P => P.scenes.splice(i, 1)); }
function stMoveScene(i, d) { stMut(P => { const [s] = P.scenes.splice(i, 1); P.scenes.splice(i + d, 0, s); }); }
function stDelFrame(i, j) { stMut(P => P.scenes[i].imgs.splice(j, 1)); }

// Choisir une image dans ta bibliothèque (ou en importer)
function stPicker(title, cb) {
    let ov = document.getElementById('stPicker');
    if (!ov) { ov = document.createElement('div'); ov.id = 'stPicker'; ov.className = 'st-picker'; document.body.appendChild(ov); ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('active'); }); }
    const imgs = stMediaList('image');
    ov.innerHTML = `<div class="st-picker-box"><div class="st-picker-head"><b>${escHtml(title)}</b>
        <button class="btn-primary" id="stPickImp"><span class="material-icons-outlined">upload</span> Importer</button>
        <button class="icon-btn" onclick="document.getElementById('stPicker').classList.remove('active')"><span class="material-icons-outlined">close</span></button></div>
        <div class="st-grid">${imgs.map(m => `<button class="st-tile" data-id="${m.id}"><img src="${stUrl(m.id)}" alt=""><span class="st-tile-name">${escHtml(m.name)}</span></button>`).join('') || '<p class="st-empty">Importe d’abord tes images.</p>'}</div></div>`;
    ov.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { ov.classList.remove('active'); cb(b.dataset.id); });
    ov.querySelector('#stPickImp').onclick = () => stPickFiles('image', ids => { ov.classList.remove('active'); if (ids.length) ids.forEach(cb); });
    ov.classList.add('active');
}
function stPickFor(i) { stPicker('Choisir l’image ' + (i + 1), id => stMut(P => { P.scenes[i].imgs.push(id); stPackMouth(P, P.scenes[i], id); })); }

function stPanMusic(P) {
    const list = stMediaList('music'), m = P.music, md = ST_MEDIA[m.id];
    return `<div class="st-f"><span>Musique</span><select class="fin-input" onchange="stSetMusic(this.value)"><option value="">— Aucune —</option>${list.map(x => `<option value="${x.id}" ${x.id === m.id ? 'selected' : ''}>${escHtml(x.name)} (${stFmt(x.dur)})</option>`).join('')}<option value="__import">+ Importer une musique…</option></select></div>
    ${m.id ? (md ? `<p class="st-hint">Touche la forme du son pour choisir <b>le moment de la musique</b> qui démarre. La partie dorée est celle qu’on entend dans ta vidéo.</p>
        <canvas id="stWave" class="st-wave" width="800" height="110"></canvas>
        <div class="st-f"><span>Départ dans la musique</span>${stNum('music.from', m.from, .1, 's', 0)}<button class="icon-btn" onclick="stNudge(-1)">−1s</button><button class="icon-btn" onclick="stNudge(1)">+1s</button></div>
        <div class="st-f"><span>Commence dans la vidéo à</span>${stNum('music.at', m.at, .1, 's', 0)}</div>
        <div class="st-f"><span>Volume</span>${stRange('music.vol', m.vol, 0, 1, .05, 'pct')}</div>
        <div class="st-f"><span>Fondu au début</span>${stRange('music.fadeIn', m.fadeIn, 0, 8, .1, 's')}</div>
        <div class="st-f"><span>Fondu à la fin</span>${stRange('music.fadeOut', m.fadeOut, 0, 8, .1, 's')}</div>
        <div class="st-row"><button class="btn" onclick="stSeek(Math.max(0,${+m.at}-.5));stTogglePlay()"><span class="material-icons-outlined">play_arrow</span> Écouter depuis le début de la musique</button>
        <button class="btn" onclick="stAutoSubs('music')"><span class="material-icons-outlined">auto_awesome</span> Sous-titres des paroles (IA)</button></div>`
        : `<p class="st-hint">${stMissing(m.id, 'Cette musique arrive de ton autre appareil…', '⚠️ Cette musique n’est pas sur cet appareil. Importe-la ici aussi.')}</p>`) : '<p class="st-hint">Choisis une musique triste qui touche : tu pourras couper le bon passage et régler les fondus.</p>'}`;
}
function stSetMusic(id) {
    if (id === '__import') { stPickFiles('music', ids => { if (ids[0]) stSetMusic(ids[0]); else renderStudioPanel(); }); return; }
    stMut(P => { P.music.id = id; P.music.from = 0; }); if (id) stBuf(id).then(() => renderStudioPanel());
}
function stNudge(d) { stMut(P => { P.music.from = Math.max(0, +(+P.music.from + d).toFixed(1)); }); }
function stDrawWave() {
    const c = document.getElementById('stWave'), P = stP(); if (!c || !P || !P.music.id) return;
    const pk = stPeaks(P.music.id); if (!pk) { stBuf(P.music.id).then(() => stDrawWave()).catch(() => {}); return; }
    const x = c.getContext('2d'), W = c.width, H = c.height, dur = stBufs[P.music.id].duration;
    const len = stTotal(P) - P.music.at, a = P.music.from / dur * W, b = Math.min(W, (P.music.from + len) / dur * W);
    x.clearRect(0, 0, W, H); x.fillStyle = 'rgba(245,181,68,.12)'; x.fillRect(a, 0, b - a, H);
    for (let i = 0; i < pk.length; i++) { const px = i / pk.length * W, h = Math.max(1, pk[i] * H * .9); x.fillStyle = px >= a && px <= b ? '#f5b544' : 'rgba(255,255,255,.28)'; x.fillRect(px, (H - h) / 2, Math.max(1, W / pk.length - .5), h); }
    x.fillStyle = '#fff'; x.fillRect(a, 0, 2, H);
    c.onclick = e => { const r = c.getBoundingClientRect(); const t = (e.clientX - r.left) / r.width * dur; stMut(P2 => { P2.music.from = Math.max(0, +t.toFixed(1)); }); };
}
function stPanVoices(P) {
    const list = stMediaList('voice');
    return `<p class="st-hint">La voix de ton personnage. Pendant qu’elle parle, la bouche bouge toute seule (active « Le personnage parle » sur les images voulues).</p>
    ${P.voices.map((v, i) => `<div class="st-scene"><div class="st-scene-head"><b>Voix ${i + 1}</b>
        <button class="icon-btn" onclick="stSeek(${+v.at})" title="Aller ici"><span class="material-icons-outlined">play_circle</span></button>
        <button class="icon-btn" onclick="stMut(P=>P.voices.splice(${i},1))" title="Retirer"><span class="material-icons-outlined">delete</span></button></div>
        <div class="st-f"><span>Son</span>${stSel(`voices.${i}.id`, v.id, [['', '— choisir —'], ...list.map(x => [x.id, `${x.name} (${stFmt(x.dur)})`])], true)}</div>
        <div class="st-f"><span>Commence à</span>${stNum(`voices.${i}.at`, v.at, .1, 's', 0)}<button class="icon-btn" onclick="stMut(P=>P.voices[${i}].at=+stT.toFixed(1))" title="Mettre à l’instant affiché">⌖</button></div>
        <div class="st-f"><span>Volume</span>${stRange(`voices.${i}.vol`, v.vol == null ? 1 : v.vol, 0, 1.5, .05, 'pct')}</div>
        <button class="btn" onclick="stAutoSubs('voice',${i})"><span class="material-icons-outlined">auto_awesome</span> Sous-titres de cette voix (IA)</button></div>`).join('')}
    <div class="st-row"><button class="btn st-add" onclick="stMut(P=>P.voices.push({id:'${list[0] ? list[0].id : ''}',at:+stT.toFixed(1),vol:1}))"><span class="material-icons-outlined">add</span> Ajouter une voix ici</button>
    <button class="btn" onclick="stPickFiles('voice',ids=>ids[0]&&stMut(P=>P.voices.push({id:ids[0],at:+stT.toFixed(1),vol:1})))"><span class="material-icons-outlined">upload</span> Importer</button>
    <button class="btn ${stRec ? 'st-recording' : ''}" onclick="stRecordInto()"><span class="material-icons-outlined">${stRec ? 'stop_circle' : 'mic'}</span> ${stRec ? 'Arrêter' : 'Enregistrer'}</button></div>`;
}
async function stRecordInto() {
    if (stRec) { stRec.stop(); return; }
    const before = new Set(Object.keys(ST_MEDIA)), at = +stT.toFixed(1);
    await stRecord(); renderStudioPanel();
    const wait = setInterval(() => { if (stRec) return; clearInterval(wait); const id = Object.keys(ST_MEDIA).find(k => !before.has(k) && ST_MEDIA[k].kind === 'voice'); if (id && stOpenId) stMut(P => P.voices.push({ id, at, vol: 1 })); }, 400);
}
function stPanSubs(P) {
    const sel = P.subs.find(s => s.id === stSelSub), i = P.subs.indexOf(sel);
    const list = P.subs.map(s => `<button class="st-subrow ${s.id === stSelSub ? 'sel' : ''}" onclick="stSelSub='${s.id}';stSeek(${+s.start + .01});renderStudioPanel();stRenderTimeline()"><small>${stFmt(s.start)}</small><span style="font-family:'${escAttr(s.font)}'">${escHtml(s.text || '…')}</span></button>`).join('');
    return `<div class="st-row"><button class="btn-primary" onclick="stAddSub()"><span class="material-icons-outlined">add</span> Ajouter un sous-titre ici</button>
        ${P.music.id ? '<button class="btn" onclick="stAutoSubs(\'music\')"><span class="material-icons-outlined">auto_awesome</span> Paroles auto (IA)</button>' : ''}</div>
    <div class="st-sublist">${list || '<p class="st-empty">Pas encore de sous-titres.</p>'}</div>
    ${sel ? `<div class="st-scene st-subed">
        <textarea class="fin-input" rows="2" data-k="subs.${i}.text" placeholder="Le texte…">${escHtml(sel.text)}</textarea>
        <div class="st-f"><span>De</span>${stNum(`subs.${i}.start`, sel.start, .1, 's', 0)}<span>à</span>${stNum(`subs.${i}.end`, sel.end, .1, 's', 0)}<button class="icon-btn" onclick="stMut(P=>{const s=P.subs[${i}];const d=s.end-s.start;s.start=+stT.toFixed(1);s.end=+(s.start+d).toFixed(1)})" title="Commencer à l’instant affiché">⌖</button></div>
        <div class="st-f"><span>Écriture</span><select class="fin-input" data-k="subs.${i}.font" data-re="1">${ST_FONTS.map(([f, l]) => `<option value="${f}" ${sel.font === f ? 'selected' : ''} style="font-family:'${f}'">${l}</option>`).join('')}</select></div>
        <div class="st-fontrow">${ST_FONTS.map(([f, l]) => `<button class="${sel.font === f ? 'sel' : ''}" style="font-family:'${f}'" onclick="stMut(P=>P.subs[${i}].font='${f}')" title="${l}">Aa</button>`).join('')}</div>
        <div class="st-f"><span>Animation</span>${stSel(`subs.${i}.anim`, sel.anim, ST_ANIMS)}</div>
        <div class="st-f"><span>Taille</span>${stRange(`subs.${i}.size`, sel.size, .015, .14, .002, 'pct')}</div>
        <div class="st-f"><span>Largeur max</span>${stRange(`subs.${i}.width`, sel.width, .2, 1, .02, 'pct')}</div>
        <div class="st-f"><span>Couleur</span><input type="color" data-k="subs.${i}.color" value="${sel.color}">${sel.anim === 'karaoke' ? `<span>se colore en</span><input type="color" data-k="subs.${i}.hl" value="${sel.hl}">` : ''}
            <span>Contour</span><input type="color" data-k="subs.${i}.stroke" value="${sel.stroke}"></div>
        <div class="st-f"><span>Épaisseur contour</span>${stRange(`subs.${i}.strokeW`, sel.strokeW, 0, 2, .1, '')}</div>
        <div class="st-chks">${stChk(`subs.${i}.upper`, sel.upper, 'MAJUSCULES')}${stChk(`subs.${i}.shadow`, sel.shadow, 'Ombre')}${stChk(`subs.${i}.box`, sel.box, 'Fond sombre')}</div>
        <div class="st-f"><span>Position</span><button class="btn" onclick="stMut(P=>P.subs[${i}].y=.18)">Haut</button><button class="btn" onclick="stMut(P=>P.subs[${i}].y=.5)">Milieu</button><button class="btn" onclick="stMut(P=>P.subs[${i}].y=.78)">Bas</button><button class="btn" onclick="stMut(P=>P.subs[${i}].x=.5)">Centrer</button></div>
        <p class="st-hint">✋ Ou fais glisser le texte sur l’aperçu.</p>
        <div class="st-row"><button class="btn" onclick="stStyleAll(${i})"><span class="material-icons-outlined">format_paint</span> Même style pour tous</button>
        <button class="btn" onclick="stMut(P=>{const s={...P.subs[${i}],id:stId()};const d=s.end-s.start;s.start=+(+P.subs[${i}].end).toFixed(1);s.end=+(s.start+d).toFixed(1);P.subs.splice(${i}+1,0,s);stSelSub=s.id})"><span class="material-icons-outlined">content_copy</span> Dupliquer</button>
        <button class="btn" onclick="stMut(P=>{P.subs.splice(${i},1);stSelSub=null})"><span class="material-icons-outlined">delete</span> Supprimer</button></div>
    </div>` : '<p class="st-hint">Touche un sous-titre pour le modifier (texte, écriture, animation, couleur, place).</p>'}`;
}
function stAddSub() {
    stMut(P => {
        const base = P.subs.find(s => s.id === stSelSub) || P.subs[P.subs.length - 1];
        const s = base ? { ...base, id: stId(), text: 'Nouveau texte' } : stSub();
        s.start = +stT.toFixed(1); s.end = +(stT + 3).toFixed(1);
        P.subs.push(s); P.subs.sort((a, b) => a.start - b.start); stSelSub = s.id;
    });
}
function stStyleAll(i) { stMut(P => { const s = P.subs[i]; P.subs.forEach(x => { if (x !== s) Object.assign(x, { font: s.font, size: s.size, width: s.width, color: s.color, hl: s.hl, stroke: s.stroke, strokeW: s.strokeW, shadow: s.shadow, box: s.box, upper: s.upper, anim: s.anim, x: s.x, y: s.y }); }); }); toast('Style appliqué à tous les sous-titres'); }
function stPanMouth(P) {
    const ms = P.mouthStyle, on = P.scenes.filter(s => s.mouth.on).length;
    const shapes = [['closed', 'Fermée'], ['mid', 'Entrouverte'], ['open', 'Ouverte'], ['o', 'En « O »']];
    return `<p class="st-hint">${on ? `La bouche est active sur ${on} image${on > 1 ? 's' : ''}. ` : 'Active « Le personnage parle » sur une image (onglet Images). '}Elle s’ouvre plus ou moins selon le volume de ta voix : fermée, entrouverte, ouverte, en « O ».</p>
    <div class="st-f"><span>Dessin de la bouche</span>${stSel('mouthStyle.kind', ms.kind, [['ink', 'Dessinée (trait, comme un cartoon)'], ['img', 'Mes propres dessins de bouche']], true)}</div>
    ${ms.kind === 'img' ? `<div class="st-mouths">${shapes.map(([k, l]) => `<button class="st-mouthpick" onclick="stPicker('Bouche ${l.toLowerCase()}',id=>stMut(P=>P.mouthStyle.imgs['${k}']=id))">${ms.imgs[k] && stBlobs[ms.imgs[k]] ? `<img src="${stUrl(ms.imgs[k])}" alt="">` : '<span class="material-icons-outlined">add</span>'}<small>${l}</small></button>`).join('')}</div>
        <p class="st-hint">Dessine 2 à 4 bouches sur fond transparent (PNG). Il faut au moins « Fermée » et « Ouverte ».</p>`
        : `<div class="st-f"><span>Couleur</span><input type="color" data-k="mouthStyle.color" value="${ms.color}"></div>${stChk('mouthStyle.tongue', ms.tongue, 'Petite langue quand elle s’ouvre')}`}
    <div class="st-f"><span>Cacher la bouche du dessin</span><select class="fin-input" onchange="stMut(P=>P.mouthStyle.patch=this.value==='custom'?'#ffffff':this.value)">
        <option value="" ${!ms.patch ? 'selected' : ''}>Non</option><option value="#ffffff" ${ms.patch === '#ffffff' ? 'selected' : ''}>Oui, visage blanc</option><option value="custom" ${ms.patch && ms.patch !== '#ffffff' ? 'selected' : ''}>Oui, autre couleur</option></select>
        ${ms.patch ? `<input type="color" data-k="mouthStyle.patch" value="${ms.patch}">` : ''}</div>
    ${stChk('mouthStyle.music', ms.music, 'Le personnage chante : la bouche suit la musique')}
    ${stChk('mouthStyle.subs', ms.subs, 'Sans voix : la bouche bouge pendant les sous-titres')}
    <div class="st-row"><button class="btn" onclick="stTestMouth()"><span class="material-icons-outlined">record_voice_over</span> Voir la bouche parler</button></div>`;
}
function stTestMouth() {
    const P = stP(), i = P.scenes.findIndex(s => s.mouth.on);
    if (i < 0) { toast('Active d’abord « Le personnage parle » sur une image'); return; }
    let a = 0; for (let k = 0; k < i; k++) a += +P.scenes[k].dur;
    const v = P.voices[0], s = P.subs.find(x => x.start >= a);
    stSeek(v ? +v.at : s ? +s.start : a); stTogglePlay();
}
function stPanExport(P) {
    return `<div class="st-f"><span>Format</span>${stSel('ratio', P.ratio, [['9:16', 'Vertical 9:16 (Reels, TikTok)'], ['4:5', 'Portrait 4:5 (post Instagram)'], ['1:1', 'Carré 1:1']], true)}</div>
    <div class="st-f"><span>Passage entre images</span>${stSel('trans', P.trans, [['cut', 'Coupe nette'], ['fade', 'Fondu enchaîné']])}${stNum('transDur', P.transDur, .05, 's', .05)}</div>
    <div class="st-f"><span>Fondu du noir au début</span>${stRange('fadeStart', P.fadeStart, 0, 4, .1, 's')}</div>
    <div class="st-f"><span>Fondu au noir à la fin</span>${stRange('fadeEnd', P.fadeEnd, 0, 6, .1, 's')}</div>
    <div class="st-f"><span>Qualité</span>${stSel('bitrate', P.bitrate, [['5', 'Légère'], ['8', 'Haute (conseillé)'], ['14', 'Très haute']])}</div>
    ${stChk('noMusic', P.noMusic, 'Exporter sans la musique')}
    <p class="st-hint">Pratique si tu ajoutes le morceau officiel dans Instagram ou TikTok au moment de publier.</p>
    <p class="st-hint">Durée totale : <b>${stFmt(stTotal(P))}</b> (somme des durées des images). Garde Handy ouvert à l’écran pendant l’export. Avec Chrome à jour, le fichier est un MP4, prêt pour Instagram et TikTok.</p>
    <button class="btn-primary" onclick="stExport()"><span class="material-icons-outlined">save_alt</span> Exporter la vidéo</button>`;
}

// ---------- Export vidéo ----------
/** Ancienne méthode, en temps réel : seulement pour les appareils sans WebCodecs. */
async function stExportLive(P, W, H, c, mime, total, bar, info, cancelled) {
    const ctx = c.getContext('2d');
    const ac = new (window.AudioContext || window.webkitAudioContext)(); await ac.resume();
    const dest = ac.createMediaStreamDestination();
    const stream = new MediaStream([...c.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: (+P.bitrate || 8) * 1e6, audioBitsPerSecond: 192000 }), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.start(500);
    const sch = stSchedule(ac, dest, P.noMusic ? { ...P, music: { ...P.music, id: '' } } : P, 0);
    await new Promise(res => {
        const tick = () => {
            const t = ac.currentTime - sch.start;
            stDrawFrame(ctx, P, Math.max(0, Math.min(total, t)), W, H);
            bar.style.width = Math.max(0, Math.min(100, t / total * 100)) + '%';
            info.textContent = `${stFmt(Math.max(0, t))} / ${stFmt(total)} · garde cet écran ouvert`;
            if (cancelled() || t >= total + .15) { res(); return; }
            setTimeout(tick, 1000 / 45);
        };
        tick();
    });
    const stopped = new Promise(r => rec.onstop = r); rec.stop(); await stopped;
    sch.nodes.forEach(n => { try { n.stop(); } catch (e) {} }); ac.close();
    return new Blob(chunks, { type: mime.split(';')[0] });
}

async function stExport() {
    const P = stP(); if (!P) return; stStop();
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = window.MediaRecorder && types.find(t => MediaRecorder.isTypeSupported(t));
    if (!mime && !window.VideoEncoder) { toast('Ce navigateur ne sait pas créer de vidéo : utilise Chrome'); return; }
    const ov = document.createElement('div'); ov.className = 'st-export';
    ov.innerHTML = `<div class="st-export-box"><b>Création de la vidéo…</b><div class="st-export-view"></div><div class="st-bar"><i></i></div><small class="st-export-info">Préparation…</small>
        <div class="st-row"><button class="btn" id="stExpCancel">Annuler</button></div></div>`;
    document.body.appendChild(ov);
    let cancelled = false; ov.querySelector('#stExpCancel').onclick = () => { cancelled = true; };
    await stPrepare(P);
    const [W, H] = stDims(P), c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
    ov.querySelector('.st-export-view').appendChild(c);
    stDrawFrame(ctx, P, 0, W, H);
    const total = stTotal(P), bar = ov.querySelector('.st-bar i'), info = ov.querySelector('.st-export-info');
    let lock = null; try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}      // l'écran reste allumé
    const t0 = performance.now();
    let blob = await stExportMp4(P, W, H, c, k => {
        const left = k > .05 ? (performance.now() - t0) / k * (1 - k) / 1000 : 0;
        bar.style.width = k * 100 + '%'; info.textContent = `${Math.round(k * 100)} %${left ? `, encore ${Math.ceil(left)} s environ` : ''}`;
    }, () => cancelled).catch(e => { console.warn('Studio export', e); return null; });
    if (!blob && !cancelled && mime) blob = await stExportLive(P, W, H, c, mime, total, bar, info, () => cancelled);
    if (lock) lock.release().catch(() => {});
    if (cancelled) { ov.remove(); toast('Export annulé'); return; }
    if (!blob) { ov.remove(); toast('La vidéo n’a pas pu être créée sur cet appareil. Essaie avec Chrome.'); return; }
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
    const url = URL.createObjectURL(blob), name = (P.name || 'video').replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.' + ext;
    const dl = () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
    dl();
    ov.querySelector('.st-export-box').innerHTML = `<b>✓ Vidéo prête</b><video src="${url}" controls playsinline></video><small>${name} · ${(blob.size / 1048576).toFixed(1)} Mo${ext === 'webm' ? ' · WebM : si Instagram le refuse, ouvre Handy dans Chrome à jour pour avoir du MP4' : ''}</small>
        <div class="st-row"><button class="btn-primary" id="stDlAgain"><span class="material-icons-outlined">save_alt</span> Télécharger</button>${navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] }) ? '<button class="btn" id="stShare"><span class="material-icons-outlined">share</span> Partager</button>' : ''}<button class="btn" id="stExpClose">Fermer</button></div>`;
    ov.querySelector('#stDlAgain').onclick = dl;
    const sh = ov.querySelector('#stShare'); if (sh) sh.onclick = () => navigator.share({ files: [new File([blob], name, { type: blob.type })] }).catch(() => {});
    ov.querySelector('#stExpClose').onclick = () => { ov.remove(); URL.revokeObjectURL(url); };
}

// ---------- Écritures fantaisie (Google Fonts, chargées à la 1re ouverture) ----------
function stLoadFonts() {
    if (document.getElementById('stFonts')) return;
    const l = document.createElement('link'); l.id = 'stFonts'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Special+Elite&family=Patrick+Hand&family=Permanent+Marker&family=Caveat:wght@700&family=Gloria+Hallelujah&family=Bebas+Neue&display=swap';
    l.onload = () => document.fonts && document.fonts.ready.then(stRedraw);
    document.head.appendChild(l);
}

(function () {
    document.addEventListener('keydown', e => {
        if (S.currentView !== 'studio') return;
        const pk = document.getElementById('stPicker');
        if (e.key === 'Escape' && pk && pk.classList.contains('active')) { pk.classList.remove('active'); return; }
        if (e.key === ' ' && stOpenId && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); stTogglePlay(); }
    });
    whenSignedIn(() => attachStudioSync());
})();
