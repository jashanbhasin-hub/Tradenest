'use strict';
async function tg(token, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || `Telegram error ${r.status}`);
  return j.result;
}
const telegramSend = (token, chatId, text) => tg(token, 'sendMessage', { chat_id: chatId, text });
async function telegramDetectChat(token) {
  const res = await tg(token, 'getUpdates', {});
  const m = [...res].reverse().find((u) => u.message && u.message.chat);
  if (!m) throw new Error('No messages found. Open your bot in Telegram, send it any message, then try again.');
  return String(m.message.chat.id);
}
const arrow = (d) => (d > 0 ? '\u25b2' : d < 0 ? '\u25bc' : '\u25cf');
const fmtPrice = (p) => (p == null ? '' : ' @ \u20b9' + Number(p).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const alertTitle = (a) => `${arrow(a.dir)} ${a.symbol} \u00b7 ${a.tf}`;
const alertBody = (a) => `${a.text}${fmtPrice(a.price)}`;
module.exports = { telegramSend, telegramDetectChat, alertTitle, alertBody };
