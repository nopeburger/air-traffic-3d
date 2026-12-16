// Local preview: node dev.mjs [port]
// Serves the site and runs worker/worker.js at /feed, so the page and the proxy share an origin.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from './worker/worker.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2]) || 8000;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (url.pathname.startsWith('/feed/')) {
        const forward = new Request(`http://localhost${url.pathname.slice(5)}${url.search}`, { method: req.method, headers: { Accept: 'application/json' } });
        const out = await handle(forward, {}, null);
        res.writeHead(out.status, Object.fromEntries(out.headers));
        return res.end(Buffer.from(await out.arrayBuffer()));
    }
    if (url.pathname === '/config.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript' });
        return res.end("window.AIR_TRAFFIC_CONFIG = { proxy: '/feed', pollMs: 4000 };");
    }
    const file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Air Traffic 3D on http://localhost:${port}`));
