// ==================== ACCUEIL ====================
// En haut : les habitudes et les tâches du jour choisi (on agit dessus directement).
// Dessous : les chiffres et le détail de chaque onglet (home.js).
let todaySel = new Date();
let todayFollows = true;          // reste sur « aujourd'hui », même si l'appli est restée ouverte toute la nuit

function setTodayDate(d) {
    todaySel = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    todayFollows = localDateStr(todaySel) === localDateStr();
    renderToday();
}
function shiftTodayDate(n) { const d = new Date(todaySel); d.setDate(d.getDate() + n); setTodayDate(d); }
function pickTodayDate(k) { const [y, m, d] = String(k).split('-').map(Number); setTodayDate(y && m && d ? new Date(y, m - 1, d) : new Date()); }

function formatFCFA(n) { return Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ' '); }

function isHabitDone(id, d) { return getCellVal(id, d.getFullYear(), d.getMonth(), d.getDate()) === true; }

function toggleTodayHabit(id) {
    // Accueil : simple bascule fait <-> pas fait (le cycle « manqué » reste dans la vue semaine)
    const d = todaySel, y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
    pushUndo();
    setCellVal(id, y, m, day, isHabitDone(id, d) ? null : true);
    save();
    renderAll();
}

function getLatestWeight(upTo) {
    const recs = (S.fitness && S.fitness.records) || {};
    const limit = localDateStr(upTo);
    const keys = Object.keys(recs).filter(k => k <= limit && (parseFloat(recs[k].weightAM) || parseFloat(recs[k].weightPM))).sort();
    if (!keys.length) return null;
    const k = keys[keys.length - 1], r = recs[k];
    return { date: k, am: parseFloat(r.weightAM) || 0, pm: parseFloat(r.weightPM) || 0, value: fitMean(r.weightAM, r.weightPM) };
}

function getWeightSeries(endDate, days) {
    const recs = (S.fitness && S.fitness.records) || {};
    const pts = [];
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date(endDate); d.setDate(d.getDate() - i);
        const r = recs[localDateStr(d)], w = r && fitMean(r.weightAM, r.weightPM);
        if (w) pts.push({ i: days - 1 - i, w });
    }
    return pts;
}

function renderToday() {
    if (!document.getElementById('todayView')) return;
    const now = new Date();
    if (todayFollows && localDateStr(todaySel) !== localDateStr(now)) todaySel = now;
    const d = todaySel, dateStr = localDateStr(d), isToday = dateStr === localDateStr(now), isFuture = !isToday && d > now;
    const habits = S.habits, done = habits.filter(h => isHabitDone(h.id, d)).length, left = habits.length - done;

    // --- Jour affiché ---
    document.querySelectorAll('.today-date').forEach(el => { el.textContent = `${DAYS_FULL[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].toLowerCase()}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''}`; });
    document.getElementById('todayDate').value = dateStr;
    document.getElementById('todayBack').hidden = isToday;
    let strip = '';
    for (let i = -5; i <= 1; i++) {
        const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), k = localDateStr(x);
        strip += `<button class="strip-day${k === dateStr ? ' sel' : ''}${i === 0 ? ' is-today' : ''}" data-k="${k}" onclick="pickTodayDate('${k}')" aria-pressed="${k === dateStr}" aria-label="${DAYS_FULL[x.getDay()]} ${x.getDate()}">
            <span>${DAYS_SHORT[x.getDay()]}</span><strong>${x.getDate()}</strong></button>`;
    }
    homeSet('todayStrip', strip);

    // --- Habitudes : l'anneau, puis une ligne par habitude avec ses 7 derniers jours ---
    const week = Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6 + i));
    const C = 2 * Math.PI * 34, best = getBestStreakAll();
    homeSet('todayRing', habits.length ? `
        <svg viewBox="0 0 84 84" role="img" aria-label="${done} habitudes faites sur ${habits.length}">
            <circle cx="42" cy="42" r="34" fill="none" stroke="#333" stroke-width="8"/>
            ${done ? `<circle cx="42" cy="42" r="34" fill="none" stroke="var(--brand)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(C * done / habits.length).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 42 42)"/>` : ''}
            <text x="42" y="49" text-anchor="middle" fill="#fff" font-size="20" font-weight="800">${done}/${habits.length}</text>
        </svg>
        <div><h2>${left ? (isToday ? `Encore ${homeN(left, 'habitude')}` : `${homeN(left, 'habitude')} pas ${left > 1 ? 'cochées' : 'cochée'}`) : 'Toutes les habitudes sont faites'}</h2>
        <p class="dj-note">${best ? `Meilleure série en cours : ${homeN(best, 'jour')}` : 'Aucune série en cours'}</p></div>
        <div class="hm-week hm-week-h" aria-hidden="true">${week.map(x => `<span>${DAYS_SHORT[x.getDay()].charAt(0)}</span>`).join('')}</div><span class="hm-pct" aria-hidden="true">${homeUp(HOME_MONTHS[d.getMonth()])}</span>` : '<div><h2>Habitudes du jour</h2></div>');
    homeSet('todayHabits', habits.map(h => {
        const ok = isHabitDone(h.id, d);
        return `<div class="hm-habit${ok ? ' done' : ''}">
            <button data-k="h${escAttr(h.id)}" ${isFuture ? 'disabled' : ''} onclick="toggleTodayHabit('${h.id}')" aria-pressed="${ok}"><span class="hm-box"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.6l3.1 3.1 6.5-7.2"/></svg></span><span class="hm-name">${escHtml(h.name)}</span></button>
            <div class="hm-week" aria-hidden="true">${week.map((x, i) => `<span class="${isHabitDone(h.id, x) ? 'on' : ''}${i === 6 ? ' cur' : ''}"></span>`).join('')}</div>
            <span class="hm-pct" title="Part des jours cochés ce mois-là">${getHabitPct(h.id, d.getFullYear(), d.getMonth())} %</span>
        </div>`;
    }).join('') || '<p class="dj-empty">Aucune habitude pour l’instant.</p><button class="dj-btn" onclick="switchView(\'weekly\')">Créer une habitude</button>');

    // --- Tâches du jour : les mêmes que dans « Journal et santé » ---
    const list = (S.journal || {})[dateStr], tasks = Array.isArray(list) ? list : [], ok = tasks.filter(t => t.done).length;
    homeSet('todayTaskCount', tasks.length ? `${ok} sur ${tasks.length} ${tasks.length > 1 ? 'faites' : 'faite'}` : '');
    homeSet('todayTasks', tasks.length ? tasks.map((t, i) => `<div class="dj-task${t.done ? ' done' : ''}">
            <button class="dj-check" data-k="t${i}" onclick="toggleJournalTask('${dateStr}', ${i})" aria-pressed="${!!t.done}" aria-label="Tâche faite : ${escAttr(t.text)}"><span class="material-icons-outlined">${t.done ? 'check_circle' : 'radio_button_unchecked'}</span></button>
            <span class="dj-task-text">${escHtml(t.text)}</span>
            <button class="dj-x" data-k="x${i}" onclick="deleteJournalTask('${dateStr}', ${i})" aria-label="Supprimer : ${escAttr(t.text)}"><span class="material-icons-outlined">close</span></button>
        </div>`).join('') : `<p class="dj-empty">Aucune tâche ${isToday ? 'pour aujourd’hui' : 'ce jour-là'}.</p>`);

    renderHomeDetails();
}

function openMoreMenu() { document.getElementById('moreOverlay').classList.add('active'); }
function closeMoreMenu() { document.getElementById('moreOverlay').classList.remove('active'); }

function addTodayTask(e) {
    e.preventDefault();
    const input = document.getElementById('todayTaskInput');
    const text = input.value.trim();
    if (!text) return;
    const k = localDateStr(todaySel);
    if (!S.journal) S.journal = {};
    if (!S.journal[k]) S.journal[k] = [];
    S.journal[k].push({ text, done: false });
    input.value = '';
    save(); renderAll();
}
// ==================== SYNC STATUS ====================
// Un seul endroit décide de ce que dit la pastille : hors ligne, connexion demandée, ou à jour.
const syncState = { online: null, denied: false };
function showSyncState(change) {
    Object.assign(syncState, change);
    const { online, denied } = syncState;
    if (online === null && !denied) return;                       // rien de sûr encore : « Connexion… » reste affiché
    const [pc, sub, tel] = online === false ? ['Hors ligne', 'Données locales affichées', 'Hors ligne']
        : denied ? ['Connexion requise', 'Connecte-toi à Google', 'Se connecter'] : ['Synchronisé', 'PC et mobile à jour', 'En ligne'];
    document.querySelectorAll('.sync-status, .online-chip').forEach(el => el.classList.toggle('offline', online === false || denied));
    for (const [id, text] of [['syncLabel', pc], ['syncSub', sub], ['onlineChipLabel', tel]]) { const el = document.getElementById(id); if (el) el.textContent = text; }
}
function initSyncIndicator() {
    try { firebase.database().ref('.info/connected').on('value', snap => showSyncState({ online: snap.val() === true })); }
    catch (e) { showSyncState({ online: false }); }
}

// ==================== QUICK ADD (FAB) ====================
let qaState = { type: 'expense', amount: '', label: '' };
const QA_DEFAULT_LABELS = { expense: ['Alimentation', 'Transport', 'Recharge', 'Maison', 'Santé', 'Autres'], income: ['Salaire', 'Vente', 'Cadeau', 'Remboursement', 'Autres'] };

// Carnet cible : Finance (finance2) si on est sur cet onglet, sinon Dashboard
function qaLedger() {
    if (S.currentView === 'finance2') { if (!S.finance2Transactions) S.finance2Transactions = {}; return S.finance2Transactions; }
    return S.transactions;
}

function getQaLabels(type) {
    // Les libellés les plus utilisés d'abord (les camemberts regroupent par libellé)
    const count = {}, ledger = qaLedger();
    for (const k in ledger) for (const t of ledger[k] || []) if (t.type === type && t.label) count[t.label] = (count[t.label] || 0) + 1;
    const top = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 6);
    for (const l of QA_DEFAULT_LABELS[type]) if (top.length < 6 && !top.includes(l)) top.push(l);
    return top;
}

function openQuickAdd() {
    qaState = { type: 'expense', amount: '', label: '' };
    document.getElementById('qaLabel').value = '';
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'];
    document.getElementById('qaKeys').innerHTML = keys.map(k => k === 'back'
        ? `<button onclick="qaKey('back')" aria-label="Effacer"><span class="material-icons-outlined">backspace</span></button>`
        : `<button onclick="qaKey('${k}')">${k}</button>`).join('');
    document.getElementById('qaDate').value = localDateStr(new Date());
    document.getElementById('qaJust').value = '';
    updateQaDateLabel();
    document.getElementById('qaTitle').textContent = S.currentView === 'finance2' ? 'Nouvelle transaction · Money · Finance' : 'Nouvelle transaction · Money · Dashboard';
    setQaType('expense');
    document.getElementById('qaOverlay').classList.add('active');
}
function updateQaDateLabel() {
    const v = document.getElementById('qaDate').value, el = document.getElementById('qaDateLabel');
    if (!v) { el.textContent = 'Choisis une date'; return; }
    const [y, m, d] = v.split('-').map(Number), dt = new Date(y, m - 1, d), today = localDateStr(new Date());
    el.textContent = `${v === today ? 'Aujourd’hui · ' : ''}${DAYS_FULL[dt.getDay()].toLowerCase()} ${d} ${MONTHS[m - 1].toLowerCase()} ${y}`;
}
function closeQuickAdd() { document.getElementById('qaOverlay').classList.remove('active'); }

function setQaType(type) {
    qaState.type = type;
    qaState.label = '';
    document.getElementById('qaType-expense').classList.toggle('active', type === 'expense');
    document.getElementById('qaType-income').classList.toggle('active', type === 'income');
    document.getElementById('qaOverlay').classList.toggle('is-income', type === 'income');
    document.getElementById('qaSave').textContent = type === 'income' ? 'Enregistrer l’entrée' : 'Enregistrer la dépense';
    renderQaChips();
}
function renderQaChips() {
    document.getElementById('qaChips').innerHTML = getQaLabels(qaState.type).map(l =>
        `<button class="${qaState.label === l ? 'on' : ''}" aria-pressed="${qaState.label === l}" onclick="pickQaLabel(this.dataset.l)" data-l="${escAttr(l)}">${escHtml(l)}</button>`).join('');
}
function pickQaLabel(l) { qaState.label = l; document.getElementById('qaLabel').value = l; renderQaChips(); }

function qaKey(k) {
    if (k === 'back') qaState.amount = qaState.amount.slice(0, -1);
    else if (qaState.amount.length < 9 && !(qaState.amount === '' && k.startsWith('0'))) qaState.amount += k;
    document.getElementById('qaAmount').textContent = qaState.amount ? formatFCFA(parseInt(qaState.amount, 10)) : '0';
}

function saveQuickAdd() {
    const amount = parseInt(qaState.amount, 10);
    const label = document.getElementById('qaLabel').value.trim();
    if (!amount) { toast('⚠ Entre un montant'); return; }
    if (!label) { toast('⚠ Choisis ou écris un libellé'); return; }
    const dv = document.getElementById('qaDate').value;
    if (!dv) { toast('⚠ Choisis une date'); return; }
    const [dy, dm, dd] = dv.split('-').map(Number), d = new Date(dy, dm - 1, dd), mk = monthKey(d.getFullYear(), d.getMonth());
    const justification = document.getElementById('qaJust').value.trim();
    pushUndo();
    const ledger = qaLedger();
    if (!ledger[mk]) ledger[mk] = [];
    ledger[mk].push({
        id: 't' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 4),
        type: qaState.type, amount, label, justification, day: d.getDate(), date: localDateStr(d)
    });
    save();
    closeQuickAdd();
    renderAll();
    toast(qaState.type === 'income' ? 'Entrée ajoutée ✓' : 'Dépense ajoutée ✓');
}
