// Forex Factory calendar (public weekly export) and X recent search (needs a paid X API token).
const cache = {};
async function cached(key, ms, load, note) {
  const hit = cache[key] ??= { at: 0, value: [] };
  if (Date.now() - hit.at > ms) {
    hit.at = Date.now();
    try { hit.value = await load(); } catch (e) { note(`${key} feed failed: ${e.message}`); }
  }
  return hit.value;
}
const json = async (url, headers) => { const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
export const forexFactory = note => cached('Forex Factory', 36e5, async () => (await json('https://nfs.faireconomy.media/ff_calendar_thisweek.json'))
  .filter(e => e.country === 'USD' && e.impact === 'High').map(e => ({ name: e.title, time: new Date(e.date).toISOString(), importance: 'HIGH' })), note);
export const tweets = note => !process.env.X_BEARER_TOKEN ? [] : cached('X', 9e5, async () => {
  const query = process.env.X_QUERY || '(bitcoin OR crypto) (hack OR SEC OR delisting OR listing) -is:retweet lang:en';
  const d = await json(`https://api.x.com/2/tweets/search/recent?max_results=25&tweet.fields=created_at&query=${encodeURIComponent(query)}`, { authorization: `Bearer ${process.env.X_BEARER_TOKEN}` });
  return (d.data ?? []).map(t => ({ source: 'X', headline: t.text, published_at: t.created_at }));
}, note);
