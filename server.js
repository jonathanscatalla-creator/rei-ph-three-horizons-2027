'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const { RoomStore, normalizeRoomCode } = require('./lib/store');
const { generateQrSvg } = require('./lib/qr');

const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, reqPathname, headOnly = false) {
  const relPath = reqPathname === '/' ? 'index.html' : reqPathname.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, relPath);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      // Fallback to SPA index.html for clean room routes if not an API path
      if (err.code === 'ENOENT' && !path.extname(relPath)) {
        fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (err2, html) => {
          if (err2) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(headOnly ? undefined : html);
        });
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    res.end(headOnly ? undefined : content);
  });
}

function createAppServer(options = {}) {
  const dataDir = options.dataDir || path.join(__dirname, 'data');
  const facilitatorPin = String(options.facilitatorPin ?? process.env.FACILITATOR_PIN ?? '2027');
  const store = new RoomStore(dataDir);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (pathname !== '/api/health') {
      console.log(`[http] ${req.method} ${pathname}`);
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, x-facilitator-pin'
      });
      return res.end();
    }

    // Health check
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/api/health') {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end();
      }
      return sendJson(res, 200, { ok: true, rooms: store.rooms.size, timestamp: new Date().toISOString() });
    }

    // SVG QR Code generator
    if (req.method === 'GET' && pathname === '/api/qr') {
      const text = url.searchParams.get('text') || '';
      if (!text || text.length > 220) {
        return sendJson(res, 400, { error: 'Provide a valid text parameter (1–220 chars)' });
      }
      try {
        const svg = generateQrSvg(text);
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600'
        });
        return res.end(svg);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    // Facilitator passcode check
    if (req.method === 'POST' && pathname === '/api/auth/facilitator') {
      try {
        const body = await readJsonBody(req);
        const ok = String(body.pin || '').trim() === facilitatorPin;
        return sendJson(res, ok ? 200 : 401, { ok, error: ok ? undefined : 'Incorrect facilitator passcode' });
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }
    }

    // Room routes: /api/rooms/:code[/events|/actions]
    const roomMatch = pathname.match(/^\/api\/rooms\/([^/]+)(?:\/(events|actions))?$/);
    if (roomMatch) {
      const roomCode = normalizeRoomCode(decodeURIComponent(roomMatch[1]));
      const sub = roomMatch[2];

      if (req.method === 'GET' && !sub) {
        return sendJson(res, 200, store.getSnapshot(roomCode));
      }

      if (req.method === 'GET' && sub === 'events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no'
        });
        res.write(': connected\n\n');

        const unsubscribe = store.subscribe(roomCode, res);
        const heartbeat = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch (_) {}
        }, 25000);

        req.on('close', () => {
          clearInterval(heartbeat);
          unsubscribe();
        });
        return;
      }

      if (req.method === 'POST' && sub === 'actions') {
        try {
          const body = await readJsonBody(req);
          const pinHeader = String(req.headers['x-facilitator-pin'] || '').trim();
          const isFacilitator = pinHeader.length > 0 && pinHeader === facilitatorPin;
          const snapshot = store.applyAction(roomCode, body, isFacilitator);
          return sendJson(res, 200, snapshot);
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message });
        }
      }
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStatic(res, pathname, req.method === 'HEAD');
    }

    sendJson(res, 404, { error: 'Not found' });
  });

  return { server, store };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const { server } = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`REI PH Three Horizons SteerComm 2027 listening on http://${HOST}:${PORT}`);
  });
}

module.exports = { createAppServer };
