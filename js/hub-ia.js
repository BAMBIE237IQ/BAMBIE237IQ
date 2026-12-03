// ==================== HUB IA ====================
// Onglet relié au « Hub Projets IA » qui tourne sur le PC (D:\Desktop\Hub_Projets_IA, lancer_hub.bat).
// Le Hub autorise ce site à appeler son API (CORS + accès au réseau local de Chrome).
// Rien n'est stocké dans Firebase : tout reste sur le PC.

const HUB_DEFAULT_URL = 'http://127.0.0.1:8765';
const HUB = { online: null, cfg: null, projects: [], docs: null, lastCheck: 0, checking: false, busy: false,
              answer: null, embed: false, poll: 0, err: '' };

function hubUrl() {
    let u = '';
    try { u = localStorage.getItem('hubIaUrl') || ''; } catch (e) {}
    return (u || HUB_DEFAULT_URL).replace(/\/+$/, '');
}
function hubEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function hubFmt(n) { return (n || 0).toLocaleString('fr-FR'); }

function hubFetch(path, opts = {}, ms = 4000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    const o = Object.assign({ signal: ctrl.signal }, opts);
    if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers = { 'Content-Type': 'application/json' }; }
    return fetch(hubUrl() + path, o).then(r => r.json().then(d => {
        if (!r.ok) throw new Error(d.detail || ('Erreur ' + r.status));
        return d;
    })).finally(() => clearTimeout(t));
}

async function hubCheck(manual) {
    if (HUB.checking) return;
    HUB.checking = true;
    hubSetStatus('checking');
    try {
        const [cfg, proj, docs] = await Promise.all([
            hubFetch('/config'),
            hubFetch('/projects'),
            hubFetch('/docs').catch(() => null)
        ]);
        HUB.online = true; HUB.cfg = cfg; HUB.projects = proj.projects || []; HUB.docs = docs; HUB.err = '';
        if (manual) toast('Hub IA connecté');
    } catch (e) {
        HUB.online = false; HUB.err = e && e.name === 'AbortError' ? 'pas de réponse' : (e && e.message) || '';
        if (manual) toast('Hub injoignable');
    }
    HUB.lastCheck = Date.now();
    HUB.checking = false;
    if (S.currentView === 'hub') hubRender();
}

function hubSetStatus(state) {
    const el = document.getElementById('hubStatus');
    if (!el) return;
    el.className = 'hub-status ' + (state === 'checking' ? 'is-wait' : HUB.online ? 'is-on' : 'is-off');
    el.querySelector('b').textContent = state === 'checking' ? 'Vérification…' : HUB.online ? 'Connecté' : 'Hors ligne';
}

function renderHubIA() {
    const link = document.getElementById('hubOpenLink');
    if (link) link.href = hubUrl() + '/';
    hubRender();
    if (!HUB.checking && Date.now() - HUB.lastCheck > 15000) hubCheck(false);
}

function hubIsPhone() { return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && window.innerWidth < 1024; }

function hubRender() {
    const box = document.getElementById('hubIaContent');
    if (!box) return;
    hubSetStatus(HUB.checking && HUB.online == null ? 'checking' : '');
    if (HUB.online == null) { box.innerHTML = '<div class="card hub-card hub-loading"><span class="hub-spin"></span> Recherche du Hub sur ce PC…</div>'; return; }
    box.innerHTML = HUB.online ? hubOnlineHtml() : hubOfflineHtml();
    const q = document.getElementById('hubQ');
    if (q && HUB.draft) q.value = HUB.draft;
}

function hubOfflineHtml() {
    const phone = hubIsPhone();
    return `
    <div class="card hub-card hub-off">
        <div class="hub-off-ico"><span class="material-icons-outlined">${phone ? 'smartphone' : 'computer'}</span></div>
        <div>
            <h3>${phone ? 'Le Hub tourne sur ton PC' : 'Le Hub n’est pas lancé'}</h3>
            ${phone
                ? '<p>Le Hub IA est un outil local : il lit les projets qui sont sur ton ordinateur. Ouvre cet onglet <b>depuis Handy sur ton PC</b> pour poser tes questions et lancer les actions.</p>'
                : `<ol class="hub-steps">
                    <li>Ouvre le dossier <code>D:\\Desktop\\Hub_Projets_IA</code></li>
                    <li>Double-clique sur <b>lancer_hub.bat</b> (une fenêtre noire s’ouvre : laisse-la ouverte)</li>
                    <li>Reviens ici et clique <b>Réessayer</b>. Si Chrome demande « accéder aux appareils du réseau local », clique <b>Autoriser</b>.</li>
                  </ol>`}
            <div class="hub-row">
                <button class="btn-primary" onclick="hubCheck(true)"><span class="material-icons-outlined">refresh</span> Réessayer</button>
                <button class="btn" onclick="hubEditUrl()"><span class="material-icons-outlined">link</span> Adresse : ${hubEsc(hubUrl())}</button>
            </div>
            ${HUB.err ? `<p class="hub-muted">Détail : ${hubEsc(HUB.err)}</p>` : ''}
        </div>
    </div>
    ${hubFeaturesHtml()}`;
}

function hubFeaturesHtml() {
    return `<div class="hub-features">
        <div class="card hub-feat"><span class="material-icons-outlined">psychology</span><b>Assistant qui lit ton code</b><p>Il cherche les 6 extraits utiles dans tes projets et n’envoie que ça à Gemini ou Claude : beaucoup moins de tokens.</p></div>
        <div class="card hub-feat"><span class="material-icons-outlined">smartphone</span><b>Simulateur de téléphones</b><p>iPhone 18 Pro Max, iPhone 15 Pro, Galaxy S24 Ultra, Galaxy S24, iPad, Galaxy Tab S9 et S9 Ultra, avec la souris qui fait le doigt.</p></div>
        <div class="card hub-feat"><span class="material-icons-outlined">description</span><b>Docs_MD</b><p>Tous les README et le code complet de chaque projet, rangés par projet, à copier en un clic.</p></div>
    </div>`;
}

function hubOnlineHtml() {
    const c = HUB.cfg || {}, keys = c.keys || {};
    const provKey = c.provider === 'claude' ? keys.anthropic : keys.gemini;
    const chunks = HUB.projects.reduce((s, p) => s + (p.chunks || 0), 0);
    const nProj = HUB.projects.filter(p => !p.is_self_app).length;
    const nDocs = HUB.docs && HUB.docs.projects ? HUB.docs.projects.length : 0;
    const opts = ['<option value="ALL">Tous les projets</option>'].concat(HUB.projects.map(p =>
        `<option value="${hubEsc(p.name)}"${HUB.target === p.name ? ' selected' : ''}>${p.is_self_app ? 'Le Hub lui-même' : hubEsc(p.name)}${p.chunks ? '' : ' (non indexé)'}</option>`)).join('');
    const ans = HUB.answer;
    return `
    <div class="hub-stats">
        <div class="card hub-stat"><span class="hub-stat-k">Assistant</span><span class="hub-stat-v"><i class="hub-dot ${provKey && provKey.set ? 'on' : 'off'}"></i>${c.provider === 'claude' ? 'Claude' : 'Gemini'}</span><span class="hub-stat-s">${hubEsc(c.model || '')}${provKey && provKey.set ? '' : ' · clé manquante'}</span></div>
        <div class="card hub-stat"><span class="hub-stat-k">Index</span><span class="hub-stat-v">${hubFmt(chunks)}</span><span class="hub-stat-s">blocs · ${nProj} projet(s)</span></div>
        <div class="card hub-stat"><span class="hub-stat-k">Recherche web</span><span class="hub-stat-v"><i class="hub-dot ${c.has_brave_key ? 'on' : 'off'}"></i>Brave</span><span class="hub-stat-s">${c.has_brave_key ? 'prête' : 'clé à ajouter'}</span></div>
        <div class="card hub-stat"><span class="hub-stat-k">Docs_MD</span><span class="hub-stat-v">${nDocs}</span><span class="hub-stat-s">dossier(s) de projet</span></div>
    </div>

    <div class="hub-actions">
        <a class="hub-act" href="${hubUrl()}/" target="_blank" rel="noopener"><span class="material-icons-outlined">open_in_new</span>Ouvrir le Hub</a>
        <a class="hub-act" href="${hubUrl()}/#settings" target="_blank" rel="noopener"><span class="material-icons-outlined">key</span>Clés API</a>
        <a class="hub-act" href="${hubUrl()}/#docs" target="_blank" rel="noopener"><span class="material-icons-outlined">description</span>Docs_MD</a>
        <a class="hub-act" href="${hubUrl()}/#mobile" target="_blank" rel="noopener"><span class="material-icons-outlined">smartphone</span>Simulateur</a>
        <button class="hub-act" onclick="hubAction('index')" ${HUB.busy ? 'disabled' : ''}><span class="material-icons-outlined">sync</span>Ré-indexer</button>
        <button class="hub-act" onclick="hubAction('sync')" ${HUB.busy ? 'disabled' : ''}><span class="material-icons-outlined">content_copy</span>Copier les projets</button>
        <button class="hub-act" onclick="hubAction('open-docs')"><span class="material-icons-outlined">folder_open</span>Dossier Docs_MD</button>
        <button class="hub-act" onclick="hubToggleEmbed()"><span class="material-icons-outlined">${HUB.embed ? 'close' : 'grid_view'}</span>${HUB.embed ? 'Fermer le Hub ici' : 'Afficher le Hub ici'}</button>
    </div>
    <p class="hub-progress" id="hubProgress"${HUB.progress ? '' : ' hidden'}>${hubEsc(HUB.progress || '')}</p>

    ${HUB.embed ? `<div class="card hub-embed"><iframe src="${hubUrl()}/" title="Hub Projets IA" allow="clipboard-write"></iframe></div>` : ''}

    <div class="card hub-ask">
        <div class="hub-ask-head"><span class="material-icons-outlined">smart_toy</span><b>Poser une question sur ton code</b></div>
        <div class="hub-ask-row">
            <select id="hubTarget" onchange="HUB.target=this.value">${opts}</select>
            ${c.has_brave_key ? `<label class="hub-check"><input type="checkbox" id="hubBrave"${HUB.brave ? ' checked' : ''} onchange="HUB.brave=this.checked"> Web</label>` : ''}
        </div>
        <textarea id="hubQ" rows="3" placeholder="Ex. : Où est calculé le CA dans habit-tracker ?" oninput="HUB.draft=this.value" onkeydown="if(event.key==='Enter'&&(event.ctrlKey||event.metaKey))hubAsk()"></textarea>
        <div class="hub-row">
            <button class="btn-primary" onclick="hubAsk()" ${HUB.busy ? 'disabled' : ''}><span class="material-icons-outlined">send</span> ${HUB.asking ? 'Réflexion…' : 'Demander'}</button>
            <span class="hub-muted">Ctrl+Entrée pour envoyer · seuls les extraits utiles partent vers l’IA</span>
        </div>
        ${ans ? hubAnswerHtml(ans) : ''}
    </div>

    <div class="hub-proj-head"><b>Projets indexés</b><span class="hub-muted">clic = poser une question sur ce projet</span></div>
    <div class="hub-projects">
        ${HUB.projects.map(p => `<button class="card hub-proj" data-p="${hubEsc(p.name)}" onclick="hubPickProject(this.dataset.p)">
            <span class="material-icons-outlined">${p.is_self_app ? 'smart_toy' : 'folder'}</span>
            <span class="hub-proj-name">${p.is_self_app ? 'Le Hub lui-même' : hubEsc(p.name)}</span>
            <span class="hub-proj-meta">${p.chunks ? hubFmt(p.chunks) + ' blocs' : 'non indexé'}</span>
        </button>`).join('')}
    </div>`;
}

// Mise en forme simple de la réponse (titres, gras, code, listes)
function hubMd(text) {
    const parts = String(text || '').split(/```(\w*)\n?([\s\S]*?)```/g);
    let html = '';
    for (let i = 0; i < parts.length; i += 3) {
        html += hubEsc(parts[i])
            .replace(/^### (.*)$/gm, '<h5>$1</h5>').replace(/^## (.*)$/gm, '<h4>$1</h4>').replace(/^# (.*)$/gm, '<h4>$1</h4>')
            .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<code>$1</code>')
            .replace(/^\s*[-*] (.*)$/gm, '• $1')
            .replace(/\n/g, '<br>');
        if (parts[i + 2] != null) {
            const id = 'hubCode' + i;
            html += `<div class="hub-code"><button class="hub-copy" onclick="hubCopyCode('${id}',this)">Copier</button><pre><code id="${id}">${hubEsc(parts[i + 2])}</code></pre></div>`;
        }
    }
    return html;
}
function hubCopyCode(id, btn) {
    const el = document.getElementById(id);
    if (!el) return;
    navigator.clipboard.writeText(el.textContent).then(() => { btn.textContent = 'Copié ✓'; setTimeout(() => { btn.textContent = 'Copier'; }, 1400); });
}

function hubAnswerHtml(a) {
    if (a.loading) return '<div class="hub-answer"><span class="hub-spin"></span> Le Hub cherche dans ton code…</div>';
    const t = a.tokens || {};
    return `<div class="hub-answer${a.error ? ' err' : ''}">
        <div class="hub-answer-q">${hubEsc(a.question)}</div>
        <div class="hub-answer-txt">${hubMd(a.answer)}</div>
        ${(a.sources || []).length ? `<div class="hub-src"><span>Fichiers lus</span>${a.sources.map((s, i) => `<i title="${hubEsc(s.project + '/' + s.file_path + ':' + s.start_line)}">[${i + 1}] ${hubEsc(s.is_self_app ? 'Hub' : s.project)}/${hubEsc(s.file_path)}</i>`).join('')}</div>` : ''}
        ${(a.web_links || []).length ? `<div class="hub-src"><span>Web</span>${a.web_links.filter(w => /^https?:\/\//i.test(w.url || '')).map(w => `<a href="${hubEsc(w.url)}" target="_blank" rel="noopener">${hubEsc(w.title || w.url)}</a>`).join('')}</div>` : ''}
        <div class="hub-tokens">↑ ${hubFmt(t.input)} envoyés · ↓ ${hubFmt(t.output)} reçus · total ${hubFmt(t.total)}${t.model ? ' · ' + hubEsc(t.model) : ''}</div>
    </div>`;
}

async function hubAsk() {
    const q = (document.getElementById('hubQ') || {}).value || '';
    if (!q.trim() || HUB.busy) return;
    const sel = document.getElementById('hubTarget');
    HUB.target = sel ? sel.value : 'ALL';
    HUB.busy = true; HUB.asking = true; HUB.draft = q;
    HUB.answer = { loading: true };
    hubRender();
    try {
        const d = await hubFetch('/ask', { method: 'POST', body: { question: q.trim(), project_filter: HUB.target, use_brave_search: !!HUB.brave, history: HUB.history || [] } }, 120000);
        HUB.answer = Object.assign({ question: q.trim() }, d);
        if (!d.error) {
            HUB.history = (HUB.history || []).concat({ role: 'user', content: q.trim() }, { role: 'assistant', content: d.answer }).slice(-4);
            HUB.draft = '';
        }
    } catch (e) {
        HUB.answer = { question: q.trim(), answer: 'Erreur : ' + (e.name === 'AbortError' ? 'le Hub a mis trop de temps à répondre.' : e.message), error: true };
    }
    HUB.busy = false; HUB.asking = false;
    hubRender();
}

function hubPickProject(name) {
    HUB.target = name;
    hubRender();
    const q = document.getElementById('hubQ');
    if (q) { q.focus(); q.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
}

function hubToggleEmbed() { HUB.embed = !HUB.embed; hubRender(); }

function hubEditUrl() {
    const u = prompt('Adresse du Hub sur ce PC (par défaut ' + HUB_DEFAULT_URL + ')', hubUrl());
    if (u == null) return;
    try { localStorage.setItem('hubIaUrl', u.trim()); } catch (e) {}
    HUB.online = null; hubCheck(true);
}

async function hubAction(kind) {
    try {
        if (kind === 'open-docs') { await hubFetch('/open', { method: 'POST', body: { target: 'docs' } }); toast('Dossier Docs_MD ouvert sur le PC'); return; }
        if (kind === 'sync' && !confirm('Recopier tous les projets dans le Hub (projets/ et Docs_MD/) ?')) return;
        await hubFetch(kind === 'index' ? '/index' : '/sync', { method: 'POST', body: {} });
        HUB.busy = true;
        HUB.progress = kind === 'index' ? 'Indexation lancée…' : 'Copie des projets lancée…';
        hubRender();
        hubPoll(kind);
    } catch (e) { toast('Hub : ' + e.message); }
}

function hubPoll(kind) {
    clearTimeout(HUB.poll);
    hubFetch(kind === 'index' ? '/index/status' : '/sync/status').then(s => {
        const p = document.getElementById('hubProgress');
        if (s.running) {
            HUB.progress = kind === 'index'
                ? `Indexation ${s.current_project ? '· ' + s.current_project + ' ' : ''}· ${s.files_done || 0}/${s.files_total || 0} fichiers`
                : 'Copie des projets… ' + (((s.lines || []).filter(l => l.startsWith('[OK]')).pop() || '').replace('[OK]', '').trim().split(/\s{2,}/)[0] || '');
            if (p) { p.hidden = false; p.textContent = HUB.progress; }
            HUB.poll = setTimeout(() => hubPoll(kind), 1200);
            return;
        }
        HUB.busy = false; HUB.progress = '';
        toast(kind === 'index' ? (s.error ? 'Indexation échouée' : 'Index à jour') : (s.returncode === 0 ? 'Projets copiés. Pense à ré-indexer.' : 'La copie a échoué'));
        hubCheck(false);
    }).catch(() => { HUB.poll = setTimeout(() => hubPoll(kind), 2500); });
}
