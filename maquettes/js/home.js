'use strict';
/* ============================================================
   Maquettes : la liste, l'ouverture et la fermeture d'une maquette, le lien avec Handy
   ============================================================ */
const Home = (() => {
  const box = $('#home'), app = $('#app'), H = { trash: false, opening: null };
  const host = (() => { try { return window.parent !== window ? window.parent : null; } catch (e) { return null; } })();
  const tell = (f, ...a) => { try { if (host && typeof host[f] === 'function') return host[f](...a); } catch (e) { /* ouvert seul */ } return null; };
  function when(t) {
    const d = new Date(t), n = new Date(), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), k = Math.round((day(n) - day(d)) / 864e5), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return k === 0 ? 'aujourd’hui à ' + h : k === 1 ? 'hier à ' + h : 'le ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) });
  }
  const sub = m => [m.screens ? m.screens + (m.screens > 1 ? ' écrans' : ' écran') : 'Vide', m.comments ? m.comments + (m.comments > 1 ? ' commentaires' : ' commentaire') : '', 'modifiée ' + when(m.updatedAt)].filter(Boolean).join(', ');

  function render() {
    if (box.hidden) return;
    const all = Cloud.list(), list = all.filter(m => !m.trashed), bin = all.filter(m => m.trashed), [last, ...rest] = list;
    if (H.trash && !bin.length) H.trash = false;
    const cv = m => `<span class="cv" data-cv="${m.id}">${Icons.svg('frame', 24)}</span>`;
    box.innerHTML = `<div class="in">${H.trash ? `<div class="hh"><div><h1>Corbeille</h1><p>Ce que tu supprimes ici ne revient pas.</p></div><div class="do"><button class="b" data-h="list">Retour</button></div></div>
      <div class="files">${bin.map(m => `<div><span class="go">${cv(m)}<span style="min-width:0"><b>${esc(m.name)}</b><small>${esc(sub(m))}</small></span></span><button class="ic" data-res="${m.id}" aria-label="Remettre ${esc(m.name)}" title="Remettre">${Icons.svg('restore', 20)}</button><button class="ic" data-purge="${m.id}" aria-label="Supprimer pour de bon ${esc(m.name)}" title="Supprimer pour de bon">${Icons.svg('trash', 20)}</button></div>`).join('')}</div>`
      : `<div class="hh"><div><h1>Maquettes</h1><p>Dessine tes applis avant de les coder, vois toutes les pages d’un coup et note ce qu’il faut changer.</p></div><div class="do">${last ? `<button class="b main" data-h="new">${Icons.svg('plus', 18)}Nouvelle maquette</button>` : ''}<button class="b" data-h="import">Importer</button></div></div>
      ${host && !Cloud.signed() && Cloud.ready ? '<div class="note"><span><b>Seulement sur cet appareil.</b> Connecte-toi à Google dans Handy pour retrouver tes maquettes partout.</span><button class="b" data-h="login">Se connecter</button></div>' : ''}
      ${last ? `<div class="last"><button class="cv" data-cv="${last.id}" data-open="${last.id}" aria-label="Ouvrir ${esc(last.name)}">${Icons.svg('frame', 32)}</button><div class="tx"><div><h2>${esc(last.name)}</h2><p>${esc(sub(last))}</p></div><div class="do"><button class="b main" data-open="${last.id}">Ouvrir</button><button class="b" data-menu="${last.id}" aria-label="Options de ${esc(last.name)}">${Icons.svg('more', 18)}</button></div></div></div>` : Cloud.ready ? `<div class="none"><h2>Aucune maquette pour l’instant</h2><p>Commence par un écran vide, ou choisis des captures : chacune devient un écran que tu peux annoter et relier aux autres.</p><button class="b main" data-h="new">Créer la première</button></div>` : ''}
      ${rest.length ? `<div class="files">${rest.map(m => `<div><button class="go" data-open="${m.id}">${cv(m)}<span style="min-width:0"><b>${esc(m.name)}</b><small>${esc(sub(m))}</small></span></button><button class="ic" data-menu="${m.id}" aria-label="Options de ${esc(m.name)}">${Icons.svg('more', 20)}</button></div>`).join('')}</div>` : ''}
      <div style="display:flex;gap:24px;flex-wrap:wrap"><button class="lost" data-h="help">${Icons.svg('help', 18)}À quoi ça sert et comment faire</button>${bin.length ? `<button class="lost" data-h="trash">${Icons.svg('trash', 18)}Corbeille (${bin.length})</button>` : ''}</div>`}</div>`;
    $$('[data-cv]', box).forEach(async n => { const src = await Cloud.cover(n.dataset.cv).catch(() => null); if (src && n.isConnected) { n.style.backgroundImage = `url("${src}")`; n.replaceChildren(); } });
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.open) open(d.open); else if (d.menu) fileMenu(d.menu, b); else if (d.res) Cloud.setTrashed(d.res, false).then(() => UI.toast('Remise dans la liste')).catch(fail);
    else if (d.purge) { const m = Cloud.list().find(x => x.id === d.purge); UI.confirmBox('Supprimer pour de bon ?', `« ${m.name} » et ses images seront effacées. On ne pourra pas les récupérer.`, 'Supprimer', () => Cloud.purge(d.purge).catch(fail), b); }
    else if (d.h) ({ new: () => fresh(b), import: importFile, help: () => UI.help(b), trash: () => { H.trash = true; render(); }, list: () => { H.trash = false; render(); }, login: () => tell('signInGoogle') })[d.h]();
  });
  const fail = e => { console.warn(e); UI.toast((e && e.message) || 'Ça n’a pas marché. Vérifie la connexion.'); };
  function fileMenu(id, b) {
    const m = Cloud.list().find(x => x.id === id);
    UI.menu({ title: m.name, anchor: b }, [['open', 'focus', 'Ouvrir'], ['ren', 'rename', 'Renommer'], ['dup', 'duplicate', 'Dupliquer'], '-', ['del', 'trash', 'Mettre à la corbeille']], a => {
      if (a === 'open') open(id); else if (a === 'dup') Cloud.duplicate(id).then(() => UI.toast('Copie créée')).catch(fail);
      else if (a === 'ren') UI.ask({ title: 'Nom de la maquette', value: m.name, ok: 'Renommer', anchor: b, done: v => { if (v.trim()) Cloud.rename(id, v.trim().slice(0, 80)).catch(fail); } });
      else Cloud.setTrashed(id, true).then(() => UI.toast('Mise à la corbeille', 'Annuler', () => Cloud.setTrashed(id, false))).catch(fail);
    });
  }
  function fresh(b) {
    UI.menu({ title: 'Nouvelle maquette', anchor: b }, [['phone', 'phone', 'Application mobile', { sub: 'Trois écrans de téléphone, prêts à remplir' }], ['desk', 'monitor', 'Site ou tableau de bord', { sub: 'Un écran d’ordinateur' }], ['shots', 'image', 'À partir de captures', { sub: 'Chaque image devient un écran' }], ['blank', 'file', 'Page vide']], a => {
      if (a === 'shots') { UI.choose(f => create('À partir de captures').then(() => Ed.imagesAsScreens(f))); return; }
      create({ phone: 'Application mobile', desk: 'Site', blank: 'Nouvelle maquette' }[a], p => {
        const pg = p.pages[0];
        if (a === 'phone') ['Accueil', 'Liste', 'Détail'].forEach((n, i) => pg.elements.push(makeElement('frame', { name: n, x: i * 473, y: 0, w: 393, h: 852 })));
        if (a === 'desk') pg.elements.push(makeElement('frame', { name: 'Accueil', x: 0, y: 0, w: 1440, h: 900 }));
      });
    });
  }
  async function create(name, fill) { const p = Store.newProject(name); if (fill) fill(p); enter(p, {}); Store.touch(); }
  function importFile() {
    const i = $('#pickFile'); i.value = '';
    i.onchange = async () => { const f = i.files[0]; if (!f) return; UI.busy(true); try { const d = await Cloud.unpack(JSON.parse(await f.text())); UI.toast('« ' + d.name + ' » importée'); } catch (e) { UI.toast(e instanceof SyntaxError ? 'Ce fichier n’est pas une maquette.' : e.message); } UI.busy(false); };
    i.click();
  }

  /* ---------- Ouvrir et fermer ---------- */
  async function open(id) {
    if (H.opening) return; H.opening = id; UI.busy(true);
    try { const p = await Cloud.open(id), v = (await Cloud.views.get(id)) || {}; if (v.page && p.pages.some(x => x.id === v.page)) p.activePageId = v.page; enter(p, v.views || {}); } catch (e) { fail(e); }
    UI.busy(false); H.opening = null;
  }
  function enter(p, views) {
    box.hidden = true; app.hidden = false; document.body.classList.add('in');
    tell('mqFull', true);
    if (!Ed.E.cv) Ed.init($('#cv'));
    // ne garder que les vues utilisables, et ouvrir une carte verrouillée avec la main sur PC
    Store.load(p, views); Ed.E.sel = []; Ed.E.nodeId = null; Ed.resize();
    const hosts = Store.page().elements.filter(e => R.holds(e) && !e.section);
    UI.full(); Ed.setTool(!Ed.coarse && hosts.length > 5 && hosts.every(e => e.locked) ? 'hand' : 'select'); Ed.drawNow();
    if (!Ed.coarse) $('#cv').focus({ preventScroll: true });
    history.replaceState(null, '', '#m=' + p.id);
  }
  async function back(fromHost) {
    if (!Store.project) return;
    Ed.endEdit(); UI.closePopups(); Play.close(); Ed.saveView();
    const p = Store.project, used = Store.usedAssets(), dead = Object.keys(p.assets).filter(a => !used.has(a));
    dead.forEach(a => delete p.assets[a]);
    if (UI.pending() || UI.stale() || dead.length) await UI.save(true);
    if (dead.length) Cloud.dropImages(dead, p.id).catch(() => {});
    Store.close(); Assets.forget(); app.hidden = true; box.hidden = false; document.body.classList.remove('in');
    history.replaceState(null, '', location.pathname);
    if (!fromHost) tell('mqFull', false);
    render();
  }

  Cloud.on(async (t, d) => {
    if (t === 'list' || t === 'state') render();
    if (t === 'conflict' && Store.project && Store.project.id === d.id) { Store.project.id = d.copy.id; Store.project.name = d.copy.name; UI.bar(); history.replaceState(null, '', '#m=' + d.copy.id); }
    if (t === 'conflict') UI.toast('Modifiée aussi sur un autre appareil. Ta version est gardée sous « ' + d.copy.name + ' ».');
    if (t === 'remote' && Store.project) {                              // changée sur un autre appareil : on la recharge sans bouger la vue
      const p = Store.project, c = d[p.id], l = Cloud.local(p.id);
      if (!c || c.by === Cloud.ME || (c.updatedAt || 0) <= p.updatedAt || UI.pending() || (l && l.dirty) || Ed.E.drag || Ed.E.editingId) return;
      try { const n = await Cloud.open(p.id); if (Store.project !== p || UI.pending()) return; const a = p.activePageId, sel = Ed.E.sel.slice(); if (n.pages.some(x => x.id === a)) n.activePageId = a; Store.load(n, Store.views); Ed.E.sel = sel; Ed.validateSel(); UI.full(); Ed.redraw(); UI.toast('Mise à jour depuis un autre appareil'); } catch (e) { /* réseau : au prochain changement */ }
    }
  });

  /* ---------- Lien avec Handy ---------- */
  window.MQ = {
    open, back: () => back(true), busy: () => !!Store.project,
    insets(t, b) { const s = document.documentElement.style; s.setProperty('--sat', t + 'px'); s.setProperty('--sab', b + 'px'); if (Store.project) Ed.resize(); },
  };
  Cloud.start().then(() => { render(); const m = location.hash.match(/^#m=(\w+)/); if (m) { const go = () => open(m[1]); if (Cloud.local(m[1]) || !Cloud.signed()) go(); else { let n = 0; const w = setInterval(() => { if (Cloud.entry(m[1]) || ++n > 40) { clearInterval(w); go(); } }, 250); } } });
  document.fonts.ready.then(() => Ed.redraw());
  Promise.all([document.fonts.load('400 16px Figtree'), document.fonts.load('700 16px Figtree')]).then(() => Ed.redraw(), () => {});
  render();
  document.documentElement.dataset.ready = '1';
  return { render, open, back, create };
})();
