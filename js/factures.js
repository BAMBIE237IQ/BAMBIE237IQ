// ==================== FACTURES D'ÉLECTRICITÉ ====================
// 1. Tu importes tes factures Word (.docx) du mois précédent (1 ou plusieurs compteurs par facture).
// 2. Tu ajoutes les photos des compteurs : Gemini (ta clé gratuite, celle du Reels Vault) lit la référence et l'index.
//    Le dernier chiffre à droite est TOUJOURS retiré par le code.
// 3. Tu peux « apprendre » au modèle : tu dessines des carrés sur une photo (référence, cadran, dernier chiffre…)
//    avec une note écrite. Le modèle est gardé et envoyé à Gemini avec chaque nouvelle photo de ce compteur.
// 4. Handy remplit la facture Word (ancien index = nouvel index du mois passé, différence, montants, total, date)
//    et te donne le Word + le PDF, avec un aperçu. « Valider » garde la nouvelle facture pour le mois suivant.
// Nœud Firebase à part : factures = { settings, docs: { id: { name, b64, updatedAt, prev } }, models: { id: { ref, label, img, boxes, note } } }

let FX = { settings: {}, docs: {}, models: {} };
let fxRef = null, fxLoaded = false;
let fxPhotos = [];          // photos du mois (pas enregistrées en ligne)
let fxResults = {};         // docId -> facture générée
let fxInfo = {};            // docId -> { stamp, data } : compteurs trouvés dans le Word
let fxEditor = null;        // éditeur de carrés ouvert
let fxPreviewFile = null;   // { blob, name } dans l'aperçu
const FX_BOX_TYPES = {
    ref: { name: 'Référence du compteur', color: '#3b9bff' },
    index: { name: 'Cadran (index)', color: '#3ddc84' },
    last: { name: 'Dernier chiffre à ignorer', color: '#ff4d5a' },
    other: { name: 'Autre information', color: '#ffc53d' }
};

function fxCfg() {
    const s = FX.settings || {};
    return { ...FX_DEFAULTS, ...s, labels: { ...FX_DEFAULTS.labels, ...(s.labels || {}) }, tarifs: s.tarifs || {} };
}
function fxId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function fxSet(path, val) {
    // copie locale tout de suite, puis Firebase
    const parts = path.split('/');
    let o = FX;
    parts.slice(0, -1).forEach(k => { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    if (val === null) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = val;
    try { localStorage.setItem('handy-factures-settings', JSON.stringify({ settings: FX.settings })); } catch (e) {}
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && firebase.auth().currentUser) {
        return firebase.database().ref('factures/' + path).set(val).catch(err => { toast('⚠️ Pas enregistré en ligne : ' + (err && err.code || err)); });
    }
    toast('⚠️ Connecte-toi (Google) pour enregistrer en ligne');
    return Promise.resolve();
}
try { const c = JSON.parse(localStorage.getItem('handy-factures-settings')); if (c && c.settings) FX.settings = c.settings; } catch (e) {}

function attachFacturesSync() {
    if (typeof firebase === 'undefined' || !firebase.apps.length) return;
    if (fxRef) fxRef.off('value');
    fxRef = firebase.database().ref('factures');
    fxRef.on('value', snap => {
        const d = snap.val() || {};
        FX = { settings: d.settings || {}, docs: d.docs || {}, models: d.models || {} };
        fxLoaded = true;
        if (S.currentView === 'factures') renderFactures();
        homeTouch();
    }, err => console.warn('Factures', err && err.code));
}

// ---------- Gemini (clé gratuite rangée dans Reels Vault → Analyse IA) ----------
function fxKeys() { return String(((typeof VAULT === 'object' && VAULT.settings) || {}).geminiKey || '').split(/[\s,;]+/).map(k => k.trim()).filter(k => k.length > 10); }
async function fxGemini(parts) {
    const keys = fxKeys();
    if (!keys.length) throw new Error('nokey');
    const models = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash'];
    let last = '';
    for (const key of keys) {
        for (const model of models) {
            const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, maxOutputTokens: 1024, responseMimeType: 'application/json' } })
            }).catch(e => ({ ok: false, status: 0, json: async () => ({ error: { message: 'réseau' } }) }));
            const j = await r.json().catch(() => ({}));
            if (r.ok) {
                const txt = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join('');
                try { return JSON.parse(txt.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { last = 'réponse illisible'; continue; }
            }
            last = (j.error && j.error.message) || 'HTTP ' + r.status;
            if (r.status === 400 && /API key/i.test(last)) break;          // clé fausse -> clé suivante
            if (r.status === 429) break;                                   // quota -> clé suivante
        }
    }
    throw new Error(/quota|429|exhausted/i.test(last) ? 'Quota Gemini atteint pour aujourd’hui' : last || 'Gemini indisponible');
}
function fxDataPart(dataUrl) { const m = String(dataUrl).match(/^data:([^;]+);base64,(.*)$/); return { inline_data: { mime_type: m[1], data: m[2] } }; }
function fxLoadImg(src) { return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; }); }
// Photo réduite (taille raisonnable pour Gemini et Firebase)
async function fxCompress(fileOrUrl, max = 1600, q = 0.85) {
    const src = typeof fileOrUrl === 'string' ? fileOrUrl : URL.createObjectURL(fileOrUrl);
    const img = await fxLoadImg(src);
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    if (typeof fileOrUrl !== 'string') URL.revokeObjectURL(src);
    return c.toDataURL('image/jpeg', q);
}
// Photo avec ses carrés numérotés dessinés dessus
async function fxAnnotated(dataUrl, boxes) {
    const img = await fxLoadImg(dataUrl);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const lw = Math.max(3, c.width / 250);
    (boxes || []).forEach((b, i) => {
        const col = (FX_BOX_TYPES[b.type] || FX_BOX_TYPES.other).color;
        g.strokeStyle = col; g.lineWidth = lw;
        g.strokeRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height);
        const fs = Math.max(18, c.width / 30);
        g.font = `bold ${fs}px sans-serif`;
        g.fillStyle = col; g.fillRect(b.x * c.width, b.y * c.height - fs * 1.2, fs * 1.4, fs * 1.2);
        g.fillStyle = '#000'; g.fillText(String(i + 1), b.x * c.width + fs * 0.3, b.y * c.height - fs * 0.25);
    });
    return c.toDataURL('image/jpeg', 0.85);
}
async function fxCrop(dataUrl, b) {
    const img = await fxLoadImg(dataUrl);
    const pad = 0.15;
    const x = Math.max(0, b.x - b.w * pad), y = Math.max(0, b.y - b.h * pad);
    const w = Math.min(1 - x, b.w * (1 + 2 * pad)), h = Math.min(1 - y, b.h * (1 + 2 * pad));
    const c = document.createElement('canvas');
    const sw = w * img.naturalWidth, sh = h * img.naturalHeight, k = Math.min(3, 900 / Math.max(sw, sh));
    c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    c.getContext('2d').drawImage(img, x * img.naturalWidth, y * img.naturalHeight, sw, sh, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
}
function fxBoxesText(boxes) {
    return (boxes || []).map((b, i) => `  Carré ${i + 1} (${(FX_BOX_TYPES[b.type] || FX_BOX_TYPES.other).name})${b.note ? ' : ' + b.note : ''}`).join('\n');
}
function fxModelsFor(key) {
    return Object.entries(FX.models || {}).map(([id, m]) => ({ id, ...m })).filter(m => m.img && (key ? fxNormRef(m.ref) === key : m.ref === 'general'));
}
async function fxReadWithModels(photo, models) {
    const parts = [{ text: `Tu relèves des compteurs électriques. Lis la photo avec une précision maximale.
Règles :
- "reference_compteur" : la référence / le numéro de série imprimé sur le compteur ("" si illisible).
- "index_brut" : TOUS les chiffres du cadran de consommation, de gauche à droite, Y COMPRIS le dernier chiffre à droite (souvent rouge ou décimal). Uniquement des chiffres. Ne retire aucun chiffre toi-même.
- "confiance" : "haute", "moyenne" ou "faible".
- "remarque" : courte note si un chiffre est douteux (reflet, flou, chiffre entre deux positions).
Ne devine jamais un chiffre illisible : signale-le dans "remarque".` }];
    for (const m of models) {
        parts.push({ text: `EXEMPLE ANNOTÉ PAR L'UTILISATEUR (${m.ref === 'general' ? 'valable pour tous les compteurs' : 'compteur ' + m.ref}). Les carrés numérotés montrent où se trouve chaque information :\n${fxBoxesText(m.boxes)}${m.note ? '\nPrécisions de l’utilisateur : ' + m.note : ''}\nUtilise cet exemple pour savoir OÙ regarder et à QUOI ressemble chaque information sur la nouvelle photo (les valeurs de l'exemple ne sont PAS celles à rendre).` });
        parts.push(fxDataPart(await fxAnnotated(m.img, m.boxes)));
    }
    parts.push({ text: 'PHOTO À LIRE MAINTENANT :' });
    parts.push(fxDataPart(photo.img));
    if (photo.boxes && photo.boxes.length) {
        parts.push({ text: `Sur cette photo, l'utilisateur a encadré :\n${fxBoxesText(photo.boxes)}${photo.note ? '\nPrécisions : ' + photo.note : ''}\nVoici la photo annotée puis un zoom sur chaque carré, dans l'ordre :` });
        parts.push(fxDataPart(await fxAnnotated(photo.img, photo.boxes)));
        for (const b of photo.boxes) parts.push(fxDataPart(await fxCrop(photo.img, b)));
    }
    parts.push({ text: 'Réponds uniquement en JSON : {"reference_compteur": "...", "index_brut": "...", "confiance": "haute|moyenne|faible", "remarque": "..."}' });
    return fxGemini(parts);
}
async function fxReadPhoto(p) {
    p.status = 'reading'; p.error = ''; renderFxPhotos();
    try {
        let r = await fxReadWithModels(p, fxModelsFor(null));
        // Un modèle dessiné pour CE compteur ? on relit avec lui
        const key = fxNormRef(r.reference_compteur);
        const own = key ? fxModelsFor(key) : [];
        if (own.length) r = await fxReadWithModels(p, [...fxModelsFor(null), ...own]);
        p.read = { ref: String(r.reference_compteur || ''), brut: String(r.index_brut || '').replace(/\D/g, ''), confiance: String(r.confiance || 'faible').toLowerCase(), remarque: r.remarque || '', modele: own.length > 0 };
        p.manuel = false;
        fxAutoMatch(p);
        p.status = 'ok';
    } catch (e) {
        p.status = 'error';
        p.error = e.message === 'nokey' ? 'Ajoute ta clé Gemini (gratuite) : Reels Vault → Analyse IA.' : e.message;
    }
    renderFxPhotos();
}

// ---------- Factures Word : compteurs trouvés ----------
async function fxDocInfo(id) {
    const d = FX.docs[id];
    if (!d) return null;
    const stamp = (d.updatedAt || 0) + JSON.stringify(fxCfg().labels);
    if (fxInfo[id] && fxInfo[id].stamp === stamp) return fxInfo[id].data;
    let data;
    try { data = await fxInspect(d.b64, fxCfg()); } catch (e) { data = { error: e.message, compteurs: [] }; }
    fxInfo[id] = { stamp, data };
    return data;
}
function fxMeterIndex() {
    const out = {};
    Object.keys(FX.docs || {}).forEach(id => {
        const info = fxInfo[id] && fxInfo[id].data;
        (info && info.compteurs || []).forEach(c => { if (c.key) out[c.key] = { docId: id, n: c.n, ref: c.ref }; });
    });
    // Compteurs sans numéro dans la facture : la référence lue sur la photo est retenue quand tu choisis le compteur à la main
    Object.entries((FX.settings || {}).aliases || {}).forEach(([k, a]) => { if (!out[k] && a && FX.docs[a.docId]) out[k] = { docId: a.docId, n: a.n, ref: k }; });
    return out;
}
function fxAutoMatch(p) {
    const idx = fxMeterIndex();
    const cands = [fxNormRef(p.read && p.read.ref), fxNormRef(p.name.replace(/\.[^.]+$/, ''))];
    p.match = null;
    for (const c of cands) {
        if (!c) continue;
        if (idx[c]) { p.match = { docId: idx[c].docId, n: idx[c].n }; return; }
        const k = Object.keys(idx).find(k => k.length >= 4 && (c.includes(k) || k.includes(c)));
        if (k) { p.match = { docId: idx[k].docId, n: idx[k].n }; return; }
    }
}
let fxDocWarn = [];
// Les anciens .doc (Word 97-2003) ne se lisent pas dans le navigateur : on explique quoi faire
function fxShowDocWarn(names) {
    const box = document.getElementById('fxDocWarn');
    if (!box) return;
    box.hidden = false;
    box.innerHTML = `<b>⚠️ ${names.length} fichier(s) au format ancien Word (.doc) :</b> ${names.map(escHtml).join(', ')}<br>
        Handy lit seulement le format récent <b>.docx</b>. Une seule fois suffit : ouvre la facture dans Word → <i>Fichier → Enregistrer sous</i> → type <b>« Document Word (*.docx) »</b>, puis importe le .docx.
        Tes factures de novembre sont <b>déjà converties</b> dans le dossier <b>Facture d'electricite › Compagnie (docx)</b> sur ton Bureau.
        Ensuite, Handy crée lui-même les .docx des mois suivants.
        <button class="btn" onclick="this.parentNode.hidden=true">OK</button>`;
}
async function fxImportDocx(files) {
    fxDocWarn = [];
    for (const f of files) {
        if (/\.doc$/i.test(f.name)) { fxDocWarn.push(f.name); continue; }
        if (!/\.docx$/i.test(f.name)) { toast('« ' + f.name + ' » n’est pas un fichier Word'); continue; }
        const b64 = await fxBlobToB64(f);
        try { await fxOpenDocx(b64); } catch (e) { toast(e.message); continue; }
        const same = Object.entries(FX.docs || {}).find(([, d]) => d.name === f.name);
        const id = same ? same[0] : fxId();
        await fxSet('docs/' + id, { name: f.name, b64, updatedAt: Date.now(), ...(same ? { prev: { name: same[1].name, b64: same[1].b64, updatedAt: same[1].updatedAt || 0 } } : {}) });
        toast('📄 ' + f.name + (same ? ' remplacée' : ' ajoutée'));
    }
    if (fxDocWarn.length) fxShowDocWarn(fxDocWarn);
    renderFactures();
}

// ---------- Rendu ----------
function renderFactures() {
    const v = document.getElementById('facturesView');
    if (!v) return;
    renderFxKey();
    renderFxDocs();
    renderFxPhotos();
    renderFxResults();
    renderFxModels();
}
function renderFxKey() {
    const el = document.getElementById('fxKeyState');
    if (!el) return;
    const n = fxKeys().length;
    el.innerHTML = n ? `<span class="fx-pill ok">✓ Clé Gemini prête${n > 1 ? ' (' + n + ' clés)' : ''}</span>`
        : `<span class="fx-pill warn">Clé Gemini manquante</span> <button class="btn" onclick="switchView('vault');setTimeout(()=>openVaultAi&&openVaultAi(),300)">Ajouter ma clé gratuite</button>`;
}
async function renderFxDocs() {
    const box = document.getElementById('fxDocs');
    if (!box) return;
    const ids = Object.keys(FX.docs || {}).sort((a, b) => (FX.docs[a].name || '').localeCompare(FX.docs[b].name || ''));
    if (!ids.length) { box.innerHTML = `<p class="fx-empty">${fxLoaded ? 'Aucune facture pour l’instant. Importe tes factures Word (.docx) du mois précédent.' : 'Chargement…'}</p>`; return; }
    box.innerHTML = ids.map(id => `<div class="fx-doc" id="fxDoc-${id}"><div class="fx-doc-name"><span class="material-icons-outlined">description</span><b>${escHtml(FX.docs[id].name)}</b></div><div class="fx-doc-meta">Lecture…</div></div>`).join('');
    for (const id of ids) {
        const info = await fxDocInfo(id);
        const el = document.getElementById('fxDoc-' + id);
        if (!el || !info) continue;
        const d = FX.docs[id];
        el.querySelector('.fx-doc-meta').innerHTML = info.error ? `<span class="fx-bad">${escHtml(info.error)}</span>`
            : (info.compteurs.length ? info.compteurs.map(c => `<span class="fx-chip">Compteur ${c.n}${c.label ? ' · ' + escHtml(c.label) : ''} · <b>${c.ref ? escHtml(c.ref) : 'sans n° (choisis-le sur la photo)'}</b> · dernier index ${escHtml(c.nouvel || '?')}</span>`).join('') : `<span class="fx-bad">Aucun repère « ${escHtml(fxCfg().labels.reference)} » trouvé : vérifie les repères dans Réglages.</span>`)
              + (info.total ? `<span class="fx-chip">Total : ${escHtml(info.total)}</span>` : '')
              + `<div class="fx-row">
                    <button class="btn" onclick="fxPreviewDoc('${id}')"><span class="material-icons-outlined">visibility</span> Aperçu</button>
                    <button class="btn" onclick="fxPdfDoc('${id}')"><span class="material-icons-outlined">picture_as_pdf</span> PDF</button>
                    <button class="btn" onclick="fxDownloadB64('${id}')"><span class="material-icons-outlined">download</span> Word</button>
                    ${d.prev ? `<button class="btn" onclick="fxUndoDoc('${id}')" title="Revenir à la version d'avant"><span class="material-icons-outlined">undo</span> Annuler</button>` : ''}
                    <button class="btn danger" onclick="fxDeleteDoc('${id}')"><span class="material-icons-outlined">delete</span></button>
                 </div>`;
    }
    renderFxPhotos();   // les correspondances dépendent des compteurs trouvés
}
function fxMatchOptions(p) {
    const opts = ['<option value="">— Choisir le compteur —</option>'];
    Object.keys(FX.docs || {}).forEach(id => {
        const info = fxInfo[id] && fxInfo[id].data;
        (info && info.compteurs || []).forEach(c => {
            const val = id + '|' + c.n, sel = p.match && p.match.docId === id && p.match.n === c.n;
            opts.push(`<option value="${val}" ${sel ? 'selected' : ''}>${escHtml(FX.docs[id].name.replace(/\.docx$/i, ''))} · compteur ${c.n}${c.ref ? ' (' + escHtml(c.ref) + ')' : ''}</option>`);
        });
    });
    return opts.join('');
}
function renderFxPhotos() {
    const box = document.getElementById('fxPhotos');
    if (!box) return;
    const ign = fxCfg().ignorerDernier;
    if (!fxPhotos.length) { box.innerHTML = '<p class="fx-empty">Ajoute les photos des compteurs de ce mois.</p>'; return; }
    box.innerHTML = fxPhotos.map(p => {
        const r = p.read || {};
        let retenu = '';
        try { if (r.brut) retenu = fxApplyLastDigit(r.brut, ign && !p.manuel); } catch (e) {}
        const st = p.status === 'reading' ? '<span class="fx-pill">Lecture par Gemini…</span>'
            : p.status === 'error' ? `<span class="fx-pill bad">${escHtml(p.error)}</span>`
            : p.status === 'ok' ? `<span class="fx-pill ${r.confiance === 'haute' || p.manuel ? 'ok' : 'warn'}">${p.manuel ? 'Corrigé à la main' : 'Confiance ' + escHtml(r.confiance || '?')}${r.modele ? ' · modèle appris' : ''}</span>` : '<span class="fx-pill">En attente</span>';
        return `<div class="fx-photo">
            <div class="fx-thumb" onclick="fxOpenEditor('photo','${p.id}')" title="Encadrer les informations">
                <img src="${p.img}" alt="">
                ${(p.boxes || []).map(b => `<i style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%;border-color:${(FX_BOX_TYPES[b.type] || FX_BOX_TYPES.other).color}"></i>`).join('')}
            </div>
            <div class="fx-photo-body">
                <div class="fx-photo-top"><b>${escHtml(p.name)}</b>${st}</div>
                ${r.remarque ? `<p class="fx-note">💬 ${escHtml(r.remarque)}</p>` : ''}
                <div class="fx-grid">
                    <label>Référence lue<input class="qa-input" value="${escHtml(r.ref || '')}" onchange="fxEditRead('${p.id}','ref',this.value)"></label>
                    <label>Tous les chiffres lus<input class="qa-input" inputmode="numeric" value="${escHtml(r.brut || '')}" onchange="fxEditRead('${p.id}','brut',this.value)"></label>
                    <label>Index retenu ${ign && !p.manuel ? '<small>(sans le dernier chiffre)</small>' : ''}<input class="qa-input fx-strong" inputmode="numeric" value="${retenu}" onchange="fxEditRead('${p.id}','retenu',this.value)"></label>
                </div>
                <select class="qa-input" onchange="fxSetMatch('${p.id}',this.value)">${fxMatchOptions(p)}</select>
                <div class="fx-row">
                    <button class="btn" onclick="fxOpenEditor('photo','${p.id}')"><span class="material-icons-outlined">crop_free</span> Encadrer / apprendre</button>
                    <button class="btn" onclick="fxReadPhoto(fxPhoto('${p.id}'))"><span class="material-icons-outlined">refresh</span> Relire</button>
                    <button class="btn danger" onclick="fxRemovePhoto('${p.id}')"><span class="material-icons-outlined">close</span></button>
                </div>
            </div>
        </div>`;
    }).join('');
}
function fxPhoto(id) { return fxPhotos.find(p => p.id === id); }
function fxEditRead(id, field, val) {
    const p = fxPhoto(id); if (!p) return;
    p.read = p.read || {};
    if (field === 'retenu') { p.read.brut = String(val).replace(/\D/g, ''); p.manuel = true; }
    else if (field === 'brut') { p.read.brut = String(val).replace(/\D/g, ''); p.manuel = false; }
    else { p.read.ref = val; fxAutoMatch(p); }
    if (p.status !== 'ok') p.status = 'ok';
    renderFxPhotos();
}
function fxSetMatch(id, v) {
    const p = fxPhoto(id); if (!p) return;
    if (!v) { p.match = null; return; }
    const [docId, n] = v.split('|'); p.match = { docId, n: +n };
    const key = fxNormRef(p.read && p.read.ref);
    const info = fxInfo[docId] && fxInfo[docId].data;
    const c = info && (info.compteurs || []).find(x => x.n === +n);
    if (key && key.length >= 4 && c && c.key !== key) { fxSet('settings/aliases/' + key, { docId, n: +n }); toast('Retenu : la photo ' + p.read.ref + ' = ' + FX.docs[docId].name.replace(/\.docx$/i, '') + ' compteur ' + n); }
}
function fxRemovePhoto(id) { fxPhotos = fxPhotos.filter(p => p.id !== id); renderFxPhotos(); }
async function fxAddPhotos(files) {
    const added = [];
    for (const f of files) {
        if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic)$/i.test(f.name)) continue;
        try { const p = { id: fxId(), name: f.name || 'photo.jpg', img: await fxCompress(f), boxes: [], status: 'wait' }; fxPhotos.push(p); added.push(p); }
        catch (e) { toast('Photo illisible : ' + f.name); }
    }
    renderFxPhotos();
    if (fxKeys().length) for (const p of added) await fxReadPhoto(p);
    else if (added.length) toast('Ajoute ta clé Gemini pour la lecture automatique (ou saisis les index à la main)');
}

// ---------- Génération ----------
async function fxGenerate() {
    const cfg = fxCfg(), today = new Date();
    const byDoc = {};
    const problems = [];
    fxPhotos.forEach(p => {
        if (!p.match) { if (p.read) problems.push(`${p.name} : compteur non trouvé (réf. « ${p.read.ref || '?'} »)`); return; }
        let idx;
        try { idx = fxApplyLastDigit(p.read && p.read.brut, cfg.ignorerDernier && !p.manuel); } catch (e) { problems.push(`${p.name} : ${e.message}`); return; }
        (byDoc[p.match.docId] = byDoc[p.match.docId] || {})[p.match.n] = { nouvelIndex: idx, brut: (p.read || {}).brut, confiance: (p.read || {}).confiance, remarque: (p.read || {}).remarque, manuel: p.manuel, photo: p.name };
    });
    if (!Object.keys(byDoc).length) { toast('Aucune photo reliée à une facture'); return; }
    const btn = document.getElementById('fxGenBtn'); if (btn) { btn.disabled = true; btn.textContent = 'Génération…'; }
    fxResults = {};
    for (const [docId, rel] of Object.entries(byDoc)) {
        try { fxResults[docId] = await fxUpdateInvoice(FX.docs[docId], rel, cfg, today); }
        catch (e) { fxResults[docId] = { error: e.message, name: FX.docs[docId].name }; }
    }
    fxResults._problems = problems;
    if (btn) { btn.disabled = false; btn.innerHTML = '<span class="material-icons-outlined">bolt</span> Générer les factures du mois'; }
    renderFxResults();
    document.getElementById('fxResults')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function renderFxResults() {
    const box = document.getElementById('fxResults');
    if (!box) return;
    const ids = Object.keys(fxResults).filter(k => k !== '_problems');
    if (!ids.length) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    const cfg = fxCfg();
    const probs = fxResults._problems || [];
    box.innerHTML = `<div class="fx-card-head"><h3>Factures générées</h3><div class="fx-row">
            <button class="btn" onclick="fxCsv()"><span class="material-icons-outlined">table_view</span> Rapport CSV</button>
            <button class="btn-primary" onclick="fxValidateAll()"><span class="material-icons-outlined">done_all</span> Tout valider pour le mois prochain</button></div></div>
        ${probs.length ? `<div class="fx-alert">⚠️ ${probs.map(escHtml).join('<br>⚠️ ')}</div>` : ''}
        ${ids.map(id => {
            const r = fxResults[id];
            if (r.error) return `<div class="fx-res"><b>${escHtml(r.name)}</b><div class="fx-alert">❌ ${escHtml(r.error)}</div></div>`;
            return `<div class="fx-res">
                <div class="fx-res-top"><b>${escHtml(r.name)}</b><span class="fx-pill ${r.statut === 'OK' ? 'ok' : r.statut === 'INCOMPLET' ? 'bad' : 'warn'}">${r.statut === 'OK' ? 'OK' : r.statut === 'INCOMPLET' ? 'Incomplet' : 'À vérifier'}</span>${r.validated ? '<span class="fx-pill ok">Validée</span>' : ''}</div>
                <table class="fx-table"><thead><tr><th>Cpt</th><th>Référence</th><th>Ancien</th><th>Nouvel</th><th>Diff.</th><th>Montant</th></tr></thead><tbody>
                ${r.lines.map(l => l.statut === 'PHOTO_MANQUANTE' ? `<tr class="fx-miss"><td>${l.n}</td><td>${escHtml(l.ref)}</td><td colspan="4">Photo manquante</td></tr>`
                    : `<tr><td>${l.n}</td><td>${escHtml(l.ref)}</td><td>${fxFmtNum(l.ancien, 0, cfg.sepMilliers)}</td><td>${fxFmtNum(l.nouvel, 0, cfg.sepMilliers)}<small> (lu ${escHtml(l.brut || '')})</small></td><td>${fxFmtNum(l.diff, 0, cfg.sepMilliers)}</td><td>${escHtml(fxFmtMoney(l.montant, cfg))}</td></tr>`).join('')}
                <tr class="fx-total"><td colspan="5">Total général</td><td>${escHtml(r.totalTxt)}</td></tr></tbody></table>
                ${r.alerts.length ? `<div class="fx-alert">⚠️ ${r.alerts.map(escHtml).join('<br>⚠️ ')}</div>` : ''}
                <div class="fx-row">
                    <button class="btn" onclick="fxPreviewResult('${id}')"><span class="material-icons-outlined">visibility</span> Aperçu</button>
                    <button class="btn" onclick="fxDownload(fxResults['${id}'].blob, fxResults['${id}'].name)"><span class="material-icons-outlined">description</span> Word</button>
                    <button class="btn" onclick="fxPdfResult('${id}')"><span class="material-icons-outlined">picture_as_pdf</span> PDF</button>
                    ${navigator.canShare ? `<button class="btn" onclick="fxShareResult('${id}')"><span class="material-icons-outlined">share</span> Envoyer</button>` : ''}
                    ${r.validated ? '' : `<button class="btn-primary" onclick="fxValidate('${id}')"><span class="material-icons-outlined">check</span> Valider</button>`}
                </div>
            </div>`;
        }).join('')}`;
}
async function fxValidate(id, quiet) {
    const r = fxResults[id], d = FX.docs[id];
    if (!r || r.error || r.validated || !d) return;
    await fxSet('docs/' + id, { name: r.name, b64: r.b64, updatedAt: Date.now(), prev: { name: d.name, b64: d.b64, updatedAt: d.updatedAt || 0 } });
    r.validated = true;
    // les photos utilisées ont servi
    fxPhotos = fxPhotos.filter(p => !(p.match && p.match.docId === id));
    if (!quiet) { toast('✅ ' + r.name + ' gardée pour le mois prochain'); renderFactures(); }
}
async function fxValidateAll() {
    const ids = Object.keys(fxResults).filter(k => k !== '_problems' && !fxResults[k].error && !fxResults[k].validated);
    if (!ids.length) return;
    if (!confirm(`Garder ${ids.length} nouvelle(s) facture(s) comme base du mois prochain ? (l'ancienne version reste récupérable avec « Annuler »)`)) return;
    for (const id of ids) await fxValidate(id, true);
    toast('✅ ' + ids.length + ' facture(s) validée(s)');
    renderFactures();
}
async function fxUndoDoc(id) {
    const d = FX.docs[id];
    if (!d || !d.prev || !confirm('Revenir à « ' + d.prev.name + ' » (version d’avant) ?')) return;
    await fxSet('docs/' + id, { ...d.prev });
    renderFactures();
}
async function fxDeleteDoc(id) {
    const d = FX.docs[id];
    if (!d || !confirm('Retirer « ' + d.name + ' » de Handy ? (le fichier sur ton téléphone/PC n’est pas touché)')) return;
    await fxSet('docs/' + id, null);
    renderFactures();
}
function fxCsv() {
    const cfg = fxCfg(), rows = [['facture', 'nb_compteurs', 'compteur', 'reference', 'photo', 'chiffres_lus', 'ancien_index', 'nouvel_index', 'difference', 'prix_unitaire', 'montant', 'total_facture', 'confiance', 'statut', 'nouvelle_facture', 'alerte']];
    Object.entries(fxResults).forEach(([id, r]) => {
        if (id === '_problems') return;
        if (r.error) { rows.push([r.name, '', '', '', '', '', '', '', '', '', '', '', '', 'ERREUR', '', r.error]); return; }
        r.lines.forEach(l => rows.push([FX.docs[id] ? FX.docs[id].name : '', r.nbCompteurs, l.n, l.ref, l.photo || '', l.brut || '', l.ancien ?? '', l.nouvel ?? '', l.diff ?? '', l.prix ?? '', l.montant ?? '', r.total, l.confiance || '', l.statut, r.name, l.alerte || '']));
    });
    (fxResults._problems || []).forEach(p => rows.push(['', '', '', '', '', '', '', '', '', '', '', '', '', 'ERREUR_CORRESPONDANCE', '', p]));
    const csv = '﻿' + rows.map(r => r.map(c => { const s = String(c); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
    fxDownload(new Blob([csv], { type: 'text/csv' }), 'rapport_' + fxFmtDate(new Date(), 'AAAA-MM-JJ') + '.csv');
}

// ---------- Téléchargement / partage / aperçu ----------
function fxDownload(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function fxDownloadB64(id) { const d = FX.docs[id]; if (d) fxDownload(new Blob([fxB64ToBytes(d.b64)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), d.name); }
function fxPdfName(n) { return String(n).replace(/\.docx$/i, '') + '.pdf'; }
async function fxMakePdf(src, name) {
    toast('Création du PDF…');
    try { const f = await fxDocxToPdf(src, fxPdfName(name)); fxDownload(f, f.name); return f; }
    catch (e) { toast('❌ PDF : ' + e.message); }
}
function fxPdfDoc(id) { const d = FX.docs[id]; if (d) fxMakePdf(d.b64, d.name); }
function fxPdfResult(id) { const r = fxResults[id]; if (r) fxMakePdf(r.blob, r.name); }
async function fxShareResult(id) {
    const r = fxResults[id]; if (!r) return;
    try {
        toast('Préparation…');
        const pdf = await fxDocxToPdf(r.blob, fxPdfName(r.name));
        const word = new File([r.blob], r.name, { type: r.blob.type });
        const files = navigator.canShare({ files: [pdf, word] }) ? [pdf, word] : [pdf];
        await navigator.share({ files, title: r.name });
    } catch (e) { if (e.name !== 'AbortError') toast('❌ ' + e.message); }
}
async function fxOpenPreview(src, name) {
    fxPreviewFile = { src, name };
    const ov = document.getElementById('fxPreviewOverlay');
    document.getElementById('fxPreviewTitle').textContent = name;
    const body = document.getElementById('fxPreviewBody');
    body.innerHTML = '<p class="fx-empty">Chargement de l’aperçu…</p>';
    ov.classList.add('active');
    try { await fxRenderPreview(src, body); fxFitPreview(); }
    catch (e) { body.innerHTML = `<p class="fx-bad">${escHtml(e.message)}</p>`; }
}
function fxFitPreview() {
    const body = document.getElementById('fxPreviewBody');
    const wrap = body && body.querySelector('.docx-wrapper');
    const page = wrap && wrap.querySelector('section.docx');
    if (!page) return;
    wrap.style.zoom = '';
    const k = Math.min(1, (body.clientWidth - 16) / (page.offsetWidth + 20));
    wrap.style.zoom = k;
}
window.addEventListener('resize', () => {
    if (document.getElementById('fxPreviewOverlay')?.classList.contains('active')) fxFitPreview();
    if (fxEditor) fxEdFitLayer();
});
function fxClosePreview() { document.getElementById('fxPreviewOverlay').classList.remove('active'); fxPreviewFile = null; }
function fxPreviewDoc(id) { const d = FX.docs[id]; if (d) fxOpenPreview(d.b64, d.name); }
function fxPreviewResult(id) { const r = fxResults[id]; if (r) fxOpenPreview(r.blob, r.name); }
function fxPreviewPdf() { if (fxPreviewFile) fxMakePdf(fxPreviewFile.src, fxPreviewFile.name); }
function fxPreviewWord() {
    if (!fxPreviewFile) return;
    const s = fxPreviewFile.src;
    fxDownload(typeof s === 'string' ? new Blob([fxB64ToBytes(s)]) : s, fxPreviewFile.name);
}
// Convertisseur libre : n'importe quel Word -> aperçu -> PDF
async function fxConvertFile(files) {
    const f = files && files[0];
    if (!f) return;
    if (/\.doc$/i.test(f.name)) { fxShowDocWarn([f.name]); return; }
    if (!/\.docx$/i.test(f.name)) { toast('Choisis un fichier Word (.docx)'); return; }
    fxOpenPreview(f, f.name);
}

// ---------- Éditeur de carrés (apprendre au modèle) ----------
function fxOpenEditor(kind, id) {
    let img, boxes, note, ref = 'general';
    if (kind === 'photo') {
        const p = fxPhoto(id); if (!p) return;
        img = p.img; boxes = JSON.parse(JSON.stringify(p.boxes || [])); note = p.note || '';
        ref = (p.read && p.read.ref) || (p.match && fxInfo[p.match.docId] && ((fxInfo[p.match.docId].data.compteurs || []).find(c => c.n === p.match.n) || {}).ref) || 'general';
    } else {
        const m = FX.models[id]; if (!m) return;
        img = m.img; boxes = JSON.parse(JSON.stringify(m.boxes || [])); note = m.note || ''; ref = m.ref;
    }
    fxEditor = { kind, id, img, boxes, note, ref, type: 'index', drawing: null };
    const layer = document.getElementById('fxEdLayer');
    if (!layer.dataset.bound) {   // l'éditeur est plus bas dans la page que ce script : on branche au premier usage
        layer.dataset.bound = '1';
        layer.addEventListener('pointerdown', fxEdDown);
        layer.addEventListener('pointermove', fxEdMove);
        layer.addEventListener('pointerup', fxEdUp);
        layer.addEventListener('pointercancel', fxEdUp);
    }
    const edImg = document.getElementById('fxEdImg');
    edImg.onload = () => requestAnimationFrame(fxEdFitLayer);
    edImg.src = img;
    document.getElementById('fxEdNote').value = note;
    const refs = new Set(['general']);
    Object.keys(fxInfo).forEach(d => ((fxInfo[d].data || {}).compteurs || []).forEach(c => refs.add(c.ref)));
    if (ref) refs.add(ref);
    document.getElementById('fxEdRef').innerHTML = [...refs].map(r => `<option value="${escHtml(r)}" ${r === ref ? 'selected' : ''}>${r === 'general' ? 'Modèle général (tous les compteurs)' : 'Compteur ' + escHtml(r)}</option>`).join('');
    document.getElementById('fxEdSaveModelRow').hidden = kind !== 'photo';
    document.getElementById('fxEdSaveModel').checked = true;
    fxSetBoxType('index');
    renderFxEditor();
    document.getElementById('fxEditorOverlay').classList.add('active');
    requestAnimationFrame(fxEdFitLayer);
}
// Le calque de dessin épouse exactement la photo affichée
function fxEdFitLayer() {
    const img = document.getElementById('fxEdImg'), layer = document.getElementById('fxEdLayer');
    if (!img || !layer) return;
    Object.assign(layer.style, { left: img.offsetLeft + 'px', top: img.offsetTop + 'px', width: img.offsetWidth + 'px', height: img.offsetHeight + 'px' });
}
function fxSetBoxType(t) {
    if (!fxEditor) return;
    fxEditor.type = t;
    document.querySelectorAll('#fxEdTypes button').forEach(b => b.classList.toggle('active', b.dataset.type === t));
}
function renderFxEditor() {
    const e = fxEditor; if (!e) return;
    const layer = document.getElementById('fxEdLayer');
    layer.innerHTML = e.boxes.map((b, i) => `<i class="fx-box" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%;--c:${(FX_BOX_TYPES[b.type] || FX_BOX_TYPES.other).color}"><span>${i + 1}</span></i>`).join('')
        + (e.drawing ? `<i class="fx-box drawing" style="left:${e.drawing.x * 100}%;top:${e.drawing.y * 100}%;width:${e.drawing.w * 100}%;height:${e.drawing.h * 100}%;--c:${FX_BOX_TYPES[e.type].color}"></i>` : '');
    document.getElementById('fxEdList').innerHTML = e.boxes.length ? e.boxes.map((b, i) => `<div class="fx-ed-item" style="--c:${(FX_BOX_TYPES[b.type] || FX_BOX_TYPES.other).color}">
            <span class="fx-ed-n">${i + 1}</span>
            <select class="qa-input" onchange="fxEditor.boxes[${i}].type=this.value;renderFxEditor()">${Object.entries(FX_BOX_TYPES).map(([k, t]) => `<option value="${k}" ${k === b.type ? 'selected' : ''}>${t.name}</option>`).join('')}</select>
            <button class="btn danger" onclick="fxEditor.boxes.splice(${i},1);renderFxEditor()" aria-label="Supprimer ce carré"><span class="material-icons-outlined">delete</span></button>
            <input class="qa-input" placeholder="Précision (ex : « le chiffre rouge ne compte pas »)" value="${escHtml(b.note || '')}" oninput="fxEditor.boxes[${i}].note=this.value">
        </div>`).join('') : '<p class="fx-empty">Glisse ton doigt (ou la souris) sur la photo pour dessiner un carré.</p>';
}
function fxEdPoint(ev) {
    const r = document.getElementById('fxEdLayer').getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
}
function fxEdDown(ev) {
    if (!fxEditor) return;
    ev.preventDefault();
    ev.target.setPointerCapture && ev.target.setPointerCapture(ev.pointerId);
    const p = fxEdPoint(ev);
    fxEditor.start = p; fxEditor.drawing = { x: p.x, y: p.y, w: 0, h: 0 };
}
function fxEdMove(ev) {
    const e = fxEditor; if (!e || !e.start) return;
    ev.preventDefault();
    const p = fxEdPoint(ev);
    e.drawing = { x: Math.min(p.x, e.start.x), y: Math.min(p.y, e.start.y), w: Math.abs(p.x - e.start.x), h: Math.abs(p.y - e.start.y) };
    renderFxEditor();
}
function fxEdUp() {
    const e = fxEditor; if (!e || !e.start) return;
    const d = e.drawing;
    e.start = null; e.drawing = null;
    if (d && d.w > 0.01 && d.h > 0.01) e.boxes.push({ ...d, type: e.type, note: '' });
    renderFxEditor();
}
function fxCloseEditor() { document.getElementById('fxEditorOverlay').classList.remove('active'); fxEditor = null; }
async function fxSaveEditor(relire) {
    const e = fxEditor; if (!e) return;
    e.note = document.getElementById('fxEdNote').value.trim();
    const ref = document.getElementById('fxEdRef').value || 'general';
    const saveModel = e.kind === 'model' || document.getElementById('fxEdSaveModel').checked;
    if (e.kind === 'photo') {
        const p = fxPhoto(e.id);
        if (p) { p.boxes = e.boxes; p.note = e.note; }
    }
    if (saveModel && e.boxes.length) {
        // un seul modèle par compteur (on remplace l'ancien)
        const existing = e.kind === 'model' ? e.id : (Object.entries(FX.models || {}).find(([, m]) => fxNormRef(m.ref) === fxNormRef(ref) || (ref === 'general' && m.ref === 'general')) || [])[0];
        const id = existing || fxId();
        await fxSet('models/' + id, { ref, img: await fxCompress(e.img, 1000, 0.75), boxes: e.boxes.map(b => ({ x: +b.x.toFixed(4), y: +b.y.toFixed(4), w: +b.w.toFixed(4), h: +b.h.toFixed(4), type: b.type, note: b.note || '' })), note: e.note, updatedAt: Date.now() });
        toast('🧠 Modèle enregistré : ' + (ref === 'general' ? 'tous les compteurs' : 'compteur ' + ref));
    }
    const kind = e.kind, id = e.id;
    fxCloseEditor();
    renderFactures();
    if (relire && kind === 'photo') { const p = fxPhoto(id); if (p) fxReadPhoto(p); }
}
function renderFxModels() {
    const box = document.getElementById('fxModels');
    if (!box) return;
    const list = Object.entries(FX.models || {});
    box.innerHTML = list.length ? list.map(([id, m]) => `<div class="fx-model">
            <div class="fx-thumb small" onclick="fxOpenEditor('model','${id}')"><img src="${m.img}" alt="">${(m.boxes || []).map(b => `<i style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%;border-color:${(FX_BOX_TYPES[b.type] || FX_BOX_TYPES.other).color}"></i>`).join('')}</div>
            <div><b>${m.ref === 'general' ? 'Tous les compteurs' : 'Compteur ' + escHtml(m.ref)}</b><small>${(m.boxes || []).length} carré(s)${m.note ? ' · ' + escHtml(m.note.slice(0, 60)) : ''}</small>
            <div class="fx-row"><button class="btn" onclick="fxOpenEditor('model','${id}')"><span class="material-icons-outlined">edit</span> Modifier</button><button class="btn danger" onclick="if(confirm('Supprimer ce modèle ?'))fxSet('models/${id}',null).then(renderFactures)"><span class="material-icons-outlined">delete</span></button></div></div>
        </div>`).join('') : '<p class="fx-empty">Aucun modèle. Ouvre une photo avec « Encadrer / apprendre » pour en créer un.</p>';
}

// ---------- Réglages ----------
function fxOpenSettings() {
    const c = fxCfg();
    const f = document.getElementById('fxSettingsForm');
    f.innerHTML = `
        <div class="fx-grid">
            <label>Prix unitaire par défaut<input class="qa-input" id="fxSetPrix" inputmode="decimal" value="${c.prix}"></label>
            <label>Devise<input class="qa-input" id="fxSetDevise" value="${escHtml(c.devise)}"></label>
            <label>Unité des index<input class="qa-input" id="fxSetUnite" value="${escHtml(c.unite)}" placeholder="kWh (vide = rien)"></label>
            <label>Format de la date<select class="qa-input" id="fxSetDate">${['JJ/MM/AAAA', 'JJ-MM-AAAA', 'AAAA-MM-JJ', 'JJ.MM.AAAA'].map(x => `<option ${x === c.formatDate ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
            <label>Séparateur des milliers<select class="qa-input" id="fxSetSep"><option value=" " ${c.sepMilliers === ' ' ? 'selected' : ''}>Espace (12 500)</option><option value="" ${c.sepMilliers === '' ? 'selected' : ''}>Aucun (12500)</option><option value="." ${c.sepMilliers === '.' ? 'selected' : ''}>Point (12.500)</option></select></label>
        </div>
        <label class="fx-check"><input type="checkbox" id="fxSetLast" ${c.ignorerDernier ? 'checked' : ''}> Toujours retirer le dernier chiffre à droite du compteur</label>
        <h4>Repères dans tes factures Word</h4>
        <p class="fx-help">Écris le libellé exactement comme dans ta facture (sans le « : »). « Montant » trouve aussi « Montant 1 », « Montant 2 ». La valeur peut être après « : » ou dans la case d'à côté d'un tableau.</p>
        <div class="fx-grid">${Object.keys(FX_DEFAULTS.labels).map(k => `<label>${FX_LABEL_NAMES[k]}<input class="qa-input" data-label="${k}" value="${escHtml(c.labels[k])}"></label>`).join('')}</div>
        <h4>Tarifs spéciaux par compteur</h4>
        <p class="fx-help">Une ligne par compteur : <code>référence = prix</code>. Sinon, le prix écrit dans la facture, sinon le prix par défaut.</p>
        <textarea class="qa-input" id="fxSetTarifs" rows="3" placeholder="01458923 = 95">${Object.entries(c.tarifs).map(([k, v]) => k + ' = ' + v).join('\n')}</textarea>`;
    document.getElementById('fxSettingsOverlay').classList.add('active');
}
function fxCloseSettings() { document.getElementById('fxSettingsOverlay').classList.remove('active'); }
async function fxSaveSettings() {
    const g = id => document.getElementById(id);
    const labels = {};
    document.querySelectorAll('#fxSettingsForm [data-label]').forEach(i => { labels[i.dataset.label] = i.value.trim().replace(/\s*:\s*$/, '') || FX_DEFAULTS.labels[i.dataset.label]; });
    const tarifs = {};
    g('fxSetTarifs').value.split(/\n/).forEach(l => { const m = l.match(/^\s*(.+?)\s*[=:]\s*([\d.,]+)\s*$/); if (m) tarifs[fxNormRef(m[1])] = parseFloat(m[2].replace(',', '.')); });
    let prix = parseFloat(String(g('fxSetPrix').value).replace(',', '.'));
    if (!(prix >= 0)) prix = FX_DEFAULTS.prix;
    await fxSet('settings', { prix, devise: g('fxSetDevise').value.trim(), unite: g('fxSetUnite').value.trim(), formatDate: g('fxSetDate').value, sepMilliers: g('fxSetSep').value, ignorerDernier: g('fxSetLast').checked, labels, tarifs, aliases: (FX.settings || {}).aliases || {} });
    fxInfo = {};
    fxCloseSettings();
    toast('Réglages enregistrés');
    renderFactures();
}

(function initFactures() {
    const prevHash = typeof openViewFromHash === 'function' ? openViewFromHash : null;
    openViewFromHash = function () { if (location.hash === '#factures') switchView('factures'); else if (prevHash) prevHash(); };
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (document.getElementById('fxEditorOverlay')?.classList.contains('active')) fxCloseEditor();
        else if (document.getElementById('fxPreviewOverlay')?.classList.contains('active')) fxClosePreview();
        else if (document.getElementById('fxSettingsOverlay')?.classList.contains('active')) fxCloseSettings();
    });
    setTimeout(() => {
        if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && firebase.auth) {
            firebase.auth().onAuthStateChanged(u => { if (u) attachFacturesSync(); });
        }
    }, 0);
})();
