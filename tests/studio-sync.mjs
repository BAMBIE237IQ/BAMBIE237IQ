// Studio : un fichier passe du PC au téléphone. Faux compte, fausse base, stockage local. node tests/studio-sync.mjs [dossier captures]
// Il faut l'app sur http://localhost:5192
import { createRequire } from 'module'; import http from 'http'; import crypto from 'crypto'; import { spawn } from 'child_process'; import path from 'path'; import { fileURLToPath } from 'url'; import os from 'os'; import fs from 'fs';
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
    // Le PC a déjà des fichiers d'avant la synchro : une image de 9 Mo environ et un son de 25 Mo (2 morceaux)
    const made = await pc.evaluate(async () => {
        const c = document.createElement('canvas'); c.width = 2400; c.height = 3200; const x = c.getContext('2d'), d = x.createImageData(2400, 3200);
        for (let i = 0; i < d.data.length; i += 4) { const y = i / 9600 / 3200; d.data[i] = 200 * (1 - y) + Math.random() * 25; d.data[i + 1] = 40 + Math.random() * 25; d.data[i + 2] = 60 * y + Math.random() * 25; d.data[i + 3] = 255; }
        x.putImageData(d, 0, 0); const img = await new Promise(r => c.toBlob(r, 'image/png'));
        const n = 25 * 1024 * 1024, a = new DataView(new ArrayBuffer(n)), S4 = (o, s) => [...s].forEach((ch, i) => a.setUint8(o + i, ch.charCodeAt()));
        S4(0, 'RIFF'); a.setUint32(4, n - 8, true); S4(8, 'WAVEfmt '); a.setUint32(16, 16, true); a.setUint16(20, 1, true); a.setUint16(22, 1, true); a.setUint32(24, 48000, true); a.setUint32(28, 96000, true); a.setUint16(32, 2, true); a.setUint16(34, 16, true); S4(36, 'data'); a.setUint32(40, n - 44, true);
        for (let i = 44; i < n - 1; i += 2) a.setInt16(i, Math.sin(i / 50) * 9000, true);
        const I = await stAddMedia(new File([img], 'Coucher de soleil.png', { type: 'image/png' }), 'image'), M = await stAddMedia(new File([a.buffer], 'Musique longue.wav', { type: 'audio/wav' }), 'music');
        return { I, M, img: img.size };
    });
    await pc.evaluate(() => attachStudioSync()); await tel.evaluate(() => { attachStudioSync(); }); push();
    const until = async (p, f, a, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, a)) return Date.now() - t; await wait(200); } return 0; };
    check('le PC envoie seul ses anciens fichiers', await until(pc, ({ I, M }) => !!((ST.files || {})[I] && (ST.files || {})[M]), made));
    check('le téléphone ne télécharge rien avant l’ouverture du Studio', await tel.evaluate(() => !Object.keys(ST_MEDIA).length));
    await tel.evaluate(() => { switchView('studio'); stTab = 'images'; renderStudio(); });
    check('le téléphone reçoit tout', await until(tel, ({ I, M }) => !!(stBlobs[I] && stBlobs[M]), made));
    const got = await tel.evaluate(async ({ I, M }) => { const im = await createImageBitmap(stBlobs[I]); const b = await stBuf(M); return { img: stBlobs[I].size, w: im.width, h: im.height, son: stBlobs[M].size, dur: Math.round(b.duration) }; }, made);
    check('image allégée, son identique', got.img < made.img && got.h === 2160 && got.son === 25 * 1024 * 1024, JSON.stringify({ avant: made.img, ...got }));
    await wait(700); if (process.argv[2]) await tel.screenshot({ path: path.join(process.argv[2], 'studio-tel.png') });
    // Dans l'autre sens, Studio ouvert des deux côtés
    await pc.evaluate(() => { switchView('studio'); stTab = 'images'; renderStudio(); });
    const T = await tel.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 300; c.getContext('2d').fillRect(0, 0, 200, 200); return stAddMedia(new File([await new Promise(r => c.toBlob(r))], 'Du téléphone.png', { type: 'image/png' }), 'image'); });
    check('téléphone → PC en direct', await until(pc, id => !!stBlobs[id] && !!document.querySelector('.st-grid img'), T), 'ms');
    await tel.evaluate(id => stRename(id, 'Nouveau nom'), T);
    check('nouveau nom partout', await until(pc, id => ST_MEDIA[id].name === 'Nouveau nom', T));
    pc.on('dialog', d => d.accept()); await pc.evaluate(id => stDelMedia(id), made.I);
    check('supprimé partout', await until(tel, id => !ST_MEDIA[id], made.I)); await wait(1500);
    check('et ne revient pas', await tel.evaluate(id => !ST_MEDIA[id] && !!ST.files[id].del, made.I) && await st(token(), 'GET', `/f/${made.I}/0`) === 404);
    // Coupure réseau pendant un envoi : nouvel essai tout seul
    await tel.evaluate(() => { const f = window.fetch; let n = 0; window.fetch = (u, o) => String(u).includes('/f/') && n++ < 1 ? Promise.reject(new Error('coupure')) : f(u, o); });
    const R = await tel.evaluate(async () => stAddMedia(new File([new Uint8Array(5000)], 'x.png', { type: 'image/png' }), 'image'));
    check('reprise après une coupure', await until(pc, id => !!stBlobs[id], R), 'ms');
    check('pas de débordement à 390 px', await tel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // Reels Vault : collage de plusieurs lignes dans la case
    const v = await tel.evaluate(() => { switchView('vault'); const i = document.getElementById('vaultInput'); i.focus(); document.execCommand('insertText', false, 'https://vm.tiktok.com/ZMa/\nhttps://www.instagram.com/reel/C1x/?igsh=Mz==\nhttps://youtu.be/dQw4w9WgXcQ'); vaultPreviewInput(); return { v: i.value, n: vaultParse(i.value).length }; });
    check('vault : 3 liens collés d’un coup', v.n === 3, v.v); await wait(300);
    if (process.argv[2]) await tel.screenshot({ path: path.join(process.argv[2], 'vault-tel.png') });
} catch (e) { check('test', false, e.stack + '\n' + log.slice(-800)); }
if (br) await br.close();
spawn('taskkill', ['/pid', String(w.pid), '/t', '/f']).on('exit', () => { try { fs.rmSync(store, { recursive: true, force: true }); } catch (e) {} process.exit(bad ? 1 : 0); });
