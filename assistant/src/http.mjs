// Small HTTP helpers shared by the assistant and voice endpoints.

export const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

/** Only this site's own pages may call the endpoints from a browser (no free AI or speech for other sites). */
export function sameSite(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] ?? req.headers.host;
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  try { if (origin && new URL(origin).host !== host) return false; } catch { return false; }
  return true;
}

export const clientAddress = (req) => String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket?.remoteAddress || '';

/** The request body as bytes, refused (code 'too-large') beyond `max`. */
export function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(Object.assign(new Error('too large'), { code: 'too-large' })); req.destroy(); } else parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

export async function readJson(req, max) {
  const buf = await readBody(req, max);
  try { return JSON.parse(buf.toString('utf8') || '{}'); } catch { throw Object.assign(new Error('bad json'), { code: 'bad-request' }); }
}
