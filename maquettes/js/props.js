'use strict';
/* ============================================================
   Maquettes : réglages de la sélection et choix des couleurs
   Le même contenu sert à droite sur PC et dans une feuille du bas sur téléphone.
   ============================================================ */
const Props = (() => {
  const PALETTE = ['#16181D', '#4B515C', '#8A93A3', '#D5D8DE', '#F4F5F7', '#FFFFFF', '#FFE28A', '#F5B800', '#E51C2C', '#F26B21', '#12924A', '#0E8F8F', '#2563EB', '#6D3BD1', '#D6336C', '#7A4B2A'];
  const ic = (n, s = 18) => Icons.svg(n, s);
  const val = (el, k) => k.split('.').reduce((o, x) => (o == null ? o : o[x]), el);
  /** Valeur commune à toute la sélection, ou undefined. */
  function same(list, k) { const v = val(list[0], k); return list.every(e => val(e, k) === v) ? v : undefined; }
  const n1 = v => (v == null ? '' : Math.round(v * 10) / 10);

  /* ---------- Morceaux d'interface ---------- */
  const num = (l, k, lab, o = {}) => `<label class="lf"><i>${lab}</i><input class="f" type="number" inputmode="decimal" data-k="${k}" value="${n1(o.v !== undefined ? o.v : same(l, k))}"${o.min != null ? ` min="${o.min}"` : ''}${o.max != null ? ` max="${o.max}"` : ''} step="${o.step || 1}" aria-label="${o.say || lab}"></label>`;
  const color = (l, k, lab, o = {}) => { const v = same(l, k); return `<div class="lf w"><i>${lab}</i><button class="sw" data-color="${k}"${o.none ? ' data-none="1"' : ''} aria-label="${lab}"><i class="${R.isTransparent(v) ? 'none-c' : ''}" style="background:${R.isTransparent(v) ? '' : esc(v)}"></i>${v === undefined ? 'Plusieurs' : R.isTransparent(v) ? 'Aucune' : esc(String(v).toUpperCase())}</button></div>`; };
  const seg = (l, k, opts, lab) => { const v = same(l, k); return `<div class="seg" role="group" aria-label="${lab || ''}">${opts.map(([x, t, title]) => `<button data-set="${k}" data-v="${x}" class="${String(v) === String(x) ? 'on' : ''}" aria-pressed="${String(v) === String(x)}" title="${esc(title || t)}"${title ? ` aria-label="${esc(title)}"` : ''}>${t}</button>`).join('')}</div>`; };
  const toggle = (l, k, lab) => `<label class="tg">${lab}<input type="checkbox" data-k="${k}" ${same(l, k) ? 'checked' : ''}></label>`;
  const range = (l, k, lab, min, max, step, f) => { const v = same(l, k); return `<label class="rg"><span>${lab}</span><input type="range" data-k="${k}" data-f="${f || ''}" min="${min}" max="${max}" step="${step}" value="${v == null ? max : v}"><output>${fmt(v == null ? max : v, f)}</output></label>`; };
  const fmt = (v, f) => (f === '%' ? Math.round(v * 100) + ' %' : String(Math.round(v * 100) / 100).replace('.', ','));
  const text = (l, k, lab, o = {}) => `<label class="lf w"><i>${lab}</i>${o.area ? `<textarea class="f" rows="${o.area}" data-k="${k}">${esc(same(l, k) || '')}</textarea>` : `<input class="f" data-k="${k}" value="${esc(same(l, k) || '')}">`}</label>`;
  const pickOf = (l, k, lab, opts) => { const v = same(l, k); return `<label class="lf w"><i>${lab}</i><select class="f" data-k="${k}">${v === undefined ? '<option value="" selected disabled>Plusieurs</option>' : ''}${opts.map(([x, t]) => `<option value="${esc(x)}"${String(v == null ? '' : v) === String(x) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`; };
  const act = (a, icon, lab, on) => `<button class="ic${on ? ' on' : ''}" data-act="${a}" title="${lab}" aria-label="${lab}">${ic(icon)}</button>`;
  const box = (title, html, extra = '') => `<div class="ps">${title ? `<h3>${title}${extra}</h3>` : ''}${html}</div>`;

  /* ---------- Contenu ---------- */
  function html(list, phone) {
    if (!list.length) return pageHtml(phone);
    const one = list.length === 1 ? list[0] : null, t = one ? one.type : null, all = f => list.every(f), lock = all(e => e.locked);
    const head = `<div class="ps">${one ? `<input class="f" data-k="name" data-name value="${esc(one.name)}" placeholder="${esc(elName(one))}" aria-label="Nom">` : `<h3>${list.length} éléments</h3>`}
      <div class="acts">${act('dup', 'duplicate', 'Dupliquer')}${act('front', 'front', 'Mettre devant')}${act('back', 'behind', 'Mettre derrière')}${act('lock', lock ? 'lock' : 'unlock', lock ? 'Déverrouiller' : 'Verrouiller', lock)}${act('hide', 'eyeOff', 'Masquer')}${act('del', 'trash', 'Supprimer')}</div>
      ${one && R.holds(one) && !one.section ? `<div class="g2"><button class="b" data-act="zoom">${ic('focus')}Zoomer</button><button class="b" data-act="play">${ic('play')}Voir</button></div>` : ''}</div>`;
    if (lock) return head + box('', '<p class="soft">Verrouillé : il ne peut pas bouger par erreur. Le cadenas le libère.</p>' + (one && one.hots ? '<p class="soft">Cette capture est cliquable : touche Voir, puis ses boutons.</p>' : ''));
    const line = e => e.type === 'line' || e.type === 'connector';
    let out = head;

    if (one && !line(one)) out += box('Position et taille', `<div class="g2">${num(list, 'x', 'X', { say: 'Position horizontale' })}${num(list, 'y', 'Y', { say: 'Position verticale' })}${num(list, 'w', 'L', { min: 1, say: 'Largeur' })}${t === 'text' ? num(list, 'rotation', '°', { say: 'Rotation' }) : num(list, 'h', 'H', { min: 1, say: 'Hauteur' })}${t !== 'text' && t !== 'frame' ? num(list, 'rotation', '°', { say: 'Rotation' }) : ''}${t === 'rect' || t === 'image' || (t === 'frame' && !one.section) || (t === 'text' && !R.isTransparent(one.bg)) ? num(list, 'radius', 'R', { min: 0, say: 'Arrondi des coins' }) : ''}</div>`);
    if (list.length > 1 || (one && !line(one) && inScreen(one))) out += box(list.length > 1 ? 'Aligner' : 'Aligner dans l’écran', `<div class="acts">${act('al-left', 'alignL', 'Aligner à gauche')}${act('al-centerH', 'alignCH', 'Centrer en largeur')}${act('al-right', 'alignR', 'Aligner à droite')}${act('al-top', 'alignT', 'Aligner en haut')}${act('al-middle', 'alignCV', 'Centrer en hauteur')}${act('al-bottom', 'alignB', 'Aligner en bas')}${list.length > 2 ? act('al-distH', 'distH', 'Même espace en largeur') + act('al-distV', 'distV', 'Même espace en hauteur') : ''}${list.length > 1 ? act('group', 'group', 'Grouper') : ''}${all(e => e.groupId) ? act('ungroup', 'blocks', 'Défaire le groupe') : ''}${list.filter(R.holds).length > 1 ? act('tidy', 'tidy', 'Ranger les écrans') : ''}</div>`);

    if (t === 'frame') {
      const cur = SCREENS.flatMap(g => g.items).find(i => i[1] === one.w && i[2] === one.h);
      if (!one.section) out += box('Écran', `<label class="lf w"><i>Format</i><select class="f" data-size><option value="">${cur ? '' : 'Libre'}</option>${SCREENS.map(g => `<optgroup label="${g.group}">${g.items.map(i => `<option value="${i[1]}x${i[2]}"${i === cur ? ' selected' : ''}>${i[0]} (${i[1]} × ${i[2]})</option>`).join('')}</optgroup>`).join('')}</select></label>${color(list, 'fill', 'Fond', { none: true })}<button class="b" data-act="image">${ic('image')}${one.assetId ? 'Changer l’image' : 'Mettre une image'}</button>${one.assetId ? `<button class="b" data-act="noimage">Enlever l’image</button>` : ''}`);
      else out += box('Zone', color(list, 'fill', 'Couleur') + '<p class="soft">Une zone regroupe des écrans. Tire son nom pour tout déplacer d’un coup.</p>');
    }
    if (t === 'device') out += box('Appareil', `${color(list, 'frameColor', 'Coque')}${color(list, 'screenColor', 'Écran')}${one.device === 'window' ? text(list, 'url', 'Adresse') : ''}${one.device === 'phone' ? toggle(list, 'statusBar', 'Heure et batterie') + toggle(list, 'notch', 'Encoche') + toggle(list, 'homeBar', 'Trait du bas') : ''}<button class="b" data-act="image">${ic('image')}${one.assetId ? 'Changer l’image' : 'Mettre une image'}</button>${one.assetId ? '<button class="b" data-act="noimage">Enlever l’image</button>' : ''}`);
    if (all(e => e.type === 'text')) out += box('Texte', `${one && phone ? `<button class="b" data-act="text">${ic('edit')}Modifier le texte</button>` : ''}${pickOf(list, 'fontFamily', 'Police', FONTS.map(f => [f, f]))}<div class="g2">${num(list, 'fontSize', 'T', { min: 4, max: 400, say: 'Taille du texte' })}${num(list, 'lineHeight', '↕', { min: 0.7, max: 3, step: 0.05, say: 'Espace entre les lignes' })}</div><div class="acts">${act('t-bold', 'bold', 'Gras', same(list, 'bold'))}${act('t-italic', 'italic', 'Italique', same(list, 'italic'))}${act('t-underline', 'underline', 'Souligné', same(list, 'underline'))}</div>${seg(list, 'align', [['left', ic('txtL'), 'Texte à gauche'], ['center', ic('txtC'), 'Texte centré'], ['right', ic('txtR'), 'Texte à droite']], 'Alignement du texte')}${color(list, 'color', 'Couleur')}${color(list, 'bg', 'Fond', { none: true })}${same(list, 'bg') !== 'transparent' ? range(list, 'padding', 'Marge', 0, 48, 1) : ''}`);
    if (all(e => ['rect', 'ellipse', 'path'].includes(e.type) && !e.hot)) out += box('Couleur', `${seg(list, 'fillMode', [['fill', 'Plein'], ['both', 'Les deux'], ['stroke', 'Contour']], 'Remplissage')}${same(list, 'fillMode') !== 'stroke' ? color(list, 'fill', 'Plein') : ''}${same(list, 'fillMode') !== 'fill' ? color(list, 'stroke', 'Contour') + range(list, 'strokeWidth', 'Épaisseur', 1, 40, 1) + toggle(list, 'dashed', 'Pointillés') : ''}${one && !phone && !lock ? `<button class="b" data-act="nodes">${ic('edit')}Déformer point par point</button>` : ''}`);
    if (all(line)) out += box('Trait', `${color(list, 'stroke', 'Couleur')}${range(list, 'strokeWidth', 'Épaisseur', 1, 24, 1)}${all(e => e.type === 'connector') ? seg(list, 'style', [['curved', 'Courbe'], ['elbow', 'Coudé'], ['straight', 'Droit']], 'Forme') + text(list, 'label', 'Texte') : ''}${toggle(list, 'dashed', 'Pointillés')}${toggle(list, 'arrowStart', 'Flèche au début')}${toggle(list, 'arrowEnd', 'Flèche à la fin')}`);
    if (all(e => e.type === 'image')) out += box('Image', `${seg(list, 'fit', [['cover', 'Remplir'], ['contain', 'Entière'], ['stretch', 'Étirer']], 'Cadrage')}${one ? `<button class="b" data-act="image">${ic('image')}Changer l’image</button>` : ''}`);
    if (all(e => e.type === 'icon')) out += box('Icône', `${color(list, 'color', 'Couleur')}${range(list, 'strokeWidth', 'Épaisseur', 1, 3, 0.25)}<button class="b" data-act="icon">Changer l’icône</button>`);
    if (all(e => e.type === 'badge')) out += box('Numéro', `${one ? num(list, 'num', 'N°', { min: 0 }) : ''}${color(list, 'color', 'Couleur')}`);
    if (t === 'widget') out += box(typeLabel(one), widget(one, list));
    if (list.every(e => !line(e) && e.type !== 'frame')) out += box('Au toucher', `<button class="sw" data-act="link">${ic('link')}<span style="flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${linkName(same(list, 'link'))}</span></button><p class="soft">Relie cet élément à un écran, puis touche Voir pour l’essayer comme une vraie appli.</p>`);
    out += box('', range(list, 'opacity', 'Opacité', 0, 1, 0.01, '%'));
    return out;
  }
  const inScreen = e => !!R.parents(Store.page()).get(e.id);
  const linkName = id => { if (!id) return 'Ne fait rien'; const f = Store.findFrame(id); return f ? 'Va à « ' + esc(elName(f.el)) + ' »' : 'Ne fait rien'; };

  function widget(el, l) {
    const w = el.widget, c = color(l, 'color', 'Couleur'), th = seg(l, 'theme', [['light', 'Clair'], ['dark', 'Sombre']], 'Fond'), rad = () => range(l, 'props.radius', 'Arrondi', 0, 30, 1);
    const icons = k => pickOf(l, k, 'Icône', [['none', 'Aucune'], ...Object.keys(Icons.LIB).map(n => [n, Icons.label(n)])]);
    switch (w) {
      case 'button': return text(l, 'props.label', 'Texte') + seg(l, 'props.variant', [['filled', 'Plein'], ['outline', 'Contour'], ['text', 'Texte']], 'Style') + c + rad();
      case 'input': return text(l, 'props.label', 'Titre') + text(l, 'props.placeholder', 'Exemple') + text(l, 'props.value', 'Contenu') + icons('props.icon') + rad() + th;
      case 'dropdown': return text(l, 'props.label', 'Choix') + text(l, 'props.items', 'Liste', { area: 4 }) + toggle(l, 'props.open', 'Liste ouverte') + c + th;
      case 'tabs': return text(l, 'props.items', 'Onglets', { area: 3 }) + num(l, 'props.active', 'Actif', { min: 0, max: 9 }) + c + th;
      case 'tabbar': return text(l, 'props.labels', 'Noms') + text(l, 'props.icons', 'Icônes') + num(l, 'props.active', 'Actif', { min: 0, max: 9 }) + c + th;
      case 'appbar': return text(l, 'props.title', 'Titre') + pickOf(l, 'props.left', 'Gauche', [['none', 'Rien'], ['back', 'Retour'], ['menu', 'Menu'], ['close', 'Fermer']]) + pickOf(l, 'props.right', 'Droite', [['none', 'Rien'], ['search', 'Recherche'], ['more', 'Plus'], ['settings', 'Réglages'], ['share', 'Partager']]) + c;
      case 'switch': return toggle(l, 'props.on', 'Allumé') + c;
      case 'checkbox': return text(l, 'props.label', 'Texte') + toggle(l, 'props.checked', 'Cochée') + c;
      case 'progress': case 'slider': return range(l, 'props.value', 'Valeur', 0, 100, 1) + c;
      default: return c;
    }
  }

  function pageHtml(phone) {
    const pg = Store.page(), cs = pg.comments.slice().sort((a, b) => !!a.done - !!b.done), left = cs.filter(c => !c.done).length;
    return `${phone ? '' : box('Commentaires', cs.length ? `<div class="cms">${cs.map(c => `<button class="cm${c.done ? ' done' : ''}" data-cm="${c.id}"><b>${pg.comments.indexOf(c) + 1}</b><span>${esc(c.text)}<small>${c.done ? 'Réglé' : UI.where(c)}</small></span></button>`).join('')}</div>${left ? `<button class="b" data-act="copycm">${ic('copy')}Copier la liste</button>` : ''}` : '<p class="soft">Aucun commentaire. Appuie sur C, puis clique à l’endroit à commenter.</p>')}
      ${box('Page', `<div class="lf w"><i>Fond</i><button class="sw" data-pagebg><i style="background:${esc(pg.bg)}"></i>${esc(pg.bg.toUpperCase())}</button></div><label class="tg">Aimants d’alignement<input type="checkbox" data-opt="snap" ${Store.project.settings.snap ? 'checked' : ''}></label><label class="tg">Grille<input type="checkbox" data-opt="grid" ${Store.project.settings.grid ? 'checked' : ''}></label><button class="b" data-act="tidyall">${ic('tidy')}Ranger les écrans</button>`)}`;
  }

  /* ---------- Appliquer ---------- */
  function set(k, v, commit = true) {
    const list = Ed.selected(); if (!list.length) return;
    const parts = k.split('.');
    list.forEach(el => {
      if (k === 'x' || k === 'y') { Ed.moveBy(el, k === 'x' ? v - el.x : 0, k === 'y' ? v - el.y : 0); return; }
      if ((k === 'w' || k === 'h') && el.keepRatio) { const r = el.w / el.h; if (k === 'w') el.h = Math.max(1, Math.round(v / r)); else el.w = Math.max(1, Math.round(v * r)); }
      let o = el; parts.slice(0, -1).forEach(p => { o = o[p] || (o[p] = {}); }); o[parts[parts.length - 1]] = v;
      if (el.type === 'text') { if (k === 'w') el.auto = 0; if (k === 'fontFamily') UI.needFont(v); R.fitText(el); }
    });
    UI.remember(k, v);
    Ed.redraw();
    if (commit) Store.commit('prop');
  }
  /** Branche un panneau (PC) ou une feuille (téléphone). again = redessiner le contenu. */
  function wire(root, again) {
    root.addEventListener('input', e => {
      const t = e.target, k = t.dataset.k; if (!k) return;
      if (t.type === 'range') { t.nextElementSibling.textContent = fmt(+t.value, t.dataset.f); set(k, +t.value, false); }
      else if (t.type === 'number') { const v = parseFloat(String(t.value).replace(',', '.')); if (isFinite(v)) set(k, bound(t, v), false); }
      else if (t.type !== 'checkbox' && t.tagName !== 'SELECT') set(k, t.value, false);
    });
    root.addEventListener('change', e => {
      const t = e.target, k = t.dataset.k;
      if (t.dataset.opt) { Store.project.settings[t.dataset.opt] = t.checked; Store.touch(); Ed.redraw(); return; }
      if (t.matches('[data-size]')) { const m = t.value.split('x').map(Number); if (m.length === 2) { set('w', m[0], false); set('h', m[1]); again(); } return; }
      if (!k) return;
      if (t.type === 'checkbox') { set(k, t.checked); again(); }
      else if (t.tagName === 'SELECT') { set(k, t.value); again(); }
      else if (t.type === 'number') { const v = parseFloat(String(t.value).replace(',', '.')); if (isFinite(v)) set(k, bound(t, v)); again(); }
      else { set(k, t.type === 'range' ? +t.value : t.value); if (t.dataset.name != null) UI.treeChanged(); }
    });
    root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
      const d = b.dataset;
      if (d.set) { set(d.set, d.v); again(); }
      else if (d.color) { const l = Ed.selected(); pick(b, same(l, d.color), v => { set(d.color, v, true); const i = b.querySelector('i'); i.style.background = R.isTransparent(v) ? '' : v; i.classList.toggle('none-c', R.isTransparent(v)); b.lastChild.textContent = R.isTransparent(v) ? 'Aucune' : v.toUpperCase(); }, { none: !!d.none, back: again }); }
      else if (d.pagebg !== undefined) pick(b, Store.page().bg, v => { Store.page().bg = v; Store.commit('bg'); Ed.redraw(); b.querySelector('i').style.background = v; b.lastChild.textContent = v.toUpperCase(); }, { back: again });
      else if (d.cm) UI.openComment(d.cm);
      else if (d.act) UI.act(d.act, b, again);
    });
  }
  const bound = (t, v) => clamp(v, t.min !== '' ? +t.min : -1e6, t.max !== '' ? +t.max : 1e6);

  /* ---------- Couleurs ---------- */
  function used() {
    const n = {}; Store.project.pages.forEach(p => p.elements.forEach(e => ['fill', 'stroke', 'color', 'bg', 'screenColor'].forEach(k => { const v = e[k]; if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) n[v.toUpperCase()] = (n[v.toUpperCase()] || 0) + 1; })));
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(c => !PALETTE.includes(c)).slice(0, 16);
  }
  function pick(anchor, value, cb, { none = false, back } = {}) {
    let cur = R.isTransparent(value) ? null : String(value || '#16181D').toUpperCase();
    const sw = c => `<button data-c="${c}" class="${c === cur ? 'on' : ''}" aria-label="${c}"><i style="background:${c}"></i></button>`, mine = used();
    const body = () => `<div class="pad"><div class="sws">${PALETTE.map(sw).join('')}</div>${mine.length ? `<div class="mh" style="padding:0">Dans cette maquette</div><div class="sws">${mine.map(sw).join('')}</div>` : ''}
      <div class="g2"><label class="lf"><i>#</i><input class="f" data-hex value="${cur ? cur.slice(1) : ''}" maxlength="7" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Code de la couleur"></label><label class="b" style="position:relative;overflow:hidden">Autre<input type="color" data-nat value="${cur || '#16181d'}" style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer" aria-label="Autre couleur"></label></div>${none ? '<button class="b" data-c="transparent">Aucune couleur</button>' : ''}</div>`;
    UI.pop({
      title: 'Couleur', html: body(), anchor, light: true, back,
      wire(root) {
        const go = c => { cur = c === 'transparent' ? null : c.toUpperCase(); cb(c === 'transparent' ? c : cur); root.querySelectorAll('.sws button').forEach(x => x.classList.toggle('on', x.dataset.c === cur)); if (cur) { root.querySelector('[data-hex]').value = cur.slice(1); root.querySelector('[data-nat]').value = cur.toLowerCase(); } };
        root.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) go(b.dataset.c); });
        root.querySelector('[data-nat]').addEventListener('input', e => go(e.target.value));
        root.querySelector('[data-hex]').addEventListener('input', e => { let h = e.target.value.replace(/[^0-9a-f]/gi, ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); if (h.length === 6) { const p = e.target.selectionStart; go('#' + h); if (e.target.value.length > 5) e.target.setSelectionRange(p, p); } });
      },
    });
  }
  return { html, wire, set, pick, same };
})();
