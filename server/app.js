/** Monta o servidor: páginas, tempo real, banco e salas. Usado pelo executável e pelos testes. */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { PUSH } from '../shared/online/protocol.js';
import { ROOT } from './config.js';
import { httpLimit, securityHeaders } from './middleware/security.js';
import { RoomManager } from './rooms/roomManager.js';
import { Address } from './services/address.js';
import { Database } from './services/database.js';
import { Sessions } from './services/sessions.js';
import { attachSockets } from './sockets/index.js';
import { createLogger } from './utils/logger.js';

const PUBLIC = join(ROOT, 'public');

/**
 * @param {ReturnType<typeof import('./config.js').readConfig>} config
 * @param {{ scale?: number, relaxed?: boolean }} [testing] `scale` encurta as esperas; `relaxed` afrouxa os limites por endereço
 */
export function createApp(config, { scale = 1, relaxed = false } = {}) {
  const log = createLogger(config.logLevel);
  const database = new Database(config.databaseFile);
  const sessions = new Sessions(database);
  const address = new Address(config);
  /** @type {Map<string, import('socket.io').Socket>} conexão atual de cada jogador */
  const sockets = new Map();

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders());
  if (!relaxed) app.use(httpLimit());
  app.get('/saude', (req, res) => { res.set('Cache-Control', 'no-store').json({ app: 'veludo-poker', ok: true }); });
  app.use(express.static(PUBLIC, {
    // Código e estilos levam a versão no endereço; a página é sempre conferida, para que atualizações apareçam.
    setHeaders: (res, path) => res.setHeader('Cache-Control', path.endsWith('.html') ? 'no-cache' : 'public, max-age=31536000, immutable'),
  }));
  app.use((req, res) => { res.status(404).type('text').send('Página não encontrada.'); });
  app.use(/** @type {import('express').ErrorRequestHandler} */ ((error, req, res, next) => {
    log.error('Falha ao atender um pedido:', error.message);
    if (res.headersSent) return next(error);
    res.status(error.status >= 400 && error.status < 500 ? error.status : 500).type('text').send('Não foi possível atender o pedido.');
  }));

  const server = createServer(app);
  const io = new Server(server, {
    serveClient: false, maxHttpBufferSize: 16 * 1024, pingInterval: 10000, pingTimeout: 9000,
    perMessageDeflate: { threshold: 1024 },
    // Só páginas servidas por este próprio servidor abrem conexão, qualquer que seja o endereço do momento.
    allowRequest: (req, done) => {
      const { origin, host } = req.headers;
      let same = !origin;
      try { same ||= new URL(origin).host === host; } catch { /* origem inválida */ }
      done(null, same);
    },
  });
  const rooms = new RoomManager({
    database, sessions, log, maxRooms: config.maxRooms, emptyRoomMs: config.emptyRoomMs, scale,
    send: (playerId, event, payload) => sockets.get(playerId)?.emit(event, payload),
  });
  rooms.restore();
  attachSockets(io, { rooms, sessions, sockets, address, log, relaxed });

  return {
    log, rooms, sockets, address, io, server,
    ready: () => existsSync(join(PUBLIC, 'index.html')),
    /** @returns {Promise<number>} porta em uso */
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ port: config.port, host: config.host }, () => {
        server.off('error', reject);
        const at = server.address();
        address.port = typeof at === 'object' && at ? at.port : config.port;
        resolve(address.port);
      });
    }),
    /** Avisa os jogadores, grava as salas e libera a porta. */
    close: async () => {
      io.emit(PUSH.error, { code: 'SHUTDOWN', message: 'O servidor está sendo encerrado. A sala fica guardada para a próxima vez.' });
      rooms.shutdown();
      await new Promise((done) => setTimeout(done, 60));
      await io.close();
      server.closeAllConnections?.();
      database.close();
    },
  };
}
