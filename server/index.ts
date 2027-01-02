import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Server as SocketIOServer } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/protocol';
import { ServerDataStore } from './dataStore';
import { OnlineRoomManager } from './OnlineRoomManager';
import { registerPlayerApi } from './playerApi';
import { registerLegalPages } from './legalPages';
import { registerIOSSafariPage } from './iosPage';

const app = express();
app.use(express.json({ limit: '1mb' }));

// Allow Capacitor Android APK WebView origins to call /api/* seamlessly
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const server = http.createServer(app);
// Keep Node's default unlimited maxConnections and tune keep-alive for Cloud Run HTTP/2 & WebSocket concurrency
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: { origin: true, credentials: true },
  // Disable per-socket zlib compression windows (~300 KB/socket) so 1,000 concurrent players fit comfortably in 512 MiB RAM
  perMessageDeflate: false,
  maxHttpBufferSize: 64 * 1024,
  pingInterval: 15_000,
  pingTimeout: 25_000,
  connectionStateRecovery: {
    maxDisconnectionDuration: 90_000,
    skipMiddlewares: true,
  },
});

const store = new ServerDataStore();
const { persistUgcReport, rankingService } = registerPlayerApi(app, store);
const roomManager = new OnlineRoomManager(io, store, persistUgcReport, rankingService);
registerLegalPages(app);
registerIOSSafariPage(app);

io.on('connection', (socket) => {
  roomManager.attachSocket(socket);
});

app.get('/api/health', (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    catalog: {
      characters: store.catalog.characters.length,
      arenas: store.catalog.arenas.length,
      questions: store.getTotalQuestions(),
    },
    online: roomManager.getStats(),
    memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
  });
});

// Serve built client in production (or public assets in dev)
const distClient = path.resolve(process.cwd(), 'dist/client');
if (fs.existsSync(distClient)) {
  app.use(
    '/assets',
    express.static(path.join(distClient, 'assets'), {
      etag: true,
      lastModified: true,
      setHeaders: (res, filePath) => {
        // Only Vite content-hashed bundles/fonts are truly immutable; unhashed artwork/audio must revalidate
        if (/-[A-Za-z0-9_-]{8}\.(js|css|woff2?)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
        }
      },
    }),
  );

  // Fallback redirect for HD 2280x1080 arenas & loading themes offloaded to GitHub Pages CDN on Cloud Run
  const bgCdnBase = (process.env.BG_CDN_BASE || 'https://nguyendinhduy20-lang.github.io/knowledge-fighter-2d').replace(/\/+$/, '');
  app.get(/^\/assets\/(fields\/[a-z0-9_-]+\/arenas\/[a-z0-9_.-]+\.webp|update2\/loading\/themes\/[a-z0-9_.-]+\.webp)$/i, (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.redirect(302, `${bgCdnBase}${req.originalUrl}`);
  });

  // Serve lossless pre-compressed .json.gz for both Vietnamese (/data/questions/) and English (/data/questions_en/) question banks
  const serveCompressedQuestionDir = (subDir: 'questions' | 'questions_en') => {
    app.get(`/data/${subDir}/:file`, (req, res, next) => {
      const file = String(req.params.file || '');
      if (!/^[a-z0-9_-]+\.json$/i.test(file)) return next();
      const jsonPath = path.join(distClient, 'data', subDir, file);
      const gzPath = `${jsonPath}.gz`;
      const hasGz = fs.existsSync(gzPath);
      const hasRaw = fs.existsSync(jsonPath);
      if (!hasGz && !hasRaw) return next();

      const acceptEnc = String(req.headers['accept-encoding'] || '');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Vary', 'Accept-Encoding');

      if (acceptEnc.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        if (hasGz) return res.sendFile(gzPath);
        fs.createReadStream(jsonPath).pipe(zlib.createGzip({ level: 4 })).pipe(res);
        return;
      }
      if (hasRaw) return res.sendFile(jsonPath);
      fs.createReadStream(gzPath).pipe(zlib.createGunzip()).pipe(res);
    });
  };
  serveCompressedQuestionDir('questions');
  serveCompressedQuestionDir('questions_en');

  app.use(
    '/data',
    express.static(path.join(distClient, 'data'), {
      maxAge: 0,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.use(
    express.static(distClient, {
      index: false,
      maxAge: '1h',
    }),
  );
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/socket.io')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      return res.sendFile(path.join(distClient, 'index.html'));
    }
    next();
  });
}

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

server.listen(port, host, () => {
  console.log(`Đấu Trường Tri Thức server listening at http://localhost:${port}`);
});
