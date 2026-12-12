// Rappel quotidien des abonnements (Vercel Cron, 07:00 UTC = 08:00 au Cameroun).
// Envoie une notification push sur chaque téléphone abonné aux rappels :
// à J-5, le jour même (J-0), et pour les abonnements expirés depuis moins de 3 jours.
import webpush from 'web-push';

const FIREBASE_DB_URL = "https://bambie237iq-default-rtdb.firebaseio.com/";
// Accès serveur à la base sécurisée : secret de base de données dans Vercel (FIREBASE_DB_SECRET)
const FB_AUTH = process.env.FIREBASE_DB_SECRET ? `?auth=${encodeURIComponent(process.env.FIREBASE_DB_SECRET)}` : '';
// Clé publique VAPID (la même que dans js/notifications.js). La clé privée est dans Vercel : VAPID_PRIVATE_KEY.
const VAPID_PUBLIC_KEY = "BADrdDsq0XOHsky2PafVKaweQwMNwbHpOxWHVu-MxeZYy-KxenIVlE35EgW7z6h2zOigZsHzgsefnZbauBR9zdU";
const APP_URL = "https://bambie-237-iq.vercel.app";
const INACTIVE = /annul|stop|inactif|termin|fini|rembours/i;
const SERVICES = { netflix: 'Netflix', spotify: 'Spotify', prime: 'Prime Video', proton: 'ProtonVPN' };

// Date du jour au Cameroun (UTC+1), à minuit, en UTC pour comparer avec "YYYY-MM-DD"
function todayCameroonUTC() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function collectAlerts(subs, names) {
  const today = todayCameroonUTC();
  const out = { j0: [], j5: [], expired: [], relance: [] };
  for (const c of subs) {
    if (!c || !c.end) continue;
    if (c.duration && /life|vie/i.test(c.duration)) continue;
    if (c.status && INACTIVE.test(c.status)) continue;
    // Rappel personnalisé : X jours avant la fin (si défini, s'active exactement ce jour-là)
    if (c.remindDaysBefore != null) {
      const [y2, m2, d2] = String(c.end).split('-').map(Number);
      if (y2) {
        const diffEnd = Math.round((Date.UTC(y2, m2 - 1, d2) - today) / 86400000);
        if (diffEnd === c.remindDaysBefore) {
          const sv = names.services[c.service]?.name || SERVICES[c.service] || c.service || '';
          out.relance.push(`${c.name || 'Client'} (${sv})`);
        }
      }
    }
    const [y, m, d] = String(c.end).split('-').map(Number);
    if (!y || !m || !d) continue;
    const diff = Math.round((Date.UTC(y, m - 1, d) - today) / 86400000);
    // Nom personnalisé du compte (onglet Abonnements) s'il existe, sinon "Service N"
    const svc = names.services[c.service]?.name || SERVICES[c.service] || c.service || '';
    const acc = c.account ? (names.accounts[`${c.service}_${c.account}`] || `${svc} ${c.account}`) : svc;
    const who = `${c.name || 'Client'} (${acc}${c.profile ? ' ' + c.profile : ''})`;
    if (diff === 0) out.j0.push(who);
    else if (diff === 5) out.j5.push(who);
    else if (diff < 0 && diff >= -3) out.expired.push(who);
  }
  return out;
}

function buildNotification(a) {
  const parts = [];
  if (a.relance && a.relance.length) parts.push(`À relancer aujourd'hui : ${a.relance.join(', ')}`);
  if (a.j0.length) parts.push(`Se termine aujourd'hui : ${a.j0.join(', ')}`);
  if (a.j5.length) parts.push(`Fin dans 5 jours : ${a.j5.join(', ')}`);
  if (a.expired.length) parts.push(`Expiré : ${a.expired.join(', ')}`);
  if (a.accounts && a.accounts.length) parts.push(`Compte à repayer : ${a.accounts.join(', ')}`);
  const n = a.j0.length + a.j5.length + a.expired.length;
  const title = a.relance && a.relance.length && !a.j0.length
    ? (a.relance.length === 1 ? `À relancer aujourd'hui : ${a.relance[0].split(' (')[0]}` : `${a.relance.length} clients à relancer aujourd'hui`)
    : a.j0.length
    ? (a.j0.length === 1 ? `Abonnement terminé aujourd'hui : ${a.j0[0].split(' (')[0]}` : `${a.j0.length} abonnements se terminent aujourd'hui`)
    : n ? `${n} abonnement${n > 1 ? 's' : ''} à renouveler` : `Compte à repayer : ${a.accounts[0]}`;
  return { title, body: parts.join('\n'), url: `${APP_URL}/#abonnements`, tag: `subs-${new Date().toISOString().slice(0, 10)}` };
}

// ---------- Reels Vault : résumé du dimanche sur Telegram ----------
async function vaultWeekly() {
  const now = new Date(Date.now() + 60 * 60 * 1000);
  if (now.getUTCDay() !== 0 || !process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) return;
  const items = Object.values((await (await fetch(`${FIREBASE_DB_URL}reelsVault/items.json${FB_AUTH}`)).json()) || {}).filter(i => i && i.url);
  const cats = (await (await fetch(`${FIREBASE_DB_URL}reelsVault/cats.json${FB_AUTH}`)).json()) || {};
  const week = items.filter(i => (i.createdAt || 0) > Date.now() - 7 * 86400000);
  const unseen = items.filter(i => !i.seen).length;
  const esc = v => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const label = slug => slug === 'a-trier' || !cats[slug] ? '📥 À trier' : `${cats[slug].emoji || '🏷️'} ${cats[slug].name}`;
  const byCat = {};
  week.forEach(i => { byCat[i.cat] = (byCat[i.cat] || 0) + 1; });
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c, n]) => `• ${esc(label(c))} : ${n}`).join('\n');
  const picks = week.filter(i => i.ai && i.ai.summary).slice(0, 3).map(i => `▶️ <b>${esc((i.title || i.ai.title || '').slice(0, 70))}</b>\n${esc(i.ai.summary.slice(0, 180))}`).join('\n\n');
  const inbox = items.filter(i => i.cat === 'a-trier' || !cats[i.cat]).length;
  const msg = `🎬 <b>Reels Vault · ta semaine</b>\n\n${week.length ? `<b>${week.length}</b> vidéo${week.length > 1 ? 's' : ''} ajoutée${week.length > 1 ? 's' : ''} :\n${top}` : 'Aucune vidéo ajoutée cette semaine.'}\n\n👀 <b>${unseen}</b> à voir · 📚 <b>${items.length}</b> au total${inbox ? ` · 📥 <b>${inbox}</b> à trier` : ''}${picks ? `\n\n<b>À retenir</b>\n${picks}` : ''}\n\n<a href="${APP_URL}/#vault">Ouvrir le vault</a>`;
  await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: msg, parse_mode: 'HTML', disable_web_page_preview: true })
  });
}

export default async function handler(req, res) {
  try {
    // Si CRON_SECRET est défini dans Vercel, seul le cron Vercel peut déclencher l'envoi
    if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
      return res.status(401).send('Unauthorized');
    }
    // Le dimanche : résumé de la semaine du Reels Vault sur Telegram (n'empêche jamais les rappels)
    await vaultWeekly().catch(e => console.error('Résumé vault', e));
    if (!process.env.VAPID_PRIVATE_KEY) return res.status(200).send('VAPID_PRIVATE_KEY manquante dans Vercel');
    webpush.setVapidDetails(APP_URL, VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

    // L'app enregistre tout sous /userData (et non à la racine)
    let subs = (await (await fetch(`${FIREBASE_DB_URL}userData/subscriptions.json${FB_AUTH}`)).json()) || [];
    if (!Array.isArray(subs)) subs = Object.values(subs);
    subs = subs.filter(s => s && !s.suspended);   // anciens clients : plus de rappel
    const names = {
      services: (await (await fetch(`${FIREBASE_DB_URL}userData/subServices.json${FB_AUTH}`)).json()) || {},
      accounts: (await (await fetch(`${FIREBASE_DB_URL}userData/subAccountNames.json${FB_AUTH}`)).json()) || {}
    };
    const alerts = collectAlerts(subs, names);
    // Comptes à repayer chez le fournisseur : 3 jours avant et le jour même
    const meta = (await (await fetch(`${FIREBASE_DB_URL}userData/subAccountMeta.json${FB_AUTH}`)).json()) || {};
    const today = todayCameroonUTC();
    alerts.accounts = [];   // date de renouvellement des comptes retirée
    void Object.entries(meta).filter(([, v]) => v && v.renew).map(([key, v]) => {
      const [y, m, d] = String(v.renew).split('-').map(Number);
      const diff = Math.round((Date.UTC(y, m - 1, d) - today) / 86400000);
      const svc = key.split('_')[0];
      const label = names.accounts[key] || `${names.services[svc]?.name || SERVICES[svc] || svc} ${key.split('_')[1]}`;
      return diff === 3 ? `${label} (dans 3 jours)` : diff === 0 ? `${label} (aujourd'hui)` : null;
    }).filter(Boolean);
    if (!alerts.j0.length && !alerts.j5.length && !alerts.expired.length && !alerts.accounts.length && !alerts.relance.length) return res.status(200).send('Rien à signaler');

    // Téléphones qui ont activé les rappels (stockés hors de /userData pour ne pas être écrasés par l'app)
    const devices = (await (await fetch(`${FIREBASE_DB_URL}pushSubscriptions.json${FB_AUTH}`)).json()) || {};
    const payload = JSON.stringify(buildNotification(alerts));
    let sent = 0;
    for (const [key, dev] of Object.entries(devices)) {
      if (!dev || !dev.endpoint || !dev.keys) continue;
      try {
        await webpush.sendNotification({ endpoint: dev.endpoint, keys: dev.keys }, payload, { TTL: 12 * 3600 });
        sent++;
      } catch (e) {
        // Abonnement révoqué ou expiré côté téléphone : on le supprime
        if (e.statusCode === 404 || e.statusCode === 410 || e.statusCode === 403) await fetch(`${FIREBASE_DB_URL}pushSubscriptions/${key}.json${FB_AUTH}`, { method: 'DELETE' });
        else console.error('Push error', e.statusCode, e.body);
      }
    }
    return res.status(200).send(`Notifications envoyées : ${sent}`);
  } catch (error) {
    console.error("Erreur CRON :", error);
    return res.status(500).send('Erreur');
  }
}
