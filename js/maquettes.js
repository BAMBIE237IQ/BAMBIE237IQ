// ==================== MAQUETTES ====================
// Le « Figma maison » : un outil à part (dossier maquettes/), affiché dans cet onglet.
// Il vit dans un cadre séparé pour deux raisons : ses raccourcis (Ctrl Z, Suppr…) ne touchent jamais aux données
// de Handy, et son code ne se mélange pas au reste. Il se sert de la connexion Google déjà ouverte ici.
// Ses données sont dans le nœud privé « maquettes » de la base, jamais dans userData.

const MQ_PAGE = 'maquettes/index.html';

function mqFrame() { return document.getElementById('mqFrame'); }
function mqApp() { try { const f = mqFrame(); return (f && f.contentWindow && f.contentWindow.MQ) || null; } catch (e) { return null; } }

/** Marges de l'encoche et de la barre du bas de l'iPhone : un cadre ne les connaît pas, on les lui donne. */
function mqInsets() {
    let p = document.getElementById('mqProbe');
    if (!p) {
        p = document.createElement('div');
        p.id = 'mqProbe';
        p.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
        document.body.appendChild(p);
    }
    const s = getComputedStyle(p);
    return [parseFloat(s.paddingTop) || 0, parseFloat(s.paddingBottom) || 0];
}

function mqFit() {
    const f = mqFrame();
    if (!f || S.currentView !== 'maquettes') return;
    const full = document.body.classList.contains('mq-full');
    if (full) f.style.height = '';
    else {
        const nav = document.querySelector('.mobile-bottom-nav');
        const navH = nav && getComputedStyle(nav).display !== 'none' ? nav.offsetHeight : 0;
        f.style.height = Math.max(320, window.innerHeight - f.getBoundingClientRect().top - window.scrollY - navH) + 'px';
    }
    const app = mqApp();
    if (app) app.insets(...(full ? mqInsets() : [0, 0]));
}

/** Appelé par l'outil : sur téléphone, une maquette ouverte prend tout l'écran. */
function mqFull(on) {
    document.body.classList.toggle('mq-full', !!on && S.currentView === 'maquettes' && window.innerWidth < 900);
    mqFit();
}

// Chargé à la première ouverture seulement ; la maquette reste ouverte quand on change d'onglet.
function renderMaquettes() {
    const box = document.getElementById('maquettesView');
    if (!box) return;
    if (!mqFrame()) {
        const f = document.createElement('iframe');
        f.id = 'mqFrame';
        f.className = 'mq-frame';
        f.title = 'Maquettes';
        f.allow = 'clipboard-read; clipboard-write; fullscreen; web-share';
        const id = (location.hash.match(/^#maquettes\/(\w+)/) || [])[1];
        f.src = MQ_PAGE + (id ? '#m=' + id : '');
        f.addEventListener('load', () => { mqFit(); mqFocus(); });
        box.appendChild(f);
    }
    const app = mqApp();
    mqFull(app && app.busy());
    requestAnimationFrame(mqFit);
    setTimeout(mqFit, 300);
}
/** Le clavier va à l'outil dès qu'on ouvre l'onglet. */
function mqFocus() { const f = mqFrame(); if (f && S.currentView === 'maquettes') { try { f.contentWindow.focus(); } catch (e) { /* cadre pas encore prêt */ } } }

/** Ouvrir directement une maquette (depuis l'accueil par exemple). */
function openMaquette(id) {
    const app = mqApp();
    if (!app) { history.replaceState(null, '', '#maquettes/' + id); switchView('maquettes'); history.replaceState(null, '', location.pathname); return; }
    switchView('maquettes');
    app.back(); app.open(id);
}

/** Liste des maquettes (très légère : noms, dates, nombre d'écrans), lue pour l'accueil. null = pas encore lue. */
let MQ_LIST = null;
function attachMaquettesList() {
    firebase.database().ref('maquettes/index').on('value', snap => {
        MQ_LIST = Object.entries(snap.val() || {}).filter(([, m]) => m && !m.trashed).map(([id, m]) => ({ id, ...m })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        homeTouch();
    }, err => console.warn('Maquettes', err && err.code));
}
setTimeout(() => {
    if (typeof firebase === 'undefined' || !firebase.apps.length || !firebase.auth) return;
    let on = false;
    firebase.auth().onAuthStateChanged(u => {
        if (u && !on) { on = true; attachMaquettesList(); attachHomeEnglish(); }
        homeTouch();
    });
}, 0);

window.addEventListener('resize', () => { const app = mqApp(); if (S.currentView === 'maquettes') mqFull(app && app.busy()); });
window.addEventListener('orientationchange', () => setTimeout(mqFit, 300));
