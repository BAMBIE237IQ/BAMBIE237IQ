// ==================== REELS VAULT : IA (Google Gemini) ====================
// POST /api/vault-ai  { action, ... }
//   analyze  : range une vidéo (texte seul depuis l'app, ou audio + images envoyés par le PC)
//   ask      : « pose une question à ton vault »
//   playlist : crée une page publique avec les vidéos d'une catégorie
//   testkey  : vérifie la clé Gemini
//   queue / fail : réservés au programme du PC (handy_worker.py), qui télécharge les vidéos
// Accès : ton compte Google (jeton Firebase de l'app) ou le jeton du PC (reelsVault/settings/workerToken).
import { platformOf, cleanUrl } from './_vault.js';
import { fbGet, fbPut, fbPatch, gemini, geminiKeyList, analysisPrompt, applyAnalysis, vaultNorm, vaultPickCat, vaultEmoji, vaultFiche, FB_URL } from './_vault.js';

const APP_URL = 'https://bambie-237-iq.vercel.app';

async function isOwner(req) {
  const h = String(req.headers.authorization || '');
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!tok) return false;
  // Les règles Firebase n'ouvrent reelsVault qu'au propriétaire : si la lecture passe, c'est lui.
  const r = await fetch(`${FB_URL}reelsVault/settings/ping.json?auth=${encodeURIComponent(tok)}`).catch(() => null);
  return !!(r && r.ok);
}

function catNamesOf(cats) { return Object.entries(cats || {}).filter(([s]) => s !== 'a-trier').map(([, c]) => c.name).filter(Boolean); }

async function analyze(id, body, settings) {
  const item = await fbGet(`reelsVault/items/${id}`);
  if (!item) return { error: 'vidéo introuvable' };
  const cats = (await fbGet('reelsVault/cats')) || {};
  const full = !!(body.audio || (body.frames && body.frames.length));
  const parts = [{ text: analysisPrompt({ ...item, extraDesc: body.extraDesc }, catNamesOf(cats), full ? 'full' : 'text') }];
  if (body.audio) parts.push({ inline_data: { mime_type: body.audioMime || 'audio/mp3', data: body.audio } });
  (body.frames || []).slice(0, 6).forEach(f => parts.push({ inline_data: { mime_type: 'image/jpeg', data: f } }));
  const { data, model } = await gemini(settings.geminiKey, parts, { maxTokens: full ? 6000 : 1500 });
  const patch = await applyAnalysis(id, item, cats, data, full ? 'full' : 'text', model);
  if (full) await fbPut(`reelsVault/items/${id}/aiFail`, null);
  return { ok: true, cat: patch.cat || item.cat, ai: patch.ai };
}

async function ask(question, settings) {
  const items = (await fbGet('reelsVault/items')) || {};
  const cats = (await fbGet('reelsVault/cats')) || {};
  // Les vidéos les plus proches de la question passent en premier, avec ce qui y est dit ;
  // les autres seulement en résumé. Avant, tout le vault partait (400 000 caractères) : Gemini
  // mettait plus de 60 s et Vercel coupait (HTTP 504).
  const words = vaultNorm(question).split(' ').filter(w => w.length > 2);
  const catName = it => [it.cat, ...(it.also || [])].map(s => (cats[s] || {}).name || (s === 'a-trier' ? 'À trier' : '')).filter(Boolean).join(', ');
  const scored = Object.entries(items).filter(([, it]) => it && it.url).map(([id, it]) => {
    const ai = it.ai || {};
    const hay = vaultNorm([it.title, ai.title, ai.summary, (ai.keywords || []).join(' '), it.note, it.caption, catName(it), ai.transcript].join(' '));
    return { id, it, score: words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0) };
  }).sort((a, b) => b.score - a.score || (b.it.createdAt || 0) - (a.it.createdAt || 0));
  const lines = scored.map(({ id, it }, i) => {
    const ai = it.ai || {};
    const head = `[${id}] ${it.title || ai.title || ''} | catégories : ${catName(it)} | @${it.author || ''}
résumé : ${(ai.summary || '').slice(0, 400)} | mots-clés : ${(ai.keywords || []).join(', ')}${ai.music ? ' | musique : ' + ai.music : ''}${it.note ? ' | ma note : ' + it.note : ''}`;
    return i < 25 && ai.transcript ? head + `\nparoles : ${ai.transcript.slice(0, 700)}` : head;
  });
  if (!lines.length) return { answer: "Ton vault est vide pour l'instant : ajoute des vidéos et je pourrai répondre.", ids: [] };
  const prompt = `Tu es l'assistant du coffre à vidéos personnel de l'utilisateur. Réponds en français, de façon concrète et courte (5 à 10 lignes max), UNIQUEMENT à partir des fiches ci-dessous. Cite les noms, outils, lieux, prix, étapes tels qu'ils apparaissent. Si rien ne répond à la question, dis-le simplement, sans inventer.
Indique les vidéos utilisées par leur identifiant entre crochets.

Question : ${question}

Fiches (les plus proches de la question d'abord) :
${lines.join('\n\n').slice(0, 90000)}

Réponds en JSON : {"answer":"ta réponse (tu peux utiliser des tirets pour les listes)","ids":["identifiants des vidéos utilisées, de la plus utile à la moins utile"]}`;
  const { data } = await gemini(settings.geminiKey, [{ text: prompt }], { maxTokens: 1500, deadline: Date.now() + 50000 });
  return { answer: String(data.answer || ''), ids: (data.ids || []).map(String).filter(id => items[id]).slice(0, 8) };
}

async function multicat(ids, settings) {
  const items = (await fbGet('reelsVault/items')) || {};
  const cats = (await fbGet('reelsVault/cats')) || {};
  const list = (ids || []).map(String).filter(id => items[id] && items[id].url).slice(0, 15);
  if (!list.length) return { done: [] };
  const lines = list.map(id => {
    const it = items[id], ai = it.ai || {};
    return `[${id}] ${it.title || ai.title || ''} | ${(ai.summary || it.caption || '').slice(0, 400)} | mots-clés : ${(ai.keywords || []).join(', ')}${ai.transcript ? '\nce qui est dit : ' + ai.transcript.slice(0, 1600) : ''}`;
  });
  const names = Object.values(cats).map(c => c && c.name).filter(Boolean);
  const prompt = `Tu ranges les vidéos sauvegardées d'un créateur francophone. Une vidéo peut parler de PLUSIEURS sujets (ex. une idée de business autour d'un outil GitHub = "Business" + "GitHub tool").
Catégories existantes : ${names.join(' | ') || '(aucune)'}
Pour chaque vidéo, donne :
- "main" (le sujet principal) et "also" (0 à 2 autres sujets dont elle parle vraiment). Reprends EXACTEMENT une catégorie existante quand elle convient, sinon crée-en une courte (1 à 3 mots, française, réutilisable). Jamais "Divers", jamais "À trier".
- "idea" : en une phrase, l'idée concrète à retenir ou à refaire ("" si rien d'actionnable).
- "steps" : 0 à 6 étapes concrètes expliquées dans la vidéo, phrases courtes.
- "tools" : 0 à 6 outils, sites, logiciels, dépôts GitHub ou liens cités, tels quels.

Vidéos :
${lines.join('\n\n')}

Réponds en JSON : {"items":[{"id":"","main":"","also":[],"idea":"","steps":[],"tools":[]}]}`;
  const { data } = await gemini(settings.geminiKey, [{ text: prompt }], { maxTokens: 7000, deadline: Date.now() + 52000 });
  const upd = {}; const done = [];
  for (const r of (data.items || [])) {
    const id = String(r.id || '').replace(/[\[\]]/g, ''); const it = items[id];
    if (!it || !list.includes(id)) continue;
    const pickOf = name => { const p = vaultPickCat(String(name || ''), cats); if (p.isNew && p.slug !== 'a-trier') { cats[p.slug] = { name: p.name, emoji: vaultEmoji(p.name), createdAt: Date.now(), byAI: true }; upd[`cats/${p.slug}`] = cats[p.slug]; } return p.slug; };
    const locked = it.catBy === 'user' || it.catBy === 'word';
    let main = it.cat;
    if (!locked && r.main) { const s = pickOf(r.main); if (s !== 'a-trier') { main = s; upd[`items/${id}/cat`] = s; upd[`items/${id}/catBy`] = 'ai'; } }
    if (it.alsoBy !== 'user') {
      const also = [...new Set((Array.isArray(r.also) ? r.also : []).slice(0, 2).map(pickOf))].filter(s => s !== 'a-trier' && s !== main);
      upd[`items/${id}/also`] = also.length ? also : null;
    }
    upd[`items/${id}/alsoAt`] = Date.now();
    upd[`items/${id}/fiche`] = vaultFiche(r);
    done.push(id);
  }
  if (Object.keys(upd).length) await fbPatch('reelsVault', upd);
  return { done };
}

// ---------- Assistant : tes directives + les vidéos choisies -> plan, document, tâches ----------
function videoContext(items, cats, ids) {
  const per = ids.length > 25 ? 900 : ids.length > 10 ? 2000 : 4000;
  return ids.map(id => {
    const it = items[id], ai = it.ai || {}, f = it.fiche || {};
    const catNames = [it.cat, ...(it.also || [])].map(s => (cats[s] || {}).name).filter(Boolean).join(', ');
    return `### Vidéo [${id}] : ${it.title || ai.title || ''}
lien : ${it.url} | auteur : @${it.author || '?'} | catégories : ${catNames || 'À trier'}
résumé : ${ai.summary || it.caption || ''}
${f.idea ? 'idée : ' + f.idea + '\n' : ''}${(f.steps || []).length ? 'étapes : ' + f.steps.join(' / ') + '\n' : ''}${(f.tools || []).length ? 'outils cités : ' + f.tools.join(', ') + '\n' : ''}${it.note ? 'ma note : ' + it.note + '\n' : ''}${ai.transcript ? 'ce qui est dit : ' + ai.transcript.slice(0, per) : ''}`;
  }).join('\n\n').slice(0, 160000);
}
async function assist(body, settings) {
  const items = (await fbGet('reelsVault/items')) || {};
  const cats = (await fbGet('reelsVault/cats')) || {};
  const ids = (body.ids || []).map(String).filter(id => items[id] && items[id].url).slice(0, 60);
  const msgs = (body.messages || []).slice(-12).map(m => `${m.role === 'ai' ? 'ASSISTANT' : 'MOI'} : ${String(m.text || '').slice(0, 6000)}`);
  if (!msgs.length) return { error: 'message vide' };
  const prompt = `Tu es l'assistant personnel de Handy, un créateur et entrepreneur francophone (Cameroun). Il a sauvegardé des vidéos (TikTok, Reels, Shorts) et veut les transformer en actions : plans, projets, tâches, documents.
Règles :
- Combine SES directives (ce qu'il écrit) avec les références clés des vidéos ci-dessous : noms, outils, étapes, chiffres, prix, conseils. Cite la vidéo source entre crochets, ex. [${ids[0] || 'v123'}].
- N'invente pas ce que disent les vidéos. Si une info manque, dis-le ou propose une piste en la présentant comme ta suggestion.
- Écris en français clair, concret, en Markdown simple : titres (## …), listes (- …), listes numérotées, **gras**. Pas de tableau.
- Quand il demande un document, un plan ou un résumé, produis un texte complet, bien structuré, prêt à être exporté en PDF.
- Propose des tâches concrètes (verbe d'action, courtes) quand c'est utile.

Vidéos choisies (${ids.length}) :
${ids.length ? videoContext(items, cats, ids) : '(aucune : réponds avec tes connaissances générales)'}

Conversation :
${msgs.join('\n\n')}

Réponds en JSON : {"title":"titre court du document (max 60 caractères)","reply":"ta réponse en Markdown","tasks":[{"title":"tâche courte","detail":"précision ou référence [id]"}]}`;
  const { data } = await gemini(settings.geminiKey, [{ text: prompt }], { maxTokens: 6000, deadline: Date.now() + 54000 });
  const tasks = (Array.isArray(data.tasks) ? data.tasks : []).map(t => ({ title: String(t.title || t || '').slice(0, 140), detail: String(t.detail || '').slice(0, 300) })).filter(t => t.title).slice(0, 20);
  return { title: String(data.title || '').slice(0, 80), reply: String(data.reply || ''), tasks };
}
async function ideas(settings) {
  const items = (await fbGet('reelsVault/items')) || {};
  const list = Object.entries(items).filter(([, it]) => it && it.url && it.ai);
  if (list.length < 2) return { groups: [] };
  const lines = list.map(([id, it]) => `[${id}] ${(it.fiche || {}).idea || it.title || (it.ai || {}).title || ''} — ${((it.ai || {}).summary || '').slice(0, 160)}`);
  const prompt = `Voici les vidéos sauvegardées d'un créateur. Regroupe celles qui parlent de la MÊME idée ou du même projet (pas seulement du même grand thème : ex. "Vendre des templates Notion", "Automatiser Instagram avec n8n", "Monter des Shorts avec CapCut").
- Chaque groupe : au moins 2 vidéos, un nom court et parlant (3 à 7 mots), une phrase qui résume l'idée commune.
- Une vidéo peut aller dans 2 groupes au maximum. Les vidéos isolées ne vont dans aucun groupe.
- Du groupe le plus utile au moins utile. 25 groupes maximum.

${lines.join('\n').slice(0, 120000)}

Réponds en JSON : {"groups":[{"name":"","summary":"","ids":[]}]}`;
  const { data } = await gemini(settings.geminiKey, [{ text: prompt }], { maxTokens: 6000, deadline: Date.now() + 54000 });
  const groups = (data.groups || []).map(g => ({ name: String(g.name || '').slice(0, 80), summary: String(g.summary || '').slice(0, 300),
    ids: [...new Set((g.ids || []).map(x => String(x).replace(/[\[\]]/g, '')).filter(id => items[id]))] })).filter(g => g.name && g.ids.length >= 2).slice(0, 25);
  await fbPut('reelsVault/ideas', { at: Date.now(), groups });
  return { groups };
}

// ---------- Import depuis tes comptes (Instagram enregistrés, YouTube j'aime / à regarder plus tard, listes) ----------
function urlKey(url) {
  const yt = String(url).match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/);
  if (yt) return 'yt:' + yt[1];
  const tt = String(url).match(/\/video\/(\d{8,})/); if (tt) return 'tt:' + tt[1];
  const ig = String(url).match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)/); if (ig) return 'ig:' + ig[1];
  try { const u = new URL(url); return (u.hostname.replace(/^www\.|^m\./, '') + u.pathname.replace(/\/+$/, '')).toLowerCase(); } catch (e) { return String(url).toLowerCase(); }
}
async function importLinks(links, via) {
  const items = (await fbGet('reelsVault/items')) || {};
  const have = new Set(Object.values(items).filter(it => it && it.url).map(it => urlKey(it.url)));
  const upd = {}; let added = 0; const t0 = Date.now();
  for (const raw of (links || []).slice(0, 500)) {
    const url = cleanUrl(String(raw.url || raw || '').trim());
    if (!/^https?:\/\//.test(url)) continue;
    const k = urlKey(url); if (have.has(k)) continue;
    have.add(k);
    const id = 'v' + (t0 - added).toString(36) + Math.random().toString(36).slice(2, 6);
    const yt = url.match(/(?:[?&]v=|\/shorts\/)([\w-]{11})/);
    upd[id] = { url, platform: platformOf(url), title: String(raw.title || '').slice(0, 200), author: String(raw.author || '').slice(0, 80),
      thumb: yt ? `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` : '', caption: '', cat: 'a-trier', catBy: 'none', note: '', seen: false, fav: false,
      createdAt: Number(raw.at) || (t0 - added), via: String(via || 'compte').slice(0, 30) };
    added++;
  }
  if (added) await fbPatch('reelsVault/items', upd);
  return { added, skipped: (links || []).length - added };
}

async function playlist(cat) {
  const items = (await fbGet('reelsVault/items')) || {};
  const cats = (await fbGet('reelsVault/cats')) || {};
  const c = cat === 'a-trier' ? { name: 'À trier', emoji: '📥' } : cats[cat];
  if (!c) return { error: 'catégorie introuvable' };
  const list = Object.values(items).filter(it => it && it.url && (it.cat === cat))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(it => ({ url: it.url, title: it.title || (it.ai || {}).title || '', author: it.author || '', thumb: it.thumb || '', platform: it.platform || 'web', summary: (it.ai || {}).summary || '' }));
  const pid = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
  await fbPut(`reelsVault/playlists/${pid}`, { name: c.name, emoji: c.emoji || '', cat, items: list, createdAt: Date.now() });
  return { url: `${APP_URL}/api/vault-playlist?id=${pid}`, count: list.length };
}

// Remet en file toutes les vidéos tombées en échec pour une raison passagère (téléchargement bloqué, lenteur, 504)
async function retryAll(all) {
  const items = (await fbGet('reelsVault/items')) || {};
  const upd = {}; let n = 0;
  for (const [id, it] of Object.entries(items)) {
    if (!it || !it.url || (it.ai && it.ai.level === 'full')) continue;
    const f = it.aiFail || {};
    if (!(it.aiSkip || f.n || f.transient)) continue;
    if (!all && !/impossible à télécharger|504|Gateway|timeout|trop lent|DRM|Sign in|bot|429|503|quota/i.test(String(f.reason || ''))) continue;
    upd[`${id}/aiFail`] = null; upd[`${id}/aiSkip`] = null; upd[`${id}/mediaFail`] = null; upd[`${id}/mediaSkip`] = null; n++;
  }
  if (n) await fbPatch('reelsVault/items', upd);
  return { ok: true, requeued: n };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST seulement' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const action = body.action;
  try {
    const settings = (await fbGet('reelsVault/settings')) || {};
    const workerOk = !!settings.workerToken && req.headers['x-worker'] === settings.workerToken;
    const owner = workerOk ? false : await isOwner(req);
    if (!workerOk && !owner) return res.status(401).json({ error: 'non autorisé' });

    if (workerOk) {
      await fbPut('reelsVault/settings/workerSeen', Date.now());
      if (action === 'queue') {
        if (!settings.geminiKey) return res.status(200).json({ items: [], reason: 'pas de clé Gemini' });
        const items = (await fbGet('reelsVault/items')) || {};
        const todo = Object.entries(items)
          .filter(([, it]) => it && it.url && !(it.ai && it.ai.level === 'full') && !((it.aiFail || {}).n >= 3 && Date.now() - ((it.aiFail || {}).at || 0) < 3 * 3600e3) && !((it.aiFail || {}).transient && Date.now() - ((it.aiFail || {}).at || 0) < 10 * 60e3) && !it.aiSkip)
          .sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0))
          .map(([id, it]) => ({ id, url: it.url, platform: it.platform }));
        // Mode « seulement quand je demande » : le PC attend le bouton du téléphone
        const asked = (settings.pcRequest && settings.pcRequest.at) || 0;
        const manual = settings.pcMode === 'manual';
        const active = !manual || asked > (settings.pcDone || 0);
        if (!active) {
          await fbPut('reelsVault/settings/pcStatus', { state: 'wait', left: todo.length, at: Date.now() });
          return res.status(200).json({ items: [], idle: true });
        }
        if (manual && !todo.length) {
          await fbPatch('reelsVault/settings', { pcDone: Date.now(), pcStatus: { state: 'done', left: 0, at: Date.now() } });
          return res.status(200).json({ items: [] });
        }
        await fbPut('reelsVault/settings/pcStatus', { state: todo.length ? 'work' : 'idle', left: todo.length, at: Date.now() });
        return res.status(200).json({ items: todo.slice(0, 1) });   // une vidéo à la fois : 3 par minute max
      }
      // Comptes à relire (toutes les 6 h, ou tout de suite si tu as appuyé sur « Relire maintenant »)
      if (action === 'accounts') {
        const acc = settings.accounts || {};
        const any = Object.values(acc).some(a => a && a.on);
        const last = (settings.accountsStatus || {}).at || 0, asked = (settings.accountsRequest || {}).at || 0;
        return res.status(200).json({ accounts: acc, due: any && (asked > last || Date.now() - last > 6 * 3600e3), first: !last });
      }
      if (action === 'accounts-status') {
        await fbPut('reelsVault/settings/accountsStatus', { ...(body.status || {}), at: Date.now() });
        return res.status(200).json({ ok: true });
      }
      if (action === 'import-links') return res.status(200).json(await importLinks(body.links, body.via));
      // Copies des vidéos (Cloudflare R2) : le PC demande la suivante à sauvegarder
      if (action === 'archive-queue') {
        if (settings.mediaFull) return res.status(200).json({ items: [], full: true });
        const items = (await fbGet('reelsVault/items')) || {};
        const todo = Object.entries(items)
          .filter(([, it]) => it && it.url && /instagram|facebook|fb\.watch/.test(it.url) && !(it.media && it.media.url) && !it.mediaSkip && !(((it.mediaFail || {}).n || 0) >= 3 && Date.now() - ((it.mediaFail || {}).at || 0) < 24 * 3600e3))
          .sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0));
        return res.status(200).json({ items: todo.slice(0, 1).map(([id, it]) => ({ id, url: it.url, platform: it.platform })), left: todo.length });
      }
      if (action === 'media') {
        if (!body.id || !/^https:\/\//.test(String(body.url || ''))) return res.status(400).json({ error: 'media' });
        await fbPatch(`reelsVault/items/${body.id}`, { media: { url: String(body.url).slice(0, 300), size: Number(body.size) || 0, at: Date.now() }, mediaFail: null });
        if (body.stats) await fbPut('reelsVault/settings/mediaStats', { n: Number(body.stats.n) || 0, size: Number(body.stats.size) || 0, at: Date.now() });
        return res.status(200).json({ ok: true });
      }
      if (action === 'media-fail') {
        if (body.full) { await fbPut('reelsVault/settings/mediaFull', true); return res.status(200).json({ ok: true }); }
        const cur = (await fbGet(`reelsVault/items/${body.id}/mediaFail`)) || { n: 0 };
        const n = (cur.n || 0) + 1;
        await fbPut(`reelsVault/items/${body.id}/mediaFail`, { n, reason: String(body.reason || '').slice(0, 200), at: Date.now() });
        if (body.photo || n >= 6) await fbPut(`reelsVault/items/${body.id}/mediaSkip`, true);
        return res.status(200).json({ ok: true });
      }
      if (action === 'retry-all') return res.status(200).json(await retryAll(!!body.all));
      if (action === 'fail') {
        const cur = (await fbGet(`reelsVault/items/${body.id}/aiFail`)) || { n: 0 };
        if (body.transient) {
          // lenteur passagère (Gemini ou Vercel trop lent) : ce n'est pas la faute de la vidéo, on ne compte pas l'essai ; on réessaie dans 10 min
          await fbPut(`reelsVault/items/${body.id}/aiFail`, { n: cur.n || 0, reason: String(body.reason || '').slice(0, 200), at: Date.now(), transient: true });
        } else {
          await fbPut(`reelsVault/items/${body.id}/aiFail`, { n: (cur.n || 0) + 1, reason: String(body.reason || '').slice(0, 200), at: Date.now() });
          // après 6 échecs, on arrête de la retenter (elle reste dans « Problèmes », bouton Réessayer)
          if ((cur.n || 0) + 1 >= 6) await fbPut(`reelsVault/items/${body.id}/aiSkip`, true);
        }
        // Au moins un rangement d'après le texte (+ la description récupérée par le PC)
        const item = await fbGet(`reelsVault/items/${body.id}`);
        if (item && !item.ai && settings.geminiKey) await analyze(body.id, { extraDesc: body.extraDesc }, settings).catch(() => {});
        return res.status(200).json({ ok: true });
      }
    }

    if (action === 'analyze') {
      if (!settings.geminiKey) return res.status(200).json({ error: 'nokey' });
      if (!body.id) return res.status(400).json({ error: 'id manquant' });
      return res.status(200).json(await analyze(body.id, body, settings));
    }
    if (!owner) return res.status(401).json({ error: 'non autorisé' });
    if (action === 'ask') {
      if (!settings.geminiKey) return res.status(200).json({ error: 'nokey' });
      return res.status(200).json(await ask(String(body.question || '').slice(0, 500), settings));
    }
    if (action === 'playlist') return res.status(200).json(await playlist(String(body.cat || '')));
    if (action === 'assist') {
      if (!settings.geminiKey) return res.status(200).json({ error: 'nokey' });
      return res.status(200).json(await assist(body, settings));
    }
    if (action === 'ideas') {
      if (!settings.geminiKey) return res.status(200).json({ error: 'nokey' });
      return res.status(200).json(await ideas(settings));
    }
    if (action === 'multicat') {
      if (!settings.geminiKey) return res.status(200).json({ error: 'nokey' });
      return res.status(200).json(await multicat(body.ids, settings));
    }
    if (action === 'testkey') {
      const keys = geminiKeyList(settings.geminiKey);
      if (!keys.length) return res.status(200).json({ error: 'nokey' });
      // on teste chaque clé séparément pour dire laquelle marche
      let model = '', okCount = 0; const states = [];
      for (const k of keys) {
        try { const r = await gemini([k], [{ text: 'Réponds juste : OK' }], { json: false, maxTokens: 20 }); if (/ok/i.test(r.text)) { okCount++; model = model || r.model; states.push('ok'); } else states.push('bizarre'); }
        catch (e) { const m = String(e && e.message || e); states.push(/quota/i.test(m) ? 'quota' : 'erreur'); }
      }
      await fbPatch('reelsVault/settings', { keyOk: okCount ? Date.now() : null, model });
      return res.status(200).json({ ok: okCount > 0, model, keys: keys.length, okCount, states });
    }
    if (action === 'retry-all') return res.status(200).json(await retryAll(!!body.all));
    if (action === 'reset-fail' && body.id) { await fbPatch(`reelsVault/items/${body.id}`, { aiFail: null, aiSkip: null, ai: null, mediaFail: null, mediaSkip: null }); return res.status(200).json({ ok: true }); }
    return res.status(400).json({ error: 'action inconnue' });
  } catch (e) {
    const msg = String(e && e.message || e);
    return res.status(200).json({ error: /API key|API_KEY/i.test(msg) ? 'badkey' : /timeout/i.test(msg) ? 'timeout' : /quota|429|RESOURCE_EXHAUSTED|overloaded|503|UNAVAILABLE|high demand/i.test(msg) ? 'quota' : msg.slice(0, 200) });
  }
}
