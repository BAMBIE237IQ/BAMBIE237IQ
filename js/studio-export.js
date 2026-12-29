// ==================== STUDIO : export MP4 image par image ====================
// Chaque image est dessinée puis encodée une par une (WebCodecs), donc aucune ne se perd, même sur un ordinateur lent.
// Avant, l'enregistrement « en direct » (MediaRecorder) donnait des vidéos sans image quand l'encodeur du PC ne suivait pas.
// Renvoie le fichier MP4, ou null si l'appareil ne sait pas faire : stExport reprend alors l'ancienne méthode.
const ST_FPS = 30, ST_SR = 48000;
let stMuxP = null;
function stLoadMuxer() {
    return stMuxP || (stMuxP = new Promise((res, rej) => {
        const s = document.createElement('script'); s.src = '/js/mp4-muxer.js';
        s.onload = () => res(window.Mp4Muxer); s.onerror = () => { stMuxP = null; rej(new Error('mp4-muxer')); };
        document.head.appendChild(s);
    }));
}
/** Encodeurs possibles, du plus sûr au plus rapide : logiciel d'abord (ordinateur), puis celui de l'appareil (téléphone). */
async function stVideoConfigs(P, W, H) {
    const out = [];
    for (const hardwareAcceleration of ['prefer-software', 'no-preference']) for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.420028']) {
        const cfg = { codec, width: W, height: H, bitrate: (+P.bitrate || 8) * 1e6, framerate: ST_FPS, hardwareAcceleration, avc: { format: 'avc' } };
        try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) { out.push(cfg); break; } } catch (e) {}
    }
    return out;
}
/** Tout le son de la vidéo (musique coupée, fondus, voix), calculé d'un coup. */
async function stMixdown(P) {
    const pre = .06, len = Math.ceil(stTotal(P) * ST_SR), skip = Math.round(pre * ST_SR);       // stSchedule démarre 0,06 s plus tard
    const oc = new OfflineAudioContext(2, len + skip, ST_SR); stSchedule(oc, oc.destination, P, 0);
    const b = await oc.startRendering(); return { len, ch: [0, 1].map(i => b.getChannelData(i).subarray(skip, skip + len)) };
}
async function stExportMp4(P, W, H, canvas, onStep, cancelled) {
    if (!window.VideoEncoder || !window.AudioEncoder || !window.AudioData || !window.OfflineAudioContext) return null;
    const aCfg = { codec: 'mp4a.40.2', sampleRate: ST_SR, numberOfChannels: 2, bitrate: 192000 };
    try { if (!(await AudioEncoder.isConfigSupported(aCfg)).supported) return null; } catch (e) { return null; }
    const cfgs = await stVideoConfigs(P, W, H); if (!cfgs.length) return null;
    const M = await stLoadMuxer(), sound = await stMixdown(P.noMusic ? { ...P, music: { ...P.music, id: '' } } : P);
    const ctx = canvas.getContext('2d'), n = Math.max(1, Math.round(stTotal(P) * ST_FPS));
    for (const cfg of cfgs) {
        let bad = null, frames = 0;
        const target = new M.ArrayBufferTarget(), mux = new M.Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: ST_FPS }, audio: { codec: 'aac', sampleRate: ST_SR, numberOfChannels: 2 }, fastStart: 'in-memory' });
        const ve = new VideoEncoder({ output: (c, m) => { frames++; mux.addVideoChunk(c, m); }, error: e => { bad = e; } });
        const ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: e => { bad = e; } });
        try {
            ve.configure(cfg); ae.configure(aCfg);
            for (let i = 0; i < sound.len; i += 4800) {
                const k = Math.min(4800, sound.len - i), d = new Float32Array(k * 2); d.set(sound.ch[0].subarray(i, i + k)); d.set(sound.ch[1].subarray(i, i + k), k);
                const a = new AudioData({ format: 'f32-planar', sampleRate: ST_SR, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i / ST_SR * 1e6), data: d }); ae.encode(a); a.close();
            }
            for (let i = 0; i < n && !bad && !cancelled(); i++) {
                stDrawFrame(ctx, P, i / ST_FPS, W, H);
                const f = new VideoFrame(canvas, { timestamp: Math.round(i / ST_FPS * 1e6), duration: Math.round(1e6 / ST_FPS) });
                ve.encode(f, { keyFrame: i % 60 === 0 }); f.close();
                onStep(i / n);
                while (ve.encodeQueueSize > 3 && !bad) await new Promise(r => { ve.addEventListener('dequeue', r, { once: true }); setTimeout(r, 500); });
                if (i % 5 === 0) await new Promise(r => setTimeout(r));      // laisse l'écran se rafraîchir
            }
            if (cancelled()) { ve.close(); ae.close(); return null; }
            if (bad) throw bad;
            await ve.flush(); await ae.flush(); if (bad) throw bad;
            if (frames !== n) throw new Error(`${frames} images sur ${n}`);
            mux.finalize(); ve.close(); ae.close();
            return new Blob([target.buffer], { type: 'video/mp4' });
        } catch (e) { console.warn('Studio export', cfg.hardwareAcceleration, e); [ve, ae].forEach(x => { try { x.close(); } catch (_) {} }); }
    }
    return null;
}
