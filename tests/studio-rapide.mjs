// Studio : décors, vidéo « une image et un son », export réel, téléchargement, deux appareils. node tests/studio-rapide.mjs <dossier de sortie>
// Il faut l'app sur http://localhost:5192
import { createRequire } from 'module'; import http from 'http'; import crypto from 'crypto'; import { spawn, spawnSync, execFileSync } from 'child_process'; import path from 'path'; import { fileURLToPath } from 'url'; import os from 'os'; import fs from 'fs';
const here = path.dirname(fileURLToPath(import.meta.url)), puppeteer = createRequire(import.meta.url)('../../showreel/node_modules/puppeteer-core');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jw = { ...publicKey.export({ format: 'jwk' }), kid: 'test' }, b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (o = {}, key = privateKey) => { const s = b({ alg: 'RS256', kid: 'test' }) + '.' + b({ aud: 'demo', iss: 'https://securetoken.google.com/demo', exp: Date.now() / 1000 + 900 | 0, email: 'test@example.com', email_verified: true, ...o }); return s + '.' + crypto.sign('sha256', Buffer.from(s), key).toString('base64url'); };
http.createServer((q, r) => r.end(JSON.stringify({ keys: [jw] }))).listen(8798);
const store = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-'));
const w = spawn(process.execPath, [path.join(here, '../../tools/wrangler4/node_modules/wrangler/bin/wrangler.js'), 'dev', '--port', '8799', '--persist-to', store, '--var', 'JWKS_URL:http://127.0.0.1:8798/', '--var', 'PROJECT:demo', '--var', 'OWNER_EMAIL:test@example.com'], { cwd: path.join(here, '../studio-media'), stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; w.stdout.on('data', d => log += d); w.stderr.on('data', d => log += d);
const wait = ms => new Promise(r => setTimeout(r, ms)), L = 'http://127.0.0.1:8799';
let bad = 0; const check = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'OK    ' : 'ERREUR', n, x ?? ''); };
let br;
try {
    for (let i = 0; i < 60; i++) { try { await fetch(L); break; } catch (e) { await wait(500); } }
    const st = async (t, m = 'GET', p = '/f/abcdef1/0') => (await fetch(L + p, { method: m, headers: t ? { Authorization: 'Bearer ' + t } : {} })).status;
    const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    const r = [await st(), await st(token({}, other)), await st(token({ email: 'x@y.z' })), await st(token({ email_verified: false })), await st(token({ exp: 1 })), await st(token({ aud: 'z' })), await st(token())];
    check('accès : tout refusé sauf le bon compte', r.join() === '401,401,401,401,401,401,404', r.join());
    br = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
    let db = {}; const pages = [];
    const push = () => pages.forEach(p => p.evaluate(v => window.__cb && window.__cb({ val: () => v }), db).catch(() => {}));
    const device = async (width, height) => {
        const p = await (await br.createBrowserContext()).newPage(); await p.setViewport({ width, height }); p.on('pageerror', e => check('erreur page', false, e.message));
        await p.evaluateOnNewDocument(l => { const f = window.fetch; window.fetch = (u, o) => f(typeof u === 'string' ? u.replace(/^https:\/\/handy-studio-media[^/]+/, l) : u, o); }, L);
        await p.exposeFunction('__set', (pth, v) => { const k = pth.split('/').slice(1); let o = db; k.slice(0, -1).forEach(x => o = o[x] ??= {}); if (v === null) delete o[k.at(-1)]; else o[k.at(-1)] = v; push(); });
        await p.goto('http://localhost:5192/', { waitUntil: 'load', timeout: 45000 }); await wait(1500);
        await p.evaluate(t => {
            firebase.auth = () => ({ currentUser: { getIdToken: async () => t } });
            firebase.database = () => ({ ref: x => ({ set: async v => __set(x, v ?? null), on: (e, cb) => { window.__cb = cb; }, off() {} }) });
            [...document.querySelectorAll('body *')].filter(e => /Compte et sécurité/.test(e.textContent) && getComputedStyle(e).position === 'fixed').forEach(e => e.remove());
        }, token());
        pages.push(p); return p;
    };
    const pc = await device(1366, 800), tel = await device(390, 844);
    const until = async (p, f, a, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, a)) return Date.now() - t; await wait(200); } return 0; };
    const dir = process.argv[2] || os.tmpdir(), shot = (p, n) => p.screenshot({ path: path.join(dir, n + '.png') });
    for (const p of [pc, tel]) await p.evaluate(() => { attachStudioSync(); switchView('studio'); stTab = 'images'; renderStudio(); }); push(); await wait(800);
    // Décors
    check('bouton des décors visible', await tel.evaluate(() => /10/.test((document.querySelector('#studioView #stPackBtn') || {}).textContent)));
    await tel.click('#studioView #stPackBtn');
    check('10 décors sur le téléphone', await until(tel, () => stMediaList('image').length === 10));
    check('ils arrivent sur le PC', await until(pc, () => stMediaList('image').length === 10)); await wait(600);
    await pc.evaluate(() => stAddPack()); await wait(800);
    check('ajoutés deux fois : pas de doublon', await pc.evaluate(() => stMediaList('image').length === 10 && !document.querySelector('#studioView #stPackBtn')));
    await shot(tel, 'images-tel'); await shot(pc, 'images-pc');
    pc.on('dialog', d => d.accept()); await pc.evaluate(() => stDelMedia('decorbus'));
    check('supprimé partout', await until(tel, () => !ST_MEDIA.decorbus)); await wait(1200);
    await tel.evaluate(() => renderStudio()); await tel.click('#studioView #stPackBtn');
    check('remis : revient partout et reste', await until(pc, () => !!ST_MEDIA.decorbus) && (await wait(2500), await tel.evaluate(() => !!ST_MEDIA.decorbus && !ST.files.decorbus.del)));
    // Son d'essai : 9 s, une note qui s'allume et s'éteint chaque seconde
    await tel.evaluate(async () => {
        const sr = 44100, n = sr * 9, d = new DataView(new ArrayBuffer(44 + n * 2)), T = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt()));
        T(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); T(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); T(36, 'data'); d.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.sin(i / sr * 440 * 6.283) * (Math.floor(i / sr) % 2 ? 300 : 20000), true);
        await stAddMedia(new File([d.buffer], 'Son d’essai.wav', { type: 'audio/wav' }), 'music');
    });
    // Parcours au doigt : image -> vidéo -> son -> créer
    await tel.evaluate(() => renderStudio()); await tel.evaluate(() => document.querySelector('[aria-label="Ouvrir Plage de Kribi au coucher du soleil"]').click()); await wait(300); await shot(tel, 'fiche-tel');
    await tel.click('#stImage .btn-primary'); await wait(300);
    check('image déjà choisie', await tel.evaluate(() => stQ.img === 'decorplage' && !document.querySelector('.st-qgo').disabled));
    await tel.evaluate(() => [...document.querySelectorAll('.st-qrow input')].at(-1).click()); await tel.type('#stQText', 'Rentre quand tu veux'); await wait(300);
    await shot(tel, 'rapide-tel'); check('fenêtre sans débordement', await tel.evaluate(() => { const b = document.querySelector('#stQuick .st-picker-box'); return b.scrollWidth <= b.clientWidth && document.documentElement.scrollWidth <= innerWidth; }));
    await tel.evaluate(() => document.querySelector('.st-qgo').click()); await wait(1200);
    const made = await tel.evaluate(() => { const P = stP(); return { d: P.scenes[0].dur, m: P.scenes[0].mouth, mus: !!P.music.id, t: P.subs[0].text, sing: P.mouthStyle.music }; });
    check('projet prêt (durée ramenée à celle du son)', made.d === 9 && made.m.on && made.mus && made.sing && made.t === 'Rentre quand tu veux', JSON.stringify(made));
    // La bouche reste sur le visage pendant le zoom, et suit le son
    const lv = await tel.evaluate(async () => { const P = stP(); await stPrepare(P); return [2.5, 3.5, 4.5, 5.5].map(t => +stVoiceLevel(P, t).toFixed(2)); });
    check('bouche ouverte quand ça sonne, fermée sinon', lv[0] > .6 && lv[1] < .12 && lv[2] > .6 && lv[3] < .12, lv.join());
    for (const t of [.6, 8]) fs.writeFileSync(path.join(dir, `bouche-${t}.png`), Buffer.from(await tel.evaluate(t => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; stDrawFrame(c.getContext('2d'), stP(), t, 1080, 1920); return c.toDataURL('image/png').split(',')[1]; }, t), 'base64'));
    await shot(tel, 'editeur-tel');
    // Export réel, avec puis sans musique
    const exp = async (p, name) => { await p.bringToFront(); await wait(500); await p.evaluate(() => { stExport(); }); await until(p, () => !!document.querySelector('.st-export video'), null, 60000); const [b64, ext] = await p.evaluate(async () => { const b = await (await fetch(document.querySelector('.st-export video').src)).blob(), u = new Uint8Array(await b.arrayBuffer()); const r = [stB64(u), b.type.split('/')[1]]; document.getElementById('stExpClose').click(); return r; }); const f = path.join(dir, name + '.' + ext); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f; };
    const probe = f => execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_name,width,height,nb_read_packets,duration', '-of', 'compact=p=0:nk=1', f]).toString().trim().replace(/\s+/g, ' ');
    const loud = f => +(/max_volume: (-?[\d.]+)/.exec(spawnSync('ffmpeg', ['-i', f, '-af', 'volumedetect', '-vn', '-f', 'null', '-']).stderr.toString()) || [])[1];
    const e1 = await exp(tel, 'export-son'), p1 = probe(e1); check('export : 1080x1920, 270 images, 9 s, avec le son', /h264\|1080\|1920\|9\.0+\|270/.test(p1) && /aac/.test(p1) && loud(e1) > -10, p1 + ' ' + loud(e1) + ' dB');
    await tel.evaluate(() => { stP().noMusic = true; }); const e2 = await exp(tel, 'export-sans-son'), p2 = probe(e2);
    check('export sans la musique : mêmes images, silence', /h264\|1080\|1920\|9\.0+\|270/.test(p2) && !(loud(e2) > -80), p2 + ' ' + loud(e2) + ' dB');
    // Téléchargement
    const dl = await tel.evaluate(async () => { const a = await stFileFor('decorplage'), b = await stFileFor(stMediaList('music')[0].id); return [a.name, a.type, a.size > 50000, b.name].join(' | '); });
    check('téléchargement image (PNG) et son', /soleil\.png \| image\/png \| true \| Son d’essai\.wav/.test(dl), dl);
    // PC, et petit téléphone
    await pc.evaluate(() => { stOpenId = null; stTab = 'projects'; renderStudio(); }); await wait(500); await shot(pc, 'projets-pc'); await pc.evaluate(() => stQuick()); await wait(400); await shot(pc, 'rapide-pc');
    await tel.setViewport({ width: 360, height: 740 }); await tel.evaluate(() => { stClose(); stTab = 'music'; renderStudio(); }); await wait(500); await shot(tel, 'sons-360'); await tel.evaluate(() => stQuick({ img: 'decortoit' })); await wait(300); await shot(tel, 'rapide-360');
    check('360 px sans débordement', await tel.evaluate(() => { const b = document.querySelector('#stQuick .st-picker-box'); return b.scrollWidth <= b.clientWidth && document.documentElement.scrollWidth <= innerWidth; }));
} catch (e) { check('test', false, e.stack + '\n' + log.slice(-800)); }
if (br) await br.close();
spawn('taskkill', ['/pid', String(w.pid), '/t', '/f']).on('exit', () => { try { fs.rmSync(store, { recursive: true, force: true }); } catch (e) {} process.exit(bad ? 1 : 0); });
