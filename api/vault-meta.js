// GET /api/vault-meta?url=… -> { url, platform, title, author, thumb }
// L'app l'appelle après chaque lien ajouté au Reels Vault (le navigateur ne peut pas lire TikTok / Instagram lui-même).
import { vaultMeta } from './_vault.js';

export default async function handler(req, res) {
  const url = String((req.query && req.query.url) || '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url) || url.length > 2000) return res.status(400).json({ error: 'url manquante' });
  try {
    const meta = await vaultMeta(url);
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json(meta);
  } catch (e) {
    return res.status(200).json({ url, platform: 'web', title: '', author: '', thumb: '' });
  }
}
