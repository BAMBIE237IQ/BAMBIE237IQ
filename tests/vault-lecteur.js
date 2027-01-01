// Reels Vault : la lecture ne s'arrête pas quand la base envoie des nouvelles, la vidéo reste en haut, Instagram sans cadre.
// node tests/vault-lecteur.js [dossier captures] [adresse]
const puppeteer = require('../../showreel/node_modules/puppeteer-core'), path = require('path'), dir = process.argv[2];
let bad = 0; const check = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'OK    ' : 'ERREUR', n, x === undefined ? '' : JSON.stringify(x)); };
const wait = ms => new Promise(r => setTimeout(r, ms));
// petite vidéo verticale de 4 s, à la place d'une copie
const COPY = 'data:video/mp4;base64,' + require('child_process').execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=20:duration=4', '-pix_fmt', 'yuv420p', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', '-']).toString('base64');
process.on('unhandledRejection', () => {});      // navigateur déjà fermé
(async () => {
    const srv = require('http').createServer((q, r) => { const f = path.join(__dirname, '..', decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); require('fs').readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' })[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
    const base = process.argv[3] || `http://localhost:${srv.address().port}/`;
    for (const [n, width, height] of [['tel', 390, 844], ['petit', 360, 640], ['pc', 1440, 860], ['pcmoyen', 1100, 760]].filter(x => !process.argv[4] || x[0] === process.argv[4])) {
        const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--autoplay-policy=no-user-gesture-required'] });
        const p = await b.newPage(); await p.setViewport({ width, height }); await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await p.goto(base, { waitUntil: 'load', timeout: 45000 }); await wait(1000);
        p.on('pageerror', e => check(n + ' erreur page', false, e.stack));
        await p.addStyleTag({ content: '#secOverlay, .toast { display: none !important; }' });
        await p.evaluate(copy => {
            openSecurity = onSyncDenied = () => {}; document.querySelectorAll('.qa-overlay.active').forEach(e => e.classList.remove('active'));
            const it = (url, pf, o) => ({ url, platform: pf, title: 'Titre ' + pf, author: 'test', cat: 'a', seen: true, createdAt: 1e12, ai: { level: 'full', summary: 'Résumé. '.repeat(60), transcript: 'Paroles. '.repeat(200) }, ...o });
            VAULT = { items: { cop: it('https://www.instagram.com/reel/DhHOskZhIVD/', 'instagram', { media: { url: copy, size: 5e6 } }), ig: it('https://www.instagram.com/reel/DhHOskZhIVD/', 'instagram'), yt: it('https://youtube.com/shorts/oJmlFufLHgY', 'youtube'), large: it('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'), tt: it('https://www.tiktok.com/@tonytuyisenge/video/7722562400054021415', 'tiktok') }, cats: { a: { name: 'Test' } }, settings: {}, assist: {}, ideas: null };
            vaultLoaded = true; vaultFetchMeta = async () => {}; switchView('vault'); openVaultSheet('cop');
        }, COPY);
        await p.waitForFunction(() => { const v = document.querySelector('#vaultPlayer video'); return v && !v.paused && v.currentTime > .1; }, { timeout: 15000 }).catch(() => check(n + ' : démarre seule', false)); await wait(500);
        const r = await p.evaluate(async () => {
            const w = async ms => { await new Promise(r => setTimeout(r, ms)); document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} }); }, pl = document.getElementById('vaultPlayer'), v = pl.querySelector('video'), rest = document.querySelector('.vs-rest'), R = () => { const q = pl.getBoundingClientRect(); return [q.x, q.y, q.width, q.height].map(Math.round); };
            let pauses = 0, loads = 0, moved = 0; v.addEventListener('pause', () => pauses++); v.addEventListener('loadstart', () => loads++);
            const mo = new MutationObserver(l => l.forEach(m => [...m.removedNodes].forEach(k => { if (k.contains && k.contains(pl) || k === pl) moved++; }))); mo.observe(document.body, { childList: true, subtree: true });
            const d = rest.querySelector('details'); if (d) d.open = true;
            await w(100); window.__d = [scrollY, document.documentElement.scrollHeight, innerHeight, document.querySelector('.vault-split')?.getBoundingClientRect().top, ...(() => { let e = document.querySelector('.vault-split'); while (e && !(e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e ? [e.className, e.scrollTop, e.scrollHeight - e.clientHeight, getComputedStyle(e).paddingBottom] : []; })()]; const r0 = R(); rest.scrollTop = 200; await w(500); const r1 = R(), st = rest.scrollTop;
            // le PC donne signe de vie, un favori change, une analyse arrive
            for (let i = 0; i < 6; i++) { VAULT.settings = { workerSeen: Date.now() }; if (i === 2) VAULT.items.cop.fav = true; if (i === 4) VAULT.items.cop.note = 'x'; if (S.currentView === 'vault') renderVault(); if (vaultSheetId) renderVaultSheet(); await w(200); if (i === 1 && d && !(d.isConnected && d.open)) moved += 100; }
            const end = { paused: v.paused, pauses, loads, moved, same: document.getElementById('vaultPlayer') === pl, st: rest.scrollTop };
            rest.scrollTop = 0; await w(1000);
            return { r0, r1, r2: R(), st, end, vw: innerWidth, deb: document.documentElement.scrollWidth - innerWidth, lock: !!vaultLockOn, d: window.__d };
        });
        const e = r.end; check(n + ' : lecture continue', !e.paused && !e.pauses && !e.loads && !e.moved && e.same && e.st > 100, e);
        const phone = width < 900;
        check(n + ' : vidéo collée en haut', r.st > 100 && r.r1[1] === r.r0[1] && (phone ? r.r0[0] === 0 && r.r0[2] === r.vw && r.r1[3] < r.r0[3] && r.r2[3] === r.r0[3] : r.r1.join() === r.r0.join()) && r.deb <= 0, r);
        if (!phone) check(n + ' : cadre de téléphone 9:16', Math.abs(r.r0[2] / r.r0[3] - 9 / 16) < .01 && r.r0[1] + r.r0[3] <= height, r.r0);
        if (dir) { await p.screenshot({ path: path.join(dir, `v-${n}-copie.png`) }); for (const k of ['ig', 'large']) { await p.evaluate(k => openVaultSheet(k), k); await wait(k === 'ig' ? 6000 : 2500); await Promise.race([p.screenshot({ path: path.join(dir, `v-${n}-${k}.png`) }), wait(8000)]); } }
        check(n + ' : fermeture', await p.evaluate(() => { closeVaultSheet(); return !vaultLockOn && !document.querySelector('#vaultPlayer iframe, #vaultPlayer video'); }));
        b.process().kill();
    }
    process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
