import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localApi } from './backend/local.mjs';
import { mime } from './web-types.mjs';

const root = fileURLToPath(new URL('./dist/client/', import.meta.url));
function argument(key, fallback) {
  const i = process.argv.indexOf(key);
  return i >= 0 && process.argv[i+1] ? process.argv[i+1] : fallback;
}
const port = Number(argument('--port', process.env.PORT || '8080'));
const host = argument('--host', process.env.HOST || '0.0.0.0');
const server = http.createServer(async (req, res) => {
  try {
    const base = process.env.PUBLIC_ORIGIN || ('http://' + (req.headers.host || 'localhost'));
    const url = new URL(req.url, base);
    if (process.argv.includes('--qa') && url.pathname === '/__rtc-check') {
      const bytes = await readFile(new URL('./tests/rtc-browser.html', import.meta.url));
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(bytes);
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 128 * 1024) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const response = await localApi(new Request(url, {method:req.method,headers:req.headers,
        body:chunks.length ? Buffer.concat(chunks) : undefined}));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405).end();return;}
    const filename = decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
    const target = path.resolve(root, '.'+filename);
    if (!target.startsWith(path.resolve(root)+path.sep)) {res.writeHead(404).end();return;}
    const bytes=await readFile(target);
    res.writeHead(200,{'Content-Type':mime(path.extname(target)),'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:bytes);
  } catch(error) {
    res.writeHead(error.code==='ENOENT'||error.code==='EISDIR'?404:500,{'Content-Type':'text/plain; charset=utf-8'});
    res.end('Não foi possível atender a solicitação.');
  }
});
server.listen(port,host,()=>console.log('Operação Spec Hero • http://localhost:'+server.address().port));
