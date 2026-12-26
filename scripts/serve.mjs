// A static server for development and tests, with the strict policy as a header.
// `node scripts/serve.mjs <folder> [--path /experiments/madame-needle] [--port 8080]`
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CSP } from './csp.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
};

/** Serves `folder` under `path`, which answers both with and without its trailing slash. */
export function serve(folder, { path = '', port = 0 } = {}) {
  const root = resolve(folder);
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const inside = pathname === path || pathname.startsWith(`${path}/`);
    const file = join(root, normalize(decodeURIComponent(pathname.slice(path.length)) || '/'));
    const target = file === root + sep || file === root ? join(root, 'index.html') : file;
    if (!inside || !target.startsWith(root + sep) || !statSync(target, { throwIfNoEntry: false })?.isFile()) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, {
      'content-type': TYPES[extname(target)] ?? 'text/plain; charset=utf-8',
      'content-security-policy': CSP,
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    createReadStream(target).pipe(response);
  });
  return new Promise((done) => {
    server.listen(port, '127.0.0.1', () => done({ server, url: `http://localhost:${server.address().port}${path}` }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { path: { type: 'string', default: '' }, port: { type: 'string', default: '8080' } },
  });
  const { url } = await serve(positionals[0] ?? 'site', { path: values.path.replace(/\/$/, ''), port: Number(values.port) });
  console.log(`Madame Needle is waiting at ${url}`);
}
