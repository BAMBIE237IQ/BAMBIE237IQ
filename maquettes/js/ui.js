'use strict';
/* ============================================================
   Maquettes : interface de la maquette ouverte
   PC : barre d'outils en haut, pages et calques à gauche, réglages à droite.
   Téléphone : outils en bas ; dès qu'un élément est choisi, la barre du bas montre ce qu'on peut en faire.
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const UI = (() => {
  const small = matchMedia('(max-width: 899px)');
  const phone = () => small.matches;
  const ic = (n, s = 20) => Icons.svg(n, s);
  const U = { popBack: null, popClose: null, q: '', open: {}, last: { fill: '#D5D8DE', stroke: '#E51C2C', strokeWidth: 4, text: '#16181D' }, sheet: null, coverT: null, saveT: null };

  /* ---------- Messages ---------- */
  function toast(msg, action, fn) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    if (action) { const b = document.createElement('button'); b.textContent = action; b.onclick = () => { t.remove(); fn(); }; t.append(b); }
    const box = $('#toasts'); while (box.children.length > 1) box.firstChild.remove();
    box.append(t); setTimeout(() => t.remove(), action ? 7000 : 2600);
  }
  let busyN = 0;
  function busy(on) { busyN = Math.max(0, busyN + (on ? 1 : -1)); $('#busy').hidden = !busyN; }

  /* ---------- Panneau flottant (PC) ou feuille du bas (téléphone) ---------- */
  function pop({ title = '', html = '', anchor, at, big, top, light, wire, back, onClose, name }) {
    const p = $('#pop'), wasBack = back; closePop(true);
    U.popBack = wasBack || null; U.popClose = onClose || null; U.sheet = name || 'pop';
    p.className = (big ? 'big ' : '') + (top && phone() ? 'top ' : '') + (light ? 'light ' : '') + (name === 'props' ? 'low' : '');
    p.innerHTML = `${title ? `<div class="pt"><h2>${esc(title)}</h2><button class="ic" data-x aria-label="Fermer">${ic('close', 18)}</button></div>` : ''}<div class="pb">${html}</div>`;
    p.setAttribute('aria-label', title || 'Menu');
    p.hidden = false; $('#shade').hidden = false;
    const x = $('[data-x]', p); if (x) x.onclick = () => closePopups(true);
    const inner = document.createElement('div'); inner.style.display = 'contents'; const pb = $('.pb', p); while (pb.firstChild) inner.append(pb.firstChild); pb.append(inner);
    if (wire) wire(inner);
    p.style.cssText = '';
    if (!phone()) {
      const r = anchor ? anchor.getBoundingClientRect() : null, w = p.offsetWidth, h = p.offsetHeight, W = innerWidth, H = innerHeight;
      let l, t;
      if (at) { l = at.x; t = at.y; } else if (r) { const side = r.left > W - 280 && r.width > 100; l = side ? r.left - w - 12 : r.left; t = side ? r.top - 40 : r.bottom + 8; if (!side && t + h > H - 12) t = Math.max(12, r.top - h - 8); } else { l = (W - w) / 2; t = (H - h) / 2; }
      p.style.left = clamp(l, 12, Math.max(12, W - w - 12)) + 'px'; p.style.top = clamp(t, 12, Math.max(12, H - h - 12)) + 'px';
    }
    return inner;
  }
  function closePop(keep) { const p = $('#pop'); if (p.hidden) return; p.hidden = true; $('#shade').hidden = true; p.innerHTML = ''; U.sheet = null; const c = U.popClose; U.popClose = null; if (c) c(); if (!keep) U.popBack = null; }
  /** Ferme ; si la feuille en cours venait d'une autre (couleurs depuis les réglages), y revient sur téléphone. */
  function closePopups(user) { const b = U.popBack; closePop(); if (user && b && phone()) b(); }
  const modalOpen = () => !$('#pop').hidden;

  const item = (a, icon, label, o = {}) => `<button class="mi" data-a="${a}"${o.off ? ' disabled' : ''}>${icon ? ic(icon) : ''}<span>${esc(label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>${o.key && !phone() ? `<small>${o.key}</small>` : ''}</button>`;
  function menu(o, items, run) { return pop({ ...o, html: items.filter(Boolean).map(i => (i === '-' ? '<div class="ml"></div>' : i[0] === '#' ? `<div class="mh">${esc(i[1])}</div>` : item(...i))).join(''), wire: r => r.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; closePop(); run(b.dataset.a); }) }); }
  /** Petite question avec un champ. */
  function ask({ title, value = '', label = '', ok = 'Valider', area, anchor, done, hint, extra = '', onExtra }) {
    pop({ title, anchor, top: true, html: `<div class="pad">${area ? `<textarea class="f" rows="4" aria-label="${esc(label || title)}" placeholder="${esc(label)}">${esc(value)}</textarea>` : `<input class="f" aria-label="${esc(label || title)}" placeholder="${esc(label)}" value="${esc(value)}">`}${hint ? `<p class="soft" style="color:var(--t2);font-size:14px">${esc(hint)}</p>` : ''}<button class="b main" data-ok>${esc(ok)}</button>${extra}</div>`,
      wire(r) {
        const f = $('.f', r), go = () => { const v = f.value; closePop(); done(v); };
        $('[data-ok]', r).onclick = go; if (onExtra) $$('[data-e]', r).forEach(b => { b.onclick = () => { closePop(); onExtra(b.dataset.e); }; });
        f.addEventListener('keydown', e => { if (e.key === 'Enter' && (!area || e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } if (e.key === 'Escape') { e.stopPropagation(); closePop(); } });
        f.focus({ preventScroll: true }); if (!area && f.select) f.select();
      } });
  }
  const confirmBox = (title, text, ok, fn, anchor) => pop({ title, anchor, html: `<div class="pad"><p style="color:var(--t2)">${esc(text)}</p><div class="g2"><button class="b" data-n>Annuler</button><button class="b main" data-y>${esc(ok)}</button></div></div>`, wire(r) { $('[data-n]', r).onclick = () => closePop(); $('[data-y]', r).onclick = () => { closePop(); fn(); }; } });

  /* ---------- Barres ---------- */
  const TOOLS = [['select', 'select', 'Choisir et déplacer', 'V'], ['hand', 'hand', 'Se déplacer dans le plan', 'H'], null, ['frame', 'frame', 'Écran', 'F'], ['shapes', 'shapes', 'Formes, traits, liaisons'], ['text', 'text', 'Texte', 'T'], ['image', 'image', 'Image'], ['blocks', 'blocks', 'Éléments prêts : boutons, champs, icônes'], null, ['comment', 'comment', 'Commentaire', 'C']];
  const SHAPES = [['rect', 'rect', 'Rectangle', 'R'], ['ellipse', 'ellipse', 'Rond', 'O'], ['line', 'line', 'Trait', 'L'], ['arrow', 'arrow', 'Flèche', 'Maj L'], ['connector', 'connector', 'Liaison entre deux éléments', 'K'], ['pencil', 'pencil', 'Dessin à la main', 'P'], ['note', 'note', 'Note collante', 'N'], ['zone', 'zone', 'Zone à toucher (invisible)', 'Z'], ['section', 'section', 'Zone qui regroupe des écrans']];
  function bar() {
    const p = Store.project, w = phone();
    $('#bar').innerHTML = `<button class="ic" data-b="home" aria-label="Retour à mes maquettes" title="Mes maquettes">${ic('back')}</button>
      <input class="nm" id="docName" value="${esc(p.name)}" aria-label="Nom de la maquette" autocomplete="off" spellcheck="false">
      ${w ? '' : `<span class="st" id="state"></span><div class="tools" role="toolbar" aria-label="Outils">${TOOLS.map(t => (t ? `<button class="ic" data-t="${t[0]}" title="${t[2]}${t[3] ? ' (' + t[3] + ')' : ''}" aria-label="${t[2]}">${ic(t[1])}</button>` : '<span class="sep"></span>')).join('')}</div>`}
      <button class="ic" data-b="undo" aria-label="Annuler" title="Annuler (Ctrl Z)">${ic('undo')}</button><button class="ic" data-b="redo" aria-label="Rétablir" title="Rétablir (Ctrl Y)">${ic('redo')}</button>
      ${w ? `<button class="ic" data-b="more" aria-label="Plus">${ic('dots')}</button>` : `<button class="ic" data-b="help" aria-label="Aide" title="Aide">${ic('help')}</button><button class="b" data-b="tools">Outils utilisés</button><button class="b" data-b="export">Exporter</button><button class="b main" data-b="play">${ic('play', 16)}Voir</button>`}`;
    const n = $('#docName');
    n.onchange = () => { p.name = n.value.trim() || 'Sans nom'; n.value = p.name; Store.touch(); };
    n.onkeydown = e => { if (e.key === 'Enter') n.blur(); };
    $('#bar').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) tool(b.dataset.t, b); else if (b.dataset.b) barAct(b.dataset.b, b); };
    state(); marks();
  }
  function barAct(a, b) {
    ({ home: () => Home.back(), undo: Ed.undo, redo: Ed.redo, help: () => help(b), export: () => Exp.menu(b), play: () => Play.open(), more: () => more(b), tools: () => toolsSheet(b) })[a]();
  }
  function more(b) {
    menu({ title: Store.project.name, anchor: b }, [
      ['play', 'play', 'Voir comme une vraie appli'], ['export', 'share', 'Exporter ou partager'], ['tools', 'blocks', `Outils utilisés (${Store.project.tools.length})`],['pages', 'pages', 'Pages et écrans'], ['cms', 'comment', `Commentaires (${Store.page().comments.filter(c => !c.done).length})`],
      '-', ['paste', 'clipboard', 'Coller'], ['tidy', 'tidy', 'Ranger les écrans'], ['page', 'sliders', 'Réglages de la page'], ['help', 'help', 'Aide']], a => ({ play: () => Play.open(), export: () => Exp.menu(), pages: () => gotoSheet(), cms: commentsSheet, paste: () => Ed.pasteMenu(), tidy: Ed.tidy, page: () => openProps(true), help: () => help(), tools: () => toolsSheet() })[a]());
  }
  /** Ce qui a servi à faire cette maquette : rempli par Claude, partie par partie. L'ajout à la main reste possible. */
  function toolsSheet(anchor) {
    const list = Store.project.tools, KINDS = ['Skill', 'Plugin', 'Connecteur', 'Fichier', 'Lien', 'Fait à la main'];
    const PARTS = ['Logo', 'Style', 'Couleurs', 'Polices', 'Icônes', 'Images', 'Textes', 'Animation', 'Son', 'Contrôle', 'Construction'];
    const part = t => t.part || 'Autres';
    const swatches = u => [...new Set(String(u || '').match(/#[0-9a-f]{6}\b/gi) || [])].slice(0, 8).map(c => `<i class="sw" style="background:${c}" title="${c}"></i>`).join('');
    const groups = [...new Set([...PARTS, ...list.map(part)])].map(k => {
      const rows = list.map((t, i) => (part(t) !== k ? '' : `<div class="tr"><div><b>${esc(t.name)}</b> <small>${esc(t.kind)}</small>${t.status === 'echec' ? ' <small class="ko">n’a pas servi</small>' : ''}<p>${esc(t.use)}</p>${swatches(t.use)}</div><button class="ic" data-rm="${i}" aria-label="Retirer ${esc(t.name)}" title="Retirer">${ic('trash', 18)}</button></div>`)).join('');
      return rows ? `<div class="mh">${esc(k)}</div>${rows}` : '';
    }).join('');
    pop({ title: 'Outils utilisés', anchor, big: true, html: `${groups || '<p class="tn">Rien n’est encore noté. Claude remplit cette liste quand il travaille sur la maquette.</p>'}
      <details class="pad"><summary class="mh">Ajouter à la main</summary><select class="f" data-p aria-label="Partie">${PARTS.map(k => `<option>${k}</option>`).join('')}</select><select class="f" data-k aria-label="Type">${KINDS.map(k => `<option>${k}</option>`).join('')}</select><input class="f" data-n aria-label="Nom" placeholder="Nom" maxlength="120"><input class="f" data-u aria-label="À quoi il a servi" placeholder="À quoi il a servi" maxlength="300"><button class="b" data-add>Ajouter</button></details>`,
      wire(r) {
        const done = () => { Store.touch(); toolsSheet(anchor); };
        $$('[data-rm]', r).forEach(x => { x.onclick = () => { list.splice(+x.dataset.rm, 1); done(); }; });
        $('[data-add]', r).onclick = () => { const name = $('[data-n]', r).value.trim(); if (!name) { toast('Écris le nom de l’outil.'); return; } list.push({ part: $('[data-p]', r).value, kind: $('[data-k]', r).value, name, use: $('[data-u]', r).value.trim() }); done(); };
      } });
  }
  function state() {
    const s = Cloud.state, el = $('#state'); if (!el) return;
    el.innerHTML = s === 'saved' ? ic('cloud', 18) + '<span>Enregistré</span>' : s === 'wait' ? ic('cloud', 18) + '<span>Enregistrement…</span>' : ic('cloudOff', 18) + '<span>Sur cet appareil</span>';
    el.title = s === 'local' ? 'Connecte-toi à Google dans Handy pour retrouver tes maquettes sur tous tes appareils.' : 'Enregistré dans ta base privée';
  }
  function marks() {
    const t = Ed.tool, grp = SHAPES.some(s => s[0] === t);
    $$('#bar [data-t], #dock [data-t]').forEach(b => { const on = b.dataset.t === t || (b.dataset.t === 'shapes' && grp); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const u = $('#bar [data-b=undo]'), r = $('#bar [data-b=redo]'); if (u) u.disabled = !Store.canUndo(); if (r) r.disabled = !Store.canRedo();
  }
  function tool(t, b) {
    if (t === 'image') { imageMenu(b); return; }
    if (t === 'blocks') { blocks(b); return; }
    if (t === 'shapes') { menu({ title: 'Formes', anchor: b }, SHAPES.map(s => [s[0], s[1], s[2], { key: s[3] }]), a => { if (['rect', 'ellipse', 'note', 'zone'].includes(a) && Ed.coarse) addTool(a); else Ed.setTool(a); }); return; }
    if (t === 'frame') { screens(b); return; }
    if (t === 'text' && Ed.coarse) { addTool('text'); return; }
    Ed.setTool(Ed.tool === t && t !== 'select' ? 'select' : t);
  }
  /** Au doigt : l'élément se pose au milieu, prêt à être tiré. */
  function addTool(t) {
    if (t === 'text' || t === 'note') { const el = t === 'note' ? Ed.born('note') : makeElement('text', { text: '', color: U.last.text }); Ed.setSel([]); editText(el, true, true); return; }
    const el = Ed.place(Ed.born(t)); if (el.hot) chooseLink(el);
  }
  function screens(b) {
    menu({ title: 'Ajouter un écran', anchor: b, light: false }, [...(phone() ? [] : [['draw', 'frame', 'Dessiner l’écran à la souris', { key: 'F' }]]), ['shots', 'image', 'À partir d’images', { sub: 'Chaque capture devient un écran' }], ...SCREENS.flatMap((g, i) => [['#', g.group], ...g.items.map((s, j) => [`s${i}.${j}`, null, s[0], { sub: `${s[1]} × ${s[2]}` }])]), ['#', 'Avec sa coque'], ...Object.entries(DEVICES).map(([k, d]) => ['d.' + k, k === 'phone' ? 'phone' : k, d.label])], a => {
      if (a === 'draw') Ed.setTool('frame'); else if (a === 'shots') choose(f => Ed.imagesAsScreens(f));
      else if (a[0] === 'd') Ed.addScreen(0, 0, {}, a.slice(2)); else { const [i, j] = a.slice(1).split('.').map(Number), s = SCREENS[i].items[j]; Ed.addScreen(s[1], s[2]); }
    });
  }
  function imageMenu(b) { menu({ title: 'Image', anchor: b }, [['put', 'image', 'Poser une image', { sub: 'Dans l’écran choisi ou sur le plan' }], ['shots', 'frame', 'Créer un écran par image', { sub: 'Pour des captures d’applis' }], ['paste', 'clipboard', 'Coller une image', { key: 'Ctrl V' }]], a => (a === 'paste' ? Ed.pasteMenu() : choose(f => (a === 'put' ? Ed.importImages(f) : Ed.imagesAsScreens(f))))); }
  function choose(fn, multiple = true) { const i = $('#pickImages'); i.multiple = multiple; i.value = ''; i.onchange = () => { if (i.files.length) fn([...i.files]); }; i.click(); }
  function blocks(b) {
    const w = Object.entries(WIDGETS);
    pop({ title: 'Éléments prêts', anchor: b, html: `<div class="mh">Interface</div>${w.map(([k, d]) => item('w.' + k, { button: 'rect', input: 'text', dropdown: 'chevronDown', tabs: 'window', tabbar: 'phone', appbar: 'window', switch: 'sliders', checkbox: 'check', progress: 'minus', slider: 'sliders' }[k], d.label)).join('')}<div class="mh">Icônes</div><div class="icg">${Object.keys(Icons.LIB).map(n => `<button data-a="i.${n}" title="${esc(Icons.label(n))}" aria-label="${esc(Icons.label(n))}">${ic(n, 22)}</button>`).join('')}</div><div class="mh">Repère</div>${item('badge', 'badge', 'Numéro')}`,
      wire(r) {
        r.addEventListener('click', e => { const x = e.target.closest('[data-a]'); if (!x) return; closePop(); addSpec({ a: x.dataset.a }); });
        if (!phone()) $$('[data-a]', r).forEach(x => { x.draggable = true; x.addEventListener('dragstart', e => { e.dataTransfer.setData('application/x-maquettes', JSON.stringify({ a: x.dataset.a })); setTimeout(() => closePop(), 0); }); });
      } });
  }
  function addSpec(spec, at) {
    const [k, v] = [spec.a[0], spec.a.slice(2)];
    if (spec.a === 'badge') { const n = Store.page().elements.filter(e => e.type === 'badge').map(e => +e.num || 0); return Ed.place(makeElement('badge', { num: (n.length ? Math.max(...n) : 0) + 1 }), at); }
    if (k === 'i') return Ed.place(makeElement('icon', { icon: v }), at);
    const el = makeElement('widget', { widget: v }), s = Ed.selected()[0], host = s && (R.holds(s) ? s : R.parents(Store.page()).get(s.id));
    if (host && !host.section && ['tabbar', 'appbar'].includes(v)) { const b = R.inner(host); el.w = Math.round(b.w); return Ed.place(el, { x: b.x + b.w / 2, y: v === 'tabbar' ? b.y + b.h - el.h / 2 : b.y + el.h / 2 }); }
    return Ed.place(el, at);
  }
  function chooseIcon(el, b) { pop({ title: 'Choisir une icône', anchor: b, html: `<div class="icg">${Object.keys(Icons.LIB).map(n => `<button data-i="${n}" aria-label="${esc(Icons.label(n))}">${ic(n, 22)}</button>`).join('')}</div>`, wire: r => r.addEventListener('click', e => { const x = e.target.closest('[data-i]'); if (x) { el.icon = x.dataset.i; Store.commit('icon'); Ed.redraw(); closePopups(true); } }) }); }

  /* ---------- Barre du bas (téléphone) ---------- */
  const DOCK = [['frame', 'frame', 'Écran'], ['shapes', 'shapes', 'Formes'], ['text', 'text', 'Texte'], ['image', 'image', 'Image'], ['blocks', 'blocks', 'Éléments'], ['comment', 'comment', 'Noter']];
  function dock() {
    const d = $('#dock'); if (!phone()) { d.innerHTML = ''; return; }
    const s = Ed.selected(), one = s.length === 1 ? s[0] : null, lock = s.length && s.every(e => e.locked);
    let b;
    if (!s.length) b = DOCK.map(x => ['t', ...x]);
    else if (lock) b = [['a', 'zoom', 'focus', 'Zoomer'], ['a', 'play', 'play', 'Voir'], ['a', 'cmhere', 'comment', 'Noter'], ['a', 'lock', 'unlock', 'Libérer'], ['a', 'none', 'check', 'Fini']];
    else {
      const holds = one && R.holds(one), first = !one ? ['a', 'group', 'group', 'Grouper'] : one.type === 'text' ? ['a', 'text', 'edit', 'Écrire'] : holds && !one.section ? ['a', 'play', 'play', 'Voir'] : one.type === 'image' ? ['a', 'image', 'replace', 'Changer'] : one.hot ? ['a', 'link', 'link', 'Lien'] : ['a', 'color', 'drop', 'Couleur'];
      b = [first, ['a', 'props', 'sliders', 'Réglages'], ['a', 'dup', 'duplicate', 'Copier'], holds ? ['a', 'zoom', 'focus', 'Zoomer'] : ['a', 'front', 'front', 'Devant'], ['a', 'del', 'trash', 'Effacer'], ['a', 'none', 'check', 'Fini']];
    }
    d.innerHTML = b.map(x => `<button data-${x[0]}="${x[1]}" aria-label="${x[3]}">${ic(x[2], 22)}<span>${x[3]}</span></button>`).join('');
    d.onclick = e => { const x = e.target.closest('button'); if (!x) return; if (x.dataset.t) tool(x.dataset.t, x); else act(x.dataset.a, x); };
    marks();
  }
  /** Actions communes aux réglages, à la barre du bas et aux menus. */
  function act(a, b, again) {
    const s = Ed.selected(), one = s[0], redo = () => { if (again) again(); };
    if (a.startsWith('al-')) { Ed.align(a.slice(3)); return; }
    if (a.startsWith('t-')) { const k = a.slice(2); Props.set(k, !Props.same(s, k)); redo(); return; }
    switch (a) {
      case 'dup': closePop(); Ed.duplicateSel(); break; case 'del': closePop(); Ed.deleteSel(); break; case 'front': Ed.zOrder(true); break; case 'back': Ed.zOrder(false); break;
      case 'lock': Ed.toggle('locked'); redo(); break; case 'hide': closePop(); Ed.toggle('hidden'); break; case 'group': closePop(); Ed.group(); break; case 'ungroup': Ed.ungroup(); redo(); break;
      case 'tidy': case 'tidyall': closePop(); Ed.tidy(); break; case 'zoom': closePop(); Ed.zoomSel(); break; case 'play': closePop(); Play.open(one && R.holds(one) ? one.id : null); break;
      case 'image': closePop(); pickImage(one); break; case 'noimage': one.assetId = null; Store.commit('image'); Ed.redraw(); redo(); break; case 'text': closePop(); Ed.startEdit(one, false); break;
      case 'nodes': Ed.editNodes(one); break; case 'icon': chooseIcon(one, b); break; case 'link': chooseLink(one, b, again); break; case 'props': openProps(); break; case 'none': Ed.setSel([]); break;
      case 'copycm': Exp.copyComments(); break; case 'cmhere': { const v = Ed.toWorld(Ed.E.W / 2, Ed.E.H / 2), r = R.bounds(one); newComment({ x: clamp(v.x, r.x + 10, r.x + r.w - 10), y: clamp(v.y, r.y + 10, r.y + r.h - 10) }); break; }
      case 'color': { const k = one.type === 'line' || one.type === 'connector' ? 'stroke' : one.type === 'device' ? 'frameColor' : ['icon', 'widget', 'badge'].includes(one.type) ? 'color' : one.fillMode === 'stroke' ? 'stroke' : 'fill'; Props.pick(b, one[k], v => Props.set(k, v)); break; }
    }
  }
  function openProps(pageOnly) {
    if (!phone()) { const n = $('#right input'); if (n) n.focus(); return; }
    if (pageOnly) Ed.setSel([]);
    const again = () => openProps(), l = Ed.selected();
    pop({ title: l.length === 1 ? elName(l[0]) : l.length ? l.length + ' éléments' : 'Page', html: Props.html(l, true), wire: r => Props.wire(r, again), name: 'props' });
  }

  /* ---------- Côtés (PC) ---------- */
  function right() {
    const r = $('#right'); if (phone()) { r.innerHTML = ''; return; }
    const fresh = document.createElement('div'); fresh.innerHTML = Props.html(Ed.selected(), false); Props.wire(fresh, right);
    r.replaceChildren(fresh);
  }
  let liveT;
  function liveUpdate() {
    if (phone()) return;
    if (liveT) return; liveT = requestAnimationFrame(() => { liveT = null; const l = Ed.selected(); if (!l.length) return; $$('#right input[type=number]').forEach(i => { if (document.activeElement === i) return; const v = Props.same(l, i.dataset.k); i.value = v == null ? '' : Math.round(v * 10) / 10; }); });
  }
  const iconOf = el => (el.type === 'frame' ? (el.section ? 'section' : 'frame') : el.type === 'device' ? (el.device === 'phone' ? 'phone' : el.device) : el.type === 'widget' ? 'blocks' : el.type === 'path' ? 'pencil' : el.type === 'line' ? (el.arrowEnd ? 'arrow' : 'line') : el.hot ? 'zone' : el.type === 'text' ? (el.note ? 'note' : 'text') : el.type === 'icon' ? el.icon : el.type);
  /** Arbre : zones → écrans → éléments, dans l'ordre de lecture (haut-gauche d'abord pour les écrans). */
  function tree() {
    const pg = Store.page(), par = R.parents(pg), kids = new Map(), top = [];
    pg.elements.forEach(e => { const p = par.get(e.id); if (p) { if (!kids.has(p.id)) kids.set(p.id, []); kids.get(p.id).push(e); } else top.push(e); });
    const sort = l => { const h = l.filter(R.holds).sort((a, b) => (Math.abs(a.y - b.y) > 200 ? a.y - b.y : a.x - b.x)), o = l.filter(e => !R.holds(e)).reverse(); return [...o, ...h]; };
    return { top: sort(top), kids: id => sort(kids.get(id) || []), par };
  }
  function left() {
    const l = $('#left'); if (phone()) { l.innerHTML = ''; return; }
    const p = Store.project;
    l.innerHTML = `<div class="ph">Pages<button class="ic" data-newpage aria-label="Nouvelle page" title="Nouvelle page">${ic('plus', 18)}</button></div><div class="rows">${p.pages.map(g => `<button class="row${g.id === p.activePageId ? ' on' : ''}" data-page="${g.id}"><span>${esc(g.name)}</span><small>${g.elements.filter(e => R.holds(e) && !e.section).length || ''}</small></button>`).join('')}</div>
      <div class="find"><input class="f" type="search" placeholder="Chercher un écran" aria-label="Chercher un écran ou un élément" value="${esc(U.q)}"></div><div class="tree"></div>`;
    treeRows();
    $('.find input', l).oninput = e => { U.q = e.target.value; treeRows(); };
    l.onclick = e => {
      const g = e.target.closest('[data-page]'), n = e.target.closest('[data-newpage]'), r = e.target.closest('[data-el]'), o = e.target.closest('[data-open]');
      if (n) { Store.addPage(); renamePage(Store.project.activePageId, n); } else if (g) Store.setActivePage(g.dataset.page);
      else if (o) { U.open[o.dataset.open] = !U.open[o.dataset.open]; treeRows(); }
      else if (r) { const id = r.dataset.el; if (e.shiftKey || e.ctrlKey) Ed.setSel(Ed.E.sel.includes(id) ? Ed.E.sel.filter(x => x !== id) : [...Ed.E.sel, id]); else { const el = Ed.byId(id), was = Ed.E.sel.length === 1 && Ed.E.sel[0] === id; Ed.setSel([id]); if (R.holds(el) || was) Ed.zoomTo(el); else reveal(el); } }
    };
    l.ondblclick = e => { const g = e.target.closest('[data-page]'); if (g) renamePage(g.dataset.page, g); };
    l.oncontextmenu = e => { const g = e.target.closest('[data-page]'), r = e.target.closest('[data-el]'); if (!g && !r) return; e.preventDefault(); if (g) pageMenu(g.dataset.page, { at: { x: e.clientX, y: e.clientY } }); else { Ed.setSel([r.dataset.el]); contextMenu(e.clientX, e.clientY, Ed.byId(r.dataset.el), null); } };
  }
  function reveal(el) { const b = R.bounds(el, Store.page()), a = Ed.toScreen(b.x, b.y), z = Ed.toScreen(b.x + b.w, b.y + b.h); if (z.x < 0 || z.y < 0 || a.x > Ed.E.W || a.y > Ed.E.H) Ed.zoomTo(el, { max: Math.max(Ed.view().zoom, 0.2) }); }
  function treeRows() {
    const t = $('#left .tree'); if (!t) return;
    const T = tree(), q = norm(U.q), sel = new Set(Ed.E.sel);
    // la sélection reste visible : on ouvre l'écran qui la contient
    if (!q) sel.forEach(id => { let p = T.par.get(id); while (p) { U.open[p.id] = true; p = T.par.get(p.id); } });
    const row = (e, d, k) => `<button class="row${sel.has(e.id) ? ' on' : ''}${e.hidden ? ' off' : ''}${d === 1 ? ' kid' : d > 1 ? ' kid2' : ''}" data-el="${e.id}">${k ? `<i data-open="${e.id}" role="button" aria-label="Ouvrir" style="display:grid;place-items:center;margin-left:-4px">${ic(U.open[e.id] ? 'chevronDown' : 'chevronRight', 16)}</i>` : ''}${ic(iconOf(e), 16)}<span>${esc(elName(e))}</span>${e.hidden ? ic('eyeOff', 16) : e.locked && !R.holds(e) ? ic('lock', 16) : ''}</button>`;
    if (q) { const f = Store.page().elements.filter(e => norm(elName(e)).includes(q)).slice(0, 200); t.innerHTML = f.map(e => row(e, 0)).join('') || '<div class="mh">Rien trouvé.</div>'; return; }
    const walk = (l, d) => l.map(e => { const k = T.kids(e.id); return row(e, d, k.length) + (k.length && U.open[e.id] ? walk(k, d + 1) : ''); }).join('');
    t.innerHTML = walk(T.top, 0) || '<div class="mh">Aucun écran. Ajoute-en un avec le bouton Écran.</div>';
    const on = $('.row.on', t); if (on && Ed.E.sel.length === 1) on.scrollIntoView({ block: 'nearest' });
  }
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  let treeT; const treeChanged = () => { clearTimeout(treeT); treeT = setTimeout(() => { if (!phone()) treeRows(); }, 60); };
  function renamePage(id, anchor) { const g = Store.pageById(id); ask({ title: 'Nom de la page', value: g.name, ok: 'Renommer', anchor, done: v => { if (v.trim()) { g.name = v.trim().slice(0, 60); Store.commit('page'); left(); chips(); } } }); }
  function pageMenu(id, o) {
    const i = Store.project.pages.findIndex(p => p.id === id), n = Store.project.pages.length;
    menu({ title: Store.pageById(id).name, ...o }, [['ren', 'rename', 'Renommer'], ['dup', 'duplicate', 'Dupliquer'], ['up', 'chevronUp', 'Monter', { off: !i }], ['down', 'chevronDown', 'Descendre', { off: i === n - 1 }], '-', ['del', 'trash', 'Supprimer', { off: n < 2 }]], a => {
      if (a === 'ren') renamePage(id); else if (a === 'dup') Store.duplicatePage(id); else if (a === 'up') Store.movePage(id, -1); else if (a === 'down') Store.movePage(id, 1);
      else { Store.deletePage(id); toast('Page supprimée', 'Annuler', Ed.undo); }
    });
  }

  /* ---------- Pastilles : zoom et « aller à un écran » ---------- */
  function updateZoom(z) { const b = $('#zoom'); if (b) b.textContent = Math.round(z * 100) + ' %'; }
  function chips() {
    const g = $('#goto'), p = Store.project; if (!p) return;
    g.hidden = !phone();
    if (phone()) { const n = Store.page().elements.filter(e => R.holds(e) && !e.section).length; g.innerHTML = `${ic('pages', 18)}<span>${esc(p.pages.length > 1 ? Store.page().name : 'Écrans')}${n ? ` (${n})` : ''}</span>`; g.onclick = () => gotoSheet(); }
    const z = $('#zoom'); z.onclick = () => menu({ title: 'Zoom', anchor: z }, [['fit', 'fit', 'Tout voir', { key: 'Maj 1' }], ['sel', 'focus', 'Voir la sélection', { key: 'Maj 2', off: !Ed.E.sel.length }], ['100', null, 'Taille réelle (100 %)', { key: 'Ctrl 0' }], ['50', null, '50 %'], ['200', null, '200 %']], a => (a === 'fit' ? Ed.fitView() : a === 'sel' ? Ed.zoomSel() : Ed.setZoom(+a / 100)));
  }
  function mini(host, frame) {                                          // petite image d'un écran dans la liste
    const c = document.createElement('canvas'), w = 36, h = 48, d = Math.min(3, devicePixelRatio || 1), b = R.inner(frame); c.className = 'mini'; c.width = w * d; c.height = h * d;
    const x = c.getContext('2d'), k = Math.max(w / b.w, h / b.h) * d; x.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
    const pg = Store.page(), par = R.parents(pg), ids = new Set(pg.elements.filter(e => e === frame || par.get(e.id) === frame).map(e => e.id)), old = R.scale;
    R.scale = 0.01; try { R.drawPage(x, pg, { only: ids, zones: false }); } catch (e) { /* image en route */ } R.scale = old;
    host.prepend(c);
  }
  function gotoSheet() {
    const p = Store.project, T = tree(), list = [];
    const add = l => l.forEach(e => { if (!R.holds(e)) return; if (e.section) { list.push(['#', e]); add(T.kids(e.id)); } else { list.push(['e', e]); } }); add(T.top);
    const rows = q => list.filter(([k, e]) => (q ? k === 'e' && norm(elName(e)).includes(q) : true)).map(([k, e]) => (k === '#' ? `<div class="mh" style="font-size:15px;color:var(--tx)">${esc(elName(e))}</div>` : `<button class="mi" data-el="${e.id}"><span>${esc(elName(e))}</span></button>`)).join('') || '<div class="mh">Aucun écran ici.</div>';
    pop({ title: 'Pages et écrans', html: `${p.pages.length > 1 || true ? `<div class="rows" style="padding:0 0 8px">${p.pages.map(g => `<div style="display:flex"><button class="row${g.id === p.activePageId ? ' on' : ''}" data-page="${g.id}"><span>${esc(g.name)}</span></button><button class="ic" data-pm="${g.id}" aria-label="Options de la page ${esc(g.name)}">${ic('dots', 18)}</button></div>`).join('')}<button class="row" data-newpage>${ic('plus', 18)}<span>Nouvelle page</span></button></div>` : ''}
      ${list.length > 8 ? '<div style="padding:0 0 8px"><input class="f" type="search" placeholder="Chercher un écran" aria-label="Chercher un écran"></div>' : ''}<div data-list>${rows('')}</div>`,
      wire(r) {
        const fill = () => $$('[data-el]', r).slice(0, 120).forEach(b => { const e = Ed.byId(b.dataset.el); if (e) mini(b, e); }); fill();
        const f = $('input[type=search]', r); if (f) f.oninput = () => { $('[data-list]', r).innerHTML = rows(norm(f.value)); fill(); };
        r.addEventListener('click', e => {
          const el = e.target.closest('[data-el]'), g = e.target.closest('[data-page]'), n = e.target.closest('[data-newpage]'), m = e.target.closest('[data-pm]');
          if (m) { pageMenu(m.dataset.pm, {}); return; }
          if (el) { closePop(); const x = Ed.byId(el.dataset.el); Ed.setSel([x.id]); Ed.zoomTo(x); } else if (g) { closePop(); Store.setActivePage(g.dataset.page); } else if (n) { closePop(); Store.addPage(); renamePage(Store.project.activePageId); }
        });
      } });
  }

  /* ---------- Commentaires ---------- */
  let pinSig = '';
  function placeComments() {
    const pg = Store.page(), box = $('#pins'), sig = pg.id + pg.comments.map(c => c.id + (c.done ? 1 : 0)).join();
    if (sig !== pinSig) { pinSig = sig; box.innerHTML = pg.comments.map((c, i) => `<button class="pin${c.done ? ' done' : ''}" data-cm="${c.id}" aria-label="Commentaire ${i + 1}">${i + 1}</button>`).join(''); }
    box.classList.toggle('far', Ed.view().zoom < 0.03);                 // vue de très loin : de simples points, les écrans restent visibles
    pg.comments.forEach((c, i) => { const n = box.children[i]; if (!n) return; const p = Ed.toScreen(c.x, c.y), out = p.x < -40 || p.y < -10 || p.x > Ed.E.W + 40 || p.y > Ed.E.H + 60; n.style.transform = `translate(${p.x}px,${p.y}px)`; n.style.visibility = out ? 'hidden' : 'visible'; });
  }
  function where(c) { const pg = Store.page(); let best = null; pg.elements.forEach(e => { if (!R.holds(e) || e.section) return; const s = R.inner(e); if (c.x >= s.x && c.x <= s.x + s.w && c.y >= s.y && c.y <= s.y + s.h && (!best || s.w * s.h < best.a)) best = { e, a: s.w * s.h }; }); return best ? esc(elName(best.e)) : 'Sur le plan'; }
  function newComment(w) {
    const pg = Store.page(), p = Ed.toScreen(w.x, w.y), r = $('#stage').getBoundingClientRect(), a = { getBoundingClientRect: () => ({ left: r.left + p.x + 8, top: r.top + p.y, bottom: r.top + p.y, width: 1 }) };
    ask({ title: 'Commentaire', label: 'Que faut-il changer ici ?', ok: 'Poser', area: true, anchor: a, done: v => { if (!v.trim()) return; pg.comments.push({ id: uid('c'), x: Math.round(w.x), y: Math.round(w.y), text: v.trim().slice(0, 2000), at: Date.now(), done: false }); Store.commit('comment'); Ed.redraw(); if (!phone()) right(); } });
  }
  function openComment(id) {
    const pg = Store.page(), c = pg.comments.find(x => x.id === id); if (!c) return;
    const p = Ed.toScreen(c.x, c.y), off = p.x < 20 || p.y < 20 || p.x > Ed.E.W - 20 || p.y > Ed.E.H - 20;
    if (off) { const v = Ed.view(); v.x += Ed.E.W / 2 - p.x; v.y += Ed.E.H / 2 - p.y; Ed.drawNow(); }
    const pin = $(`#pins [data-cm="${id}"]`);
    ask({ title: 'Commentaire ' + (pg.comments.indexOf(c) + 1), value: c.text, area: true, ok: 'Enregistrer', anchor: pin, hint: new Date(c.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), extra: `<div class="g2"><button class="b" data-e="done">${c.done ? 'Rouvrir' : 'C’est réglé'}</button><button class="b" data-e="del">Supprimer</button></div>`,
      done: v => { if (v.trim() && v.trim() !== c.text) { c.text = v.trim(); Store.commit('comment'); after(); } },
      onExtra: a => { if (a === 'done') { c.done = !c.done; Store.commit('comment'); } else { pg.comments.splice(pg.comments.indexOf(c), 1); Store.commit('comment'); toast('Commentaire supprimé', 'Annuler', Ed.undo); } after(); } });
    const after = () => { Ed.redraw(); if (!phone() && !Ed.E.sel.length) right(); };
  }
  function commentsSheet() {
    const pg = Store.page();
    pop({ title: 'Commentaires', html: pg.comments.length ? `<div class="cms" style="padding:0 8px">${pg.comments.map((c, i) => `<button class="cm${c.done ? ' done' : ''}" data-cm="${c.id}"><b>${i + 1}</b><span>${esc(c.text)}<small>${c.done ? 'Réglé' : where(c)}</small></span></button>`).join('')}</div><div class="pad"><button class="b" data-copy>${ic('copy', 18)}Copier la liste</button></div>` : '<div class="pad"><p style="color:var(--t2)">Aucun commentaire. Touche Noter, puis l’endroit à commenter.</p></div>',
      wire: r => r.addEventListener('click', e => { const c = e.target.closest('[data-cm]'); if (c) { closePop(); openComment(c.dataset.cm); } else if (e.target.closest('[data-copy]')) { closePop(); Exp.copyComments(); } }) });
  }

  /* ---------- Texte au doigt, liens, images, menu ---------- */
  function editText(el, isNew, place) {
    ask({ title: el.note ? 'Note' : 'Texte', value: el.text, label: 'Écris ton texte', area: true, ok: 'Valider', done: v => {
      if (place && !v.trim()) return;
      el.text = v; if (place) { if (!el.note) el.auto = 340; R.fitText(el); Ed.place(el); } else Ed.finishText(el);
    } });
  }
  function chooseLink(el, b, again) {
    const fr = Store.project.pages.flatMap(p => p.elements.filter(e => R.holds(e) && !e.section).map(e => [e, p])), many = Store.project.pages.length > 1;
    if (!fr.length) { toast('Ajoute d’abord un écran.'); return; }
    menu({ title: 'Au toucher, aller à', anchor: b, back: again }, [['none', 'close', 'Rien'], ...fr.map(([e, p]) => [e.id, 'frame', elName(e), { sub: many ? p.name : '' }])], a => { Ed.selected().forEach(x => { x.link = a === 'none' ? null : a; }); if (!Ed.selected().length) el.link = a === 'none' ? null : a; Store.commit('link'); Ed.redraw(); if (again && phone()) again(); else right(); });
  }
  function pickImage(el) { choose(async f => { busy(true); try { const im = await Assets.add(f[0]); if (el.type === 'image') { const k = el.w / im.w; el.h = Math.round(im.h * k); } el.assetId = im.id; Store.commit('image'); Ed.redraw(); selectionChanged(); } catch (e) { toast('Image illisible'); } busy(false); }, false); }
  function contextMenu(x, y, el, w) {
    const s = Ed.selected(), at = { x, y }, lock = s.length && s.every(e => e.locked), holds = el && R.holds(el) && !el.section;
    if (!s.length) { menu({ at, title: phone() ? 'Plan' : '' }, [['paste', 'clipboard', 'Coller', { key: 'Ctrl V' }], ['cm', 'comment', 'Commenter ici', { key: 'C' }], ['all', 'group', 'Tout choisir', { key: 'Ctrl A' }], ['fit', 'fit', 'Tout voir', { key: 'Maj 1' }]], a => ({ paste: () => Ed.pasteMenu(w), cm: () => newComment(w), all: Ed.selectAll, fit: () => Ed.fitView() })[a]()); return; }
    menu({ at, title: phone() ? (s.length === 1 ? elName(s[0]) : s.length + ' éléments') : '' }, [
      holds && ['zoom', 'focus', 'Zoomer dessus'], holds && ['play', 'play', 'Voir'], w && ['cm', 'comment', 'Commenter ici'], (holds || w) && '-',
      ['copy', 'copy', 'Copier', { key: 'Ctrl C' }], !lock && ['dup', 'duplicate', 'Dupliquer', { key: 'Ctrl D' }], ['paste', 'clipboard', 'Coller', { key: 'Ctrl V' }], '-',
      !lock && ['front', 'front', 'Mettre devant', { key: 'Ctrl ↑' }], !lock && ['back', 'behind', 'Mettre derrière', { key: 'Ctrl ↓' }], s.length > 1 && !lock && ['group', 'group', 'Grouper', { key: 'Ctrl G' }], s.some(e => e.groupId) && ['ungroup', 'blocks', 'Défaire le groupe'],
      ['lock', lock ? 'unlock' : 'lock', lock ? 'Déverrouiller' : 'Verrouiller'], ['png', 'download', 'Exporter en image'], !lock && '-', !lock && ['del', 'trash', 'Supprimer', { key: 'Suppr' }]], a => {
      if (a === 'copy') Ed.copySel(); else if (a === 'paste') Ed.pasteMenu(w); else if (a === 'cm') newComment(w); else if (a === 'png') Exp.png(); else act(a);
    });
  }

  function help(b) {
    pop({ title: 'Aide', anchor: b, big: true, html: `<div class="help"><div><h3>À quoi ça sert</h3><p>C’est ton Figma : l’endroit où l’on dessine une application avant de la coder.</p><ol style="margin-top:8px"><li><b>Tout voir d’un coup.</b> Toutes les pages côte à côte, comme une carte.</li><li><b>Changer sans coder.</b> Déplacer un bouton prend deux secondes ici, et bien plus dans le vrai code.</li><li><b>Commenter au bon endroit.</b> Pose une note sur l’écran, puis « Copier la liste » et colle-la à Claude.</li><li><b>Essayer avant de construire.</b> Relie les écrans et touche Voir.</li></ol></div>
      ${phone() ? '<div><h3>Avec les doigts</h3><ul><li><b>Un doigt</b> : se déplacer</li><li><b>Deux doigts</b> : zoomer</li><li><b>Toucher</b> : choisir, puis tirer pour déplacer</li><li><b>Toucher deux fois un écran</b> : le voir en grand</li><li><b>Appui long</b> : menu</li></ul></div>' : '<div><h3>Raccourcis</h3><ul><li><kbd>Espace</kbd> et tirer : se déplacer. Molette : zoomer.</li><li><kbd>V</kbd> choisir, <kbd>F</kbd> écran, <kbd>R</kbd> rectangle, <kbd>T</kbd> texte, <kbd>C</kbd> commentaire</li><li><kbd>Ctrl D</kbd> dupliquer, <kbd>Ctrl Z</kbd> annuler, <kbd>Ctrl G</kbd> grouper</li><li><kbd>Maj 1</kbd> tout voir, <kbd>Maj 2</kbd> voir la sélection</li><li><kbd>Alt</kbd> au-dessus d’un élément : voir les distances</li></ul></div>'}</div>` });
  }

  /* ---------- Réactions ---------- */
  function selectionChanged(light) { if (!Store.project) return; if (phone()) { if (!light) dock(); } else { if (light) { if (!U.selT) U.selT = requestAnimationFrame(() => { U.selT = null; treeRows(); }); } else { right(); treeRows(); } } }
  function toolChanged(t) {
    marks(); dock();
    const say = { frame: 'Trace l’écran, ou touche le plan', section: 'Trace la zone autour des écrans', line: 'Trace le trait', arrow: 'Trace la flèche', connector: 'Tire d’un élément à un autre', pencil: 'Dessine sur le plan', comment: 'Touche l’endroit à commenter', rect: 'Trace le rectangle', ellipse: 'Trace le rond', text: 'Touche l’endroit où écrire', note: 'Touche l’endroit de la note', zone: 'Trace la zone à toucher' }[t], h = $('#hint');
    h.hidden = !say; if (say) { h.innerHTML = `<span>${say}</span><button>${t === 'pencil' ? 'Terminer' : 'Annuler'}</button>`; $('button', h).onclick = () => Ed.setTool('select'); }
  }
  function remember(k, v) { if (k === 'fill' && !R.isTransparent(v)) U.last.fill = v; if (k === 'stroke') U.last.stroke = v; if (k === 'strokeWidth') U.last.strokeWidth = v; if (k === 'color' && Ed.selected().every(e => e.type === 'text')) U.last.text = v; }
  const style = () => U.last, pen = () => ({ stroke: U.last.stroke, strokeWidth: U.last.strokeWidth });
  const loaded = new Set(['Figtree']);
  function needFont(f) {
    const done = () => { if (Store.project) { Store.project.pages.forEach(p => p.elements.forEach(e => { if (e.type === 'text' && e.fontFamily === f) R.fitText(e); })); Ed.redraw(); } };
    if (WEB_FONTS[f] && !loaded.has(f)) { loaded.add(f); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${WEB_FONTS[f]}&display=swap`; l.onload = () => Promise.all([document.fonts.load(`400 20px "${f}"`), document.fonts.load(`700 20px "${f}"`)]).then(done, done); document.head.append(l); }
  }
  function imagesChanged() { if (U.sheet === 'goto') return; }

  function full() { bar(); left(); right(); dock(); chips(); updateZoom(Ed.view().zoom); }
  Store.on(t => {
    if (!Store.project) return;
    if (t === 'load') { pinSig = ''; const f = new Set(Store.project.pages.flatMap(p => p.elements.map(e => e.fontFamily)).filter(Boolean)); f.forEach(needFont); }
    if (t === 'history') { Ed.validateSel(); full(); Ed.redraw(); }
    if (t === 'change') { marks(); treeChanged(); chips(); }
    if (t === 'page') { Ed.setSel([]); full(); Ed.redraw(); Ed.saveView(); }
    if (t === 'dirty') { clearTimeout(U.saveT); U.saveT = setTimeout(save, 700); }
  });
  /** last = on quitte la maquette : l'image de la liste doit montrer la dernière version. */
  async function save(last) {
    clearTimeout(U.saveT); U.saveT = null; U.stale = true;
    const p = Store.project; if (!p) return;
    let c = null; const old = Cloud.local(p.id); if (last === true || !U.coverAt || Date.now() - U.coverAt > 4000 || !old || !old.cover) { try { c = Exp.cover(); U.coverAt = Date.now(); U.stale = false; } catch (e) { c = null; } }
    await Cloud.save(p, c);
  }
  const pending = () => !!U.saveT, stale = () => !!U.stale;
  Cloud.on(t => { if (t === 'state') state(); });
  $('#shade').addEventListener('pointerdown', e => { e.preventDefault(); closePopups(); });
  $('#pins').addEventListener('click', e => { const b = e.target.closest('[data-cm]'); if (b) openComment(b.dataset.cm); });
  small.addEventListener('change', () => { closePop(); if (Store.project) { full(); Ed.resize(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && U.saveT) save(); });
  window.addEventListener('pagehide', () => { if (U.saveT) save(); });

  return { phone, toast, busy, pop, menu, ask, confirmBox, closePopups, modalOpen, full, bar, state, act, openProps, right, liveUpdate, treeChanged, where, updateZoom, placeComments, newComment, openComment, editText, chooseLink, pickImage, contextMenu, addSpec, help, selectionChanged, toolChanged, remember, style, pen, needFont, imagesChanged, save, pending, stale, choose, iconOf, norm,
    focusName: () => { const n = $('#right [data-name]'); if (n) { n.focus(); n.select(); } }, playing: () => !$('#play').hidden };
})();
