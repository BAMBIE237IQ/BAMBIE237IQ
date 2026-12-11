// ==================== ABONNEMENTS : OUTILS AVANCÉS ====================
// Relance à copier, renouvellement en 1 clic, historique des paiements, paiements partiels,
// places libres (Spotify), date de renouvellement des comptes, graphique CA, export Excel, classement.

// ----- Périodes payées (en cours + historique) -----
function subHistory(c) { return Array.isArray(c.history) ? c.history : Object.values(c.history || {}); }
function subPeriods(c) { return [c, ...subHistory(c)]; }

// ----- Paiements partiels : champ « Déjà payé » vide = tout payé -----
function subPaid(p) {
    const total = subAmount(p);
    if (p.paid === undefined || p.paid === null || String(p.paid).trim() === '') return total;
    const n = parseInt(String(p.paid).replace(/[^\d]/g, ''), 10) || 0;
    return Math.min(n, total);
}
function subDue(p) { return Math.max(0, subAmount(p) - subPaid(p)); }
function subDueChip(c) { const d = subDue(c); return d ? `<span class="due-chip" title="Paiement partiel">reste ${formatFCFA(d)}</span>` : ''; }
function subTotalPaid(c) { return subPeriods(c).reduce((s, p) => s + subPaid(p), 0); }
function fmtDateFr(s) { const [y, m, d] = String(s || '').split('-'); return d ? `${d}/${m}/${y}` : '—'; }

// ----- Fiche client : onglets Fiche / Historique + actions -----
function showSubTab(tab) {
    document.getElementById('subTabFiche').hidden = tab !== 'fiche';
    document.getElementById('subTabHist').hidden = tab !== 'hist';
    document.querySelectorAll('.sub-tabs-modal button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
}
function subModalExtras(id) {
    const c = id ? (S.subscriptions || []).find(x => x.id === id) : null;
    document.getElementById('subActions').hidden = !c;
    document.getElementById('subHistTabBtn').hidden = !c;
    document.getElementById('subPaid').value = c && c.paid !== undefined && c.paid !== null ? c.paid : '';
    const rm = document.getElementById('subRemind'); if (rm) rm.value = (c && c.remindOn) || '';
    showSubTab('fiche');
    if (!c) return;
    const hist = subHistory(c);
    document.getElementById('subHistTabBtn').textContent = `Historique (${hist.length + 1})`;
    const periods = [{ p: c, current: true }, ...hist.slice().reverse().map(p => ({ p, current: false }))];
    document.getElementById('subTabHist').innerHTML = `
        <div class="hist-total"><span>Total encaissé</span><strong>${formatFCFA(subTotalPaid(c))} FCFA</strong><small>${hist.length} renouvellement${hist.length > 1 ? 's' : ''}</small></div>
        ${periods.map(({ p, current }) => `<div class="hist-row${current ? ' current' : ''}">
            <div><strong>${fmtDateFr(p.start)} → ${p.end ? fmtDateFr(p.end) : 'à vie'}</strong><span>${escHtml(p.duration || '')}${current ? ' · en cours' : ''}</span></div>
            <div class="hist-amt"><strong>${subAmount(p) ? formatFCFA(subAmount(p)) : '—'}</strong>${subDue(p) ? `<span class="due-chip">reste ${formatFCFA(subDue(p))}</span>` : '<span class="paid-ok">payé</span>'}</div>
        </div>`).join('')}`;
}

// ----- Jour de relance personnalisé (clients qui ont du mal à payer) -----
function subRemindIn(days) {
    const el = document.getElementById('subRemind'); if (!el) return;
    if (!days) { el.value = ''; return; }
    const t = new Date(); t.setDate(t.getDate() + days);
    el.value = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

// ----- Message de relance prêt à copier -----
function subRelanceText(c) {
    const svc = typeof subSvcLabel === 'function' ? subSvcLabel(c.service) : subServiceName(c.service), d = subDaysLeft(c.end);
    const quand = d === null ? '' : d < 0 ? `a expiré le ${fmtDateFr(c.end)}` : d === 0 ? `se termine aujourd'hui (${fmtDateFr(c.end)})` : `se termine le ${fmtDateFr(c.end)} (dans ${d} jour${d > 1 ? 's' : ''})`;
    const months = parseInt(subDurationValue(c.duration), 10) || 1, due = subDue(c);
    return [
        `Bonjour ${c.name} 👋`,
        `Ton abonnement ${svc}${c.profile ? ` (profil ${c.profile})` : ''} ${quand}.`,
        subAmount(c) ? `Pour le renouveler ${months > 1 ? `${months} mois` : '1 mois'} : ${formatFCFA(subAmount(c))} FCFA.` : `Dis-moi si tu veux le renouveler.`,
        due ? `Il reste aussi ${formatFCFA(due)} FCFA à régler sur la période actuelle.` : '',
        `Réponds-moi pour continuer à en profiter sans coupure 🙏`
    ].filter(Boolean).join('\n');
}
function copyText(text, msg) {
    const done = () => toast(msg || 'Message copié ✓ Colle-le dans WhatsApp');
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done).catch(() => fallback());
    fallback();
    function fallback() {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { prompt('Copie ce message :', text); }
        ta.remove();
    }
}
function copySubRelance() {
    const c = (S.subscriptions || []).find(x => x.id === editingSubId);
    if (c) copyText(subRelanceText(c));
}

// ----- Renouveler : on choisit la durée (ex. 3 mois -> 1 mois), le montant et le début ; l'ancienne période part dans l'historique -----
function renewSub() {
    const c = (S.subscriptions || []).find(x => x.id === editingSubId);
    if (!c) return;
    if (subDurationValue(c.duration) === 'life') return toast('Abonnement à vie : rien à renouveler');
    const left = subDaysLeft(c.end);
    document.getElementById('renewTitle').textContent = `Renouveler ${c.name}`;
    document.getElementById('renewDuration').value = subDurationValue(c.duration);
    document.getElementById('renewAmount').value = subAmount(c) || '';
    document.getElementById('renewStart').value = c.end && left !== null && left >= 0 ? c.end : localDateStr();
    updateRenewEnd();
    document.getElementById('renewOverlay').classList.add('active');
}
function closeRenew() { document.getElementById('renewOverlay').classList.remove('active'); }
function updateRenewEnd() {
    const start = document.getElementById('renewStart').value, n = parseInt(document.getElementById('renewDuration').value, 10) || 1;
    document.getElementById('renewEnd').textContent = start ? fmtDateFr(addMonthsToDate(start, n)) : '—';
}
function confirmRenew() {
    const c = (S.subscriptions || []).find(x => x.id === editingSubId);
    if (!c) return closeRenew();
    const n = parseInt(document.getElementById('renewDuration').value, 10) || 1;
    const start = document.getElementById('renewStart').value || localDateStr(), end = addMonthsToDate(start, n);
    const amount = String(document.getElementById('renewAmount').value || '').replace(/[^\d]/g, '');
    const hist = subHistory(c).slice();
    hist.push({ start: c.start || '', end: c.end || '', duration: c.duration || '', code: c.code || '', paid: c.paid ?? '', renewedAt: new Date().toISOString() });
    Object.assign(c, { history: hist, start, end, duration: `${n} Mois`, code: amount || c.code || '', paid: '' });
    if (c.suspended) { delete c.suspended; delete c.suspendedAt; }
    save(); closeRenew(); closeSubModal(); renderAll();
    toast(`${c.name} renouvelé ${n} mois, jusqu'au ${fmtDateFr(end)} ✓`);
}

// ----- Infos par compte : places libres (Spotify, Netflix, Prime Video, Crunchyroll) et date de renouvellement chez le fournisseur -----
function subAccountMeta(service, acc) { return (S.subAccountMeta || {})[`${service}_${acc}`] || {}; }
function setSubAccountMeta(service, acc, patch) {
    if (!S.subAccountMeta) S.subAccountMeta = {};
    const k = `${service}_${acc}`, next = { ...subAccountMeta(service, acc), ...patch };
    for (const key of Object.keys(next)) if (next[key] === null || next[key] === '') delete next[key];
    if (Object.keys(next).length) S.subAccountMeta[k] = next; else delete S.subAccountMeta[k];
}
// Nombre max de clients par compte (places) : Spotify, Netflix, Prime Video, Crunchyroll. Valeur par défaut selon l'offre famille / multi-écrans.
const SLOT_DEFAULTS = [[/spotify/i, 6], [/netflix/i, 5], [/prime/i, 3], [/crunchy/i, 4]];
function slotDefault(service) { const t = `${service} ${subServiceName(service)}`; const hit = SLOT_DEFAULTS.find(([re]) => re.test(t)); return hit ? hit[1] : 0; }
function accountHasSlots(service) { return slotDefault(service) > 0; }
function activeClientsOn(service, acc) {
    return (S.subscriptions || []).filter(c => !c.suspended && c.service === service && Number(c.account) === Number(acc)
        && !(c.status && SUB_INACTIVE.test(c.status))
        && ((c.duration && /life|vie/i.test(c.duration)) || !c.end || (subDaysLeft(c.end) ?? 0) >= 0)).length;
}
function accountMetaChips(service, acc) {
    let h = '';
    if (accountHasSlots(service)) {
        const cap = subAccountMeta(service, acc).slots || slotDefault(service), used = activeClientsOn(service, acc), free = Math.max(0, cap - used);
        h += `<button class="acc-chip ${free ? 'ok' : 'full'}" onclick="editAccountSlots('${service}', ${acc})" title="${used} place(s) occupée(s) sur ${cap} — toucher pour changer le nombre de places">${free ? `${free} place${free > 1 ? 's' : ''} libre${free > 1 ? 's' : ''}` : 'Complet'} · ${used}/${cap}</button>`;
    }
    return h;
}
function editAccountSlots(service, acc) {
    const cur = subAccountMeta(service, acc).slots || slotDefault(service);
    const v = prompt(`Nombre maximum de clients sur « ${subAccountLabel(service, acc)} » :`, String(cur));
    if (v === null) return;
    const n = parseInt(v, 10);
    if (!(n > 0 && n < 100)) return toast('⚠ Entre un nombre de places valide');
    setSubAccountMeta(service, acc, { slots: n }); save(); renderSubscriptions();
}
function parseFrDate(v) {
    v = String(v || '').trim();
    let m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? v : null;
}
function editAccountRenew(service, acc) {
    const r = subAccountMeta(service, acc).renew, d = r ? subDaysLeft(r) : null;
    // Échéance proche ou passée : on propose directement le mois suivant (compte repayé)
    const suggestion = r ? (d !== null && d <= 3 ? addMonthsToDate(r, 1) : r) : '';
    const v = prompt(`Date de renouvellement de « ${subAccountLabel(service, acc)} » chez le fournisseur (JJ/MM/AAAA).${r && d !== null && d <= 3 ? '\nCompte repayé ? La date du mois suivant est proposée.' : ''}\nLaisse vide pour retirer.`, suggestion ? fmtDateFr(suggestion) : '');
    if (v === null) return;
    if (!v.trim()) { setSubAccountMeta(service, acc, { renew: null }); save(); renderAll(); return toast('Date retirée'); }
    const iso = parseFrDate(v);
    if (!iso) return toast('⚠ Date invalide (ex : 27/10/2026)');
    setSubAccountMeta(service, acc, { renew: iso }); save(); renderAll();
    toast(`Renouvellement du compte : ${fmtDateFr(iso)} ✓`);
}
// Comptes à repayer dans les 3 jours (ou en retard) : affichés dans la cloche
function getAccountRenewAlerts() {
    return [];   // date de renouvellement des comptes retirée
}
function _oldAccountRenewAlerts() {
    const out = [], svcs = subServices();
    for (const id in svcs) for (const acc of svcs[id].accounts) {
        const r = subAccountMeta(id, acc).renew;
        if (!r) continue;
        const diff = subDaysLeft(r);
        if (diff === null || diff > 3 || diff < -30) continue;
        out.push({ service: id, acc, date: r, diff });
    }
    return out.sort((a, b) => a.diff - b.diff);
}
function openAccountFromNotif(service) { closeNotifPanel(); switchView('subscriptions'); setSubFilter(service); }

// ----- Graphique CA / bénéfice sur 12 mois (panneau CA) -----
let caChartInst = null;
function renderCAChart() {
    const canvas = document.getElementById('caChart');
    if (!canvas || typeof Chart === 'undefined') return;
    const labels = [], ca = [], profit = [];
    for (let i = 11; i >= 0; i--) {
        const d = new Date(caYear, caMonth - i, 1), r = computeSubCA(d.getFullYear(), d.getMonth());
        labels.push(MONTHS[d.getMonth()].slice(0, 3).toLowerCase());
        ca.push(Math.round(r.total)); profit.push(Math.round(r.profit));
    }
    if (caChartInst) caChartInst.destroy();
    caChartInst = new Chart(canvas.getContext('2d'), {
        data: {
            labels,
            datasets: [
                { type: 'bar', label: 'CA', data: ca, backgroundColor: ca.map((_, i) => i === 11 ? '#ff3d4a' : 'rgba(216,24,34,.55)'), borderRadius: 6, maxBarThickness: 26 },
                { type: 'line', label: 'Bénéfice', data: profit, borderColor: '#3ddc84', backgroundColor: '#3ddc84', borderWidth: 2, pointRadius: 2, tension: .3 }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { labels: { color: '#a8a8a8', boxWidth: 12, font: { family: 'Figtree', weight: 600 } } }, tooltip: { callbacks: { label: c => ` ${c.dataset.label} : ${formatFCFA(c.parsed.y)} FCFA` } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: '#a8a8a8', font: { family: 'Figtree' } } },
                y: { grid: { color: 'rgba(255,255,255,.06)' }, ticks: { color: '#6e6e6e', callback: v => Math.abs(v) >= 1000 ? (v / 1000) + 'k' : v } }
            }
        }
    });
}
// Reste à encaisser (paiements partiels en cours)
function renderCADue() {
    const el = document.getElementById('caDue');
    if (!el) return;
    const list = (S.subscriptions || []).filter(c => subDue(c) > 0);
    const total = list.reduce((s, c) => s + subDue(c), 0);
    el.innerHTML = total ? `Reste à encaisser : <strong>${formatFCFA(total)} FCFA</strong> · ${list.length} client${list.length > 1 ? 's' : ''} (${list.map(c => escHtml(c.name)).slice(0, 4).join(', ')}${list.length > 4 ? '…' : ''})` : '';
    el.hidden = !total;
}

// ----- Export Excel (CSV lisible directement par Excel) -----
function exportSubsExcel() {
    const head = ['Service', 'Compte', 'Profil', 'Client', 'Statut', 'Durée', 'Début', 'Fin', 'Jours restants', 'Montant', 'Payé', 'Reste', 'Renouvellements', 'Total encaissé'];
    const rows = (S.subscriptions || []).map(c => [
        subServiceName(c.service), c.account ? subAccountLabel(c.service, c.account) : '', c.profile || '', c.name || '', c.status || '', c.duration || '',
        fmtDateFr(c.start), c.end ? fmtDateFr(c.end) : '', c.end ? (subDaysLeft(c.end) ?? '') : '',
        subAmount(c), subPaid(c), subDue(c), subHistory(c).length, subTotalPaid(c)
    ]);
    const cell = v => { const s = String(v ?? ''); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = '﻿' + [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `abonnements-${localDateStr()}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Export Excel téléchargé ✓');
}

// ----- Paramètres : classement des clients -----
function openSubSettings() {
    const all = (S.subscriptions || []).map(c => ({ c, total: subTotalPaid(c), renew: subHistory(c).length }));
    const top = all.filter(x => x.total > 0).sort((a, b) => b.total - a.total).slice(0, 10);
    const lost = all.filter(x => x.c.end && !(x.c.duration && /life|vie/i.test(x.c.duration)) && (subDaysLeft(x.c.end) ?? 0) < -7 && !(x.c.status && SUB_INACTIVE.test(x.c.status)))
        .sort((a, b) => (a.c.end || '').localeCompare(b.c.end || ''));
    const row = (x, i, extra) => `<button class="rank-row" onclick="closeSubSettings(); setSubFilter('${escAttr(x.c.service)}'); openSubModal('${escAttr(x.c.id)}')">
        <span class="rank-pos${i === 0 ? ' gold' : ''}">${i + 1}</span>
        <span class="rank-main"><strong>${escHtml(x.c.name)}</strong><span>${escHtml(subAlertTitle(x.c))}${extra ? ' · ' + extra : ''}</span></span>
        <span class="rank-val">${formatFCFA(x.total)}</span>
    </button>`;
    const mode = caMode();
    document.getElementById('subSettingsBody').innerHTML = `
        <h3 class="set-title">Calcul du chiffre d'affaires</h3>
        <p class="set-hint">Au paiement est prioritaire : il ne divise jamais le montant par le nombre de mois, et il remplace les deux autres règles pour les paiements qu’il couvre. Le prorata, lui, répartit chaque part sur les jours de chaque mois.</p>
        <div class="ca-modes">
            <button class="ca-mode${mode === 'cash' ? ' active' : ''}" onclick="setCAMode('cash')"><strong><span class="material-icons-outlined ca-ic">payments</span> Au paiement</strong><span>Tout le montant compte en entier le mois où le client paie. Il n’est pas divisé : 5 000 payés pour 2 mois comptent 5 000 ce mois-là, et zéro les mois suivants. Ce mode est prioritaire sur la division par nombre de mois.</span></button>
            <button class="ca-mode${mode === 'entry' ? ' active' : ''}" onclick="setCAMode('entry')"><strong><span class="material-icons-outlined ca-ic">account_balance_wallet</span> Tout au mois d’entrée</strong><span>Tout le montant compte une seule fois, le mois où le client entre. Il n’est pas divisé, et le mois suivant ce paiement compte zéro. La date de fin reste affichée.</span></button>
            <button class="ca-mode${mode === 'split' ? ' active' : ''}" onclick="setCAMode('split')"><strong><span class="material-icons-outlined ca-ic">drag_handle</span> Parts égales par mois</strong><span>Le montant est divisé par le nombre de mois de l’abonnement, et chaque part compte en entier dans son mois, à parts égales : 5 000 pour 2 mois = 2 500 + 2 500. Pas de prorata de jours.</span></button>
            <button class="ca-mode${mode === 'days' ? ' active' : ''}" onclick="setCAMode('days')"><strong><span class="material-icons-outlined ca-ic">calendar_month</span> Au prorata jour à jour</strong><span>Chaque part mensuelle est répartie selon les jours de chaque mois (du 10 sept. au 10 oct. : 21 jours en septembre, 9 en octobre).</span></button>
        </div>
        <h3 class="set-title">Meilleurs clients</h3>
        <p class="set-hint">Classés par total encaissé, renouvellements compris.</p>
        <div class="rank-list">${top.length ? top.map((x, i) => row(x, i, `${x.renew} renouvellement${x.renew > 1 ? 's' : ''}`)).join('') : '<div class="notif-empty">Aucun paiement enregistré pour l’instant.</div>'}</div>
        <h3 class="set-title">À reconquérir</h3>
        <p class="set-hint">Expirés depuis plus de 7 jours sans renouvellement.</p>
        <div class="rank-list">${lost.length ? lost.slice(0, 10).map((x, i) => row(x, i, `expiré le ${fmtDateFr(x.c.end)}`)).join('') : '<div class="notif-empty">Aucun client perdu 👍</div>'}</div>
        <button class="btn ca-btn set-export" onclick="exportSubsExcel()"><span class="material-icons-outlined">download</span> Exporter tous les abonnements (Excel)</button>`;
    document.getElementById('subSettingsOverlay').classList.add('active');
}
function closeSubSettings() { document.getElementById('subSettingsOverlay').classList.remove('active'); }

// ----- Réabonnements : qui a renouvelé, mois par mois -----
// Une période payée suivie d'une nouvelle période commencée au plus 30 jours après sa fin = réabonnement.
const RENEW_GRACE_DAYS = 30;
function dayNum(s) { const [y, m, d] = String(s || '').split('-').map(Number); return y && m && d ? Math.round(new Date(y, m - 1, d) / 86400000) : null; }
// Même client = même nom sur le même service (bouton Renouveler, ou client recréé avec le même nom)
function subNormName(n) { return String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function subRenewEvents() {
    const chains = {};
    for (const c of S.subscriptions || []) {
        if (c.duration && /life|vie/i.test(c.duration)) continue;
        const k = c.service + '|' + subNormName(c.name);
        for (const p of subPeriods(c)) if (p.start && p.end) (chains[k] = chains[k] || []).push({ c, p });
    }
    const ended = [];   // { c, end, renewed }
    for (const list of Object.values(chains)) {
        list.sort((x, y) => x.p.start.localeCompare(y.p.start));
        list.forEach((it, i) => {
            const nx = list[i + 1], e = dayNum(it.p.end);
            const renewed = nx && nx.p.start > it.p.start && dayNum(nx.p.start) <= e + RENEW_GRACE_DAYS ? nx.p : null;
            ended.push({ c: renewed ? nx.c : it.c, p: it.p, end: e, endStr: it.p.end, renewed });
        });
    }
    return ended;
}
function computeRenewals(y, m) {
    const ev = subRenewEvents(), t = new Date(), today = Math.round(new Date(t.getFullYear(), t.getMonth(), t.getDate()) / 86400000);
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const due = ev.filter(e => e.endStr.slice(0, 7) === key);
    const renewed = due.filter(e => e.renewed);
    const pending = due.filter(e => !e.renewed && !e.c.suspended && e.end + RENEW_GRACE_DAYS >= today && !(e.c.status && SUB_INACTIVE.test(e.c.status)));
    const lost = due.filter(e => !e.renewed && !pending.includes(e));
    // volume : nouvelles périodes (renouvellements) qui commencent ce mois-ci
    const volume = ev.filter(e => e.renewed && e.renewed.start.slice(0, 7) === key);
    const decided = renewed.length + lost.length;
    return { due, renewed, pending, lost, volume, rate: decided ? Math.round(renewed.length / decided * 100) : null };
}
// Présents le mois passé ET ce mois-ci = réabonnement (chaque mois, tous les services). Les « à vie » sont exclus.
function subStayers(y, m) {
    const mk = (yy, mm) => `${yy}-${String(mm + 1).padStart(2, '0')}`;
    const pd = new Date(y, m - 1, 1), prevKey = mk(pd.getFullYear(), pd.getMonth()), curKey = mk(y, m);
    const at = key => {
        const set = new Map();
        for (const c of S.subscriptions || []) {
            if (c.duration && /life|vie/i.test(c.duration)) continue;
            for (const p of subPeriods(c)) if (p.start && p.end && p.start.slice(0, 7) <= key && p.end.slice(0, 7) >= key) set.set(c.service + '|' + subNormName(c.name), c.name);
        }
        return set;
    };
    const before = at(prevKey), now = at(curKey), out = [];
    for (const [k, name] of now) if (before.has(k)) out.push(name);
    return out;
}
function renderCARenew() {
    const el = document.getElementById('caRenew');
    if (!el) return;
    const cur = computeRenewals(caYear, caMonth), pd = new Date(caYear, caMonth - 1, 1), prev = computeRenewals(pd.getFullYear(), pd.getMonth());
    const diff = cur.volume.length - prev.volume.length;
    const bars = [];
    for (let i = 5; i >= 0; i--) { const d = new Date(caYear, caMonth - i, 1); bars.push({ label: ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'][d.getMonth()], n: computeRenewals(d.getFullYear(), d.getMonth()).volume.length, on: i === 0 }); }
    const max = Math.max(1, ...bars.map(b => b.n));
    const names = l => l.map(e => escHtml(e.c.name || 'Client')).join(', ');
    el.innerHTML = `
        <div class="renew-head"><span class="material-icons-outlined">history</span> Réabonnements</div>
        <div class="renew-kpis">
            <div><span>Réabonnés ce mois</span><strong>${cur.volume.length}</strong><small class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff === 0 ? 'comme' : (diff > 0 ? '+' : '−') + Math.abs(diff)} vs ${MONTHS[pd.getMonth()].toLowerCase()} (${prev.volume.length})</small></div>
            <div><span>Taux de réabonnement</span><strong>${cur.rate === null ? '—' : cur.rate + ' %'}</strong><small>${cur.renewed.length} sur ${cur.renewed.length + cur.lost.length} échéance${cur.renewed.length + cur.lost.length > 1 ? 's' : ''} du mois</small></div>
        </div>
        <div class="renew-bars">${bars.map(b => `<div class="renew-bar${b.on ? ' on' : ''}" title="${b.n} réabonnement${b.n > 1 ? 's' : ''}"><span style="height:${Math.round(b.n / max * 100)}%"></span><b>${b.n}</b><small>${b.label}</small></div>`).join('')}</div>
        ${cur.renewed.length ? `<p class="renew-line ok"><span class="material-icons-outlined">check_circle</span> Réabonnés : ${names(cur.renewed)}</p>` : ''}
        ${(() => { const st = subStayers(caYear, caMonth); return `<p class="renew-line ok"><span class="material-icons-outlined">repeat</span> Restés depuis ${MONTHS[pd.getMonth()].toLowerCase()} : ${st.length}${st.length ? ' · ' + escHtml(st.join(', ')) : ''}</p>`; })()}
        ${cur.pending.length ? `<p class="renew-line wait"><span class="material-icons-outlined">history</span> En attente : ${names(cur.pending)}</p>` : ''}
        ${cur.lost.length ? `<p class="renew-line lost"><span class="material-icons-outlined">cancel</span> Pas renouvelé : ${names(cur.lost)}</p>` : ''}
        ${!cur.due.length && !cur.volume.length ? '<p class="renew-line">Aucune échéance ce mois-ci.</p>' : ''}`;
}
