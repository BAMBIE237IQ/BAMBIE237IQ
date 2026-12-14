// ==================== SUBSCRIPTIONS ====================
// Services et comptes modifiables (enregistrés dans S.subServices, synchronisés).
// Valeurs de départ = l'ancienne configuration fixe.
const DEFAULT_SUB_SERVICES = {
    netflix: { name: 'Netflix', accounts: [1, 2, 3, 4], hasProfiles: true },
    spotify: { name: 'Spotify', accounts: [1, 2], hasProfiles: false },
    prime: { name: 'Prime Video', accounts: [1], hasProfiles: false },
    proton: { name: 'ProtonVPN', accounts: [1], hasProfiles: false }
};
// Seuls ces services ont des profils (choix de l'utilisateur) : Netflix, Prime Video, Crunchyroll
function serviceNeedsProfiles(id, name) { return /netflix|prime|crunchy/i.test(String(id) + ' ' + String(name || '')); }

const SUB_PROFILES = ['Rouge', 'Violet', 'Jaune', 'Vert', 'Blanc'];

function subServices() {
    if (!S.subServices || typeof S.subServices !== 'object' || !Object.keys(S.subServices).length) {
        S.subServices = JSON.parse(JSON.stringify(DEFAULT_SUB_SERVICES));
    }
    // Firebase peut renvoyer les tableaux sous forme d'objets : on normalise
    for (const id in S.subServices) {
        const sv = S.subServices[id];
        sv.accounts = (Array.isArray(sv.accounts) ? sv.accounts : Object.values(sv.accounts || {})).map(Number).filter(n => n > 0);
        sv.hasProfiles = serviceNeedsProfiles(id, sv.name);
    }
    return S.subServices;
}
// Ordre des services choisi par l'utilisateur (champ « order » : la base ne garde pas l'ordre des clés)
function subServiceIds() {
    const svcs = subServices(), ids = Object.keys(svcs);
    return ids.sort((a, b) => (svcs[a].order ?? 1e3 + ids.indexOf(a)) - (svcs[b].order ?? 1e3 + ids.indexOf(b)));
}
function setSubServiceOrder(ids) { const svcs = subServices(); ids.forEach((id, i) => { if (svcs[id]) svcs[id].order = i; }); }
function subServiceName(id) { const sv = subServices()[id]; return sv ? sv.name : (id || ''); }
// Nom affiché d'un compte : le nom personnalisé s'il existe, sinon "Service · Compte N"
function subAccountLabel(service, acc) {
    const custom = S.subAccountNames && S.subAccountNames[`${service}_${acc}`];
    return custom || `${subServiceName(service)} · Compte ${acc}`;
}
function subClientsOf(service, acc) {
    return (S.subscriptions || []).filter(c => c.service === service && (acc === undefined || Number(c.account) === Number(acc)));
}

function renderSubTabs() {
    const box = document.getElementById('subTabs');
    if (!box) return;
    const svcs = subServices();
    if (!svcs[subFilter]) subFilter = subServiceIds()[0];
    box.innerHTML = subServiceIds().map(id => `<button class="nav-tab sub-tab-btn${id === subFilter ? ' active' : ''}" data-svc="${escAttr(id)}" onclick="setSubFilter(this.dataset.svc)">${escHtml(svcs[id].name)} <span class="sub-tab-count">${subClientsOf(id).filter(c => !c.suspended).length}</span></button>`).join('')
        + `<button class="nav-tab sub-tab-add" onclick="addSubService()"><span class="material-icons-outlined">add</span> Service</button>`;
    initSubTabDrag(box);
}

function setSubFilter(f) {
    subFilter = f;
    renderSubscriptions();
}

function addSubService() {
    const name = (prompt('Nom du nouveau service (ex : Disney+, YouTube Premium, Canva) :') || '').trim();
    if (!name) return;
    const svcs = subServices();
    if (Object.values(svcs).some(sv => sv.name.toLowerCase() === name.toLowerCase())) return toast('Ce service existe déjà');
    let id = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '') || 'service';
    const base = id; let i = 2;
    while (svcs[id]) id = base + i++;
    const hasProfiles = serviceNeedsProfiles(id, name);
    svcs[id] = { name, accounts: [1], hasProfiles, order: subServiceIds().length };
    subFilter = id;
    save(); renderSubscriptions();
    toast(`Service ${name} ajouté ✓`);
}

function removeSubService(id) {
    const n = subClientsOf(id).length;
    if (n) return toast(`Impossible : ${n} client${n > 1 ? 's' : ''} dans ce service. Supprime-les ou change-les de service d'abord.`);
    if (Object.keys(subServices()).length <= 1) return toast('Garde au moins un service');
    if (!confirm(`Supprimer le service ${subServiceName(id)} et tous ses comptes ?`)) return;
    delete S.subServices[id];
    for (const k of Object.keys(S.subAccountNames || {})) if (k.startsWith(id + '_')) delete S.subAccountNames[k];
    for (const k of Object.keys(S.subAccountCosts || {})) if (k.startsWith(id + '_')) delete S.subAccountCosts[k];
    subFilter = subServiceIds()[0];
    save(); renderSubscriptions();
    toast('Service supprimé');
}

// ----- Coût d'achat mensuel d'un compte (saisi à la main) -----
// Stocké dans S.subAccountCosts["service_compte"] = { changes: { "AAAA-MM": montant, … }, amount, since } :
// historique mensuel. Un coût saisi vaut à partir de son mois et jusqu'au changement suivant ; les mois
// passés ne sont jamais modifiés. Après le 25 du mois, le mois en cours est figé : une modification
// ne vaut qu'à partir du mois suivant. (Aucun écran pour ça : règle interne.)
const COST_FREEZE_DAY = 25;
function subCostChanges(c) {
    if (!c) return {};
    if (c.changes && typeof c.changes === 'object') return c.changes;
    return c.amount > 0 ? { [c.since || monthKey(new Date().getFullYear(), new Date().getMonth())]: c.amount } : {};   // anciennes données
}
// Coût du compte pour un mois donné (clé « AAAA-MM ») : valeur du dernier changement enregistré jusque-là
function subCostAt(service, acc, key) {
    const ch = subCostChanges(S.subAccountCosts && S.subAccountCosts[`${service}_${acc}`]);
    let best = null;
    for (const k of Object.keys(ch)) if (k <= key && (best === null || k > best)) best = k;
    return best === null ? 0 : Number(ch[best]) || 0;
}
function subAccountCost(service, acc) {
    const t = new Date(), amount = subCostAt(service, acc, monthKey(t.getFullYear(), t.getMonth()));
    return amount > 0 ? { amount } : null;
}
function accountCostChip(service, acc) {
    const c = subAccountCost(service, acc);
    return `<button class="acc-cost${c ? '' : ' empty'}" onclick="editAccountCost('${service}', ${acc})" title="Coût d'achat mensuel du compte">${c ? `Coût : ${formatFCFA(c.amount)} / mois` : '+ Coût d’achat'}</button>`;
}
// Mois proposé par défaut : ce mois-ci (le suivant après le 25) ; on peut choisir un autre mois d'achat au calendrier
function defaultCostMonth() { const t = new Date(), nx = new Date(t.getFullYear(), t.getMonth() + 1, 1); return t.getDate() > COST_FREEZE_DAY ? monthKey(nx.getFullYear(), nx.getMonth()) : monthKey(t.getFullYear(), t.getMonth()); }
let accCostTarget = null;
function editAccountCost(service, acc) {
    accCostTarget = { service, acc };
    const c = subAccountCost(service, acc);
    document.getElementById('accCostTitle').textContent = `Coût de « ${subAccountLabel(service, acc)} »`;
    document.getElementById('accCostAmount').value = c ? c.amount : '';
    document.getElementById('accCostMonth').value = defaultCostMonth();
    // jour de paiement actuel, s'il existe (reporté d'un mois à l'autre, même logique que le coût)
    const meta = S.subAccountCosts && S.subAccountCosts[`${service}_${acc}`];
    document.getElementById('accCostPayDay').value = meta && meta.payDay ? meta.payDay : '';
    document.getElementById('accCostOverlay').classList.add('active');
}
function closeAccCost() { document.getElementById('accCostOverlay').classList.remove('active'); accCostTarget = null; }
function confirmAccCost() {
    if (!accCostTarget) return;
    const { service, acc } = accCostTarget;
    const n = parseInt(String(document.getElementById('accCostAmount').value).replace(/[^\d]/g, ''), 10);
    const mv = document.getElementById('accCostMonth').value;
    const from = /^\d{4}-\d{2}$/.test(mv) ? mv : defaultCostMonth();   // mois d'achat choisi
    if (!S.subAccountCosts) S.subAccountCosts = {};
    const key = `${service}_${acc}`;
    closeAccCost();
    const changes = Object.assign({}, subCostChanges(S.subAccountCosts[key]));
    changes[from] = n || 0;
    const keys = Object.keys(changes).sort();
    const pdv = parseInt(document.getElementById('accCostPayDay').value, 10);
    const payDay = pdv >= 1 && pdv <= 31 ? pdv : 0;
    S.subAccountCosts[key] = { changes, amount: changes[keys[keys.length - 1]] || 0, since: keys[0], payDay };
    save(); renderSubscriptions();
    toast(n ? 'Coût du compte enregistré ✓' : 'Coût retiré');
}

function addSubAccount(service) {
    const sv = subServices()[service];
    if (!sv) return;
    const next = sv.accounts.length ? Math.max(...sv.accounts) + 1 : 1;
    const name = prompt(`Nom du nouveau compte ${sv.name} (laisse vide pour « Compte ${next} ») :`);
    if (name === null) return;
    sv.accounts.push(next);
    if (name.trim()) { if (!S.subAccountNames) S.subAccountNames = {}; S.subAccountNames[`${service}_${next}`] = name.trim(); }
    save(); renderSubscriptions();
    toast('Compte ajouté ✓');
}

function removeSubAccount(service, acc) {
    const n = subClientsOf(service, acc).length;
    if (n) return toast(`Impossible : ${n} client${n > 1 ? 's' : ''} sur ce compte. Supprime-les ou déplace-les d'abord.`);
    if (!confirm(`Supprimer le compte « ${subAccountLabel(service, acc)} » ?`)) return;
    const sv = subServices()[service];
    sv.accounts = sv.accounts.filter(a => Number(a) !== Number(acc));
    if (S.subAccountNames) delete S.subAccountNames[`${service}_${acc}`];
    if (S.subAccountCosts) delete S.subAccountCosts[`${service}_${acc}`];
    save(); renderSubscriptions();
    toast('Compte supprimé');
}

// Recherche : un client de n'importe quel service (nom, profil, téléphone, note)
let subSearchText = '';
function setSubSearch(v) {
    subSearchText = String(v || '').trim();
    const clear = document.querySelector('.sub-search-clear'); if (clear) clear.hidden = !subSearchText;
    renderSubscriptions();
}
function subSearchResults(q) {
    const n = s => String(s || '').toLowerCase();
    return (S.subscriptions || []).filter(c => [c.name, c.profile, c.contact, c.note, c.code].some(v => n(v).includes(q)))
        .sort((a, b) => n(a.name).localeCompare(n(b.name)));
}
function renderSubSearch(c, q) {
    const list = subSearchResults(q.toLowerCase());
    c.innerHTML = `<div class="sub-search-head">${list.length} résultat${list.length > 1 ? 's' : ''} pour « ${escHtml(q)} »</div>` + (list.length ? `<div class="sub-table-wrapper"><table class="sub-table"><thead><tr>
        <th>Client</th><th>Service</th><th>Compte</th><th>Profil</th><th>Statut</th><th>Fin</th><th>Jours restants</th><th>Facturation</th></tr></thead><tbody>` +
        list.map(x => `<tr onclick="openSubModal('${escAttr(x.id)}')"><td style="font-weight:600;">${escHtml(x.name)}</td><td>${escHtml(subServiceName(x.service))}</td><td>${escHtml(x.account ? subAccountLabel(x.service, x.account) : '')}</td><td>${escHtml(x.profile || '—')}</td><td>${escHtml(x.status || '')}</td><td>${x.end || '-'}</td><td>${subDaysChip(x) || '—'}</td><td>${escHtml(x.code || '-')}</td></tr>`).join('') +
        `</tbody></table></div>` : '<div class="empty">Aucun client trouvé.</div>');
}
function renderSubscriptions() {
    const c = document.getElementById('subContent');
    renderSubTabs();
    if (subSearchText) return renderSubSearch(c, subSearchText);
    const conf = subServices()[subFilter];
    let html = '<div class="sub-grid">';

    for (const acc of conf.accounts) {
        const accName = subAccountLabel(subFilter, acc);
        
        html += `<div class="sub-card" data-acc="${acc}">
            <div class="sub-card-header">
                <span class="sub-card-title">
                    <button class="sub-drag" data-acc="${acc}" aria-label="Déplacer le compte ${escAttr(accName)} (glisser, ou flèches haut/bas)" title="Glisser pour changer l'ordre">
                        <span class="material-icons-outlined">drag_indicator</span>
                    </button>
                    <span>${escHtml(accName)}</span>
                    ${accountCostChip(subFilter, acc)}
                    ${accountMetaChips(subFilter, acc)}
                </span>
                <span class="sub-card-actions">
                    <button class="btn" style="padding:4px 8px;" onclick="renameSubAccount('${subFilter}', ${acc})" aria-label="Renommer le compte" title="Renommer">
                        <span class="material-icons-outlined" style="font-size:14px;">edit</span>
                    </button>
                    <button class="btn" style="padding:4px 8px;" onclick="removeSubAccount('${subFilter}', ${acc})" aria-label="Supprimer le compte" title="Supprimer le compte">
                        <span class="material-icons-outlined" style="font-size:14px;">delete</span>
                    </button>
                </span>
            </div>
            <div class="sub-table-wrapper">
                <table class="sub-table">
                    <thead>
                        <tr>
                            ${conf.hasProfiles ? '<th class="th-prof" title="Profil">Pr.</th>' : ''}
                            <th>Noms</th>
                            <th>Statut</th>
                            <th class="th-dur">Durée</th>
                            <th class="th-start">Début</th>
                            <th>Fin</th>
                            <th class="th-days">Jours restants</th>
                            <th>Facturation</th>
                            <th>État</th>
                            <th class="th-act"></th>
                        </tr>
                    </thead>
                    <tbody>`;
        
        if (conf.hasProfiles) {
            const custom = (S.subscriptions || []).filter(x => !x.suspended && x.service === subFilter && Number(x.account) === Number(acc) && x.profile && !SUB_PROFILES.includes(x.profile)).map(x => x.profile);
            const profiles = [...SUB_PROFILES, ...new Set(custom)];
            if ((S.subscriptions || []).some(x => !x.suspended && x.service === subFilter && Number(x.account) === Number(acc) && !x.profile)) profiles.push('__none__');
            let hasData = false;
            for (const p of profiles) {
                const rows = getSubClientsRowsHtml(subFilter, acc, p);
                if (rows) { html += rows; hasData = true; }
            }
            if (!hasData) html += `<tr><td colspan="10" style="text-align:center; color:#6b7280; font-style:italic;">Aucun client enregistré</td></tr>`;
        } else {
            const rows = getSubClientsRowsHtml(subFilter, acc, null);
            if (rows) html += rows;
            else html += `<tr><td colspan="9" style="text-align:center; color:#6b7280; font-style:italic;">Aucun client enregistré</td></tr>`;
        }

        html += `       </tbody>
                </table>
            </div>
        </div>`;
    }
    html += `<button class="sub-add-account" onclick="addSubAccount('${subFilter}')"><span class="material-icons-outlined">add</span> Ajouter un compte ${escHtml(conf.name)}</button>`;
    html += '</div>';
    html += oldClientsHtml(subFilter);
    html += `<div class="sub-service-foot"><button class="sub-remove-service" onclick="removeSubService('${subFilter}')">Supprimer le service ${escHtml(conf.name)}</button></div>`;
    c.innerHTML = html;
    initSubAccountDrag();
}

// ----- Clients suspendus : abonnement terminé, non renouvelé -----
// Ils quittent les tableaux des comptes (et les rappels) mais restent dans l'historique et le CA.
let oldClientsOpen = false;
function suspendSub(id) {
    const c = (S.subscriptions || []).find(x => String(x.id) === String(id)); if (!c) return;
    c.suspended = true; c.suspendedAt = new Date().toISOString().slice(0, 10);
    save(); renderSubscriptions();
    toast(`${c.name} déplacé dans Anciens clients`);
}
function reactivateSub(id) {
    const c = (S.subscriptions || []).find(x => String(x.id) === String(id)); if (!c) return;
    delete c.suspended; delete c.suspendedAt;
    save(); renderSubscriptions();
    toast(`${c.name} réactivé ✓`);
}
function toggleOldClients() { oldClientsOpen = !oldClientsOpen; renderSubscriptions(); }
function oldClientsHtml(service) {
    const list = (S.subscriptions || []).filter(c => c.suspended && c.service === service)
        .sort((a, b) => String(b.suspendedAt || b.end || '').localeCompare(String(a.suspendedAt || a.end || '')));
    if (!list.length) return '';
    return `<div class="old-clients${oldClientsOpen ? ' open' : ''}">
        <button class="old-head" onclick="toggleOldClients()"><span class="material-icons-outlined">history</span> Anciens clients <span class="sub-tab-count">${list.length}</span><span class="material-icons-outlined old-caret">expand_more</span></button>
        ${oldClientsOpen ? `<div class="old-list">${list.map(c => `<div class="old-row" onclick="openSubModal('${c.id}')">
            <span class="old-main"><strong>${escHtml(c.name)}</strong><span>${escHtml(subAccountLabel(c.service, c.account))}${c.profile ? ' · ' + escHtml(c.profile) : ''} · fin ${c.end || '—'}${c.suspendedAt ? ' · suspendu le ' + c.suspendedAt : ''}</span></span>
            <button class="btn old-react" onclick="event.stopPropagation(); reactivateSub('${c.id}')"><span class="material-icons-outlined">play_circle</span> Réactiver</button>
        </div>`).join('')}</div>` : ''}
    </div>`;
}

// Pastille « jours restants » affichée à côté de la date de fin
function subDaysChip(c) {
    if (!c.end || (c.duration && /life|vie/i.test(c.duration))) return '';
    const d = subDaysLeft(c.end);
    if (d === null) return '';
    const jrs = n => `${n} ${n > 1 ? 'jrs' : 'jr'}`; // abrégé pour un affichage compact
    if (d < 0) return `<span class="days-left expired" title="Expiré depuis ${jrs(-d)}">exp. ${jrs(-d)}</span>`;
    if (d === 0) return '<span class="days-left today" title="Dernier jour">auj.</span>';
    return `<span class="days-left${d <= 5 ? ' soon' : ''}" title="${jrs(d)} restants">${jrs(d)}</span>`;
}

function getSubClientsRowsHtml(service, acc, profile) {
    let clients = S.subscriptions.filter(s => !s.suspended && s.service === service && s.account == acc && (profile === '__none__' ? !s.profile : profile ? s.profile === profile : true));
    if (!clients.length) return '';
    
    let html = '';
    const today = new Date();
    today.setHours(0,0,0,0);

    // Sort by End Date (soonest expiring first)
    clients.sort((a,b) => {
        if (!a.end) return 1;
        if (!b.end) return -1;
        return new Date(a.end) - new Date(b.end);
    });

    for (const c of clients) {
        let badgeClass = 'active';
        let badgeText = 'Actif';
        let diffDays = 999;
        
        if (c.end) {
            const endD = new Date(c.end);
            endD.setHours(0,0,0,0);
            diffDays = Math.ceil((endD - today) / (1000 * 60 * 60 * 24));
            if (diffDays < 0) { badgeClass = 'expired'; badgeText = 'Expiré'; }
            else if (diffDays <= 5) { badgeClass = 'warning'; badgeText = `J-${diffDays}`; }
            if (diffDays === 0) { badgeClass = 'warning'; badgeText = "Aujourd'hui"; }
        }
        if (c.duration && c.duration.toLowerCase().includes('life')) { badgeClass = 'active'; badgeText = 'A Vie'; }

        let profCell = '';
        if (profile && c === clients[0]) {
            // le nom du profil, écrit à la verticale, occupe la hauteur de tous ses clients
            profCell = `<td class="profil-cell c-prof" rowspan="${clients.length}">${subProfileLabel(profile)}</td>`;
        }

        html += `<tr onclick="openSubModal('${c.id}')">
            ${profCell}
            <td class="c-name" style="font-weight:600;">${escHtml(c.name)}</td>
            <td class="c-status">${escHtml(c.status)}</td>
            <td class="c-dur">${escHtml(c.duration)}</td>
            <td class="c-start">${c.start || '-'}</td>
            <td class="sub-end c-end">${c.end || '-'}</td>
            <td class="sub-days c-days">${subDaysChip(c) || '<span class="days-none">—</span>'}</td>
            <td class="c-code"><span style="font-family:monospace; background:#1f2937; padding:2px 6px; border-radius:4px;">${escHtml(c.code) || '-'}</span>${subDueChip(c)}</td>
            <td class="c-state"><span class="sub-badge ${badgeClass}">${badgeText}</span></td>
            <td class="sub-act c-act"><button class="sub-suspend" onclick="event.stopPropagation(); suspendSub('${c.id}')" title="Suspendre : fin d’abonnement, ne renouvelle pas" aria-label="Suspendre ${escAttr(c.name)}"><span class="material-icons-outlined">pause_circle</span></button></td>
        </tr>`;
    }
    if (profile) {
        const col = subProfileColor(profile);
        // sur téléphone, le nom vertical est une colonne à gauche du groupe
        html = `</tbody><tbody class="sub-pgroup${col.dark ? ' pc-dark' : ''}" style="--pc:${col.c}"><tr class="sub-plabel" style="grid-row:1 / span ${clients.length}" aria-hidden="true"><td>${subProfileLabel(profile)}</td></tr>` + html;
    }
    return html;
}

// Couleur d'un profil d'après son nom (français ou anglais) : « Rouge », « RED », « Orange 🍊 », « VIP »…
const SUB_COLOR_WORDS = [
    [['rouge', 'red'], '#ef4444'], [['violet', 'purple', 'mauve', 'lilas'], '#a855f7'], [['jaune', 'yellow'], '#facc15'],
    [['vert', 'verte', 'green'], '#22c55e'], [['bleu', 'bleue', 'blue'], '#3b82f6'], [['rose', 'pink'], '#ec4899'],
    [['orange'], '#f97316'], [['blanc', 'blanche', 'white'], '#f8fafc'], [['noir', 'noire', 'black'], '#000000', true],
    [['gris', 'grise', 'grey', 'gray'], '#9ca3af'], [['marron', 'brown'], '#b45309'], [['turquoise', 'cyan'], '#06b6d4'],
    [['vip', 'or', 'gold', 'dore'], '#f5b544'], [['argent', 'silver'], '#cbd5e1']
];
function subProfileColor(profile) {
    const words = String(profile || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(Boolean);
    for (const [names, c, dark] of SUB_COLOR_WORDS) if (names.some(n => words.includes(n))) return { c, dark: !!dark };
    return profile === '__none__' ? { c: '#6b7280' } : { c: '#fca5a5' };
}
function subProfileLabel(profile) {
    const col = subProfileColor(profile);
    return `<span class="pname${col.dark ? ' pc-dark' : ''}" style="--pc:${col.c}">${profile === '__none__' ? '—' : escHtml(profile)}</span>`;
}

function updateSubModalFields() {
    const s = document.getElementById('subService').value;
    const c = subServices()[s];
    if (!c) return;
    
    const accSel = document.getElementById('subAccount');
    accSel.innerHTML = c.accounts.map(a => `<option value="${a}">${escHtml(subAccountLabel(s, a))}</option>`).join('');
    
    document.getElementById('subProfileDiv').style.display = c.hasProfiles ? 'block' : 'none';
    const used = (S.subscriptions || []).filter(x => x.service === s && x.profile).map(x => x.profile);
    const names = [...new Set([...SUB_PROFILES, ...used])];
    document.getElementById('subProfileList').innerHTML = names.map(n => `<option value="${escAttr(n)}"></option>`).join('');
}

// Durée choisie -> nombre de mois ("01Mois", "12 Mois" -> 12 ; "For Life" -> 'life')
function subDurationValue(duration) {
    if (duration && /life|vie/i.test(duration)) return 'life';
    const n = parseInt(String(duration || '').replace(/[^\d]/g, ''), 10);
    return n > 0 ? String(n) : '1';
}

// Début + N mois (même jour ; 31 janv. + 1 mois -> 28/29 févr.)
function addMonthsToDate(dateStr, months) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const last = new Date(y, m - 1 + months + 1, 0).getDate();
    return localDateStr(new Date(y, m - 1 + months, Math.min(d, last)));
}

function updateSubEndDate() {
    const start = document.getElementById('subStart').value, dur = document.getElementById('subDuration').value;
    if (dur === 'life') { document.getElementById('subEnd').value = ''; return; }
    if (start) document.getElementById('subEnd').value = addMonthsToDate(start, parseInt(dur, 10) || 1);
}

function fillSubServiceSelect() {
    const sel = document.getElementById('subService');
    const svcs = subServices();
    sel.innerHTML = subServiceIds().map(id => `<option value="${escAttr(id)}">${escHtml(svcs[id].name)}</option>`).join('');
}

function openSubModal(id = null) {
    editingSubId = id;
    fillSubServiceSelect();
    document.getElementById('subModalTitle').textContent = id ? 'Modifier Client' : 'Nouveau Client';
    const m = document.getElementById('subModalOverlay');
    
    if (id) {
        const c = S.subscriptions.find(x => x.id === id);
        if (c) {
            document.getElementById('subService').value = c.service;
            updateSubModalFields();
            document.getElementById('subAccount').value = c.account;
            document.getElementById('subProfile').value = c.profile || '';
            document.getElementById('subName').value = c.name;
            document.getElementById('subStatus').value = c.status;
            document.getElementById('subStart').value = c.start;
            document.getElementById('subEnd').value = c.end;
            const dv = subDurationValue(c.duration), sel = document.getElementById('subDuration');
            if (![...sel.options].some(o => o.value === dv)) sel.insertAdjacentHTML('beforeend', `<option value="${dv}">${dv} mois</option>`);
            sel.value = dv;
            document.getElementById('subCode').value = c.code;
        }
    } else {
        document.getElementById('subService').value = subFilter;
        updateSubModalFields();
        document.getElementById('subName').value = '';
        document.getElementById('subStatus').value = 'Sell';
        document.getElementById('subStart').value = localDateStr();
        document.getElementById('subProfile').value = '';
        document.getElementById('subDuration').value = '1';
        updateSubEndDate();
        document.getElementById('subCode').value = '';
    }
    
    subModalExtras(id);
    m.classList.add('active');
    document.getElementById('subName').focus();
}

function closeSubModal() { document.getElementById('subModalOverlay').classList.remove('active'); }

function saveSub() {
    const s = document.getElementById('subService').value;
    const obj = {
        id: editingSubId || Date.now().toString(),
        service: s,
        account: parseInt(document.getElementById('subAccount').value),
        profile: (subServices()[s] || {}).hasProfiles ? (document.getElementById('subProfile').value.trim() || null) : null,
        name: document.getElementById('subName').value.trim(),
        status: document.getElementById('subStatus').value.trim(),
        start: document.getElementById('subStart').value,
        end: document.getElementById('subEnd').value,
        duration: document.getElementById('subDuration').value === 'life' ? 'For Life' : `${document.getElementById('subDuration').value} Mois`,
        code: document.getElementById('subCode').value.trim(),
        paid: document.getElementById('subPaid').value.trim(),
        remindDaysBefore: (() => { const v = (document.getElementById('subRemindDays') || {}).value; return v ? parseInt(v, 10) : null; })()
    };

    if (!obj.name) return toast("Erreur : Nom requis");
    if (!obj.account) return toast("Erreur : ajoute d'abord un compte à ce service");

    let before = null;
    if (editingSubId) {
        const idx = S.subscriptions.findIndex(x => x.id === editingSubId);
        if (idx > -1) {
            before = JSON.parse(JSON.stringify(S.subscriptions[idx]));
            // on garde les champs qui ne sont pas dans le formulaire (historique, téléphone, note, suspension…)
            S.subscriptions[idx] = Object.assign({}, S.subscriptions[idx], obj);
        }
    } else {
        S.subscriptions.push(obj);
    }

    save();
    closeSubModal();
    renderSubscriptions();
    // Erreur de saisie ? « Annuler » retire le client ajouté, ou remet la fiche comme avant
    const id = obj.id;
    if (before) toastAction(`${obj.name} modifié ✓`, 'Annuler', () => {
        const i = S.subscriptions.findIndex(x => x.id === id); if (i > -1) S.subscriptions[i] = before;
        save(); renderSubscriptions(); toast('Modification annulée');
    });
    else toastAction(`${obj.name} ajouté ✓`, 'Annuler', () => {
        S.subscriptions = S.subscriptions.filter(x => x.id !== id);
        save(); renderSubscriptions(); toast(`${obj.name} retiré`);
    });
}

// Retirer un client pour de bon (erreur d'enregistrement) : disparaît aussi du CA et de l'historique
function deleteSubForever() {
    const i = S.subscriptions.findIndex(x => x.id === editingSubId); if (i < 0) return;
    const c = S.subscriptions[i];
    if (!confirm(`Supprimer définitivement ${c.name} ?\n\nIl disparaît de la liste, de l'historique et du chiffre d'affaires. Pour un client qui arrête simplement, utilise plutôt « Suspendre ».`)) return;
    const copy = JSON.parse(JSON.stringify(c));
    S.subscriptions.splice(i, 1);
    save(); closeSubModal(); renderSubscriptions();
    toastAction(`${c.name} supprimé`, 'Annuler', () => {
        S.subscriptions.splice(Math.min(i, S.subscriptions.length), 0, copy);
        save(); renderSubscriptions(); toast(`${copy.name} remis ✓`);
    });
}

function renameSubAccount(service, acc) {
    const newName = prompt("Nouveau nom pour ce compte :", subAccountLabel(service, acc));
    if (newName !== null && newName.trim() !== "") {
        if (!S.subAccountNames) S.subAccountNames = {};
        S.subAccountNames[`${service}_${acc}`] = newName.trim();
        save();
        renderSubscriptions();
        toast("Compte renommé");
    }
}

// ==================== ORDRE DES SERVICES (onglets) ====================
// Appui long (½ seconde) sur un onglet puis glisser à gauche / droite ; flèches gauche/droite au clavier.
function moveSubService(id, delta) {
    const ids = subServiceIds(), i = ids.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setSubServiceOrder(ids); save(); renderSubTabs();
    document.querySelector(`.sub-tab-btn[data-svc="${id}"]`)?.focus();
}
function initSubTabDrag(box) {
    box.querySelectorAll('.sub-tab-btn').forEach(tab => {
        tab.addEventListener('keydown', e => {
            if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); moveSubService(tab.dataset.svc, e.key === 'ArrowLeft' ? -1 : 1); }
        });
        tab.addEventListener('pointerdown', e => {
            if (e.button !== undefined && e.button !== 0) return;
            const x0 = e.clientX, y0 = e.clientY;
            let dragging = false, moved = false;
            const preventScroll = ev => { if (dragging) ev.preventDefault(); };
            const start = () => {
                dragging = true;
                tab.classList.add('tab-dragging'); box.classList.add('tabs-sorting');
                if (navigator.vibrate) navigator.vibrate(15);
            };
            const timer = setTimeout(start, 450);
            const onMove = ev => {
                if (!dragging) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cleanup(); return; }
                const others = [...box.querySelectorAll('.sub-tab-btn:not(.tab-dragging)')];
                const before = others.find(o => { const r = o.getBoundingClientRect(); return ev.clientX < r.left + r.width / 2; });
                const target = before || box.querySelector('.sub-tab-add');
                if (target && tab.nextElementSibling !== target) { box.insertBefore(tab, target); moved = true; }
            };
            const cleanup = () => {
                clearTimeout(timer);
                document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerup', onUp); document.removeEventListener('pointercancel', onUp);
                document.removeEventListener('touchmove', preventScroll);
                if (dragging) { tab.classList.remove('tab-dragging'); box.classList.remove('tabs-sorting'); }
            };
            const onUp = () => {
                const was = dragging; cleanup();
                if (!was) return;
                // un appui long ne doit pas aussi ouvrir l'onglet
                tab.addEventListener('click', ev => { ev.stopImmediatePropagation(); ev.preventDefault(); }, { capture: true, once: true });
                if (!moved) return;
                setSubServiceOrder([...box.querySelectorAll('.sub-tab-btn')].map(b => b.dataset.svc));
                save(); renderSubTabs(); toast('Ordre des services enregistré ✓');
            };
            document.addEventListener('touchmove', preventScroll, { passive: false });
            // suivi sur toute la page : déplacer l'onglet dans la barre ferait perdre le doigt à l'onglet lui-même
            document.addEventListener('pointermove', onMove); document.addEventListener('pointerup', onUp); document.addEventListener('pointercancel', onUp);
        });
    });
}

// ==================== ORDRE DES COMPTES (glisser-déposer) ====================
// La poignée ⋮⋮ de chaque compte se fait glisser au doigt (téléphone) ou à la souris (PC).
// L'ordre est enregistré dans subServices()[service].accounts, donc synchronisé partout.
function moveSubAccount(service, acc, delta) {
    const sv = subServices()[service];
    const i = sv.accounts.findIndex(a => Number(a) === Number(acc)), j = i + delta;
    if (i < 0 || j < 0 || j >= sv.accounts.length) return;
    [sv.accounts[i], sv.accounts[j]] = [sv.accounts[j], sv.accounts[i]];
    save(); renderSubscriptions();
    const h = document.querySelector(`.sub-drag[data-acc="${acc}"]`); if (h) h.focus();
}

function initSubAccountDrag() {
    const grid = document.querySelector('#subContent .sub-grid');
    if (!grid) return;
    grid.querySelectorAll('.sub-drag').forEach(handle => {
        handle.addEventListener('keydown', e => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); moveSubAccount(subFilter, handle.dataset.acc, e.key === 'ArrowUp' ? -1 : 1); }
        });
        handle.addEventListener('pointerdown', e => {
            if (e.button !== undefined && e.button !== 0) return;
            e.preventDefault();
            const card = handle.closest('.sub-card');
            const scroller = document.querySelector('.main-content');
            let lastY = e.clientY, raf = 0, moved = false;
            try { handle.setPointerCapture(e.pointerId); } catch (err) {}
            card.classList.add('dragging');
            document.body.classList.add('is-dragging');

            const reorder = () => {
                const others = [...grid.querySelectorAll('.sub-card:not(.dragging)')];
                const before = others.find(o => { const r = o.getBoundingClientRect(); return lastY < r.top + r.height / 2; });
                const target = before || grid.querySelector('.sub-add-account');
                if (target && card.nextElementSibling !== target) { grid.insertBefore(card, target); moved = true; }
            };
            // Défilement automatique près des bords de l'écran
            const tick = () => {
                const edge = 90, h = window.innerHeight;
                const speed = lastY < edge ? -(edge - lastY) / 5 : lastY > h - edge ? (lastY - (h - edge)) / 5 : 0;
                if (speed) { if (scroller && scroller.scrollHeight > scroller.clientHeight) scroller.scrollTop += speed; else window.scrollBy(0, speed); reorder(); }
                raf = requestAnimationFrame(tick);
            };
            raf = requestAnimationFrame(tick);

            const onMove = ev => { lastY = ev.clientY; reorder(); };
            const onUp = () => {
                cancelAnimationFrame(raf);
                handle.removeEventListener('pointermove', onMove);
                handle.removeEventListener('pointerup', onUp);
                handle.removeEventListener('pointercancel', onUp);
                card.classList.remove('dragging');
                document.body.classList.remove('is-dragging');
                if (!moved) return;
                const order = [...grid.querySelectorAll('.sub-card')].map(el => Number(el.dataset.acc));
                const sv = subServices()[subFilter];
                if (order.length === sv.accounts.length) { sv.accounts = order; save(); }
                renderSubscriptions();
                toast('Ordre des comptes enregistré ✓');
            };
            handle.addEventListener('pointermove', onMove);
            handle.addEventListener('pointerup', onUp);
            handle.addEventListener('pointercancel', onUp);
        });
    });
}
