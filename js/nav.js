// ==================== VIEW & NAV ====================
function toggleMobileMenu() {
    if (window.innerWidth <= 768) {
        document.getElementById('mainTabs').classList.toggle('show');
        document.getElementById('mainLogo').classList.toggle('menu-open');
    } else openMoreMenu();      // PC : la flèche à côté du nom ouvre la liste de tous les onglets
}

/** Barre du haut (PC) : amène l'onglet ouvert au milieu, même quand il y a plus d'onglets que de place. */
function showNavTab(tab) {
    const box = document.getElementById('mainTabs');
    if (!box || box.scrollWidth <= box.clientWidth) return;
    const a = tab.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.scrollTo({ left: box.scrollLeft + a.left - b.left - (b.width - a.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
// La molette fait défiler les onglets de gauche à droite
(function () {
    const box = document.getElementById('mainTabs');
    if (box) box.addEventListener('wheel', e => {
        if (box.scrollWidth <= box.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        e.preventDefault();
        box.scrollLeft += e.deltaY;
    }, { passive: false });
})();

function switchView(v) {
    // Journal de bord et Santé partagent un onglet : l'ancien nom « fitness » ouvre son volet Santé
    if (v === 'calendar' || v === 'fitness') { setDayPane(v === 'fitness' ? 'sante' : 'journal'); v = 'calendar'; }
    // Mobile nav update
    document.querySelectorAll('.mobile-nav-item').forEach(el => el.classList.remove('active'));
    let targetNav = v;
    // Onglets absents de la barre du bas -> le bouton "Plus" s'allume
    const activeMobNav = document.getElementById('mobNav-' + targetNav) || document.getElementById('mobNav-more');
    if (activeMobNav) activeMobNav.classList.add('active');
    document.querySelectorAll('.more-list button').forEach(b => b.classList.toggle('active', b.dataset.view === v));

    S.currentView = v;
    document.body.classList.toggle('hub-full', v === 'hub' || v === 'maquettes');
    if (v !== 'maquettes') document.body.classList.remove('mq-full');
    if (v === 'finance') S.activeLedger = 'dashboard';
    else if (v === 'finance2') S.activeLedger = 'finance2';
    
    document.querySelectorAll('.view').forEach(e=>e.classList.remove('active'));
    let viewId = (v === 'finance' || v === 'finance2') ? 'finance' : v;
    let vEl = document.getElementById(viewId + 'View');
    if (vEl) vEl.classList.add('active');
    
    document.querySelectorAll('.nav-tab').forEach(t=>t.classList.remove('active'));
    let activeTab = document.querySelector(`.nav-tab[onclick*="'${targetNav}'"]`);
    if (activeTab) { activeTab.classList.add('active'); showNavTab(activeTab); }
    
    window.scrollTo(0, 0);
    const mc = document.querySelector('.main-content'); if (mc) mc.scrollTop = 0;

    let blurBtn = document.getElementById('blurBtnContainer');
    if (blurBtn) blurBtn.style.display = (v === 'finance' || v === 'finance2') ? 'flex' : 'none';
    
    let mainTabs = document.getElementById('mainTabs');
    if (mainTabs) mainTabs.classList.remove('show');
    const logo = document.getElementById('mainLogo');
    if(logo) logo.classList.remove('menu-open');
    
    if (v === 'finance' || v === 'finance2') {
        const titleEl = document.querySelector('#financeView .section-title');
        if (titleEl) {
            titleEl.innerHTML = v === 'finance' ? '<span class="material-icons-outlined">account_balance_wallet</span> Dashboard Financier' : '<span class="material-icons-outlined">query_stats</span> Finance Pro';
        }
    }
    
    renderAll();
    if (v === 'maquettes' && typeof mqFocus === 'function') mqFocus();
}

function changeWeek(dir) { S.weekStart.setDate(S.weekStart.getDate()+dir*7); renderAll(); }
function goToCurrentWeek() { setWeekStartFromDate(new Date()); renderAll(); }
function changeMonth(dir) { S.monthIdx+=dir; if(S.monthIdx>11){S.monthIdx=0;S.monthYear++;} if(S.monthIdx<0){S.monthIdx=11;S.monthYear--;} renderAll(); }
function goToCurrentMonth() { const t=new Date(); S.monthYear=t.getFullYear(); S.monthIdx=t.getMonth(); renderAll(); }
