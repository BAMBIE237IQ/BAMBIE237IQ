// ==================== ACCUEIL : LE DÉTAIL DE CHAQUE ONGLET ====================
// Sous les habitudes et les tâches du jour (today.js) : une ligne de chiffres, puis un bloc par onglet.
// Trois règles :
//   1. rien d'inventé : un bloc vide, ou pas encore chargé, le dit ;
//   2. un onglet masqué dans « Organiser les onglets » ne s'affiche pas ici ;
//   3. chaque ligne ouvre directement ce qu'elle montre (la fiche du client, la note, la vidéo…).

const HOME_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const HOME_DAY = /^\d{4}-\d{2}-\d{2}$/;
const homeLast = {};                  // dernier contenu écrit dans chaque bloc
let homeFluent = null;                // anglais : ce que le compte Google connaît { startDate, updatedAt, day, streak }

/** Réécrit un bloc seulement s'il a changé : pas de clic perdu, pas de clignotement, le clavier reste où il était. */
function homeSet(id, html) {
    const el = document.getElementById(id);
    if (!el || homeLast[id] === html) return;
    const a = document.activeElement, k = a && el.contains(a) ? a.dataset.k : '';
    homeLast[id] = html;
    el.innerHTML = html;
    if (k) { const same = el.querySelector(`[data-k="${CSS.escape(k)}"]`); if (same) same.focus({ preventScroll: true }); }
}

// ---------- Petits outils d'écriture ----------
const homeShown = view => !navPrefs().hidden.includes(view === 'finance2' ? 'finance' : view);   // Finance est dans « Money »
/** Rien à montrer : est-ce vraiment vide, ou le compte n'a-t-il pas encore tout envoyé ? */
const homeEmpty = (loaded, text, button) => !loaded && (!authKnown || currentUser) ? '<p class="dj-empty">Chargement…</p>' : `<p class="dj-empty">${text}</p>${button || ''}`;
/** « 1 client », « 2 clients » (en français, zéro reste au singulier). */
const homeN = (n, one, many) => `${formatFCFA(n)} ${n > 1 ? (many || one + 's') : one}`;
const homeMoney = html => `<span class="hm-money">${html}</span>`;
/** Mouvements d'un mois. La base rend parfois une liste « à trous » sous forme d'objet : on lit les deux. */
const homeTx = (ledger, mk) => Object.values((ledger || {})[mk] || {}).filter(t => t && Number.isFinite(+t.amount));
const homeClients = () => Object.values(S.subscriptions || {}).filter(Boolean);
/** Nombre de jours entre aujourd'hui et une date AAAA-MM-JJ (négatif : passé). */
function homeGap(k) {
    const [y, m, d] = String(k).split('-').map(Number), t = new Date();
    return Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
}
function homeDate(k) {
    const near = { 0: 'aujourd’hui', '-1': 'hier', 1: 'demain' }[homeGap(k)];
    if (near) return near;
    const [y, m, d] = String(k).split('-').map(Number);
    return `${d === 1 ? '1er' : d} ${HOME_MONTHS[m - 1]}${y !== new Date().getFullYear() ? ' ' + y : ''}`;
}
function homeWhen(ts) {
    if (!ts) return '';
    const d = new Date(ts), k = localDateStr(d);
    return homeGap(k) === 0 ? `aujourd’hui à ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}` : homeDate(k);
}
const homeUp = s => s.charAt(0).toUpperCase() + s.slice(1);

/** Titre d'un bloc : il ouvre l'onglet. */
function homeHead(title, click, note) {
    return `<div class="dj-card-head"><h2><button class="hm-open" data-k="tete" onclick="${click}">${title}<span class="material-icons-outlined">chevron_right</span></button></h2>${note ? `<span class="dj-note">${note}</span>` : ''}</div>`;
}
/** Une ligne d'un bloc. */
function homeRow(o) {
    return `<button class="hm-row${o.cls ? ' ' + o.cls : ''}" data-k="${escAttr(o.k)}" onclick="${o.click}">${o.lead || ''}
        <span class="hm-main"><b>${o.main}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</span>
        ${o.end ? `<span class="hm-end${o.tone ? ' ' + o.tone : ''}"><b>${o.end}</b>${o.endSub ? `<small>${o.endSub}</small>` : ''}</span>` : ''}
    </button>`;
}

// ---------- La ligne de chiffres ----------
function homeFigures() {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth(), mk = monthKey(y, m), month = MONTHS[m].toLowerCase();
    const cell = (click, name, value, unit, sub, money) => `<button class="hm-fig" data-k="${escAttr(name)}" onclick="${click}"><span>${name}</span><strong class="${money ? 'hm-money' : ''}${String(value).length > 9 ? ' long' : ''}"><b>${value}</b> <i>${unit}</i></strong><small>${sub}</small></button>`;
    const out = [];
    // chaque chiffre à part : si l'un ne peut pas se calculer, les autres restent
    const add = (view, fn) => { if (homeShown(view)) try { out.push(fn()); } catch (e) { console.warn('Accueil', view, e); } };

    add('weekly', () => {
        // semaine en cours : de dimanche à aujourd'hui, comme dans Task Tracker
        let done = 0, all = 0;
        for (let i = now.getDay(); i >= 0; i--) { const x = new Date(y, m, now.getDate() - i); for (const h of S.habits) { all++; if (isHabitDone(h.id, x)) done++; } }
        return cell("switchView('weekly')", 'Task Tracker', all ? Math.round(done / all * 100) : 0, '%', all ? `${done} cases sur ${all} cette semaine` : 'Aucune habitude');
    });
    add('monthly', () => {
        const pcts = S.habits.map(h => ({ name: h.name, p: getHabitPct(h.id, y, m) })), top = pcts.slice().sort((a, b) => b.p - a.p)[0];
        return cell("switchView('monthly')", 'Habit Tracker', pcts.length ? Math.round(pcts.reduce((s, x) => s + x.p, 0) / pcts.length) : 0, '%',
            top && top.p ? `en ${month}, en tête ${escHtml(top.name)} (${top.p} %)` : `en ${month}`);
    });
    add('subscriptions', () => {
        const s = homeSubsData();
        return cell("switchView('subscriptions')", 'Abonnements', formatFCFA(s.active), s.active > 1 ? 'clients actifs' : 'client actif',
            s.soon ? `${s.soon} ${s.soon > 1 ? 'finissent' : 'finit'} sous 5 jours` : 'Aucune fin sous 5 jours');
    });
    add('subscriptions', () => {
        const p = new Date(y, m - 1, 1), before = MONTHS[p.getMonth()].toLowerCase(), ca = computeSubCA(y, m), diff = Math.round(ca.total - computeSubCA(p.getFullYear(), p.getMonth()).total);
        return cell("switchView('subscriptions'); openCAPanel()", 'CA abonnements', formatFCFA(ca.total), 'FCFA',
            (ca.cost ? `Bénéfice ${homeMoney((ca.profit < 0 ? '−' : '') + formatFCFA(Math.abs(ca.profit)))}, ` : '')
            + (diff ? `${homeMoney((diff > 0 ? '+' : '−') + formatFCFA(Math.abs(diff)))} par rapport à ${before}` : `comme en ${before}`), true);
    });
    for (const [view, name, ledger] of [['finance', 'Dashboard', S.transactions], ['finance2', 'Finance', S.finance2Transactions]]) add(view, () => {
        const t = homeTx(ledger, mk), sum = type => t.reduce((s, x) => s + (x.type === type ? +x.amount : 0), 0), inc = sum('income'), exp = sum('expense'), n = inc - exp;
        return cell(`homeOpenMonth('${view}', ${y}, ${m})`, name, `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatFCFA(Math.abs(n))}`, 'FCFA',
            t.length ? `Entrées ${homeMoney(formatFCFA(inc))}, sorties ${homeMoney(formatFCFA(exp))}` : `Rien de noté en ${month}`, true);
    });
    return out.join('');
}
function homeOpenMonth(view, y, m) {
    if (view === 'finance2') { S.fin2Year = y; S.fin2Month = m; } else { S.finYear = y; S.finMonth = m; }
    switchView(view);
}

// ---------- Abonnements : qui relancer, qui finit bientôt ----------
function homeSubsData() {
    const list = homeClients().filter(c => !c.suspended && !(c.status && SUB_INACTIVE.test(c.status))), dated = [];
    let active = 0, soon = 0, expired = 0;
    for (const c of list) {
        const left = c.end && !(c.duration && /life|vie/i.test(c.duration)) ? subDaysLeft(c.end) : null;
        if (left === null) { active++; continue; }
        if (left < 0) expired++; else { active++; if (left <= 5) soon++; }
        dated.push({ c, left });
    }
    return { active, soon, expired, dated };
}
function homeSubWhat(c) {
    const custom = c.account && S.subAccountNames && S.subAccountNames[`${c.service}_${c.account}`];
    return escHtml([custom || subServiceName(c.service) + (c.account ? ` compte ${c.account}` : ''), c.profile ? `profil ${c.profile}` : ''].filter(Boolean).join(', '));
}
function homeSubs() {
    const { dated, expired } = homeSubsData();
    // même ordre que la cloche : ceux qui finissent (les plus proches d'abord), puis ceux qui viennent de finir
    const rank = x => (x.left < 0 ? 1000 - x.left : x.left);
    const near = dated.filter(x => x.left >= -7 && x.left <= 5).sort((a, b) => rank(a) - rank(b));
    const later = dated.filter(x => x.left > 5).sort((a, b) => a.left - b.left);
    const rows = near.concat(later).slice(0, 5).map(({ c, left }) => homeRow({
        k: 'c' + c.id, click: `openSubFromNotif('${escAttr(c.id)}')`,
        main: escHtml(c.name || 'Client'), sub: homeSubWhat(c),
        end: left < 0 ? 'Expiré' : left === 0 ? 'Aujourd’hui' : left === 1 ? 'Demain' : `${left} jours`,
        endSub: left < 0 ? `depuis ${-left} jour${left < -1 ? 's' : ''}` : left > 1 ? `le ${homeDate(c.end)}` : '',
        tone: left < 0 ? 'late' : left <= 1 ? 'now' : ''
    }));
    const owe = homeClients().filter(c => subDue(c) > 0), due = owe.reduce((s, c) => s + subDue(c), 0);
    if (due) rows.push(homeRow({ k: 'du', click: "switchView('subscriptions'); openCAPanel()", main: 'Reste à encaisser',
        sub: escHtml(owe.map(c => c.name || 'Client').slice(0, 3).join(', ')) + (owe.length > 3 ? ` et ${owe.length - 3} de plus` : ''), end: homeMoney(formatFCFA(due) + ' FCFA') }));
    const note = expired ? homeN(expired, 'abonnement expiré', 'abonnements expirés') : '';
    if (!rows.length) return homeHead('Abonnements', "switchView('subscriptions')", note)
        + homeEmpty(!isInitialLoad, 'Aucun abonnement avec une date de fin.', `<button class="dj-btn" onclick="switchView('subscriptions'); openSubModal()">Ajouter un client</button>`);
    return homeHead('Abonnements', "switchView('subscriptions')", note) + `<div class="hm-list">${rows.join('')}</div>`;
}

// ---------- Dashboard et Finance : les derniers mouvements ----------
function homeMoves() {
    const today = localDateStr(), ledgers = [['finance', 'Dashboard', S.transactions], ['finance2', 'Finance', S.finance2Transactions]].filter(l => homeShown(l[0]));
    const all = [];
    for (const [view, name, led] of ledgers) {
        let n = 0;
        for (const mk of Object.keys(led || {}).sort().reverse()) {
            for (const t of homeTx(led, mk)) {
                const date = t.date || `${mk}-${String(t.day || 1).padStart(2, '0')}`;      // anciennes lignes : jour et mois seulement
                if (date <= today) { all.push({ t, date, view, name, mk, i: n }); n++; }
            }
            if (n >= 5) break;                 // les mois plus anciens ne peuvent plus entrer dans la liste
        }
    }
    all.sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i);
    const title = ledgers.length === 2 ? 'Money' : ledgers[0][1], open = `switchView('${ledgers[0][0]}')`;
    const rows = all.slice(0, 5).map(({ t, date, view, name, mk }) => {
        const [y, m] = mk.split('-').map(Number), inc = t.type === 'income';
        return homeRow({ k: 't' + t.id, click: `homeOpenMonth('${view}', ${y}, ${m - 1})`, main: escHtml(t.label || (inc ? 'Entrée' : 'Dépense')),
            sub: `${homeUp(homeDate(date))}${ledgers.length === 2 ? `, ${name}` : ''}`, end: homeMoney(`${inc ? '+' : '−'}${formatFCFA(+t.amount)}`), tone: inc ? 'in' : '' });
    });
    return homeHead(title, open, rows.length ? 'Derniers mouvements, en FCFA' : '')
        + (rows.length ? `<div class="hm-list">${rows.join('')}</div>` : homeEmpty(!isInitialLoad, 'Aucun mouvement noté.', '<button class="dj-btn" onclick="openQuickAdd()">Nouvelle transaction</button>'));
}

// ---------- Journal et santé ----------
function homeHealth() {
    const now = new Date(), today = localDateStr(now), f = S.fitness || {}, target = f.targetWeight || 82, h = f.height || 1.81;
    const wt = getLatestWeight(now), series = getWeightSeries(now, 30);
    const toGo = wt ? wt.value - target : 0;
    const lines = [];
    if (wt) {
        if (series.length > 1) {
            const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29 + series[0].i), diff = Math.round((series[series.length - 1].w - series[0].w) * 10) / 10;
            lines.push(`${diff ? (diff < 0 ? '−' : '+') + fitFmt(Math.abs(diff)) + ' kg' : 'Stable'} depuis le ${first.getDate()} ${MONTHS[first.getMonth()].toLowerCase()}`);
        }
        lines.push(toGo > 0 ? `Encore ${fitFmt(toGo)} kg avant ${fitFmt(target)} kg` : `Objectif de ${fitFmt(target)} kg atteint`);
        lines.push(`IMC ${fitFmt(wt.value / (h * h))}`);
    }
    const rows = [];
    // événements à venir (posés dans l'historique des habitudes)
    const ev = S.calendarEvents || {};
    Object.keys(ev).filter(k => HOME_DAY.test(k) && k >= today && ev[k]).sort().slice(0, 3).forEach(k => {
        const gap = homeGap(k);
        rows.push(homeRow({ k: 'e' + k, click: `homeOpenDay('${k}')`, main: escHtml(ev[k]), sub: `Événement, ${journalDayLabel(k).toLowerCase()}`, end: gap === 0 ? 'Aujourd’hui' : gap === 1 ? 'Demain' : `${gap} jours`, tone: gap <= 1 ? 'now' : '' }));
    });
    // tâches laissées ouvertes les 7 derniers jours
    let left = 0;
    for (let i = 1; i <= 7; i++) {
        const k = localDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)), list = (S.journal || {})[k];
        (Array.isArray(list) ? list : []).forEach((t, n) => {
            if (!t || t.done || !t.text) return;
            if (++left <= 3) rows.push(homeRow({ k: `j${k}-${n}`, click: `homeOpenDay('${k}')`, main: escHtml(t.text), sub: `Tâche pas terminée, ${journalDayLabel(k).toLowerCase()}` }));
        });
    }
    return homeHead('Journal et santé', "switchView('calendar')", left ? homeN(left, 'tâche en retard', 'tâches en retard') : '') + `
        <div class="hm-weight">
            <div class="hm-weight-n">${wt ? `<strong>${fitFmt(wt.value)}<i>kg</i></strong><span class="dj-note">${wt.date === today ? 'Aujourd’hui' : `Noté ${{ '-1': 'hier' }[homeGap(wt.date)] || 'le ' + homeDate(wt.date)}`}</span>` : '<strong class="is-text">Aucun poids noté</strong>'}</div>
            ${series.length > 1 ? homeSpark(series, 30) : ''}
            <p class="dj-note">${lines.join('. ')}${lines.length ? '.' : `Note ton poids pour suivre le chemin vers ${fitFmt(target)} kg.`}</p>
        </div>
        ${rows.length ? `<div class="hm-list">${rows.join('')}</div>` : ''}
        <div class="hm-btns"><button class="dj-btn" onclick="switchView('fitness')">Saisir mon poids</button><button class="dj-btn" onclick="editWeightTarget()">Objectif ${fitFmt(target)} kg</button></div>`;
}
function homeOpenDay(k) { switchView('calendar'); openJournalDay(k); }
/** Courbe du poids sur 30 jours : une ligne, un point sur la dernière mesure. */
function homeSpark(pts, days) {
    const ws = pts.map(p => p.w), min = Math.min(...ws), max = Math.max(...ws), span = max - min || 1;
    const xy = pts.map(p => [p.i / (days - 1) * 100, 8 + (1 - (p.w - min) / span) * 84]), last = xy[xy.length - 1];
    return `<div class="hm-spark" role="img" aria-label="Poids sur ${days} jours, de ${fitFmt(min)} à ${fitFmt(max)} kg">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
        <i style="left:${last[0].toFixed(1)}%;top:${last[1].toFixed(1)}%"></i></div>`;
}

// ---------- Notes ----------
function homeNotes() {
    const all = nbAll().filter(n => !n.trashed).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!all.length) return homeHead('Notes', "switchView('notes')") + homeEmpty(nbStatus !== 'syncing', 'Aucune note pour l’instant.', '<button class="dj-btn" onclick="nbNewForSection()">Écrire une note</button>');
    const rows = all.slice(0, 4).map(n => {
        const b = n.book && NB.books[n.book] && !NB.books[n.book].deleted ? NB.books[n.book].name : '';
        return homeRow({ k: 'n' + n.id, click: `homeOpenNote('${escAttr(n.id)}')`, main: escHtml(nbTitleOf(n)), sub: escHtml([b, n.pinned ? 'épinglée' : '', homeWhen(n.updatedAt)].filter(Boolean).join(', ')).replace(/^./, c => c.toUpperCase()) });
    });
    const books = nbBooks().length;
    return homeHead('Notes', "switchView('notes')", homeN(all.length, 'note') + (books ? ` dans ${homeN(books, 'carnet')}` : '')) + `<div class="hm-list">${rows.join('')}</div>`;
}
function homeOpenNote(id) { switchView('notes'); openNote(id); }

// ---------- Reels Vault ----------
/** « ajoutée hier », « ajoutée le 14 déc. » */
function homeAdded(ts) {
    if (!ts) return '';
    const k = localDateStr(new Date(ts));
    return `ajoutée ${homeGap(k) > -2 ? '' : 'le '}${homeDate(k)}`;
}
function homeVault() {
    const all = vaultItems();
    if (!all.length) return homeHead('Reels Vault', "switchView('vault')") + homeEmpty(vaultLoaded, 'Aucune vidéo rangée. Colle un lien TikTok, Instagram ou YouTube dans Reels Vault pour commencer.');
    const unseen = all.filter(it => !it.seen).length, inbox = all.filter(it => vaultItemCat(it) === VAULT_INBOX).length;
    const rows = all.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 4).map(it => homeRow({
        k: 'v' + it.id, cls: 'has-thumb', click: `homeOpenVideo('${escAttr(it.id)}')`,
        lead: `<span class="hm-thumb">${it.thumb ? `<img src="${escAttr(it.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span class="material-icons-outlined">play_circle</span></span>`,
        main: escHtml(vaultTitle(it)), sub: [escHtml(vaultCatName(vaultItemCat(it))), homeAdded(it.createdAt), it.seen ? '' : 'pas encore vue'].filter(Boolean).join(', ')
    }));
    return homeHead('Reels Vault', "switchView('vault')", [homeN(all.length, 'vidéo'), unseen ? `${formatFCFA(unseen)} à voir` : '', inbox ? `${formatFCFA(inbox)} à trier` : ''].filter(Boolean).join(', ')) + `<div class="hm-list">${rows.join('')}</div>`;
}
function homeOpenVideo(id) { switchView('vault'); openVaultSheet(id); }

// ---------- Factures, Studio, Maquettes, Hub IA, Fluent90 ----------
function homeTools() {
    const wait = !authKnown || currentUser ? 'Chargement…' : 'Connecte-toi avec Google pour voir le détail';
    const tool = (view, icon, name, sub, click) => homeShown(view) ? homeRow({ k: view, cls: 'tool', click: click || `switchView('${view}')`, lead: `<span class="material-icons-outlined">${icon}</span>`, main: name, sub }) : '';
    const last = list => list.reduce((a, b) => ((b.t || 0) > (a.t || 0) ? b : a), {});

    const docs = Object.values(FX.docs || {}).filter(Boolean), doc = last(docs.map(d => ({ t: d.updatedAt })));
    const factures = !fxLoaded ? wait : docs.length ? `${homeN(docs.length, 'facture Word', 'factures Word')}${doc.t ? `, dernière mise à jour ${homeWhen(doc.t)}` : ''}` : 'Aucune facture importée';

    const projects = Object.values(ST.projects || {}).filter(Boolean), prompts = Object.keys(ST.prompts || {}).length, proj = last(projects.map(p => ({ t: p.at, name: p.name })));
    const studio = !stLoaded && !projects.length && !prompts ? wait : [projects.length ? homeN(projects.length, 'projet') + (proj.name ? `, dernier : ${escHtml(proj.name)}` : '') : 'Aucun projet vidéo', prompts ? homeN(prompts, 'prompt enregistré', 'prompts enregistrés') : ''].filter(Boolean).join('. ');

    const mq = MQ_LIST, one = mq && mq[0];
    const maquettes = !mq ? wait : one ? [`${homeN(mq.length, 'maquette')}, dernière : ${escHtml(one.name || 'Sans nom')} (${homeN(one.screens || 0, 'écran')})`, homeWhen(one.updatedAt)].filter(Boolean).join(', ') : 'Aucune maquette';

    let hub = null;
    try { hub = JSON.parse(localStorage.getItem('hubIaResume')); } catch (e) { hub = null; }
    const hubText = hub && hub.n ? `${homeN(hub.n, 'projet suivi', 'projets suivis')} sur ce PC, vus ${homeWhen(hub.at)}` : 'Les projets de ton PC. S’ouvre sur le PC où le Hub est allumé';

    return homeHead('Création et outils', 'openMoreMenu()', '') + `<div class="hm-list">${
        tool('factures', 'bolt', 'Factures d’électricité', factures) + tool('studio', 'movie_filter', 'Studio', studio)
        + tool('maquettes', 'design_services', 'Maquettes', maquettes) + tool('hub', 'smart_toy', 'Hub IA', hubText)
        + tool('croquis', 'architecture', 'Plans 2D', 'Dessiner un local ou un niveau du Grand Mall', "document.querySelector('[data-croquis]').click()")
        + tool('fluent', 'translate', 'Fluent90', homeEnglish(), "location.href='/fluent/'")}</div>`;
}

// ---------- Anglais (Fluent90) : lu sur cet appareil, ou dans le compte s'il est plus récent ----------
function homeEnglish() {
    let me = null;
    try { const s = JSON.parse(localStorage.getItem('f90-state-v1')); if (s && s.startDate) me = { startDate: s.startDate, updatedAt: s.updatedAt || 0, streak: homeEnglishStreak(s) }; } catch (e) { me = null; }
    if (homeFluent && (!me || homeFluent.updatedAt > me.updatedAt)) me = homeFluent.startDate ? homeFluent : null;      // null : remis à zéro sur un autre appareil
    if (!me || !HOME_DAY.test(me.startDate)) return 'Ton programme d’anglais de 90 jours';
    const n = -homeGap(me.startDate) + 1;
    if (n < 1) return `Ton programme commence ${homeDate(me.startDate)}`;
    if (n > 90) return 'Programme de 90 jours terminé';
    return `Jour ${n} sur 90${me.streak ? `, série de ${homeN(me.streak, 'jour')}` : ', pas de série en cours'}`;
}
/** Même règle que Fluent90 : matin + midi, et 3 minutes de voix avec la nouvelle méthode (method 2). */
function homeEnglishStreak(s) {
    const m2 = s.method === 2, need = m2 ? ['a1', 'a2', 'a3', 'b1', 'b2'] : ['m1', 'm2', 'd1', 'd2'];
    const ok = k => { const r = (s.days || {})[k] || {}; return need.every(t => (r.tasks || {})[t]) && (!m2 || Object.values(r.voice || {}).reduce((a, b) => a + (+b || 0), 0) >= 179.5); };
    const d = new Date(); let c = 0;
    if (!ok(localDateStr(d))) d.setDate(d.getDate() - 1);
    while (localDateStr(d) >= s.startDate && ok(localDateStr(d))) { c++; d.setDate(d.getDate() - 1); }
    return c;
}
whenSignedIn(u => {
    const ref = firebase.database().ref('fluent90/' + u.uid);
    Promise.all([ref.child('meta').once('value'), ref.child('status').orderByKey().limitToLast(1).once('value')]).then(([m, s]) => {
        const meta = m.val(); if (!meta) return;
        const [day, st] = Object.entries(s.val() || {})[0] || ['', {}];
        homeFluent = { startDate: meta.startDate || null, updatedAt: meta.updatedAt || 0, streak: day && homeGap(day) >= -1 ? (st.streak || 0) : 0 };
        homeTouch();
    }).catch(() => {});
});

// ---------- Plans 2D : l'adresse privée est dans la base de Handy, jamais dans ce code (public) ----------
whenSignedIn(() => firebase.database().ref('maquettes/liens/croquis').once('value').then(s => {
    const url = s.val();
    if (typeof url === 'string' && url.startsWith('https://plan-visite.bambie-app.workers.dev/')) document.querySelectorAll('[data-croquis]').forEach(a => { a.href = url; });
}).catch(err => console.warn('Plans 2D', err && err.code)));

// ---------- Affichage ----------
const HOME_BLOCKS = [['homeSubs', () => homeShown('subscriptions'), homeSubs], ['homeMoves', () => homeShown('finance') || homeShown('finance2'), homeMoves],
    ['homeHealth', () => homeShown('calendar'), homeHealth], ['homeNotes', () => homeShown('notes'), homeNotes], ['homeVault', () => homeShown('vault'), homeVault],
    ['homeTools', () => ['factures', 'studio', 'maquettes', 'hub', 'croquis', 'fluent'].some(homeShown), homeTools]];
function renderHomeDetails() {
    homeSet('homeFigures', homeFigures());
    document.getElementById('homeFigures').hidden = !homeLast.homeFigures;
    for (const [id, shown, html] of HOME_BLOCKS) {
        const el = document.getElementById(id), on = shown();
        el.hidden = !on;
        if (!on) continue;
        try { homeSet(id, html()); } catch (e) { console.warn('Accueil', id, e); }     // un bloc en panne ne bloque pas les autres
    }
}
/** Appelé quand un onglet reçoit ses données : l'accueil ouvert se met à jour tout seul. */
let homeTimer = null;
function homeTouch() {
    if (S.currentView !== 'today') return;
    clearTimeout(homeTimer);
    homeTimer = setTimeout(() => { if (S.currentView === 'today') renderHomeDetails(); }, 150);
}
// L'appli est restée ouverte toute la nuit : au retour, tout passe au nouveau jour
let homeDayShown = localDateStr();
document.addEventListener('visibilitychange', () => {
    if (document.hidden || homeDayShown === localDateStr()) return;
    homeDayShown = localDateStr();
    renderAll();
});
