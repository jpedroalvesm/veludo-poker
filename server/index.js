/** Executável do servidor. Uso: `node server/index.js` (ou os arquivos .bat, que também abrem o túnel). */
import { createApp } from './app.js';
import { loadEnvFile, readConfig } from './config.js';

const tell = (message, done = () => {}) => (process.send && process.connected ? process.send(message, done) : done());

/** @type {ReturnType<typeof createApp>|undefined} */
let app;
let stopping = false;

async function stop() {
  if (stopping || !app) return;
  stopping = true;
  app.log.info('Encerrando o servidor…');
  setTimeout(() => process.exit(), 3000).unref();
  await app.close();
  process.exit();
}

try {
  loadEnvFile();
  const config = readConfig();
  app = createApp(config);
  if (!app.ready()) throw Object.assign(new Error('A pasta public não foi encontrada. Baixe o projeto completo ou rode: npm install && npm run build'), { code: 'NO_PUBLIC' });
  const port = await app.listen();
  app.log.info(`Veludo Poker no ar: http://localhost:${port}`);
  tell({ type: 'ready', port });
} catch (error) {
  const text = error.code === 'EADDRINUSE' ? 'A porta já está em uso por outro programa. Escolha outra em .env (PORT=3001, por exemplo).' : error.message;
  console.error(text);
  tell({ type: 'failed', code: error.code ?? 'ERROR', message: text }, () => process.exit(1));
}

// O iniciador conversa por aqui: informa o endereço do túnel e pede o encerramento.
process.on('message', (/** @type {any} */ message) => {
  if (message?.type === 'tunnel') app.address.setTunnel(message.url);
  if (message?.type === 'stop') stop();
});
process.on('disconnect', stop); // o iniciador foi fechado
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', stop);
process.on('unhandledRejection', (error) => app.log.error('Erro não tratado:', error));
process.on('uncaughtException', (error) => {
  app.log.error('Erro grave:', error);
  process.exitCode = 1;
  stop();
});
