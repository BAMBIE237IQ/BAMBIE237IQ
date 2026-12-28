// ==================== REELS VAULT : MES COMPTES ====================
// Deux façons de faire entrer toutes tes vidéos :
// 1. Ton PC relit tes comptes toutes les 6 h avec ta connexion Firefox (handy_worker.py) :
//    Instagram « Enregistrés », YouTube « J'aime » et « À regarder plus tard », vidéos d'un compte TikTok,
//    listes publiques (playlists YouTube, collections TikTok…).
// 2. Le fichier « Télécharger tes données » d'Instagram / TikTok (marche aussi depuis le téléphone, sans PC) :
//    on y prend tous les liens de vidéos.
// Réglages : reelsVault/settings/accounts ; résultat du PC : reelsVault/settings/accountsStatus.

function vaultAccEnsure() {
    let ov = document.getElementById('vaultAccOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'vaultAccOverlay'; ov.className = 'vasst-overlay';
    ov.innerHTML = `<div class="vasst vacc" role="dialog" aria-label="Mes comptes">
        <header class="vasst-head"><span class="material-icons-outlined">link</span><b>Mes comptes</b>
            <button class="icon-btn" onclick="vaultAccClose()" aria-label="Fermer"><span class="material-icons-outlined">close</span></button></header>
        <div class="vasst-msgs vacc-body" id="vaccBody"></div>
    </div>`;
    ov.addEventListener('click', e => { if (e.target === ov) vaultAccClose(); });
    document.body.appendChild(ov);
    return ov;
}
function openVaultAccounts() { vaultAccEnsure().classList.add('active'); renderVaultAccounts(); }
function vaultAccClose() { const ov = document.getElementById('vaultAccOverlay'); if (ov) ov.classList.remove('active'); }
document.addEventListener('keydown', e => {
    const ov = document.getElementById('vaultAccOverlay');
    if (e.key === 'Escape' && ov && ov.classList.contains('active')) { e.stopImmediatePropagation(); vaultAccClose(); }
}, true);

function renderVaultAccounts() {
    const box = document.getElementById('vaccBody'); if (!box) return;
    if (document.activeElement && box.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const st = VAULT.settings || {}, acc = st.accounts || {};
    const ig = acc.instagram || {}, yt = acc.youtube || {}, tt = acc.tiktok || {}, ls = acc.lists || {};
    const pc = typeof vaultPcOnline === 'function' && vaultPcOnline();
    const res = (st.accountsStatus || {}).results || {};
    const asked = (st.accountsRequest || {}).at || 0, last = (st.accountsStatus || {}).at || 0;
    const line = key => { const r = Object.entries(res).filter(([k]) => k === key || k.startsWith(key + '-')).map(([, v]) => v);
        return r.map(v => v.error ? `<p class="vacc-res err">⚠️ ${escHtml(v.name)} : ${escHtml(v.error)}</p>` : `<p class="vacc-res">✓ ${escHtml(v.name)} : ${v.found} trouvée${v.found > 1 ? 's' : ''}, <b>${v.added} nouvelle${v.added > 1 ? 's' : ''}</b></p>`).join(''); };
    box.innerHTML = `
        <div class="vacc-step">
            <b>Comment ça marche</b>
            <p>Ton PC lit tes comptes avec <b>ta connexion Firefox</b> (personne d'autre, aucun mot de passe dans Handy), toutes les 6 heures. Les nouvelles vidéos arrivent dans 📥 À trier, puis l'IA les analyse et les range.</p>
            <ol><li>Installe <b>Firefox</b> sur ton PC (mozilla.org).</li><li>Dans Firefox, connecte-toi à <b>Instagram</b>, <b>YouTube</b> et/ou <b>TikTok</b>. Laisse-toi connecté.</li><li>Active les comptes ci-dessous, puis « Relire maintenant ».</li></ol>
            <p class="vacc-pc">${pc ? '🟢 Ton PC est allumé : il s’en occupe dans la minute.' : '⚪ Ton PC est éteint : il le fera à son prochain démarrage.'}${last ? ` · dernière lecture ${vaultAgo(last)}` : ''}${asked > last ? ' · ⏳ lecture demandée' : ''}</p>
        </div>
        <div class="vacc-card">
            <label class="vacc-toggle"><input type="checkbox" id="vaccIgOn" ${ig.on ? 'checked' : ''}> <b>📸 Instagram</b> · tes publications <b>Enregistrées</b></label>
            <input id="vaccIgUser" class="qa-input" placeholder="Ton nom d'utilisateur Instagram (ex : handy.stephane)" value="${escAttr(ig.user || '')}" autocomplete="off" autocapitalize="none" spellcheck="false">
            ${line('instagram')}
        </div>
        <div class="vacc-card">
            <label class="vacc-toggle"><input type="checkbox" id="vaccYtOn" ${yt.on ? 'checked' : ''}> <b>▶️ YouTube</b></label>
            <div class="vacc-row"><label><input type="checkbox" id="vaccYtLiked" ${yt.liked !== false ? 'checked' : ''}> Vidéos « J'aime »</label><label><input type="checkbox" id="vaccYtLater" ${yt.later !== false ? 'checked' : ''}> « À regarder plus tard »</label></div>
            ${line('youtube')}
        </div>
        <div class="vacc-card">
            <label class="vacc-toggle"><input type="checkbox" id="vaccTtOn" ${tt.on ? 'checked' : ''}> <b>🎵 TikTok</b> · les vidéos publiées par un compte</label>
            <input id="vaccTtUser" class="qa-input" placeholder="Nom du compte TikTok (le tien ou un créateur que tu suis)" value="${escAttr(tt.user || '')}" autocomplete="off" autocapitalize="none" spellcheck="false">
            <p class="vacc-hint">Tes <b>favoris</b> TikTok ne sont pas lisibles de cette façon : utilise le fichier « Télécharger tes données » plus bas.</p>
            ${line('tiktok')}
        </div>
        <div class="vacc-card">
            <label class="vacc-toggle"><input type="checkbox" id="vaccLsOn" ${ls.on !== false ? 'checked' : ''}> <b>📋 Listes à suivre</b></label>
            <textarea id="vaccLists" class="qa-input" rows="3" placeholder="Une adresse par ligne : playlist YouTube, collection TikTok publique, chaîne…">${escHtml((ls.urls || []).join('\n'))}</textarea>
            ${line('liste')}
        </div>
        <button class="btn-primary vacc-go" onclick="vaultAccSave(true)"><span class="material-icons-outlined">sync</span> Enregistrer et relire maintenant</button>
        <div class="vacc-step vacc-file">
            <b>📦 Importer le fichier de tes données (Instagram, TikTok, YouTube)</b>
            <p><b>Instagram</b> : Paramètres → Espace Comptes → Vos informations → <i>Télécharger vos informations</i> → format JSON → choisis « Enregistrements ». <b>TikTok</b> : Paramètres → Compte → <i>Télécharger vos données</i> → JSON. Décompresse le fichier reçu, puis choisis ici le ou les fichiers (.json, .html, .txt). Je prends tous les liens de vidéos dedans.</p>
            <label class="btn"><span class="material-icons-outlined">upload_file</span> Choisir des fichiers<input type="file" id="vaccFile" accept=".json,.html,.htm,.txt,.csv" multiple hidden onchange="vaultAccImportFiles(this.files)"></label>
            <p class="vacc-res" id="vaccFileRes"></p>
        </div>`;
}
function vaultAccSave(now) {
    const v = id => document.getElementById(id);
    const user = s => String(s || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?(instagram|tiktok)\.com\/@?/i, '').replace(/\/.*$/, '');
    const urls = (v('vaccLists').value || '').replace(/https?:\/\//g, ' $&').split(/[\s,;]+/).map(s => s.trim()).filter(s => /^https?:\/\//.test(s)).slice(0, 30);
    const acc = {
        instagram: { on: v('vaccIgOn').checked, user: user(v('vaccIgUser').value) },
        youtube: { on: v('vaccYtOn').checked, liked: v('vaccYtLiked').checked, later: v('vaccYtLater').checked },
        tiktok: { on: v('vaccTtOn').checked, user: user(v('vaccTtUser').value) },
        lists: { on: v('vaccLsOn').checked, urls }
    };
    if (acc.instagram.on && !acc.instagram.user) { toast('Écris ton nom d’utilisateur Instagram'); v('vaccIgUser').focus(); return; }
    if (acc.tiktok.on && !acc.tiktok.user) { toast('Écris le nom du compte TikTok'); v('vaccTtUser').focus(); return; }
    vaultSet('settings/accounts', acc);
    if (now) vaultSet('settings/accountsRequest', { at: Date.now() });
    if (document.activeElement) document.activeElement.blur();
    toast(now ? '📡 Demande envoyée à ton PC' : 'Enregistré');
    renderVaultAccounts();
}

// ---------- Fichier « Télécharger tes données » ----------
function vaultLinksFromText(t) {
    const out = new Map();
    const add = u => { u = u.replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/["'<>\\,)]+$/, ''); const k = vaultUrlKey(u); if (!out.has(k)) out.set(k, u); };
    // TikTok : les liens du fichier sont du type tiktokv.com/share/video/123… : on garde l'identifiant
    (t.match(/https?:\\?\/\\?\/(?:www\.|m\.|vm\.)?tiktokv?\.com\\?\/(?:(?!https?:)[^\s"'<>])+/gi) || []).forEach(u => { const id = u.match(/video\\?\/(\d{8,})/); if (id) add(`https://www.tiktok.com/@/video/${id[1]}`); });
    (t.match(/https?:\\?\/\\?\/(?:www\.)?instagram\.com\\?\/(?:[\w.]+\\?\/)?(?:p|reels?|tv)\\?\/[\w-]+/gi) || []).forEach(add);
    (t.match(/https?:\\?\/\\?\/(?:www\.|m\.)?(?:youtube\.com\\?\/(?:watch\?v=|shorts\\?\/)|youtu\.be\\?\/)[\w-]{11}/gi) || []).forEach(add);
    return [...out.values()];
}
async function vaultAccImportFiles(files) {
    const res = document.getElementById('vaccFileRes');
    let links = [];
    for (const f of files || []) {
        if (/\.zip$/i.test(f.name)) { toast('Décompresse d’abord le fichier .zip, puis choisis les fichiers qu’il contient'); continue; }
        try { links = links.concat(vaultLinksFromText(await f.text())); } catch (e) {}
    }
    const r = vaultImportLinks(links, 'fichier');
    if (res) res.innerHTML = links.length ? `✓ ${links.length} lien${links.length > 1 ? 's' : ''} trouvé${links.length > 1 ? 's' : ''} : <b>${r.added} nouvelle${r.added > 1 ? 's' : ''} vidéo${r.added > 1 ? 's' : ''}</b> dans 📥 À trier${r.dup ? ` (${r.dup} déjà là)` : ''}.` : '⚠️ Aucun lien de vidéo trouvé dans ce fichier.';
    const inp = document.getElementById('vaccFile'); if (inp) inp.value = '';
    if (r.added) { renderVault(); toast(`📦 ${r.added} vidéos ajoutées : ton PC va les analyser`); }
}
function vaultImportLinks(links, via) {
    const have = new Set(vaultItems().map(it => vaultUrlKey(it.url)));
    let added = 0, dup = 0;
    const t0 = Date.now();
    links.slice(0, 2000).forEach((url, i) => {
        const k = vaultUrlKey(url);
        if (have.has(k)) { dup++; return; }
        have.add(k);
        const yt = vaultYoutubeId(url);
        vaultSet('items/' + vaultNewId(), { url, platform: vaultPlatform(url), title: '', author: '', caption: '', thumb: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '',
            cat: VAULT_INBOX, catBy: 'none', note: '', seen: false, fav: false, createdAt: t0 - i, via });
        added++;
    });
    return { added, dup };
}
