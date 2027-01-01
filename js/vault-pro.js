// ==================== REELS VAULT : IA, questions, graphe, playlists ====================
// Chargé après js/vault.js.
//  - Analyse IA : ta clé Google Gemini gratuite (aucun crédit Claude). Le PC (handy_worker.py) écoute et
//    regarde chaque vidéo ; sans PC, l'IA range d'après le titre et la description.
//  - « Pose une question à ton vault » : l'IA répond uniquement à partir de tes vidéos.
//  - Graphe : catégories, vidéos et mots-clés reliés, comme Obsidian mais dans Handy.
//  - Playlist : une page publique avec les vidéos d'une catégorie, à partager.

// ---------- Réglages de l'analyse IA ----------
function openVaultAi() { renderVaultAi(); document.getElementById('vaultAiOverlay').classList.add('active'); }
function closeVaultAi() { document.getElementById('vaultAiOverlay').classList.remove('active'); }
function vaultAgoShort(ts) {
    if (!ts) return 'jamais';
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return "à l'instant";
    if (m < 60) return `il y a ${m} min`;
    const h = Math.round(m / 60);
    if (h < 48) return `il y a ${h} h`;
    return `il y a ${Math.round(h / 24)} j`;
}
function vaultAiStats() {
    const all = vaultItems();
    return {
        full: all.filter(i => i.ai && i.ai.level === 'full').length,
        text: all.filter(i => i.ai && i.ai.level === 'text').length,
        none: all.filter(i => !i.ai).length,
        fail: all.filter(vaultIsProblem).length,
        noAlso: all.filter(i => i.ai && !i.fiche).length,
        saved: all.filter(i => i.media && i.media.url).length,
        total: all.length
    };
}
function vaultPcOnline() { const t = (VAULT.settings || {}).workerSeen; return t && Date.now() - t < 5 * 60000; }
function renderVaultAi() {
    const box = document.getElementById('vaultAiBody');
    if (!box) return;
    const st = VAULT.settings || {};
    const key = st.geminiKey || '';
    const nKeys = key.split(/[\s,;]+/).filter(k => k.trim().length > 10).length;
    const s = vaultAiStats();
    const pc = vaultPcOnline();
    box.innerHTML = `
        <div class="vai-step ${key ? 'done' : ''}">
            <span class="vai-n">${key ? '✓' : '1'}</span>
            <div>
                <b>Tes clés Google Gemini (gratuites)</b>
                ${key ? `<p>${nKeys > 1 ? `<b>${nKeys} clés</b> enregistrées` : 'Clé enregistrée'}${st.keyOk ? ` · testée ${vaultAgoShort(st.keyOk)}${st.model ? ' (' + escHtml(st.model) + ')' : ''}` : ''}. ${nKeys > 1 ? 'Quand une clé est saturée, Handy passe à la suivante toute seule.' : 'Tu peux en ajouter d’autres (comptes Google différents) pour analyser plus de vidéos par jour.'}</p>
                    <div class="vai-row"><button class="btn" onclick="vaultTestKey()"><span class="material-icons-outlined">check</span> Tester</button><button class="btn" onclick="vaultEditKey()"><span class="material-icons-outlined">edit</span> ${nKeys > 1 ? 'Changer / ajouter' : 'Ajouter / changer'}</button><button class="btn danger" onclick="vaultRemoveKey()"><span class="material-icons-outlined">delete</span> Tout retirer</button></div>`
                : `<p>1. Ouvre <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> avec ton compte Google.<br>2. Touche <i>Create API key</i>, puis copie la clé.<br>3. Colle-la ici. C'est gratuit, sans carte bancaire. Tu peux en coller <b>plusieurs</b>, une par ligne.</p>`}
                <div class="vai-row vai-keyrow" id="vaultKeyRow" ${key ? 'hidden' : ''}>
                    <textarea id="vaultKeyInput" class="qa-input" rows="${key ? 3 : 2}" autocomplete="off" spellcheck="false" placeholder="Colle ta clé Gemini (ou plusieurs, une par ligne)">${key ? escHtml(key) : ''}</textarea>
                    <button class="btn-primary" onclick="vaultSaveKey()">Enregistrer</button>
                </div>
            </div>
        </div>
        <div class="vai-step ${pc ? 'done' : ''}">
            <span class="vai-n">${pc ? '✓' : '2'}</span>
            <div>
                <b>Ton PC écoute et regarde les vidéos</b>
                <p>${pc ? `🟢 Le programme tourne sur ton PC (vu ${vaultAgoShort(st.workerSeen)}). Il télécharge chaque vidéo, en tire le son et des images, et les fait analyser par Gemini.`
                    : `⚪ ${st.workerSeen ? `PC éteint ou programme arrêté (vu ${vaultAgoShort(st.workerSeen)}).` : 'Pas encore vu.'} Il démarre tout seul à l'ouverture de ta session Windows. En attendant, l'IA range d'après le titre et la description.`}</p>
                ${key ? vaultPcControls(st, pc) : ''}
            </div>
        </div>
        <div class="vai-stats">
            <div><b>${s.full}</b><span>écoutées et regardées</span></div>
            <div><b>${s.text}</b><span>rangées d'après le texte</span></div>
            <div><b>${s.none}</b><span>pas encore analysées</span></div>
            <div title="Copies des vidéos Instagram, rangées dans Cloudflare (0,6 Go réservés, gratuit)"><b>${s.saved}</b><span>copies sauvegardées${(st.mediaStats || {}).size ? ` · ${((st.mediaStats.size) / 1e9).toFixed(2)} Go / 0,6` : ''}${st.mediaFull ? ' · plein' : ''}</span></div>
            ${s.fail ? `<button class="warn" onclick="closeVaultAi();setVaultFilter('fail')" title="Voir la liste"><b>${s.fail}</b><span>non téléchargeables · voir la liste</span></button>` : ''}
        </div>
        ${key ? `<div class="vai-row vai-sortrow">${vaultAutoSortBtn(true)}${s.noAlso ? `<button class="btn" onclick="vaultAutoSort(true)"${VSORT.running ? ' disabled' : ''}>🧩 Compléter les fiches de ${s.noAlso} vidéo${s.noAlso > 1 ? 's' : ''} (autres sujets, idée, étapes, outils)</button>` : ''}<button class="btn" onclick="closeVaultAi();setVaultFilter('ai')">🤖 Voir ce que l’IA a rangé</button></div>` : ''}
        ${key && s.none ? `<button class="qa-save" id="vaultAiAllBtn" onclick="vaultAnalyzeAll()"${VBG.running ? ' disabled' : ''}>${VBG.running ? `🤖 En cours en arrière-plan ${VBG.done} / ${VBG.total}…` : `🤖 Ranger les ${s.none} vidéo${s.none > 1 ? 's' : ''} en arrière-plan`}</button>
        ${key && s.none ? '<p class="vai-foot">Tu peux fermer cette fenêtre et continuer à utiliser Handy : l’analyse tourne toute seule (petite bulle en bas de l’écran). Ton PC, lui, continue même quand Handy est fermé.</p>' : ''}` : ''}
        <p class="vai-foot">Aucun crédit Claude : tout passe par ta clé Gemini. Elle reste dans ta base Handy, que toi seul peux lire. Une catégorie choisie à la main ou par un mot n'est jamais changée par l'IA.</p>`;
}
// Commande du PC à distance (marche depuis le téléphone : la demande passe par ta base Handy)
function vaultPcControls(st, pc) {
    const manual = st.pcMode === 'manual';
    const ps = st.pcStatus || {};
    const asked = (st.pcRequest || {}).at || 0, waiting = asked > (st.pcDone || 0);
    const live = ps.at && Date.now() - ps.at < 5 * 60000;
    let line = '';
    if (waiting) line = `⏳ Demande envoyée ${vaultAgoShort(asked)}. ${pc ? 'Le PC la prend dans la minute.' : 'Le PC est éteint : il s’y mettra à son prochain démarrage.'}`;
    else if (live && ps.state === 'work') line = `🟢 Le PC analyse… il reste ${ps.left} vidéo${ps.left > 1 ? 's' : ''}.`;
    else if (live && ps.state === 'wait') line = `⏸️ Le PC attend ton signal (${ps.left} vidéo${ps.left > 1 ? 's' : ''} à analyser).`;
    else if (ps.state === 'done') line = `✓ Le PC a tout analysé ${vaultAgoShort(ps.at)}.`;
    return `<div class="vai-pc">
        <div class="vai-seg" role="group" aria-label="Quand le PC analyse">
            <button class="${manual ? '' : 'on'}" onclick="vaultPcMode('auto')">Tout seul</button>
            <button class="${manual ? 'on' : ''}" onclick="vaultPcMode('manual')">Quand je demande</button>
        </div>
        <button class="btn-primary vai-pcgo" onclick="vaultPcAsk()"${waiting ? ' disabled' : ''}><span class="material-icons-outlined">send</span> ${waiting ? 'Demande envoyée' : 'Demander au PC d’analyser maintenant'}</button>
        <p class="vai-pcline">${line || (manual ? 'Le PC ne travaille que quand tu appuies sur le bouton.' : 'Le PC analyse tout seul, 3 vidéos par minute au maximum.')}</p>
    </div>`;
}
function vaultPcMode(m) {
    vaultSet('settings/pcMode', m === 'manual' ? 'manual' : 'auto');
    toast(m === 'manual' ? 'Le PC attendra ton signal' : 'Le PC analyse tout seul');
    renderVaultAi();
}
function vaultPcAsk() {
    // la demande est écrite dans Firebase ; le PC la lit à son prochain passage (moins d'une minute)
    vaultSet('settings/pcRequest', { at: Date.now() });
    toast('📡 Demande envoyée au PC');
    renderVaultAi();
}
function vaultEditKey() { const r = document.getElementById('vaultKeyRow'); if (r) { r.hidden = false; document.getElementById('vaultKeyInput').focus(); } }
async function vaultSaveKey() {
    const inp = document.getElementById('vaultKeyInput');
    // Une ou plusieurs clés (une par ligne). Aucun format imposé : le test juste après dit lesquelles marchent.
    const keys = (inp.value || '').split(/[\s,;]+/).map(k => k.replace(/^["'`]+|["'`]+$/g, '').trim()).filter(k => k.length > 10);
    if (!keys.length) { toast('Colle ta clé Gemini en entier'); inp.focus(); return; }
    const key = keys.join('\n');
    vaultSet('settings/geminiKey', key);
    inp.value = '';
    renderVaultAi();
    toast('Clé enregistrée, je la teste…');
    await vaultTestKey();
}
async function vaultTestKey() {
    try {
        const r = await vaultApi('testkey');
        if (r.keys > 1) toast(r.okCount === r.keys ? `✓ Tes ${r.keys} clés marchent (${r.model})` : r.okCount ? `✓ ${r.okCount} clé(s) sur ${r.keys} marchent — vérifie les autres` : 'Aucune clé ne répond, vérifie-les');
        else toast(r.ok ? `✓ Gemini répond (${r.model})` : 'Gemini a répondu bizarrement, réessaie');
    } catch (e) { toast(e.message); }
    renderVaultAi();
    renderVault();
}
function vaultRemoveKey() {
    if (!confirm("Retirer la clé Gemini ? L'analyse automatique s'arrêtera.")) return;
    vaultSet('settings/geminiKey', null);
    vaultSet('settings/keyOk', null);
    renderVaultAi(); renderVault();
}
// ---------- Analyse en arrière-plan ----------
// File d'attente qui continue pendant que tu fais autre chose dans Handy (fenêtre fermée, autre rubrique).
// Rythme doux pour la limite gratuite de Gemini ; si la limite est atteinte on attend, puis on reprend tout seul.
const VBG = { queue: [], running: false, done: 0, total: 0, fails: 0, state: '', timer: null };
function vaultBgChip() {
    let c = document.getElementById('vaultBgChip');
    if (!c) {
        c = document.createElement('div'); c.id = 'vaultBgChip'; c.className = 'vault-bgchip';
        c.innerHTML = '<span class="vbg-ico">🤖</span><span class="vbg-txt"></span><button type="button" onclick="vaultBgStop()" aria-label="Arrêter">Arrêter</button>';
        document.body.appendChild(c);
    }
    return c;
}
function vaultBgShow() {
    const c = vaultBgChip();
    if (!VBG.running) { c.classList.remove('show'); return; }
    c.classList.add('show');
    c.querySelector('.vbg-txt').textContent = VBG.state || `Analyse en arrière-plan ${VBG.done} / ${VBG.total}`;
}
function vaultBgStart(ids) {
    const have = new Set(VBG.queue);
    (ids || vaultItems().filter(i => !i.ai && !((i.aiFail || {}).n >= 3 && Date.now() - ((i.aiFail || {}).at || 0) < 3 * 3600e3)).map(i => i.id)).forEach(id => { if (!have.has(id) && VAULT.items[id] && !VAULT.items[id].ai) VBG.queue.push(id); });
    VBG.total = VBG.done + VBG.queue.length;
    if (!VBG.queue.length) { toast('Tout est déjà analysé'); return; }
    if (!VBG.running) { VBG.running = true; VBG.fails = 0; vaultBgLoop(); toast('🤖 Analyse lancée en arrière-plan : tu peux fermer cette fenêtre'); }
    vaultBgShow();
    if (document.getElementById('vaultAiOverlay') && document.getElementById('vaultAiOverlay').classList.contains('active')) renderVaultAi();
}
function vaultBgStop() {
    VBG.queue = []; VBG.running = false; VBG.state = ''; clearTimeout(VBG.timer); vaultBgShow();
    toast('Analyse arrêtée'); renderVaultAi(); renderVault();
}
function vaultBgEnd(msg) {
    VBG.running = false; VBG.queue = []; VBG.state = ''; vaultBgShow();
    if (msg) toast(msg);
    if (document.getElementById('vaultAiBody')) renderVaultAi();
    renderVault();
}
async function vaultBgLoop() {
    while (VBG.running && VBG.queue.length) {
        const id = VBG.queue[0];
        if (!VAULT.items[id] || VAULT.items[id].ai) { VBG.queue.shift(); continue; }
        VBG.state = `Analyse en arrière-plan ${VBG.done + 1} / ${VBG.total}`; vaultBgShow();
        try {
            await vaultApi('analyze', { id });
            VBG.queue.shift(); VBG.done++; VBG.fails = 0;
            renderVault();
            await new Promise(r => VBG.timer = setTimeout(r, 20000));     // 3 par minute : très sous la limite gratuite
        } catch (e) {
            const m = e.message || '';
            if (/Ajoute d'abord|refusée|Connecte/i.test(m)) { vaultBgEnd(m); return; }
            if (/Quota|quota|429|limit/i.test(m)) {
                // limite gratuite atteinte : pause d'une minute, puis on reprend (pas de message à chaque fois)
                for (let s = 70; s > 0 && VBG.running; s--) { VBG.state = `Pause de Gemini… reprise dans ${s} s (${VBG.done} / ${VBG.total} faites)`; vaultBgShow(); await new Promise(r => VBG.timer = setTimeout(r, 1000)); }
                VBG.fails++;
                if (VBG.fails >= 5) { vaultBgEnd(`Limite gratuite de Gemini atteinte. ${VBG.done} vidéos rangées, le reste reprendra plus tard.`); return; }
                continue;
            }
            // erreur sur une seule vidéo : on la saute sans bloquer les autres
            VBG.queue.shift(); VBG.total--;
        }
    }
    if (VBG.running) vaultBgEnd(`🤖 ${VBG.done} vidéo${VBG.done > 1 ? 's' : ''} rangée${VBG.done > 1 ? 's' : ''}`);
    VBG.done = 0; VBG.total = 0;
}
function vaultAnalyzeAll() { vaultBgStart(); }

// ---------- Pose une question à ton vault ----------
let vaultAskBusy = false;
// ---------- Ranger tout selon l'IA ----------
// 1) les vidéos de « À trier » vont dans la catégorie que l'IA a proposée (tout de suite, sans IA)
// 2) l'IA cherche les autres sujets de chaque vidéo (business + GitHub…), par lots de 40
const VSORT = { running: false, done: 0, total: 0 };
function vaultAutoSortBtn(big) {
    const n = vaultItems().filter(it => vaultItemCat(it) === VAULT_INBOX && it.ai && it.ai.suggested).length;
    if (!n && !big) return '<span class="vault-group-hint">Touche une vidéo pour la ranger</span>';
    if (!n) return '';
    return `<button class="${big ? 'btn-primary' : 'vault-autosort'}" onclick="event.stopPropagation();vaultAutoSort()"${VSORT.running ? ' disabled' : ''}>🤖 Ranger ${n > 1 ? 'les ' + n : 'la vidéo'} selon l’IA</button>`;
}
async function vaultAutoSort(onlyThemes) {
    if (VSORT.running) return;
    let moved = 0;
    if (!onlyThemes) {
        vaultItems().filter(it => vaultItemCat(it) === VAULT_INBOX && it.ai && it.ai.suggested).forEach(it => {
            const pick = vaultPickCat(it.ai.suggested);
            if (pick.slug === VAULT_INBOX) return;
            vaultEnsureCat(pick);
            vaultSet(`items/${it.id}/cat`, pick.slug); vaultSet(`items/${it.id}/catBy`, 'ai');
            moved++;
        });
        if (moved) { toast(`🤖 ${moved} vidéo${moved > 1 ? 's rangées' : ' rangée'} selon l’IA`); renderVault(); }
    }
    if (!vaultHasKey()) return;
    const ids = vaultItems().filter(it => it.ai && !it.fiche).map(it => it.id);
    if (!ids.length) { if (onlyThemes) toast('Toutes les fiches sont déjà complètes'); return; }
    Object.assign(VSORT, { running: true, done: 0, total: ids.length });
    renderVaultAi();
    try {
        for (let i = 0; i < ids.length; i += 15) {
            toast(`🧩 L’IA complète les fiches… ${Math.min(i + 15, ids.length)} / ${ids.length}`);
            const r = await vaultApi('multicat', { ids: ids.slice(i, i + 15) });
            VSORT.done += (r.done || []).length;
        }
        toast(`🧩 Terminé : ${VSORT.done} fiche${VSORT.done > 1 ? 's' : ''} complétée${VSORT.done > 1 ? 's' : ''} (sujets, idée, étapes, outils).`);
    } catch (e) { toast(e.message); }
    finally { VSORT.running = false; renderVaultAi(); renderVault(); }
}

// Recherche instantanée dans le vault (sans IA) : les vidéos qui parlent de la question
function vaultLocalMatches(q, max = 8) {
    const stop = new Set(['les', 'des', 'une', 'pour', 'dans', 'avec', 'sur', 'qui', 'que', 'quoi', 'est', 'comment', 'quel', 'quelle', 'quels', 'mes', 'moi', 'tout', 'tous', 'video', 'videos', 'faire', 'ont', 'aux', 'par', 'pas', 'plus']);
    const words = vaultNorm(q).split(' ').filter(w => w.length > 2 && !stop.has(w));
    if (!words.length) return [];
    return vaultItems().map(it => {
        const ai = it.ai || {};
        const strong = vaultNorm([it.title, ai.title, (ai.keywords || []).join(' '), vaultItemCats(it).map(vaultCatName).join(' ')].join(' '));
        const weak = vaultNorm([ai.summary, it.note, it.caption, it.author, ai.transcript].join(' '));
        const score = words.reduce((n, w) => n + (strong.includes(w) ? 3 : weak.includes(w) ? 1 : 0), 0);
        return { it, score };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || (b.it.createdAt || 0) - (a.it.createdAt || 0)).slice(0, max).map(x => x.it);
}

async function vaultAsk() {
    const inp = document.getElementById('vaultAskInput');
    const q = (inp.value || '').trim();
    const box = document.getElementById('vaultAnswer');
    if (!q) { inp.focus(); return; }
    if (!vaultHasKey()) { openVaultAi(); toast("Ajoute ta clé Gemini pour poser des questions"); return; }
    if (vaultAskBusy) return;
    vaultAskBusy = true;
    box.hidden = false;
    const head = `<div class="va-head"><b>🤖 ${escHtml(q)}</b><button class="icon-btn" onclick="vaultCloseAnswer()" aria-label="Fermer"><span class="material-icons-outlined">close</span></button></div>`;
    // les vidéos trouvées s'affichent tout de suite ; la réponse de l'IA arrive en dessous
    const local = vaultLocalMatches(q);
    const localHtml = local.length ? `<div class="va-label">Vidéos qui en parlent (${local.length})</div><div class="vault-row">${local.map(it => vaultCardHtml(it, true)).join('')}</div>` : '';
    box.innerHTML = head + `<p class="va-wait">L’IA lit tes vidéos…</p>` + localHtml;
    try {
        const r = await vaultApi('ask', { question: q });
        const html = escHtml(r.answer || '').replace(/\[(v[a-z0-9]+)\]/g, '').replace(/\n/g, '<br>');
        const ids = (r.ids || []).filter(id => VAULT.items[id]);
        const extra = local.filter(it => !ids.includes(it.id));
        const cards = ids.map(id => vaultCardHtml({ id, ...VAULT.items[id] }, true)).join('');
        box.innerHTML = head + `<div class="va-text">${html || 'Pas de réponse.'}</div>
            ${cards ? `<div class="va-label">Vidéos utilisées</div><div class="vault-row">${cards}</div>` : ''}
            ${extra.length ? `<div class="va-label">Autres vidéos qui en parlent</div><div class="vault-row">${extra.map(it => vaultCardHtml(it, true)).join('')}</div>` : ''}`;
    } catch (e) {
        box.innerHTML = head + `<p class="vs-ai-fail">${escHtml(e.message)}</p>` + (localHtml || '<p class="va-wait">Aucune vidéo ne contient ces mots.</p>');
    } finally { vaultAskBusy = false; }
}
function vaultCloseAnswer() { const b = document.getElementById('vaultAnswer'); b.hidden = true; b.innerHTML = ''; }

// ---------- Playlist à partager ----------
async function vaultMakePlaylist() {
    const slug = vaultCatEdit; if (!slug) return;
    const btn = document.getElementById('vaultPlBtn');
    if (btn) { btn.disabled = true; btn.lastChild.textContent = ' Création…'; }
    try {
        const r = await vaultApi('playlist', { cat: slug });
        const title = `${vaultCatEmoji(slug)} ${vaultCatName(slug)}`;
        if (navigator.share) { await navigator.share({ title, text: `${title} : ${r.count} vidéos`, url: r.url }).catch(() => {}); }
        else if (navigator.clipboard) { await navigator.clipboard.writeText(r.url); toast('Lien de la playlist copié'); }
        else prompt('Lien de la playlist :', r.url);
        const out = document.getElementById('vaultPlLink');
        if (out) { out.hidden = false; out.innerHTML = `<a href="${escAttr(r.url)}" target="_blank" rel="noopener">${escHtml(r.url)}</a>`; }
    } catch (e) { toast(e.message); }
    finally { if (btn) { btn.disabled = false; btn.lastChild.textContent = ' Playlist à partager'; } }
}

// ---------- Mode Grille / Graphe ----------
function setVaultMode(m) { vaultMode = m; try { localStorage.setItem('handy-vault-mode', m); } catch (e) {} renderVault(); }
try { if (localStorage.getItem('handy-vault-mode') === 'graph') vaultMode = 'graph'; } catch (e) {}

// ---------- Graphe (force, zoom, glisser, toucher) ----------
const VG_COLORS = ['#ff3d4a', '#5b9dff', '#3ddc84', '#f5b544', '#a37bff', '#2ec4c4', '#ff7ac6', '#ff8a3d', '#9be15d', '#e7e7e7'];
let VG = null;
const vgImgs = {};
function vaultGraphStop() {
    if (!VG) return;
    cancelAnimationFrame(VG.raf);
    if (VG.ro) VG.ro.disconnect();
    VG = null;
}
function vgImage(url) {
    if (!url) return null;
    if (vgImgs[url]) return vgImgs[url].ok ? vgImgs[url].img : null;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    vgImgs[url] = { img, ok: false };
    img.onload = () => { vgImgs[url].ok = true; if (VG) VG.dirty = true; };
    img.src = url;
    return null;
}
function renderVaultGraph(box) {
    const list = vaultFiltered();
    const sig = list.map(i => i.id + (i.cat || '') + ((i.ai || {}).keywords || []).length).join('|') + vaultQuery + vaultFilter;
    if (VG && VG.sig === sig && box.contains(VG.canvas)) return;
    const old = VG ? { k: VG.k, tx: VG.tx, ty: VG.ty, pos: Object.fromEntries(VG.nodes.map(n => [n.id, [n.x, n.y]])) } : null;
    vaultGraphStop();
    box.innerHTML = `<div class="vg-wrap">
        <canvas class="vg-canvas"></canvas>
        <div class="vg-tip" hidden></div>
        <div class="vg-legend"><span><i class="c"></i>catégorie</span><span><i class="v"></i>vidéo</span><span><i class="k"></i>mot-clé commun</span><em>Glisse pour bouger · molette ou deux doigts pour zoomer · touche pour ouvrir</em></div>
        <div class="vg-ctrl"><button onclick="vgZoom(1.3)" aria-label="Zoomer">+</button><button onclick="vgZoom(1/1.3)" aria-label="Dézoomer">−</button><button onclick="vgFit()" aria-label="Tout voir"><span class="material-icons-outlined">fit_screen</span></button></div>
    </div>`;
    const canvas = box.querySelector('canvas');
    const nodes = [], links = [], byId = {};
    const add = n => { nodes.push(n); byId[n.id] = n; return n; };
    const cats = vaultCatList().filter(c => list.some(i => vaultItemCat(i) === c.slug));
    const R0 = 140 + cats.length * 22;
    cats.forEach((c, i) => {
        const a = (i / Math.max(1, cats.length)) * Math.PI * 2;
        add({ id: 'c:' + c.slug, type: 'cat', slug: c.slug, label: c.name, emoji: c.emoji, color: VG_COLORS[i % VG_COLORS.length],
            r: 20 + Math.sqrt(c.count) * 5, x: Math.cos(a) * R0, y: Math.sin(a) * R0, vx: 0, vy: 0 });
    });
    // mots-clés partagés par au moins deux vidéos
    const kwCount = {}, kwLabel = {};
    list.forEach(it => [...new Set(((it.ai || {}).keywords || []).map(k => vaultNorm(k)).filter(k => k.length > 1))].forEach(k => { kwCount[k] = (kwCount[k] || 0) + 1; }));
    list.forEach(it => ((it.ai || {}).keywords || []).forEach(k => { const n = vaultNorm(k); if (!kwLabel[n]) kwLabel[n] = k; }));
    const kws = Object.entries(kwCount).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 45);
    kws.forEach(([k, n]) => add({ id: 'k:' + k, type: 'kw', kw: kwLabel[k], label: kwLabel[k], color: '#8c8c8c', r: 4 + Math.min(6, n), x: (Math.random() - .5) * R0 * 1.4, y: (Math.random() - .5) * R0 * 1.4, vx: 0, vy: 0 }));
    list.forEach(it => {
        const c = byId['c:' + vaultItemCat(it)];
        const v = add({ id: 'v:' + it.id, type: 'vid', vid: it.id, label: vaultTitle(it), sub: `${c ? c.emoji + ' ' + c.label : ''}${it.author ? ' · @' + it.author : ''}`,
            color: c ? c.color : '#888', thumb: it.thumb, unseen: !it.seen, fav: it.fav, r: it.fav ? 15 : 12,
            x: (c ? c.x : 0) + (Math.random() - .5) * 90, y: (c ? c.y : 0) + (Math.random() - .5) * 90, vx: 0, vy: 0 });
        if (c) links.push({ s: v, t: c, len: 60 + c.r, k: .06, kind: 'cat' });
        [...new Set(((it.ai || {}).keywords || []).map(k => vaultNorm(k)))].forEach(k => { const kn = byId['k:' + k]; if (kn) links.push({ s: v, t: kn, len: 85, k: .015, kind: 'kw' }); });
    });
    if (old) nodes.forEach(n => { const p = old.pos[n.id]; if (p) { n.x = p[0]; n.y = p[1]; } });
    nodes.forEach(n => { n.nb = new Set([n.id]); });
    links.forEach(l => { l.s.nb.add(l.t.id); l.t.nb.add(l.s.id); });

    VG = { canvas, ctx: canvas.getContext('2d'), nodes, links, sig, k: old ? old.k : 1, tx: old ? old.tx : 0, ty: old ? old.ty : 0,
        alpha: old ? .5 : 1, frame: 0, hover: null, drag: null, pointers: new Map(), dirty: true, w: 0, h: 0, fitted: !!old };
    const resize = () => {
        if (!VG) return;
        const r = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
        VG.w = r.width; VG.h = r.height;
        canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d);
        VG.dpr = d; VG.dirty = true;
        if (!VG.fitted) { VG.tx = r.width / 2; VG.ty = r.height / 2; VG.k = Math.min(1, r.width / (R0 * 3)); }
    };
    VG.ro = new ResizeObserver(resize); VG.ro.observe(canvas); resize();
    vgBindEvents(canvas);
    const loop = () => {
        if (!VG) return;
        if (VG.alpha > .004) {
            vgTick(); VG.dirty = true;
            // cadrage automatique tant que tu n'as pas bougé le graphe toi-même
            if (!VG.fitted && (++VG.frame % 8 === 0)) vgFit(true);
        }
        if (VG.dirty) { vgDraw(); VG.dirty = false; }
        VG.raf = requestAnimationFrame(loop);
    };
    VG.raf = requestAnimationFrame(loop);
}
function vgTick() {
    const { nodes, links } = VG, a = VG.alpha;
    const charge = n => n.type === 'cat' ? 1400 : n.type === 'kw' ? 260 : 320;
    for (let i = 0; i < nodes.length; i++) {
        const p = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
            const q = nodes[j];
            let dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy;
            if (d2 < 1) { dx = Math.random() - .5; dy = Math.random() - .5; d2 = 1; }
            if (d2 > 250000) continue;
            const f = (charge(p) + charge(q)) / 2 / d2 * a;
            const d = Math.sqrt(d2), fx = dx / d * f, fy = dy / d * f;
            p.vx -= fx; p.vy -= fy; q.vx += fx; q.vy += fy;
            const min = p.r + q.r + 6;
            if (d < min) { const push = (min - d) / d * .5; p.x -= dx * push; p.y -= dy * push; q.x += dx * push; q.y += dy * push; }
        }
    }
    for (const l of links) {
        const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - l.len) * l.k * a, fx = dx / d * f, fy = dy / d * f;
        l.s.vx += fx; l.s.vy += fy; l.t.vx -= fx * .35; l.t.vy -= fy * .35;
    }
    for (const n of nodes) {
        n.vx -= n.x * .004 * a; n.vy -= n.y * .004 * a;
        if (n.fixed) { n.vx = n.vy = 0; continue; }
        n.vx *= .55; n.vy *= .55;
        n.x += n.vx; n.y += n.vy;
    }
    VG.alpha *= .985;
}
function vgDraw() {
    const { ctx, nodes, links, k, tx, ty, dpr, hover } = VG;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, VG.w, VG.h);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * tx, dpr * ty);
    const lit = hover ? hover.nb : null;
    for (const l of links) {
        const on = lit && lit.has(l.s.id) && lit.has(l.t.id) && (l.s === hover || l.t === hover);
        ctx.strokeStyle = on ? l.t.color : l.kind === 'cat' ? vgAlpha(l.t.color, lit ? .08 : .28) : `rgba(255,255,255,${lit ? .03 : .07})`;
        ctx.lineWidth = (on ? 2 : l.kind === 'cat' ? 1.2 : .8) / Math.max(.6, k);
        ctx.beginPath(); ctx.moveTo(l.s.x, l.s.y); ctx.lineTo(l.t.x, l.t.y); ctx.stroke();
    }
    const order = [...nodes].sort((a, b) => (a.type === 'cat') - (b.type === 'cat'));
    for (const n of order) {
        const dim = lit && !lit.has(n.id);
        ctx.globalAlpha = dim ? .18 : 1;
        if (n.type === 'cat') {
            ctx.shadowColor = n.color; ctx.shadowBlur = 24;
            ctx.fillStyle = vgAlpha(n.color, .22); ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7); ctx.fill();
            ctx.shadowBlur = 0;
            ctx.lineWidth = 2.5; ctx.strokeStyle = n.color; ctx.stroke();
            ctx.font = `${Math.round(n.r * .95)}px "Segoe UI Emoji","Apple Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fff'; ctx.fillText(n.emoji || '🏷️', n.x, n.y + 1);
            vgLabel(n.label, n.x, n.y + n.r + 14, 14, '#fff', 800);
        } else if (n.type === 'vid') {
            const img = vgImage(n.thumb);
            ctx.save(); ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7); ctx.closePath();
            if (img) { ctx.clip(); const s = n.r * 2, iw = img.width, ih = img.height, sc = Math.max(s / iw, s / ih); ctx.drawImage(img, n.x - iw * sc / 2, n.y - ih * sc / 2, iw * sc, ih * sc); }
            else { ctx.fillStyle = '#1b1b1b'; ctx.fill(); }
            ctx.restore();
            ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7); ctx.lineWidth = n === hover ? 3 : 2; ctx.strokeStyle = n.fav ? '#ffc83d' : n.color; ctx.stroke();
            if (n.unseen) { ctx.fillStyle = '#ff3d4a'; ctx.beginPath(); ctx.arc(n.x + n.r * .72, n.y - n.r * .72, 3.6, 0, 7); ctx.fill(); }
            if (n === hover || k > 1.7) vgLabel(n.label.length > 42 ? n.label.slice(0, 40) + '…' : n.label, n.x, n.y + n.r + 11, 10.5, '#e6e6e6', 600);
        } else {
            ctx.fillStyle = lit && lit.has(n.id) ? '#fff' : n.color; ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7); ctx.fill();
            if (k > .75 || (lit && lit.has(n.id))) vgLabel('#' + n.label, n.x, n.y + n.r + 10, 10, '#b5b5b5', 600);
        }
    }
    ctx.globalAlpha = 1;
}
function vgLabel(t, x, y, size, color, weight) {
    const { ctx, k } = VG;
    const fs = size / Math.max(.75, Math.min(k, 1.6));
    ctx.font = `${weight} ${fs}px Figtree, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3 / Math.max(.75, k); ctx.strokeStyle = 'rgba(11,11,11,.85)'; ctx.strokeText(t, x, y);
    ctx.fillStyle = color; ctx.fillText(t, x, y);
}
function vgAlpha(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function vgWorld(e) { const r = VG.canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - VG.tx) / VG.k, y: (e.clientY - r.top - VG.ty) / VG.k, sx: e.clientX - r.left, sy: e.clientY - r.top }; }
function vgHit(p) {
    let best = null, bd = Infinity;
    for (const n of VG.nodes) { const d = Math.hypot(n.x - p.x, n.y - p.y) - n.r; if (d < 6 / VG.k && d < bd) { bd = d; best = n; } }
    return best;
}
function vgZoom(f, sx, sy) {
    if (!VG) return;
    VG.fitted = true;
    sx = sx ?? VG.w / 2; sy = sy ?? VG.h / 2;
    const k = Math.min(5, Math.max(.15, VG.k * f));
    VG.tx = sx - (sx - VG.tx) * (k / VG.k); VG.ty = sy - (sy - VG.ty) * (k / VG.k); VG.k = k; VG.dirty = true;
}
function vgFit(quiet) {
    if (!VG || !VG.nodes.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    VG.nodes.forEach(n => { x0 = Math.min(x0, n.x - n.r); y0 = Math.min(y0, n.y - n.r); x1 = Math.max(x1, n.x + n.r); y1 = Math.max(y1, n.y + n.r + 20); });
    const k = Math.min(2, Math.max(.15, Math.min(VG.w / (x1 - x0 + 80), VG.h / (y1 - y0 + 80))));
    VG.k = k; VG.tx = VG.w / 2 - (x0 + x1) / 2 * k; VG.ty = VG.h / 2 - (y0 + y1) / 2 * k; VG.dirty = true;
    if (!quiet) VG.fitted = true;
}
function vgBindEvents(canvas) {
    const tip = canvas.parentElement.querySelector('.vg-tip');
    canvas.addEventListener('wheel', e => { e.preventDefault(); VG.fitted = true; const p = vgWorld(e); vgZoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.sx, p.sy); }, { passive: false });
    canvas.addEventListener('pointerdown', e => {
        if (!VG) return;
        canvas.setPointerCapture(e.pointerId);
        VG.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (VG.pointers.size === 2) { const [a, b] = [...VG.pointers.values()]; VG.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: VG.k }; VG.drag = null; return; }
        const p = vgWorld(e), n = vgHit(p);
        VG.drag = { node: n, sx: e.clientX, sy: e.clientY, tx: VG.tx, ty: VG.ty, moved: false };
        if (n) { n.fixed = true; VG.alpha = Math.max(VG.alpha, .3); }
    });
    canvas.addEventListener('pointermove', e => {
        if (!VG) return;
        if (VG.pointers.has(e.pointerId)) VG.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (VG.pinch && VG.pointers.size === 2) {
            VG.fitted = true;
            const [a, b] = [...VG.pointers.values()], r = canvas.getBoundingClientRect();
            const f = Math.hypot(a.x - b.x, a.y - b.y) / VG.pinch.d;
            vgZoom(VG.pinch.k * f / VG.k, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
            return;
        }
        const d = VG.drag;
        if (d) {
            if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5) { d.moved = true; VG.fitted = true; }
            if (d.node) { const p = vgWorld(e); d.node.x = p.x; d.node.y = p.y; VG.alpha = Math.max(VG.alpha, .15); }
            else { VG.tx = d.tx + e.clientX - d.sx; VG.ty = d.ty + e.clientY - d.sy; }
            VG.dirty = true; tip.hidden = true;
            return;
        }
        const p = vgWorld(e), n = vgHit(p);
        if (n !== VG.hover) { VG.hover = n; VG.dirty = true; canvas.style.cursor = n ? 'pointer' : 'grab'; }
        if (n && e.pointerType === 'mouse') {
            tip.hidden = false;
            tip.innerHTML = n.type === 'vid' ? `<b>${escHtml(n.label)}</b><small>${escHtml(n.sub)}</small>` : n.type === 'cat' ? `<b>${n.emoji} ${escHtml(n.label)}</b><small>${n.nb.size - 1} vidéo${n.nb.size > 2 ? 's' : ''} · touche pour filtrer</small>` : `<b>#${escHtml(n.label)}</b><small>${n.nb.size - 1} vidéos · touche pour chercher</small>`;
            tip.style.left = Math.min(p.sx + 14, VG.w - 240) + 'px'; tip.style.top = (p.sy + 14) + 'px';
        } else tip.hidden = true;
    });
    const up = e => {
        if (!VG) return;
        VG.pointers.delete(e.pointerId);
        if (VG.pinch) { if (VG.pointers.size < 2) VG.pinch = null; return; }
        const d = VG.drag; VG.drag = null;
        if (!d) return;
        if (d.node) d.node.fixed = false;
        if (d.moved) return;
        const n = d.node;
        if (!n) { if (VG.hover) { VG.hover = null; VG.dirty = true; } return; }
        // Sur téléphone, premier toucher = montrer les liens, deuxième = ouvrir
        if (e.pointerType !== 'mouse' && VG.hover !== n) { VG.hover = n; VG.dirty = true; return; }
        if (n.type === 'vid') openVaultSheet(n.vid);
        else if (n.type === 'cat') setVaultFilter('cat:' + n.slug);
        else { vaultQuery = n.kw; const i = document.getElementById('vaultSearch'); if (i) i.value = n.kw; renderVault(); }
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { if (VG && !VG.drag) { VG.hover = null; VG.dirty = true; tip.hidden = true; } });
}

if (typeof ESC_CLOSERS === 'object') ESC_CLOSERS.vaultAiOverlay = 'closeVaultAi';
