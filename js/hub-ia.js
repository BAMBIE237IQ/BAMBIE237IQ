// ==================== HUB IA ====================
// L'interface COMPLÈTE du « Hub Projets IA » vit dans Handy : hub/index.html (copie publiée depuis
// D:\Desktop\Hub_Projets_IA\app\frontend par scripts\publier_dans_handy.py), affichée en plein écran
// dans cet onglet. Elle parle au serveur du Hub qui tourne sur le PC (http://127.0.0.1:8765 par défaut,
// adresse modifiable : localStorage « hubIaUrl ») : c'est lui qui lit les projets du disque.
// Rien n'est stocké dans Firebase : tout reste sur le PC.

const HUB_DEFAULT_URL = 'http://127.0.0.1:8765';
const HUB_PAGE = 'hub/index.html';

function hubUrl() {
    let u = '';
    try { u = localStorage.getItem('hubIaUrl') || ''; } catch (e) {}
    return (u || HUB_DEFAULT_URL).replace(/\/+$/, '');
}

function hubFrame() { return document.getElementById('hubFrame'); }

// Hauteur exacte : de sous la barre de Handy jusqu'au bas de l'écran (au-dessus de la barre du bas sur mobile)
function hubFit() {
    const f = hubFrame();
    if (!f || S.currentView !== 'hub') return;
    const top = f.getBoundingClientRect().top;
    const nav = document.querySelector('.mobile-bottom-nav');
    const navH = nav && getComputedStyle(nav).display !== 'none' ? nav.offsetHeight : 0;
    f.style.height = Math.max(320, window.innerHeight - top - navH) + 'px';
}

// Ouvre l'interface (chargée une seule fois : la conversation, le navigateur et Docs_MD restent ouverts
// quand on passe d'un onglet de Handy à l'autre)
function renderHubIA(hash) {
    const box = document.getElementById('hubView');
    if (!box) return;
    let f = hubFrame();
    if (!f) {
        f = document.createElement('iframe');
        f.id = 'hubFrame';
        f.className = 'hub-frame';
        f.title = 'Hub Projets IA';
        f.allow = 'clipboard-read; clipboard-write; fullscreen; microphone';
        f.src = HUB_PAGE + (hash ? '#' + hash : '');
        f.addEventListener('load', hubRemember);
        box.appendChild(f);
    } else if (hash) {
        try { f.contentWindow.location.hash = hash; } catch (e) { f.src = HUB_PAGE + '#' + hash; }
    }
    requestAnimationFrame(hubFit);
    setTimeout(hubFit, 250);
}

/** Le Hub répond : on garde le nombre de projets sur cet appareil, l'accueil l'affiche. Hub éteint : rien ne change. */
function hubRemember() {
    try {
        hubFrame().contentWindow.fetch('/projects').then(r => r.json()).then(d => {
            const n = (d.projects || []).filter(p => !p.is_self_app).length;
            if (n) localStorage.setItem('hubIaResume', JSON.stringify({ n, at: Date.now() }));
        }).catch(() => {});
    } catch (e) { /* cadre pas encore prêt */ }
}

// Raccourcis (menu, palette…) : ouvrir le Hub directement sur une partie précise
function openHubIA(part) {
    if (S.currentView !== 'hub') switchView('hub');
    renderHubIA(part || '');
}

// Recharge l'interface (ex. après avoir relancé le Hub sur le PC)
function hubCheck() {
    const f = hubFrame();
    if (f) { try { f.contentWindow.location.reload(); } catch (e) { f.src = f.src; } }
    else renderHubIA();
}

window.addEventListener('resize', hubFit);
window.addEventListener('orientationchange', () => setTimeout(hubFit, 300));
