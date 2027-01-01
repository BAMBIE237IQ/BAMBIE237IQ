// ==================== REELS VAULT ====================
// Ton coffre à vidéos : TikTok, Reels, Shorts, YouTube, Pinterest… rangés par catégorie.
// Écris (ou colle) un lien suivi d'un mot : « https://… musique » -> rangé dans 🎵 Musique.
// Trois façons d'ajouter : la barre en haut de la rubrique, le bouton Partager du téléphone
// (Handy installée depuis Chrome), ou le bot Telegram (api/bot.js).
//
// Nœud Firebase à part (reelsVault), hors de userData : save() réécrit userData en entier,
// alors que le bot et le partage ajoutent des vidéos à tout moment. Chaque vidéo est écrite seule.
// Forme : { items: { id: { url, platform, title, author, thumb, caption, cat, note, seen, fav, createdAt, via } },
//           cats:  { slug: { name, emoji, createdAt } } }
const VAULT_KEY = 'handy-vault', VAULT_DIRTY_KEY = 'handy-vault-dirty';
const VAULT_INBOX = 'a-trier';
const VAULT_PF = {
    tiktok: { name: 'TikTok', icon: 'tiktok', color: '#25f4ee' },
    instagram: { name: 'Instagram', icon: 'instagram', color: '#e1306c' },
    youtube: { name: 'YouTube', icon: 'youtube', color: '#ff0033' },
    facebook: { name: 'Facebook', icon: 'facebook', color: '#1877f2' },
    x: { name: 'X', icon: 'x_logo', color: '#e7e7e7' },
    pinterest: { name: 'Pinterest', icon: 'pinterest', color: '#e60023' },
    vimeo: { name: 'Vimeo', icon: 'vimeo', color: '#1ab7ea' },
    threads: { name: 'Threads', icon: 'threads', color: '#e7e7e7' },
    snapchat: { name: 'Snapchat', icon: 'snapchat', color: '#fffc00' },
    linkedin: { name: 'LinkedIn', icon: 'linkedin', color: '#0a66c2' },
    web: { name: 'Lien', icon: 'public', color: '#a8a8a8' }
};

let VAULT = { items: {}, cats: {} };
let vaultDirty = {};            // chemin -> valeur (null = effacer), en attente d'envoi
let vaultRef = null, vaultFlushTimer = null, vaultLoaded = false;
let vaultFilter = 'all';        // all | unseen | fav | ai | fail | cat:<slug>
let vaultSheetOpenedAt = 0;
let vaultQuery = '', vaultSort = 'new', vaultMode = 'grid';   // grid | graph
let vaultSheetId = null, vaultSheetFiling = false, vaultCatEdit = null;
let vaultInline = false;        // sur PC : fiche ouverte à droite de la liste, sans fenêtre
const vaultWideMq = window.matchMedia('(min-width: 900px)');
function vaultWide() { return vaultWideMq.matches; }
const vaultThumbRetry = new Set();

try { const c = JSON.parse(localStorage.getItem(VAULT_KEY)); if (c) VAULT = { items: c.items || {}, cats: c.cats || {}, settings: c.settings || {}, assist: c.assist || {}, ideas: c.ideas || null }; } catch (e) {}
try { vaultDirty = JSON.parse(localStorage.getItem(VAULT_DIRTY_KEY)) || {}; } catch (e) {}

// ---------- Règles de rangement (identiques à api/_vault.js) ----------
function vaultNorm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, ' ').trim().replace(/(\w{3,})s\b/g, '$1');
}
function vaultSlug(s) { return vaultNorm(s).replace(/ /g, '-').slice(0, 40) || VAULT_INBOX; }
const VAULT_EMOJI_RULES = [
    [/musi|\bson\b|beat|chanson|rap|afro|playlist|audio/, '🎵'], [/motion|anim|after ?effect/, '🎬'], [/design|graphi|logo|typo|\bui\b|\bux\b/, '🎨'],
    [/montage|edit|capcut|premiere|transition/, '✂️'], [/video|film|cine|camera|tournage/, '🎥'], [/photo/, '📷'],
    [/cuisine|recette|food|manger|plat/, '🍳'], [/sport|muscu|fitness|gym|workout/, '💪'], [/sante|bien etre|medit/, '🧘'],
    [/\bia\b|\bai\b|claude|gpt|chatgpt|prompt/, '🤖'], [/code|\bdev|program|\bweb\b|tech/, '💻'], [/business|vente|marketing|argent|finance|crypto/, '💼'],
    [/humour|drole|meme|blague/, '😂'], [/voyage|lieu|visite|tourisme/, '✈️'], [/mode|style|tenue|outfit/, '👗'],
    [/tuto|astuce|apprendre|cours|formation/, '📚'], [/inspi|idee|motivation/, '💡'], [/danse/, '💃'], [/anglais|langue/, '🗣️'], [/trier|inbox/, '📥']
];
function vaultEmojiFor(name) {
    const n = ' ' + vaultNorm(name) + ' ';
    for (const [re, e] of VAULT_EMOJI_RULES) if (re.test(n)) return e;
    return '🏷️';
}
function vaultParse(text) {
    const src = String(text || '');
    // Un lien s'arrête à un espace ou au « http » du lien suivant : des liens collés l'un contre l'autre sont séparés tout seuls.
    const re = /(https?:\/\/(?:(?!https?:\/\/)[^\s<>"'])+|(?<![\w.@/])(?:www\.)?(?:vm\.|vt\.)?(?:tiktok|instagram|youtube|youtu|facebook|fb|pinterest|pin|vimeo|x|twitter|threads|snapchat|t)\.(?:com|be|watch|net|it|co|fr)\/(?:(?!https?:\/\/)[^\s<>"'])+)/gi;
    const hits = [];
    let m;
    while ((m = re.exec(src))) hits.push({ raw: m[0], start: m.index, end: m.index + m[0].length });
    const clean = s => s.replace(/#[\wÀ-ɏ]+/g, ' ').replace(/[\s,;:|/\\\-–—>·•.!?()[\]{}"'«»]+/g, ' ').trim();
    return hits.map((h, i) => {
        let url = h.raw.replace(/[),.;!?»"']+$/, '');
        if (!/^https?:/i.test(url)) url = 'https://' + url;
        const after = clean(src.slice(h.end, i + 1 < hits.length ? hits[i + 1].start : src.length));
        const before = i === 0 ? clean(src.slice(0, h.start)) : '';
        let label = after;
        if (!label && before && before.split(' ').length <= 4) label = before;
        if (label.split(' ').length > 5) label = label.split(' ').slice(0, 5).join(' ');
        return { url, label: label.slice(0, 40) };
    });
}
function vaultPickCat(label) {
    if (!label) return { slug: VAULT_INBOX, name: 'À trier', isNew: false };
    const n = vaultNorm(label);
    if (n === vaultNorm('à trier')) return { slug: VAULT_INBOX, name: 'À trier', isNew: false };
    const list = Object.entries(VAULT.cats).map(([slug, c]) => ({ slug, name: c.name || slug, n: vaultNorm(c.name || slug) }));
    const exact = list.find(c => c.n === n || c.slug === vaultSlug(label));
    if (exact) return { slug: exact.slug, name: exact.name, isNew: false };
    if (n.length >= 4) {
        const pre = list.find(c => c.n.startsWith(n + ' ') || n.startsWith(c.n + ' '));
        if (pre) return { slug: pre.slug, name: pre.name, isNew: false };
    }
    return { slug: vaultSlug(label), name: label.charAt(0).toUpperCase() + label.slice(1), isNew: true };
}
function vaultPlatform(url) {
    let h = '';
    try { h = new URL(url).hostname.replace(/^www\.|^m\./, ''); } catch (e) {}
    if (/tiktok\.com$/.test(h)) return 'tiktok';
    if (/instagram\.com$|instagr\.am$/.test(h)) return 'instagram';
    if (/youtube\.com$|youtu\.be$/.test(h)) return 'youtube';
    if (/facebook\.com$|fb\.watch$|fb\.com$/.test(h)) return 'facebook';
    if (/(^|\.)x\.com$|twitter\.com$/.test(h)) return 'x';
    if (/pinterest\.|pin\.it$/.test(h)) return 'pinterest';
    if (/vimeo\.com$/.test(h)) return 'vimeo';
    if (/threads\.(net|com)$/.test(h)) return 'threads';
    if (/snapchat\.com$/.test(h)) return 'snapchat';
    if (/linkedin\.com$/.test(h)) return 'linkedin';
    return 'web';
}
// Même vidéo = même clé, quel que soit le pistage ajouté au lien
function vaultUrlKey(url) {
    try {
        const u = new URL(url);
        const yt = vaultYoutubeId(url);
        if (yt) return 'yt:' + yt;
        const tt = url.match(/\/video\/(\d{8,})/);
        if (tt) return 'tt:' + tt[1];
        const ig = url.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)/);
        if (ig) return 'ig:' + ig[1];
        return (u.hostname.replace(/^www\.|^m\./, '') + u.pathname.replace(/\/+$/, '')).toLowerCase();
    } catch (e) { return String(url).toLowerCase(); }
}
function vaultYoutubeId(url) { const m = String(url).match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/); return m ? m[1] : ''; }
function vaultEmbed(it, orig) {
    const url = it.url || '';
    // copie sauvegardée dans Cloudflare R2 : lue en priorité (marche même si l'original a disparu)
    if (!orig && it.media && it.media.url) return { src: it.media.url, tall: !(vaultYoutubeId(url) && !/\/shorts\//.test(url)), copy: true };
    const yt = vaultYoutubeId(url);
    if (yt) return { src: `https://www.youtube.com/embed/${yt}?autoplay=1&playsinline=1&rel=0&loop=1&playlist=${yt}`, tall: /\/shorts\//.test(url) };
    const tt = url.match(/tiktok\.com\/.*\/video\/(\d+)/);
    if (tt) return { src: `https://www.tiktok.com/player/v1/${tt[1]}?autoplay=1&loop=1&music_info=0&description=0&rel=0`, tall: true };
    const ig = url.match(/instagram\.com\/(?:[\w.]+\/)?(p|reels?|tv)\/([\w-]+)/);
    if (ig) return { src: `https://www.instagram.com/${ig[1] === 'p' ? 'p' : 'reel'}/${ig[2]}/embed/`, tall: true, ig: true, post: ig[1] === 'p' };
    const vm = url.match(/vimeo\.com\/(\d+)/);
    if (vm) return { src: `https://player.vimeo.com/video/${vm[1]}`, tall: false };
    const pin = url.match(/pinterest\.[a-z.]+\/pin\/(?:[\w-]*--)?(\d+)/);
    if (pin) return { src: `https://assets.pinterest.com/ext/embed.html?id=${pin[1]}`, tall: true };
    const tw = url.match(/(?:x|twitter)\.com\/[\w]+\/status\/(\d+)/);
    if (tw) return { src: `https://platform.twitter.com/embed/Tweet.html?id=${tw[1]}&theme=dark&dnt=true`, tall: true };
    if (/facebook\.com\/.*(?:videos?|watch|reel|share\/[rv])|fb\.watch/.test(url))
        return { src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`, tall: /reel|share\/r/.test(url) };
    return null;
}

// ---------- Données : local d'abord, puis Firebase ----------
function vaultSetLocal(path, value) {
    const parts = path.split('/');
    let o = VAULT;
    for (let i = 0; i < parts.length - 1; i++) {
        if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') { if (value === null) return; o[parts[i]] = {}; }
        o = o[parts[i]];
    }
    const k = parts[parts.length - 1];
    if (value === null) delete o[k]; else o[k] = value;
}
function vaultPersist() {
    try { localStorage.setItem(VAULT_KEY, JSON.stringify(VAULT)); } catch (e) {}
    try { localStorage.setItem(VAULT_DIRTY_KEY, JSON.stringify(vaultDirty)); } catch (e) {}
}
// Firebase refuse un envoi où un chemin contient un autre : on fusionne dans le parent.
function vaultSet(path, value) {
    vaultSetLocal(path, value);
    const parent = Object.keys(vaultDirty).find(p => path.startsWith(p + '/'));
    if (parent) {
        const sub = path.slice(parent.length + 1).split('/');
        if (vaultDirty[parent] === null) { /* parent effacé : on le recrée entier */ vaultDirty[parent] = JSON.parse(JSON.stringify(vaultGet(parent) || null)); }
        else {
            let o = vaultDirty[parent];
            for (let i = 0; i < sub.length - 1; i++) { o[sub[i]] = o[sub[i]] || {}; o = o[sub[i]]; }
            if (value === null) delete o[sub[sub.length - 1]]; else o[sub[sub.length - 1]] = value;
        }
    } else {
        Object.keys(vaultDirty).forEach(p => { if (p.startsWith(path + '/')) delete vaultDirty[p]; });
        vaultDirty[path] = value;
    }
    vaultPersist();
    clearTimeout(vaultFlushTimer);
    vaultFlushTimer = setTimeout(vaultFlush, 400);
}
function vaultGet(path) { return path.split('/').reduce((o, k) => (o == null ? undefined : o[k]), VAULT); }

function vaultFlush() {
    if (typeof firebase === 'undefined' || !firebase.apps.length) return;
    if (typeof currentUser !== 'undefined' && !currentUser) return;
    const batch = vaultDirty;
    if (!Object.keys(batch).length) return;
    const sent = JSON.stringify(batch);
    firebase.database().ref('reelsVault').update(batch).then(() => {
        // n'efface que ce qui n'a pas changé entre-temps
        const now = JSON.parse(sent);
        Object.keys(now).forEach(p => { if (JSON.stringify(vaultDirty[p]) === JSON.stringify(now[p])) delete vaultDirty[p]; });
        vaultPersist();
    }).catch(err => console.warn('Reels Vault', err && err.code));
}

let vaultLastSync = 0, vaultSyncErr = null, vaultOnline = true, vaultRetryTimer = null;
function attachVaultSync() {
    if (typeof firebase === 'undefined' || !firebase.apps.length) return;
    if (vaultRef) vaultRef.off('value');
    clearTimeout(vaultRetryTimer);
    try { firebase.database().goOnline(); } catch (e) {}
    vaultRef = firebase.database().ref('reelsVault');
    vaultRef.on('value', snap => {
        const d = snap.val() || {};
        vaultLastSync = Date.now(); vaultSyncErr = null;
        VAULT = { items: d.items || {}, cats: d.cats || {}, settings: d.settings || {}, assist: d.assist || {}, ideas: d.ideas || null };
        Object.entries(vaultDirty).forEach(([p, v]) => vaultSetLocal(p, v));   // mes changements pas encore partis
        vaultLoaded = true;
        vaultPersist();
        vaultFlush();
        vaultMetaSweep();
        if (S.currentView === 'vault') renderVault();
        homeTouch();
        if (vaultSheetId) renderVaultSheet();
        if (document.getElementById('vaultAiOverlay')?.classList.contains('active')) renderVaultAi();
        if (document.getElementById('vaultAccOverlay')?.classList.contains('active') && typeof renderVaultAccounts === 'function') renderVaultAccounts();
    }, err => {
        // avant : l'erreur était juste notée dans la console, et l'appareil gardait sa vieille liste sans rien dire
        console.warn('Reels Vault', err && err.code);
        vaultSyncErr = (err && err.code) || 'erreur';
        if (S.currentView === 'vault') renderVault();
        vaultRetryTimer = setTimeout(attachVaultSync, 30000);
    });
}
// Retour sur l'app (téléphone sorti de veille, onglet PC réaffiché) : on redemande la liste à jour
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || typeof firebase === 'undefined' || !firebase.apps.length) return;
    if (!firebase.auth().currentUser) return;
    if (Date.now() - vaultLastSync > 20000 || vaultSyncErr) attachVaultSync();
    vaultFlush();
});
function vaultSyncLine() {
    if (typeof firebase === 'undefined' || !firebase.apps.length || !firebase.auth().currentUser) return ' · <span class="vault-sync warn">⚪ hors ligne (connecte-toi avec Google)</span>';
    const pending = Object.keys(vaultDirty).length;
    if (vaultSyncErr) return ` · <button class="vault-sync warn" onclick="attachVaultSync()">⚠️ pas à jour (${escHtml(vaultSyncErr)}) · réessayer</button>`;
    if (!vaultOnline) return ' · <span class="vault-sync warn">📴 pas de réseau : ta liste peut être en retard</span>';
    if (pending) return ` · <span class="vault-sync">⏳ envoi de ${pending} changement${pending > 1 ? 's' : ''}…</span>`;
    return vaultLastSync ? ' · <button class="vault-sync ok" onclick="attachVaultSync()" title="Toucher pour recharger">☁️ à jour</button>' : ' · <span class="vault-sync">⏳ chargement…</span>';
}
setTimeout(() => {
    if (typeof firebase === 'undefined' || !firebase.apps.length) return;
    firebase.database().ref('.info/connected').on('value', s => { vaultOnline = !!s.val(); if (S.currentView === 'vault') renderVault(); });
}, 1500);

// ---------- Lecture ----------
function vaultItems() { return Object.entries(VAULT.items).map(([id, it]) => ({ id, ...it })).filter(it => it && it.url); }
function vaultCatName(slug) { return slug === VAULT_INBOX ? ((VAULT.cats[VAULT_INBOX] || {}).name || 'À trier') : ((VAULT.cats[slug] || {}).name || slug || 'À trier'); }
function vaultCatEmoji(slug) { return (VAULT.cats[slug] || {}).emoji || (slug === VAULT_INBOX ? '📥' : vaultEmojiFor(vaultCatName(slug))); }
function vaultCatList() {
    const counts = {};
    vaultItems().forEach(it => vaultItemCats(it).forEach(c => { counts[c] = (counts[c] || 0) + 1; }));
    const slugs = new Set([...Object.keys(VAULT.cats), ...Object.keys(counts)]);
    return [...slugs].map(slug => ({ slug, name: vaultCatName(slug), emoji: vaultCatEmoji(slug), count: counts[slug] || 0 }))
        .filter(c => c.slug !== VAULT_INBOX || c.count)
        .sort((a, b) => (a.slug === VAULT_INBOX) - (b.slug === VAULT_INBOX) || b.count - a.count || a.name.localeCompare(b.name));
}
function vaultItemCat(it) { return VAULT.cats[it.cat] || it.cat === VAULT_INBOX ? it.cat : VAULT_INBOX; }
// Une vidéo peut parler de plusieurs sujets : catégorie principale + « aussi dans »
function vaultAlso(it) { const main = vaultItemCat(it); return [...new Set(Array.isArray(it.also) ? it.also : Object.values(it.also || {}))].filter(s => s !== main && s !== VAULT_INBOX && VAULT.cats[s]); }
function vaultItemCats(it) { return [vaultItemCat(it), ...vaultAlso(it)]; }
function vaultInCat(it, slug) { return vaultItemCats(it).includes(slug); }
function vaultIsProblem(it) { return !!(it.aiSkip || (it.aiFail || {}).n >= 3) && !(it.ai && it.ai.level === 'full'); }
function vaultTitle(it) {
    return it.title || it.caption || `Vidéo ${(VAULT_PF[it.platform] || VAULT_PF.web).name}${it.author ? ' de @' + it.author : ''}`;
}
function vaultAgo(ts) {
    if (!ts) return '';
    const d = Math.floor((Date.now() - ts) / 86400000);
    if (d <= 0) return "aujourd'hui";
    if (d === 1) return 'hier';
    if (d < 7) return `il y a ${d} j`;
    return new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d > 300 ? 'numeric' : undefined });
}

// ---------- Ajout ----------
function vaultNewId() { return 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function vaultEnsureCat(pick) {
    if (pick.slug === VAULT_INBOX || VAULT.cats[pick.slug]) return;
    vaultSet('cats/' + pick.slug, { name: pick.name, emoji: vaultEmojiFor(pick.name), createdAt: Date.now() });
}
// Range chaque lien du texte. Renvoie [{ id, cat, dup }]
function vaultAddText(text, opts = {}) {
    const parsed = vaultParse(text);
    const byKey = {};
    vaultItems().forEach(it => { byKey[vaultUrlKey(it.url)] = it.id; });
    return parsed.map(p => {
        const pick = vaultPickCat(opts.ignoreLabel ? '' : p.label);
        const key = vaultUrlKey(p.url);
        const existing = byKey[key];
        if (existing) {
            if (pick.slug !== VAULT_INBOX) { vaultEnsureCat(pick); vaultSet(`items/${existing}/cat`, pick.slug); vaultSet(`items/${existing}/catBy`, 'word'); }
            return { id: existing, cat: pick.slug !== VAULT_INBOX ? pick.slug : VAULT.items[existing].cat, dup: true };
        }
        vaultEnsureCat(pick);
        const id = vaultNewId();
        const yt = vaultYoutubeId(p.url);
        vaultSet('items/' + id, {
            url: p.url, platform: vaultPlatform(p.url), title: '', author: '', caption: (opts.caption || '').slice(0, 300),
            thumb: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '',
            cat: pick.slug, catBy: pick.slug === VAULT_INBOX ? 'none' : 'word', note: '', seen: false, fav: false, createdAt: Date.now(), via: opts.via || 'app'
        });
        byKey[key] = id;
        vaultFetchMeta(id);
        return { id, cat: pick.slug, dup: false, isNew: pick.isNew };
    });
}

const VAULT_SHORT = /\/(vm|vt)\.tiktok|tiktok\.com\/t\/|pin\.it|fb\.watch|facebook\.com\/share\//;   // liens raccourcis : le lecteur a besoin du vrai lien
const vaultMetaBusy = new Set();
async function vaultFetchMeta(id, force) {
    const it = VAULT.items[id];
    if (!it || vaultMetaBusy.has(id)) return;
    if (!force && it.title && it.thumb) return;
    vaultMetaBusy.add(id);
    try {
        const r = await fetch('/api/vault-meta?url=' + encodeURIComponent(it.url));
        if (!r.ok) return;
        const m = await r.json();
        const cur = VAULT.items[id];
        if (!cur) return;
        const patch = { ...cur, metaAt: Date.now() };
        if (m.title && (force || !cur.title)) patch.title = m.title;
        if (m.author && (force || !cur.author)) patch.author = m.author;
        if (m.thumb) patch.thumb = m.thumb;
        if (m.url && m.url !== cur.url && VAULT_SHORT.test(cur.url)) patch.url = m.url;
        if (m.platform && m.platform !== 'web') patch.platform = m.platform;
        vaultSet('items/' + id, patch);
        if (S.currentView === 'vault') renderVaultGrid();
        if (vaultSheetId === id) renderVaultSheet();
    } catch (e) { /* hors ligne ou aperçu local : la vidéo reste rangée, sans miniature */ }
    finally {
        vaultMetaBusy.delete(id);
        // Premier rangement par l'IA d'après le titre et la description (le PC écoutera la vidéo ensuite)
        const cur = VAULT.items[id];
        if (cur && !cur.ai && vaultHasKey()) setTimeout(() => vaultAnalyze(id), 1200);
    }
}

// ---------- IA (Google Gemini, ta clé gratuite : aucun crédit Claude) ----------
function vaultHasKey() { return !!(VAULT.settings && VAULT.settings.geminiKey); }
async function vaultApi(action, data = {}) {
    if (typeof firebase === 'undefined' || !firebase.apps.length || !firebase.auth().currentUser) throw new Error('Connecte-toi avec Google pour utiliser l\'IA');
    const tok = await firebase.auth().currentUser.getIdToken();
    // la vidéo doit déjà être enregistrée dans Firebase avant que le serveur la lise
    if (Object.keys(vaultDirty).length) { vaultFlush(); await new Promise(r => setTimeout(r, 900)); }
    const r = await fetch('/api/vault-ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ action, ...data }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(vaultAiError(j.error || 'HTTP ' + r.status));
    return j;
}
function vaultAiError(code) {
    return ({ timeout: "L'IA a mis trop de temps à répondre : réessaie, ou pose une question plus précise", nokey: "Ajoute d'abord ta clé Gemini (bouton « Analyse IA »)", badkey: 'Clé Gemini refusée : vérifie-la dans « Analyse IA »', quota: "Gemini est surchargé ou ta limite gratuite est atteinte : réessaie dans une minute" })[code] || code;
}
const vaultAiBusy = new Set();
async function vaultAnalyze(id, manual) {
    if (vaultAiBusy.has(id) || !VAULT.items[id]) return;
    vaultAiBusy.add(id);
    if (vaultSheetId === id) renderVaultSheet();
    try {
        const r = await vaultApi('analyze', { id });
        if (manual) toast(`🤖 Analysée : ${vaultCatEmoji(r.cat)} ${vaultCatName(r.cat)}`);
    } catch (e) { if (manual) toast(e.message); }
    finally { vaultAiBusy.delete(id); if (vaultSheetId === id) renderVaultSheet(); }
}
async function vaultReanalyze(id) {
    try { await vaultApi('reset-fail', { id }); } catch (e) {}
    vaultAnalyze(id, true);
}
// Vidéos ajoutées par le bot ou un autre appareil sans titre : on complète doucement
function vaultMetaSweep() {
    vaultItems().filter(it => !it.title && !it.metaAt).slice(0, 6).forEach(it => vaultFetchMeta(it.id));
}
// Miniature TikTok / Instagram périmée : on en redemande une, une fois par visite
function vaultThumbErr(img, id) {
    const box = img.closest('.vault-thumb');
    img.remove();
    if (box) box.classList.add('no-img');
    if (!vaultThumbRetry.has(id)) { vaultThumbRetry.add(id); vaultFetchMeta(id, true); }
}

function vaultSubmit() {
    const input = document.getElementById('vaultInput');
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    const res = vaultAddText(text);
    if (!res.length) { toast("Je ne trouve pas de lien. Colle l'adresse de la vidéo, puis un mot (ex : musique)."); return; }
    input.value = '';
    vaultPreviewInput();
    const cats = [...new Set(res.map(r => r.cat))].map(c => `${vaultCatEmoji(c)} ${vaultCatName(c)}`).join(', ');
    const dups = res.filter(r => r.dup).length;
    toast(res.length === 1
        ? (dups ? `Déjà dans le vault · rangée dans ${cats}` : `Rangée dans ${cats}`)
        : `${res.length} vidéos rangées : ${cats}${dups ? ` (${dups} déjà là)` : ''}`);
    if (res.length === 1 && res[0].cat === VAULT_INBOX && !res[0].dup) openVaultSheet(res[0].id, true);
    renderVault();
}
async function vaultPaste() {
    const input = document.getElementById('vaultInput');
    try {
        const t = await navigator.clipboard.readText();
        if (!t) { toast('Le presse-papiers est vide'); return; }
        input.value = (input.value ? input.value.trim() + ' ' : '') + t.trim() + ' ';
        vaultPreviewInput();
    } catch (e) { toast('Appuie longuement dans la case puis « Coller »'); }
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
}
function vaultPreviewInput() {
    const box = document.getElementById('vaultPreview');
    const input = document.getElementById('vaultInput');
    if (!box || !input) return;
    const parsed = vaultParse(input.value);
    if (!parsed.length) {
        box.innerHTML = input.value.trim()
            ? `<span class="vp-warn">Pas encore de lien reconnu.</span>`
            : `<div>Exemple : <code>https://vm.tiktok.com/… musique</code> ou <code>https://youtu.be/… motion design</code>. Plusieurs liens d'un coup, c'est possible.</div>`;
        return;
    }
    box.innerHTML = parsed.map(p => {
        const pick = vaultPickCat(p.label);
        const pf = VAULT_PF[vaultPlatform(p.url)] || VAULT_PF.web;
        const where = pick.slug === VAULT_INBOX
            ? `<span class="vp-cat inbox">📥 À trier</span><small>écris un mot après le lien pour choisir</small>`
            : `<span class="vp-cat">${pick.isNew ? vaultEmojiFor(pick.name) : vaultCatEmoji(pick.slug)} ${escHtml(pick.name)}</span>${pick.isNew ? '<small>nouvelle catégorie</small>' : ''}`;
        return `<div class="vp-row"><span class="vp-pf" style="--pf:${pf.color}">${pf.name}</span><span class="material-icons-outlined">arrow_forward</span>${where}</div>`;
    }).join('');
}

// ---------- Actions sur une vidéo ----------
function vaultToggleFav(id) { const it = VAULT.items[id]; if (!it) return; vaultSet(`items/${id}/fav`, !it.fav); renderVaultGrid(); if (vaultSheetId === id) renderVaultSheet(); }
function vaultToggleSeen(id) { const it = VAULT.items[id]; if (!it) return; vaultSet(`items/${id}/seen`, !it.seen); renderVault(); if (vaultSheetId === id) renderVaultSheet(); }
function vaultMove(id, slug) {
    if (!VAULT.items[id]) return;
    if (slug !== VAULT_INBOX && !VAULT.cats[slug]) return;
    // un 2e appui sur « Ranger » tombait sur la fenêtre qui venait de s'ouvrir et choisissait « À trier » à ta place
    if (vaultSheetFiling && Date.now() - vaultSheetOpenedAt < 700) return;
    vaultSet(`items/${id}/cat`, slug);
    vaultSet(`items/${id}/catBy`, slug === VAULT_INBOX ? 'none' : 'user');
    const also = vaultAlso(VAULT.items[id] || {}).filter(s => s !== slug);
    vaultSet(`items/${id}/also`, also.length ? also : null);
    if (vaultSheetFiling) { toast(`Rangée dans ${vaultCatEmoji(slug)} ${vaultCatName(slug)}`); closeVaultSheet(); }
    else renderVaultSheet();
    renderVault();
}
function vaultToggleAlso(id, slug) {
    const it = VAULT.items[id]; if (!it) return;
    const cur = vaultAlso(it);
    const next = cur.includes(slug) ? cur.filter(s => s !== slug) : [...cur, slug];
    vaultSet(`items/${id}/also`, next.length ? next : null);
    vaultSet(`items/${id}/alsoBy`, 'user');
    renderVaultSheet(); renderVault();
}
function vaultMoveNew(id) {
    const inp = document.getElementById('vaultSheetNewCat');
    const name = (inp && inp.value || '').trim();
    if (!name) { inp && inp.focus(); return; }
    const pick = vaultPickCat(name);
    vaultEnsureCat(pick);
    vaultMove(id, pick.slug);
}
function vaultCopy(id) {
    const it = VAULT.items[id]; if (!it) return;
    const done = () => toast('Lien copié');
    if (navigator.clipboard) navigator.clipboard.writeText(it.url).then(done, () => prompt('Copie le lien :', it.url));
    else prompt('Copie le lien :', it.url);
}
function vaultShare(id) {
    const it = VAULT.items[id]; if (!it) return;
    if (navigator.share) navigator.share({ title: vaultTitle(it), url: it.url }).catch(() => {});
    else vaultCopy(id);
}
function vaultDelete(id) {
    const it = VAULT.items[id]; if (!it) return;
    if (!confirm(`Retirer « ${vaultTitle(it).slice(0, 60)} » du vault ?`)) return;
    vaultSet('items/' + id, null);
    closeVaultSheet();
    renderVault();
    toast('Vidéo retirée');
}
let vaultNoteTimer = null;
function vaultNoteInput(id, el) {
    clearTimeout(vaultNoteTimer);
    vaultNoteTimer = setTimeout(() => { if (VAULT.items[id]) vaultSet(`items/${id}/note`, el.value.slice(0, 4000)); }, 500);
}

// ---------- Fiche d'une vidéo (lecteur + rangement) ----------
/** PC : la vidéo se place tout de suite en haut de l'écran, sous la barre des onglets. */
function vaultToTop() {
    const sp = document.querySelector('.vault-split');
    if (sp && vaultInline) sp.scrollIntoView({ block: 'start' });
}
function openVaultSheet(id, filing) {
    const it = VAULT.items[id];
    // PC : pas de fenêtre, la fiche s'affiche à droite et les autres vidéos se rangent sur le côté
    if (it && !filing && vaultWide() && vaultMode === 'grid' && typeof S === 'object' && S.currentView === 'vault') {
        const sameAsBefore = vaultInline && vaultSheetId === id;
        if (!vaultInline) { const ob = document.getElementById('vaultSheetBody'); if (ob) ob.innerHTML = ''; }
        vaultSheetId = id; vaultSheetFiling = false; vaultInline = true;
        if (!it.seen) vaultSet(`items/${id}/seen`, true);
        renderVaultGrid(!sameAsBefore);
        if (!it.title) vaultFetchMeta(id);
        if (!sameAsBefore) vaultStart(id);
        if (!sameAsBefore) { vaultToTop(); setTimeout(vaultToTop, 350); }
        return;
    }
    vaultInline = false;
    vaultSheetId = id;
    vaultSheetFiling = !!filing;
    vaultSheetOpenedAt = Date.now();
    if (it && !it.seen && !filing) vaultSet(`items/${id}/seen`, true);
    renderVaultSheet(true);
    document.getElementById('vaultOverlay').classList.add('active');
    if (it && !it.title) vaultFetchMeta(id);
    // Lecture directe dans Handy, sans passer par l'appli d'origine
    if (it && !filing) vaultStart(id);
}
function closeVaultSheet() {
    vaultInline = false;
    const ov = document.getElementById('vaultOverlay');
    if (ov) ov.classList.remove('active');
    const p = document.getElementById('vaultPlayer'); if (p) p.innerHTML = '';   // coupe le son
    vaultAwake(false);
    vaultSheetId = null; vaultSheetFiling = false;
    if (S.currentView === 'vault') renderVault();
}
/** Lance la vidéo. Un lien raccourci (tiktok.com/t/…) est d'abord remplacé par le vrai lien. */
async function vaultStart(id) {
    const it = VAULT.items[id]; if (!it) return;
    if (!vaultEmbed(it) && VAULT_SHORT.test(it.url)) await vaultFetchMeta(id, true);
    if (vaultSheetId === id && !vaultSheetFiling && VAULT.items[id] && vaultEmbed(VAULT.items[id])) vaultPlay();
}
// L'écran du téléphone ne s'éteint pas tant qu'une vidéo est ouverte
let vaultLock = null, vaultLockOn = false;
async function vaultAwake(on) {
    vaultLockOn = on;
    try {
        if (!on) { const l = vaultLock; vaultLock = null; if (l) await l.release(); return; }
        if (!navigator.wakeLock || document.hidden || (vaultLock && !vaultLock.released)) return;
        const l = await navigator.wakeLock.request('screen');
        if (vaultLockOn) vaultLock = l; else l.release();
    } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && vaultLockOn) vaultAwake(true); });
/** Instagram entoure sa vidéo d'un cadre blanc (nom, boutons) : on agrandit et on ne montre que la vidéo.
    Dans sa page de 360 px, la vidéo occupe 360 × 450 à 54 px du haut ; une vidéo verticale y est centrée sur fond noir. */
function vaultIgFit() {
    const box = document.getElementById('vaultPlayer'), f = box && box.querySelector('iframe.ig'); if (!f) return;
    const W = box.clientWidth, H = box.clientHeight, s = f.dataset.fit === 'all' ? Math.min(W / 360, H / 450) : H / 450;
    f.style.transform = `translate(${(W - 360 * s) / 2}px, ${(H - 450 * s) / 2 - 54 * s}px) scale(${s})`;
    f.style.clipPath = 'inset(54px 0 ' + (f.offsetHeight - 504) + 'px 0)';
}
const vaultIgWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(vaultIgFit) : null;
/** Téléphone : la vidéo reste collée en haut et rapetisse quand on fait défiler le texte. */
function vaultRead(rest) {
    const body = rest.parentElement, on = body.classList.contains('reading');
    if (!on && rest.scrollTop > 6 && rest.scrollHeight > body.clientHeight * .58 + 40) body.classList.add('reading');
    else if (on && rest.scrollTop <= 0) body.classList.remove('reading');
}
function vaultPlay(orig) {
    const it = VAULT.items[vaultSheetId]; if (!it) return;
    const em = vaultEmbed(it, orig);
    const box = document.getElementById('vaultPlayer');
    if (!em || !box) { window.open(it.url, '_blank', 'noopener'); return; }
    const img = box.querySelector('.vs-poster img'), wide = img && img.naturalWidth / img.naturalHeight > .7;
    box.classList.add('playing');
    vaultAwake(true);
    if (em.copy) {
        // si la copie ne se charge pas, on repasse sur le lecteur d'origine
        box.innerHTML = `<video src="${escAttr(em.src)}" controls autoplay loop playsinline preload="auto" onerror="vaultPlay(true)"></video>`;
        return;
    }
    box.innerHTML = `<iframe${em.ig ? ` class="ig" data-fit="${em.post || wide ? 'all' : 'tall'}" scrolling="no"` : ''} src="${escAttr(em.src)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    if (em.ig) { vaultIgFit(); if (vaultIgWatch) { vaultIgWatch.disconnect(); vaultIgWatch.observe(box); } }
}
function renderVaultSheet(fresh) {
    const box = document.getElementById(vaultInline ? 'vaultDetailBody' : 'vaultSheetBody');
    const it = VAULT.items[vaultSheetId];
    if (!box) return;
    if (!it) { closeVaultSheet(); return; }
    // ne pas effacer ce que tu es en train d'écrire
    if (!fresh && document.activeElement && box.contains(document.activeElement) && /TEXTAREA|INPUT/.test(document.activeElement.tagName)) return;
    const id = vaultSheetId;
    const pf = VAULT_PF[it.platform] || VAULT_PF.web;
    const em = vaultEmbed(it);
    const cur = vaultItemCat(it);
    const titleEl = document.getElementById(vaultInline ? 'vaultDetailTitle' : 'vaultSheetTitle');
    if (titleEl) titleEl.textContent = vaultSheetFiling ? 'Dans quelle catégorie ?' : pf.name;
    box.classList.toggle('filing', vaultSheetFiling);
    const sheet = box.closest('.vault-sheet'); if (sheet) sheet.classList.toggle('filing', vaultSheetFiling);

    // Pendant la lecture, on ne touche jamais au lecteur : le déplacer, même d'un cran, recharge la vidéo et l'arrête
    const player = document.getElementById('vaultPlayer');
    const keepPlayer = !fresh && player && player.classList.contains('playing') && player.dataset.id === id;

    const cats = vaultCatList().filter(c => c.slug !== VAULT_INBOX);
    const chips = cats.map(c => `<button class="vs-chip${c.slug === cur ? ' on' : ''}" onclick="vaultMove('${id}','${escAttr(c.slug)}')">${c.emoji} ${escHtml(c.name)}</button>`).join('')
        + `<button class="vs-chip inbox${cur === VAULT_INBOX ? ' on' : ''}" onclick="vaultMove('${id}','${VAULT_INBOX}')">📥 À trier</button>`;
    const catBlock = `
        <div class="vs-block">
            ${vaultSheetFiling ? '' : `<div class="vs-label">Catégorie${it.catBy === 'ai' ? '<span class="vs-aibadge">🤖 choisie par l’IA · touche une autre pour corriger</span>' : ''}</div>`}
            <div class="vs-chips">${chips}</div>
            ${vaultSheetFiling || !cats.length ? '' : `<div class="vs-label vs-also-label">Parle aussi de…<small>${it.alsoBy === 'user' ? 'ton choix' : vaultAlso(it).length ? '🤖 proposé par l’IA · touche pour ajouter / retirer' : 'touche pour ajouter un autre sujet'}</small></div>
            <div class="vs-chips vs-also">${cats.filter(c => c.slug !== cur).map(c => `<button class="vs-chip${vaultAlso(it).includes(c.slug) ? ' on' : ''}" onclick="vaultToggleAlso('${id}','${escAttr(c.slug)}')">${c.emoji} ${escHtml(c.name)}</button>`).join('')}</div>`}
            <div class="vs-newcat">
                <input id="vaultSheetNewCat" class="qa-input" placeholder="Nouvelle catégorie (ex : motion design)" maxlength="40" onkeydown="if(event.key==='Enter')vaultMoveNew('${id}')">
                <button class="btn" onclick="vaultMoveNew('${id}')"><span class="material-icons-outlined">add</span> Créer</button>
            </div>
        </div>`;
    const thumb = it.thumb ? `<img src="${escAttr(it.thumb)}" alt="" referrerpolicy="no-referrer" onerror="vaultThumbErr(this,'${id}')">` : '';
    const playerHtml = `
        <div id="vaultPlayer" data-id="${id}" class="vs-player${em && em.tall ? ' tall' : ''}${it.thumb ? '' : ' no-img'}" style="--pf:${pf.color}">
            <span class="vault-thumb vs-poster">${thumb}<span class="vault-ph"><span class="material-icons-outlined">${pf.icon}</span></span></span>
            <button class="vs-play" onclick="vaultPlay()" aria-label="${em ? 'Lire ici' : 'Ouvrir'}">
                <span class="material-icons-outlined">${em ? 'play_circle' : 'open_in_new'}</span><b>${em ? 'Lire ici' : 'Ouvrir le lien'}</b>
            </button>
        </div>`;
    const info = `
        <div class="vs-info">
            <strong>${escHtml(vaultTitle(it))}</strong>
            <span>${it.author ? '@' + escHtml(it.author) + ' · ' : ''}${pf.name} · ajoutée ${vaultAgo(it.createdAt)}${it.via === 'telegram' ? ' via Telegram' : it.via === 'partage' ? ' via Partager' : ''}${it.media && it.media.url ? ` · <b class="vs-saved">💾 copie sauvegardée (${Math.max(1, Math.round((it.media.size || 0) / 1048576))} Mo)</b>` : ''}</span>
        </div>`;

    if (vaultSheetFiling) {
        box.classList.remove('wide', 'reading');
        box.innerHTML = `
            <div class="vs-mini">${it.thumb ? `<span class="vault-thumb">${thumb}</span>` : `<span class="vault-thumb no-img" style="--pf:${pf.color}"><span class="vault-ph"><span class="material-icons-outlined">${pf.icon}</span></span></span>`}${info}</div>
            ${catBlock}
            <button class="btn vs-later" onclick="closeVaultSheet()">Plus tard (reste dans 📥 À trier)</button>`;
        setTimeout(() => { const i = document.getElementById('vaultSheetNewCat'); if (i && !cats.length) i.focus(); }, 60);
        return;
    }

    const rest = `
        ${info}
        ${vaultAiBlock(it, id)}
        <div class="vs-actions">
            <a class="btn-primary" href="${escAttr(it.url)}" target="_blank" rel="noopener"><span class="material-icons-outlined">open_in_new</span> Ouvrir dans ${pf.name === 'Lien' ? 'le navigateur' : pf.name}</a>
            <button class="btn${it.fav ? ' on-fav' : ''}" onclick="vaultToggleFav('${id}')" title="Favori"><span class="material-icons-outlined">star</span>${it.fav ? 'Favori' : 'Favori'}</button>
            <button class="btn" onclick="vaultToggleSeen('${id}')" title="Vue / à voir"><span class="material-icons-outlined">${it.seen ? 'visibility' : 'visibility_off'}</span>${it.seen ? 'Vue' : 'À voir'}</button>
            <button class="btn" onclick="vaultShare('${id}')" title="Partager"><span class="material-icons-outlined">share</span></button>
            <button class="btn" onclick="vaultCopy('${id}')" title="Copier le lien"><span class="material-icons-outlined">content_copy</span></button>
            ${it.media && it.media.url ? `<a class="btn" href="${escAttr(it.media.url)}&dl=1" title="Télécharger la vidéo"><span class="material-icons-outlined">download</span></a>` : ''}
            <button class="btn" onclick="vaultAsstOpen(['${id}'])" title="Assistant : faire quelque chose de cette vidéo"><span class="material-icons-outlined">psychology</span> Assistant</button>
            <button class="btn danger" onclick="vaultDelete('${id}')" title="Retirer du vault"><span class="material-icons-outlined">delete</span></button>
        </div>
        ${catBlock}
        <div class="vs-block">
            <div class="vs-label">Ce que je veux en retenir</div>
            <textarea class="vs-note" rows="3" placeholder="Une idée, le nom du son, l'astuce à refaire…" oninput="vaultNoteInput('${id}', this)">${escHtml(it.note || '')}</textarea>
            ${it.caption && it.caption !== it.title ? `<details class="vs-caption"><summary>Texte partagé avec le lien</summary><p>${escHtml(it.caption)}</p></details>` : ''}
        </div>`;
    box.classList.toggle('wide', !!em && !em.tall);
    const old = keepPlayer && box.contains(player) ? box.querySelector(':scope > .vs-rest') : null;
    if (!old) { box.classList.remove('reading'); box.innerHTML = playerHtml + `<div class="vs-rest" onscroll="vaultRead(this)">${rest}</div>`; }
    else if (old._html !== rest) old.innerHTML = rest;      // rien de nouveau : on laisse la lecture du texte tranquille
    (old || box.querySelector(':scope > .vs-rest'))._html = rest;
}

function vaultAiBlock(it, id) {
    const ai = it.ai;
    const busy = vaultAiBusy.has(id);
    if (!vaultHasKey() && !ai) {
        return `<button class="vs-ai vs-ai-off" onclick="openVaultAi()"><span>🤖</span><span><b>Active l'analyse IA</b><small>Une clé Gemini gratuite suffit : l'IA écoute la vidéo, lit la description et la range toute seule.</small></span></button>`;
    }
    if (!ai) {
        const fail = it.aiFail;
        return `<div class="vs-ai"><div class="vs-ai-head"><b>🤖 Analyse IA</b>${busy ? '<span class="vs-ai-spin">Analyse en cours…</span>' : `<button class="btn" onclick="vaultAnalyze('${id}', true)"><span class="material-icons-outlined">auto_awesome</span> Analyser</button>`}</div>
            ${fail ? `<p class="vs-ai-fail">Le PC n'a pas pu télécharger la vidéo : ${escHtml(fail.reason || '')}</p>` : '<p class="vs-ai-muted">En attente : ton PC va écouter et regarder la vidéo dès qu’il est allumé.</p>'}</div>`;
    }
    const lvl = ai.level === 'full'
        ? (ai.speech ? 'vidéo écoutée et regardée' : 'vidéo regardée (pas de paroles)')
        : "d'après le titre et la description · le PC écoutera la vidéo";
    return `<div class="vs-ai">
        <div class="vs-ai-head"><b>🤖 Ce que dit la vidéo</b><small>${lvl}</small>
            <button class="icon-btn" onclick="vaultReanalyze('${id}')" title="Réanalyser" ${busy ? 'disabled' : ''}><span class="material-icons-outlined">${busy ? 'hourglass_empty' : 'refresh'}</span></button></div>
        ${ai.summary ? `<p class="vs-ai-sum">${escHtml(ai.summary)}</p>` : ''}
        ${ai.music ? `<p class="vs-ai-music">🎵 ${escHtml(ai.music)}</p>` : ''}
        ${vaultFicheHtml(it, id)}
        ${(ai.keywords || []).length ? `<div class="vs-kw">${ai.keywords.map(k => `<button data-kw="${escAttr(k)}" onclick="vaultSearchFor(this.dataset.kw)">${escHtml(k)}</button>`).join('')}</div>` : ''}
        ${ai.transcript ? `<details class="vs-caption"><summary>Tout ce qui est dit (${Math.max(1, Math.round(ai.transcript.split(/\s+/).length))} mots)</summary><p>${escHtml(ai.transcript)}</p></details>` : ''}
    </div>`;
}
function vaultSearchFor(q) {
    closeVaultSheet();
    vaultQuery = q; vaultFilter = 'all'; vaultMode = 'grid';
    const inp = document.getElementById('vaultSearch'); if (inp) inp.value = q;
    renderVault();
}

// ---------- Catégories : renommer, emoji, supprimer ----------
function openVaultCat(slug) {
    vaultCatEdit = slug;
    const c = VAULT.cats[slug] || { name: vaultCatName(slug), emoji: vaultCatEmoji(slug) };
    document.getElementById('vaultCatName').value = c.name || '';
    document.getElementById('vaultCatName').disabled = slug === VAULT_INBOX;
    document.getElementById('vaultCatEmoji').value = c.emoji || vaultEmojiFor(c.name);
    const n = vaultItems().filter(it => vaultInCat(it, slug)).length;
    document.getElementById('vaultCatInfo').textContent = `${n} vidéo${n > 1 ? 's' : ''} dans cette catégorie.`;
    document.getElementById('vaultCatDel').hidden = slug === VAULT_INBOX;
    const pl = document.getElementById('vaultPlLink'); if (pl) { pl.hidden = true; pl.innerHTML = ''; }
    const picks = ['🎵', '🎬', '🎨', '✂️', '🎥', '📷', '🤖', '💻', '💼', '📚', '💡', '🍳', '💪', '😂', '✈️', '👗', '💃', '🗣️', '❤️', '⭐', '🔥', '🏷️'];
    document.getElementById('vaultCatPicks').innerHTML = picks.map(e => `<button type="button" onclick="document.getElementById('vaultCatEmoji').value='${e}'">${e}</button>`).join('');
    document.getElementById('vaultCatOverlay').classList.add('active');
}
function closeVaultCat() { document.getElementById('vaultCatOverlay').classList.remove('active'); vaultCatEdit = null; }
function saveVaultCat() {
    const slug = vaultCatEdit; if (!slug) return;
    const name = document.getElementById('vaultCatName').value.trim();
    const emoji = document.getElementById('vaultCatEmoji').value.trim().slice(0, 8) || '🏷️';
    if (slug === VAULT_INBOX) { vaultSet('cats/' + VAULT_INBOX, { name: 'À trier', emoji, createdAt: Date.now() }); closeVaultCat(); renderVault(); return; }
    if (!name) { toast('Donne un nom à la catégorie'); return; }
    const newSlug = vaultSlug(name);
    const old = VAULT.cats[slug] || {};
    if (newSlug === slug) {
        vaultSet('cats/' + slug, { ...old, name, emoji });
    } else {
        const target = VAULT.cats[newSlug];
        vaultSet('cats/' + newSlug, target ? { ...target } : { ...old, name, emoji, createdAt: old.createdAt || Date.now() });
        vaultItems().filter(it => it.cat === slug).forEach(it => vaultSet(`items/${it.id}/cat`, newSlug));
        vaultSet('cats/' + slug, null);
        if (vaultFilter === 'cat:' + slug) vaultFilter = 'cat:' + newSlug;
        if (target) toast(`Fusionnée avec ${target.emoji || ''} ${target.name}`);
    }
    closeVaultCat();
    renderVault();
}
function deleteVaultCat() {
    const slug = vaultCatEdit; if (!slug || slug === VAULT_INBOX) return;
    const items = vaultItems().filter(it => it.cat === slug);
    if (!confirm(`Supprimer la catégorie « ${vaultCatName(slug)} » ?${items.length ? `\nSes ${items.length} vidéo${items.length > 1 ? 's' : ''} iront dans 📥 À trier (rien n'est perdu).` : ''}`)) return;
    items.forEach(it => vaultSet(`items/${it.id}/cat`, VAULT_INBOX));
    vaultSet('cats/' + slug, null);
    if (vaultFilter === 'cat:' + slug) vaultFilter = 'all';
    closeVaultCat();
    renderVault();
}
function copyVaultCatLinks() {
    const slug = vaultCatEdit; if (!slug) return;
    const items = vaultItems().filter(it => vaultInCat(it, slug)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const txt = `${vaultCatEmoji(slug)} ${vaultCatName(slug)}\n` + items.map(it => `• ${vaultTitle(it).slice(0, 80)}\n  ${it.url}`).join('\n');
    navigator.clipboard ? navigator.clipboard.writeText(txt).then(() => toast(`${items.length} liens copiés`)) : prompt('Copie :', txt);
}

// ---------- Affichage de la rubrique ----------
function setVaultFilter(f) {
    vaultFilter = vaultFilter === f && f !== 'all' ? 'all' : f;
    if (vaultInline) { vaultInline = false; vaultSheetId = null; }
    renderVault();
    const g = document.getElementById('vaultGrid');
    if (g && f !== 'all' && g.getBoundingClientRect().top < 0) g.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
// Retour : fiche -> liste -> blocs (bouton ou touche Échap)
function vaultBack() {
    if (vaultInline && vaultSheetId) { closeVaultSheet(); return true; }
    if (vaultFilter !== 'all') { setVaultFilter('all'); return true; }
    return false;
}
let vaultSearchTimer = null;
function vaultSearchInput(el) {
    clearTimeout(vaultSearchTimer);
    vaultSearchTimer = setTimeout(() => { vaultQuery = el.value.trim(); renderVaultGrid(); }, 120);
}
function setVaultSort(v) { vaultSort = v; renderVaultGrid(); }

// ---------- Recherche par pertinence (dans le code de l'app, sans service extérieur) ----------
let vaultScores = null;
const VAULT_SYN = [
    ['app', 'application', 'appli', 'mobile', 'android', 'ios'], ['ia', 'ai', 'intelligence artificielle', 'chatgpt', 'gpt', 'claude', 'gemini', 'llm', 'agent'],
    ['business', 'entreprise', 'argent', 'vendre', 'vente', 'client', 'revenu', 'gagner', 'monetiser', 'startup'], ['montage', 'editing', 'edit', 'capcut', 'premiere', 'monter'],
    ['video', 'reel', 'short', 'tiktok', 'clip'], ['design', 'ui', 'ux', 'interface', 'figma', 'maquette'], ['code', 'coder', 'programmer', 'developpement', 'dev', 'developper', 'github', 'repo'],
    ['site', 'web', 'site web', 'landing', 'page'], ['automatisation', 'automatiser', 'automation', 'n8n', 'make', 'zapier', 'workflow'], ['musique', 'son', 'audio', 'beat', 'chanson'],
    ['marketing', 'pub', 'publicite', 'ads', 'promotion', 'abonne', 'audience'], ['image', 'photo', 'visuel', 'illustration'], ['animation', 'motion', 'anime', 'animer'],
    ['tuto', 'tutoriel', 'apprendre', 'cours', 'formation', 'astuce'], ['gratuit', 'free', 'sans payer'], ['outil', 'tool', 'logiciel', 'extension', 'plugin', 'skill']
];
const VAULT_STOP = new Set(['le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'et', 'ou', 'a', 'au', 'aux', 'en', 'pour', 'par', 'sur', 'dan', 'avec', 'qui', 'que', 'quoi', 'comment', 'est', 'mon', 'ma', 'me', 'mes', 'je', 'tu', 'il', 'on', 'ce', 'cette', 'ca', 'video', 'videos', 'faire', 'veux', 'cherche', 'trouve', 'the', 'to', 'of', 'and', 'how']);
function vaultStem(w) { return w.length > 5 ? w.replace(/(ement|ation|ations|eur|euse|ique|iques|er|ez|ir|es|e)$/, '') : w; }
function vaultEdit1(a, b) {   // une faute de frappe au plus
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    return d + (a.length - i) + (b.length - j) <= 1;
}
const vaultIdx = new Map();
function vaultIndexOf(it) {
    const ai = it.ai || {}, f = it.fiche || {};
    const sig = (ai.at || 0) + '|' + ((f.at) || 0) + '|' + (it.title || '') + '|' + (it.note || '') + '|' + it.cat + '|' + (it.also || '');
    const c = vaultIdx.get(it.id); if (c && c.sig === sig) return c;
    const words = s => vaultNorm(s).split(' ').filter(w => w && !VAULT_STOP.has(w));
    const fields = [
        [5, [it.title, ai.title].join(' ')], [4, [(ai.keywords || []).join(' '), f.idea, (f.tools || []).join(' '), vaultItemCats(it).map(vaultCatName).join(' ')].join(' ')],
        [3, it.note], [2, [ai.summary, (f.steps || []).join(' '), it.author, it.caption, ai.music].join(' ')], [1, ai.transcript]
    ].map(([w, s]) => ({ w, list: words(s), set: new Set(words(s).map(vaultStem)) }));
    const all = new Set(); fields.forEach(x => x.list.forEach(t => all.add(t)));
    const r = { sig, fields, all: [...all], phrase: vaultNorm([it.title, ai.title, ai.summary, f.idea, ai.transcript].join(' ')) };
    vaultIdx.set(it.id, r);
    return r;
}
function vaultQueryTerms(q) {
    const base = vaultNorm(q).split(' ').filter(w => w && !VAULT_STOP.has(w));
    return base.map(w => {
        const syn = new Set([w]);
        VAULT_SYN.forEach(g => { if (g.some(s => vaultNorm(s) === w)) g.forEach(s => vaultNorm(s).split(' ').forEach(x => syn.add(x))); });
        return { w, stem: vaultStem(w), syn: [...syn].map(vaultStem) };
    });
}
function vaultRank(q, list) {
    const terms = vaultQueryTerms(q);
    if (!terms.length) return list.map(it => ({ it, score: 1 }));
    const nq = vaultNorm(q);
    return list.map(it => {
        const ix = vaultIndexOf(it);
        let score = 0, hit = 0;
        terms.forEach(t => {
            let best = 0;
            ix.fields.forEach(f => {
                if (f.set.has(t.stem)) best = Math.max(best, f.w * 3);
                else if (t.syn.some(s => f.set.has(s))) best = Math.max(best, f.w * 2);
                else if (t.w.length >= 3 && f.list.some(x => x.startsWith(t.w) || (x.length >= 4 && t.w.startsWith(x)))) best = Math.max(best, f.w * 1.5);
                else if (t.w.length >= 5 && f.w >= 3 && f.list.some(x => vaultEdit1(x, t.w))) best = Math.max(best, f.w);
            });
            if (best) hit++;
            score += best;
        });
        if (terms.length > 1 && nq.length > 5 && ix.phrase.includes(nq)) score += 12;   // la phrase exacte
        score *= 0.4 + 0.6 * hit / terms.length;                                          // bonus si tous les mots sont là
        return { it, score };
    }).filter(x => x.score >= 2).sort((a, b) => b.score - a.score || (b.it.createdAt || 0) - (a.it.createdAt || 0));
}

function vaultFiltered() {
    let list = vaultItems();
    if (vaultFilter === 'unseen') list = list.filter(it => !it.seen);
    else if (vaultFilter === 'fav') list = list.filter(it => it.fav);
    else if (vaultFilter === 'ai') list = list.filter(it => it.catBy === 'ai');
    else if (vaultFilter === 'todo') list = list.filter(it => it.todo);
    else if (vaultFilter === 'fail') list = list.filter(vaultIsProblem);
    else if (vaultFilter === 'recent') list = list.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    else if (vaultFilter.startsWith('cat:')) { const s = vaultFilter.slice(4); list = list.filter(it => vaultInCat(it, s)); }
    if (vaultQuery) {
        // Recherche « intelligente » sans internet : chaque vidéo reçoit une note de ressemblance
        // (titre, mots-clés, idée, outils, résumé, ce qui est dit…), les plus proches d'abord.
        const scored = vaultRank(vaultQuery, list);
        vaultScores = new Map(scored.map(x => [x.it.id, x.score]));
        return scored.map(x => x.it);
    }
    vaultScores = null;
    if (vaultFilter === 'recent') return list;   // toujours du plus récent au plus ancien
    const by = {
        new: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
        old: (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
        title: (a, b) => vaultTitle(a).localeCompare(vaultTitle(b), 'fr'),
        unseen: (a, b) => (a.seen - b.seen) || (b.createdAt || 0) - (a.createdAt || 0)
    };
    return list.sort(by[vaultSort] || by.new);
}

// Extrait de ce qui est dit autour du mot cherché
function vaultSnippet(it) {
    if (!vaultQuery || !(it.ai && it.ai.transcript)) return '';
    const t = it.ai.transcript, n = vaultNorm(t), w = vaultNorm(vaultQuery).split(' ')[0];
    const i = w ? n.indexOf(w) : -1;
    if (i < 0) return '';
    // vaultNorm garde la longueur à peu près : on coupe autour dans le texte d'origine
    const a = Math.max(0, i - 50), b = Math.min(t.length, i + w.length + 70);
    return (a ? '…' : '') + t.slice(a, b).trim() + (b < t.length ? '…' : '');
}
function vaultTopScore() { let m = 1; if (vaultScores) vaultScores.forEach(v => { if (v > m) m = v; }); return m; }
function vaultCardHtml(it, showCat) {
    const pf = VAULT_PF[it.platform] || VAULT_PF.web;
    const cat = vaultItemCat(it);
    const snip = vaultSnippet(it);
    const ai = it.ai || {};
    return `<article class="vault-card${it.seen ? ' seen' : ''}${vaultSel && vaultSel.has(it.id) ? ' sel' : ''}" data-id="${it.id}" onclick="vaultCardClick('${it.id}')" tabindex="0" onkeydown="if(event.key==='Enter')openVaultSheet('${it.id}')">
        <div class="vault-thumb${it.thumb ? '' : ' no-img'}" style="--pf:${pf.color}">
            ${it.thumb ? `<img src="${escAttr(it.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="vaultThumbErr(this,'${it.id}')">` : ''}
            <span class="vault-ph"><span class="material-icons-outlined">${pf.icon}</span></span>
            <span class="vault-pf" title="${pf.name}"><span class="material-icons-outlined">${pf.icon}</span></span>
            ${it.seen ? '' : '<span class="vault-new">À voir</span>'}
            <button class="vault-fav${it.fav ? ' on' : ''}" onclick="event.stopPropagation();vaultToggleFav('${it.id}')" aria-label="Favori"><span class="material-icons-outlined">star</span></button>
            <span class="vault-playico"><span class="material-icons-outlined">play_circle</span></span>
        </div>
        <div class="vault-body">
            <strong>${escHtml(vaultTitle(it))}</strong>
            <small>${it.author ? '@' + escHtml(it.author) + ' · ' : ''}${vaultAgo(it.createdAt)}</small>
            ${showCat ? `<span class="vault-catchip">${vaultCatEmoji(cat)} ${escHtml(vaultCatName(cat))}</span>${vaultAlso(it).map(s => `<span class="vault-catchip also">+ ${vaultCatEmoji(s)} ${escHtml(vaultCatName(s))}</span>`).join('')}` : ''}
            ${vaultScores && vaultScores.has(it.id) ? `<span class="vault-match" style="--m:${Math.min(100, Math.round(vaultScores.get(it.id) / vaultTopScore() * 100))}%"><i></i>${Math.min(100, Math.round(vaultScores.get(it.id) / vaultTopScore() * 100))} % proche</span>` : ''}
            ${vaultFilter === 'fail' && it.aiFail ? `<p class="vault-failwhy">⚠️ ${escHtml(String(it.aiFail.reason || 'téléchargement impossible').slice(0, 140))} · ${it.aiFail.n} essai${it.aiFail.n > 1 ? 's' : ''}</p>` : ''}
            ${snip ? `<p class="vault-snip">🗣️ « ${escHtml(snip)} »</p>` : it.note ? `<p class="vault-note">${escHtml(it.note)}</p>` : ai.summary ? `<p class="vault-aisum">🤖 ${escHtml(ai.summary)}</p>` : ''}
        </div>
    </article>`;
}

// Petite tuile (blocs PC et liste à côté de la fiche)
function vaultTileHtml(it, on) {
    const pf = VAULT_PF[it.platform] || VAULT_PF.web;
    return `<article class="vq-tile${it.seen ? ' seen' : ''}${on ? ' on' : ''}${vaultSel && vaultSel.has(it.id) ? ' sel' : ''}${it.thumb ? '' : ' no-img'}" data-id="${it.id}" style="--pf:${pf.color}" onclick="vaultCardClick('${it.id}')" tabindex="0" onkeydown="if(event.key==='Enter')openVaultSheet('${it.id}')" title="${escAttr(vaultTitle(it))}">
        ${it.thumb ? `<img src="${escAttr(it.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="vaultThumbErr(this,'${it.id}')">` : ''}
        <span class="vault-ph"><span class="material-icons-outlined">${pf.icon}</span></span>
        <span class="vault-pf" title="${pf.name}"><span class="material-icons-outlined">${pf.icon}</span></span>
        ${it.seen ? '' : '<span class="vault-new">À voir</span>'}
        ${it.fav ? '<span class="vq-star material-icons-outlined">star</span>' : ''}
        <span class="vq-cap"><strong>${escHtml(vaultTitle(it))}</strong><small>${it.author ? '@' + escHtml(it.author) + ' · ' : ''}${vaultAgo(it.createdAt)}</small></span>
    </article>`;
}

// Flèches des rangées : avance de 4 vidéos
function vaultRowScroll(btn, dir) {
    const row = btn.closest('.vq-block').querySelector('.vq-grid');
    const from = row.scrollLeft, to = from + dir * row.clientWidth;
    row.scrollTo({ left: to, behavior: 'smooth' });
    // certains navigateurs ignorent le défilement doux : on y va directement
    setTimeout(() => { if (Math.abs(row.scrollLeft - from) < 2) row.scrollLeft = to; }, 350);
}

// PC : fiche à droite, les autres vidéos de la catégorie en colonnes à gauche
function renderVaultSplit(box, fresh) {
    const it = VAULT.items[vaultSheetId];
    const sameCat = vaultFilter === 'all' && !vaultQuery;
    const cat = vaultFilter.startsWith('cat:') ? vaultFilter.slice(4) : vaultItemCat(it);
    let list = sameCat ? vaultItems().filter(x => vaultItemCat(x) === cat).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) : vaultFiltered();
    if (!list.some(x => x.id === vaultSheetId)) list.unshift({ id: vaultSheetId, ...it });
    const head = sameCat || vaultFilter.startsWith('cat:')
        ? `<span class="vault-group-emoji">${vaultCatEmoji(cat)}</span><b>${escHtml(vaultCatName(cat))}</b><small>${list.length}</small>`
        : `<b>${vaultQuery ? 'Les plus proches de ta recherche' : vaultFilter === 'fav' ? 'Favoris' : vaultFilter === 'unseen' ? 'À voir' : 'Toutes'}</b><small>${list.length}</small>`;
    let sp = box.querySelector(':scope > .vault-split');
    if (!sp) {
        box.innerHTML = `<div class="vault-split">
            <aside class="vault-split-side card">
                <header class="vault-split-head"></header>
                <div class="vq-grid vault-split-list"></div>
            </aside>
            <section class="vault-detail card">
                <header class="vault-detail-head">
                    <button class="btn" onclick="vaultBack()" title="Retour (Échap)"><span class="material-icons-outlined">arrow_back</span> Retour</button>
                    <h2 id="vaultDetailTitle"></h2>
                    <button class="icon-btn" onclick="closeVaultSheet()" aria-label="Fermer"><span class="material-icons-outlined">close</span></button>
                </header>
                <div id="vaultDetailBody" class="vault-sheet-body inline"></div>
            </section>
        </div>`;
        sp = box.querySelector('.vault-split');
        fresh = true;
    }
    sp.querySelector('.vault-split-head').innerHTML = head;
    const lst = sp.querySelector('.vault-split-list');
    lst.innerHTML = list.map(x => vaultTileHtml(x, x.id === vaultSheetId)).join('');
    renderVaultSheet(fresh);
    const on = lst.querySelector('.vq-tile.on');
    if (fresh && on) { const r = on.getBoundingClientRect(), lr = lst.getBoundingClientRect(); if (r.top < lr.top || r.bottom > lr.bottom) on.scrollIntoView({ block: 'nearest' }); }
}

function renderVault() {
    if (!document.getElementById('vaultView')) return;
    const all = vaultItems();
    const unseen = all.filter(it => !it.seen).length, favs = all.filter(it => it.fav).length;
    const byAi = all.filter(it => it.catBy === 'ai').length, probs = all.filter(vaultIsProblem).length, todos = all.filter(it => it.todo).length;
    if (vaultFilter === 'todo' && !todos) vaultFilter = 'all';
    if ((vaultFilter === 'ai' && !byAi) || (vaultFilter === 'fail' && !probs)) vaultFilter = 'all';
    const cats = vaultCatList();
    if (vaultFilter.startsWith('cat:') && !cats.some(c => 'cat:' + c.slug === vaultFilter)) vaultFilter = 'all';

    const aiBtn = document.getElementById('vaultAiBtn');
    if (aiBtn) aiBtn.classList.toggle('on', vaultHasKey());
    if (aiBtn) aiBtn.classList.toggle('pc', typeof vaultPcOnline === 'function' && vaultPcOnline());
    document.getElementById('vaultStats').innerHTML = all.length
        ? `<b>${all.length}</b> vidéo${all.length > 1 ? 's' : ''} · <b>${cats.length}</b> catégorie${cats.length > 1 ? 's' : ''}${unseen ? ` · <b>${unseen}</b> à voir` : ''}${vaultSyncLine()}`
        : 'Ton coffre à vidéos est vide pour l\'instant.';

    const chip = (f, label, n, extra = '') => `<button class="vault-chip${vaultFilter === f ? ' on' : ''}${extra}" onclick="setVaultFilter('${escAttr(f)}')">${label}<span>${n}</span></button>`;
    const active = vaultFilter.startsWith('cat:') ? vaultFilter.slice(4) : null;
    document.getElementById('vaultChips').innerHTML =
        chip('all', 'Tout', all.length) + chip('recent', '🕘 Récentes', all.length) + chip('unseen', '<span class="material-icons-outlined">visibility_off</span>À voir', unseen) + chip('fav', '<span class="material-icons-outlined">star</span>Favoris', favs)
        + chip('ideas', '💡 Idées', ((VAULT.ideas || {}).groups || []).length) + (todos ? chip('todo', '✅ À essayer', todos) : '')
        + (byAi ? chip('ai', '🤖 Rangées par l’IA', byAi) : '') + (probs ? chip('fail', '⚠️ Problèmes', probs, ' warn') : '')
        + '<span class="vault-chip-sep"></span>'
        + cats.map(c => chip('cat:' + c.slug, `${c.emoji} ${escHtml(c.name)}`, c.count, c.slug === VAULT_INBOX ? ' inbox' : '')).join('')
        + (active && !vaultWide() ? `<button class="vault-chip edit" onclick="openVaultCat('${escAttr(active)}')"><span class="material-icons-outlined">edit</span>Modifier « ${escHtml(vaultCatName(active))} »</button>` : '');
    renderVaultGrid();
}

function renderVaultGrid(fresh) {
    const box = document.getElementById('vaultGrid');
    if (!box) return;
    document.querySelectorAll('.vault-mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === vaultMode));
    const all = vaultItems();
    if (vaultInline && (vaultMode !== 'grid' || !VAULT.items[vaultSheetId])) { vaultInline = false; vaultSheetId = null; }
    if (vaultInline) { vaultGraphStop(); renderVaultSplit(box, fresh === true); return; }
    if (vaultMode === 'graph' && all.length) { renderVaultGraph(box); return; }
    vaultGraphStop();
    if (!all.length) {
        box.innerHTML = `<div class="vault-empty card">
            <span class="vault-empty-ico">🎬</span>
            <strong>Range ta première vidéo</strong>
            <p>Copie le lien d'un TikTok, d'un Reel ou d'un Short, colle-le en haut et écris un mot après : <code>musique</code>, <code>motion design</code>… La catégorie se crée toute seule.</p>
        </div>`;
        return;
    }
    if (vaultFilter === 'ideas' && !vaultQuery) { renderVaultIdeas(box); return; }
    const list = vaultFiltered();
    const recent = (vaultFilter === 'all' && !vaultQuery) ? vaultItems().filter(it => Date.now() - (it.createdAt || 0) < 3 * 864e5).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 12) : [];
    const recentHtml = recent.length ? `<section class="vault-group vault-recent">
        <header><span class="vault-group-title"><span class="vault-group-emoji">🆕</span>Ajoutées récemment<small>${recent.length}</small></span><span class="vault-group-hint ok">La catégorie où chaque vidéo a été rangée est écrite dessous</span></header>
        <div class="vault-row">${recent.map(it => vaultCardHtml(it, true)).join('')}</div></section>` : '';
    // PC, vue « Tout » : l'écran découpé en blocs, un par catégorie, qui défilent chacun de leur côté
    if (vaultFilter === 'all' && !vaultQuery && vaultWide()) {
        const groups = vaultCatList().filter(c => c.count);
        const inbox = groups.find(g => g.slug === VAULT_INBOX);
        const ordered = inbox ? [inbox, ...groups.filter(g => g !== inbox)] : groups;
        const keep = {};
        box.querySelectorAll('.vq-block').forEach(b => { keep[b.dataset.slug] = b.querySelector('.vq-grid').scrollLeft; });
        box.innerHTML = recentHtml + `<div class="vault-quads${ordered.length === 1 ? ' one' : ''}">${ordered.map(g => {
            const items = list.filter(it => vaultInCat(it, g.slug));
            return `<section class="vq-block${g.slug === VAULT_INBOX ? ' inbox' : ''}" data-slug="${escAttr(g.slug)}">
                <header>
                    <button class="vq-title" onclick="setVaultFilter('cat:${escAttr(g.slug)}')" title="Agrandir"><span class="vault-group-emoji">${g.emoji}</span><b>${escHtml(g.name)}</b><small>${items.length}</small></button>
                    ${g.slug === VAULT_INBOX ? vaultAutoSortBtn() : ''}
                    ${items.length > (g.slug === VAULT_INBOX ? 8 : 4) ? `<button class="icon-btn vq-arrow" onclick="vaultRowScroll(this,-1)" aria-label="Vidéos précédentes"><span class="material-icons-outlined">chevron_left</span></button><button class="icon-btn vq-arrow" onclick="vaultRowScroll(this,1)" aria-label="Vidéos suivantes"><span class="material-icons-outlined">chevron_right</span></button>` : ''}
                    <button class="icon-btn vq-open" onclick="setVaultFilter('cat:${escAttr(g.slug)}')" aria-label="Agrandir ${escAttr(g.name)}"><span class="material-icons-outlined">open_in_full</span></button>
                </header>
                <div class="vq-grid">${items.map(it => vaultTileHtml(it)).join('')}</div>
            </section>`;
        }).join('')}</div>`;
        box.querySelectorAll('.vq-block').forEach(b => { if (keep[b.dataset.slug]) b.querySelector('.vq-grid').scrollLeft = keep[b.dataset.slug]; });
        return;
    }
    // Vue « Tout » sans recherche : une rangée par catégorie, pour s'y retrouver d'un coup d'œil
    if (vaultFilter === 'all' && !vaultQuery) {
        const groups = vaultCatList().filter(c => c.count);
        const inbox = groups.find(g => g.slug === VAULT_INBOX);
        const ordered = inbox ? [inbox, ...groups.filter(g => g !== inbox)] : groups;
        box.innerHTML = recentHtml + ordered.map(g => {
            const items = list.filter(it => vaultInCat(it, g.slug));
            const shown = items.slice(0, 8);
            return `<section class="vault-group${g.slug === VAULT_INBOX ? ' inbox' : ''}">
                <header><button class="vault-group-title" onclick="setVaultFilter('cat:${escAttr(g.slug)}')"><span class="vault-group-emoji">${g.emoji}</span>${escHtml(g.name)}<small>${g.count}</small><span class="material-icons-outlined">chevron_right</span></button>
                ${g.slug === VAULT_INBOX ? vaultAutoSortBtn() : ''}</header>
                <div class="vault-row">${shown.map(it => vaultCardHtml(it, false)).join('')}${items.length > shown.length ? `<button class="vault-more" onclick="setVaultFilter('cat:${escAttr(g.slug)}')">+${items.length - shown.length}<small>voir tout</small></button>` : ''}</div>
            </section>`;
        }).join('');
        return;
    }
    if (!list.length) {
        box.innerHTML = `<div class="vault-empty card"><span class="vault-empty-ico">🔎</span><strong>Rien ici</strong><p>${vaultQuery ? `Aucune vidéo ne correspond à « ${escHtml(vaultQuery)} ».` : vaultFilter === 'unseen' ? 'Tout est vu. Bravo !' : vaultFilter === 'fav' ? 'Touche l\'étoile d\'une vidéo pour la mettre en favori.' : 'Cette catégorie est vide.'}</p></div>`;
        return;
    }
    const catSlug = vaultFilter.startsWith('cat:') ? vaultFilter.slice(4) : null;
    const label = catSlug ? `<span class="vault-group-emoji">${vaultCatEmoji(catSlug)}</span><b>${escHtml(vaultCatName(catSlug))}</b>`
        : `<b>${vaultQuery ? 'Les plus proches de ta recherche' : vaultFilter === 'fav' ? 'Favoris' : vaultFilter === 'unseen' ? 'À voir' : vaultFilter === 'todo' ? '✅ À essayer' : vaultFilter === 'ai' ? '🤖 Rangées par l’IA' : vaultFilter === 'fail' ? '⚠️ Vidéos à problème' : vaultFilter === 'recent' ? '🕘 Ajoutées récemment · du plus récent au plus ancien' : 'Toutes les vidéos'}</b>`;
    const bar = vaultFilter !== 'all' || vaultQuery ? `<div class="vault-cathead">
        ${vaultFilter !== 'all' ? `<button class="btn" onclick="vaultBack()" title="Retour (Échap)"><span class="material-icons-outlined">arrow_back</span> Retour</button>` : ''}
        <span class="vault-cathead-name">${label}<small>${list.length}</small></span>
        ${vaultFilter === 'recent' || vaultFilter === 'todo' ? `<button class="btn" onclick="vaultCopyList()"><span class="material-icons-outlined">content_copy</span> Copier le résumé</button>` : ''}${vaultFilter === 'fail' ? `<button class="btn" onclick="vaultRetryAll()"><span class="material-icons-outlined">replay</span> Réessayer les échecs passagers</button>` : ''}
        ${catSlug ? `<button class="btn" onclick="vaultAsstCategory('${escAttr(catSlug)}')"><span class="material-icons-outlined">psychology</span> Résumé</button><button class="btn" onclick="openVaultCat('${escAttr(catSlug)}')"><span class="material-icons-outlined">edit</span> Modifier</button>` : ''}
    </div>` : '';
    const intro = vaultFilter === 'fail' ? '<p class="vault-listintro">Ton PC n’a pas pu télécharger ces vidéos (privées, supprimées, ou qui demandent une connexion). Elles sont rangées d’après leur titre et leur description. Ouvre-en une puis touche ↻ pour réessayer.</p>'
        : vaultFilter === 'ai' ? '<p class="vault-listintro">Les vidéos que l’IA a rangées toute seule, avec la catégorie choisie. Ouvre-en une et touche une autre catégorie pour corriger : ton choix passe toujours avant.</p>' : '';
    box.innerHTML = bar + intro + `<div class="vault-grid">${list.map(it => vaultCardHtml(it, !catSlug)).join('')}</div>`;
}

// ---------- Partage depuis le téléphone (Handy installée) ----------
// manifest.webmanifest -> share_target : Android ouvre /?share_url=…&share_text=…
function vaultHandleShare() {
    const q = new URLSearchParams(location.search);
    if (!q.has('share_url') && !q.has('share_text') && !q.has('share_title')) return;
    const url = q.get('share_url') || '', text = q.get('share_text') || '', title = q.get('share_title') || '';
    history.replaceState(null, '', location.pathname + '#vault');
    const all = [url, text, title].filter(Boolean).join(' ');
    const links = vaultParse(all);
    switchView('vault');
    if (!links.length) { toast("Ce partage ne contient pas de lien vidéo"); return; }
    // Le texte partagé par TikTok / Instagram est la légende de la vidéo, pas une catégorie.
    // Si on a écrit un mot court en partageant (ex : « musique »), on le prend.
    const typed = vaultParse(text).map(p => p.label).find(l => l && l.split(' ').length <= 3);
    const caption = (text || title).replace(/https?:\/\/\S+/g, '').trim();
    const res = vaultAddText(links.map(l => l.url + (typed ? ' ' + typed : '')).join('\n'), { via: 'partage', caption, ignoreLabel: !typed });
    if (res.length === 1 && res[0].cat === VAULT_INBOX) openVaultSheet(res[0].id, true);
    else toast(`Rangée dans ${res.map(r => vaultCatEmoji(r.cat) + ' ' + vaultCatName(r.cat)).join(', ')}`);
}

function vaultHelpToggle(force) {
    const box = document.getElementById('vaultHelp');
    if (!box) return;
    const open = typeof force === 'boolean' ? force : box.hidden;
    box.hidden = !open;
    const bar = document.querySelector('.vault-helpbar'); if (bar) bar.classList.toggle('open', open);
    try { localStorage.setItem('handy-vault-help', open ? '1' : '0'); } catch (e) {}
}

// ---------- Branchements ----------
if (typeof ESC_CLOSERS === 'object') { ESC_CLOSERS.vaultOverlay = 'closeVaultSheet'; ESC_CLOSERS.vaultCatOverlay = 'closeVaultCat'; }
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || typeof S !== 'object' || S.currentView !== 'vault') return;
    if (document.querySelector('.modal-overlay.active, .qa-overlay.active')) return;   // une fenêtre ouverte passe avant
    const a = document.activeElement;
    if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.value) return;            // Échap efface d'abord la saisie
    if (vaultBack()) e.preventDefault();
});
vaultWideMq.addEventListener && vaultWideMq.addEventListener('change', () => {
    if (vaultInline && vaultSheetId && !vaultWide()) { const id = vaultSheetId; vaultInline = false; vaultSheetId = null; openVaultSheet(id); }
    if (typeof S === 'object' && S.currentView === 'vault') renderVaultGrid();
});
(function initVault() {
    const prevHash = typeof openViewFromHash === 'function' ? openViewFromHash : null;
    openViewFromHash = function () { if (location.hash === '#vault') switchView('vault'); else if (prevHash) prevHash(); };
    // Aide ouverte la première fois, puis comme tu l'as laissée
    try { const h = localStorage.getItem('handy-vault-help'); if (h !== '0') vaultHelpToggle(true); } catch (e) {}
    window.addEventListener('online', vaultFlush);
    vaultPreviewInput();
    // Le vault suit la connexion Google, comme les notes
    whenSignedIn(() => { attachVaultSync(); vaultFlush(); });
    whenReady(() => vaultHandleShare());
})();

// Le lecteur TikTok / Instagram / YouTube se lance à l'ouverture et prend le clavier pour lui :
// ce que tu tapais (nouvelle catégorie, note) partait dans la vidéo. On rend le clavier au champ,
// sauf si tu as vraiment touché la vidéo (le doigt / la souris est dessus).
document.addEventListener('focusout', e => {
    const el = e.target;
    if (!el || !/INPUT|TEXTAREA/.test(el.tagName) || !el.closest('.vault-sheet-body')) return;
    setTimeout(() => {
        const a = document.activeElement;
        if (a && a.tagName === 'IFRAME' && !a.matches(':hover') && document.contains(el)) el.focus({ preventScroll: true });
    }, 0);
});
window.addEventListener('blur', () => {
    // le lecteur peut aussi voler le clavier sans que le champ ait eu le temps de « perdre » le focus
    setTimeout(() => {
        const a = document.activeElement, last = vaultLastField;
        if (a && a.tagName === 'IFRAME' && !a.matches(':hover') && last && document.contains(last) && Date.now() - vaultLastFieldAt < 15000) last.focus({ preventScroll: true });
    }, 0);
});
let vaultLastField = null, vaultLastFieldAt = 0;
document.addEventListener('focusin', e => {
    const el = e.target;
    if (el && /INPUT|TEXTAREA/.test(el.tagName) && el.closest('.vault-sheet-body')) { vaultLastField = el; vaultLastFieldAt = Date.now(); }
});
