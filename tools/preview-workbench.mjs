import http from 'node:http';
import fs from 'node:fs/promises';
const port = Number(process.argv[2] || 33387);
const assets = {
  '/demo/': 'index.html',
  '/demo/app.js': 'app.js',
  '/demo/demo.js': 'demo.js',
  '/demo/style.css': 'style.css',
};
http
  .createServer(async (req, res) => {
    if (req.url === '/') {
      res.writeHead(302, { location: '/demo/' });
      return res.end();
    }
    if (req.method !== 'GET' || !Object.hasOwn(assets, req.url)) {
      res.writeHead(404);
      return res.end();
    }
    const name = assets[req.url];
    try {
      const buf = await fs.readFile(new URL('../workbench/' + name, import.meta.url));
      res.writeHead(200, {
        'cache-control': 'no-store',
        'content-security-policy':
          "default-src 'self'; connect-src 'none'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
        'content-type':
          (name.endsWith('js') ? 'text/javascript' : name.endsWith('css') ? 'text/css' : 'text/html') +
          '; charset=utf-8',
      });
      res.end(buf);
    } catch {
      res.writeHead(500);
      res.end();
    }
  })
  .listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/demo/'));
