const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads');
const DATA_FILE = path.join(ROOT_DIR, 'data', 'site-data.json');
const TMP_DATA_FILE = '/tmp/feb-haven-site-data.json';
const KV_KEY = 'febhaven:site_data_v1';

const SESSION_COOKIE = 'fh_admin_session';

function isVercelEnv() {
  return Boolean(process.env.VERCEL);
}

function getKvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

function readBundledSiteData() {
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  return JSON.parse(raw);
}

async function readSiteData() {
  const kv = getKvConfig();
  if (kv) {
    try {
      const res = await fetch(`${kv.url}/get/${encodeURIComponent(KV_KEY)}`, {
        headers: { Authorization: `Bearer ${kv.token}` }
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.result) {
          return typeof json.result === 'string' ? JSON.parse(json.result) : json.result;
        }
      }
    } catch (err) {
      console.error('KV read fallback:', err.message);
    }
  }

  if (isVercelEnv() && fs.existsSync(TMP_DATA_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(TMP_DATA_FILE, 'utf8'));
    } catch {
      // fall through to bundled file
    }
  }

  return readBundledSiteData();
}

async function writeSiteData(data) {
  const kv = getKvConfig();
  if (kv) {
    const res = await fetch(`${kv.url}/set/${encodeURIComponent(KV_KEY)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(JSON.stringify(data))
    });
    if (!res.ok) {
      throw new Error(`KV write failed (${res.status})`);
    }
    return 'persistent';
  }

  if (isVercelEnv()) {
    fs.writeFileSync(TMP_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    return 'ephemeral';
  }

  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
  return 'persistent';
}

function getStorageMode() {
  if (getKvConfig()) return 'kv';
  if (isVercelEnv()) return 'ephemeral';
  return 'file';
}

async function getPublicSiteData() {
  const data = await readSiteData();
  const safe = { ...data };
  delete safe.admin;
  safe._meta = {
    storageMode: getStorageMode(),
    vercel: isVercelEnv()
  };
  return safe;
}

function getSigningSecret(siteData) {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const seed = String(process.env.ADMIN_PASSCODE || (siteData?.admin?.passcode) || 'febhaven2026');
  return crypto.createHash('sha256').update(`feb-haven-session:${seed}`).digest('hex');
}

function signSession(payload, siteData) {
  const secret = getSigningSecret(siteData);
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySession(token, siteData) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const secret = getSigningSecret(siteData);
  const [encoded, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

async function isAuthenticated(req, siteDataArg) {
  const siteData = siteDataArg || (await readSiteData());
  const cookies = parseCookies(req);
  return Boolean(verifySession(cookies[SESSION_COOKIE], siteData));
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeSiteUpdate(incoming, existing) {
  const next = {
    business: {
      ...existing.business,
      ...(incoming.business || {})
    },
    about: {
      ...existing.about,
      ...(incoming.about || {})
    },
    customOrder: {
      ...(existing.customOrder || {}),
      ...(incoming.customOrder || {})
    },
    delivery: {
      ...existing.delivery,
      ...(incoming.delivery || {})
    },
    offersConfig: {
      ...existing.offersConfig,
      ...(incoming.offersConfig || {})
    },
    offers: Array.isArray(incoming.offers) ? incoming.offers : existing.offers,
    categories: Array.isArray(incoming.categories) ? incoming.categories : existing.categories,
    products: Array.isArray(incoming.products) ? incoming.products : existing.products,
    admin: { ...existing.admin }
  };

  if (incoming.newPasscode && typeof incoming.newPasscode === 'string' && incoming.newPasscode.trim().length >= 4) {
    next.admin.passcode = incoming.newPasscode.trim();
  }
  return next;
}

function buildCookieHeader(value, maxAgeSec) {
  const securePart = isVercelEnv() ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${securePart}`;
}

async function handleHealth(req, res) {
  return sendJson(res, 200, { ok: true, service: 'feb-haven-patisserie', storageMode: getStorageMode() });
}

async function handleSite(req, res) {
  if (req.method === 'GET') {
    return sendJson(res, 200, await getPublicSiteData());
  }
  if (req.method === 'PUT') {
    const existing = await readSiteData();
    if (!(await isAuthenticated(req, existing))) {
      return sendJson(res, 401, { error: 'Owner authentication required' });
    }
    const body = await readJsonBody(req, 3 * 1024 * 1024);
    const updated = sanitizeSiteUpdate(body, existing);
    const persistence = await writeSiteData(updated);
    const safe = { ...updated };
    delete safe.admin;
    safe._meta = { storageMode: getStorageMode(), vercel: isVercelEnv() };
    return sendJson(res, 200, { ok: true, persistence, site: safe });
  }
  return sendJson(res, 405, { error: 'Method Not Allowed' });
}

async function handleSession(req, res) {
  return sendJson(res, 200, { authenticated: await isAuthenticated(req) });
}

async function handleLogin(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
  const body = await readJsonBody(req, 16 * 1024);
  const provided = String(body.passcode || '');
  const data = await readSiteData();
  const expected = String(process.env.ADMIN_PASSCODE || (data.admin && data.admin.passcode) || 'febhaven2026');

  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!valid) {
    return sendJson(res, 401, { error: 'Incorrect passcode' });
  }

  const token = signSession({ role: 'owner', exp: Date.now() + 7 * 24 * 60 * 60 * 1000 }, data);
  return sendJson(res, 200, { authenticated: true }, { 'Set-Cookie': buildCookieHeader(token, 7 * 24 * 60 * 60) });
}

async function handleLogout(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
  return sendJson(res, 200, { authenticated: false }, { 'Set-Cookie': buildCookieHeader('', 0) });
}

async function handleUpload(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
  const data = await readSiteData();
  if (!(await isAuthenticated(req, data))) {
    return sendJson(res, 401, { error: 'Owner authentication required' });
  }

  const body = await readJsonBody(req, 7 * 1024 * 1024);
  const dataUrl = String(body.dataUrl || '');
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return sendJson(res, 400, { error: 'Please upload a valid PNG, JPG, or WebP image.' });
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const mime = `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) {
    return sendJson(res, 400, { error: 'Image must be 5 MB or smaller.' });
  }
  const baseSlug =
    String(body.filename || 'product')
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'product';
  const outName = `${Date.now()}-${baseSlug}.${ext}`;

  // Optional Vercel Blob REST upload when BLOB_READ_WRITE_TOKEN is configured
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blobRes = await fetch(`https://blob.vercel-storage.com/feb-haven/${outName}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
        'Content-Type': mime,
        'x-api-version': '7'
      },
      body: buf
    });
    if (blobRes.ok) {
      const blobJson = await blobRes.json();
      return sendJson(res, 200, { ok: true, url: blobJson.url });
    }
  }

  if (isVercelEnv()) {
    // Fallback on Vercel without Blob: return inline data URL (client already compresses photos)
    return sendJson(res, 200, { ok: true, url: dataUrl });
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS_DIR, outName), buf);
  return sendJson(res, 200, { ok: true, url: `/uploads/${outName}` });
}

module.exports = {
  PUBLIC_DIR,
  sendJson,
  handleHealth,
  handleSite,
  handleSession,
  handleLogin,
  handleLogout,
  handleUpload
};
