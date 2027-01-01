// ==================== Reels Vault : copies des vidéos (Cloudflare KV, gratuit et sans carte) ====================
// PUT    /v/<id>          (en-tête X-Worker = jeton du PC)  -> range la vidéo, renvoie son adresse
// GET    /v/<id>.mp4?k=…  -> lit la vidéo (lecture avec avance/retour rapide : en-tête Range)
//                            &dl=1 -> téléchargement
// DELETE /v/<id>          (X-Worker)                         -> retire la copie
// GET    /stats           (X-Worker)                         -> nombre de vidéos et place utilisée
// L'adresse de lecture contient une signature (k) : sans elle, impossible de deviner une vidéo.

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range, Content-Type, X-Worker', 'Access-Control-Allow-Methods': 'GET, HEAD, PUT, DELETE, OPTIONS', 'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges' };
const LIMITE = 600e6;     // 1 Go gratuit en tout, partagé avec le Studio (handy-studio-media)
const MAXI = 24e6;        // KV refuse plus de 25 Mo par fichier

async function signe(token, id) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('v:' + id));
  return [...new Uint8Array(sig)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

async function place(env) {
  let n = 0, size = 0, cursor;
  do {
    const l = await env.VIDEOS.list({ prefix: 'v/', cursor, limit: 1000 });
    l.keys.forEach(o => { n++; size += (o.metadata || {}).size || 0; });
    cursor = l.list_complete ? undefined : l.cursor;
  } while (cursor);
  return { n, size };
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const ok = env.TOKEN && req.headers.get('X-Worker') === env.TOKEN;
    const m = url.pathname.match(/^\/v\/([A-Za-z0-9_-]{2,60})(\.mp4)?$/);

    if (url.pathname === '/stats') {
      if (!ok) return json({ error: 'non autorisé' }, 401);
      return json({ ...(await place(env)), limit: LIMITE });
    }
    if (!m) return json({ ok: true, service: 'Reels Vault · copies des vidéos' });
    const id = m[1], key = `v/${id}.mp4`;

    if (req.method === 'PUT') {
      if (!ok) return json({ error: 'non autorisé' }, 401);
      const len = Number(req.headers.get('Content-Length') || 0);
      if (!len || len > MAXI) return json({ error: 'taille refusée' }, 413);
      const { size } = await place(env), buf = await req.arrayBuffer();
      if (size + len > LIMITE) return json({ error: 'plein', size }, 507);
      await env.VIDEOS.put(key, buf, { metadata: { size: buf.byteLength } });
      const k = await signe(env.TOKEN, id);
      return json({ ok: true, url: `${url.origin}/v/${id}.mp4?k=${k}`, size: buf.byteLength });
    }
    if (req.method === 'DELETE') {
      if (!ok) return json({ error: 'non autorisé' }, 401);
      await env.VIDEOS.delete(key);
      return json({ ok: true });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'méthode' }, 405);
    if (url.searchParams.get('k') !== await signe(env.TOKEN, id)) return json({ error: 'lien invalide' }, 403);

    // Lecture : morceau demandé par le lecteur (Range) ou fichier entier
    const buf = await env.VIDEOS.get(key, { type: 'arrayBuffer', cacheTtl: 86400 });
    if (!buf) return json({ error: 'introuvable' }, 404);
    const total = buf.byteLength, h = new Headers(CORS);
    h.set('Content-Type', 'video/mp4');
    h.set('Accept-Ranges', 'bytes');
    h.set('Cache-Control', 'public, max-age=31536000, immutable');
    if (url.searchParams.get('dl')) h.set('Content-Disposition', `attachment; filename="reels-vault-${id}.mp4"`);
    const r = (req.headers.get('Range') || '').match(/^bytes=(\d*)-(\d*)$/);
    let start = 0, end = total - 1, status = 200;
    if (r && (r[1] || r[2])) {
      start = r[1] ? Number(r[1]) : Math.max(0, total - Number(r[2]));
      end = r[1] && r[2] ? Math.min(Number(r[2]), total - 1) : total - 1;
      if (start > end) { h.set('Content-Range', `bytes */${total}`); return new Response(null, { status: 416, headers: h }); }
      h.set('Content-Range', `bytes ${start}-${end}/${total}`);
      status = 206;
    }
    h.set('Content-Length', String(end - start + 1));
    return new Response(req.method === 'HEAD' ? null : new Uint8Array(buf, start, end - start + 1), { status, headers: h });
  }
};
