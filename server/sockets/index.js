/**
 * Porta de entrada do tempo real. Cada mensagem passa por: limite de uso, limpeza dos dados e identificação
 * pelo token da conexão. O jogador nunca informa quem é, em que lugar está ou quantas fichas tem.
 */
import { CALL, PLAYER_AVATARS, PUSH } from '../../shared/online/protocol.js';
import { IllegalActionError } from '../../shared/core/rules.js';
import { Limiter } from '../middleware/limits.js';
import { clientIp, isLocal } from '../services/address.js';
import { hashPassword } from '../services/passwords.js';
import * as clean from '../utils/clean.js';
import { UserError } from '../utils/errors.js';

/** Recusas por excesso até a conexão ser derrubada. */
const ABUSE = 200;
const ACTIONS = ['fold', 'check', 'call', 'bet', 'raise', 'allin'];

/**
 * @param {import('socket.io').Server} io
 * @param {{ rooms: import('../rooms/roomManager.js').RoomManager, sessions: import('../services/sessions.js').Sessions,
 *   sockets: Map<string, import('socket.io').Socket>, address: import('../services/address.js').Address, log: any, relaxed?: boolean }} deps
 */
export function attachSockets(io, { rooms, sessions, sockets, address, log, relaxed = false }) {
  const many = relaxed ? 1000 : 1; // os testes abrem dezenas de clientes do mesmo endereço
  const limits = {
    connect: new Limiter(30 * many, 0.5 * many), create: new Limiter(6 * many, 1 / 30 * many),
    // Erros de código ou senha: contêm quem tenta adivinhar.
    wrong: new Limiter(10 * many, 1 / 8 * many),
  };

  io.use((socket, next) => {
    const ip = clientIp(socket.request);
    if (!limits.connect.take(ip)) return next(new Error('Muitas conexões em pouco tempo. Aguarde um instante.'));
    const known = sessions.resume(socket.handshake.auth?.token);
    const created = known ? null : sessions.create();
    socket.data = { ip, player: known ?? created.session, token: created?.token ?? null, local: isLocal(socket.request) };
    address.learn(socket.request);
    next();
  });

  io.on('connection', (socket) => {
    const { player, ip } = socket.data;
    const limiter = new Limiter(30 * many, 10 * many);
    let refused = 0;

    /** Registra uma chamada: valida, executa e responde. */
    const on = (event, run) => socket.on(event, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : typeof payload === 'function' ? payload : () => {};
      const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      if (!limiter.take('all')) {
        if (++refused > ABUSE) return socket.disconnect(true); // nenhuma pessoa chega perto disso
        return reply({ ok: false, code: 'RATE', message: 'Muitas ações em pouco tempo. Espere um instante.' });
      }
      try {
        reply({ ok: true, data: (await run(data)) ?? null });
      } catch (error) {
        if (error instanceof UserError) return reply({ ok: false, code: error.code, message: error.message, extra: error.extra });
        if (error instanceof IllegalActionError) return reply({ ok: false, code: error.code, message: error.message });
        log.error(`Falha ao tratar ${event}:`, error);
        reply({ ok: false, code: 'INTERNAL', message: 'O servidor não conseguiu concluir o pedido. Tente de novo.' });
      }
    });

    /** Contato com uma sala por código: erros repetidos do mesmo endereço são barrados. */
    const guarded = async (run) => {
      if (!limits.wrong.take(ip)) throw new UserError('RATE', 'Muitas tentativas. Aguarde alguns segundos e confira o código.');
      const result = await run();
      limits.wrong.give(ip); // só os erros contam
      return result;
    };
    const room = () => rooms.roomOf(player.playerId);

    // ---------------------------------------------- jogador
    on(CALL.profile, (d) => {
      const name = clean.nickname(d.name);
      const avatar = clean.oneOf(d.avatar, PLAYER_AVATARS, 'Retrato');
      const current = rooms.places.get(player.playerId);
      if (current && (name !== player.name || avatar !== player.avatar)) throw new UserError('IN_ROOM', 'Saia da sala para mudar o apelido ou o retrato.');
      Object.assign(player, { name, avatar });
      sessions.save(player);
      return { id: player.playerId, name, avatar };
    });
    on(CALL.ping, (d) => {
      const current = rooms.places.get(player.playerId);
      if (current && Number.isFinite(d.last)) reportLatency(current, player.playerId, d.last);
    });

    // ---------------------------------------------- salas
    on(CALL.create, async (d) => {
      if (!limits.create.take(ip)) throw new UserError('RATE', 'Muitas salas criadas em pouco tempo. Aguarde um minuto.');
      const created = await rooms.create(player, { name: d.name, password: clean.password(d.password), config: d.config });
      return snapshot(created, player.playerId);
    });
    on(CALL.peek, (d) => guarded(() => {
      const found = rooms.find(clean.code(d.code));
      return { code: found.code, name: found.name, locked: Boolean(found.passwordHash), playing: Boolean(found.table), people: found.size, seats: found.config.seats, mine: found.members.has(player.playerId) };
    }));
    on(CALL.join, (d) => guarded(async () => snapshot(await rooms.join(player, clean.code(d.code), clean.password(d.password)), player.playerId)));
    on(CALL.leave, () => { room().leave(player.playerId); });
    on(CALL.configure, (d) => { room().configure(player.playerId, d); });
    on(CALL.password, async (d) => {
      const target = room();
      target.requireHost(player.playerId);
      target.requireLobby();
      const password = clean.password(d.password);
      target.passwordHash = password ? await hashPassword(password) : null;
      target.changed();
    });
    on(CALL.ready, (d) => { room().setReady(player.playerId, clean.flag(d.ready, 'Pronto')); });
    on(CALL.kick, (d) => { room().kick(player.playerId, clean.id(d.id)); });
    on(CALL.mute, (d) => { room().mute(player.playerId, clean.id(d.id), clean.flag(d.muted, 'Silenciar')); });
    on(CALL.host, (d) => { room().handOver(player.playerId, clean.id(d.id)); });
    on(CALL.addBot, (d) => { room().addBot(player.playerId, d.style, d.level); });
    on(CALL.setBot, (d) => { room().setBot(player.playerId, clean.id(d.id), d.level); });
    on(CALL.removeBot, (d) => { room().removeBot(player.playerId, clean.id(d.id)); });

    on(CALL.claim, (d) => guarded(() => rooms.claim(player, clean.code(d.code), clean.password(d.password))));
    on(CALL.answerClaim, (d) => {
      const claim = rooms.answerClaim(player.playerId, clean.id(d.id), clean.flag(d.accept, 'Resposta'));
      const visitor = sockets.get(claim.previousId ?? claim.player.playerId);
      if (!claim.accepted) {
        visitor?.emit(PUSH.error, { code: 'CLAIM_DENIED', message: 'O anfitrião não confirmou o retorno. Entre com outro apelido.' });
        return;
      }
      if (!visitor) return;
      sockets.delete(claim.previousId);
      sockets.set(claim.player.playerId, visitor);
      claim.room.connect(claim.player.playerId);
      greet(visitor);
    });

    // ---------------------------------------------- partida
    on(CALL.start, () => { room().start(player.playerId); });
    on(CALL.stop, () => { room().stop(player.playerId); });
    on(CALL.action, (d) => room().requireTable(player.playerId).act(player.playerId, {
      id: clean.id(d.id), turn: clean.integer(d.turn, 1, Number.MAX_SAFE_INTEGER, 'Vez'), type: clean.oneOf(d.type, ACTIONS, 'Jogada'),
      ...(d.amount === undefined || d.amount === null ? {} : { amount: clean.integer(d.amount, 1, Number.MAX_SAFE_INTEGER, 'Aposta') }),
    }));
    on(CALL.rebuy, () => room().requireTable(player.playerId).requestRebuy(player.playerId));
    on(CALL.back, () => { room().requireTable(player.playerId).setAway(player.playerId, false); });
    on(CALL.sync, () => {
      const current = room();
      return { room: current.view(), game: current.table ? current.gameState(player.playerId) : null };
    });

    // ---------------------------------------------- chat
    on(CALL.say, (d) => {
      const current = room();
      current.broadcast(PUSH.chat, current.chat.say(current.member(player.playerId), d.text));
    });

    // ---------------------------------------------- conexão
    socket.on('disconnect', () => {
      if (sockets.get(player.playerId) !== socket) return; // já substituída por outra aba
      sockets.delete(player.playerId);
      rooms.places.get(player.playerId)?.disconnect(player.playerId);
    });

    const previous = sockets.get(player.playerId);
    sockets.set(player.playerId, socket);
    if (previous) {
      previous.emit(PUSH.replaced);
      previous.disconnect(true);
    }
    rooms.places.get(player.playerId)?.connect(player.playerId);
    greet(socket);
  });

  /** Tudo o que alguém precisa para entrar ou retomar: identidade, sala, conversa e mesa. */
  function greet(socket) {
    const { player, token, local } = socket.data;
    const current = rooms.places.get(player.playerId);
    socket.emit(PUSH.session, {
      ...(token ? { token } : {}), player: { id: player.playerId, name: player.name, avatar: player.avatar },
      address: { url: address.publicUrl, lan: local ? address.lan() : [] }, ...(current ? snapshot(current, player.playerId) : { room: null, chat: [], game: null }),
    });
  }

  function snapshot(current, playerId) {
    return { room: current.view(), chat: current.chat.messages, game: current.table ? current.gameState(playerId) : null };
  }

  /** A medida vem do navegador e serve só para exibição. */
  function reportLatency(current, playerId, ms) {
    const member = current.members.get(playerId);
    if (!member) return;
    member.latency = Math.max(0, Math.min(9999, Math.round(ms)));
    const now = Date.now();
    if (now - (current.latencyAt ?? 0) < 4000) return;
    current.latencyAt = now;
    current.broadcast(PUSH.latency, Object.fromEntries(current.online.map((m) => [m.id, m.latency])));
  }

  address.onChange = (url) => io.emit(PUSH.address, { url });
}
