// ==================== SANTÉ (volet de l'onglet « Journal et santé ») ====================
// S.fitness = { targetWeight, startWeight, height, records: { 'AAAA-MM-JJ': { weightAM, weightPM, thighAM, thighPM, foodLog, dailyLog } } }
// Le jour affiché est celui du journal (shownDay, dans journal.js). La « note du jour » est le champ dailyLog.
const FIT_FIELDS = ['weightAM', 'weightPM', 'thighAM', 'thighPM', 'foodLog', 'dailyLog'];
let fitDay = '';                          // jour auquel appartiennent les champs à l'écran
let fitQueue = {}, fitTimer = null;       // « jour|champ » -> valeur pas encore envoyée
const fitCharts = {};

function fitData() {
    if (!S.fitness) S.fitness = { targetWeight: 82, height: 1.81, records: {} };
    if (!S.fitness.records) S.fitness.records = {};
    return S.fitness;
}
function fitNum(v) { return parseFloat(String(v ?? '').replace(',', '.')) || 0; }
/** Moyenne du matin et du soir, ou la seule valeur notée. null si rien n'est noté. */
function fitMean(am, pm) { const a = fitNum(am), p = fitNum(pm); return a && p ? (a + p) / 2 : (a || p || null); }
function fitFmt(n) { return String(Math.round(n * 10) / 10).replace('.', ','); }

/** Ce que la santé d'un jour ajoute à l'historique : [[titre, texte], …]. */
function fitDayLines(rec) {
    if (!rec) return [];
    const pair = (a, b, unit) => [[a, 'le matin'], [b, 'le soir']].filter(x => fitNum(x[0])).map(x => `${fitFmt(fitNum(x[0]))} ${unit} ${x[1]}`).join(', ');
    const cut = t => { t = String(t || '').trim(); return t.length > 220 ? t.slice(0, 217).trimEnd() + '…' : t; };
    return [['Poids', pair(rec.weightAM, rec.weightPM, 'kg')], ['Cuisses', pair(rec.thighAM, rec.thighPM, 'cm')], ['Note', cut(rec.dailyLog)], ['Repas', cut(rec.foodLog)]].filter(x => x[1]);
}

// ---------- Enregistrement ----------
// L'envoi redessine l'onglet. On attend donc un instant : sinon le toucher en cours
// (sortir du champ en tapant sur une case à cocher) tomberait dans le vide.
function saveFit(el) {
    const day = fitDay || shownDay(), k = el.dataset.fit, v = el.value.trim();
    if (String((fitData().records[day] || {})[k] || '') === v) return;
    fitQueue[day + '|' + k] = v;
    fitApply();
    paintFitness();
    clearTimeout(fitTimer);
    fitTimer = setTimeout(sendFit, 350);
}
function fitApply() {
    const recs = fitData().records;
    Object.entries(fitQueue).forEach(([id, v]) => {
        const [day, k] = id.split('|');
        recs[day] = Object.assign(Object.fromEntries(FIT_FIELDS.map(f => [f, ''])), recs[day], { [k]: v });
    });
}
function sendFit() {
    clearTimeout(fitTimer);
    if (!Object.keys(fitQueue).length) return;
    fitApply();
    fitQueue = {};
    save();
    renderAll();
}
/** Garde le champ en cours d'écriture (changement de jour, appli mise en arrière-plan). */
function flushFit() {
    const el = document.activeElement;
    if (el && el.dataset && el.dataset.fit) saveFit(el);
    sendFit();
}

// ---------- Affichage ----------
function renderFitness() {
    if (!document.getElementById('fitWeightAM')) return;
    fitApply();
    const day = shownDay(), rec = fitData().records[day] || {};
    document.querySelectorAll('#calendarView [data-fit]').forEach(el => {
        if (fitDay === day && document.activeElement === el) return;     // ne jamais effacer ce qui est en train d'être écrit
        el.value = rec[el.dataset.fit] || '';
    });
    fitDay = day;
    paintFitness();
}

function paintFitness() {
    const f = fitData(), day = fitDay || shownDay(), rec = f.records[day] || {};
    const target = f.targetWeight || 82, start = f.startWeight || 95, h = f.height || 1.81;
    const own = fitMean(rec.weightAM, rec.weightPM);
    const [y, m, d] = day.split('-').map(Number), last = own ? null : getLatestWeight(new Date(y, m - 1, d));
    const w = own || (last && last.value) || null;
    const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };

    set('fitTargetLabel', `Objectif ${fitFmt(target)} kg`);
    set('djTabWeight', own ? `${fitFmt(own)} kg` : 'Pas pesé ce jour');
    document.getElementById('fitBig').innerHTML = w ? `${fitFmt(w)}<small>kg</small>` : 'Aucun poids noté';
    document.getElementById('fitBig').classList.toggle('is-text', !w);
    const left = w ? w - target : 0;
    set('fitSub', !w ? 'Note ton poids du matin ou du soir juste en dessous.'
        : `${own ? (fitNum(rec.weightAM) && fitNum(rec.weightPM) ? 'Moyenne du jour' : fitNum(rec.weightAM) ? 'Ce matin-là' : 'Ce soir-là') : 'Dernier relevé, ' + journalDayLabel(last.date).toLowerCase()}. ${left > 0.05 ? `Encore ${fitFmt(left)} kg avant ${fitFmt(target)} kg.` : 'Objectif atteint.'}`);

    const pct = w && start > target ? Math.round(Math.min(1, Math.max(0, (start - w) / (start - target))) * 100) : 0;
    const bar = document.getElementById('fitBar');
    bar.hidden = !w;
    bar.setAttribute('aria-valuenow', pct);
    bar.firstElementChild.style.width = pct + '%';
    set('fitProgressText', w ? `${pct} % du chemin depuis ${fitFmt(start)} kg` : '');
    set('fitnessBMIValue', w ? `IMC ${fitFmt(w / (h * h))}, normal entre 18,5 et 25` : '');

    // Silhouettes : la verte est l'objectif, la rouge s'élargit ou s'affine avec le poids
    const red = document.getElementById('bonhommeRedBody');
    red.style.display = w ? '' : 'none';
    red.style.transform = `scaleX(${w ? Math.min(2, Math.max(0.4, 1 + (w - target) * 0.04)) : 1})`;
    drawFitnessChart();
}

/** Objectif de poids, modifiable à la main (gardé avec le reste, donc le même partout). */
function editFitTarget() {
    const f = fitData(), cur = f.targetWeight || 82;
    const v = prompt('Ton objectif de poids (kg) :', fitFmt(cur));
    if (v === null) return;
    const n = fitNum(v);
    if (!(n >= 30 && n <= 300)) { toast('Entre un poids entre 30 et 300 kg'); return; }
    f.targetWeight = Math.round(n * 10) / 10;
    save();
    renderAll();
    toast(`Objectif réglé sur ${fitFmt(f.targetWeight)} kg`);
}
function editWeightTarget() { editFitTarget(); }

// ---------- Courbes : une par mesure, chacune avec sa propre échelle ----------
function drawFitnessChart() {
    const recs = fitData().records, labels = [], weight = [], thigh = [], now = new Date();
    for (let i = 30; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), r = recs[localDateStr(d)] || {};
        labels.push(`${d.getDate()}/${d.getMonth() + 1}`);
        weight.push(fitMean(r.weightAM, r.weightPM));
        thigh.push(fitMean(r.thighAM, r.thighPM));
    }
    fitLine('fitnessChart', labels, weight, S.fitness.targetWeight || 82, 'kg');
    fitLine('thighChart', labels, thigh, S.fitness.targetThigh || 58, 'cm');
}

function fitLine(id, labels, values, target, unit) {
    const el = document.getElementById(id);
    if (!el) return;
    const known = values.filter(v => v !== null), last = values.reduce((a, v, i) => (v === null ? a : i), -1);
    const change = known.length > 1 ? known[known.length - 1] - known[0] : 0;
    document.getElementById(id + 'Note').textContent = !known.length ? 'aucun relevé depuis 30 jours'
        : known.length === 1 ? `${fitFmt(known[0])} ${unit}. Il faut deux relevés pour tracer la courbe.`
        : `${fitFmt(known[known.length - 1])} ${unit}, ${Math.abs(change) < 0.05 ? 'stable' : `${change < 0 ? '−' : '+'}${fitFmt(Math.abs(change))} ${unit}`} (objectif ${fitFmt(target)} ${unit} en pointillé)`;
    el.parentElement.hidden = known.length < 2;
    if (known.length < 2 || typeof Chart === 'undefined') return;
    const goal = values.map(() => target), radius = values.map((v, i) => (i === last ? 4 : 0));
    const c = fitCharts[id];
    if (c) {
        c.data.labels = labels;
        c.data.datasets[0].data = values; c.data.datasets[0].pointRadius = radius;
        c.data.datasets[1].data = goal;
        c.update('none');
        return;
    }
    const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
    const tick = { color: v('--text-secondary'), font: { family: 'Figtree', size: 12 } };
    fitCharts[id] = new Chart(el, {
        type: 'line',
        data: { labels, datasets: [
            { data: values, borderColor: '#f2f2f2', borderWidth: 2, tension: 0.3, spanGaps: true, pointRadius: radius, pointHoverRadius: 5, pointBackgroundColor: v('--brand-bright'), pointBorderColor: v('--bg-card'), pointBorderWidth: 2, pointHitRadius: 14 },
            { data: goal, borderColor: v('--text-secondary'), borderWidth: 1, borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0 }
        ] },
        options: {
            responsive: true, maintainAspectRatio: false, animation: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: { displayColors: false, filter: i => i.datasetIndex === 0, callbacks: { label: i => `${fitFmt(i.parsed.y)} ${unit}` } }
            },
            scales: {
                x: { ticks: { ...tick, maxTicksLimit: 5, maxRotation: 0 }, grid: { display: false }, border: { color: v('--border') } },
                y: { grace: '8%', ticks: { ...tick, maxTicksLimit: 5, callback: n => fitFmt(n) }, grid: { color: v('--border') }, border: { display: false } }
            }
        }
    });
}
