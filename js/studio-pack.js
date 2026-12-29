// ==================== STUDIO : décors de Handy, vidéo rapide « une image et un son », téléchargements ====================
// Les 10 décors (dossier studio-pack) sont des dessins originaux faits par studio-pack/source/decors.mjs.
// Identifiants fixes : ajoutés sur le téléphone puis sur le PC, ils ne se retrouvent pas en double.
const ST_PACK = [
    { id: 'decortoit', file: 'toit.webp', name: 'Toit de Douala la nuit', mouth: { x: 0.5, y: 0.6143, size: 0.0458 } },
    { id: 'decorplage', file: 'plage.webp', name: 'Plage de Kribi au coucher du soleil', mouth: { x: 0.4444, y: 0.7164, size: 0.0458 } },
    { id: 'decorpluie', file: 'pluie.webp', name: 'Sous la pluie, lampadaire', mouth: { x: 0.5185, y: 0.6135, size: 0.0443 } },
    { id: 'decorbus', file: 'bus.webp', name: 'Dernier bus, côté fenêtre', mouth: { x: 0.5093, y: 0.6572, size: 0.0764 } },
    { id: 'decormont', file: 'mont.webp', name: 'Mont Cameroun à l’aube', mouth: { x: 0.6574, y: 0.6805, size: 0.0413 } },
    { id: 'decorchambre', file: 'chambre.webp', name: 'Chambre, lumière bleue', mouth: { x: 0.5516, y: 0.633, size: 0.0458 } },
    { id: 'decorpirogue', file: 'pirogue.webp', name: 'Pirogue sur le Wouri', mouth: { x: 0.5, y: 0.689, size: 0.0434 } },
    { id: 'decorbut', file: 'but.webp', name: 'Terrain vide, fin de match', mouth: { x: 0.5, y: 0.6831, size: 0.0458 } },
    { id: 'decorcinema', file: 'cinema.webp', name: 'Salle de cinéma vide', mouth: { x: 0.5, y: 0.6598, size: 0.0526 } },
    { id: 'decorkiosque', file: 'kiosque.webp', name: 'Le kiosque encore ouvert', mouth: { x: 0.5, y: 0.6661, size: 0.0397 } }
];
function stPackMissing() { return ST_PACK.filter(d => !ST_MEDIA[d.id] && !((ST.files || {})[d.id] || {}).parts); }
function stPackButton() {
    const n = stPackMissing().length;
    return n ? `<button class="btn" id="stPackBtn" onclick="stAddPack()"><span class="material-icons-outlined">photo_library</span> Ajouter mes décors (${n})</button>` : '';
}
async function stAddPack() {
    const list = stPackMissing(), now = Date.now(); let ok = 0;
    document.querySelectorAll('#stPackBtn').forEach(b => { b.disabled = true; });
    await Promise.all(list.map(async (d, i) => {
        try {
            const r = await fetch('/studio-pack/' + d.file); if (!r.ok) throw new Error(r.status);
            const blob = new Blob([await r.arrayBuffer()], { type: 'image/webp' }), m = { id: d.id, kind: 'image', name: d.name, mime: blob.type, size: blob.size, at: now - i };
            if ((ST.files || {})[d.id]) stSet('files/' + d.id, null);      // supprimé avant : on le remet
            await stDbDo('readwrite', s => s.put({ ...m, blob }));
            stBlobs[d.id] = blob; ST_MEDIA[d.id] = m; ok++;
        } catch (e) { console.warn('décor', d.file, e); }
    }));
    toast(ok === list.length ? `${ok} décor${ok > 1 ? 's' : ''} dans ton Studio` : `${ok} décors sur ${list.length} : vérifie la connexion et réessaie`);
    renderStudio(); if (document.querySelector('#stQuick.active')) stQuickDraw();
    stSync();
}
/** Sur un de mes décors, la bouche se place toute seule sur le visage. */
function stPackMouth(P, scene, id) {
    if (scene.imgs.length > 1) return;
    const d = ST_PACK.find(x => x.id === id);
    if (!d) { if (scene.mouth.pack) scene.mouth = { on: false, x: .5, y: .45, size: .07 }; return; }      // autre image : pas de bouche en l'air
    scene.mouth = { on: true, pack: d.id, ...stPackPlace(P, d) };
    P.mouthStyle.color = '#1c1517'; if (!P.voices.length) P.mouthStyle.music = true;
}
/** Place de la bouche dans la vidéo : le décor (1080 x 1920) est recadré en 4:5 et en carré. */
function stPackPlace(P, d) {
    const [W, H] = stDims(P), r = Math.max(W / 1080, H / 1920);
    return { x: .5 + (d.mouth.x - .5) * 1080 * r / W, y: .5 + (d.mouth.y - .5) * 1920 * r / H, size: d.mouth.size * 1080 * r / W };
}
/** Changement de format : la bouche des décors revient sur le visage. */
function stPackRatio(P) { P.scenes.forEach(s => { const d = s.mouth && s.mouth.pack && ST_PACK.find(x => x.id === s.mouth.pack && s.imgs[0] === x.id); if (d) Object.assign(s.mouth, stPackPlace(P, d)); }); }
const stSing = {};
/** Volume lissé sur 0,1 s environ, gardé en mémoire pour chaque son. */
function stSingCurve(id, env) {
    if (stSing[id] && stSing[id].length === env.length) return stSing[id];
    const E = new Float32Array(env.length); for (let i = 0; i < E.length; i++) { let v = 0, n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(E.length - 1, i + 3); j++) { v += env[j]; n++; } E[i] = v / n; }
    return stSing[id] = E;
}
/** Ouverture de la bouche quand le personnage chante : volume de la musique, ou mouvement régulier s'il n'y a pas de son. */
function stSingLevel(P, t) {
    const m = P.music, env = m.id && stEnv[m.id];
    if (m.id && !env) { if (stBlobs[m.id]) stBuf(m.id).catch(() => {}); return 0; }
    if (!env) return Math.floor(t / .9) % 5 === 4 ? 0 : [.2, .7, .35, 1, .1, .6, .45][Math.floor(stRand(Math.floor(t * 6)) * 7)];
    const lt = t - (+m.at || 0) + (+m.from || 0), k = Math.floor(Math.floor(lt * 8) / 8 * 60); if (t < (+m.at || 0) || k < 0 || k >= env.length) return 0;
    // Une chanson a un volume presque constant : on regarde ce qui monte et descend autour de cet instant (2 s), pas le volume lui-même. 8 positions par seconde au plus, comme un dessin animé.
    const E = stSingCurve(m.id, env); let lo = 1, hi = 0; for (let i = Math.max(0, k - 60); i <= Math.min(E.length - 1, k + 60); i += 2) { lo = Math.min(lo, E[i]); hi = Math.max(hi, E[i]); }
    if (hi < .08) return 0;
    return Math.max(0, Math.min(1, ((E[k] - lo) / Math.max(.12, hi - lo) - .3) / .6));
}

// ---------- Télécharger une image ou un son (téléphone et PC) ----------
const ST_EXT = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav' };
async function stFileFor(id) {
    const m = ST_MEDIA[id]; let b = stBlobs[id]; if (!m || !b) return null;
    if (b.type === 'image/webp') {      // les applis de montage lisent mieux le PNG
        const im = await createImageBitmap(b), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); im.close();
        b = await new Promise(r => c.toBlob(r, 'image/png')) || b;
    }
    const type = (b.type || m.mime || '').split(';')[0], ext = ST_EXT[type] || (type.split('/')[1] || 'bin').replace(/^x-/, '');
    return new File([b], m.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.' + ext, { type });
}
async function stSaveFile(id) {
    const f = await stFileFor(id); if (!f) { toast('Ce fichier n’est pas encore sur cet appareil'); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function stShareFile(id) { const f = await stFileFor(id); if (f) navigator.share({ files: [f] }).catch(() => {}); }
function stCanShareFiles() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; } }

// ---------- Fenêtres ----------
function stSheet(id, html) {
    let ov = document.getElementById(id);
    if (!ov) { ov = document.createElement('div'); ov.id = id; ov.className = 'st-picker'; document.body.appendChild(ov); ov.addEventListener('click', e => { if (e.target === ov) stSheetClose(id); }); }
    ov.innerHTML = `<div class="st-picker-box" role="dialog" aria-modal="true">${html}</div>`; ov.classList.add('active');
    return ov;
}
function stSheetClose(id) { const ov = document.getElementById(id); if (ov) ov.classList.remove('active'); if (id === 'stQuick') stQuickHush(); }
const stSheetHead = (id, title) => `<div class="st-picker-head"><b>${escHtml(title)}</b><button class="icon-btn" onclick="stSheetClose('${id}')" aria-label="Fermer"><span class="material-icons-outlined">close</span></button></div>`;
document.addEventListener('keydown', e => { if (e.key === 'Escape') ['stImage', 'stQuick'].forEach(stSheetClose); });

function stImageSheet(id) {
    const m = ST_MEDIA[id]; if (!m) return;
    stSheet('stImage', `${stSheetHead('stImage', m.name)}<img class="st-big" src="${stUrl(id)}" alt="">
        <button class="btn-primary" onclick="stSheetClose('stImage');stQuick({ img: '${id}' })"><span class="material-icons-outlined">movie</span> Faire une vidéo avec cette image</button>
        <div class="st-row"><button class="btn" onclick="stSaveFile('${id}')"><span class="material-icons-outlined">save_alt</span> Télécharger</button>
        ${stCanShareFiles() ? `<button class="btn" onclick="stShareFile('${id}')"><span class="material-icons-outlined">share</span> Partager</button>` : ''}</div>`);
}

// ---------- Vidéo rapide : une image, un son, c'est prêt ----------
let stQ = null, stQA = null;
function stQuickHush() { if (stQA) { stQA.a.pause(); stQA = null; } }
function stQuick(o) { stQ = { img: '', music: '', text: '', dur: 15, ...o }; stQuickDraw(); }
function stQuickSet(k, v) { stQ[k] = v; stQuickDraw(); }
function stQuickListen(id) {
    const same = stQA && stQA.id === id; stQuickHush();
    if (!same) { const a = new Audio(stUrl(id)); stQA = { id, a }; a.onended = () => { stQuickHush(); stQuickDraw(); }; a.play().catch(() => {}); }
    stQuickDraw();
}
function stQuickDraw() {
    const imgs = stMediaList('image'), sons = stMediaList('music'), old = document.querySelector('#stQuick .st-strip'), sx = old ? old.scrollLeft : 0, box = document.querySelector('#stQuick .st-picker-box'), sy = box ? box.scrollTop : 0;
    const son = (id, title, sub) => `<div class="st-qrow ${stQ.music === id ? 'sel' : ''}"><label><input type="radio" name="stQSon" ${stQ.music === id ? 'checked' : ''} onchange="stQuickSet('music','${id}')"><span><b>${escHtml(title)}</b><small>${sub}</small></span></label>
        ${id ? `<button class="icon-btn" onclick="stQuickListen('${id}')" aria-label="Écouter ${escAttr(title)}"><span class="material-icons-outlined">${stQA && stQA.id === id ? 'stop' : 'play_arrow'}</span></button>` : ''}</div>`;
    const ov = stSheet('stQuick', `${stSheetHead('stQuick', 'Nouvelle vidéo')}
        <h4 class="st-qh">Image</h4>
        ${imgs.length ? `<div class="st-strip">${imgs.map(m => `<button class="st-tile ${stQ.img === m.id ? 'ref' : ''}" onclick="stQuickSet('img','${m.id}')" aria-pressed="${stQ.img === m.id}" aria-label="${escAttr(m.name)}"><img src="${stUrl(m.id)}" alt=""></button>`).join('')}</div>` : '<p class="st-hint">Tu n’as pas encore d’image ici.</p>'}
        <div class="st-row"><button class="btn" onclick="stPickFiles('image',ids=>{if(ids[0])stQ.img=ids[0];stQuickDraw()})"><span class="material-icons-outlined">upload</span> Importer</button>${stPackButton()}</div>
        <h4 class="st-qh">Son</h4>
        <div class="st-qlist">${son('', 'Sans musique', 'Tu ajoutes le morceau officiel dans Instagram ou TikTok en publiant.')}${sons.map(m => son(m.id, m.name, stFmt(m.dur))).join('')}</div>
        <div class="st-row"><button class="btn" onclick="stPickFiles('music',ids=>{if(ids[0])stQ.music=ids[0];stQuickDraw()})"><span class="material-icons-outlined">upload</span> Importer un son</button></div>
        <label class="st-qh" for="stQText">Texte à l’écran (facultatif)</label>
        <input id="stQText" class="fin-input" value="${escAttr(stQ.text)}" placeholder="Ta phrase" oninput="stQ.text=this.value">
        <h4 class="st-qh">Durée</h4>
        <div class="st-qdur">${[10, 15, 30, 60].map(d => `<button class="${stQ.dur === d ? 'active' : ''}" onclick="stQuickSet('dur',${d})" aria-pressed="${stQ.dur === d}">${d} s</button>`).join('')}</div>
        <button class="btn-primary st-qgo" onclick="stQuickGo()" ${stQ.img ? '' : 'disabled'}>${stQ.img ? 'Créer la vidéo' : 'Choisis une image'}</button>`);
    const st = ov.querySelector('.st-strip'); if (st) st.scrollLeft = sx; ov.querySelector('.st-picker-box').scrollTop = sy;
}
function stQuickGo() {
    const im = ST_MEDIA[stQ.img], mu = ST_MEDIA[stQ.music], text = stQ.text.trim(); if (!im) return;
    const dur = mu && mu.dur ? Math.min(stQ.dur, Math.max(1, Math.floor(mu.dur * 10) / 10)) : stQ.dur, id = stId();
    const P = stNorm({
        id, style: 'still', name: (im.name + (mu ? ' + ' + mu.name : '')).slice(0, 80), at: Date.now(), ratio: '9:16', trans: 'cut', transDur: .25, fadeStart: 0, fadeEnd: 1, bitrate: 8,
        scenes: [stScene({ imgs: [im.id], dur, motion: 'zoom-in', grain: true })],
        music: { id: mu ? mu.id : '', from: 0, at: 0, vol: 1, fadeIn: .5, fadeOut: 1.5 }, voices: [],
        mouthStyle: { subs: false },
        subs: text ? [stSub({ text, start: 1, end: Math.max(2, dur - 1), y: .2, size: .058, width: .78, font: 'Patrick Hand', anim: 'fade' })] : []
    });
    stPackMouth(P, P.scenes[0], im.id);
    stSheetClose('stQuick'); stSet('projects/' + id, P); stOpen(id);
    if (mu) { stPanel = 'music'; renderStudioPanel(); }
}
