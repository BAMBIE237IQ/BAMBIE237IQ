// GET /api/vault-playlist?id=… -> page à partager avec les vidéos d'une catégorie du Reels Vault
// (créée depuis Handy : Reels Vault → catégorie → « Playlist à partager »). Lecture seule.
import { fbGet } from './_vault.js';

const PF = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', facebook: 'Facebook', x: 'X', pinterest: 'Pinterest', vimeo: 'Vimeo', threads: 'Threads', snapchat: 'Snapchat', linkedin: 'LinkedIn', web: 'Lien' };
const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export default async function handler(req, res) {
  const id = String((req.query && req.query.id) || '').replace(/[^a-z0-9]/gi, '');
  const p = id ? await fbGet(`reelsVault/playlists/${id}`) : null;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!p) return res.status(404).send('<!doctype html><meta charset="utf-8"><title>Playlist introuvable</title><body style="font-family:system-ui;background:#0b0b0b;color:#fff;display:grid;place-items:center;height:100vh">Cette playlist n\'existe plus.</body>');
  res.setHeader('Cache-Control', 's-maxage=300');
  const items = p.items || [];
  const cards = items.map(it => `
    <a class="c" href="${esc(it.url)}" target="_blank" rel="noopener">
      <span class="t">${it.thumb ? `<img src="${esc(it.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<b>${esc(PF[it.platform] || 'Lien')}</b></span>
      <span class="b"><strong>${esc(it.title || 'Vidéo ' + (PF[it.platform] || ''))}</strong>${it.author ? `<small>@${esc(it.author)}</small>` : ''}${it.summary ? `<p>${esc(it.summary)}</p>` : ''}</span>
    </a>`).join('');
  res.status(200).send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.emoji)} ${esc(p.name)} · Playlist</title>
<meta property="og:title" content="${esc(p.emoji)} ${esc(p.name)} : ${items.length} vidéos">
<style>
*{box-sizing:border-box;margin:0}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:radial-gradient(70% 45% at 50% 115%,rgba(230,42,50,.22),transparent 65%),#0b0b0b;background-attachment:fixed;color:#fff;padding:28px 16px 60px}
header{max-width:1100px;margin:0 auto 22px}h1{font-size:30px;letter-spacing:-.02em}header p{color:#a8a8a8;margin-top:6px}
.g{max-width:1100px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}
.c{display:flex;flex-direction:column;border-radius:16px;overflow:hidden;background:#181818;border:1px solid #2c2c2c;color:inherit;text-decoration:none;transition:transform .15s,border-color .15s}.c:hover{transform:translateY(-2px);border-color:#474747}
.t{position:relative;aspect-ratio:4/5;background:#141414;display:block}.t img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.t b{position:absolute;left:8px;bottom:8px;font-size:11px;padding:3px 8px;border-radius:99px;background:rgba(0,0,0,.65)}
.b{padding:10px 12px 14px;display:flex;flex-direction:column;gap:4px}.b strong{font-size:14px;line-height:1.3}.b small{color:#a8a8a8;font-size:12px}.b p{color:#a8a8a8;font-size:12.5px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
footer{text-align:center;color:#6e6e6e;font-size:12px;margin-top:30px}
@media(max-width:600px){.g{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}h1{font-size:24px}}
</style></head><body>
<header><h1>${esc(p.emoji)} ${esc(p.name)}</h1><p>${items.length} vidéo${items.length > 1 ? 's' : ''} · touche une vidéo pour l'ouvrir</p></header>
<main class="g">${cards}</main>
<footer>Playlist partagée depuis Handy · Reels Vault</footer>
</body></html>`);
}
