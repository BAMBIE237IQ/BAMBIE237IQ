// ==================== FACTURES : MOTEUR WORD (.docx) ====================
// Lit une facture Word, retrouve les repères (« Référence compteur », « Ancien index »…),
// remplace les valeurs SANS toucher à la mise en page (polices, tableaux, logos restent intacts),
// puis renvoie un nouveau .docx. Marche que la valeur soit sur la même ligne
// (« Ancien index : 12 100 kWh ») ou dans la case suivante d'un tableau (| Ancien index | 12 100 kWh |).
// Même règles que le script Python facturation_elec/automatisation_factures.py.

const FX_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const FX_LIBS = {
    jszip: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    preview: 'https://cdn.jsdelivr.net/npm/docx-preview@0.3.5/dist/docx-preview.min.js',
    jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
    canvas: 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
};
const fxLibPromises = {};
function fxLoadLib(name) {
    if (fxLibPromises[name]) return fxLibPromises[name];
    fxLibPromises[name] = new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = FX_LIBS[name]; s.async = true;
        s.onload = () => ok(); s.onerror = () => { delete fxLibPromises[name]; ko(new Error('Chargement impossible (' + name + '). Vérifie ta connexion.')); };
        document.head.appendChild(s);
    });
    return fxLibPromises[name];
}
async function fxLibs(...names) { for (const n of names) { if (n === 'preview') await fxLoadLib('jszip'); await fxLoadLib(n); } }

// ---------- Réglages par défaut ----------
const FX_DEFAULTS = {
    prix: 100, devise: 'FCFA', unite: 'kWh', sepMilliers: ' ', ignorerDernier: true, formatDate: 'JJ/MM/AAAA',
    labels: {
        reference: 'Référence compteur', ancien: 'Ancien index', nouvel: 'Nouvel index', difference: 'Différence',
        prix: 'Prix unitaire', montant: 'Montant', total: 'Total à payer', date: 'Date'
    }
};
const FX_LABEL_NAMES = {
    reference: 'Référence du compteur', ancien: 'Ancien index', nouvel: 'Nouvel index', difference: 'Différence (consommation)',
    prix: 'Prix unitaire', montant: 'Montant d’un compteur', total: 'Total général', date: 'Date de la facture'
};

// ---------- Petits outils texte / nombres ----------
function fxNormRef(s) { return String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(); }
function fxEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function fxLabelRe(label) {
    // « Ancien index » trouve aussi « Ancien index 2 : » et « ANCIEN INDEX: », jamais « Ancien indexation ».
    // Le libellé doit être suivi de « : », d'une tabulation ou de la fin de la case (valeur dans la case d'à côté).
    const base = String(label || '').trim().replace(/\s*:\s*$/, '');
    if (!base) return null;
    const words = base.split(/\s+/).map(fxEsc).join('\\s+');
    return new RegExp('(?<![\\p{L}\\p{N}_])(' + words + ')(?:\\s*(\\d+))?\\s*(:|\\t|$)[ \\t\\u00a0]*', 'iu');
}
function fxInt(t) {
    const m = String(t || '').replace(/[\s  .]/g, '').match(/-?\d+/);
    if (!m) throw new Error('Pas de nombre dans « ' + t + ' »');
    return parseInt(m[0], 10);
}
function fxFloat(t) {
    const s = String(t || '').replace(/[\s  ]/g, '').replace(',', '.');
    const m = s.match(/-?\d+(?:\.\d+)?/);
    if (!m) throw new Error('Pas de nombre dans « ' + t + ' »');
    return parseFloat(m[0]);
}
function fxFmtNum(v, dec, sep) {
    const neg = v < 0; v = Math.abs(v);
    const [i, d] = (dec ? v.toFixed(dec) : String(Math.round(v))).split('.');
    const s = i.replace(/\B(?=(\d{3})+(?!\d))/g, sep == null ? ' ' : sep);
    return (neg ? '-' : '') + s + (d ? ',' + d : '');
}
function fxFmtIndex(v, cfg) { const t = fxFmtNum(v, 0, cfg.sepMilliers); return cfg.unite ? t + ' ' + cfg.unite : t; }
function fxFmtMoney(v, cfg) {
    const whole = Math.abs(v - Math.round(v)) < 1e-6;
    const t = fxFmtNum(v, whole ? 0 : 2, cfg.sepMilliers);
    return cfg.devise ? t + ' ' + cfg.devise : t;
}
function fxFmtDate(d, fmt) {
    const p = n => String(n).padStart(2, '0');
    return String(fmt || 'JJ/MM/AAAA').replace('AAAA', d.getFullYear()).replace('MM', p(d.getMonth() + 1)).replace('JJ', p(d.getDate()));
}
// Règle du dernier chiffre : on lit TOUS les chiffres, puis on enlève celui de droite.
function fxApplyLastDigit(brut, ignore) {
    let c = String(brut || '').replace(/\D/g, '');
    if (!c) throw new Error('Aucun chiffre lu');
    if (ignore) { if (c.length < 2) throw new Error('Index trop court pour retirer le dernier chiffre'); c = c.slice(0, -1); }
    return parseInt(c, 10);
}

// ---------- Nom du fichier : on garde ta façon de nommer, seule la date change ----------
const FX_MOIS = [['janvier', 'janvier'], ['février', 'fevrier'], ['mars', 'mars'], ['avril', 'avril'], ['mai', 'mai'], ['juin', 'juin'],
    ['juillet', 'juillet'], ['août', 'aout'], ['septembre', 'septembre'], ['octobre', 'octobre'], ['novembre', 'novembre'], ['décembre', 'decembre']];
function fxCase(model, t) { return model === model.toUpperCase() ? t.toUpperCase() : model[0] === model[0].toUpperCase() ? t[0].toUpperCase() + t.slice(1) : t.toLowerCase(); }
function fxRename(stem, d) {
    const p = n => String(n).padStart(2, '0');
    const Y = d.getFullYear(), M = p(d.getMonth() + 1), D = p(d.getDate());
    let r;
    if ((r = stem.match(/(?<!\d)(\d{4})([-_])(\d{2})\2(\d{2})(?!\d)/))) return stem.replace(r[0], [Y, M, D].join(r[2]));
    if ((r = stem.match(/(?<!\d)(\d{2})([-_])(\d{2})\2(\d{4})(?!\d)/))) return stem.replace(r[0], [D, M, Y].join(r[2]));
    if ((r = stem.match(/(?<!\d)(\d{4})([-_])(\d{2})(?!\d)/))) return stem.replace(r[0], [Y, M].join(r[2]));
    if ((r = stem.match(/(?<!\d)(\d{2})([-_])(\d{4})(?!\d)/))) return stem.replace(r[0], [M, Y].join(r[2]));
    const all = [...new Set(FX_MOIS.flat())].sort((a, b) => b.length - a.length);
    const re = new RegExp('(?<![\\p{L}])(' + all.join('|') + ')(?:([-_ ])(\\d{4}))?(?![\\p{L}])', 'iu');
    if ((r = stem.match(re))) {
        const accent = /[éûà]/i.test(r[1]);
        const target = fxCase(r[1], FX_MOIS[d.getMonth()][accent ? 0 : 1]);
        return stem.replace(r[0], target + (r[3] ? (r[2] || '') + Y : ''));
    }
    // « FEICOM 11 » : le nombre à la fin est le mois -> « FEICOM 12 » (même nombre de chiffres)
    if ((r = stem.match(/^(.*?[\s_-])(\d{1,2})$/)) && +r[2] >= 1 && +r[2] <= 12) return r[1] + (r[2].length === 2 ? M : String(+M));
    return stem + '_' + [Y, M, D].join('-');
}

// ---------- Lecture du .docx ----------
function fxB64ToBytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function fxBlobToB64(blob) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
}
async function fxOpenDocx(b64) {
    await fxLibs('jszip');
    const zip = await JSZip.loadAsync(fxB64ToBytes(b64));
    const f = zip.file('word/document.xml');
    if (!f) throw new Error('Ce fichier n’est pas un document Word (.docx) valide');
    const xml = new DOMParser().parseFromString(await f.async('string'), 'application/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('Document Word illisible');
    return { zip, xml };
}
// Toutes les lignes (paragraphes) du document dans l'ordre, tableaux compris
function fxParas(xml) {
    return [...xml.getElementsByTagNameNS(FX_W, 'p')].map(p => {
        const ts = [...p.getElementsByTagNameNS(FX_W, 't')].filter(t => fxClosest(t, 'p') === p);
        return { p, ts, text: ts.map(t => t.textContent).join('') };
    });
}
function fxClosest(el, local) { for (let n = el.parentNode; n && n.nodeType === 1; n = n.parentNode) if (n.namespaceURI === FX_W && n.localName === local) return n; return null; }
function fxText(para) { return para.ts.map(t => t.textContent).join(''); }

// Où est la valeur d'un repère ? même ligne, sinon case suivante du tableau
function fxFind(paras, label) {
    const re = fxLabelRe(label);
    if (!re) return [];
    const out = [];
    paras.forEach((para, i) => {
        const m = para.text.match(re);
        if (!m) return;
        const start = m.index + m[0].length;
        let rest = para.text.slice(start);
        const cut = rest.search(/\t| {3,}/);
        const end = start + (cut >= 0 ? cut : rest.length);
        const value = para.text.slice(start, end).trim();
        let loc = { para, start, end, value, order: i };
        if (!value) {   // libellé seul dans sa case -> valeur dans la case d'à côté
            const cell = fxClosest(para.p, 'tc');
            let next = cell && cell.nextElementSibling;
            while (next && !(next.namespaceURI === FX_W && next.localName === 'tc')) next = next.nextElementSibling;
            if (next) {
                const np = paras.find(x => fxClosest(x.p, 'tc') === next && x.text.trim()) || paras.find(x => fxClosest(x.p, 'tc') === next);
                if (np) loc = { para: np, start: 0, end: np.text.length, value: np.text.trim(), order: i, cellOf: para };
            }
        }
        out.push({ ...loc, num: m[2] ? parseInt(m[2], 10) : null });
    });
    return out;
}
// Remplace les caractères [start, end) d'une ligne par un nouveau texte, en gardant le style du premier morceau
function fxReplace(xml, loc, newText) {
    const para = loc.para;
    para.text = fxText(para);
    if (!para.ts.length) {   // case vide : on crée le texte en copiant le style du libellé
        const r = xml.createElementNS(FX_W, 'w:r');
        const srcR = loc.cellOf && loc.cellOf.ts[0] && fxClosest(loc.cellOf.ts[0], 'r');
        const rPr = srcR && [...srcR.childNodes].find(n => n.localName === 'rPr');
        if (rPr) r.appendChild(rPr.cloneNode(true));
        const t = xml.createElementNS(FX_W, 'w:t');
        t.setAttribute('xml:space', 'preserve'); t.textContent = newText;
        r.appendChild(t); para.p.appendChild(r); para.ts.push(t); para.text = newText;
        return;
    }
    const { start, end } = loc;
    let pos = 0, written = false;
    for (const t of para.ts) {
        const s = t.textContent, a = pos, b = pos + s.length;
        pos = b;
        // morceau touché par [start, end) ; pour une insertion (valeur vide), le morceau où tombe start
        const hit = start < end ? (b > start && a < end) : (!written && a <= start && start <= b);
        if (!hit) continue;
        const from = Math.max(0, start - a), to = Math.min(s.length, Math.max(from, end - a));
        t.textContent = s.slice(0, from) + (written ? '' : newText) + s.slice(to);
        t.setAttribute('xml:space', 'preserve');
        written = true;
    }
    if (!written) { const t = para.ts[para.ts.length - 1]; t.textContent += newText; t.setAttribute('xml:space', 'preserve'); }
    para.text = fxText(para);
}

// ---------- Factures « en tableau » : titres sur une ligne, valeurs sur la ligne du dessous ----------
// | Ancien KW/H | Nouveau KW/H | Différence… | Prix unitaire | Total a payé | [TOTAL X 1 ET 2] | Date |
// | 143908KW/H  | 149155KW/H   | 5247KW/H    | 150FCFA       | 787 050 FCFA | 787 050 + …      | 02/11/2026 |
// Un tableau = un compteur. Référence : « (45879755) » dans la ligne de titre, sinon « Numéro compteur : … » juste avant.
function fxNorm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s ]+/g, ' ').trim(); }
function fxKids(el, local) { return [...el.childNodes].filter(n => n.nodeType === 1 && n.namespaceURI === FX_W && n.localName === local); }
function fxCellParas(tc, byEl) { return [...tc.getElementsByTagNameNS(FX_W, 'p')].map(p => byEl.get(p)).filter(Boolean); }
// Emplacement de la valeur d'une case : son premier paragraphe non vide (sans les espaces autour)
function fxCellLoc(tc, byEl) {
    const ps = fxCellParas(tc, byEl);
    const para = ps.find(x => x.text.trim()) || ps[0];
    if (!para) return null;
    const lead = para.text.length - para.text.replace(/^[\s ]+/, '').length;
    const end = para.text.replace(/[\s ]+$/, '').length;
    return { para, start: Math.min(lead, end), end, value: para.text.trim(), cell: tc, paras: ps };
}
const FX_REF_NEAR = /(?:n[°o]?\.?|num[eé]ro|nr\.?)?\s*(?:de\s+)?(?:compteur|conteur|cpt)\s*[:.]?\s*([A-Z0-9][A-Z0-9 -]{3,})/i;
function fxTableBlocks(xml, paras) {
    const byEl = new Map(paras.map(x => [x.p, x]));
    const order = x => paras.indexOf(x);
    const tables = [...xml.getElementsByTagNameNS(FX_W, 'tbl')].filter(t => !fxClosest(t, 'tbl'));
    const blocks = [];
    let prevEnd = -1;
    for (const tbl of tables) {
        const rows = fxKids(tbl, 'tr');
        const tPars = [...tbl.getElementsByTagNameNS(FX_W, 'p')].map(p => byEl.get(p)).filter(Boolean);
        const tStart = tPars.length ? order(tPars[0]) : prevEnd, tEnd = tPars.length ? order(tPars[tPars.length - 1]) : prevEnd;
        for (let r = 0; r < rows.length - 1; r++) {
            const cells = fxKids(rows[r], 'tc');
            const texts = cells.map(c => fxNorm(fxCellParas(c, byEl).map(x => x.text).join(' ')));
            const col = re => texts.findIndex(t => re.test(t));
            const ci = { ancien: col(/^ancien/), nouvel: col(/^nouve(au|l)/), difference: col(/^diff/), prix: col(/prix/),
                montant: col(/^(total a pay|montant)/), totalGen: col(/^total(?! a pay)/), date: col(/^date/) };
            if (ci.ancien < 0 || ci.nouvel < 0) continue;
            const vals = fxKids(rows[r + 1], 'tc');
            const b = { table: tbl, header: rows[r] };
            ['ancien', 'nouvel', 'difference', 'prix', 'montant', 'totalGen', 'date'].forEach(k => { b[k] = ci[k] >= 0 && vals[ci[k]] ? fxCellLoc(vals[ci[k]], byEl) : null; });
            // Référence : ligne de titre du tableau, sinon texte juste avant le tableau
            const title = rows.slice(0, r).map(row => fxKids(row, 'tc').map(c => fxCellParas(c, byEl).map(x => x.text).join(' ')).join(' ')).join(' ');
            let ref = (title.match(/\(\s*([A-Z0-9-]{4,})\s*\)/i) || [])[1] || (title.match(FX_REF_NEAR) || [])[1] || '';
            if (!ref) {
                const before = paras.slice(prevEnd + 1, tStart).map(x => x.text).join('\n');
                ref = (before.match(FX_REF_NEAR) || [])[1] || '';
            }
            b.ref = ref.trim(); b.key = fxNormRef(ref);
            b.label = title.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
            b.order = tStart;
            blocks.push(b);
            break;
        }
        prevEnd = tEnd;
    }
    blocks.forEach((b, i) => { b.n = i + 1; });
    return blocks;
}
// Réécrit un nombre en gardant la façon dont il était écrit (« 143908KW/H », « 787 050 FCFA », « 4 051kW/h »)
function fxLike(old, v, dec) {
    const m = String(old || '').match(/^([^\d-]*?)(-?\d[\d   .]*\d|-?\d)(.*)$/s);
    if (!m) return null;
    const grp = (m[2].match(/\d([   .])\d{3}(?!\d)/) || [])[1];
    const sep = grp != null ? grp : (String(Math.round(Math.abs(v))).length > 3 && /\d{4}/.test(m[2]) ? '' : ' ');
    return m[1] + fxFmtNum(v, dec || 0, sep) + m[3];
}

// ---------- Analyse d'une facture : compteurs, index, montants ----------
function fxAnalyse(paras, cfg) {
    const L = cfg.labels;
    const tb = fxTableBlocks(paras.length ? paras[0].p.ownerDocument : null, paras);
    if (tb.length) {
        const inTable = x => tb.some(b => b.table.contains(x.para.p));
        const dates = fxFind(paras, L.date).filter(d => d.value && !inTable(d));
        tb.forEach(b => { if (b.date) dates.push(b.date); });
        const totals = tb.filter(b => b.totalGen).map(b => ({ ...b.totalGen, formula: true }));
        return { mode: 'tableau', blocks: tb, totals, dates };
    }
    const refs = fxFind(paras, L.reference).filter(r => r.value);
    const totals = fxFind(paras, L.total);
    const blocks = refs.map((r, i) => ({
        n: i + 1, ref: r.value, key: fxNormRef(r.value), refLoc: r,
        from: r.order, to: i < refs.length - 1 ? refs[i + 1].order : Infinity
    }));
    const lastTotal = totals.length ? totals[totals.length - 1] : null;
    if (blocks.length && lastTotal && lastTotal.order > blocks[blocks.length - 1].from) blocks[blocks.length - 1].to = lastTotal.order;
    // Chaque repère va dans son compteur : par son numéro (« Ancien index 2 ») s'il en a un, sinon par sa place
    const pick = key => {
        const all = fxFind(paras, L[key]);
        blocks.forEach(b => { b[key] = null; });
        all.forEach(loc => {
            const b = (loc.num && blocks.length > 1 && blocks.find(x => x.n === loc.num)) || blocks.find(x => loc.order >= x.from && loc.order < x.to);
            if (b && !b[key]) b[key] = loc;
        });
        return all;
    };
    ['ancien', 'nouvel', 'difference', 'prix', 'montant'].forEach(pick);
    return { mode: 'reperes', blocks, totals, dates: fxFind(paras, L.date) };
}
// Case « TOTAL X 1 ET 2 » : « 787 050 + 383 400 = 1 170 450 FCFA » (ou sur deux lignes « … + … » / « Total=… »)
function fxWriteFormula(xml, loc, montants, total) {
    const ps = loc.paras.filter(x => x.text.trim());
    if (!ps.length) { fxReplace(xml, loc, montants.map(m => fxFmtNum(m, 0, ' ')).join(' + ') + ' = ' + fxFmtNum(total, 0, ' ')); return; }
    ps.forEach(para => {
        const t = para.text;
        const lead = t.length - t.replace(/^[\s ]+/, '').length, end = t.replace(/[\s ]+$/, '').length;
        const body = t.slice(lead, end);
        let out;
        if (body.includes('+')) {
            const first = body.split('+')[0];
            const parts = montants.map(m => fxLike(first.trim(), m) || fxFmtNum(m, 0, ' ')).join(' + ');
            const eq = body.indexOf('=');
            out = eq >= 0 ? parts + ' = ' + (fxLike(body.slice(eq + 1).trim(), total) || fxFmtNum(total, 0, ' ')) : parts;
        } else out = fxLike(body, total);
        if (out != null) fxReplace(xml, { para, start: lead, end }, out);
    });
}
// Résumé lisible d'un .docx (pour la liste « Mes factures »)
async function fxInspect(b64, cfg) {
    const { xml } = await fxOpenDocx(b64);
    const a = fxAnalyse(fxParas(xml), cfg);
    return {
        mode: a.mode,
        compteurs: a.blocks.map(b => ({ n: b.n, ref: b.ref, key: b.key, label: b.label || '', nouvel: b.nouvel ? b.nouvel.value : '', ancien: b.ancien ? b.ancien.value : '' })),
        total: a.totals.length ? a.totals[a.totals.length - 1].value : '',
        date: a.dates.length ? a.dates[0].value : ''
    };
}

// ---------- Mise à jour complète d'une facture ----------
// releves : { numéroCompteur: { nouvelIndex, brut, confiance, remarque, photo } }
async function fxUpdateInvoice(doc, releves, cfg, today) {
    const { zip, xml } = await fxOpenDocx(doc.b64);
    const paras = fxParas(xml);
    const a = fxAnalyse(paras, cfg);
    if (!a.blocks.length) throw new Error('Aucun compteur trouvé dans ' + doc.name + ' (ni tableau « Ancien / Nouveau », ni « ' + cfg.labels.reference + ' »)');
    const montants = [];
    const alerts = [], lines = [];
    let total = 0, missing = 0;
    const tarifs = cfg.tarifs || {};
    for (const b of a.blocks) {
        const r = releves[b.n];
        if (!r) {
            missing++;
            const msg = `Photo manquante pour le compteur ${b.n} (réf. ${b.ref})`;
            alerts.push(msg);
            let old = 0; try { if (b.montant) old = fxFloat(b.montant.value); } catch (e) {}
            total += old; montants.push(old);
            lines.push({ n: b.n, ref: b.ref, statut: 'PHOTO_MANQUANTE', alerte: msg, montant: old });
            continue;
        }
        if (!b.nouvel) throw new Error(`« ${cfg.labels.nouvel} » introuvable pour le compteur ${b.n}`);
        const ancien = fxInt(b.nouvel.value);
        const nouvel = r.nouvelIndex;
        const diff = nouvel - ancien;
        const la = [];
        if (diff < 0) la.push(`Nouvel index (${nouvel}) plus petit que l'ancien (${ancien}) : vérifie la photo`);
        if (r.confiance && r.confiance !== 'haute' && !r.manuel) la.push(`Lecture « ${r.confiance} »${r.remarque ? ' (' + r.remarque + ')' : ''}`);
        let prix = cfg.prix;
        if (tarifs[b.key] != null) prix = +tarifs[b.key];
        else if (b.prix && b.prix.value) { try { prix = fxFloat(b.prix.value); } catch (e) {} }
        const montant = diff * prix;
        total += montant; montants.push(montant);
        // L'ancien « Nouvel index » devient « Ancien index »
        // L'ancienne case « Ancien » sert de modèle d'écriture pour le nouvel index (« 149155KW/H »)
        const styleIdx = b.nouvel.value;
        const todo = [['ancien', ancien, true, 'i'], ['nouvel', nouvel, true, 'i'],
            ['difference', diff, true, 'i'], ['montant', montant, a.blocks.length > 1 || a.mode === 'tableau', 'm']];
        todo.forEach(([k, n, req, kind]) => {
            const fallback = kind === 'i' ? fxFmtIndex(n, cfg) : fxFmtMoney(n, cfg);
            const like = b[k] && (fxLike(b[k].value, n, kind === 'm' && Math.abs(n - Math.round(n)) > 1e-6 ? 2 : 0) || (kind === 'i' && fxLike(styleIdx, n)));
            if (b[k]) fxReplace(xml, b[k], like || fallback);
            else if (req) la.push(`Repère « ${cfg.labels[k]} » introuvable (compteur ${b.n})`);
        });
        alerts.push(...la);
        lines.push({ n: b.n, ref: b.ref, brut: r.brut, ancien, nouvel, diff, prix, montant, confiance: r.manuel ? 'saisie' : r.confiance, photo: r.photo || '', statut: la.length ? 'ALERTE' : 'OK', alerte: la.join(' | ') });
    }
    // Total général = somme de tous les compteurs
    const totalTxt = fxFmtMoney(total, cfg);
    if (a.totals.length) a.totals.forEach(t => t.formula ? fxWriteFormula(xml, t, montants, total) : fxReplace(xml, t, fxLike(t.value, total) || totalTxt));
    else if (a.blocks.length > 1) alerts.push(`Repère « ${cfg.labels.total} » introuvable dans cette facture à ${a.blocks.length} compteurs`);
    // Date du jour partout où il y a « Date : »
    const dateTxt = fxFmtDate(today, cfg.formatDate);
    if (a.dates.length) a.dates.forEach(d => fxReplace(xml, d, d.value && /\d/.test(d.value) ? d.value.replace(/\d{1,4}[\/.-]\d{1,2}[\/.-]\d{2,4}/, dateTxt) : dateTxt));
    else alerts.push(`Repère « ${cfg.labels.date} » introuvable`);

    zip.file('word/document.xml', new XMLSerializer().serializeToString(xml));
    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
    const stem = doc.name.replace(/\.docx$/i, '');
    const statut = missing ? 'INCOMPLET' : alerts.length ? 'OK_AVEC_ALERTE' : 'OK';
    return { blob, b64: await fxBlobToB64(blob), name: fxRename(stem, today) + '.docx', total, totalTxt, lines, alerts, statut, nbCompteurs: a.blocks.length };
}

// ---------- Aperçu et PDF ----------
// L'aperçu du navigateur n'affiche pas les « zones de texte » Word (en-tête de la société, n° de facture…).
// Pour l'aperçu et le PDF seulement, chaque ligne de zones de texte devient un petit tableau sans bordure,
// cases dans l'ordre gauche -> droite. Le fichier Word lui-même n'est jamais modifié.
function fxPt(style, prop) { const m = String(style || '').match(new RegExp(prop + '\\s*:\\s*(-?[\\d.]+)pt')); return m ? parseFloat(m[1]) : 0; }
function fxFlattenTextboxes(xml) {
    const V = 'urn:schemas-microsoft-com:vml';
    const el = (n) => xml.createElementNS(FX_W, 'w:' + n);
    const withVal = (n, attrs) => { const e = el(n); Object.entries(attrs).forEach(([k, v]) => e.setAttributeNS(FX_W, 'w:' + k, v)); return e; };
    const paras = [...xml.getElementsByTagNameNS(FX_W, 'p')].filter(p => !fxClosest(p, 'txbxContent'));
    paras.forEach(p => {
        const boxes = [];
        [...p.getElementsByTagNameNS(FX_W, 'txbxContent')].forEach(tx => {
            if (fxClosest(tx, 'p') !== p) return;
            // conteneur à retirer : le w:pict ou mc:AlternateContent qui l'entoure
            let c = tx; while (c.parentNode && c.parentNode !== p && !(c.localName === 'pict' || c.localName === 'AlternateContent' || c.localName === 'drawing')) c = c.parentNode;
            let top = c; while (top.parentNode && top.parentNode !== p && top.parentNode.localName !== 'r') top = top.parentNode;
            if (boxes.some(b => b.node === top || b.node.contains(top) || top.contains(b.node))) return;
            const shape = tx.parentNode && tx.parentNode.parentNode;
            const style = shape && shape.getAttribute ? shape.getAttribute('style') : '';
            boxes.push({ node: top, tx, left: fxPt(style, 'margin-left') + fxPt(style, '(?<!-)left'), width: fxPt(style, 'width') || 200 });
        });
        if (!boxes.length) return;
        boxes.sort((a, b) => a.left - b.left);
        const tbl = el('tbl');
        const tblPr = el('tblPr');
        tblPr.appendChild(withVal('tblW', { w: '0', type: 'auto' }));
        const borders = el('tblBorders');
        ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].forEach(s => borders.appendChild(withVal(s, { val: 'nil' })));
        tblPr.appendChild(borders);
        tbl.appendChild(tblPr);
        const tr = el('tr');
        boxes.forEach(b => {
            const tc = el('tc');
            const tcPr = el('tcPr'); tcPr.appendChild(withVal('tcW', { w: String(Math.round(b.width * 20)), type: 'dxa' })); tc.appendChild(tcPr);
            [...b.tx.childNodes].filter(n => n.localName === 'p' || n.localName === 'tbl').forEach(n => tc.appendChild(n.cloneNode(true)));
            if (!tc.getElementsByTagNameNS(FX_W, 'p').length) tc.appendChild(el('p'));
            tr.appendChild(tc);
            b.node.parentNode.removeChild(b.node);
        });
        tbl.appendChild(tr);
        p.parentNode.insertBefore(tbl, p);
    });
}
async function fxPreviewBlob(blobOrB64) {
    const b64 = typeof blobOrB64 === 'string' ? blobOrB64 : await fxBlobToB64(blobOrB64);
    try {
        const { zip, xml } = await fxOpenDocx(b64);
        if (!xml.getElementsByTagNameNS(FX_W, 'txbxContent').length) return new Blob([fxB64ToBytes(b64)]);
        fxFlattenTextboxes(xml);
        zip.file('word/document.xml', new XMLSerializer().serializeToString(xml));
        return await zip.generateAsync({ type: 'blob' });
    } catch (e) { return new Blob([fxB64ToBytes(b64)]); }
}
async function fxRenderPreview(blobOrB64, box) {
    await fxLibs('preview');
    const blob = await fxPreviewBlob(blobOrB64);
    box.innerHTML = '';
    await docx.renderAsync(blob, box, null, { className: 'docx', inWrapper: true, ignoreWidth: false, ignoreHeight: false, breakPages: true, renderHeaders: true, renderFooters: true, useBase64URL: true });
}
// Word -> PDF : chaque page de l'aperçu Word devient une page du PDF (même taille que dans Word)
async function fxDocxToPdf(blobOrB64, filename) {
    await fxLibs('preview', 'jspdf', 'canvas');
    const host = document.createElement('div');
    host.className = 'fx-pdf-host';
    document.body.appendChild(host);
    try {
        await fxRenderPreview(blobOrB64, host);
        const pages = [...host.querySelectorAll('section.docx')];
        if (!pages.length) throw new Error('Document vide');
        let pdf = null;
        for (const page of pages) {
            const w = page.offsetWidth, h = page.offsetHeight;
            const canvas = await html2canvas(page, { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false });
            const fmt = [w * 0.75, h * 0.75];   // px -> points
            const orient = w > h ? 'landscape' : 'portrait';
            if (!pdf) pdf = new jspdf.jsPDF({ unit: 'pt', format: fmt, orientation: orient, compress: true });
            else pdf.addPage(fmt, orient);
            pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, fmt[0], fmt[1]);
        }
        return new File([pdf.output('blob')], filename || 'facture.pdf', { type: 'application/pdf' });
    } finally { host.remove(); }
}
