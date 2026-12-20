import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { connect, Conflict } from './store.js';

const files = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/calendar.js': ['calendar.js', 'text/javascript'],
  '/calendar.css': ['calendar.css', 'text/css'],
  '/model.js': ['model.js', 'text/javascript'],
  '/sample.js': ['sample.js', 'text/javascript'],
  '/storage.js': ['storage.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/sunset.svg': ['sunset.svg', 'image/svg+xml']
};

export function makeServer(store) {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    function send(status, data, type = 'application/json') {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' });
      res.end(type === 'application/json' ? JSON.stringify(data) : data);
    }
    try {
      const host = req.headers.host;
      const port = req.socket.localPort;
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) return send(403, {});
      const origin = 'http://' + host;
      if (req.headers.origin && req.headers.origin !== origin) return send(403, {});
      const path = new URL(req.url, origin).pathname;
      if (req.method === 'GET' && Object.hasOwn(files, path)) {
        const [file, type] = files[path];
        let body = readFileSync(new URL('../assets/' + file, import.meta.url), 'utf8');
        if (path === '/') body = body.replace('content="browser"', 'content="local"');
        return send(200, body, type);
      }
      if (path === '/api/calendar') {
        if (req.method !== 'GET') return send(405, {});
        const calendar = store.readCalendar();
        if (calendar?.updatedAt) {
          const tag = '"calendar-' + calendar.updatedAt + '"';
          res.setHeader('ETag', tag);
          if (req.headers['if-none-match'] === tag) {
            res.writeHead(304);
            return res.end();
          }
        }
        return send(200, calendar);
      }
      if (path !== '/api/board') return send(404, {});
      if (req.method === 'GET') {
        const board = store.read();
        if (req.headers['if-none-match'] === '"' + board.revision + '"') {
          res.writeHead(304);
          return res.end();
        }
        res.setHeader('ETag', '"' + board.revision + '"');
        return send(200, board);
      }
      if (req.method !== 'POST') return send(405, {});
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return send(403, {});
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 8 * 1024 * 1024) return send(413, { error: '8MBを超えるファイルは取り込めません。' });
        chunks.push(chunk);
      }
      const { revision, action } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!Number.isSafeInteger(revision)) return send(400, { error: '更新番号が必要です。' });
      return send(200, store.change(action, revision));
    } catch (e) {
      send(e instanceof Conflict ? 409 : 400, { error: e.message });
    }
  });
}

function openBrowser(url) {
  const program = process.platform === 'darwin' ? 'open'
    : process.platform === 'win32' || process.env.WSL_DISTRO_NAME ? 'explorer.exe' : 'xdg-open';
  const proc = spawn(program, [url], { detached: true, stdio: 'ignore' });
  proc.on('error', () => console.log('上のURLをブラウザで開いてください。'));
  proc.unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const store = connect();
  const server = makeServer(store);
  server.on('error', err => {
    store.close();
    console.error(err.code === 'EADDRINUSE' ? 'ポートを使用中です。NEXTBOARD_PORTで別の番号を指定できます。' : err.message);
    process.exitCode = 1;
  });
  server.listen(Number(process.env.NEXTBOARD_PORT || 4318), '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    console.log('Nextboard  ' + url);
    if (!process.argv.includes('--no-open')) openBrowser(url);
  });
}
