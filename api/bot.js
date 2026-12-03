import { vaultMeta, vaultParse, vaultPickCat, vaultEmoji, gemini, analysisPrompt, applyAnalysis } from './_vault.js';

export default async function handler(req, res) {
  // Le Webhook de Telegram utilise POST
  if (req.method !== 'POST') {
    return res.status(200).json({ message: "Bot Telegram Handy Finance. En attente de webhook." });
  }

  try {
    const body = req.body;
    
    // Telegram envoie le message dans body.message
    if (!body || !body.message) {
      return res.status(200).send('OK');
    }

    const chatId = body.message.chat.id;
    const text = body.message.text || '';

    if (!text) {
      return res.status(200).send('OK');
    }

    const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
    const FIREBASE_DB_URL = "https://bambie237iq-default-rtdb.firebaseio.com/";
// Accès serveur à la base sécurisée : secret de base de données dans Vercel (FIREBASE_DB_SECRET)
const FB_AUTH = process.env.FIREBASE_DB_SECRET ? `?auth=${encodeURIComponent(process.env.FIREBASE_DB_SECRET)}` : '';

    // Fonction pour renvoyer un message sur Telegram
    const sendMessage = async (msg) => {
      if(!TELEGRAM_TOKEN) return;
      await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: msg, parse_mode: 'Markdown' })
      });
    };

    const lowerText = text.toLowerCase();

    // -- REELS VAULT : un lien (TikTok, Reel, Short…) suivi d'un mot = rangé dans cette catégorie --
    const vaultBase = `${FIREBASE_DB_URL}reelsVault`;
    const escH = v => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const sendHtml = async (msg) => {
      if (!TELEGRAM_TOKEN) return;
      await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: msg, parse_mode: 'HTML', disable_web_page_preview: true })
      });
    };
    const vaultCats = async () => (await (await fetch(`${vaultBase}/cats.json${FB_AUTH}`)).json()) || {};
    const ensureCat = async (pick, cats) => {
      if (pick.slug === 'a-trier' || cats[pick.slug]) return;
      await fetch(`${vaultBase}/cats/${pick.slug}.json${FB_AUTH}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: pick.name, emoji: vaultEmoji(pick.name), createdAt: Date.now() }) });
      cats[pick.slug] = { name: pick.name, emoji: vaultEmoji(pick.name) };
    };
    const catLabel = (slug, cats) => slug === 'a-trier' ? '📥 À trier' : `${(cats[slug] || {}).emoji || vaultEmoji((cats[slug] || {}).name || slug)} ${(cats[slug] || {}).name || slug}`;

    // Réponse à un message « rangée » du bot : le mot écrit devient la nouvelle catégorie
    const replied = body.message.reply_to_message && body.message.reply_to_message.text || '';
    const repliedId = (replied.match(/réf\. (v[a-z0-9]+)/) || [])[1];
    if (repliedId && !/https?:\/\//.test(text)) {
      const cats = await vaultCats();
      const pick = vaultPickCat(text.trim().slice(0, 40), cats);
      await ensureCat(pick, cats);
      const r = await fetch(`${vaultBase}/items/${repliedId}/cat.json${FB_AUTH}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pick.slug) });
      await fetch(`${vaultBase}/items/${repliedId}/catBy.json${FB_AUTH}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify('user') });
      await sendHtml(r.ok ? `✅ Déplacée dans <b>${escH(catLabel(pick.slug, cats))}</b>` : '⚠️ Impossible de déplacer cette vidéo.');
      return res.status(200).send('OK');
    }

    const links = vaultParse(text);
    if (links.length) {
      const cats = await vaultCats();
      const settings = (await (await fetch(`${vaultBase}/settings.json${FB_AUTH}`)).json()) || {};
      const lines = [];
      for (const l of links.slice(0, 10)) {
        const pick = vaultPickCat(l.label, cats);
        await ensureCat(pick, cats);
        let meta = { url: l.url, platform: 'web', title: '', author: '', thumb: '' };
        try { meta = await vaultMeta(l.url); } catch (e) {}
        const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const caption = text.replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
        const item = { url: meta.url || l.url, platform: meta.platform, title: meta.title || '', author: meta.author || '', thumb: meta.thumb || '',
          caption: links.length === 1 && caption !== l.label ? caption : '', cat: pick.slug, catBy: l.label ? 'word' : 'none', note: '', seen: false, fav: false, createdAt: Date.now(), via: 'telegram', metaAt: Date.now() };
        const r = await fetch(`${vaultBase}/items/${id}.json${FB_AUTH}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item) });
        // IA (Gemini, clé gratuite) : range d'après le titre et la description ; le PC écoutera la vidéo ensuite
        let aiCat = false, aiSum = '';
        if (r.ok && settings.geminiKey && links.length <= 3) {
          try {
            const names = Object.entries(cats).filter(([s]) => s !== 'a-trier').map(([, c]) => c.name).filter(Boolean);
            const { data, model } = await gemini(settings.geminiKey, [{ text: analysisPrompt(item, names, 'text') }], { maxTokens: 1500 });
            const patch = await applyAnalysis(id, item, cats, data, 'text', model);
            if (patch.cat && patch.cat !== pick.slug) { pick.slug = patch.cat; pick.isNew = false; aiCat = true; }
            if (patch.ai && patch.ai.summary) aiSum = `\n<i>${escH(patch.ai.summary.slice(0, 200))}</i>`;
          } catch (e) { /* l'IA n'a pas répondu : la vidéo reste rangée */ }
        }
        lines.push(r.ok
          ? `✅ <b>${escH(catLabel(pick.slug, cats))}</b>${aiCat ? ' 🤖' : ''}${pick.isNew ? ' (nouvelle)' : ''}\n${escH((meta.title || meta.url || l.url).slice(0, 90))}${meta.author ? ' · @' + escH(meta.author) : ''}${aiSum}\nréf. ${id}`
          : `⚠️ Impossible d'enregistrer ${escH(l.url)}`);
      }
      const inbox = links.some(l => !l.label) && !settings.geminiKey;
      await sendHtml(`🎬 <b>Reels Vault</b>\n\n${lines.join('\n\n')}${inbox ? '\n\n💡 Ajoute un mot après le lien (ex : <code>musique</code>) pour choisir la catégorie, ou <b>réponds à ce message</b> avec le mot.' : ''}`);
      return res.status(200).send('OK');
    }
    
    if (lowerText === '/start') {
      await sendMessage("👋 *Bienvenue sur Handy Finance Bot !*\n\nPour une transaction, envoyez UNE SEULE LIGNE, par exemple :\n👉 `Depense 5000 Repas`\n👉 `Entree 15000 Cadeau`\n\nPour un abonnement, envoyez :\n👉 `Abo Netflix 1 Rouge Jean`\n\n🎬 *Reels Vault* : envoyez un lien suivi de sa catégorie :\n👉 `https://vm.tiktok.com/... musique`");
      return res.status(200).send('OK');
    }

    // -- GESTION DES ABONNEMENTS --
    if (lowerText.startsWith('abo ') || lowerText.startsWith('abonnement ')) {
       const parts = text.split(' ').filter(p => p.trim() !== '');
       // Format attendu : Abo [Service] [Compte] [Profil(si Netflix)] [Nom...]
       // Ex: Abo Netflix 1 Rouge Jean Dupont
       // Ex: Abo Spotify 2 Paul
       if (parts.length < 4) {
           await sendMessage("❌ *Erreur de format d'abonnement.*\nExemple : `Abo Netflix 1 Rouge Jean`\nExemple : `Abo Spotify 2 Paul`");
           return res.status(200).send('OK');
       }
       
       const serviceRaw = parts[1].toLowerCase();
       let service = '';
       if (serviceRaw.includes('netflix')) service = 'netflix';
       else if (serviceRaw.includes('spotify')) service = 'spotify';
       else if (serviceRaw.includes('prime')) service = 'prime';
       else if (serviceRaw.includes('proton')) service = 'proton';
       else {
           await sendMessage("❌ *Service inconnu.* Utilisez Netflix, Spotify, Prime, ou Proton.");
           return res.status(200).send('OK');
       }
       
       const account = parseInt(parts[2], 10) || 1;
       let profile = null;
       let nameIndex = 3;
       
       if (service === 'netflix') {
           profile = parts[3];
           nameIndex = 4;
       }
       
       const name = parts.slice(nameIndex).join(' ');
       if (!name) {
           await sendMessage("❌ *Nom manquant.* Veuillez préciser le nom du client.");
           return res.status(200).send('OK');
       }

       const date = new Date();
       const cameroonTime = new Date(date.getTime() + (60 * 60 * 1000));
       const dateStr = cameroonTime.toISOString().split('T')[0];

       const subClient = {
           id: Date.now().toString(),
           service: service,
           account: account,
           profile: profile,
           name: name,
           status: "Okay",
           start: dateStr,
           end: "",
           duration: "01Mois",
           code: "Via Telegram"
       };

       const subUrl = `${FIREBASE_DB_URL}userData/subscriptions.json${FB_AUTH}`; // l'app lit sous /userData
       const fetchRes = await fetch(subUrl);
       let subs = await fetchRes.json() || [];
       if (!Array.isArray(subs)) subs = Object.values(subs);
       
       subs.push(subClient);
       
       const putRes = await fetch(subUrl, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(subs) });
       
       if (putRes.ok) {
           await sendMessage(`✅ *Abonnement enregistré !*\n\n📺 Service : ${service.toUpperCase()} (Compte ${account})\n👤 Client : ${name}\n\nOuvrez l'application pour modifier les dates ou la facturation.`);
       } else {
           await sendMessage("⚠️ *Erreur serveur* : Impossible d'enregistrer l'abonnement.");
       }
       return res.status(200).send('OK');
    }

    // -- GESTION DES FINANCES (Le code existant) --
    let type = '';
    if (lowerText.includes('depense') || lowerText.includes('dépense') || lowerText.includes('sortie') || lowerText.includes('retrait')) {
      type = 'expense';
    } else if (lowerText.includes('entree') || lowerText.includes('entrée') || lowerText.includes('entré') || lowerText.includes('entre') || lowerText.includes('ajout') || lowerText.includes('revenu')) {
      type = 'income';
    } else if (lowerText.includes('banque')) {
      type = 'bank';
    } else if (lowerText.includes('mobile') || lowerText.includes('momo') || lowerText.includes('om')) {
      type = 'mobile';
    } else {
      await sendMessage("❌ *Erreur* : Je n'ai pas compris le type d'opération.\n\nCommencez votre message par `Dépense`, `Entrée`, `Banque` ou `Mobile`.");
      return res.status(200).send('OK');
    }

    // Extraire le premier nombre trouvé pour le montant
    const amountMatch = text.match(/\d+/);
    if (!amountMatch) {
      await sendMessage(`❌ *Erreur* : Aucun montant trouvé.\n\nEssayez : \`${type === 'expense' ? 'Dépense' : 'Entrée'} 5000 Motif\``);
      return res.status(200).send('OK');
    }
    const amount = parseInt(amountMatch[0], 10);
    
    // Le reste du texte devient le libellé
    const words = text.split(' ');
    const labelWords = words.filter(w => {
      const lw = w.toLowerCase();
      return lw !== 'dépense' && lw !== 'depense' && lw !== 'sortie' && lw !== 'retrait' &&
             lw !== 'entrée' && lw !== 'entree' && lw !== 'entré' && lw !== 'entre' && lw !== 'ajout' && lw !== 'revenu' &&
             lw !== 'banque' && lw !== 'mobile' && lw !== 'momo' && lw !== 'om' &&
             w !== amountMatch[0];
    });
    
    let defaultLabel = "Divers";
    if (type === 'expense') defaultLabel = "Dépense Diverse";
    if (type === 'income') defaultLabel = "Entrée Diverse";
    if (type === 'bank') defaultLabel = "Opération Bancaire";
    if (type === 'mobile') defaultLabel = "Opération Mobile Money";
    
    const label = labelWords.join(' ').trim() || defaultLabel;

    // Date actuelle du Cameroun (UTC+1)
    const date = new Date();
    const cameroonTime = new Date(date.getTime() + (60 * 60 * 1000)); 
    const year = cameroonTime.getFullYear();
    const month = cameroonTime.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`; // même format que l'app (YYYY-MM)
    const dateStr = cameroonTime.toISOString().split('T')[0];

    // Création de l'objet transaction
    const tx = {
      id: Date.now().toString(),
      type: type,
      amount: amount,
      label: label,
      justification: "Via Telegram Bot 🤖",
      day: cameroonTime.getDate(),
      date: dateStr
    };

    // Firebase REST API - Fetch puis PUT pour préserver la structure tableau
    const monthUrl = `${FIREBASE_DB_URL}userData/transactions/${monthKey}.json${FB_AUTH}`;
    
    const fetchRes = await fetch(monthUrl);
    let currentTxs = await fetchRes.json();
    
    if (!currentTxs) {
      currentTxs = [];
    } else if (!Array.isArray(currentTxs)) {
      currentTxs = Object.values(currentTxs);
    }
    
    currentTxs.push(tx);
    
    const putRes = await fetch(monthUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(currentTxs)
    });

    if (putRes.ok) {
      const typeStr = type === 'expense' ? '🔴 Dépense' : (type === 'income' ? '🟢 Entrée' : (type === 'bank' ? '🏦 Banque' : '📱 Mobile'));
      await sendMessage(`✅ *Opération enregistrée !*\n\nType: ${typeStr}\nMontant: ${amount} F\nLibellé: ${label}`);
    } else {
      const errorText = await putRes.text();
      console.error("Firebase PUT error:", putRes.status, errorText);
      await sendMessage("⚠️ *Erreur serveur* : Impossible d'enregistrer dans Firebase. Avez-vous bien créé la base de données Firebase et configuré les règles d'accès ? (Code: " + putRes.status + ")");
    }

    return res.status(200).send('OK');

  } catch (error) {
    console.error("Erreur Webhook Telegram :", error);
    return res.status(200).send('OK'); // Toujours renvoyer 200 pour éviter que Telegram ne boucle
  }
}
