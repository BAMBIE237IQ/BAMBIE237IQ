// ==================== REELS VAULT : outils partagés (serveur) ====================
// Utilisé par api/vault-meta.js (l'app demande titre / auteur / miniature d'un lien)
// et par api/bot.js (un lien envoyé au bot Telegram est rangé directement dans le vault).
// Le préfixe « _ » empêche Vercel d'en faire une route publique.

const UA_BROWSER = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const UA_PREVIEW = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

export function platformOf(url) {
  const h = (() => { try { return new URL(url).hostname.replace(/^www\.|^m\./, ''); } catch (e) { return ''; } })();
  if (/tiktok\.com$/.test(h)) return 'tiktok';
  if (/instagram\.com$|instagr\.am$/.test(h)) return 'instagram';
  if (/youtube\.com$|youtu\.be$/.test(h)) return 'youtube';
  if (/facebook\.com$|fb\.watch$|fb\.com$/.test(h)) return 'facebook';
  if (/(^|\.)x\.com$|twitter\.com$/.test(h)) return 'x';
  if (/pinterest\.|pin\.it$/.test(h)) return 'pinterest';
  if (/vimeo\.com$/.test(h)) return 'vimeo';
  if (/threads\.(net|com)$/.test(h)) return 'threads';
  if (/snapchat\.com$/.test(h)) return 'snapchat';
  if (/linkedin\.com$/.test(h)) return 'linkedin';
  return 'web';
}

// Liens « courts » (vm.tiktok.com, youtu.be, pin.it…) -> adresse complète ; on retire le pistage.
export function cleanUrl(url) {
  try {
    const u = new URL(url);
    const keep = new Set(['v', 'list', 't', 'id', 'story_fbid', 'fbid']);
    [...u.searchParams.keys()].forEach(k => { if (!keep.has(k)) u.searchParams.delete(k); });
    u.hash = '';
    let s = u.toString();
    if (s.endsWith('?')) s = s.slice(0, -1);
    return s;
  } catch (e) { return url; }
}

async function get(url, opts = {}, ms = 7000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { redirect: 'follow', ...opts, signal: ctl.signal }); }
  finally { clearTimeout(t); }
}

async function resolveShort(url) {
  if (!/\/\/(vm|vt)\.tiktok\.com|tiktok\.com\/t\/|pin\.it\/|fb\.watch\/|instagr\.am\/|\/\/t\.co\/|snapchat\.com\/t\/|facebook\.com\/share\//.test(url)) return url;
  try { const r = await get(url, { headers: { 'User-Agent': UA_BROWSER } }); return r.url || url; } catch (e) { return url; }
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
}

function ogFrom(html) {
  const pick = (...names) => {
    for (const n of names) {
      const re = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, 'i');
      const m = html.match(re);
      if (m) return decodeHtml(m[1] || m[2] || '');
    }
    return '';
  };
  const title = pick('og:title', 'twitter:title') || decodeHtml((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '');
  return { title, desc: pick('og:description', 'twitter:description', 'description'), thumb: pick('og:image', 'twitter:image'), site: pick('og:site_name') };
}

function oembedUrl(platform, url) {
  const u = encodeURIComponent(url);
  if (platform === 'tiktok') return `https://www.tiktok.com/oembed?url=${u}`;
  if (platform === 'youtube') return `https://www.youtube.com/oembed?format=json&url=${u}`;
  if (platform === 'vimeo') return `https://vimeo.com/api/oembed.json?url=${u}`;
  if (platform === 'x') return `https://publish.twitter.com/oembed?omit_script=1&url=${u}`;
  if (platform === 'pinterest') return `https://www.pinterest.com/oembed.json?url=${u}`;
  return '';
}

export function youtubeId(url) {
  const m = String(url).match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/);
  return m ? m[1] : '';
}

// Titre, auteur, miniature. Ne lève jamais d'erreur : au pire on renvoie seulement la plateforme.
export async function vaultMeta(rawUrl) {
  let url = await resolveShort(rawUrl);
  url = cleanUrl(url);
  const platform = platformOf(url);
  const out = { url, platform, title: '', author: '', thumb: '' };

  const oe = oembedUrl(platform, url);
  if (oe) {
    try {
      const r = await get(oe, { headers: { 'User-Agent': UA_BROWSER } });
      if (r.ok) {
        const j = await r.json();
        out.title = j.title || '';
        out.author = j.author_name || j.author_unique_id || '';
        out.thumb = j.thumbnail_url || '';
        if (platform === 'x' && j.html) out.title = decodeHtml(j.html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 200);
      }
    } catch (e) { /* on tente la page elle-même */ }
  }
  if (platform === 'youtube') {
    const id = youtubeId(url);
    if (id) out.thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;   // ne périme jamais
  }

  if (!out.title || !out.thumb) {
    try {
      const r = await get(url, { headers: { 'User-Agent': platform === 'instagram' || platform === 'facebook' ? UA_PREVIEW : UA_BROWSER, 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8' } });
      if (r.ok) {
        const html = (await r.text()).slice(0, 1500000);
        const og = ogFrom(html);
        if (platform === 'tiktok') {
          const js = k => { const m = html.match(new RegExp('"' + k + '":"((?:[^"\\\\]|\\\\.)+)"')); try { return m ? JSON.parse('"' + m[1] + '"') : ''; } catch (e) { return ''; } };
          og.title = og.title && !/^TikTok/i.test(og.title) ? og.title : js('desc');
          og.thumb = js('originCover') || js('cover') || og.thumb;
          if (!out.author) out.author = js('uniqueId') || js('nickname');
        }
        if (!out.title) out.title = og.title || og.desc || '';
        if (!out.thumb) out.thumb = og.thumb || '';
        if (!out.author && platform === 'instagram') {
          const m = (og.title || og.desc).match(/^([\w.]+) (?:on|sur) Instagram/i) || (og.desc || '').match(/- ([\w.]+) (?:le|on) /) || url.match(/instagram\.com\/([\w.]+)\/(?:reel|p)\//);
          out.author = (m && m[1]) || '';
        }
      }
    } catch (e) { /* page inaccessible : tant pis */ }
  }
  if (!out.author) {
    const m = url.match(/tiktok\.com\/@([\w.-]+)/) || url.match(/instagram\.com\/([\w.]+)\/(?:reel|p)\//);
    if (m) out.author = m[1];
  }
  // Titres d'Instagram du genre « 12K likes, 30 comments - nom on …: "texte" »
  out.title = out.title.replace(/^[\d.,KkMm\s]+ (?:likes?|J’aime|J'aime), [\d.,KkMm\s]+ comment\w* - /i, '')
    .replace(/^[\d.,\s]+[KkMm]?\s*(?:vues|views)[^|]*\|\s*/i, '')
    .replace(/^[\w.]+ (?:on|sur) Instagram ?: ?["“]?/i, '').replace(/["”]$/, '').replace(/\s+/g, ' ').trim().slice(0, 220);
  out.author = String(out.author).replace(/^@/, '').trim().slice(0, 60);
  return out;
}

// ---------- Catégories (même règle que l'app : js/vault.js) ----------
export function vaultNorm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/(\w{3,})s\b/g, '$1');
}
export function vaultSlug(s) { return vaultNorm(s).replace(/ /g, '-').slice(0, 40) || 'a-trier'; }

const EMOJI_RULES = [
  [/musi|\bson\b|beat|chanson|rap|afro|playlist|audio/, '🎵'], [/motion|anim|after ?effect/, '🎬'], [/design|graphi|logo|typo|\bui\b|\bux\b/, '🎨'],
  [/montage|edit|capcut|premiere|transition/, '✂️'], [/video|film|cine|camera|tournage/, '🎥'], [/photo/, '📷'],
  [/cuisine|recette|food|manger|plat/, '🍳'], [/sport|muscu|fitness|gym|workout/, '💪'], [/sante|bien etre|medit/, '🧘'],
  [/\bia\b|\bai\b|claude|gpt|chatgpt|prompt/, '🤖'], [/code|\bdev|program|\bweb\b|tech/, '💻'], [/business|vente|marketing|argent|finance|crypto/, '💼'],
  [/humour|drole|meme|blague/, '😂'], [/voyage|lieu|visite|tourisme/, '✈️'], [/mode|style|tenue|outfit/, '👗'],
  [/tuto|astuce|apprendre|cours|formation/, '📚'], [/inspi|idee|motivation/, '💡'], [/danse/, '💃'], [/anglais|langue/, '🗣️'], [/trier|inbox/, '📥']
];
export function vaultEmoji(name) {
  const n = ' ' + vaultNorm(name) + ' ';
  for (const [re, e] of EMOJI_RULES) if (re.test(n)) return e;
  return '🏷️';
}

// Texte libre -> [{ url, label }]. Le mot écrit APRÈS le lien est la catégorie ;
// s'il n'y a rien après, un mot court écrit AVANT le lien compte aussi.
export function vaultParse(text) {
  const src = String(text || '');
  // Un lien s'arrête à un espace ou au « http » du lien suivant : des liens collés l'un contre l'autre sont séparés tout seuls.
  const re = /(https?:\/\/(?:(?!https?:\/\/)[^\s<>"'])+|(?<![\w.@/])(?:www\.)?(?:vm\.|vt\.)?(?:tiktok|instagram|youtube|youtu|facebook|fb|pinterest|pin|vimeo|x|twitter|threads|snapchat|t)\.(?:com|be|watch|net|it|co|fr)\/(?:(?!https?:\/\/)[^\s<>"'])+)/gi;
  const hits = [];
  let m;
  while ((m = re.exec(src))) hits.push({ raw: m[0], start: m.index, end: m.index + m[0].length });
  const clean = s => s.replace(/#[\wÀ-ɏ]+/g, ' ').replace(/[\s,;:|/\\\-–—>·•.!?()[\]{}"'«»]+/g, ' ').trim();
  return hits.map((h, i) => {
    let url = h.raw.replace(/[),.;!?»"']+$/, '');
    if (!/^https?:/i.test(url)) url = 'https://' + url;
    const after = clean(src.slice(h.end, i + 1 < hits.length ? hits[i + 1].start : src.length));
    const before = i === 0 ? clean(src.slice(0, h.start)) : '';
    let label = after;
    if (!label && before && before.split(' ').length <= 4) label = before;
    if (label.split(' ').length > 5) label = label.split(' ').slice(0, 5).join(' ');
    return { url, label: label.slice(0, 40) };
  });
}

// Choisit la catégorie : même nom (sans accents ni pluriel) ou début d'un nom existant (« motion » -> « Motion design »).
export function vaultPickCat(label, cats) {
  if (!label) return { slug: 'a-trier', name: 'À trier', isNew: false };
  const n = vaultNorm(label);
  const list = Object.entries(cats || {}).map(([slug, c]) => ({ slug, name: c.name || slug, n: vaultNorm(c.name || slug) }));
  const exact = list.find(c => c.n === n || c.slug === vaultSlug(label));
  if (exact) return { slug: exact.slug, name: exact.name, isNew: false };
  if (n.length >= 4) {
    const pre = list.find(c => c.n.startsWith(n + ' ') || n.startsWith(c.n + ' '));
    if (pre) return { slug: pre.slug, name: pre.name, isNew: false };
  }
  const name = label.charAt(0).toUpperCase() + label.slice(1);
  return { slug: vaultSlug(label), name, isNew: true };
}

// ==================== IA (Google Gemini, clé gratuite) ====================
// La clé est rangée par toi dans Handy (Reels Vault → Analyse IA) : reelsVault/settings/geminiKey.
// Rien ne passe par Claude.
export const FB_URL = 'https://bambie237iq-default-rtdb.firebaseio.com/';
export const FB_AUTH = process.env.FIREBASE_DB_SECRET ? `?auth=${encodeURIComponent(process.env.FIREBASE_DB_SECRET)}` : '';
export async function fbGet(path) { const r = await fetch(`${FB_URL}${path}.json${FB_AUTH}`); return r.ok ? r.json() : null; }
export async function fbPut(path, val) { return fetch(`${FB_URL}${path}.json${FB_AUTH}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(val) }); }
export async function fbPatch(path, val) { return fetch(`${FB_URL}${path}.json${FB_AUTH}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(val) }); }

// Plusieurs clés possibles (une par ligne) : on bascule sur la suivante quand l'une est saturée.
export function geminiKeyList(v) {
  return String(v || '').split(/[\s,;]+/).map(k => k.trim()).filter(k => k.length > 10);
}
const GEMINI_FALLBACK = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest'];
const modelCache = new Map();   // clé -> { at, list }
// Google retire des modèles de temps en temps : on lui demande la liste de ceux que TA clé peut utiliser.
async function geminiModels(key) {
  const c = modelCache.get(key);
  if (c && Date.now() - c.at < 30 * 60000) return c.list;
  let list = [];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
    const j = await r.json().catch(() => ({}));
    const ver = n => (n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1] * 1;
    list = (j.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(n => /^gemini-[\w.-]*flash/.test(n) && !/(image|tts|live|audio|embed|exp|thinking|robotics|computer|preview-\d{2}-\d{2})/.test(n))
      .sort((x, y) => (/lite/.test(x) - /lite/.test(y)) || (/latest/.test(y) - /latest/.test(x)) || (ver(y) - ver(x)))
      .slice(0, 4);
  } catch (e) { /* on garde la liste de secours */ }
  list = list.length ? list : GEMINI_FALLBACK;
  modelCache.set(key, { at: Date.now(), list });
  return list;
}
async function geminiOne(key, parts, { json = true, maxTokens = 4096, deadline = 0 } = {}) {
  let lastErr = '';
  const errs = [];
  for (const model of await geminiModels(key)) {
    // une limite de temps : mieux vaut un message clair qu'un « HTTP 504 » de Vercel
    const left = deadline ? deadline - Date.now() : 0;
    if (deadline && left < 4000) { errs.push('temps dépassé'); lastErr = 'timeout'; break; }
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      // la clé passe dans l'en-tête : marche avec tous les formats de clé Google
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) }
      }),
      ...(deadline ? { signal: AbortSignal.timeout(left) } : {})
    }).catch(e => { if (deadline) throw new Error('timeout'); throw e; });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      const txt = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join('');
      if (!json) return { text: txt, model };
      try { return { data: JSON.parse(txt.replace(/^```(?:json)?\s*|\s*```$/g, '')), model }; }
      catch (e) { lastErr = 'réponse illisible'; continue; }
    }
    lastErr = (j.error && j.error.message) || `HTTP ${r.status}`;
    errs.push(`${model}: ${lastErr.slice(0, 90)}`);
    if (r.status === 404) modelCache.delete(key);       // modèle retiré : on redemande la liste la prochaine fois
    if (r.status === 400 && /API key/i.test(lastErr)) break;      // clé fausse : inutile d'essayer d'autres modèles
    if (r.status !== 404 && r.status !== 429 && r.status !== 503) break;
  }
  throw new Error(errs.length > 1 ? errs.join(' | ') : (lastErr || 'Gemini indisponible'));
}

// Essaie chaque clé à son tour. Quota atteint -> clé suivante. Toutes saturées -> on signale 'quota'.
export async function gemini(keys, parts, opts = {}) {
  const list = Array.isArray(keys) ? keys : geminiKeyList(keys);
  if (!list.length) throw new Error('nokey');
  let quota = false, lastErr = '';
  for (let i = 0; i < list.length; i++) {
    try { const r = await geminiOne(list[i], parts, opts); return { ...r, keyIndex: i }; }
    catch (e) {
      const m = String(e && e.message || e); lastErr = m;
      if (/timeout/i.test(m)) throw new Error('timeout');
      if (/quota|429|RESOURCE_EXHAUSTED|overloaded|503|UNAVAILABLE|high demand/i.test(m)) { quota = true; continue; }  // clé suivante
      if (/API key|API_KEY|invalid/i.test(m) && list.length > 1) continue;   // clé fausse parmi d'autres : on tente les suivantes
      throw e;
    }
  }
  throw new Error(quota ? 'quota' : lastErr || 'Gemini indisponible');
}

// Prompt d'analyse : catégorie + résumé concret + mots-clés + transcription
export function analysisPrompt(item, catNames, mode) {
  return `Tu ranges des vidéos sauvegardées (TikTok, Reels, Shorts, Pinterest, X, Facebook, Snapchat) dans le coffre personnel d'un créateur francophone.
${mode === 'full' ? "Tu reçois l'AUDIO de la vidéo et quelques IMAGES tirées de la vidéo. Écoute ce qui est dit, regarde les images (texte affiché à l'écran, logiciel montré, plat, lieu, style visuel) : si la vidéo n'a pas de paroles, base-toi sur les images, la musique et la description." : "Tu n'as que le titre et la description (pas le son) : déduis au mieux."}

Lien : ${item.url}
Plateforme : ${item.platform || ''}
Auteur : ${item.author || ''}
Titre / description : ${(item.title || '').slice(0, 1500)}
Texte partagé : ${(item.caption || '').slice(0, 800)}
${item.extraDesc ? 'Description complète : ' + String(item.extraDesc).slice(0, 2500) : ''}

Catégories existantes : ${catNames.length ? catNames.join(' | ') : '(aucune)'}

Règles :
- "category" : reprends EXACTEMENT une catégorie existante si elle convient. Sinon crée-en une courte (1 à 3 mots, en français, générale et réutilisable, ex : "Musique", "Motion design", "Cuisine", "Business"). Jamais "Divers".
- "also" : 0 à 2 AUTRES catégories dont la vidéo parle aussi (une vidéo peut toucher plusieurs sujets : ex. une idée de business autour d'un outil GitHub -> category "Business", also ["GitHub tool"]). Mêmes règles que "category" (reprends une catégorie existante si elle convient). [] si la vidéo ne parle que d'un sujet.
- "summary" : 2 à 4 phrases CONCRÈTES en français : ce qu'on apprend ou voit, avec les noms cités (outils, logiciels, sons/musiques, lieux, prix, étapes). Pas de généralités.
- "keywords" : 4 à 8 mots-clés courts en français (thèmes, outils, noms), sans #.
- "title" : un titre court et parlant en français (max 70 caractères).
- "transcript" : ${mode === 'full' ? "la transcription fidèle de ce qui est dit (langue d'origine), vide s'il n'y a pas de paroles. Maximum 3500 caractères." : 'chaîne vide.'}
- "music" : le titre / l'artiste de la musique si tu le reconnais ou s'il est affiché, sinon "".
- "speech" : true s'il y a des paroles, sinon false.
- "idea" : en UNE phrase, l'idée concrète à retenir ou à refaire (ex : "Vendre des templates Notion sur Gumroad"). "" si la vidéo n'apporte rien d'actionnable.
- "steps" : 0 à 8 étapes concrètes montrées ou expliquées, dans l'ordre (phrases courtes). [] s'il n'y en a pas.
- "tools" : 0 à 8 outils, sites, logiciels, dépôts GitHub, livres ou liens cités (le nom tel quel, avec l'adresse si elle est donnée).

Réponds uniquement en JSON : {"category":"","also":[],"idea":"","steps":[],"tools":[],"title":"","summary":"","keywords":[],"transcript":"","music":"","speech":false}`;
}

// Fiche pratique : l'idée à retenir, les étapes, les outils cités
export function vaultFiche(d) {
  const list = (v, n, len) => (Array.isArray(v) ? v : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, n).map(x => x.slice(0, len));
  return { idea: String(d.idea || '').slice(0, 240), steps: list(d.steps, 8, 220), tools: list(d.tools, 8, 160), at: Date.now() };
}

// Applique le résultat : la catégorie choisie à la main (ou par un mot) n'est jamais changée par l'IA
export async function applyAnalysis(id, item, cats, data, mode, model) {
  const ai = {
    level: mode, at: Date.now(), model,
    title: String(data.title || '').slice(0, 120),
    summary: String(data.summary || '').slice(0, 1200),
    keywords: (Array.isArray(data.keywords) ? data.keywords : []).map(k => String(k).replace(/^#/, '').trim()).filter(Boolean).slice(0, 10),
    transcript: String(data.transcript || '').slice(0, 6000),
    music: String(data.music || '').slice(0, 120),
    speech: !!data.speech,
    suggested: String(data.category || '').slice(0, 40),
    alsoSuggested: (Array.isArray(data.also) ? data.also : []).map(c => String(c).slice(0, 40)).filter(Boolean).slice(0, 2)
  };
  const patch = { ai, fiche: vaultFiche(data) };
  if (!item.title && ai.title) patch.title = ai.title;
  const locked = item.catBy === 'user' || item.catBy === 'word';
  if (!locked && ai.suggested) {
    const pick = vaultPickCat(ai.suggested, cats);
    if (pick.isNew) { await fbPut(`reelsVault/cats/${pick.slug}`, { name: pick.name, emoji: vaultEmoji(pick.name), createdAt: Date.now(), byAI: true }); cats[pick.slug] = { name: pick.name }; }
    patch.cat = pick.slug; patch.catBy = 'ai';
  }
  // autres sujets de la vidéo (sauf si tu as déjà choisi toi-même)
  if (item.alsoBy !== 'user') {
    const main = patch.cat || item.cat;
    const also = [];
    for (const name of ai.alsoSuggested) {
      const pick = vaultPickCat(name, cats);
      if (pick.slug === 'a-trier' || pick.slug === main || also.includes(pick.slug)) continue;
      if (pick.isNew) { await fbPut(`reelsVault/cats/${pick.slug}`, { name: pick.name, emoji: vaultEmoji(pick.name), createdAt: Date.now(), byAI: true }); cats[pick.slug] = { name: pick.name }; }
      also.push(pick.slug);
    }
    patch.also = also.length ? also : null; patch.alsoAt = Date.now();
  }
  await fbPatch(`reelsVault/items/${id}`, patch);
  return patch;
}
