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
  if (!/\/\/(vm|vt)\.tiktok\.com|tiktok\.com\/t\/|pin\.it\/|fb\.watch\/|instagr\.am\//.test(url)) return url;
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
  const re = /(https?:\/\/[^\s<>"']+|(?<![\w.@/])(?:www\.)?(?:vm\.|vt\.)?(?:tiktok|instagram|youtube|youtu|facebook|fb|pinterest|vimeo|x|twitter|threads)\.(?:com|be|watch|net|it)\/[^\s<>"']+)/gi;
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
