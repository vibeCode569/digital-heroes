// Standalone production worker (PRD §07/13 — "heavy work runs server-side",
// deployable to Railway). It exposes the SAME generation module as an HTTP
// endpoint, so the Next.js app can offload render/CSV jobs to a separate
// process without any code fork. See docs/DEPLOYMENT.md.
//
// This is intentionally minimal and framework-free (Node http) to keep the
// deployment surface small. Auth is a shared secret header.
import http from 'node:http';
import { generateProduction } from '../src/server/production/generate';

const PORT = Number(process.env.WORKER_PORT ?? 4000);
const SECRET = process.env.WORKER_SHARED_SECRET ?? '';

const server = http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/jobs/generate') {
    if (!SECRET || req.headers['x-worker-secret'] !== SECRET) {
      res.writeHead(401).end('unauthorized');
      return;
    }
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      try {
        const { orderId, csv } = JSON.parse(body || '{}');
        const result = await generateProduction(orderId, { csv });
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
      } catch (e) {
        res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: (e as Error).message }));
      }
    });
    return;
  }
  if (req.url === '/health') { res.writeHead(200).end('ok'); return; }
  res.writeHead(404).end('not found');
});

server.listen(PORT, () => console.log(`[worker] listening on :${PORT}`));
