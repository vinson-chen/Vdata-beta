const http = require('http');
const fs = require('fs');
const path = require('path');

const DIR = '/Users/chenhui/Desktop/vinson/Vdata/packages/admin/dist';
const PORT = 5188;
const API_TARGET = 'http://localhost:3001';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.mjs':  'text/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
};

const server = http.createServer((req, res) => {
  // Proxy /api/* requests to the backend server
  if (req.url.startsWith('/api')) {
    const options = {
      hostname: 'localhost',
      port: 3001,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: 'localhost:3001' },
    };

    const proxy = http.request(options, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
    });

    proxy.on('error', () => {
      res.writeHead(502);
      res.end(JSON.stringify({ error: 'Backend API unavailable' }));
    });

    req.pipe(proxy);
    return;
  }

  // strip query string
  const urlPath = req.url.split('?')[0];
  let filePath = path.join(DIR, urlPath);

  // SPA: if file doesn't exist, serve index.html
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIR, 'index.html');
  }

  const ext = path.extname(filePath);
  const contentType = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Vdata Admin running at http://localhost:${PORT}`);
  console.log(`API proxy: /api/* -> ${API_TARGET}`);
});
