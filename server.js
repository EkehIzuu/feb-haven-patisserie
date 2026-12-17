const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  PUBLIC_DIR,
  sendJson,
  handleHealth,
  handleSite,
  handleSession,
  handleLogin,
  handleLogout,
  handleUpload
} = require('./lib/backend');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

function serveStaticFile(req, res, pathname) {
  const safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const spaRoutes = new Set(['/', '/about', '/products', '/offers', '/contact', '/admin']);
  if (spaRoutes.has(pathname) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    if (!path.extname(pathname) || spaRoutes.has(pathname)) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl =
    ext === '.html'
      ? 'no-cache'
      : ['.jpg', '.jpeg', '.png', '.webp', '.svg', '.ico'].includes(ext)
        ? 'public, max-age=86400'
        : 'public, max-age=3600';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  try {
    if (pathname === '/api/health' && req.method === 'GET') return await handleHealth(req, res);
    if (pathname === '/api/site') return await handleSite(req, res);
    if (pathname === '/api/admin/session' && req.method === 'GET') return await handleSession(req, res);
    if (pathname === '/api/admin/login') return await handleLogin(req, res);
    if (pathname === '/api/admin/logout') return await handleLogout(req, res);
    if (pathname === '/api/upload') return await handleUpload(req, res);

    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStaticFile(req, res, pathname);
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'File or payload is too large.' });
    }
    if (err.message === 'INVALID_JSON') {
      return sendJson(res, 400, { error: 'Invalid JSON request.' });
    }
    console.error('Server error:', err);
    return sendJson(res, 500, { error: 'Internal server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`FEB HAVEN PATISSERIE running at http://localhost:${PORT}`);
});
