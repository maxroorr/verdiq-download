// VERDIQ website — verdiq.nexorallc.co
// Cloudflare Worker by NEXORA LLC. Serves the site from the public GitHub repo
// maxroorr/verdiq-download and joins the large downloads back together from their parts.

const ORIGIN = 'https://raw.githubusercontent.com/maxroorr/verdiq-download/main/';
const PART = 3780000;

const BIG = {
  '/downloads/VERDIQ-Setup-1.0.0.exe': { size: 82002668, parts: 22, prefix: 'setup', type: 'application/vnd.microsoft.portable-executable', download: true },
  '/downloads/VERDIQ-Portable-1.0.0.zip': { size: 112313830, parts: 30, prefix: 'portable', type: 'application/zip', download: true },
  '/media/verdiq-film.mp4': { size: 10164665, parts: 3, prefix: 'film', type: 'video/mp4', download: false },
};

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

function headers(extra) {
  const h = new Headers(SECURITY);
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return h;
}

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
  const h = headers({
    'Content-Type': f.type, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
  });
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
  return { response: new Response(readable, { status, headers: h }), pump };
}

async function serveFile(path, status = 200) {
  const r = await fetch(ORIGIN + 'site' + path, { cf: { cacheEverything: true, cacheTtl: 300 } });
  if (!r.ok) return null;
  const ext = path.split('.').pop().toLowerCase();
  const long = /^\/media\//.test(path) || /\.(ico|png|svg)$/.test(path);
  return new Response(r.body, {
    status,
    headers: headers({
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': long ? 'public, max-age=604800' : 'public, max-age=300',
      ...(path === '/latest.json' ? { 'Access-Control-Allow-Origin': '*' } : {}),
    }),
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname === 'www.verdiq.nexorallc.co') return Response.redirect(`https://verdiq.nexorallc.co${url.pathname}${url.search}`, 301);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: headers({ Allow: 'GET, HEAD' }) });

    let path = decodeURIComponent(url.pathname);
    if (path.includes('..')) return new Response('Bad Request', { status: 400 });
    if (path === '/' || path === '/index.html') path = '/index.html';
    if (path.endsWith('/')) path += 'index.html';

    const big = BIG[path];
    if (big) {
      const out = await serveBig(request, big, path);
      if (out instanceof Response) return out;
      ctx.waitUntil(out.pump);
      return out.response;
    }

    const res = await serveFile(path);
    if (res) return res;
    if (!/\.[a-z0-9]+$/i.test(path)) {
      const page = await serveFile(path + '.html');
      if (page) return page;
    }
    return (await serveFile('/404.html', 404)) || new Response('Not Found', { status: 404 });
  },
};
