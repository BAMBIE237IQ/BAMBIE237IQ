'use strict';
/* ============================================================
   Maquettes : icônes (viewBox 24x24), reprises de Mockup Studio
   Chaque icône = liste de tracés SVG. fill:true => rempli, sinon contour.
   ============================================================ */
const Icons = (() => {
  function gearPath() {
    const cx = 12, cy = 12, teeth = 8, ro = 10.2, ri = 7.8;
    let d = '';
    for (let i = 0; i < teeth; i++) {
      const a = (i * 2 * Math.PI) / teeth;
      const pts = [[ri, a - 0.34], [ro, a - 0.2], [ro, a + 0.2], [ri, a + 0.34]];
      pts.forEach(([r, t], j) => {
        d += (i === 0 && j === 0 ? 'M' : 'L') + (cx + r * Math.cos(t)).toFixed(2) + ' ' + (cy + r * Math.sin(t)).toFixed(2) + ' ';
      });
    }
    return d + 'Z M15.2 12a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 1 1 6.4 0';
  }

  // Icônes de la bibliothèque (posables sur la maquette)
  const LIB = {
    play: { label: 'Lecture', paths: [{ d: 'M7 4.5v15l12.5-7.5z', fill: true }] },
    pause: { label: 'Pause', paths: [{ d: 'M6 4h4v16H6z M14 4h4v16h-4z', fill: true }] },
    stop: { label: 'Stop', paths: [{ d: 'M6 6h12v12H6z', fill: true }] },
    back: { label: 'Flèche retour', paths: [{ d: 'M19 12H5 M11 6l-6 6 6 6' }] },
    next: { label: 'Flèche suivant', paths: [{ d: 'M5 12h14 M13 6l6 6-6 6' }] },
    close: { label: 'Fermer', paths: [{ d: 'M6 6l12 12 M18 6L6 18' }] },
    settings: { label: 'Paramètres', paths: [{ d: gearPath() }] },
    trash: { label: 'Supprimer', paths: [{ d: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3' }] },
    image: { label: 'Galerie image', paths: [{ d: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M17 9.5a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0' }] },
    camera: { label: 'Caméra', paths: [{ d: 'M3 8h4l2-3h6l2 3h4v11H3z M16 13.5a4 4 0 1 1-8 0a4 4 0 1 1 8 0' }] },
    mic: { label: 'Micro', paths: [{ d: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v3 M9 21h6' }] },
    volume: { label: 'Son', paths: [{ d: 'M4 9h4l5-4v14l-5-4H4z M16.5 8.5a5 5 0 0 1 0 7 M19 6a8.5 8.5 0 0 1 0 12' }] },
    mute: { label: 'Muet', paths: [{ d: 'M4 9h4l5-4v14l-5-4H4z M16 9.5l5 5 M21 9.5l-5 5' }] },
    folder: { label: 'Dossier', paths: [{ d: 'M3 6h6l2 2h10v11H3z' }] },
    search: { label: 'Recherche', paths: [{ d: 'M17 10.5a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0 M15.5 15.5L21 21' }] },
    menu: { label: 'Menu burger', paths: [{ d: 'M4 6h16 M4 12h16 M4 18h16' }] },
    plus: { label: 'Plus', paths: [{ d: 'M12 5v14 M5 12h14' }] },
    minus: { label: 'Moins', paths: [{ d: 'M5 12h14' }] },
    check: { label: 'Valider', paths: [{ d: 'M5 12.5l4.5 4.5L19 7' }] },
    download: { label: 'Télécharger', paths: [{ d: 'M12 4v11 M7 10l5 5 5-5 M5 20h14' }] },
    upload: { label: 'Exporter / Envoyer', paths: [{ d: 'M12 20V9 M7 14l5-5 5 5 M5 4h14' }] },
    undo: { label: 'Annuler', paths: [{ d: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3' }] },
    redo: { label: 'Rétablir', paths: [{ d: 'M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3' }] },
    lock: { label: 'Cadenas', paths: [{ d: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4' }] },
    unlock: { label: 'Cadenas ouvert', paths: [{ d: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 7.5-2' }] },
    home: { label: 'Accueil', paths: [{ d: 'M3 11l9-8 9 8 M5 9.5V21h14V9.5 M10 21v-6h4v6' }] },
    user: { label: 'Utilisateur', paths: [{ d: 'M16 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M4 21a8 8 0 0 1 16 0' }] },
    heart: { label: 'Favori', paths: [{ d: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z' }] },
    star: { label: 'Étoile', paths: [{ d: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.2-.9z' }] },
    bell: { label: 'Notification', paths: [{ d: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z M10 21h4' }] },
    share: { label: 'Partager', paths: [{ d: 'M20 5.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0 M9 12a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0 M20 18.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0 M8.7 10.8l6.6-4 M8.7 13.2l6.6 4' }] },
    edit: { label: 'Modifier', paths: [{ d: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4' }] },
    eye: { label: 'Voir', paths: [{ d: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0' }] },
    chevronDown: { label: 'Chevron bas', paths: [{ d: 'M6 9l6 6 6-6' }] },
    chevronUp: { label: 'Chevron haut', paths: [{ d: 'M6 15l6-6 6 6' }] },
    chevronLeft: { label: 'Chevron gauche', paths: [{ d: 'M15 6l-6 6 6 6' }] },
    chevronRight: { label: 'Chevron droite', paths: [{ d: 'M9 6l6 6-6 6' }] },
    more: { label: 'Plus d\'options', paths: [{ d: 'M6.5 12a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0 M13.5 12a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0 M20.5 12a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0', fill: true }] },
    calendar: { label: 'Calendrier', paths: [{ d: 'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5' }] },
    mail: { label: 'Message', paths: [{ d: 'M3 6h18v12H3z M3 6l9 7 9-7' }] },
    wifi: { label: 'Wi-Fi', paths: [{ d: 'M2 9a15 15 0 0 1 20 0 M5 12.5a10 10 0 0 1 14 0 M8.5 16a5 5 0 0 1 7 0 M12.6 19.5a.6.6 0 1 1-1.2 0a.6.6 0 1 1 1.2 0' }] },
    fullscreen: { label: 'Plein écran', paths: [{ d: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5' }] },
    refresh: { label: 'Actualiser', paths: [{ d: 'M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7' }] },
    info: { label: 'Information', paths: [{ d: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M12 11v6 M12 7.5v.5' }] },
    cart: { label: 'Panier', paths: [{ d: 'M3 4h2.5l2.2 11h10.6L21 7.5H6.4 M10 19.5a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0 M18 19.5a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0' }] },
    link: { label: 'Lien', paths: [{ d: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1 M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1' }] },
    filter: { label: 'Filtre', paths: [{ d: 'M3 5h18l-7 8.5V20l-4-2v-4.5z' }] },
  };

  // Icônes d'interface (barre d'outils, panneaux)
  const UI = {
    select: { paths: [{ d: 'M5 3l14 8-6 1.8L10 19z', fill: true }] },
    hand: { paths: [{ d: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11 M11 10V4a1.5 1.5 0 0 1 3 0v7 M14 10.5V5.5a1.5 1.5 0 0 1 3 0V13 M17 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L4.3 14a1.5 1.5 0 0 1 2.5-1.6L8 14' }] },
    rect: { paths: [{ d: 'M4 6h16v12H4z' }] },
    ellipse: { paths: [{ d: 'M21 12a9 7 0 1 1-18 0a9 7 0 1 1 18 0' }] },
    line: { paths: [{ d: 'M5 19L19 5' }] },
    arrow: { paths: [{ d: 'M5 19L19 5 M10 5h9v9' }] },
    text: { paths: [{ d: 'M5 6V4h14v2 M12 4v16 M9 20h6' }] },
    badge: { paths: [{ d: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M10 9l2.5-1.5V16.5' }] },
    connector: { paths: [{ d: 'M4 19c0-8 6-12 14-12 M14 3.5L18 7l-4 3.5 M6.5 19a2 2 0 1 1-4 0a2 2 0 1 1 4 0' }] },
    phone: { paths: [{ d: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z M11 18.5h2' }] },
    monitor: { paths: [{ d: 'M2 4h20v12H2z M8 21h8 M12 16v5' }] },
    window: { paths: [{ d: 'M3 4h18v16H3z M3 8.5h18 M6 6.3h.1 M8.5 6.3h.1' }] },
    tv: { paths: [{ d: 'M2 5h20v13H2z M7 21l2-3 M17 21l-2-3' }] },
    pageref: { paths: [{ d: 'M3 8h12a4 4 0 0 1 0 8H3z M8 12h6 M11.5 9.5L14 12l-2.5 2.5' }] },
    layers: { paths: [{ d: 'M12 3l9 5-9 5-9-5z M3 13l9 5 9-5' }] },
    eyeOff: { paths: [{ d: 'M3 3l18 18 M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.8 M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 5.4-1.6 M9.9 9.9a3 3 0 0 0 4.2 4.2' }] },
    copy: { paths: [{ d: 'M9 9h11v11H9z M5 15H4V4h11v1' }] },
    duplicate: { paths: [{ d: 'M8 8h12v12H8z M4 16V4h12 M14 11v6 M11 14h6' }] },
    toFront: { paths: [{ d: 'M8 8h12v12H8z M4 4h8v2 M4 4v8h2', fill: false }] },
    alignL: { paths: [{ d: 'M4 3v18 M8 7h10v4H8z M8 14h6v4H8z' }] },
    alignCH: { paths: [{ d: 'M12 3v18 M6 7h12v4H6z M8 14h8v4H8z' }] },
    alignR: { paths: [{ d: 'M20 3v18 M6 7h10v4H6z M10 14h6v4h-6z' }] },
    alignT: { paths: [{ d: 'M3 4h18 M7 8v10h4V8z M14 8v6h4V8z' }] },
    alignCV: { paths: [{ d: 'M3 12h18 M7 6v12h4V6z M14 8v8h4V8z' }] },
    alignB: { paths: [{ d: 'M3 20h18 M7 6v10h4V6z M14 10v6h4v-6z' }] },
    distH: { paths: [{ d: 'M4 3v18 M20 3v18 M9 8h6v8H9z' }] },
    distV: { paths: [{ d: 'M3 4h18 M3 20h18 M8 9h8v6H8z' }] },
    clipboard: { paths: [{ d: 'M9 4h6v3H9z M7 5H5v16h14V5h-2 M8.5 13l2.5 2.5 4.5-4.5' }] },
    sparkle: { paths: [{ d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z' }] },
    grid: { paths: [{ d: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z' }] },
    focus: { paths: [{ d: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5 M14.5 12a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0' }] },
    magnet: { paths: [{ d: 'M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0z M5 8h4 M15 8h4' }] },
    subpage: { paths: [{ d: 'M5 4v10a3 3 0 0 0 3 3h11 M15 13l4 4-4 4' }] },
    dots: { paths: [{ d: 'M13.5 5a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0 M13.5 12a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0 M13.5 19a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0', fill: true }] },
  };

  const ALL = Object.assign({}, UI, LIB);
  const cache = {};

  function getPaths(name) {
    if (cache[name]) return cache[name];
    const def = ALL[name];
    if (!def) return null;
    cache[name] = def.paths.map(p => ({ path: new Path2D(p.d), fill: !!p.fill }));
    return cache[name];
  }

  /** Dessine une icône sur un contexte canvas dans la boîte (x,y,w,h). */
  function draw(ctx, name, x, y, w, h, color, strokeWidth) {
    const ps = getPaths(name);
    if (!ps) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w / 24, h / 24);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeWidth || 2;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ps.forEach(p => { if (p.fill) ctx.fill(p.path); else ctx.stroke(p.path); });
    ctx.restore();
  }

  /** Renvoie une chaîne SVG (pour l'interface HTML). */
  function svg(name, size = 18, color = 'currentColor', sw = 2) {
    const def = ALL[name];
    if (!def) return '';
    const inner = def.paths.map(p => p.fill
      ? `<path d="${p.d}" fill="${color}" stroke="none"/>`
      : `<path d="${p.d}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
  }

  /** Ajoute des icônes à la bibliothèque (catalogue thématique). */
  function extend(defs) { Object.entries(defs).forEach(([k, v]) => { LIB[k] = v; ALL[k] = v; delete cache[k]; }); }

  /** Icônes de l'outil lui-même (pas proposées dans la bibliothèque à poser). */
  function add(defs) { Object.entries(defs).forEach(([k, d]) => { UI[k] = { paths: [].concat(d).map(x => (typeof x === 'string' ? { d: x } : x)) }; ALL[k] = UI[k]; delete cache[k]; }); }
  add({
    frame: 'M8 3v18 M16 3v18 M3 8h18 M3 16h18',
    section: 'M3 5h18v14H3z M3 9.5h18',
    comment: 'M4 5h16v11h-8l-5 4v-4H4z',
    note: 'M5 4h14v10l-5.5 6H5z M13.5 20v-6H19',
    pencil: 'M3 17c3-7 5-9 7-8s-2 6 0 7 4-6 6-6 1 5 5 5',
    shapes: 'M4 12.5h8V20H4z M20 8.5a4.5 4.5 0 1 1-9 0a4.5 4.5 0 1 1 9 0',
    blocks: 'M4 5h16v5H4z M4 14h7v5H4z M15 14h5v5h-5z',
    zone: 'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M12 9v6 M9 12h6',
    sliders: 'M4 7h9 M17 7h3 M15 5v4 M4 17h3 M11 17h9 M9 15v4',
    group: 'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M9 9h6v6H9z',
    front: 'M4 4h10v10H4z M17 9h3v11H9v-3',
    behind: 'M10 10h10v10H10z M7 15H4V4h11v3',
    drop: 'M12 3.5s6 6.3 6 10.7a6 6 0 0 1-12 0c0-4.4 6-10.7 6-10.7z',
    bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7z M7 12h7a3.5 3.5 0 0 1 0 7H7z',
    italic: 'M10 5h7 M7 19h7 M14 5l-4 14',
    underline: 'M7 4v7a5 5 0 0 0 10 0V4 M6 20h12',
    txtL: 'M4 6h16 M4 12h10 M4 18h13', txtC: 'M4 6h16 M7 12h10 M5.5 18h13', txtR: 'M4 6h16 M10 12h10 M7 18h13',
    fit: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
    pages: 'M7 3h12v14H7z M4 7v14h12',
    rename: 'M4 20h4L19 9l-4-4L4 16z',
    file: 'M6 3h8l4 4v14H6z M14 3v4h4',
    help: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M9.6 9.4a2.5 2.5 0 1 1 3.6 2.4c-.8.4-1.2.9-1.2 1.8 M12 16.6v.2',
    cloud: 'M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11.1 3.5 3.5 0 0 0 7 18z',
    cloudOff: 'M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11.1 3.5 3.5 0 0 0 7 18z M4 4l16 16',
    tidy: 'M4 4h5v5H4z M4 15h5v5H4z M13 6.5h7 M13 17.5h7',
    replace: 'M4 9h13 M14 5.5L17.5 9 14 12.5 M20 15H7 M10 11.5L6.5 15l3.5 3.5',
    restore: 'M4 5v5h5 M4.6 10a8 8 0 1 1-.4 4',
  });

  return { LIB, UI, add, draw, svg, extend, has: n => !!ALL[n], label: n => (LIB[n] && LIB[n].label) || n };
})();
