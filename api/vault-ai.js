// ==================== REELS VAULT : IA (Google Gemini) ====================
// POST /api/vault-ai  { action, ... }
//   analyze  : range une vidéo (texte seul depuis l'app, ou audio + images envoyés par le PC)
//   ask      : « pose une question à ton vault »
//   playlist : crée une page publique avec les vidéos d'une catégorie
//   testkey  : vérifie la clé Gemini
//   queue / fail : réservés au programme du PC (handy_worker.py), qui télécharge les vidéos
// Accès : ton compte Google (jeton Firebase de l'app) ou le jeton du PC (reelsVault/settings/workerToken).
import { fbGet, fbPut, fbPatch, gemini, geminiKeyList, analysisPrompt, applyAnalysis, vaultNorm, vaultPickCat, vaultEmoji, FB_URL } from './_vault.js';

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
  const list = (ids || []).map(String).filter(id => items[id] && items[id].url).slice(0, 40);
  if (!list.length) return { done: [] };
  const lines = list.map(id => {
    const it = items[id], ai = it.ai || {};
    return `[${id}] ${it.title || ai.title || ''} | ${(ai.summary || it.caption || '').slice(0, 350)} | mots-clés : ${(ai.keywords || []).join(', ')}`;
  });
  const names = Object.values(cats).map(c => c && c.name).filter(Boolean);
  const prompt = `Tu ranges les vidéos sauvegardées d'un créateur francophone. Une vidéo peut parler de PLUSIEURS sujets (ex. une idée de business autour d'un outil GitHub = "Business" + "GitHub tool").
Catégories existantes : ${names.join(' | ') || '(aucune)'}
Pour chaque vidéo, donne "main" (le sujet principal) et "also" (0 à 2 autres sujets dont elle parle vraiment). Reprends EXACTEMENT une catégorie existante quand elle convient, sinon crée-en une courte (1 à 3 mots, française, réutilisable). Jamais "Divers", jamais "À trier".

Vidéos :
${lines.join('\n')}

Réponds en JSON : {"items":[{"id":"","main":"","also":[]}]}`;
  const { data } = await gemini(settings.geminiKey, [{ text: prompt }], { maxTokens: 4000, deadline: Date.now() + 50000 });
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
    done.push(id);
  }
  if (Object.keys(upd).length) await fbPatch('reelsVault', upd);
  return { done };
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
          .filter(([, it]) => it && it.url && !(it.ai && it.ai.level === 'full') && !((it.aiFail || {}).n >= 3 && Date.now() - ((it.aiFail || {}).at || 0) < 3 * 3600e3) && !it.aiSkip)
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
      if (action === 'fail') {
        const cur = (await fbGet(`reelsVault/items/${body.id}/aiFail`)) || { n: 0 };
        await fbPut(`reelsVault/items/${body.id}/aiFail`, { n: (cur.n || 0) + 1, reason: String(body.reason || '').slice(0, 200), at: Date.now() });
        // après 6 échecs, on arrête de la retenter (elle reste dans « Problèmes », bouton Réessayer)
        if ((cur.n || 0) + 1 >= 6) await fbPut(`reelsVault/items/${body.id}/aiSkip`, true);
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
    if (action === 'reset-fail' && body.id) { await fbPatch(`reelsVault/items/${body.id}`, { aiFail: null, aiSkip: null, ai: null }); return res.status(200).json({ ok: true }); }
    return res.status(400).json({ error: 'action inconnue' });
  } catch (e) {
    const msg = String(e && e.message || e);
    return res.status(200).json({ error: /API key|API_KEY/i.test(msg) ? 'badkey' : /timeout/i.test(msg) ? 'timeout' : /quota|429|RESOURCE_EXHAUSTED|overloaded|503|UNAVAILABLE|high demand/i.test(msg) ? 'quota' : msg.slice(0, 200) });
  }
}
