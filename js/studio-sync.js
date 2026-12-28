// ==================== STUDIO : les fichiers passent d'un appareil à l'autre ====================
// La liste (nom, taille, durée…) est dans Firebase « studio/files », le contenu dans Cloudflare (dossier studio-media).
// Chaque appareil garde sa copie (IndexedDB) : il envoie ce que le compte n'a pas, et reçoit ce qui lui manque.
// Un fichier supprimé laisse { del: date } dans la liste, pour que les autres appareils l'enlèvent au lieu de le renvoyer.
const ST_CLOUD = 'https://handy-studio-media.bambie-app.workers.dev';
const ST_PART = 20 * 1024 * 1024, ST_MAX = 100 * 1024 * 1024, ST_IMG_BIG = 1.5 * 1024 * 1024;
let stSyncRun = false, stSyncAgain = false, stSyncTimer = null, stSyncTry = 0, stSyncSay = '';

function stSyncUser() { try { return firebase.auth().currentUser; } catch (e) { return null; } }
async function stCloud(method, path, body) {
    const r = await fetch(ST_CLOUD + '/f/' + path, { method, body, headers: { Authorization: 'Bearer ' + await stSyncUser().getIdToken() } });
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).error || 'erreur') + ' ' + r.status);
    return r;
}
/** Une grande photo part allégée (2160 px au plus, WebP) : même rendu dans une vidéo de 1080 px, 5 à 10 fois moins lourd. */
async function stLighter(blob, m) {
    if (m.kind !== 'image' || blob.size <= ST_IMG_BIG || /gif|svg/.test(blob.type)) return blob;
    try {
        const im = await createImageBitmap(blob), k = Math.min(1, 2160 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close();
        const out = await new Promise(r => c.toBlob(r, 'image/webp', .92));
        return out && out.size < blob.size ? out : blob;
    } catch (e) { return blob; }
}
async function stSend(id) {
    const m = ST_MEDIA[id], blob = await stLighter(stBlobs[id], m), parts = Math.ceil(blob.size / ST_PART);
    for (let i = 0; i < parts; i++) await stCloud('PUT', `${id}/${i}`, await blob.slice(i * ST_PART, (i + 1) * ST_PART).arrayBuffer());
    if (!ST_MEDIA[id]) { stCloud('DELETE', id).catch(() => {}); return; }        // supprimé pendant l'envoi
    const f = { kind: m.kind, name: ST_MEDIA[id].name, mime: blob.type || m.mime || '', size: blob.size, at: m.at || Date.now(), parts };
    if (m.dur) f.dur = m.dur;
    stSet('files/' + id, f);
}
async function stReceive(id) {
    const { parts, ...f } = ST.files[id], bufs = [];
    for (let i = 0; i < parts; i++) bufs.push(await (await stCloud('GET', `${id}/${i}`)).arrayBuffer());
    const blob = new Blob(bufs, { type: f.mime });
    if (blob.size !== f.size) throw new Error('fichier incomplet');
    if (!ST.files[id] || ST.files[id].del) return;
    await stDbDo('readwrite', s => s.put({ id, ...f, blob }));
    stBlobs[id] = blob; ST_MEDIA[id] = { id, ...f };
}
async function stForget(id) {
    await stDbDo('readwrite', s => s.delete(id));
    delete ST_MEDIA[id]; delete stBlobs[id]; delete stBufs[id]; delete stImgs[id]; stRefSel.delete(id);
    if (stUrls[id]) { URL.revokeObjectURL(stUrls[id]); delete stUrls[id]; }
}
/** Réaffiche le Studio sans gêner : pas pendant une lecture, un export, ni quand on écrit. */
function stSyncDraw() {
    if (S.currentView !== 'studio' || !stMediaLoaded) return;
    if (!stPlay && !stRec && !stExportCancel && !document.querySelector('#studioView :focus')) renderStudio(); else stRedraw();
}
function stSyncText(t) { stSyncSay = t; document.querySelectorAll('.st-sync span:last-child').forEach(e => { e.textContent = stSyncLine(); }); }
function stSyncLine() {
    if (stSyncSay) return stSyncSay;
    return stSyncUser() ? 'Tes images, musiques et voix sont les mêmes sur ton téléphone et ton PC.' : 'Connecte-toi à Google pour retrouver tes images et tes musiques sur tous tes appareils.';
}
function stSyncHtml() { return `<p class="st-note st-sync"><span class="material-icons-outlined">sync</span> <span>${escHtml(stSyncLine())}</span></p>`; }
/** Texte à la place d'un fichier que cet appareil n'a pas encore. */
function stMissing(id, arriving, absent) { const f = (ST.files || {})[id]; return f && !f.del ? arriving : absent; }

async function stSync() {
    if (stSyncRun) { stSyncAgain = true; return; }
    if (!stLoaded || !stSyncUser()) return;
    stSyncRun = true; clearTimeout(stSyncTimer);
    let failed = 0, changed = false, tooBig = 0;
    try {
        await stLoadMedia();
        const files = ST.files || {};
        for (const id of Object.keys(files)) {
            if (files[id].del && ST_MEDIA[id]) { await stForget(id); changed = true; }
            else if (ST_MEDIA[id] && files[id].name && files[id].name !== ST_MEDIA[id].name) { ST_MEDIA[id].name = files[id].name; await stDbDo('readwrite', s => s.put({ ...ST_MEDIA[id], blob: stBlobs[id] })); changed = true; }
        }
        const up = Object.keys(ST_MEDIA).filter(id => !files[id] && stBlobs[id] && stBlobs[id].size && (stBlobs[id].size <= ST_MAX || (tooBig++, false)));
        // Les fichiers à recevoir attendent l'ouverture du Studio (pour ne pas user les données du téléphone pour rien)
        const down = S.currentView === 'studio' ? Object.keys(files).filter(id => !files[id].del && files[id].parts && !ST_MEDIA[id]).sort((a, b) => files[b].at - files[a].at) : [];
        const work = [...up.map(id => [stSend, id]), ...down.map(id => [stReceive, id])], total = work.length;
        let done = 0;
        const say = () => stSyncText(`${up.length && down.length ? 'Envoi et réception' : up.length ? 'Envoi vers tes autres appareils' : 'Réception'} : ${done} sur ${total}…`);
        if (total) say();
        await Promise.all([0, 1, 2].map(async () => {
            for (let w; (w = work.shift());) {
                try { await w[0](w[1]); done++; if (w[0] === stReceive) { changed = true; stSyncDraw(); } } catch (e) { failed++; console.warn('Studio synchro', w[1], e); }
                say();
            }
        }));
    } catch (e) { failed++; console.warn('Studio synchro', e); }
    stSyncRun = false;
    stSyncTry = failed ? stSyncTry + 1 : 0;
    stSyncText(failed ? `${failed} fichier${failed > 1 ? 's' : ''} en attente. Nouvel essai automatique.` : tooBig ? `${tooBig} fichier${tooBig > 1 ? 's' : ''} de plus de 100 Mo : ${tooBig > 1 ? 'ils restent' : 'il reste'} sur cet appareil.` : '');
    if (changed) stSyncDraw();
    if (stSyncAgain) { stSyncAgain = false; stSync(); }
    else if (failed) stSyncTimer = setTimeout(stSync, Math.min(300, 5 * 2 ** stSyncTry) * 1000);
}
window.addEventListener('online', () => stSync());
