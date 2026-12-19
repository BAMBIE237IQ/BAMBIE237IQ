// ==================== REELS VAULT : ASSISTANT, SÉLECTION, FICHES, IDÉES ====================
// - Sélection de plusieurs vidéos -> l'assistant (Gemini, tes clés) combine tes directives avec ce que
//   disent les vidéos : plan, document, tâches. Export PDF / texte, ajout au Journal de bord, aux Notes.
// - Fiche pratique de chaque vidéo : l'idée, les étapes, les outils cités, case « À essayer ».
// - « 💡 Idées » : les vidéos qui parlent de la même idée, regroupées par l'IA.
// Les conversations sont gardées dans reelsVault/assist (on peut les reprendre).

let vaultSel = null;                       // Set des vidéos choisies, ou null hors mode sélection
const ASST = { cid: null, ids: [], messages: [], title: '', busy: false };

// ---------- Sélection ----------
function vaultCardClick(id) {
    if (!vaultSel) { openVaultSheet(id); return; }
    vaultSel.has(id) ? vaultSel.delete(id) : vaultSel.add(id);
    document.querySelectorAll(`[data-id="${id}"]`).forEach(el => el.classList.toggle('sel', vaultSel.has(id)));
    renderVaultSelBar();
}
function vaultSelToggle(force) {
    vaultSel = (force === false || (force === undefined && vaultSel)) ? null : (vaultSel || new Set());
    if (vaultSel && vaultInline) closeVaultSheet();
    document.getElementById('vaultView')?.classList.toggle('selecting', !!vaultSel);
    const b = document.getElementById('vaultSelBtn'); if (b) b.classList.toggle('on', !!vaultSel);
    renderVaultGrid(); renderVaultSelBar();
    if (vaultSel) toast('Touche les vidéos à donner à l’assistant');
}
function vaultSelAllVisible() {
    if (!vaultSel) return;
    document.querySelectorAll('#vaultGrid [data-id]').forEach(el => vaultSel.add(el.dataset.id));
    renderVaultGrid(); renderVaultSelBar();
}
function renderVaultSelBar() {
    let bar = document.getElementById('vaultSelBar');
    if (!vaultSel) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'vaultSelBar'; bar.className = 'vault-selbar'; document.body.appendChild(bar); }
    const n = vaultSel.size;
    bar.innerHTML = `<b>${n} vidéo${n > 1 ? 's' : ''}</b>
        <button class="btn" onclick="vaultSelAllVisible()">Tout ce qui est affiché</button>
        <button class="btn-primary" onclick="vaultAsstOpen([...vaultSel]);vaultSelToggle(false)"${n ? '' : ' disabled'}><span class="material-icons-outlined">psychology</span> Assistant</button>
        <button class="icon-btn" onclick="vaultSelToggle(false)" aria-label="Annuler la sélection"><span class="material-icons-outlined">close</span></button>`;
}

// ---------- Fiche pratique ----------
function vaultFicheHtml(it, id) {
    const f = it.fiche || {};
    const has = f.idea || (f.steps || []).length || (f.tools || []).length;
    return `<div class="vs-fiche">
        ${f.idea ? `<p class="vs-idea">💡 <b>${escHtml(f.idea)}</b></p>` : ''}
        ${(f.steps || []).length ? `<div class="vs-sublabel">Étapes</div><ol class="vs-steps">${f.steps.map(s => `<li>${escHtml(s)}</li>`).join('')}</ol>` : ''}
        ${(f.tools || []).length ? `<div class="vs-sublabel">Outils et liens cités</div><div class="vs-kw">${f.tools.map(t => /^https?:\/\//.test(t) ? `<a href="${escAttr(t)}" target="_blank" rel="noopener">${escHtml(t)}</a>` : `<button data-kw="${escAttr(t)}" onclick="vaultSearchFor(this.dataset.kw)">${escHtml(t)}</button>`).join('')}</div>` : ''}
        <div class="vs-fiche-row">
            <button class="btn" onclick="vaultCopyFiche('${id}')"><span class="material-icons-outlined">content_copy</span> Copier le résumé</button>
            <label class="vs-todo"><input type="checkbox" ${it.todo ? 'checked' : ''} onchange="vaultToggleTodo('${id}', this.checked)"> ✅ À essayer</label>
            ${has ? '' : '<small class="vs-ai-muted">Fiche pas encore complétée : bouton « 🧩 Compléter les fiches » dans Analyse IA.</small>'}
        </div>
    </div>`;
}
// ---------- Résumé texte à copier (idée, étapes à implémenter, outils) ----------
function vaultFicheText(it) {
    const ai = it.ai || {}, f = it.fiche || {};
    const L = [`# ${vaultTitle(it)}`];
    L.push(`Source : ${it.url || ''}${it.author ? ' (@' + it.author + ')' : ''}`);
    const cats = typeof vaultItemCats === 'function' ? vaultItemCats(it).map(vaultCatName).join(', ') : '';
    if (cats) L.push(`Catégories : ${cats}`);
    if (it.createdAt) L.push(`Ajoutée le : ${new Date(it.createdAt).toLocaleDateString('fr-FR')}`);
    if (ai.summary) L.push('', 'Résumé :', ai.summary);
    if (f.idea) L.push('', `Idée à retenir : ${f.idea}`);
    if ((f.steps || []).length) L.push('', 'À implémenter, étape par étape :', ...f.steps.map((s, i) => `${i + 1}. ${s}`));
    if ((f.tools || []).length) L.push('', 'Outils et liens cités :', ...f.tools.map(t => `- ${t}`));
    if ((ai.keywords || []).length) L.push('', 'Mots-clés : ' + ai.keywords.join(', '));
    return L.join('\n');
}
function vaultCopyToClipboard(text, okMsg) {
    const done = () => { if (typeof toast === 'function') toast(okMsg || 'Copié'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => vaultCopyFallback(text, done));
    else vaultCopyFallback(text, done);
}
function vaultCopyFallback(text, done) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { if (typeof toast === 'function') toast('Copie impossible'); }
    ta.remove();
}
function vaultCopyFiche(id) { const it = VAULT.items[id]; if (it) vaultCopyToClipboard(vaultFicheText({ id, ...it }), 'Résumé copié'); }
function vaultCopyList() {
    const list = vaultFiltered();
    const head = vaultFilter === 'recent' ? 'Vidéos ajoutées, du plus récent au plus ancien' : 'Vidéos à essayer';
    vaultCopyToClipboard(`${head} (${list.length})\n\n` + list.map(it => vaultFicheText(it)).join('\n\n----------------------------------------\n\n'), `${list.length} résumé${list.length > 1 ? 's' : ''} copié${list.length > 1 ? 's' : ''}`);
}
async function vaultRetryAll() {
    try { const r = await vaultApi('retry-all'); if (typeof toast === 'function') toast(r.requeued ? `${r.requeued} vidéo(s) remise(s) en file : le PC les reprend` : 'Aucun échec passager à réessayer'); renderVault(); }
    catch (e) { if (typeof toast === 'function') toast('Impossible pour l\'instant : ' + (e.message || e)); }
}
function vaultToggleTodo(id, on) { vaultSet(`items/${id}/todo`, on ? Date.now() : null); renderVault(); }

// ---------- Idées : les vidéos qui parlent de la même chose ----------
let vaultIdeasBusy = false;
function renderVaultIdeas(box) {
    const ideas = VAULT.ideas || {}, groups = (ideas.groups || []).map(g => ({ ...g, ids: (g.ids || []).filter(id => VAULT.items[id]) })).filter(g => g.ids.length >= 2);
    const head = `<div class="vault-cathead">
        <button class="btn" onclick="vaultBack()"><span class="material-icons-outlined">arrow_back</span> Retour</button>
        <span class="vault-cathead-name"><b>💡 Idées</b><small>${groups.length}</small></span>
        <button class="btn" onclick="vaultIdeasRefresh()"${vaultIdeasBusy ? ' disabled' : ''}><span class="material-icons-outlined">${vaultIdeasBusy ? 'hourglass_empty' : 'refresh'}</span> ${vaultIdeasBusy ? 'Regroupement…' : groups.length ? 'Regrouper à nouveau' : 'Regrouper mes vidéos'}</button>
    </div>
    <p class="vault-listintro">L’IA met ensemble les vidéos qui parlent de la même idée ou du même projet${ideas.at ? ` (fait ${vaultAgo(ideas.at)})` : ''}. Touche « Assistant » pour en faire un plan.</p>`;
    if (!groups.length) { box.innerHTML = head + `<div class="vault-empty card"><span class="vault-empty-ico">💡</span><strong>${vaultIdeasBusy ? 'Je regroupe tes vidéos…' : 'Pas encore de regroupement'}</strong><p>Touche « Regrouper mes vidéos » : une seule demande à Gemini.</p></div>`; return; }
    box.innerHTML = head + groups.map((g, i) => `<section class="vault-group vault-idea">
        <header><div class="vault-idea-title"><b>${escHtml(g.name)}</b><small>${g.ids.length} vidéos</small>${g.summary ? `<p>${escHtml(g.summary)}</p>` : ''}</div>
            <button class="btn-primary" onclick="vaultAsstIdea(${i})"><span class="material-icons-outlined">psychology</span> Assistant</button></header>
        <div class="vault-row">${g.ids.map(id => vaultCardHtml({ id, ...VAULT.items[id] }, true)).join('')}</div>
    </section>`).join('');
}
async function vaultIdeasRefresh() {
    if (vaultIdeasBusy) return;
    if (!vaultHasKey()) { openVaultAi(); return; }
    vaultIdeasBusy = true; renderVaultGrid();
    try { const r = await vaultApi('ideas'); VAULT.ideas = { at: Date.now(), groups: r.groups || [] }; toast(`💡 ${(r.groups || []).length} idées trouvées`); }
    catch (e) { toast(e.message); }
    finally { vaultIdeasBusy = false; renderVault(); }
}
function vaultAsstIdea(i) {
    const g = ((VAULT.ideas || {}).groups || [])[i]; if (!g) return;
    vaultAsstOpen(g.ids.filter(id => VAULT.items[id]), `Ces vidéos parlent de « ${g.name} ». Fais-moi une synthèse de ce qu'elles apprennent, puis un plan d'action concret pour mettre cette idée en pratique, avec les tâches.`);
}
function vaultAsstCategory(slug) {
    const ids = vaultItems().filter(it => vaultInCat(it, slug)).map(it => it.id);
    vaultAsstOpen(ids, `Résume ce que m'apprennent les vidéos de la catégorie « ${vaultCatName(slug)} », regroupé par idées, avec les outils et conseils clés de chaque vidéo.`);
}

// ---------- Mini Markdown -> HTML (titres, listes, gras, liens, références [id]) ----------
function vaultMd(md) {
    const inline = s => escHtml(s)
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/\[(v[a-z0-9]{4,})\]/gi, (m, id) => VAULT.items[id] ? `<button class="va-ref" onclick="vaultAsstRef('${id}')" title="${escAttr(vaultTitle({ id, ...VAULT.items[id] }))}">🎬 ${escHtml(vaultTitle({ id, ...VAULT.items[id] }).slice(0, 28))}</button>` : m);
    const out = []; let list = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    String(md || '').replace(/\r/g, '').split('\n').forEach(line => {
        const l = line.trimEnd();
        let m;
        if (!l.trim()) { close(); return; }
        if ((m = l.match(/^(#{1,4})\s+(.*)/))) { close(); const n = Math.min(4, m[1].length + 1); out.push(`<h${n}>${inline(m[2])}</h${n}>`); return; }
        if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); list = 'ul'; out.push('<ul>'); } out.push(`<li>${inline(m[1])}</li>`); return; }
        if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); list = 'ol'; out.push('<ol>'); } out.push(`<li>${inline(m[1])}</li>`); return; }
        close(); out.push(`<p>${inline(l)}</p>`);
    });
    close();
    return out.join('');
}
function vaultAsstRef(id) { vaultAsstClose(); openVaultSheet(id); }

// ---------- Fenêtre de l'assistant ----------
function vaultAsstEnsure() {
    let ov = document.getElementById('vaultAsstOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'vaultAsstOverlay'; ov.className = 'vasst-overlay';
    ov.innerHTML = `<div class="vasst" role="dialog" aria-label="Assistant Reels Vault">
        <header class="vasst-head">
            <span class="material-icons-outlined">psychology</span><b id="vasstTitle">Assistant</b>
            <button class="btn" onclick="vaultAsstHistory()" title="Conversations enregistrées"><span class="material-icons-outlined">history</span><span class="vasst-hide-sm">Mes plans</span></button>
            <button class="btn" onclick="vaultAsstNew()" title="Nouvelle conversation"><span class="material-icons-outlined">add</span><span class="vasst-hide-sm">Nouveau</span></button>
            <button class="icon-btn" onclick="vaultAsstClose()" aria-label="Fermer"><span class="material-icons-outlined">close</span></button>
        </header>
        <div class="vasst-refs" id="vasstRefs"></div>
        <div class="vasst-msgs" id="vasstMsgs"></div>
        <div class="vasst-quick" id="vasstQuick"></div>
        <div class="vasst-compose">
            <textarea id="vasstInput" rows="2" placeholder="Tes directives : ce que tu veux en faire (ex : un plan pour lancer ça au Cameroun avec 50 000 FCFA)…" onkeydown="if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();vaultAsstSend()}"></textarea>
            <button class="btn-primary" id="vasstSend" onclick="vaultAsstSend()" aria-label="Envoyer"><span class="material-icons-outlined">send</span></button>
        </div>
    </div>`;
    ov.addEventListener('click', e => { if (e.target === ov) vaultAsstClose(); });
    document.body.appendChild(ov);
    if (typeof ESC_CLOSERS === 'object') ESC_CLOSERS.vaultAsstOverlay = 'vaultAsstClose';
    return ov;
}
function vaultAsstOpen(ids, preset) {
    const ov = vaultAsstEnsure();
    if (ids || !ASST.cid) Object.assign(ASST, { cid: null, ids: (ids || []).filter(id => VAULT.items[id]), messages: [], title: '' });
    ov.classList.add('active');
    document.body.classList.add('vasst-open');
    renderVaultAsst();
    const inp = document.getElementById('vasstInput');
    if (preset) { inp.value = preset; }
    setTimeout(() => inp.focus(), 80);
}
function vaultAsstClose() {
    const ov = document.getElementById('vaultAsstOverlay');
    if (ov) ov.classList.remove('active');
    document.body.classList.remove('vasst-open');
}
function vaultAsstNew() { Object.assign(ASST, { cid: null, ids: [], messages: [], title: '' }); renderVaultAsst(); }
function vaultAsstRemoveRef(id) { ASST.ids = ASST.ids.filter(x => x !== id); vaultAsstSave(); renderVaultAsst(); }
function vaultAsstAddRefs() { vaultAsstClose(); vaultSel = new Set(ASST.ids); vaultSelToggle(true); toast('Choisis les vidéos, puis touche « Assistant »'); }

function renderVaultAsst() {
    document.getElementById('vasstTitle').textContent = ASST.title || 'Assistant';
    const refs = ASST.ids.map(id => { const it = VAULT.items[id]; return it ? `<span class="vasst-ref"><button onclick="vaultAsstRef('${id}')">🎬 ${escHtml(vaultTitle({ id, ...it }).slice(0, 34))}</button><button class="x" onclick="vaultAsstRemoveRef('${id}')" aria-label="Retirer">×</button></span>` : ''; }).join('');
    document.getElementById('vasstRefs').innerHTML = `<span class="vasst-refs-label">${ASST.ids.length ? `${ASST.ids.length} vidéo${ASST.ids.length > 1 ? 's' : ''} :` : 'Aucune vidéo choisie :'}</span>${refs}<button class="vasst-addref" onclick="vaultAsstAddRefs()">＋ Choisir des vidéos</button>`;
    const box = document.getElementById('vasstMsgs');
    box.innerHTML = ASST.messages.length ? ASST.messages.map((m, i) => m.role === 'user'
        ? `<div class="vasst-msg me">${escHtml(m.text).replace(/\n/g, '<br>')}</div>`
        : `<div class="vasst-msg ai"><div class="vasst-doc">${vaultMd(m.text)}</div>
            ${(m.tasks || []).length ? `<div class="vasst-tasks"><div class="vs-sublabel">Tâches proposées</div>${m.tasks.map((t, j) => `<label><input type="checkbox" checked data-t="${j}"> <span><b>${escHtml(t.title)}</b>${t.detail ? `<small>${escHtml(t.detail)}</small>` : ''}</span></label>`).join('')}</div>` : ''}
            <div class="vasst-actions">
                <button class="btn" onclick="vaultAsstPdf(${i})"><span class="material-icons-outlined">picture_as_pdf</span> PDF</button>
                <button class="btn" onclick="vaultAsstTxt(${i})"><span class="material-icons-outlined">description</span> Texte</button>
                <button class="btn" onclick="vaultAsstCopy(${i})"><span class="material-icons-outlined">content_copy</span> Copier</button>
                <button class="btn" onclick="vaultAsstNote(${i})"><span class="material-icons-outlined">sticky_note_2</span> Notes</button>
                ${(m.tasks || []).length ? `<button class="btn-primary" onclick="vaultAsstTasks(${i}, this)"><span class="material-icons-outlined">add_task</span> Ajouter les tâches</button>` : ''}
            </div></div>`).join('')
        + (ASST.busy ? '<div class="vasst-msg ai wait">🧠 Je lis tes vidéos et je prépare la réponse… (jusqu’à une minute)</div>' : '')
        : `<div class="vasst-empty"><b>Dis-moi ce que tu veux faire de ${ASST.ids.length ? 'ces vidéos' : 'tes vidéos'}.</b>
            <p>Je lis ce qui est dit dans chaque vidéo, j’ajoute tes directives, et je te rends un plan, un document ou une liste de tâches, avec les références des vidéos. Tu peux ensuite me demander de corriger, puis l’exporter en PDF.</p></div>`;
    box.scrollTop = box.scrollHeight;
    const quick = ASST.messages.length
        ? ['Fais-en un document propre à exporter', 'Découpe en tâches de 30 min', 'Plus court', 'Ajoute un budget et un calendrier']
        : ['Plan d’action concret', 'Liste de tâches', 'Résumé de ce que disent ces vidéos', 'Idées de business à tirer de ces vidéos'];
    document.getElementById('vasstQuick').innerHTML = quick.map(q => `<button onclick="vaultAsstQuick(this.textContent)">${q}</button>`).join('');
    const send = document.getElementById('vasstSend'); if (send) send.disabled = ASST.busy;
}
function vaultAsstQuick(q) { const i = document.getElementById('vasstInput'); i.value = i.value.trim() ? i.value.trim() + '\n' + q : q; i.focus(); }

async function vaultAsstSend() {
    if (ASST.busy) return;
    const inp = document.getElementById('vasstInput');
    const text = (inp.value || '').trim();
    if (!text) { inp.focus(); return; }
    if (!vaultHasKey()) { vaultAsstClose(); openVaultAi(); toast('Ajoute ta clé Gemini pour utiliser l’assistant'); return; }
    ASST.messages.push({ role: 'user', text, at: Date.now() });
    inp.value = '';
    ASST.busy = true; renderVaultAsst();
    try {
        const r = await vaultApi('assist', { ids: ASST.ids, messages: ASST.messages.map(m => ({ role: m.role, text: m.text })) });
        ASST.messages.push({ role: 'ai', text: r.reply || 'Pas de réponse.', tasks: r.tasks || [], at: Date.now() });
        if (!ASST.title && r.title) ASST.title = r.title;
        vaultAsstSave();
    } catch (e) {
        ASST.messages.pop(); inp.value = text;
        toast(e.message);
    } finally { ASST.busy = false; renderVaultAsst(); }
}
function vaultAsstSave() {
    if (!ASST.messages.length) return;
    if (!ASST.cid) ASST.cid = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    vaultSet(`assist/${ASST.cid}`, { title: ASST.title || ASST.messages[0].text.slice(0, 60), ids: ASST.ids, messages: ASST.messages, at: Date.now() });
}
function vaultAsstHistory() {
    const list = Object.entries(VAULT.assist || {}).filter(([, c]) => c && c.messages).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
    const box = document.getElementById('vasstMsgs');
    box.innerHTML = `<div class="vasst-hist"><div class="vs-sublabel">Mes plans enregistrés (${list.length})</div>${list.length ? list.map(([cid, c]) => `<div class="vasst-hist-row">
        <button onclick="vaultAsstLoad('${cid}')"><b>${escHtml(c.title || 'Sans titre')}</b><small>${(c.ids || []).length} vidéo${(c.ids || []).length > 1 ? 's' : ''} · ${vaultAgo(c.at)}</small></button>
        <button class="icon-btn" onclick="vaultAsstDelete('${cid}')" aria-label="Supprimer"><span class="material-icons-outlined">delete</span></button></div>`).join('') : '<p class="vs-ai-muted">Rien pour l’instant.</p>'}</div>`;
}
function vaultAsstLoad(cid) {
    const c = (VAULT.assist || {})[cid]; if (!c) return;
    Object.assign(ASST, { cid, ids: (c.ids || []).filter(id => VAULT.items[id]), messages: Array.isArray(c.messages) ? c.messages : Object.values(c.messages || {}), title: c.title || '' });
    renderVaultAsst();
}
function vaultAsstDelete(cid) {
    if (!confirm('Supprimer cette conversation ?')) return;
    vaultSet(`assist/${cid}`, null);
    if (ASST.cid === cid) vaultAsstNew();
    vaultAsstHistory();
}

// ---------- Exports ----------
function vaultAsstDocText(i) {
    const m = ASST.messages[i]; if (!m) return '';
    const refs = ASST.ids.map(id => VAULT.items[id] ? `- ${vaultTitle({ id, ...VAULT.items[id] })} — ${VAULT.items[id].url}` : '').filter(Boolean);
    let t = m.text.replace(/\[(v[a-z0-9]{4,})\]/gi, (x, id) => VAULT.items[id] ? `[${vaultTitle({ id, ...VAULT.items[id] }).slice(0, 40)}]` : x);
    if ((m.tasks || []).length) t += '\n\n## Tâches\n' + m.tasks.map(k => `- [ ] ${k.title}${k.detail ? ' — ' + k.detail : ''}`).join('\n');
    if (refs.length) t += '\n\n## Vidéos de référence\n' + refs.join('\n');
    return `# ${ASST.title || 'Plan'}\n\n${t}\n`;
}
function vaultAsstFileName(ext) { return (ASST.title || 'plan-reels-vault').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 50).toLowerCase() + '.' + ext; }
function vaultAsstTxt(i) {
    const blob = new Blob([vaultAsstDocText(i)], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = vaultAsstFileName('txt');
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Fichier texte téléchargé');
}
function vaultAsstCopy(i) {
    const t = vaultAsstDocText(i);
    navigator.clipboard ? navigator.clipboard.writeText(t).then(() => toast('Texte copié')) : prompt('Copie :', t);
}
function vaultAsstPdf(i) {
    const m = ASST.messages[i]; if (!m) return;
    const refs = ASST.ids.filter(id => VAULT.items[id]).map(id => { const it = VAULT.items[id]; return `<li>${it.thumb ? `<img src="${escAttr(it.thumb)}" referrerpolicy="no-referrer" alt="">` : ''}<span><b>${escHtml(vaultTitle({ id, ...it }))}</b><br><a href="${escAttr(it.url)}">${escHtml(it.url)}</a></span></li>`; }).join('');
    const body = vaultMd(m.text).replace(/<button class="va-ref"[^>]*>(.*?)<\/button>/g, '<span class="ref">$1</span>');
    const tasks = (m.tasks || []).length ? `<h2>Tâches</h2><ul class="tasks">${m.tasks.map(t => `<li>☐ <b>${escHtml(t.title)}</b>${t.detail ? ` — ${escHtml(t.detail)}` : ''}</li>`).join('')}</ul>` : '';
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${escHtml(ASST.title || 'Plan')}</title><style>
        @page { margin: 16mm; } body { font: 14px/1.55 -apple-system, Segoe UI, Roboto, Arial, sans-serif; color: #15151a; max-width: 760px; margin: 24px auto; padding: 0 16px; }
        h1 { font-size: 24px; margin: 0 0 4px; } .meta { color: #777; font-size: 12px; margin-bottom: 18px; border-bottom: 2px solid #e5484d; padding-bottom: 10px; }
        h2 { font-size: 18px; margin: 22px 0 8px; color: #b3262c; } h3, h4 { font-size: 15.5px; margin: 16px 0 6px; } li { margin: 3px 0; }
        .ref { background: #f1f1f4; border-radius: 6px; padding: 1px 6px; font-size: 12px; white-space: nowrap; } a { color: #2b59c3; word-break: break-all; }
        ul.tasks { list-style: none; padding-left: 0; } ul.refs { list-style: none; padding: 0; } ul.refs li { display: flex; gap: 10px; align-items: center; margin: 8px 0; break-inside: avoid; }
        ul.refs img { width: 44px; height: 60px; object-fit: cover; border-radius: 6px; } .print { position: fixed; top: 10px; right: 10px; padding: 10px 16px; border: 0; border-radius: 999px; background: #e5484d; color: #fff; font-weight: 700; }
        @media print { .print { display: none; } }
    </style></head><body><button class="print" onclick="print()">Enregistrer en PDF</button>
    <h1>${escHtml(ASST.title || 'Plan')}</h1><div class="meta">Handy · Reels Vault · ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} · ${ASST.ids.length} vidéo${ASST.ids.length > 1 ? 's' : ''} de référence</div>
    ${body}${tasks}${refs ? `<h2>Vidéos de référence</h2><ul class="refs">${refs}</ul>` : ''}
    <script>setTimeout(() => print(), 600)<\/script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) {   // fenêtre bloquée : on télécharge la page, à ouvrir puis imprimer en PDF
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = vaultAsstFileName('html'); a.click();
        toast('Page téléchargée : ouvre-la puis « Imprimer → Enregistrer en PDF »'); return;
    }
    w.document.open(); w.document.write(html); w.document.close();
    toast('Choisis « Enregistrer en PDF » dans la fenêtre d’impression');
}
function vaultAsstNote(i) {
    const m = ASST.messages[i]; if (!m || typeof NB !== 'object') { toast('Notes indisponibles'); return; }
    const id = nbId('n'), now = Date.now();
    const html = `<h2>${escHtml(ASST.title || 'Plan')}</h2>` + vaultMd(m.text).replace(/<button class="va-ref"[^>]*>(.*?)<\/button>/g, '<i>$1</i>')
        + ((m.tasks || []).length ? '<h3>Tâches</h3><ul>' + m.tasks.map(t => `<li>${escHtml(t.title)}</li>`).join('') + '</ul>' : '')
        + (ASST.ids.length ? '<h3>Vidéos</h3><ul>' + ASST.ids.filter(x => VAULT.items[x]).map(x => `<li><a href="${escAttr(VAULT.items[x].url)}">${escHtml(vaultTitle({ id: x, ...VAULT.items[x] }))}</a></li>`).join('') + '</ul>' : '');
    const tmp = document.createElement('div'); tmp.innerHTML = html;
    const book = typeof nbSectionBook === 'function' ? nbSectionBook('vault', true) : '';
    NB.notes[id] = { title: ASST.title || 'Plan Reels Vault', html, text: tmp.textContent.slice(0, 5000), book: book || '', tags: ['reels-vault'], color: 'violet', pinned: false, trashed: 0, createdAt: now, updatedAt: now };
    nbTouch('notes', id);
    toast('📒 Enregistré dans Notes');
}
function vaultAsstTasks(i, btn) {
    const m = ASST.messages[i]; if (!m) return;
    const box = btn.closest('.vasst-msg');
    const picked = [...box.querySelectorAll('.vasst-tasks input[type=checkbox]')].filter(c => c.checked).map(c => m.tasks[+c.dataset.t]).filter(Boolean);
    if (!picked.length) { toast('Coche au moins une tâche'); return; }
    const d = localDateStr(new Date());
    if (!S.journal) S.journal = {};
    if (!S.journal[d]) S.journal[d] = [];
    picked.forEach(t => S.journal[d].push({ text: `🎬 ${t.title}${t.detail ? ' — ' + t.detail.replace(/\[(v[a-z0-9]{4,})\]/gi, '') : ''}`.trim().slice(0, 300), done: false }));
    save(); if (typeof renderAll === 'function') renderAll();
    toast(`✅ ${picked.length} tâche${picked.length > 1 ? 's ajoutées' : ' ajoutée'} au Journal de bord (aujourd’hui)`);
}

// Échap ferme l'assistant (avant tout le reste)
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const ov = document.getElementById('vaultAsstOverlay');
    if (ov && ov.classList.contains('active')) { e.stopImmediatePropagation(); e.preventDefault(); vaultAsstClose(); }
    else if (vaultSel) { e.stopImmediatePropagation(); vaultSelToggle(false); }
}, true);
