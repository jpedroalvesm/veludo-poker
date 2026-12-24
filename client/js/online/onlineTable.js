/** Mesa online: a mesma tela do modo Solo, com condutor remoto, conversa, conexão dos participantes e relógio do servidor. */
import { isKnockout } from '../../../shared/game/session.js';
import { CALL } from '../../../shared/online/protocol.js';
import { button, dialog, iconButton, range, segmented, toast, toggle } from '../ui/components.js';
import { chips, fill, h } from '../ui/dom.js';
import { rankingList } from '../ui/screens/rankings.js';
import { SeatView } from '../ui/table/seat.js';
import { MODE_LABEL, TableScreen } from '../ui/table/tableScreen.js';
import { ChatPanel } from './chatPanel.js';
import { OnlineController } from './controller.js';
import { attempt, confirmLeave, countdown, invite, personMenu, signal, signalChip } from './people.js';

export function onlineTableScreen(app, nav, { audio }) {
  const screen = new OnlineTable(app, nav, nav.online, audio);
  return { el: screen.el, mounted: () => screen.start(), destroy: () => screen.destroy() };
}

class OnlineTable extends TableScreen {
  /** @param {any} app @param {any} nav @param {import('./connection.js').Online} online @param {any} audio */
  constructor(app, nav, online, audio) {
    const { game } = online;
    super(app, nav, structuredClone(game.session), audio, { online, info: game, mySeat: game.seat });
    /** @type {import('./connection.js').Online} */
    this.online = online;
    /** @type {OnlineController} */
    this.controller = this.controller;
    this.onHide = () => this.visibility();
  }

  createController() { return new OnlineController(this.online, this.session, this); }

  build() {
    super.build();
    const { online } = this;
    this.shape = this.shapeOf(this.info);
    const menu = iconButton('menu', 'Menu da mesa (Esc)', () => this.openPause());
    this.menuButton.replaceWith(menu);
    this.menuButton = menu;

    this.chat = new ChatPanel(online, { onsound: () => { if (!this.chatVisible) this.audio.play('toggle'); } });
    this.unread = h('span.contador', { hidden: true });
    this.chatButton = iconButton('chat', 'Conversa', () => this.openPanel('chat'));
    this.chatButton.append(this.unread);
    this.chip = signalChip(online);
    this.actions.prepend(this.chip.el);
    this.actions.append(this.chatButton);

    this.tabs = ['chat', 'log'].map((id) => h('button', { type: 'button', role: 'tab', dataset: { aba: id }, onclick: () => this.showTab(id) }, id === 'chat' ? 'Conversa' : 'Ações da mesa'));
    fill(this.log.querySelector('header'), h('div.abas', { role: 'tablist' }, this.tabs), iconButton('close', 'Fechar painel', () => this.toggleLog(false)));
    this.log.setAttribute('aria-label', 'Conversa e histórico da mão');
    this.log.append(this.chat.el);
    this.showTab('chat');

    this.offs = [
      online.on('room', () => this.presence()), online.on('chat', () => this.paintUnread()), online.on('read', () => this.paintUnread()),
      online.on('status', () => this.presence()),
    ];
    this.paintUnread();
  }

  start() {
    super.start();
    this.ticker = setInterval(() => this.tick(), 250);
    this.presence();
  }

  destroy() {
    clearInterval(this.ticker);
    this.offs.forEach((off) => off());
    this.chip.destroy();
    this.chat.destroy();
    super.destroy();
  }

  /** Aba escondida: conclui os movimentos em curso; ao voltar, mostra a situação atual. */
  visibility() {
    if (document.hidden) this.stage.getAnimations({ subtree: true }).forEach((a) => a.finish());
    else this.controller.catchUp();
  }

  // ------------------------------------------------ painel lateral

  get chatVisible() { return !this.log.hidden && this.log.dataset.aba === 'chat' && !document.hidden; }

  /** @param {string} id */
  showTab(id) {
    this.log.dataset.aba = id;
    for (const tab of this.tabs) tab.setAttribute('aria-selected', String(tab.dataset.aba === id));
    this.chat.setOpen(!this.log.hidden && id === 'chat');
    this.logList.scrollTop = this.logList.scrollHeight;
  }

  /** @param {string} id */
  openPanel(id) {
    if (!this.log.hidden && this.log.dataset.aba === id) return this.toggleLog(false);
    this.log.hidden = false;
    this.showTab(id);
    this.place();
  }

  toggleLog(show = this.log.hidden || this.log.dataset.aba !== 'log') {
    if (show) return this.openPanel('log');
    this.log.hidden = true;
    this.chat?.setOpen(false);
    this.place();
  }

  paintUnread() {
    this.unread.hidden = !this.online.unread;
    this.unread.textContent = String(this.online.unread);
  }

  // ------------------------------------------------ estado recebido

  shapeOf({ seat, session }) { return `${seat}|${session.seats.map((s) => (s.status === 'empty' ? '' : s.id)).join()}`; }

  /** Guarda a situação recebida; refaz os lugares se alguém entrou ou saiu. @param {any} u */
  adopt(u) {
    this.info = u;
    this.mySeat = u.seat;
    const shape = this.shapeOf(u);
    if (shape === this.shape) return false;
    this.shape = shape;
    for (const v of this.seats) v.el.remove();
    for (const seat in this.betEls) this.removeBet(Number(seat));
    this.seats = this.session.seats.map((seat) => new SeatView(seat, seat.seat === this.mySeat));
    for (const v of this.seats) this.stage.insertBefore(v.el, this.dealer);
    this.place();
    this.presence();
    return true;
  }

  sync() {
    super.sync();
    this.presence();
  }

  /** Mudança sem lances: ajusta textos e lugares sem mexer nas cartas nem nos botões. */
  refresh() {
    this.updateTitle();
    const { hand, seats } = this.session;
    const mid = hand && hand.phase !== 'complete';
    seats.forEach((s, i) => {
      if (mid && hand.players.some((p) => p.seat === i)) return;
      if (s.status === 'active') this.seats[i].setStack(s.stack);
      this.seats[i].setOut(s.status === 'out' || s.status === 'away', s.place);
    });
    this.presence();
  }

  updateTitle() {
    super.updateTitle();
    if (this.online.room) this.title.append(h('span.opcional', `Sala ${this.online.room.code}`));
  }

  /** Conexão de cada participante, desenhada sobre o retrato. */
  presence() {
    const members = new Map(this.online.room?.members.map((m) => [m.id, m]));
    this.session.seats.forEach((s, i) => {
      if (s.kind !== 'human' || s.status === 'empty') return;
      const m = members.get(s.id), view = this.seats[i];
      if (!m) view.setPresence(s.status === 'out' ? null : 'saiu', 'Saiu');
      else if (!m.online) view.setPresence('sem-conexao', m.until === null ? '…' : countdown(m.until - performance.now()));
      else if (m.away && s.status !== 'out') view.setPresence('ausente', 'Ausente');
      else view.setPresence(null);
    });
  }

  /** Relógio da vez e contagem das reservas. */
  tick() {
    const turn = this.controller.turn;
    const hand = this.session.hand;
    const live = turn?.clock && hand && hand.toAct === turn.seat;
    this.seats.forEach((v, i) => {
      if (!live || i !== turn.seat) return v.setClock(null);
      const left = Math.min(turn.clock, turn.endsAt - performance.now());
      v.setClock(Math.max(0, Math.ceil(left / 1000)));
    });
    if (this.online.room?.members.some((m) => !m.online)) this.presence();
  }

  // ------------------------------------------------ vez de jogar

  /** Vez de outra pessoa ou de um bot. */
  watch(turn, left) {
    if (turn.clock) this.seats[turn.seat].setTurn(true, turn.clock, Math.min(left, turn.clock));
    else this.thinking(turn.seat, left);
  }

  sending() { this.controls.idle({ message: 'Enviando…' }); }

  get absent() { return Boolean(this.online.room?.members.find((m) => m.id === this.online.player.id)?.away); }

  /** Fora da vez: o que mostrar no lugar dos botões. */
  rest() {
    const { info, me, session: s, controls } = this;
    const cash = !isKnockout(s);
    const hand = s.hand && s.hand.phase !== 'complete' ? s.hand : null;
    const say = (message, action = null) => controls.idle({ message, action });
    if (!me) return say(info.queued ? 'Você entra na próxima mão' : 'Você está assistindo à partida');
    if (me.status === 'out' && !cash) return say(`Você terminou em ${me.place}º lugar. Acompanhe o fim da disputa.`);
    if (this.absent) return say('Você está ausente: a mesa passa ou desiste por você.', button('Voltar ao jogo', { kind: 'ouro', onclick: () => attempt(this.online.request(CALL.back)) }));
    if (me.stack === 0 && cash && !hand?.players.some((p) => p.seat === this.mySeat)) {
      if (info.rebuying) return say('Recompra pedida: você volta na próxima mão');
      if (s.config.rebuys === false) return say('Suas fichas acabaram e esta mesa não tem recompra');
      return say('Suas fichas acabaram', button(`Recomprar ${chips(s.config.stack)}`, { kind: 'ouro', onclick: () => this.rebuy() }));
    }
    if (info.waiting) return say('Aguardando mais um participante para a próxima mão', button('Convidar', { kind: 'contorno', icon: 'link', onclick: () => invite(this.online) }));
    if (hand && hand.toAct !== null && hand.toAct !== this.mySeat) this.on_turn({ seat: hand.toAct });
  }

  async on_turn(e) {
    if (e.seat !== this.mySeat && (this.absent || !this.me)) {
      this.seats.forEach((v, i) => v.setTurn(i === e.seat));
      return;
    }
    await super.on_turn(e);
  }

  /** Ação que o servidor fez por alguém. */
  async on_auto({ seat, why, type }) {
    const act = type === 'check' ? 'check automático' : 'fold automático';
    if (seat === this.mySeat) {
      if (why === 'timeout') toast(`Tempo esgotado: ${act}`);
      return;
    }
    this.note([this.who(seat), { timeout: ' deixou o tempo acabar', away: ' está ausente', left: ' saiu da mesa' }[why], `: ${act}`], 'fold');
  }

  async on_summary({ eliminated, rebought }) {
    const { seats } = this.session;
    await this.summary({ eliminated: eliminated.map((e) => ({ ...seats[e.seat], place: e.place })), rebought: rebought.map((i) => seats[i]) });
  }

  async rebuy() {
    if (await attempt(this.online.request(CALL.rebuy))) {
      this.audio.play('chips', 5);
      this.info.rebuying = true;
      if (this.me?.stack === 0) this.rest();
      else toast('Suas fichas serão completadas na próxima mão');
    }
  }

  /** @param {any} record */
  finished(record) {
    const mine = record.standings.find((s) => s.id === this.online.player.id);
    if (mine) this.audio.play(mine.place === 1 ? 'triumph' : mine.net > 0 ? 'win' : 'lose');
    this.nav.go(record.hands > 0 ? 'onlineResults' : 'room', { record, decisions: this.controller.decisions });
  }

  // ------------------------------------------------ menu da mesa

  /** A partida online não pausa: o menu abre por cima e o jogo segue. */
  async openPause() {
    if (this.controller.stopped || this.pauseOpen) return;
    this.pauseOpen = true;
    this.audio.play('tap');
    const { online, session: s, me } = this, set = this.app.settings;
    const missing = me ? s.config.stack - me.stack : 0;
    const topUp = me && !isKnockout(s) && s.config.rebuys !== false && missing > 0 && me.stack > 0 && !this.info.rebuying;
    const choice = await dialog({
      title: 'Mesa', wide: true, dismiss: null,
      body: h('div.pausa',
        h('p', `${online.room?.name ?? 'Sala'}: ${MODE_LABEL[s.mode].toLowerCase()}, mão ${s.handNo}. O jogo continua enquanto este menu está aberto.`),
        h('div.botoes', button('Convidar', { icon: 'link', kind: 'contorno', onclick: () => invite(online) }),
          topUp && button(`Completar ${chips(missing)} fichas`, { kind: 'contorno', onclick: (e) => { /** @type {any} */ (e.target).closest('dialog').finish(null); this.rebuy(); } })),
        this.peopleList(),
        range({ label: 'Volume', value: Math.round(set.volume * 100), min: 0, max: 100, format: (v) => `${v}%`, onchange: (v) => { this.app.configure({ volume: v / 100, sound: v > 0 }); this.audio.play('chips', 2); } }),
        toggle({ label: 'Animações', checked: set.animations, onchange: (animations) => this.app.configure({ animations }) }),
        segmented({ label: 'Face das cartas', value: set.cardFace, options: [{ value: 'classic', label: 'Clássica' }, { value: 'jumbo', label: 'Índice grande' }], onchange: (cardFace) => this.app.configure({ cardFace }) }),
        h('details.pausa-ranking', h('summary', 'Ranking das mãos'), rankingList(true))),
      actions: [
        { label: 'Continuar', value: null, kind: 'ouro' },
        ...(online.isHost && !this.info.closing ? [{ label: 'Encerrar partida', value: 'stop' }] : []),
        { label: 'Sair da sala', value: 'leave', kind: 'perigo' },
      ],
    });
    this.pauseOpen = false;
    if (choice === 'leave') await confirmLeave(online);
    if (choice === 'stop' && await dialog({
      title: 'Encerrar a partida para todos?', body: h('p', isKnockout(s) ? 'A mão atual termina e a classificação sai pelas fichas do momento.' : 'A mão atual termina e o resultado é calculado com as fichas do momento.'),
      actions: [{ label: 'Encerrar', value: true, kind: 'perigo' }, { label: 'Continuar jogando', value: false }], dismiss: false,
    })) await attempt(online.request(CALL.stop));
  }

  peopleList() {
    const { online } = this;
    return h('ul.pessoas.compacta', (online.room?.members ?? []).map((m) => h('li',
      h('span.pessoas-nome', h('strong', m.name), m.id === online.room.hostId && h('span.etiqueta.ouro', 'Anfitrião')),
      m.online ? signal(m.latency) : h('span.campo-dica', 'sem conexão'),
      m.id !== online.player.id && iconButton('more', `Opções de ${m.name}`, (e) => { /** @type {any} */ (e.target).closest('dialog').finish(null); personMenu(online, m); }))));
  }
}
