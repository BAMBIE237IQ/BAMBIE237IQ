'use strict';
/* ============================================================
   Maquettes : modèle de données
   Moteur repris de Mockup Studio (D:\MockupStudio), adapté au téléphone et au nuage privé de Handy.
   Une maquette = des pages ; une page = un plan sans bord où l'on pose des écrans, des formes, des textes…
   ============================================================ */
const uid = (p = 'e') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round2 = v => Math.round(v * 100) / 100;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FONT = 'Figtree';

/* ---------- Tailles d'écran prêtes ---------- */
const SCREENS = [
  { group: 'Téléphone', items: [['iPhone 18 Pro Max', 440, 956], ['iPhone 17, 18 Pro', 402, 874], ['iPhone 15, 16', 393, 852], ['iPhone 8, SE', 375, 667], ['Android', 412, 915], ['Petit Android', 360, 800]] },
  { group: 'Tablette et ordinateur', items: [['Tablette', 820, 1180], ['Ordinateur', 1440, 900], ['Petit ordinateur', 1280, 720], ['Grand écran', 1920, 1080]] },
  { group: 'Images et papier', items: [['Carré (publication)', 1080, 1080], ['Vertical (story, statut)', 1080, 1920], ['Miniature vidéo', 1280, 720], ['Page A4', 794, 1123]] },
];

/* ---------- Appareils dessinés (coque comprise) ---------- */
const DEVICES = {
  phone: { label: 'Téléphone', W: 396, H: 676, screen: [18, 18, 360, 640], frame: '#1C1C1E', screenColor: '#FFFFFF' },
  monitor: { label: 'Écran de PC', W: 992, H: 692, screen: [16, 16, 960, 540], frame: '#1F2023', screenColor: '#FFFFFF' },
  window: { label: 'Fenêtre de navigateur', W: 960, H: 580, screen: [0, 40, 960, 540], frame: '#DEE1E6', screenColor: '#FFFFFF' },
  tv: { label: 'Télévision', W: 1140, H: 698, screen: [10, 10, 1120, 630], frame: '#111214', screenColor: '#0B0D12' },
};

/* ---------- Éléments d'interface prêts à poser ---------- */
const WIDGETS = {
  button: { label: 'Bouton', w: 200, h: 48 },
  input: { label: 'Champ à remplir', w: 280, h: 48 },
  dropdown: { label: 'Liste à choix', w: 240, h: 48 },
  tabs: { label: 'Onglets', w: 320, h: 44 },
  tabbar: { label: 'Barre du bas', w: 393, h: 72 },
  appbar: { label: 'Barre de titre', w: 393, h: 56 },
  switch: { label: 'Interrupteur', w: 52, h: 32 },
  checkbox: { label: 'Case à cocher', w: 200, h: 24 },
  progress: { label: 'Barre de progression', w: 280, h: 8 },
  slider: { label: 'Curseur', w: 280, h: 28 },
};

const FONTS = ['Figtree', 'Archivo', 'Poppins', 'Montserrat', 'Bebas Neue', 'Playfair Display', 'Caveat', 'JetBrains Mono', 'Arial', 'Georgia'];
const WEB_FONTS = { Figtree: 'Figtree:wght@400;700', Archivo: 'Archivo:wght@400;700', Poppins: 'Poppins:wght@400;700', Montserrat: 'Montserrat:wght@400;700', 'Bebas Neue': 'Bebas+Neue', 'Playfair Display': 'Playfair+Display:wght@400;700', Caveat: 'Caveat:wght@400;700', 'JetBrains Mono': 'JetBrains+Mono:wght@400;700' };

const TYPE_LABELS = {
  frame: 'Écran', device: 'Appareil', rect: 'Rectangle', ellipse: 'Rond', line: 'Ligne', text: 'Texte', image: 'Image',
  icon: 'Icône', widget: 'Élément', badge: 'Numéro', connector: 'Liaison', path: 'Dessin',
};
function typeLabel(el) {
  if (el.type === 'frame') return el.section ? 'Zone' : 'Écran';
  if (el.type === 'widget') return (WIDGETS[el.widget] || {}).label || 'Élément';
  if (el.type === 'device') return (DEVICES[el.device] || {}).label || 'Appareil';
  if (el.type === 'line' && el.arrowEnd) return 'Flèche';
  if (el.type === 'rect' && el.hot) return 'Zone à toucher';
  if (el.type === 'text' && el.note) return 'Note';
  return TYPE_LABELS[el.type] || 'Élément';
}
/** Nom affiché dans la liste des calques. */
function elName(el) {
  if (el.name) return el.name;
  if (el.type === 'text') { const t = (el.text || '').trim().split('\n')[0]; if (t) return t.slice(0, 40); }
  if (el.type === 'widget' && el.props && (el.props.label || el.props.title)) return typeLabel(el) + ' « ' + String(el.props.label || el.props.title).slice(0, 24) + ' »';
  return typeLabel(el);
}

/* ---------- Fabrique d'éléments ---------- */
function makeElement(type, o = {}) {
  const base = { id: uid('el'), type, name: '', x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, locked: false, hidden: false };
  let el;
  switch (type) {
    case 'frame':
      el = Object.assign(base, { w: 393, h: 852, fill: '#FFFFFF', radius: 0, assetId: null, fit: 'cover', section: false });
      break;
    case 'device': {
      const d = DEVICES[o.device || 'phone'];
      el = Object.assign(base, { device: o.device || 'phone', w: d.W, h: d.H, frameColor: d.frame, screenColor: d.screenColor,
        assetId: null, fit: 'cover', statusBar: (o.device || 'phone') === 'phone', homeBar: (o.device || 'phone') === 'phone', notch: true,
        url: 'mon-site.com', keepRatio: true });
      break;
    }
    case 'rect':
      el = Object.assign(base, { w: 160, h: 100, fill: '#D5D8DE', stroke: '#16181D', strokeWidth: 2, fillMode: 'fill', radius: 0, dashed: false });
      break;
    case 'ellipse':
      el = Object.assign(base, { w: 120, h: 120, fill: '#D5D8DE', stroke: '#16181D', strokeWidth: 2, fillMode: 'fill', dashed: false });
      break;
    case 'line':
      el = Object.assign(base, { x1: 0, y1: 0, x2: 160, y2: 0, stroke: '#16181D', strokeWidth: 3, dashed: false, arrowStart: false, arrowEnd: false });
      break;
    case 'text':
      el = Object.assign(base, { w: 240, h: 30, text: 'Texte', fontFamily: FONT, fontSize: 20, bold: false, italic: false, underline: false,
        color: '#16181D', align: 'left', lineHeight: 1.3, bg: 'transparent', padding: 0 });
      break;
    case 'image':
      el = Object.assign(base, { assetId: null, radius: 0, keepRatio: true, fit: 'cover' });
      break;
    case 'icon':
      el = Object.assign(base, { icon: 'home', w: 40, h: 40, color: '#16181D', strokeWidth: 2, keepRatio: true });
      break;
    case 'widget': {
      const wd = WIDGETS[o.widget || 'button'];
      el = Object.assign(base, { widget: o.widget || 'button', w: wd.w, h: wd.h, color: '#16181D', theme: 'light', props: defaultWidgetProps(o.widget || 'button') });
      break;
    }
    case 'badge':
      el = Object.assign(base, { w: 34, h: 34, num: 1, color: '#E51C2C', textColor: '#FFFFFF', shape: 'square', keepRatio: true });
      break;
    case 'connector':
      el = Object.assign(base, { fromId: null, toId: null, x1: 0, y1: 0, x2: 100, y2: 0, style: 'curved', stroke: '#E51C2C', strokeWidth: 3,
        dashed: false, arrowEnd: true, arrowStart: false, label: '' });
      break;
    case 'path':
      el = Object.assign(base, { w: 200, h: 120, nodes: [], closed: false, fill: '#D5D8DE', stroke: '#E51C2C', strokeWidth: 4, fillMode: 'stroke', dashed: false, ref: null, seed: 0 });
      break;
  }
  Object.keys(o).forEach(k => { if (k !== 'device' && k !== 'widget') el[k] = o[k]; });
  if (o.props) el.props = Object.assign(defaultWidgetProps(el.widget), o.props);
  return el;
}

function defaultWidgetProps(w) {
  switch (w) {
    case 'slider': return { value: 40, showValue: false };
    case 'switch': return { on: true };
    case 'dropdown': return { label: 'Choisir', items: 'Option 1\nOption 2\nOption 3', open: false, radius: 6 };
    case 'progress': return { value: 60, showLabel: false };
    case 'input': return { placeholder: 'Écrire ici', value: '', icon: 'none', radius: 6, label: '' };
    case 'button': return { label: 'Valider', variant: 'filled', radius: 6 };
    case 'checkbox': return { label: 'Se souvenir de moi', checked: true };
    case 'tabs': return { items: 'Tout\nEn cours\nTerminé', active: 0 };
    case 'tabbar': return { icons: 'home,search,heart,user', labels: 'Accueil,Recherche,Favoris,Profil', active: 0 };
    case 'appbar': return { title: 'Titre', left: 'back', right: 'none' };
    default: return {};
  }
}

/* ---------- Maquette ouverte + historique (annuler / rétablir) ---------- */
const Store = (() => {
  const S = { project: null, undo: [], redo: [], last: null, listeners: [], views: {} };

  function newPage(name) { return { id: uid('pg'), name, elements: [], comments: [], bg: '#E9EBEF' }; }
  function newProject(name = 'Nouvelle maquette') {
    const pg = newPage('Page 1'), now = Date.now();
    return { id: uid('m'), name, v: 1, createdAt: now, updatedAt: now, assets: {}, pages: [pg], activePageId: pg.id, settings: { snap: true, grid: false } };
  }
  function normalize(p) {
    p.assets = p.assets || {};
    p.tools = p.tools || [];              // « Outils utilisés » : { kind, name, use }
    p.settings = Object.assign({ snap: true, grid: false }, p.settings || {});
    if (!p.pages || !p.pages.length) p.pages = [newPage('Page 1')];
    p.pages.forEach(pg => { pg.elements = pg.elements || []; pg.comments = pg.comments || []; pg.bg = pg.bg || '#E9EBEF'; });
    if (!p.pages.find(x => x.id === p.activePageId)) p.activePageId = p.pages[0].id;
    return p;
  }

  const snap = () => JSON.stringify({ pages: S.project.pages, activePageId: S.project.activePageId });

  function load(project, views) {
    S.project = normalize(project);
    S.views = views || {};
    S.undo = []; S.redo = [];
    S.last = snap();
    emit('load');
  }
  function close() { S.project = null; S.undo = []; S.redo = []; S.last = null; S.views = {}; }

  /** Enregistre l'état courant dans l'historique (à appeler après chaque modification). */
  function commit(reason = 'edit') {
    if (!S.project) return;
    const now = snap();
    if (now === S.last) { emit('change', reason); return; }
    S.undo.push(S.last);
    if (S.undo.length > 120) S.undo.shift();
    S.redo = [];
    S.last = now;
    touch();
    emit('change', reason);
  }
  function restore(str, dirty = true) {
    const o = JSON.parse(str);
    S.project.pages = o.pages;
    S.project.activePageId = o.activePageId;
    S.last = str;
    if (dirty) touch();
    emit('history');
  }
  /** Oublie les modifications non validées (ex. Échap pendant un glisser). */
  function revert() { restore(S.last, false); }
  function undo() { if (!S.undo.length) return false; S.redo.push(S.last); restore(S.undo.pop()); return true; }
  function redo() { if (!S.redo.length) return false; S.undo.push(S.last); restore(S.redo.pop()); return true; }

  function touch() { S.project.updatedAt = Math.max(Date.now(), (S.project.updatedAt || 0) + 1); emit('dirty'); }

  function on(fn) { S.listeners.push(fn); }
  function emit(type, data) { S.listeners.forEach(fn => fn(type, data)); }

  const page = () => S.project && S.project.pages.find(p => p.id === S.project.activePageId);
  const pageById = id => S.project.pages.find(p => p.id === id);
  function setActivePage(id) {
    if (!pageById(id) || S.project.activePageId === id) return;
    S.project.activePageId = id;
    S.last = snap();           // changer de page n'est pas une action à annuler
    emit('page');
  }
  function addPage(name) {
    const pg = newPage(name || 'Page ' + (S.project.pages.length + 1));
    S.project.pages.push(pg);
    S.project.activePageId = pg.id;
    commit('page'); emit('page');
    return pg;
  }
  function deletePage(id) {
    if (S.project.pages.length < 2) return false;
    S.project.pages = S.project.pages.filter(p => p.id !== id);
    if (S.project.activePageId === id) S.project.activePageId = S.project.pages[0].id;
    commit('page'); emit('page');
    return true;
  }
  function movePage(id, dir) {
    const l = S.project.pages, i = l.findIndex(p => p.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= l.length) return;
    l.splice(j, 0, l.splice(i, 1)[0]);
    commit('page'); emit('page');
  }
  function remapIds(elements) {
    const map = {}, els = clone(elements), groups = {};
    els.forEach(e => { const n = uid('el'); map[e.id] = n; e.id = n; if (e.groupId) e.groupId = groups[e.groupId] || (groups[e.groupId] = uid('g')); });
    els.forEach(e => {
      if (e.type === 'connector') { if (e.fromId) e.fromId = map[e.fromId] || null; if (e.toId) e.toId = map[e.toId] || null; }
      if (e.link && map[e.link]) e.link = map[e.link];
      if (e.hots) e.hots.forEach(z => { if (map[z[4]]) z[4] = map[z[4]]; });
    });
    return els;
  }
  function duplicatePage(id) {
    const pg = pageById(id), copy = newPage(pg.name + ' (copie)');
    copy.elements = remapIds(pg.elements); copy.bg = pg.bg;
    S.project.pages.splice(S.project.pages.indexOf(pg) + 1, 0, copy);
    S.project.activePageId = copy.id;
    commit('page'); emit('page');
    return copy;
  }
  const findEl = (id, pg = page()) => (pg ? pg.elements.find(e => e.id === id) || null : null);
  /** Écran + sa page, où qu'il soit dans la maquette. */
  function findFrame(id) { for (const pg of S.project.pages) { const el = pg.elements.find(e => e.id === id); if (el) return { el, page: pg }; } return null; }
  /** Images encore utilisées (pages + historique) : les autres peuvent partir. */
  function usedAssets() {
    const used = new Set(), scan = s => { const m = s && s.match(/"assetId":"([^"]+)"/g); if (m) m.forEach(x => used.add(x.slice(11, -1))); };
    scan(JSON.stringify(S.project.pages));
    return used;
  }

  return {
    get project() { return S.project; }, get views() { return S.views; }, load, close, commit, revert, undo, redo,
    canUndo: () => S.undo.length > 0, canRedo: () => S.redo.length > 0,
    newProject, newPage, normalize, page, pageById, setActivePage, addPage, deletePage, movePage, duplicatePage, remapIds, findEl, findFrame, usedAssets, touch, on, emit,
  };
})();
