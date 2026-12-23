// ==================== JOURNAL ET SANTÉ (un seul onglet) ====================
// Le journal de bord et la santé partagent le même jour affiché.
// PC : les deux côte à côte. Téléphone et petite tablette : deux volets, « Journal » et « Santé ».
// Les données restent rangées comme avant : S.journal[jour] = [{ text, done }], S.fitness.records[jour] = { … }.
let dayPane = 'journal';          // volet ouvert sur téléphone : journal | sante
let dayFollowsToday = true;       // reste sur « aujourd'hui », même si l'appli est restée ouverte toute la nuit

/** Jour affiché (AAAA-MM-JJ). */
function shownDay() {
    const el = document.getElementById('journalDate'), now = localDateStr();
    const typing = document.activeElement && document.activeElement.matches('#calendarView input:not([type=date]), #calendarView textarea');
    if (!el.value || (dayFollowsToday && el.value !== now && !typing)) el.value = now;
    return el.value;
}
function setShownDay(k) {
    flushFit();                   // garde d'abord ce qui est en train d'être écrit
    const el = document.getElementById('journalDate');
    el.value = k || localDateStr();
    dayFollowsToday = el.value === localDateStr();
    renderDay();
}
function changeJournalDate(days) {
    const [y, m, d] = shownDay().split('-').map(Number);
    setShownDay(localDateStr(new Date(y, m - 1, d + days)));
}
function setJournalDateToday() { setShownDay(localDateStr()); }

/** Choisit le volet (téléphone). Sur PC les deux sont visibles, rien ne change à l'écran. */
function setDayPane(p) {
    dayPane = p === 'sante' ? 'sante' : 'journal';
    const view = document.getElementById('calendarView');
    if (view) view.dataset.pane = dayPane;
    document.querySelectorAll('.dj-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.pane === dayPane));
    if (typeof updateNotesBadge === 'function') updateNotesBadge();
}

/** Tout ce qui dépend du jour affiché. */
function renderDay() {
    const k = shownDay(), [y, m, d] = k.split('-').map(Number), date = new Date(y, m - 1, d), now = new Date();
    document.getElementById('journalDateLabel').textContent = `${DAYS_FULL[date.getDay()]} ${d} ${MONTHS[m - 1].toLowerCase()}${y !== now.getFullYear() ? ' ' + y : ''}`;
    document.getElementById('journalToday').hidden = k === localDateStr(now);
    renderJournal();
    renderFitness();
}

function renderJournal() {
    const box = document.getElementById('journalTaskList');
    if (!box) return;
    if (!S.journal) S.journal = {};
    const day = shownDay(), tasks = S.journal[day] || [], done = tasks.filter(t => t.done).length;
    const count = tasks.length ? `${done} sur ${tasks.length} ${tasks.length > 1 ? 'faites' : 'faite'}` : '';
    document.getElementById('journalCount').textContent = count;
    document.getElementById('djTabTasks').textContent = count || 'Aucune tâche';
    box.innerHTML = tasks.length ? tasks.map((t, i) => `<div class="dj-task${t.done ? ' done' : ''}">
            <button class="dj-check" onclick="toggleJournalTask('${day}', ${i})" aria-pressed="${!!t.done}" aria-label="Tâche faite : ${escAttr(t.text)}"><span class="material-icons-outlined">${t.done ? 'check_circle' : 'radio_button_unchecked'}</span></button>
            <span class="dj-task-text">${escHtml(t.text)}</span>
            <button class="dj-x" onclick="deleteJournalTask('${day}', ${i})" aria-label="Supprimer : ${escAttr(t.text)}"><span class="material-icons-outlined">close</span></button>
        </div>`).join('') : '<p class="dj-empty">Aucune tâche ce jour. Écris la première juste au-dessus.</p>';
}

function addJournalTask() {
    const input = document.getElementById('journalNewTask'), text = input.value.trim();
    if (!text) { input.focus(); return; }
    const day = shownDay();
    if (!S.journal) S.journal = {};
    if (!S.journal[day]) S.journal[day] = [];
    S.journal[day].push({ text, done: false });
    input.value = '';
    save();
    renderAll();
}

function toggleJournalTask(day, i) {
    const list = S.journal && S.journal[day];
    if (!list || !list[i]) return;
    list[i].done = !list[i].done;
    save();
    renderAll();
}

function deleteJournalTask(day, i) {
    const list = S.journal && S.journal[day];
    if (!list || !list[i]) return;
    const [task] = list.splice(i, 1);
    save();
    renderAll();
    toastAction('Tâche supprimée', 'Annuler', () => {
        if (!S.journal[day]) S.journal[day] = [];
        S.journal[day].splice(Math.min(i, S.journal[day].length), 0, task);
        save();
        renderAll();
    });
}

// ==================== HISTORIQUE : tâches, mesures et notes de chaque jour ====================
let journalHistoryFilter = 'all';
let journalHistoryLimit = 7;      // jours affichés, puis 14 de plus à chaque fois

function setJournalHistoryFilter(f) {
    journalHistoryFilter = f;
    journalHistoryLimit = 7;
    document.querySelectorAll('.dj-seg button').forEach(b => { b.classList.toggle('active', b.dataset.f === f); b.setAttribute('aria-pressed', b.dataset.f === f); });
    renderJournalHistory();
}

function journalDayLabel(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d), t = new Date(), today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    const diff = Math.round((date - today) / 86400000);
    const base = `${DAYS_FULL[date.getDay()]} ${d} ${MONTHS[m - 1].toLowerCase()}${y !== t.getFullYear() ? ' ' + y : ''}`;
    const near = { 0: 'Aujourd’hui', '-1': 'Hier', 1: 'Demain' }[diff];
    return near ? `${near}, ${base.toLowerCase()}` : base;
}

function openJournalDay(dateStr) {
    setShownDay(dateStr);
    const mc = document.querySelector('.main-content'); if (mc) mc.scrollTop = 0;
    window.scrollTo(0, 0);
}

function renderJournalHistory() {
    const box = document.getElementById('journalHistory');
    if (!box) return;
    const j = S.journal || {}, rec = (S.fitness && S.fitness.records) || {};
    const list = k => (Array.isArray(j[k]) ? j[k] : []);
    let days = [...new Set(Object.keys(j).filter(k => list(k).length).concat(Object.keys(rec).filter(k => fitDayLines(rec[k]).length)))].sort().reverse();
    if (journalHistoryFilter !== 'all') days = days.filter(k => list(k).length && (list(k).every(t => t.done) === (journalHistoryFilter === 'done')));
    if (!days.length) {
        box.innerHTML = `<p class="dj-empty">${{ all: 'Rien d’enregistré pour l’instant. Ta première tâche ou ton premier poids apparaîtra ici.', open: 'Aucune liste en attente : tout est terminé.', done: 'Aucune liste terminée pour l’instant.' }[journalHistoryFilter]}</p>`;
        return;
    }
    const shown = days.slice(0, journalHistoryLimit);
    box.innerHTML = shown.map(k => {
        const tasks = list(k), done = tasks.filter(t => t.done).length;
        return `<div class="dj-past">
            <button class="dj-past-head" onclick="openJournalDay('${k}')" title="Ouvrir ce jour">
                <span>${journalDayLabel(k)}</span>${tasks.length ? `<small>${done} sur ${tasks.length}</small>` : ''}
            </button>
            ${tasks.map((t, i) => `<button class="dj-past-task${t.done ? ' done' : ''}" onclick="toggleJournalTask('${k}', ${i})" aria-pressed="${!!t.done}">
                <span class="material-icons-outlined">${t.done ? 'check_circle' : 'radio_button_unchecked'}</span><span>${escHtml(t.text)}</span></button>`).join('')}
            ${fitDayLines(rec[k]).map(([label, text]) => `<p class="dj-past-line"><b>${label}</b> ${escHtml(text)}</p>`).join('')}
        </div>`;
    }).join('') + (days.length > shown.length ? `<button class="dj-btn dj-more" onclick="journalHistoryLimit += 14; renderJournalHistory()">Afficher la suite (${days.length - shown.length} jour${days.length - shown.length > 1 ? 's' : ''})</button>` : '');
}

// Un texte en cours d'écriture est gardé si on quitte l'appli sans sortir du champ
document.addEventListener('visibilitychange', () => { if (document.hidden && typeof flushFit === 'function') flushFit(); });

// Hook into renderAll

function renderAll() {
renderNotifications();
    if (S.currentView==='today') renderToday();
    else if (S.currentView==='weekly') renderWeekly();
    else if (S.currentView==='calendar') { renderDay(); renderCalendar(); renderJournalHistory(); }
    else if (S.currentView==='monthly') renderMonthly();
    else if (S.currentView==='finance' || S.currentView==='finance2') renderFinance();
    else if (S.currentView==='subscriptions') renderSubscriptions();
    else if (S.currentView==='vault') renderVault();
    else if (S.currentView==='factures' && typeof renderFactures === 'function') renderFactures();
    else if (S.currentView==='hub' && typeof renderHubIA === 'function') renderHubIA();
    else if (S.currentView==='maquettes' && typeof renderMaquettes === 'function') renderMaquettes();
    else if (S.currentView==='studio' && typeof renderStudio === 'function') renderStudio();
}
