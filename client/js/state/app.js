/**
 * Estado do aplicativo: perfil, configurações, estatísticas, histórico e partidas salvas.
 * Toda alteração passa por aqui e é gravada no armazenamento local.
 */
import { LocalStorage } from '../storage/storage.js';
import { emptyStats, pushBalance, recordHand, recordSession } from '../stats/stats.js';
import { HAND_LIMIT, SESSION_LIMIT, handRecord, sessionRecord } from '../stats/history.js';
import { human, humanNet, leave, settleHand } from '../../../shared/game/session.js';

export const STARTING_BANKROLL = 50000;
export const MAX_SAVES = 6;

export const DEFAULT_SETTINGS = {
  // Padrões de nova partida
  opponents: 5, difficulty: 'medium', bb: 100, stackBb: 100, clock: 30,
  // Ritmo e apresentação
  speed: 'normal', animations: true, felt: 'esmeralda', rail: 'couro',
  cardFace: 'classic', cardBack: 'esmeralda', fourColor: false,
  // Áudio
  sound: true, volume: 0.7,
  // Informações estratégicas fora do treino
  hints: false,
};

export const SPEEDS = {
  slow: { label: 'Lenta', factor: 1.6 },
  normal: { label: 'Normal', factor: 1 },
  fast: { label: 'Rápida', factor: 0.55 },
  turbo: { label: 'Turbo', factor: 0.25 },
};

export class App {
  /** @param {LocalStorage} [storage] */
  constructor(storage = new LocalStorage()) {
    this.storage = storage;
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
    /** Avisos surgidos antes de haver uma tela para mostrá-los. @type {string[]} */
    this.pendingProblems = [];
    storage.onProblem = (message) => {
      if (this.listeners.has('problem')) this.emit('problem', message);
      else this.pendingProblems.push(message);
    };
    storage.onQuota = () => {
      if (!this.hands?.length) return false;
      this.hands = this.hands.slice(Math.ceil(this.hands.length / 2));
      return true;
    };
    this.load();
  }

  load() {
    const s = this.storage;
    this.settings = { ...DEFAULT_SETTINGS, ...s.get('settings', {}) };
    this.profile = { name: 'Você', avatar: 'j1', bankroll: STARTING_BANKROLL, refills: 0, lessons: [], welcomed: false, setups: {}, ...s.get('profile', {}) };
    this.stats = { ...emptyStats(), ...s.get('stats', {}) };
    /** @type {import('../stats/history.js').HandRecord[]} */
    this.hands = s.get('hands', []);
    /** @type {import('../stats/history.js').SessionRecord[]} */
    this.sessions = s.get('sessions', []);
    /** @type {Record<string, import('../../../shared/game/session.js').Session>} */
    this.saves = s.get('saves', {});
    if (!this.stats.curve.length) pushBalance(this.stats, this.balance(), 'start');
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners.get(event) || []) fn(payload);
  }

  // ------------------------------------------------ configurações e perfil

  /** @param {Partial<typeof DEFAULT_SETTINGS>} patch */
  configure(patch) {
    Object.assign(this.settings, patch);
    this.storage.set('settings', this.settings);
    this.emit('settings', this.settings);
  }

  updateProfile(patch) {
    Object.assign(this.profile, patch);
    this.storage.set('profile', this.profile);
    this.emit('profile', this.profile);
  }

  completeLesson(id) {
    if (!this.profile.lessons.includes(id)) this.updateProfile({ lessons: [...this.profile.lessons, id] });
  }

  /** Saldo total: banca mais as fichas que estão em mesas de cash e duelos em andamento. */
  balance() {
    const table = Object.values(this.saves)
      .filter((s) => s.mode === 'cash' || s.mode === 'headsup')
      .reduce((sum, s) => sum + (s.status === 'playing' ? liveStack(s) : 0), 0);
    return this.profile.bankroll + table;
  }

  /** Recarga gratuita de fichas virtuais até o valor inicial. */
  refill() {
    const missing = STARTING_BANKROLL - this.balance();
    if (missing <= 0) return 0;
    this.updateProfile({ bankroll: this.profile.bankroll + missing, refills: this.profile.refills + 1 });
    pushBalance(this.stats, this.balance(), 'refill');
    this.storage.set('stats', this.stats);
    return missing;
  }

  /** @param {number} amount */
  spend(amount) {
    if (amount > this.profile.bankroll) throw new Error('Saldo de fichas insuficiente.');
    this.updateProfile({ bankroll: this.profile.bankroll - amount });
  }

  // ------------------------------------------------ partidas

  /** Começa a acompanhar uma partida nova e cobra a entrada. @param {import('../../../shared/game/session.js').Session} session */
  openSession(session) {
    if (Object.keys(this.saves).length >= MAX_SAVES) throw new Error('Limite de partidas em andamento atingido.');
    if (session.mode !== 'training') this.spend(human(session).invested);
    this.save(session);
  }

  /** @param {import('../../../shared/game/session.js').Session} session */
  save(session) {
    session.updatedAt = Date.now();
    this.saves[session.id] = session;
    this.storage.set('saves', this.saves);
  }

  /** Partidas em andamento, da mais recente para a mais antiga. */
  openSessions() {
    return Object.values(this.saves).filter((s) => s.status === 'playing').sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Registra a mão no histórico e nas estatísticas. @param {import('../../../shared/game/session.js').Session} session */
  finishHand(session) {
    recordHand(this.stats, session);
    if (session.mode === 'cash' || session.mode === 'headsup') pushBalance(this.stats, this.balance(), 'hand');
    const record = handRecord(session);
    if (record) {
      this.hands.push(record);
      if (this.hands.length > HAND_LIMIT) this.hands.splice(0, this.hands.length - HAND_LIMIT);
      this.storage.set('hands', this.hands);
    }
    this.storage.set('stats', this.stats);
    this.save(session);
  }

  /** Encerra a partida, devolve as fichas e arquiva o resultado. @param {import('../../../shared/game/session.js').Session} session */
  closeSession(session) {
    const me = human(session);
    const net = humanNet(session);
    if (session.mode !== 'training') this.updateProfile({ bankroll: this.profile.bankroll + me.prize });
    delete this.saves[session.id];
    this.storage.set('saves', this.saves);
    const record = sessionRecord(session);
    if (session.handNo > 0) {
      this.sessions.push(record);
      if (this.sessions.length > SESSION_LIMIT) this.sessions.shift();
      this.storage.set('sessions', this.sessions);
      recordSession(this.stats, session, net);
      if (session.mode === 'tournament') pushBalance(this.stats, this.balance(), 'tournament');
      else if (this.stats.curve.at(-1)?.v !== this.balance()) pushBalance(this.stats, this.balance(), 'leave'); // fichas deixadas no pote
      this.storage.set('stats', this.stats);
    }
    return record;
  }

  /** Encerra uma partida salva sem voltar à mesa. @param {import('../../../shared/game/session.js').Session} session */
  abandon(session) {
    if (session.hand?.phase === 'complete' && session.settledHand !== session.hand.handNo) {
      settleHand(session);
      session.settledHand = session.hand.handNo;
      this.finishHand(session);
    }
    leave(session);
    return this.closeSession(session);
  }

  clearHistory() {
    this.hands = [];
    this.sessions = [];
    this.storage.set('hands', []);
    this.storage.set('sessions', []);
  }

  resetStats() {
    this.stats = emptyStats();
    pushBalance(this.stats, this.balance(), 'start');
    this.storage.set('stats', this.stats);
  }

  resetAll() {
    this.storage.clear();
    this.load();
    this.emit('settings', this.settings);
    this.emit('profile', this.profile);
  }

  importBackup(text) {
    this.storage.importAll(text);
    this.load();
    this.emit('settings', this.settings);
    this.emit('profile', this.profile);
  }
}

/** Fichas do jogador agora, inclusive no meio de uma mão. @param {import('../../../shared/game/session.js').Session} session */
export function liveStack(session) {
  const me = human(session);
  const inHand = session.hand && session.hand.phase !== 'complete' && session.hand.players.find((p) => p.seat === me.seat);
  return inHand ? inHand.stack + inHand.committed + inHand.dead : me.stack;
}
