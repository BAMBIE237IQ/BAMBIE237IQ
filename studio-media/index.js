// Studio vidéo : fichiers (images, musiques, voix) partagés entre le téléphone et le PC.
// Rangés dans Cloudflare KV (1 Go gratuit, sans carte), à part de la base Firebase que Screamify utilise aussi.
// Seul le compte Google de Handy passe : on vérifie son jeton Firebase à chaque demande.
//   PUT / GET /f/<id>/<n>   morceau n du fichier (20 Mo au plus)      DELETE /f/<id>   tous les morceaux
const ORIGINS = ['https://bambie-237-iq.vercel.app', 'http://localhost:5192'];
const MAX_PART = 20 * 1024 * 1024;
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = s => JSON.parse(new TextDecoder().decode(b64(s)));

let keys = null, keysAt = 0;
async function jwk(kid, env) {
    if (!keys || Date.now() - keysAt > 3600e3 || !keys.some(k => k.kid === kid) && Date.now() - keysAt > 60e3) {
        const r = await fetch(env.JWKS_URL || 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
        if (!r.ok) throw new Error('clés Google indisponibles');
        keys = (await r.json()).keys; keysAt = Date.now();
    }
    return keys.find(k => k.kid === kid);
}
/** Rien si le jeton est bon, sinon la raison du refus. */
async function refused(req, env) {
    const [h, p, s] = (req.headers.get('Authorization') || '').replace(/^Bearer /, '').split('.');
    if (!h || !p || !s) return 'pas de jeton';
    let head, body, sig;
    try { head = json(h); body = json(p); sig = b64(s); } catch (e) { return 'jeton illisible'; }
    if (head.alg !== 'RS256') return 'algorithme';
    const k = await jwk(head.kid, env);
    if (!k) return 'clé inconnue';
    const key = await crypto.subtle.importKey('jwk', { kty: k.kty, n: k.n, e: k.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(h + '.' + p))) return 'signature';
    if (body.aud !== env.PROJECT || body.iss !== 'https://securetoken.google.com/' + env.PROJECT || !(body.exp > Date.now() / 1000)) return 'jeton expiré ou autre projet';
    if (!env.OWNER_EMAIL || body.email !== env.OWNER_EMAIL || body.email_verified !== true) return 'autre compte';
    return '';
}

export default {
    async fetch(req, env) {
        const origin = req.headers.get('Origin') || '';
        const cors = { 'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], 'Vary': 'Origin', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
        const say = (status, error) => new Response(JSON.stringify(error ? { error } : { ok: true }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
        if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, PUT, DELETE', 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Max-Age': '86400' } });
        try {
            const why = await refused(req, env);
            if (why) return say(401, why);
            const m = new URL(req.url).pathname.match(/^\/f\/([a-z0-9]{6,24})(?:\/(\d))?$/);
            if (!m) return say(404, 'adresse inconnue');
            const [, id, n] = m, key = `${id}/${n}`;
            if (req.method === 'DELETE') { const l = await env.FILES.list({ prefix: id + '/' }); await Promise.all(l.keys.map(k => env.FILES.delete(k.name))); return say(200); }
            if (n === undefined) return say(404, 'morceau manquant');
            if (req.method === 'PUT') {
                const buf = await req.arrayBuffer();
                if (!buf.byteLength || buf.byteLength > MAX_PART) return say(413, 'taille');
                await env.FILES.put(key, buf);
                return say(200);
            }
            if (req.method === 'GET') {
                const body = await env.FILES.get(key, 'stream');
                return body ? new Response(body, { headers: { ...cors, 'Content-Type': 'application/octet-stream' } }) : say(404, 'fichier absent');
            }
            return say(405, 'méthode');
        } catch (e) { return say(503, String(e && e.message || e)); }
    }
};
