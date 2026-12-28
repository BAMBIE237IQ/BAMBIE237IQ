// Liens collés ensemble : node tests/liens.mjs
import fs from 'fs';
import { vaultParse as bot } from '../api/_vault.js';
const src = fs.readFileSync(new URL('../js/vault.js', import.meta.url), 'utf8').replace(/\r/g, '');
const app = new Function(src.slice(src.indexOf('function vaultParse'), src.indexOf('function vaultPickCat')) + ';return vaultParse')();
const A = 'https://vm.tiktok.com/ZMabc/', B = 'https://www.instagram.com/reel/C1x_-9/?igsh=MzRlOA==', C = 'https://youtu.be/dQw4w9WgXcQ?si=a1';
const cases = [
    [A + B + C, [[A, ''], [B, ''], [C, '']]],
    [`${A}\n${B}\n${C}`, [[A, ''], [B, ''], [C, '']]],
    [`${A} musique${B} motion design${C}`, [[A, 'musique'], [B, 'motion design'], [C, '']]],
    [`${A},${B};${C}`, [[A, ''], [B, ''], [C, '']]],
    [`${A} musique`, [[A, 'musique']]],
    [`www.tiktok.com/@a/video/123${B}`, [['https://www.tiktok.com/@a/video/123', ''], [B, '']]],
    ['HTTP://a.com/x' + 'HTTPS://b.com/y', [['HTTP://a.com/x', ''], ['HTTPS://b.com/y', '']]],
];
let bad = 0;
for (const [n, f] of [['app', app], ['telegram', bot]]) for (const [t, want] of cases) {
    const got = JSON.stringify(f(t).map(x => [x.url, x.label])), ok = got === JSON.stringify(want);
    if (!ok) { bad++; console.log('ERREUR', n, t, got); }
}
console.log(bad ? bad + ' erreur(s)' : `OK ${cases.length * 2} cas`); process.exit(bad ? 1 : 0);
