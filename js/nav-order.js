// ==================== ORGANISER LES ONGLETS ====================
// Ordre et visibilité des onglets (barre du haut sur PC + menu « Tous les onglets » sur mobile).
// Préférence : S.navPrefs = { v: 3, order: ['today', 'weekly', ...], hidden: ['studio', ...] }
// enregistrée avec le reste des données (Firebase + stockage local) : la même sur tous les appareils.

let NAV_DEFAULT = null;          // ordre d'origine, lu dans le HTML au premier appel
const NAV_LOCKED = ['today'];    // l'Accueil ne peut pas être masqué

function navTabsBox() { return document.getElementById('mainTabs'); }

function navItems() {
    const box = navTabsBox();
    if (!box) return [];
    return [...box.querySelectorAll(':scope > [data-view]')].map(el => ({
        key: el.dataset.view,
        icon: (el.querySelector('.material-icons-outlined, .ph-duotone') || {}).dataset?.mi
            || (el.querySelector('.material-icons-outlined') || {}).textContent || 'folder',
        label: [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim()
    }));
}

function navPrefs() {
    const p = S.navPrefs || {};
    let order = Array.isArray(p.order) ? p.order : [], hidden = Array.isArray(p.hidden) ? p.hidden : [];
    // Avant la version 2, « Journal de bord » et « Santé » étaient deux onglets : l'onglet commun
    // prend la place du premier des deux et reste visible si l'un des deux l'était.
    if ((p.v || 1) < 2) {
        const c = order.indexOf('calendar'), f = order.indexOf('fitness');
        if (f >= 0 && (c < 0 || f < c)) order = order.filter(k => k !== 'calendar').map(k => (k === 'fitness' ? 'calendar' : k));
        if (!(hidden.includes('calendar') && hidden.includes('fitness'))) hidden = hidden.filter(k => k !== 'calendar');
    }
    // Version 3 : « Finance » rejoint « Dashboard » dans « Money », à la place du premier des deux, masqué seulement si les deux l'étaient
    if ((p.v || 1) < 3) {
        const a = order.indexOf('finance'), b = order.indexOf('finance2');
        if (b >= 0 && (a < 0 || b < a)) order = order.filter(k => k !== 'finance').map(k => (k === 'finance2' ? 'finance' : k));
        order = order.filter(k => k !== 'finance2');
        if (!(hidden.includes('finance') && hidden.includes('finance2'))) hidden = hidden.filter(k => k !== 'finance');
        hidden = hidden.filter(k => k !== 'finance2');
    }
    return { order, hidden };
}

// Ordre effectif : celui choisi, puis les onglets ajoutés depuis (à leur place d'origine)
function navOrder() {
    if (!NAV_DEFAULT) NAV_DEFAULT = navItems().map(i => i.key);
    const chosen = navPrefs().order.filter(k => NAV_DEFAULT.includes(k));
    const out = chosen.slice();
    NAV_DEFAULT.forEach((k, i) => {
        if (out.includes(k)) return;
        // insère après l'onglet qui le précède dans l'ordre d'origine
        const prev = NAV_DEFAULT.slice(0, i).reverse().find(p => out.includes(p));
        out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
    });
    return out;
}

function applyNavPrefs() {
    const box = navTabsBox();
    if (!box) return;
    if (!NAV_DEFAULT) NAV_DEFAULT = navItems().map(i => i.key);
    const order = navOrder(), hidden = navPrefs().hidden.filter(k => !NAV_LOCKED.includes(k));
    const reorder = (container, sel) => {
        if (!container) return;
        const byKey = {};
        container.querySelectorAll(sel).forEach(el => { byKey[el.dataset.view] = el; });
        order.forEach(k => { if (byKey[k]) container.appendChild(byKey[k]); });
        Object.keys(byKey).forEach(k => { byKey[k].classList.toggle('nav-hidden', hidden.includes(k)); });
    };
    reorder(box, ':scope > [data-view]');
    reorder(document.querySelector('#moreOverlay .more-list'), ':scope > [data-view]');
}

function saveNavPrefs(order, hidden) {
    S.navPrefs = { v: 3, order, hidden };
    try { localStorage.setItem('handyNavPrefs', JSON.stringify(S.navPrefs)); } catch (e) {}
    save();
    applyNavPrefs();
    renderNavOrganizer();
}

function moveNav(key, delta) {
    const order = navOrder(), i = order.indexOf(key), j = i + delta;
    if (i < 0 || j < 0 || j >= order.length) return;
    order.splice(j, 0, order.splice(i, 1)[0]);
    saveNavPrefs(order, navPrefs().hidden);
    const row = document.querySelector(`#navOrgList [data-key="${key}"]`);
    if (row) { row.classList.add('just-moved'); row.querySelector(delta < 0 ? '.navorg-up' : '.navorg-down')?.focus(); }
}

function toggleNavHidden(key) {
    if (NAV_LOCKED.includes(key)) return;
    let hidden = navPrefs().hidden.slice();
    hidden = hidden.includes(key) ? hidden.filter(k => k !== key) : hidden.concat(key);
    saveNavPrefs(navOrder(), hidden);
}

function resetNavPrefs() {
    S.navPrefs = null;
    try { localStorage.removeItem('handyNavPrefs'); } catch (e) {}
    save();
    applyNavPrefs();
    renderNavOrganizer();
    if (typeof toast === 'function') toast('Ordre d’origine rétabli');
}

function renderNavOrganizer() {
    const list = document.getElementById('navOrgList');
    if (!list) return;
    const items = {}; navItems().forEach(i => { items[i.key] = i; });
    const hidden = navPrefs().hidden, order = navOrder();
    list.innerHTML = order.map((k, idx) => {
        const it = items[k] || { label: k, icon: 'folder' };
        const off = hidden.includes(k) && !NAV_LOCKED.includes(k);
        const locked = NAV_LOCKED.includes(k);
        return `<div class="navorg-row${off ? ' off' : ''}" data-key="${k}">
            <span class="navorg-grip" title="Glisser pour déplacer"><span class="material-icons-outlined">drag_indicator</span></span>
            <span class="navorg-ico"><span class="material-icons-outlined">${it.icon}</span></span>
            <span class="navorg-name">${it.label}${locked ? ' <small>toujours visible</small>' : ''}</span>
            <button class="icon-btn navorg-up" onclick="moveNav('${k}',-1)" ${idx === 0 ? 'disabled' : ''} aria-label="Monter ${it.label}"><span class="material-icons-outlined">keyboard_arrow_up</span></button>
            <button class="icon-btn navorg-down" onclick="moveNav('${k}',1)" ${idx === order.length - 1 ? 'disabled' : ''} aria-label="Descendre ${it.label}"><span class="material-icons-outlined">keyboard_arrow_down</span></button>
            <button class="icon-btn navorg-eye" onclick="toggleNavHidden('${k}')" ${locked ? 'disabled' : ''} aria-pressed="${!off}" aria-label="${off ? 'Afficher' : 'Masquer'} ${it.label}" title="${off ? 'Masqué : cliquer pour afficher' : 'Visible : cliquer pour masquer'}"><span class="material-icons-outlined">${off ? 'visibility_off' : 'visibility'}</span></button>
        </div>`;
    }).join('');
}

// Glisser-déposer (souris et doigt) avec la poignée
function initNavDrag() {
    const list = document.getElementById('navOrgList');
    if (!list || list.dataset.dragReady) return;
    list.dataset.dragReady = '1';
    let drag = null;
    list.addEventListener('pointerdown', e => {
        const grip = e.target.closest('.navorg-grip');
        if (!grip) return;
        const row = grip.closest('.navorg-row');
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        const r = row.getBoundingClientRect();
        drag = { row, key: row.dataset.key, startY: e.clientY, offset: e.clientY - r.top, grip };
        row.classList.add('dragging');
    });
    list.addEventListener('pointermove', e => {
        if (!drag) return;
        drag.row.style.transform = `translateY(${e.clientY - drag.startY}px)`;
        const rows = [...list.querySelectorAll('.navorg-row:not(.dragging)')];
        rows.forEach(r => r.classList.remove('drop-before', 'drop-after'));
        const over = rows.find(r => { const b = r.getBoundingClientRect(); return e.clientY >= b.top && e.clientY <= b.bottom; });
        if (over) {
            const b = over.getBoundingClientRect();
            over.classList.add(e.clientY < b.top + b.height / 2 ? 'drop-before' : 'drop-after');
        }
    });
    const end = () => {
        if (!drag) return;
        const target = list.querySelector('.drop-before, .drop-after');
        const order = navOrder().filter(k => k !== drag.key);
        if (target) {
            let at = order.indexOf(target.dataset.key);
            if (target.classList.contains('drop-after')) at++;
            order.splice(at, 0, drag.key);
            saveNavPrefs(order, navPrefs().hidden);
        } else {
            renderNavOrganizer();
        }
        drag = null;
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
}

function openNavOrganizer() {
    renderNavOrganizer();
    initNavDrag();
    document.getElementById('navOrgOverlay').classList.add('active');
}
function closeNavOrganizer() { document.getElementById('navOrgOverlay').classList.remove('active'); }

// Au démarrage : préférence locale tout de suite (avant la réponse de Firebase)
(function () {
    try {
        const local = JSON.parse(localStorage.getItem('handyNavPrefs') || 'null');
        if (local && !S.navPrefs) S.navPrefs = local;
    } catch (e) {}
    const run = () => applyNavPrefs();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
