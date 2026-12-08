// Tap the Bible explanations service (a Vercel function). The store app sends the same short study prompt the web version sends
// to Claude; this checks the reader has Pro (RevenueCat), keeps each reader to a fair number of requests, asks Claude, and streams
// the words back as plain text. Nothing is stored. Environment: ANTHROPIC_API_KEY (required), REVENUECAT_SECRET_KEY (required in
// production), ENTITLEMENT (default "pro"), MODEL_QUICK, MODEL_DEFAULT, ALLOW_ORIGINS (comma list), and for tests ANTHROPIC_URL, REVENUECAT_URL.
const ANTHROPIC_URL = process.env.ANTHROPIC_URL || 'https://api.anthropic.com';
const RC_URL = process.env.REVENUECAT_URL || 'https://api.revenuecat.com';
const ENT = process.env.ENTITLEMENT || 'pro';
const MODELS = { quick: process.env.MODEL_QUICK || 'claude-haiku-5-5', default: process.env.MODEL_DEFAULT || 'claude-sonnet-5-5' };
const ORIGINS = (process.env.ALLOW_ORIGINS || 'capacitor://localhost,https://localhost,http://localhost').split(',').map((s) => s.trim());
const LIMITS = { hour: +(process.env.LIMIT_HOUR || 60), day: +(process.env.LIMIT_DAY || 300) };
const SYSTEM = 'You write short study notes for a Bible reading app. Follow the format the request gives exactly. Stay faithful to the text, be even-handed where Christians differ, and do not invent facts. Write nothing outside the requested format.';

const seen = new Map();     // per reader: request times in the last day (kept per server instance)
const pro = new Map();      // per reader: { ok, at } so RevenueCat is asked at most every ten minutes

function cors(req, res) {
  const o = req.headers.origin || '';
  if (ORIGINS.includes(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Max-Age', '86400');
}
function fail(res, code, msg) { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ error: msg })); }
async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20000) throw new Error('too large'); }
  return JSON.parse(raw || '{}');
}
async function hasPro(user) {
  const key = process.env.REVENUECAT_SECRET_KEY;
  if (!key) return process.env.NODE_ENV !== 'production';           // a deployment without the key serves no one
  const c = pro.get(user);
  if (c && Date.now() - c.at < 600000) return c.ok;
  const r = await fetch(RC_URL + '/v1/subscribers/' + encodeURIComponent(user), { headers: { Authorization: 'Bearer ' + key } });
  if (!r.ok) return false;
  const j = await r.json(), e = j && j.subscriber && j.subscriber.entitlements && j.subscriber.entitlements[ENT];
  const ok = !!e && (!e.expires_date || Date.parse(e.expires_date) > Date.now());
  pro.set(user, { ok, at: Date.now() });
  return ok;
}
function allowed(user) {
  const now = Date.now(), L = (seen.get(user) || []).filter((t) => now - t < 864e5);
  if (L.filter((t) => now - t < 36e5).length >= LIMITS.hour || L.length >= LIMITS.day) { seen.set(user, L); return false; }
  L.push(now); seen.set(user, L); return true;
}

export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') return fail(res, 405, 'POST only');
  if (!process.env.ANTHROPIC_API_KEY) return fail(res, 503, 'not configured');
  let body;
  try { body = await readJson(req); } catch (e) { return fail(res, 400, 'bad request'); }
  const prompt = typeof body.prompt === 'string' ? body.prompt : '', user = typeof body.user === 'string' ? body.user.slice(0, 120) : '';
  if (!prompt || prompt.length > 8000) return fail(res, 400, 'bad prompt');
  if (!user) return fail(res, 401, 'no reader');
  try { if (!(await hasPro(user))) return fail(res, 402, 'Pro needed'); } catch (e) { return fail(res, 503, 'check failed'); }
  if (!allowed(user)) return fail(res, 429, 'slow down');
  const up = await fetch(ANTHROPIC_URL + '/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODELS[body.tier] || MODELS.quick, max_tokens: 700, stream: true, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
  }).catch(() => null);
  if (!up || !up.ok || !up.body) return fail(res, up && up.status === 429 ? 429 : 502, 'upstream');
  res.statusCode = 200;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  const rd = up.body.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      try { const ev = JSON.parse(line.slice(5)); if (ev.type === 'content_block_delta' && ev.delta && ev.delta.text) res.write(ev.delta.text); } catch (e) {}
    }
  }
  res.end();
}
