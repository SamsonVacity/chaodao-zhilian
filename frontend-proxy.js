const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST = path.join(__dirname, 'cdzl-frontend/dist');
const PORT = 8081;
const ADMIN_API = 'http://localhost:3100';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
};

const proxy = (targetUrl, req, res) => {
  const url = new URL(req.url, targetUrl);
  const opts = {
    hostname: url.hostname, port: url.port,
    path: url.pathname + url.search,
    method: req.method,
    headers: { ...req.headers, host: url.host },
  };
  const proxyReq = http.request(opts, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });
  proxyReq.on('error', (e) => { res.writeHead(502); res.end('Bad Gateway'); });
  req.pipe(proxyReq);
};

const server = http.createServer((req, res) => {
  // Proxy /admin-api/ → admin-backend:3100
  if (req.url.startsWith('/admin-api/')) {
    req.url = req.url.replace(/^\/admin-api/, '');
    return proxy(ADMIN_API, req, res);
  }
  // Serve static files
  let filePath = path.join(DIST, req.url === '/' ? 'index.html' : req.url);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST, 'index.html');
  }
  const ext = path.extname(filePath);
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', ext === '.html' ? 'no-cache' : 'max-age=31536000');
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Frontend serving on :${PORT}`);
  console.log(`Admin-api proxy → ${ADMIN_API}`);
});
