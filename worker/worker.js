// VERDIQ website + store + admin API (verdiq.nexorallc.co) by NEXORA LLC.
// Site files and download parts are served from github.com/maxroorr/verdiq-download.
// Bindings: DB (D1 database verdiq-db), SEND_EMAIL (Email Service).

const ORIGIN = 'https://raw.githubusercontent.com/maxroorr/verdiq-download/main/';
const SITE = 'https://verdiq.nexorallc.co';
const ADMIN_EMAIL = 'masroorshahani@gmail.com';
const FROM_EMAIL = 'verdiq@nexorallc.co';
const SUPPORT_EMAIL = 'support@nexorallc.co';
const PART = 3780000;

const BIG = {
  '/downloads/VERDIQ-Setup-1.0.0.exe': { size: 81978827, parts: 22, prefix: 'setup2', type: 'application/vnd.microsoft.portable-executable', download: true, count: 'dl:setup' },
  '/downloads/VERDIQ-Portable-1.0.0.zip': { size: 112314189, parts: 30, prefix: 'portable2', type: 'application/zip', download: true, count: 'dl:portable' },
  '/media/verdiq-film.mp4': { size: 10164665, parts: 3, prefix: 'film', type: 'video/mp4', download: false },
};

const PAGES = { '/buy': '/buy.html', '/order': '/order.html', '/admin': '/admin.html' };

const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2', mp4: 'video/mp4',
};

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Powered-By': 'VERDIQ by NEXORA LLC',
};

// Very low default prices. The owner can change them in the admin panel.
const DEFAULT_PRICING = {
  professional: { month: { pkr: 199, usd: 0.99 }, year: { pkr: 999, usd: 3.99 }, lifetime: { pkr: 1999, usd: 7.99 } },
  business: { month: { pkr: 499, usd: 1.99 }, year: { pkr: 2999, usd: 10.99 }, lifetime: { pkr: 5999, usd: 21.99 } },
  enterprise: { month: { pkr: 999, usd: 3.99 }, year: { pkr: 6999, usd: 24.99 }, lifetime: { pkr: 13999, usd: 49.99 } },
};
const PLAN_NAMES = { professional: 'Professional', business: 'Business', enterprise: 'Enterprise' };
const TERM_NAMES = { month: '1 Month', year: '1 Year', lifetime: 'Lifetime' };
const TERM_DAYS = { month: 31, year: 366, lifetime: null };
const SEATS = { professional: 1, business: 3, enterprise: 10 };

// ---------- helpers ----------
function headers(extra = {}) {
  const h = new Headers(SECURITY);
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return h;
}
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: headers({ 'Content-Type': TYPES.json, 'Cache-Control': 'no-store', ...extra }) });
const fail = (message, status = 400) => json({ ok: false, error: message }, status);
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n = 16) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
const code = (n = 4) => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => a[x % a.length]).join(''); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const nowIso = () => new Date().toISOString();

function cookie(request, name) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return m ? m[1] : null;
}

// ---------- database ----------
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, token TEXT, created TEXT, status TEXT, plan TEXT, term TEXT, currency TEXT, amount REAL, name TEXT, email TEXT, phone TEXT, method TEXT, reference TEXT, note TEXT, ip TEXT, license_id TEXT, license_key TEXT, decided TEXT, admin_note TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS licenses (id TEXT PRIMARY KEY, key TEXT, name TEXT, email TEXT, edition TEXT, term TEXT, seats INTEGER, issued TEXT, expires TEXT, order_id TEXT, source TEXT, note TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, created TEXT, expires TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS login_tokens (id TEXT PRIMARY KEY, created TEXT, expires TEXT, used INTEGER DEFAULT 0)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, n INTEGER)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS hits (k TEXT PRIMARY KEY, n INTEGER, until TEXT)`),
  ]);
  schemaReady = true;
}

async function getSetting(env, k, fallback = null) {
  const r = await env.DB.prepare('SELECT v FROM settings WHERE k = ?').bind(k).first();
  if (!r) return fallback;
  try { return JSON.parse(r.v); } catch { return fallback; }
}
const setSetting = (env, k, v) => env.DB.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, JSON.stringify(v)).run();

async function bump(env, k, by = 1) {
  await env.DB.prepare('INSERT INTO counters (k, n) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET n = n + excluded.n').bind(k, by).run();
}

// Simple fixed-window rate limit. Returns true when the caller is over the limit.
async function limited(env, key, max, seconds) {
  const now = Date.now();
  const row = await env.DB.prepare('SELECT n, until FROM hits WHERE k = ?').bind(key).first();
  if (!row || Date.parse(row.until) < now) {
    await env.DB.prepare('INSERT INTO hits (k, n, until) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = 1, until = excluded.until').bind(key, new Date(now + seconds * 1000).toISOString()).run();
    return false;
  }
  if (row.n >= max) return true;
  await env.DB.prepare('UPDATE hits SET n = n + 1 WHERE k = ?').bind(key).run();
  return false;
}

async function pricing(env) {
  const p = await getSetting(env, 'pricing', null);
  return p || DEFAULT_PRICING;
}

// ---------- license signing (Ed25519, key generated and kept inside this database) ----------
async function signingKeys(env) {
  let k = await getSetting(env, 'signing_key', null);
  if (!k) {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    k = {
      pkcs8: b64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
      spki: b64(await crypto.subtle.exportKey('spki', pair.publicKey)),
      created: nowIso(),
    };
    await env.DB.prepare('INSERT OR IGNORE INTO settings (k, v) VALUES (?, ?)').bind('signing_key', JSON.stringify(k)).run();
    k = await getSetting(env, 'signing_key', k);
  }
  return k;
}

async function publicKeyPem(env) {
  const k = await signingKeys(env);
  return ['-----BEGIN PUBLIC KEY-----', k.spki, '-----END PUBLIC KEY-----'].join(String.fromCharCode(10));
}

async function issueLicense(env, { name, email, edition, term, orderId = null, source = 'order', note = '' }) {
  const k = await signingKeys(env);
  const priv = await crypto.subtle.importKey('pkcs8', unb64(k.pkcs8), { name: 'Ed25519' }, false, ['sign']);
  const issued = new Date();
  const days = TERM_DAYS[term];
  const payload = {
    id: `VQL-${issued.getUTCFullYear()}-${rand(4).toUpperCase()}`,
    name: clean(name, 120), email: clean(email, 160) || null, edition,
    seats: SEATS[edition] || 1, issued: issued.toISOString(),
    expires: days ? new Date(issued.getTime() + days * 86400000).toISOString() : null,
    machine: null,
  };
  const body = b64u(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign({ name: 'Ed25519' }, priv, new TextEncoder().encode(body));
  const key = `VQ1.${body}.${b64u(sig)}`;
  await env.DB.prepare('INSERT INTO licenses (id, key, name, email, edition, term, seats, issued, expires, order_id, source, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(payload.id, key, payload.name, payload.email, edition, term, payload.seats, payload.issued, payload.expires, orderId, source, clean(note, 300)).run();
  return { ...payload, key };
}

// ---------- email (only to the verified owner address) ----------
function mailFrame(title, inner) {
  return `<!DOCTYPE html><html><body style="margin:0;background:#0E1013;font-family:Segoe UI,Arial,sans-serif;color:#E6EAF0">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<div style="font-size:22px;font-weight:700;letter-spacing:.08em">VERDI<span style="color:#4FE3C1">Q</span></div>
<h1 style="font-size:22px;margin:24px 0 12px">${title}</h1>${inner}
<p style="color:#5E6873;font-size:12px;margin-top:32px">VERDIQ by NEXORA LLC · ${SITE}</p></div></body></html>`;
}
async function mailOwner(env, subject, html, text) {
  if (!env.SEND_EMAIL) return false;
  try {
    await env.SEND_EMAIL.send({ from: { email: FROM_EMAIL, name: 'VERDIQ' }, to: ADMIN_EMAIL, subject, html, text });
    return true;
  } catch (e) {
    console.error('mail failed', e && e.message);
    return false;
  }
}
const btn = (href, label) => `<a href="${href}" style="display:inline-block;background:#4FE3C1;color:#062A22;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:9px">${label}</a>`;

// ---------- admin session ----------
async function hmac(env, data) {
  let secret = await getSetting(env, 'hmac_secret', null);
  if (!secret) { await env.DB.prepare('INSERT OR IGNORE INTO settings (k, v) VALUES (?, ?)').bind('hmac_secret', JSON.stringify(rand(32))).run(); secret = await getSetting(env, 'hmac_secret'); }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
}
async function isAdmin(env, request) {
  const sid = cookie(request, 'vq_admin');
  if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return false;
  const row = await env.DB.prepare('SELECT expires FROM sessions WHERE id = ?').bind(sid).first();
  return !!row && Date.parse(row.expires) > Date.now();
}
function sameOrigin(request) {
  const o = request.headers.get('Origin');
  return !o || o === new URL(request.url).origin;
}

// ---------- orders ----------
async function createOrder(env, request, body) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (await limited(env, `order:${ip}`, 6, 3600)) return fail('Too many orders from this network. Please try again in an hour.', 429);
  const plan = String(body.plan || ''), term = String(body.term || ''), currency = body.currency === 'usd' ? 'usd' : 'pkr';
  const prices = await pricing(env);
  if (!prices[plan] || !prices[plan][term]) return fail('Please choose a plan and a duration.');
  const name = clean(body.name, 120), email = clean(body.email, 160).toLowerCase(), phone = clean(body.phone, 40);
  if (name.length < 2) return fail('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Please enter a valid email address.');
  const method = clean(body.method, 60), reference = clean(body.reference, 120), note = clean(body.note, 500);
  if (!method) return fail('Please choose how you paid.');
  const needsDetails = method === 'Send Me Payment Details';
  if (!needsDetails && reference.length < 3) return fail('Please enter the payment transaction ID or reference.');
  const d = new Date();
  const id = `VQO-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}-${code(4)}`;
  const token = rand(16);
  const amount = prices[plan][term][currency];
  await env.DB.prepare('INSERT INTO orders (id, token, created, status, plan, term, currency, amount, name, email, phone, method, reference, note, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, token, d.toISOString(), needsDetails ? 'awaiting_payment' : 'pending', plan, term, currency, amount, name, email, phone, method, reference || '—', note, ip).run();
  await bump(env, 'orders:new');
  const sig = await hmac(env, `approve:${id}`);
  const amountText = currency === 'usd' ? `$${amount}` : `PKR ${Number(amount).toLocaleString('en-US')}`;
  const contactLine = needsDetails ? `<p style="color:#F2B84B">This customer has not paid yet and needs your payment details. Contact them by email or WhatsApp.</p>` : '';
  await mailOwner(env, `New VERDIQ Order ${id} - ${PLAN_NAMES[plan]} ${TERM_NAMES[term]} - ${amountText}`,
    mailFrame('New Order Waiting For Approval', `
<table style="width:100%;border-collapse:collapse;font-size:15px;margin-bottom:20px">
${[['Order', id], ['Plan', `${PLAN_NAMES[plan]} · ${TERM_NAMES[term]}`], ['Amount', amountText], ['Customer', name], ['Email', email], ['Phone', phone || '—'], ['Paid With', method], ['Reference', reference], ['Note', note || '—']]
  .map(([a, b]) => `<tr><td style="padding:7px 0;color:#8C95A2;width:120px">${a}</td><td style="padding:7px 0">${esc(b)}</td></tr>`).join('')}
</table>
${contactLine}<p style="color:#B7BEC9">Check that the payment arrived, then approve. The license key is created instantly and the customer sees it on their order page.</p>
<p>${btn(`${SITE}/admin/approve?order=${id}&sig=${sig}`, 'Review And Approve')}</p>
<p><a href="${SITE}/admin" style="color:#7AA7FF">Open Admin Panel</a></p>`),
    `New VERDIQ order ${id}: ${PLAN_NAMES[plan]} ${TERM_NAMES[term]} ${amountText} from ${name} <${email}>, paid with ${method}, ref ${reference}. Approve: ${SITE}/admin/approve?order=${id}&sig=${sig}`);
  return json({ ok: true, id, token, status: needsDetails ? 'awaiting_payment' : 'pending', url: `${SITE}/order?id=${id}&t=${token}` });
}

async function approveOrder(env, id, adminNote = '') {
  const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
  if (!o) return { error: 'Order not found.' };
  if (o.status === 'approved') return { order: o, already: true };
  const lic = await issueLicense(env, { name: o.name, email: o.email, edition: o.plan, term: o.term, orderId: o.id, source: 'order' });
  await env.DB.prepare('UPDATE orders SET status = ?, license_id = ?, license_key = ?, decided = ?, admin_note = ? WHERE id = ?')
    .bind('approved', lic.id, lic.key, nowIso(), clean(adminNote, 300), id).run();
  await bump(env, `revenue:${o.currency}`, Math.round(Number(o.amount) * 100));
  return { order: { ...o, status: 'approved', license_id: lic.id, license_key: lic.key } };
}

function publicOrder(o) {
  return {
    id: o.id, status: o.status, created: o.created, decided: o.decided, plan: o.plan, planName: PLAN_NAMES[o.plan], term: o.term, termName: TERM_NAMES[o.term],
    currency: o.currency, amount: o.amount, name: o.name, email: o.email, method: o.method, reference: o.reference,
    licenseKey: o.status === 'approved' ? o.license_key : null, message: o.status === 'rejected' ? (o.admin_note || 'The payment could not be confirmed.') : null,
  };
}

// ---------- admin API ----------
async function adminApi(env, request, path, ctx) {
  if (!(await isAdmin(env, request))) return fail('Please sign in.', 401);
  if (request.method !== 'GET' && !sameOrigin(request)) return fail('Blocked.', 403);
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
  const url = new URL(request.url);

  if (path === '/api/admin/summary') {
    const counters = Object.fromEntries((await env.DB.prepare('SELECT k, n FROM counters').all()).results.map((r) => [r.k, r.n]));
    const byStatus = Object.fromEntries((await env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all()).results.map((r) => [r.status, r.n]));
    const licenses = (await env.DB.prepare('SELECT COUNT(*) AS n FROM licenses').first()).n;
    const recent = (await env.DB.prepare('SELECT * FROM orders ORDER BY created DESC LIMIT 8').all()).results.map(publicOrder);
    const daily = (await env.DB.prepare(`SELECT substr(created, 1, 10) AS day, COUNT(*) AS n, SUM(CASE WHEN status = 'approved' AND currency = 'pkr' THEN amount ELSE 0 END) AS pkr, SUM(CASE WHEN status = 'approved' AND currency = 'usd' THEN amount ELSE 0 END) AS usd FROM orders WHERE created >= ? GROUP BY day ORDER BY day`).bind(new Date(Date.now() - 30 * 86400000).toISOString()).all()).results;
    return json({ ok: true, counters, byStatus, licenses, recent, daily, adminEmail: ADMIN_EMAIL });
  }
  if (path === '/api/admin/orders') {
    const status = url.searchParams.get('status');
    const q = `%${clean(url.searchParams.get('q') || '', 80)}%`;
    const rows = status && status !== 'all'
      ? await env.DB.prepare('SELECT * FROM orders WHERE status = ? AND (id LIKE ? OR name LIKE ? OR email LIKE ? OR reference LIKE ?) ORDER BY created DESC LIMIT 300').bind(status, q, q, q, q).all()
      : await env.DB.prepare('SELECT * FROM orders WHERE (id LIKE ? OR name LIKE ? OR email LIKE ? OR reference LIKE ?) ORDER BY created DESC LIMIT 300').bind(q, q, q, q).all();
    return json({ ok: true, orders: rows.results.map((o) => ({ ...publicOrder(o), phone: o.phone, note: o.note, adminNote: o.admin_note, licenseId: o.license_id, licenseKey: o.license_key })) });
  }
  let m;
  if ((m = path.match(/^\/api\/admin\/orders\/(VQO-[A-Z0-9-]+)\/(approve|reject)$/)) && request.method === 'POST') {
    if (m[2] === 'approve') {
      const r = await approveOrder(env, m[1], body.note);
      return r.error ? fail(r.error, 404) : json({ ok: true, order: publicOrder(r.order) });
    }
    const o = await env.DB.prepare('SELECT status FROM orders WHERE id = ?').bind(m[1]).first();
    if (!o) return fail('Order not found.', 404);
    if (o.status === 'approved') return fail('This order is already approved.');
    await env.DB.prepare('UPDATE orders SET status = ?, decided = ?, admin_note = ? WHERE id = ?').bind('rejected', nowIso(), clean(body.note, 300) || 'The payment could not be confirmed. Please contact support.', m[1]).run();
    return json({ ok: true });
  }
  if (path === '/api/admin/licenses' && request.method === 'GET') {
    const q = `%${clean(url.searchParams.get('q') || '', 80)}%`;
    const rows = await env.DB.prepare('SELECT * FROM licenses WHERE id LIKE ? OR name LIKE ? OR email LIKE ? ORDER BY issued DESC LIMIT 300').bind(q, q, q).all();
    return json({ ok: true, licenses: rows.results });
  }
  if (path === '/api/admin/licenses' && request.method === 'POST') {
    const edition = String(body.edition || ''), term = String(body.term || '');
    if (!PLAN_NAMES[edition] || !TERM_NAMES[term]) return fail('Choose an edition and a duration.');
    if (clean(body.name).length < 2) return fail('Enter the customer name.');
    const lic = await issueLicense(env, { name: body.name, email: body.email, edition, term, source: 'manual', note: body.note });
    await bump(env, 'licenses:manual');
    return json({ ok: true, license: lic });
  }
  if (path === '/api/admin/settings' && request.method === 'GET') {
    return json({ ok: true, pricing: await pricing(env), methods: await getSetting(env, 'payment_methods', []), notice: await getSetting(env, 'store_notice', ''), publicKey: await publicKeyPem(env) });
  }
  if (path === '/api/admin/settings' && request.method === 'POST') {
    if (body.pricing) {
      const p = {};
      for (const plan of Object.keys(PLAN_NAMES)) {
        p[plan] = {};
        for (const term of Object.keys(TERM_NAMES)) {
          const v = body.pricing?.[plan]?.[term] || {};
          const pkr = Math.max(0, Math.round(Number(v.pkr) || 0)), usd = Math.max(0, Math.round((Number(v.usd) || 0) * 100) / 100);
          p[plan][term] = { pkr, usd };
        }
      }
      await setSetting(env, 'pricing', p);
    }
    if (Array.isArray(body.methods)) {
      const methods = body.methods.slice(0, 12).map((x) => ({ name: clean(x.name, 60), details: String(x.details ?? '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, 400), currency: x.currency === 'usd' ? 'usd' : 'pkr' })).filter((x) => x.name);
      await setSetting(env, 'payment_methods', methods);
    }
    if (typeof body.notice === 'string') await setSetting(env, 'store_notice', clean(body.notice, 300));
    return json({ ok: true });
  }
  if (path === '/api/admin/logout' && request.method === 'POST') {
    const sid = cookie(request, 'vq_admin');
    if (sid) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sid).run();
    return json({ ok: true }, 200, { 'Set-Cookie': 'vq_admin=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });
  }
  return fail('Not found.', 404);
}

// Minimal HTML page for the one-click approve link in the owner's email.
function approvePage(title, inner) {
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} — VERDIQ Admin</title><link rel="icon" href="/favicon.svg">
<style>body{margin:0;background:#0E1013;color:#E6EAF0;font:16px/1.55 Inter,"Segoe UI",system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}main{width:min(560px,92vw);background:#15181D;border:1px solid #262B33;border-radius:16px;padding:30px}h1{margin:0 0 16px;font-size:24px;letter-spacing:-.02em}table{width:100%;border-collapse:collapse;margin:0 0 22px}td{padding:7px 0;border-bottom:1px solid #20252C}td:first-child{color:#8C95A2;width:130px}button,a.b{display:inline-flex;align-items:center;min-height:46px;padding:0 20px;border-radius:9px;border:0;background:#4FE3C1;color:#062A22;font:600 16px Inter,"Segoe UI",sans-serif;cursor:pointer;text-decoration:none}a.l{color:#7AA7FF}.key{font:13px ui-monospace,Consolas,monospace;word-break:break-all;background:#0E1013;border:1px solid #262B33;border-radius:9px;padding:12px;margin:12px 0}</style></head>
<body><main><div style="font-weight:700;letter-spacing:.08em;margin-bottom:18px">VERDI<span style="color:#4FE3C1">Q</span> <span style="color:#8C95A2;font-weight:500;letter-spacing:0">Admin</span></div>${inner}</main></body></html>`, { headers: headers({ 'Content-Type': TYPES.html, 'Cache-Control': 'no-store' }) });
}

// ---------- download streaming ----------
function part(prefix, i) {
  return fetch(`${ORIGIN}parts/${prefix}.${String(i).padStart(3, '0')}`, { cf: { cacheEverything: true, cacheTtl: 86400 } });
}

async function serveBig(request, f, path) {
  let start = 0, end = f.size - 1, status = 200;
  const range = request.headers.get('Range');
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || (m[1] === '' && m[2] === '')) return new Response(null, { status: 416, headers: headers({ 'Content-Range': `bytes */${f.size}` }) });
    if (m[1] === '') { start = Math.max(0, f.size - Number(m[2])); }
    else { start = Number(m[1]); if (m[2] !== '') end = Math.min(Number(m[2]), f.size - 1); }
    if (start > end || start >= f.size) return new Response(null, { status: 416, headers: headers({ 'Content-Range': `bytes */${f.size}` }) });
    status = 206;
  }
  const h = headers({ 'Content-Type': f.type, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400' });
  if (status === 206) h.set('Content-Range', `bytes ${start}-${end}/${f.size}`);
  if (f.download) h.set('Content-Disposition', `attachment; filename="${path.split('/').pop()}"`);
  if (request.method === 'HEAD') return new Response(null, { status, headers: h });

  const { readable, writable } = new TransformStream();
  const pump = (async () => {
    try {
      for (let i = Math.floor(start / PART); i <= Math.floor(end / PART); i++) {
        const pStart = i * PART, pEnd = Math.min(pStart + PART, f.size) - 1;
        const from = Math.max(start, pStart) - pStart, to = Math.min(end, pEnd) - pStart;
        const r = await part(f.prefix, i);
        if (!r.ok) throw new Error(`part ${i}: ${r.status}`);
        if (from === 0 && to === pEnd - pStart) {
          await r.body.pipeTo(writable, { preventClose: true });
        } else {
          const buf = await r.arrayBuffer();
          const w = writable.getWriter();
          await w.write(new Uint8Array(buf, from, to - from + 1));
          w.releaseLock();
        }
      }
      await writable.close();
    } catch (e) {
      await writable.abort(e);
    }
  })();
  return { response: new Response(readable, { status, headers: h }), pump, first: start === 0 };
}

async function serveFile(path, status = 200) {
  const r = await fetch(ORIGIN + 'site' + path, { cf: { cacheEverything: true, cacheTtl: 300 } });
  if (!r.ok) return null;
  const ext = path.split('.').pop().toLowerCase();
  const long = /^\/media\//.test(path) || /\.(ico|png|svg)$/.test(path);
  const noindex = path === '/admin.html' || path === '/order.html';
  return new Response(r.body, {
    status,
    headers: headers({
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': long ? 'public, max-age=604800' : (noindex ? 'no-store' : 'public, max-age=300'),
      ...(noindex ? { 'X-Robots-Tag': 'noindex' } : {}),
      ...(path === '/latest.json' ? { 'Access-Control-Allow-Origin': '*' } : {}),
    }),
  });
}

// ---------- router ----------
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname === 'www.verdiq.nexorallc.co') return Response.redirect(`${SITE}${url.pathname}${url.search}`, 301);
    let path = decodeURIComponent(url.pathname);
    if (path.includes('..')) return new Response('Bad Request', { status: 400 });

    try {
      if (path.startsWith('/api/') || path.startsWith('/admin/')) {
        if (!env.DB) return fail('Store database is not connected.', 503);
        await ensureSchema(env);

        if (path === '/api/config' && request.method === 'GET') {
          return json({ ok: true, pricing: await pricing(env), plans: PLAN_NAMES, terms: TERM_NAMES, methods: await getSetting(env, 'payment_methods', []), notice: await getSetting(env, 'store_notice', ''), support: SUPPORT_EMAIL }, 200, { 'Cache-Control': 'public, max-age=60' });
        }
        if (path === '/api/public-key' && request.method === 'GET') {
          return new Response(await publicKeyPem(env), { headers: headers({ 'Content-Type': TYPES.txt, 'Access-Control-Allow-Origin': '*' }) });
        }
        if (path === '/api/orders' && request.method === 'POST') {
          if (!sameOrigin(request)) return fail('Blocked.', 403);
          return createOrder(env, request, await request.json().catch(() => ({})));
        }
        if (path === '/api/orders/status' && request.method === 'GET') {
          const id = url.searchParams.get('id') || '', t = url.searchParams.get('t') || '';
          const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
          if (!o || o.token !== t) return fail('Order not found. Check the link from your order confirmation.', 404);
          return json({ ok: true, order: publicOrder(o), support: SUPPORT_EMAIL });
        }
        if (path === '/api/admin/login' && request.method === 'POST') {
          if (!sameOrigin(request)) return fail('Blocked.', 403);
          if (await limited(env, 'login', 5, 900)) return fail('A sign-in link was sent recently. Please check your inbox or wait 15 minutes.', 429);
          const t = rand(32);
          await env.DB.prepare('INSERT INTO login_tokens (id, created, expires) VALUES (?, ?, ?)').bind(t, nowIso(), new Date(Date.now() + 15 * 60000).toISOString()).run();
          const sent = await mailOwner(env, 'Your VERDIQ Admin Sign-In Link', mailFrame('Sign In To VERDIQ Admin', `<p style="color:#B7BEC9">Press the button within 15 minutes to open the admin panel on this device. If you did not ask for this, ignore this email.</p><p>${btn(`${SITE}/admin/auth?t=${t}`, 'Sign In To Admin')}</p>`), `Sign in to VERDIQ Admin (valid 15 minutes): ${SITE}/admin/auth?t=${t}`);
          return sent ? json({ ok: true, sentTo: ADMIN_EMAIL.replace(/^(.).+(@.+)$/, '$1•••••$2') }) : fail('The sign-in email could not be sent. Please try again in a minute.', 502);
        }
        if (path === '/admin/auth' && request.method === 'GET') {
          const t = url.searchParams.get('t') || '';
          const row = /^[a-f0-9]{64}$/.test(t) && await env.DB.prepare('SELECT * FROM login_tokens WHERE id = ?').bind(t).first();
          if (!row || row.used || Date.parse(row.expires) < Date.now()) {
            return approvePage('Link Expired', `<h1>This sign-in link has expired.</h1><p style="color:#B7BEC9">Links work once and only for 15 minutes.</p><p><a class="b" href="/admin">Get A New Link</a></p>`);
          }
          await env.DB.prepare('UPDATE login_tokens SET used = 1 WHERE id = ?').bind(t).run();
          const sid = rand(32);
          await env.DB.prepare('INSERT INTO sessions (id, created, expires) VALUES (?, ?, ?)').bind(sid, nowIso(), new Date(Date.now() + 30 * 86400000).toISOString()).run();
          return new Response(null, { status: 302, headers: headers({ Location: '/admin', 'Set-Cookie': `vq_admin=${sid}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`, 'Cache-Control': 'no-store' }) });
        }
        if (path === '/admin/approve') {
          const id = url.searchParams.get('order') || '', sig = url.searchParams.get('sig') || '';
          if (!/^VQO-[A-Z0-9-]+$/.test(id) || sig !== await hmac(env, `approve:${id}`)) return approvePage('Invalid Link', '<h1>This approval link is not valid.</h1><p><a class="b" href="/admin">Open Admin Panel</a></p>');
          const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
          if (!o) return approvePage('Not Found', '<h1>Order not found.</h1>');
          const amountText = o.currency === 'usd' ? `$${o.amount}` : `PKR ${Number(o.amount).toLocaleString('en-US')}`;
          const rows = [['Order', o.id], ['Plan', `${PLAN_NAMES[o.plan]} · ${TERM_NAMES[o.term]}`], ['Amount', amountText], ['Customer', o.name], ['Email', o.email], ['Phone', o.phone || '—'], ['Paid With', o.method], ['Reference', o.reference], ['Status', o.status[0].toUpperCase() + o.status.slice(1)]]
            .map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join('');
          if (request.method === 'POST' && o.status !== 'approved') {
            const r = await approveOrder(env, id);
            return approvePage('Approved', `<h1>Approved. License issued.</h1><table>${rows.replace('Pending', 'Approved')}</table><div class="key">${esc(r.order.license_key)}</div><p style="color:#B7BEC9">The customer now sees this key on their order page.</p><p><a class="l" href="/admin">Open Admin Panel</a></p>`);
          }
          if (o.status === 'approved') return approvePage('Already Approved', `<h1>Already approved.</h1><table>${rows}</table><div class="key">${esc(o.license_key)}</div><p><a class="l" href="/admin">Open Admin Panel</a></p>`);
          return approvePage('Approve Order', `<h1>Approve this order?</h1><table>${rows}</table><form method="post"><button type="submit">Approve And Issue License</button></form><p style="margin-top:16px"><a class="l" href="/admin">Reject or review in the admin panel</a></p>`);
        }
        if (path.startsWith('/api/admin/')) return adminApi(env, request, path, ctx);
        return fail('Not found.', 404);
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: headers({ Allow: 'GET, HEAD' }) });
      if (path === '/' || path === '/index.html') path = '/index.html';
      if (path.endsWith('/') && path.length > 1 && PAGES[path.slice(0, -1)]) path = path.slice(0, -1);
      if (PAGES[path]) path = PAGES[path];
      if (path.endsWith('/')) path += 'index.html';

      const big = BIG[path];
      if (big) {
        const out = await serveBig(request, big, path);
        if (out instanceof Response) return out;
        ctx.waitUntil(out.pump);
        if (big.count && out.first && env.DB) ctx.waitUntil(ensureSchema(env).then(() => bump(env, big.count)).catch(() => {}));
        return out.response;
      }
      if (path === '/index.html' && env.DB && request.method === 'GET') ctx.waitUntil(ensureSchema(env).then(() => bump(env, 'views:home')).catch(() => {}));

      const res = await serveFile(path);
      if (res) return res;
      if (!/\.[a-z0-9]+$/i.test(path)) {
        const page = await serveFile(path + '.html');
        if (page) return page;
      }
      return (await serveFile('/404.html', 404)) || new Response('Not Found', { status: 404 });
    } catch (e) {
      console.error(e && e.stack || e);
      return path.startsWith('/api/') ? fail('Something went wrong. Please try again.', 500) : new Response('Something went wrong. Please try again.', { status: 500, headers: headers({ 'Content-Type': TYPES.txt }) });
    }
  },
};
