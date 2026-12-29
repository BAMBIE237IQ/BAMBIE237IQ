// Décors originaux du Studio, dessinés en SVG par ce fichier (personnage de Handy + 10 scènes).
// node studio-pack/source/decors.mjs [dossier d'aperçu]  ->  studio-pack/*.webp  et  studio-pack/bouches.json
// Le personnage est dessiné SANS bouche : le Studio la dessine et la fait bouger. Le tiers du haut reste libre pour un texte.
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '..');
const puppeteer = createRequire(import.meta.url)('../../../showreel/node_modules/puppeteer-core');
const W = 1080, H = 1920;
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, rr = (a, b) => a + (b - a) * rnd();
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, k) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
const grad = (id, stops, dir = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${dir}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;
const rad = (id, stops, at = 'cx=".5" cy=".5" r=".5"') => `<radialGradient id="${id}" ${at}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
const rect = (x, y, w, h, f, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="${r}" ${more}/>`;
const circ = (x, y, r, f, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${more}/>`;
const ell = (x, y, a, b, f, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" ${more}/>`;
const line = (d, c, w, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const shape = (d, f, more = '') => `<path d="${d}" fill="${f}" ${more}/>`;

// ---------- Le personnage : cheveux en vanilles, sweat moutarde, baskets blanches ----------
const BASE = { skin: '#a8714b', skinD: '#8a5838', hair: '#1c1517', hoodie: '#e3a72f', hoodieD: '#bd8420', pants: '#343a4c', pantsD: '#262b3a', shoe: '#f1eee6', ink: '#1c1517' };
const MOUTH = [0, 33];
function head(p) {
    const locks = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.02 + .96 * i / 10); locks.push([Math.cos(a) * 50, Math.sin(a) * 47 - 8, 19 + (i % 3) * 3, a]); }
    const twists = locks.map(([x, y, r, a], i) => line(`M${x * .8} ${y * .8} Q${x * 1.16} ${y * 1.12} ${x * 1.3 + (i % 2 ? 6 : -4)} ${y * 1.34 + Math.abs(x) * .34}`, p.hair, 21)).join('');
    return twists + ell(-53, 8, 11, 14, p.skinD) + ell(53, 8, 11, 14, p.skinD)
        + shape('M-52 -8 C-54 34 -34 60 0 60 C34 60 54 34 52 -8 C50 -44 26 -56 0 -56 C-26 -56 -50 -44 -52 -8Z', p.skin)
        + shape('M-55 0 C-58 -44 -32 -66 0 -66 C32 -66 58 -44 55 0 C50 -14 44 -24 34 -28 C26 -20 18 -30 8 -27 C0 -20 -10 -31 -20 -26 C-30 -22 -46 -20 -55 0Z', p.hair)
        + line('M-31 4 Q-21 12 -11 4', p.ink, 4.6) + line('M11 4 Q21 12 31 4', p.ink, 4.6)
        + line('M-33 -9 Q-22 -15 -12 -10', p.ink, 4) + line('M12 -10 Q22 -15 33 -9', p.ink, 4)
        + line('M-5 17 Q0 21 5 17', p.skinD, 4);
}
const strings = p => line('M-13 74 L-15 106', p.hoodieD, 4.5) + line('M13 74 L15 104', p.hoodieD, 4.5);
const torso = (p, h = 205) => ell(0, 62, 60, 26, p.hoodieD) + shape(`M-34 58 C-62 64 -70 86 -72 118 L-66 ${h} Q0 ${h + 16} 66 ${h} L72 118 C70 86 62 64 34 58 Q0 86 -34 58Z`, p.hoodie);
const POSES = {
    // assis au bord, jambes dans le vide
    bord: p => torso(p) + line('M-26 208 L-32 252 L-34 326', p.pants, 38) + line('M26 208 L32 252 L34 326', p.pantsD, 38)
        + ell(-40, 350, 31, 17, p.shoe) + ell(40, 350, 31, 17, p.shoe) + strings(p)
        + line('M-58 100 Q-92 158 -40 198', p.hoodieD, 32) + line('M58 100 Q92 158 40 198', p.hoodieD, 32) + circ(-32, 204, 14, p.skin) + circ(32, 204, 14, p.skin),
    // assis par terre, bras autour des genoux
    genoux: p => torso(p, 212) + line('M-46 206 L-40 138 L-46 226', p.pantsD, 40) + line('M46 206 L40 138 L46 226', p.pants, 40)
        + ell(-52, 238, 32, 15, p.shoe) + ell(52, 238, 32, 15, p.shoe) + line('M-60 100 Q-84 150 -14 166', p.hoodieD, 31) + line('M60 100 Q84 150 14 166', p.hoodieD, 31) + circ(-4, 167, 14, p.skin) + circ(10, 167, 14, p.skin),
    // debout, une main tient le manche d'un parapluie
    debout: p => line('M-24 210 L-26 372', p.pants, 42) + line('M24 210 L26 372', p.pantsD, 42) + ell(-34, 392, 33, 16, p.shoe) + ell(34, 392, 33, 16, p.shoe) + torso(p, 220) + strings(p)
        + line('M-58 100 Q-84 160 -40 182', p.hoodieD, 32) + line('M58 100 Q98 142 84 112', p.hoodieD, 32) + circ(84, 100, 15, p.skin),
    // buste (près d'une fenêtre, d'un siège…)
    buste: p => torso(p, 250) + strings(p) + line('M-60 104 Q-82 180 -62 250', p.hoodieD, 32) + line('M60 104 Q82 180 62 250', p.hoodieD, 32)
};
/** Personnage posé en (x, y = milieu de la tête). amb = couleur de l'ambiance, k = force, rim = lumière sur le contour. */
function perso(pose, x, y, s, { amb = '#000000', k = 0, rim, rx = -4, ry = -3, tilt = 0 } = {}) {
    const p = Object.fromEntries(Object.entries(BASE).map(([n, c]) => [n, mix(c, amb, n === 'ink' || n === 'hair' ? k * .5 : k)]));
    const body = q => POSES[pose](q) + `<g transform="rotate(${tilt})">${head(q)}</g>`;
    const flat = rim && Object.fromEntries(Object.keys(BASE).map(n => [n, rim]));
    const a = tilt * Math.PI / 180, mx = MOUTH[0] * Math.cos(a) - MOUTH[1] * Math.sin(a), my = MOUTH[0] * Math.sin(a) + MOUTH[1] * Math.cos(a);
    perso.last = { x: +((x + mx * s) / W).toFixed(4), y: +((y + my * s) / H).toFixed(4), size: +(33 * s / W).toFixed(4) };
    return `<g transform="translate(${x} ${y}) scale(${s})">${rim ? `<g transform="translate(${rx} ${ry})">${body(flat)}</g>` : ''}${body(p)}</g>`;
}
const radio = (x, y, s, amb = '#000000', k = 0) => { const c = q => mix(q, amb, k); return `<g transform="translate(${x} ${y}) scale(${s})">` + line('M34 -58 L70 -120', c('#b9bcc4'), 4) + rect(-60, -62, 120, 62, c('#c4452f'), 10) + rect(-60, -20, 120, 20, c('#9d3323'), 8) + circ(-28, -32, 21, c('#33211f')) + circ(-28, -32, 9, c('#5a3b36')) + rect(6, -50, 42, 14, c('#f3dfb0'), 3) + circ(16, -20, 6, c('#f3dfb0')) + circ(38, -20, 6, c('#f3dfb0')) + '</g>'; };

// ---------- Morceaux de décor ----------
const stars = (n, y1, c = '#ffffff') => Array.from({ length: n }, () => circ(rr(0, W).toFixed(0), rr(0, y1).toFixed(0), rr(1.2, 3.4).toFixed(1), c, `opacity="${rr(.25, .9).toFixed(2)}"`)).join('');
function city(base, minH, maxH, col, win, dens, wMin = 90, wMax = 190) {
    let s = '', x = -20;
    while (x < W) {
        const w = rr(wMin, wMax), h = rr(minH, maxH), y = base - h; s += rect(x.toFixed(0), y.toFixed(0), (w + 2).toFixed(0), (h + 20).toFixed(0), col);
        if (rnd() > .6) s += rect((x + w * .3).toFixed(0), (y - 34).toFixed(0), 5, 34, col); else if (rnd() > .5) s += rect((x + w * .5).toFixed(0), (y - 26).toFixed(0), 40, 26, col, 4);
        if (win) for (let wy = y + 24; wy < base - 20; wy += 38) for (let wx = x + 16; wx < x + w - 24; wx += 32) if (rnd() < dens) s += rect(wx.toFixed(0), wy.toFixed(0), 14, 20, rnd() > .25 ? win[0] : win[1], 1, `opacity="${rr(.55, 1).toFixed(2)}"`);
        x += w;
    } return s;
}
const hills = (y, amp, f, n = 6, ph = 0) => { let d = `M0 ${H} L0 ${y}`; for (let i = 1; i <= n; i++) { const x0 = (i - .5) * W / n, x1 = i * W / n; d += ` Q${x0} ${y - amp * (.4 + .6 * Math.abs(Math.sin(i * 1.7 + ph)))} ${x1} ${y - amp * .3 * Math.abs(Math.sin(i * 2.3 + ph))}`; } return shape(d + ` L${W} ${H}Z`, f); };
const palm = (x, y, s, lean, c, c2) => { const tx = lean * 1, ty = -560; let l = ''; for (const [a, len] of [[-172, 250], [-150, 280], [-118, 250], [-82, 240], [-48, 260], [-18, 285], [8, 250], [30, 200], [-198, 210]]) { const r = a * Math.PI / 180, ex = Math.cos(r) * len, ey = Math.sin(r) * len * .62 + 74, mx = Math.cos(r) * len * .55, my = Math.sin(r) * len * .72 - 34; l += shape(`M${tx} ${ty} Q${tx + mx} ${ty + my} ${tx + ex} ${ty + ey} Q${tx + mx * .9} ${ty + my + 48} ${tx} ${ty}Z`, l.length % 2 ? c : c2); } return `<g transform="translate(${x} ${y}) scale(${s})">` + shape(`M-20 0 Q${lean * .15} -300 ${tx - 9} ${ty} L${tx + 9} ${ty} Q${lean * .15 + 34} -300 22 0Z`, c) + l + circ(tx - 8, ty + 14, 15, c2) + circ(tx + 14, ty + 18, 14, c2) + '</g>'; };
const shine = (cx, y0, y1, w, c, n = 14) => Array.from({ length: n }, (_, i) => { const t = i / n, y = y0 + (y1 - y0) * t, ww = w * (.35 + t * .9) * rr(.55, 1); return rect((cx - ww / 2 + rr(-26, 26)).toFixed(0), y.toFixed(0), ww.toFixed(0), (5 + t * 9).toFixed(0), c, 6, `opacity="${(.85 - t * .6).toFixed(2)}"`); }).join('');

const S = {
    toit: ['Toit de Douala la nuit', () => {
        let s = `<defs>${grad('g', [[0, '#0d1330'], [.45, '#26295c'], [.72, '#5a3f79'], [1, '#a35d7c']])}${rad('m', [[0, '#fff1cf', .55], [1, '#fff1cf', 0]])}</defs>` + rect(0, 0, W, H, 'url(#g)') + stars(110, 900) + circ(800, 560, 260, 'url(#m)') + circ(800, 560, 74, '#fdeecb') + circ(778, 545, 12, '#ecd6a4') + circ(822, 584, 17, '#ecd6a4');
        s += city(1340, 170, 420, '#3a3166', ['#f7c873', '#f39a6a'], .12) + city(1430, 120, 330, '#251f4b', ['#ffd98a', '#8fd0e6'], .26);
        s += rect(0, 1452, W, 470, '#17132f') + rect(0, 1436, W, 40, '#30295a') + rect(0, 1436, W, 7, '#574a86');
        for (let i = 0; i < 9; i++) s += rect(60 + i * 122 + (i % 2) * 30, 1540 + (i % 3) * 96, 84, 26, '#1f1a3d', 3);
        s += rect(96, 1206, 10, 230, '#120f26') + rect(196, 1206, 10, 230, '#120f26') + rect(76, 1066, 150, 156, '#1a1636', 12) + rect(76, 1066, 150, 18, '#2f2857', 8) + line('M880 1436 L880 1270 M836 1300 L924 1300 M850 1330 L910 1330', '#120f26', 8);
        return s + radio(724, 1438, 1.05, '#1b1540', .3) + perso('bord', 540, 1130, 1.5, { amb: '#251c55', k: .28, rim: '#f3cf9a', rx: 4, ry: -3 });
    }],
    plage: ['Plage de Kribi au coucher du soleil', () => {
        let s = `<defs>${grad('g', [[0, '#3c2a63'], [.35, '#a34570'], [.68, '#f0825a'], [1, '#fdc877']])}${grad('w', [[0, '#e07a5c'], [.35, '#7d4672'], [1, '#33305f']])}</defs>` + rect(0, 0, W, 1160, 'url(#g)') + circ(470, 1090, 190, '#ffe3a0');
        for (const [x, y, w] of [[80, 610, 330], [620, 520, 380], [500, 760, 250], [-60, 850, 260], [800, 860, 330]]) s += rect(x, y, w, 20, '#f6a07a', 10, 'opacity=".45"') + rect(x + 50, y + 28, w * .6, 14, '#f6a07a', 7, 'opacity=".35"');
        s += rect(0, 1130, W, 420, 'url(#w)') + shine(470, 1140, 1440, 300, '#ffd993') + shape('M700 1130 Q810 1086 930 1104 Q1010 1080 1080 1096 L1080 1132 L700 1132Z', '#5d3560');
        s += shape(`M0 1500 Q260 1440 560 1486 T1080 1450 L1080 ${H} L0 ${H}Z`, '#f3d3a8', 'opacity=".55"') + shape(`M0 1522 Q260 1462 560 1508 T1080 1472 L1080 ${H} L0 ${H}Z`, '#c98a66') + shape(`M0 1680 Q340 1610 700 1680 T1080 1650 L1080 ${H} L0 ${H}Z`, '#a96a55');
        s += palm(930, 1740, 1.5, -150, '#33203f', '#4a2b50') + ell(480, 1692, 190, 22, '#6d4048', 'opacity=".5"');
        return s + radio(724, 1690, 1.05, '#5b2a4a', .22) + perso('genoux', 480, 1326, 1.5, { amb: '#6a2f52', k: .2, rim: '#ffd893', ry: -4, rx: 1 });
    }],
    pluie: ['Sous la pluie, lampadaire', () => {
        let s = `<defs>${grad('g', [[0, '#081c22'], [.6, '#123a40'], [1, '#1c5552']])}${grad('c', [[0, '#ffe6a3', .5], [1, '#ffe6a3', .04]])}</defs>` + rect(0, 0, W, H, 'url(#g)');
        s += city(1420, 260, 640, '#0d2b31', ['#d9b86a', '#5fa39a'], .06, 130, 230) + rect(0, 1410, W, 510, '#0a2226') + rect(0, 1410, W, 12, '#1d4a4a');
        s += shape('M770 700 L250 1700 L1000 1700 L810 700Z', 'url(#c)') + rect(884, 690, 18, 1010, '#04100f') + line('M893 700 Q893 640 830 640 L800 640', '#04100f', 16) + shape('M744 690 Q790 622 836 690Z', '#04100f') + ell(790, 692, 40, 10, '#fff0c2') + rect(866, 1680, 54, 26, '#04100f', 4);
        s += ell(540, 1712, 330, 30, '#e9cd86', 'opacity=".28"') + ell(300, 1812, 200, 18, '#3b7a75', 'opacity=".5"') + ell(850, 1850, 170, 15, '#3b7a75', 'opacity=".4"');
        s += line('M686 1240 L686 860', '#0a1518', 9) + perso('debout', 560, 1130, 1.45, { amb: '#0f3a3d', k: .26, rim: '#ffe2a0', rx: 4, ry: -2 });
        s += shape('M330 936 Q400 640 686 620 Q972 640 1042 936 Q990 890 924 936 Q862 886 800 936 Q742 886 686 936 Q628 886 570 936 Q508 886 448 936 Q386 890 330 936Z', '#b8402f') + shape('M686 620 Q560 740 570 936 Q628 886 686 936Z', '#d2573c') + shape('M686 620 Q900 700 924 936 Q990 890 1042 936 Q972 640 686 620Z', '#8f2e25') + line('M686 620 L686 592', '#0a1518', 9);
        for (let i = 0; i < 150; i++) { const x = rr(-40, W), y = rr(0, 1760), l = rr(26, 70); s += line(`M${x.toFixed(0)} ${y.toFixed(0)} l${(-l * .16).toFixed(0)} ${l.toFixed(0)}`, '#bfe3dd', 2.4, `opacity="${rr(.14, .5).toFixed(2)}"`); }
        return s;
    }],
    bus: ['Dernier bus, côté fenêtre', () => {
        let s = `<defs>${grad('g', [[0, '#141a35'], [.6, '#2f2d5e'], [1, '#6d3f6d']])}${grad('gl', [[0, '#ffffff', .16], [1, '#ffffff', 0]], 'x1="0" y1="0" x2="1" y2="1"')}<clipPath id="k"><rect x="90" y="470" width="900" height="850" rx="70"/></clipPath></defs>` + rect(0, 0, W, H, '#20262f') + rect(0, 0, W, 350, '#2a323d') + rect(0, 342, W, 10, '#3c4756');
        s += line('M0 250 L1080 250', '#8d97a5', 14) + [230, 540, 850].map(x => rect(x - 7, 250, 14, 70, '#5a6573') + `<rect x="${x - 38}" y="316" width="76" height="70" rx="20" fill="none" stroke="#d6a23a" stroke-width="13"/>`).join('');
        s += rect(70, 450, 940, 890, '#11151b', 84) + `<g clip-path="url(#k)">` + rect(90, 470, 900, 850, 'url(#g)') + city(1330, 200, 480, '#1c1b40', ['#ffcf7d', '#f28a6a'], .2);
        for (const [x, y, r, c] of [[190, 1130, 62, '#ffb45c'], [330, 1220, 44, '#ff7a5c'], [820, 1090, 70, '#ffcf7d'], [920, 1220, 46, '#6fd0d6'], [700, 1240, 36, '#ff7a5c'], [250, 960, 30, '#6fd0d6'], [880, 940, 26, '#ffb45c']]) s += circ(x, y, r, c, 'opacity=".42"') + circ(x, y, r * .7, c, 'opacity=".3"');
        for (let i = 0; i < 46; i++) { const x = rr(100, 980), y = rr(480, 1280); s += line(`M${x.toFixed(0)} ${y.toFixed(0)} l${rr(-10, -3).toFixed(0)} ${rr(14, 46).toFixed(0)}`, '#dfe8ff', 3, `opacity="${rr(.15, .5).toFixed(2)}"`); }
        s += shape('M90 470 L620 470 L300 1320 L90 1320Z', 'url(#gl)') + '</g>' + rect(0, 1500, W, 420, '#181d24');
        s += rect(190, 1120, 700, 800, '#2c5a5c', 90) + rect(230, 1160, 620, 760, '#35696a', 70) + line('M540 1180 L540 1900', '#2c5a5c', 8);
        return s + perso('buste', 540, 1180, 2.5, { amb: '#262a4e', k: .2, rim: '#ffc27a', rx: -3, ry: -2, tilt: -7 }) + rect(0, 1790, W, 130, '#12161b') + rect(0, 1790, W, 10, '#2b333e');
    }],
    mont: ['Mont Cameroun à l’aube', () => {
        let s = `<defs>${grad('g', [[0, '#7fa9b8'], [.4, '#c5d3c4'], [.68, '#f5d8ae'], [1, '#f6c08f']])}${grad('f', [[0, '#fbe9cf', 0], [.5, '#fbe9cf', .75], [1, '#fbe9cf', 0]])}</defs>` + rect(0, 0, W, H, 'url(#g)') + circ(270, 900, 92, '#fff4d8');
        s += shape(`M-40 1180 Q240 1010 430 850 Q560 740 690 760 Q820 800 930 950 Q1010 1060 1120 1120 L1120 ${H} L-40 ${H}Z`, '#8ea7a6') + rect(0, 1010, W, 190, 'url(#f)');
        s += hills(1240, 130, '#6d8d84', 5, 1) + rect(0, 1160, W, 170, 'url(#f)') + hills(1360, 110, '#4a7065', 6, 2.4) + hills(1480, 90, '#33564b', 4, .7) + `<path d="M0 1610 Q400 1500 1080 1580 L1080 ${H} L0 ${H}Z" fill="#23423a"/>`;
        for (let i = 0; i < 120; i++) { const x = rr(0, W), y = rr(1590, 1900), h = rr(18, 52); s += line(`M${x.toFixed(0)} ${y.toFixed(0)} q${rr(-6, 6).toFixed(0)} ${(-h * .6).toFixed(0)} ${rr(-14, 14).toFixed(0)} ${(-h).toFixed(0)}`, rnd() > .5 ? '#3a6254' : '#1b352e', 5); }
        for (let i = 0; i < 26; i++) s += circ(rr(20, 1060).toFixed(0), rr(1650, 1890).toFixed(0), rr(4, 8).toFixed(1), rnd() > .5 ? '#f3c14b' : '#f2efe3');
        s += line('M212 1610 Q206 1460 226 1330', '#1b2f2a', 22) + line('M222 1420 Q270 1370 300 1330 M220 1450 Q170 1400 150 1360', '#1b2f2a', 12) + [[226, 1270, 120, 62], [330, 1310, 86, 44], [130, 1330, 92, 46], [240, 1200, 84, 46]].map(e => ell(...e, '#27483e')).join('');
        s += shape('M520 1700 Q540 1560 660 1540 Q800 1520 870 1590 Q930 1650 930 1716 Q720 1760 520 1700Z', '#4b5450') + shape('M560 1590 Q600 1550 680 1540 Q800 1524 866 1588 Q740 1570 560 1590Z', '#6b746c');
        return s + radio(850, 1596, .72, '#33564b', .15) + perso('bord', 710, 1262, 1.35, { amb: '#6d8d84', k: .12, rim: '#fff0cf', rx: -4 });
    }],
    chambre: ['Chambre, lumière bleue', () => {
        let s = `<defs>${grad('g', [[0, '#17233f'], [1, '#22335a']])}${grad('n', [[0, '#2f5688'], [1, '#78a3bd']])}${grad('l', [[0, '#a8d3e8', .3], [1, '#a8d3e8', 0]])}<clipPath id="k"><rect x="330" y="520" width="600" height="640"/></clipPath></defs>` + rect(0, 0, W, H, 'url(#g)');
        s += rect(300, 490, 660, 700, '#101a30', 8) + `<g clip-path="url(#k)">` + rect(330, 520, 600, 640, 'url(#n)') + city(1170, 120, 330, '#2b4a72', ['#ffd58a', '#ffd58a'], .13);
        for (let i = 0; i < 60; i++) s += line(`M${rr(330, 930).toFixed(0)} ${rr(520, 1130).toFixed(0)} l-4 ${rr(18, 50).toFixed(0)}`, '#d9ecf5', 2.6, `opacity="${rr(.2, .6).toFixed(2)}"`);
        s += '</g>' + rect(622, 520, 16, 640, '#101a30') + rect(330, 800, 600, 14, '#101a30') + rect(282, 1180, 696, 26, '#0d1528', 4);
        s += shape('M250 440 Q300 800 262 1240 L170 1240 Q210 800 180 440Z', '#31456f') + shape('M1010 440 Q960 800 1000 1240 L1090 1240 L1090 440Z', '#31456f') + rect(130, 424, 950, 18, '#0d1528', 9);
        s += shape('M330 1200 L930 1200 L1080 1920 L120 1920Z', 'url(#l)') + rect(0, 1720, W, 200, '#0f1830');
        s += rect(40, 700, 96, 130, '#0d1528', 4) + rect(52, 712, 72, 106, '#c4452f', 2) + circ(88, 765, 24, '#f3dfb0');
        s += rect(60, 1490, 960, 250, '#2c3f69', 40) + rect(60, 1450, 960, 120, '#5a77a4', 46) + shape('M60 1510 Q300 1470 560 1512 T1020 1500 L1020 1620 Q760 1650 540 1610 T60 1640Z', '#48639a') + rect(96, 1388, 250, 106, '#d6e2ec', 44) + rect(96, 1430, 250, 64, '#b4c8da', 32) + rect(90, 1730, 40, 90, '#0a1122') + rect(950, 1730, 40, 90, '#0a1122');
        return s + radio(860, 1470, .95, '#22335a', .3) + perso('bord', 600, 1166, 1.5, { amb: '#22406e', k: .3, rim: '#b9dff0', rx: 1, ry: -5, tilt: 5 });
    }],
    pirogue: ['Pirogue sur le Wouri', () => {
        let s = `<defs>${grad('g', [[0, '#071a2b'], [.6, '#124056'], [1, '#2f7480']])}${grad('w', [[0, '#2a6b78'], [.4, '#114055'], [1, '#061624']])}${rad('m', [[0, '#e9f6ea', .4], [1, '#e9f6ea', 0]])}</defs>` + rect(0, 0, W, 1060, 'url(#g)') + stars(130, 860) + circ(540, 720, 340, 'url(#m)') + circ(540, 720, 128, '#eef3dc') + circ(500, 690, 22, '#d6dfc6') + circ(580, 760, 32, '#d6dfc6') + circ(588, 668, 13, '#d6dfc6');
        s += shape('M0 1060 L0 1000 Q120 940 240 990 Q330 950 420 1010 Q520 1000 620 1030 Q760 970 880 1000 Q980 950 1080 985 L1080 1062Z', '#0a2734') + palm(130, 1050, .42, -60, '#0a2734', '#0a2734') + palm(940, 1050, .5, 70, '#0a2734', '#0a2734');
        s += rect(0, 1056, W, 870, 'url(#w)') + shine(540, 1070, 1880, 330, '#d9ecd2', 24);
        for (let i = 0; i < 34; i++) { const y = rr(1090, 1900); s += rect(rr(-40, 1000).toFixed(0), y.toFixed(0), (rr(60, 180) * (y - 900) / 600).toFixed(0), 5, '#5fa6a8', 3, `opacity="${rr(.12, .35).toFixed(2)}"`); }
        s += ell(540, 1690, 460, 40, '#04101a', 'opacity=".6"');
        const p = perso('genoux', 540, 1276, 1.42, { amb: '#0f3a4c', k: .28, rim: '#e6f3dc', rx: 0, ry: -5 });
        return s + p + radio(800, 1580, .95, '#0f3a4c', .3) + shape('M60 1530 Q180 1590 540 1592 Q900 1590 1020 1530 Q960 1690 800 1700 L280 1700 Q120 1690 60 1530Z', '#4a2a22') + shape('M60 1530 Q180 1590 540 1592 Q900 1590 1020 1530 Q1010 1560 996 1584 Q860 1626 540 1628 Q220 1626 84 1584 Q70 1560 60 1530Z', '#74432f') + line('M210 1650 Q540 1676 870 1650', '#d6a23a', 9) + line('M880 1500 L1010 1240', '#5b3528', 12) + ell(866, 1536, 20, 44, '#5b3528', 'transform="rotate(27 866 1536)"');
    }],
    but: ['Terrain vide, fin de match', () => {
        let s = `<defs>${grad('g', [[0, '#25345f'], [.4, '#6a5a8f'], [.72, '#d9808a'], [1, '#f7bd8c']])}${grad('t', [[0, '#5d6a3f'], [1, '#2b3a2b']])}</defs>` + rect(0, 0, W, 1300, 'url(#g)');
        for (const [x, y, w] of [[-60, 640, 420], [560, 560, 460], [300, 800, 300], [760, 900, 360]]) s += rect(x, y, w, 26, '#e9a0a0', 13, 'opacity=".35"') + rect(x + 70, y + 36, w * .55, 18, '#e9a0a0', 9, 'opacity=".28"');
        s += city(1290, 60, 190, '#4b3f6c', ['#ffd58a', '#ffd58a'], .1, 100, 200) + shape('M0 1292 L0 1220 Q80 1170 170 1216 Q250 1166 330 1226 Q420 1190 500 1240 Q620 1196 700 1236 Q800 1180 890 1226 Q980 1176 1080 1216 L1080 1292Z', '#34325a');
        s += rect(0, 1280, W, 640, 'url(#t)') + shape('M0 1500 L1080 1420 L1080 1500 L0 1590Z', '#a07a50', 'opacity=".45"') + shape('M0 1720 L1080 1640 L1080 1760 L0 1850Z', '#a07a50', 'opacity=".35"');
        let net = ''; for (let i = 0; i <= 18; i++) net += line(`M${150 + i * 43} 950 L${200 + i * 37.7} 1500`, '#f4e9dc', 2.4, 'opacity=".38"'); for (let i = 0; i <= 12; i++) net += line(`M${150 + i * 4} ${950 + i * 45} L${930 - i * 4} ${950 + i * 45}`, '#f4e9dc', 2.4, 'opacity=".38"');
        s += net + line('M150 1560 L150 944 L930 944 L930 1560', '#f7f1e6', 20) + ell(540, 1628, 230, 22, '#1d2a20', 'opacity=".55"');
        const ball = `<g transform="translate(300 1592)">` + circ(0, 0, 44, '#f4efe4') + shape('M-14 -12 L0 -22 L14 -12 L9 6 L-9 6Z', '#2a2530') + line('M0 -22 L0 -43 M14 -12 L38 -20 M9 6 L24 34 M-9 6 L-24 34 M-14 -12 L-38 -20', '#2a2530', 4) + '</g>';
        return s + ball + radio(770, 1622, 1, '#4b3f4c', .2) + perso('genoux', 540, 1262, 1.5, { amb: '#5a4168', k: .2, rim: '#ffd2a0', rx: 0, ry: -5 });
    }],
    cinema: ['Salle de cinéma vide', () => {
        let s = `<defs>${grad('g', [[0, '#120a12'], [1, '#2b1019']])}${grad('b', [[0, '#cfe3ff', .62], [1, '#cfe3ff', 0]])}</defs>` + rect(0, 0, W, H, 'url(#g)') + rect(0, 0, 130, H, '#1b0d15') + rect(950, 0, 130, H, '#1b0d15');
        for (const x of [40, 1012]) for (const y of [620, 980]) s += shape(`M${x - 6} ${y} L${x + 34} ${y} L${x + 44} ${y - 90} L${x - 16} ${y - 90}Z`, '#f0b45a', 'opacity=".75"') + rect(x - 8, y, 44, 12, '#6b3a22');
        s += rect(400, 470, 280, 120, '#0a0509', 8) + rect(500, 500, 80, 50, '#e8f1ff', 6) + shape('M505 520 L-260 1920 L1340 1920 L575 520Z', 'url(#b)', 'opacity=".5"');
        const row = (y, k, c, d, e) => { let r = ''; const w = 178 * k; for (let x = 540 - w * 4.5; x < W + w; x += w) r += rect((x + 6 * k).toFixed(0), y, (w - 12 * k).toFixed(0), (250 * k).toFixed(0), c, 40 * k) + rect((x + 22 * k).toFixed(0), y + 20 * k, (w - 44 * k).toFixed(0), (170 * k).toFixed(0), d, 28 * k); return r + rect(0, y + 190 * k, W, 200 * k, e); };
        s += row(840, .62, '#4d1722', '#5e1d2a', '#2a0d15') + row(980, .78, '#641c29', '#7a2433', '#340f19') + row(1160, 1, '#7d2331', '#962d3d', '#43131e');
        s += perso('buste', 540, 1210, 1.72, { amb: '#4a2238', k: .2, rim: '#d7e6ff', rx: 0, ry: -5 });
        return s + row(1430, 1.42, '#4a1520', '#581a27', '#240a12') + rect(0, 1760, W, 160, '#16070c');
    }],
    kiosque: ['Le kiosque encore ouvert', () => {
        let s = `<defs>${grad('g', [[0, '#0c1424'], [1, '#1d2b45']])}${grad('i', [[0, '#ffd989'], [1, '#e8954a']])}${rad('h', [[0, '#ffc873', .5], [1, '#ffc873', 0]])}</defs>` + rect(0, 0, W, H, 'url(#g)') + stars(70, 700) + city(1500, 330, 700, '#131d33', ['#c99a55', '#5d86a8'], .05, 140, 240) + rect(0, 1500, W, 420, '#0d1524');
        s += ell(540, 1240, 640, 520, 'url(#h)') + rect(190, 900, 700, 800, '#1f6f6a') + rect(190, 900, 700, 800, '#17524f', 0, 'opacity=".0"') + rect(240, 1010, 600, 400, 'url(#i)');
        for (const y of [1050, 1140]) { s += rect(250, y + 52, 580, 9, '#8a4a22'); for (let i = 0; i < 15; i++) { const h = rr(24, 46); s += rect(262 + i * 38, (y + 52 - h).toFixed(0), 25, h.toFixed(0), ['#c4452f', '#f3efe2', '#2f7a8a', '#d6a23a', '#6b8f4e'][i % 5], 4); } }
        s += line('M540 1010 L540 1040', '#5a2f18', 5);
        s += perso('buste', 540, 1236, 1.3, { amb: '#7a4320', k: .1, rim: '#fff0c0', rx: 0, ry: -4 });
        s += rect(170, 1400, 740, 40, '#d6a23a', 4) + rect(170, 1440, 740, 14, '#8f6a20') + rect(190, 1454, 700, 246, '#1b615d'); for (let i = 1; i < 10; i++) s += rect(190 + i * 70, 1454, 4, 246, '#154f4c');
        s += radio(770, 1400, .95, '#7a4320', .08) + rect(300, 1352, 34, 48, '#c4452f', 5) + rect(344, 1340, 30, 60, '#6b8f4e', 5);
        for (let i = 0; i < 8; i++) s += shape(`M${150 + i * 97.5} 850 L${247.5 + i * 97.5} 850 L${247.5 + i * 97.5} 960 Q${198.7 + i * 97.5} 1010 ${150 + i * 97.5} 960Z`, i % 2 ? '#f3efe2' : '#c4452f'); s += rect(150, 836, 780, 22, '#8f2e25', 4);
        s += shape('M190 1700 L890 1700 L1040 1920 L40 1920Z', '#ffc873', 'opacity=".13"') + rect(150, 1690, 780, 22, '#0a1f1f', 3) + rect(80, 1590, 130, 14, '#b9bcc4', 4) + rect(94, 1604, 10, 110, '#7c8492') + rect(186, 1604, 10, 110, '#7c8492');
        return s;
    }]
};
const br = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' }), pg = await br.newPage();
await pg.setViewport({ width: W, height: H });
const list = [], preview = process.argv[2];
for (const [k, [name, draw]] of Object.entries(S)) {
    seed = 7 + k.length * 131 + k.charCodeAt(0); perso.last = null;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${draw()}</svg>`;
    await pg.setContent(`<body style="margin:0;background:#000">${svg}</body>`);
    fs.writeFileSync(path.join(out, k + '.webp'), await pg.screenshot({ type: 'webp', quality: 90 }));
    list.push({ id: 'decor' + k, file: k + '.webp', name, mouth: perso.last });
}
fs.writeFileSync(path.join(out, 'source', 'bouches.json'), JSON.stringify(list, null, 1));
if (preview) {
    await pg.setViewport({ width: 1500, height: 1090 });
    await pg.setContent(`<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:8px">${list.map(l => `<img style="width:100%;display:block" src="data:image/webp;base64,${fs.readFileSync(path.join(out, l.file)).toString('base64')}">`).join('')}</body>`);
    await new Promise(r => setTimeout(r, 500)); await pg.screenshot({ path: path.join(preview, 'planche.png') });
}
await br.close(); console.log(list.map(l => l.file + ' ' + Math.round(fs.statSync(path.join(out, l.file)).size / 1024) + ' Ko ' + JSON.stringify(l.mouth)).join('\n'));
