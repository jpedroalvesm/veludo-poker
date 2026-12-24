/** Sala antes da partida: participantes, regras, convite, conversa e início. */
import { LEVELS, STYLES } from '../../../shared/ai/profiles.js';
import { CALL, minimumPlayers } from '../../../shared/online/protocol.js';
import { button, dialog, iconButton, pageHeader, portrait, select, toast } from '../ui/components.js';
import { fill, h, signed } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { levelOptions } from '../ui/screens/settings.js';
import { ChatPanel, collapsibleChat } from './chatPanel.js';
import { attempt, confirmLeave, copyText, countdown, invite, personMenu, signal, signalChip } from './people.js';
import { prizeRows, rulesForm, rulesSummary } from './rules.js';

/** Escolha do próximo bot, mantida enquanto a página estiver aberta. */
const nextBot = { style: '', level: 'medium' };

export function lobbyScreen(app, nav, { audio }) {
  /** @type {import('./connection.js').Online} */
  const online = nav.online;
  const people = h('ul.pessoas');
  const seats = h('p.campo-dica');
  const botRow = h('div.sala-bot');
  const rules = h('div');
  const code = h('div.sala-codigo');
  const action = h('div.sala-acao');
  const scores = h('section.sala-placar');
  const title = h('h1');
  const chip = signalChip(online);
  const chat = collapsibleChat(new ChatPanel(online, { onsound: () => audio.play('toggle') }), online);
  const me = () => online.room.members.find((m) => m.id === online.player.id);

  // ------------------------------------------------ regras: o anfitrião edita aqui e o servidor confirma
  let draft = null, waiting = {}, timer = 0, wasHost = null, shown = '';
  const push = (patch) => {
    Object.assign(waiting, patch);
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const sent = waiting;
      waiting = {};
      timer = 0;
      if (!(await attempt(online.request(CALL.configure, sent)))) shown = ''; // recusado: volta ao que vale
      drawRules();
    }, 300);
  };
  function drawRules() {
    if (!online.room || timer) return;
    const { config } = online.room, host = online.isHost;
    const now = JSON.stringify([config, host, host && online.room.members.length + online.room.bots.length]);
    // O próprio anfitrião acabou de mexer: o formulário já mostra estes valores.
    if (now === shown || (host && wasHost && shown && JSON.stringify(draft) === JSON.stringify(config))) { shown = now; return; }
    shown = now;
    wasHost = host;
    draft = { ...config };
    fill(rules, host ? rulesForm(draft, push, { people: online.room.members.length + online.room.bots.length }) : rulesSummary(config));
  }

  // ------------------------------------------------ participantes
  function drawPeople() {
    const { room, isHost } = online;
    fill(people, room.members.map((m) => {
      const mine = m.id === online.player.id, host = m.id === room.hostId;
      const state = !m.online ? `Sem conexão${m.until === null ? '' : `, lugar reservado por ${countdown(m.until - performance.now())}`}` : host ? 'Conduz a sala' : m.ready ? 'Pronto para jogar' : 'Ainda não confirmou';
      return h('li', { class: m.online ? '' : 'fora', dataset: { pronto: m.ready || host ? 'sim' : 'nao' } }, portrait(m.avatar),
        h('span.pessoas-nome', h('strong', m.name), mine && h('span.etiqueta', 'Você'), host && h('span.etiqueta.ouro', 'Anfitrião'), m.muted && h('span.etiqueta', 'Silenciado'),
          h('span.pessoas-estado', state)),
        m.online && signal(m.latency),
        mine ? h('span.vao') : iconButton('more', `Opções de ${m.name}`, () => personMenu(online, m)));
    }), room.bots.map((b) => h('li', { dataset: { pronto: 'sim' } }, portrait(b.id),
      h('span.pessoas-nome', h('strong', b.name), h('span.etiqueta', { dataset: { estilo: b.style } }, STYLES[b.style].label), h('span.pessoas-estado', isHost ? STYLES[b.style].summary : `Bot, nível ${LEVELS[b.level].label.toLowerCase()}`)),
      isHost && select({ label: `Nível de ${b.name}`, value: /** @type {any} */ (b.level), options: levelOptions(), onchange: (level) => attempt(online.request(CALL.setBot, { id: b.id, level })) }),
      isHost ? iconButton('close', `Remover ${b.name}`, () => attempt(online.request(CALL.removeBot, { id: b.id }))) : h('span.vao'))));
    const free = room.config.seats - room.members.length - room.bots.length;
    seats.textContent = free === 0 ? 'A mesa está completa.' : free === 1 ? 'Há mais um lugar.' : `Há mais ${free} lugares.`;
    drawBotRow(free);
  }

  let botShape = '';
  function drawBotRow(free) {
    const shape = `${online.isHost}|${free > 0}`;
    if (shape === botShape) return;
    botShape = shape;
    botRow.hidden = !online.isHost;
    fill(botRow,
      select({ label: 'Estilo do bot', value: /** @type {any} */ (nextBot.style), options: [{ value: '', label: 'Qualquer estilo' }, ...Object.entries(STYLES).map(([value, s]) => ({ value, label: s.label }))], onchange: (style) => { nextBot.style = style; } }),
      select({ label: 'Dificuldade', value: /** @type {any} */ (nextBot.level), options: levelOptions(), onchange: (level) => { nextBot.level = level; } }),
      button('Adicionar bot', { icon: 'plus', kind: 'contorno', disabled: free <= 0, onclick: () => attempt(online.request(CALL.addBot, { style: nextBot.style || null, level: nextBot.level })) }));
  }

  // ------------------------------------------------ convite e início
  const REACH = {
    internet: 'O convite abre em qualquer navegador, de qualquer lugar.',
    rede: 'Este convite só funciona para quem está na mesma rede (Wi-Fi). Para jogar pela internet, abra o servidor pelo iniciar-online.bat.',
    aqui: 'O servidor só está acessível neste computador. Para convidar amigos, abra-o pelo iniciar-online.bat.',
  };
  function drawCode() {
    const { room } = online;
    title.textContent = room.name;
    fill(code, h('span', 'Código da sala', room.locked && h('i.cadeado', { html: icon('lock'), title: 'Sala com senha' })), h('strong', room.code),
      h('div.botoes', button('Copiar código', { icon: 'copy', kind: 'contorno', onclick: async () => toast(await copyText(room.code) ? 'Código copiado' : `O código é ${room.code}`) }),
        button('Convidar', { icon: 'link', kind: 'contorno', onclick: () => invite(online) })),
      h('p.campo-dica', REACH[online.reach]),
      online.isHost && h('button.ligacao', { type: 'button', onclick: changePassword }, room.locked ? 'Mudar ou tirar a senha' : 'Proteger com senha'));
  }

  function drawAction() {
    const { room, isHost } = online;
    const present = room.members.filter((m) => m.online), total = present.length + room.bots.length;
    const missing = minimumPlayers(room.config.mode) - total;
    const late = present.filter((m) => !m.ready && m.id !== room.hostId);
    const hint = missing > 0 ? (missing === 1 ? 'Falta ao menos um participante' : `Faltam ao menos ${missing} participantes`) : late.length ? `Falta confirmar: ${late.map((m) => m.name).join(', ')}` : isHost ? 'Todos prontos' : 'O anfitrião já pode começar';
    const ready = me()?.ready;
    fill(action,
      room.config.mode === 'tournament' && total > 1 && h('dl.dados', prizeRows(room.config, total).map(([k, v]) => [h('dt', k), h('dd', v)])),
      isHost
        ? button('Começar a partida', { kind: 'ouro grande', disabled: missing > 0 || late.length > 0, onclick: () => attempt(online.request(CALL.start)) })
        : button(ready ? 'Pronto: aguardando o anfitrião' : 'Estou pronto', { icon: ready ? 'check' : undefined, kind: ready ? 'contorno grande' : 'ouro grande', onclick: () => attempt(online.request(CALL.ready, { ready: !ready })) }),
      h('p.campo-dica', { role: 'status' }, hint));
  }

  function drawScores() {
    const { room } = online;
    scores.hidden = !room.scores.length;
    fill(scores, h('h2', 'Placar da sala'), h('ol.classificacao', room.scores.map((s, i) => h('li', { class: s.id === online.player.id ? 'eu' : '' },
      h('span.classificacao-lugar', `${i + 1}º`), portrait(s.avatar), h('strong', s.name),
      h('span', h('b', { dataset: { sinal: Math.sign(s.net) } }, signed(s.net)), ` · venceu ${s.wins} de ${s.matches}`)))),
      h('p.campo-dica', 'Soma das partidas desde que a sala foi criada, em fichas virtuais.'),
      room.last && button('Ver a última partida', { kind: 'contorno', onclick: () => nav.go('onlineResults', { record: room.last }) }));
  }

  async function changePassword() {
    const field = h('input', { type: 'text', id: 'senha-sala', maxlength: 40, autocomplete: 'off', placeholder: 'Sem senha' });
    const ok = await dialog({
      title: 'Senha da sala', body: h('div', h('p', 'Quem já está na sala continua. Deixe em branco para abrir a quem tiver o código.'), h('div.campo', h('label', { for: 'senha-sala' }, 'Nova senha'), h('span.entrada', field))),
      actions: [{ label: 'Salvar', value: true, kind: 'ouro' }, { label: 'Cancelar', value: false }], dismiss: false,
    });
    if (ok && await attempt(online.request(CALL.password, { password: field.value }))) toast(field.value ? 'Senha definida' : 'Sala sem senha');
  }

  function draw() {
    if (!online.room) return;
    drawCode();
    drawPeople();
    drawRules();
    drawAction();
    drawScores();
  }

  draw();
  const offs = [online.on('room', draw), online.on('latency', () => online.room && drawPeople()), online.on('address', () => online.room && drawCode())];
  const ticker = setInterval(() => { if (online.room?.members.some((m) => !m.online)) drawPeople(); }, 1000);
  const header = pageHeader('', () => confirmLeave(online), chip.el);
  header.querySelector('h1').replaceWith(title);
  header.querySelector('button').title = 'Sair da sala';
  header.querySelector('button').setAttribute('aria-label', 'Sair da sala');
  return {
    el: h('main.tela', header, h('div.pagina.preparo.sala',
      h('div.sala-principal',
        h('section', h('h2', 'Participantes'), people, seats, botRow),
        h('section', h('h2', 'Regras da mesa'), rules), scores),
      h('div.sala-lado', h('aside.preparo-resumo', { 'aria-label': 'Convite e início' }, code, action), chat.el))),
    destroy: () => {
      offs.forEach((off) => off());
      clearInterval(ticker);
      clearTimeout(timer);
      if (timer && online.room) online.request(CALL.configure, waiting).catch(() => {}); // última mudança ainda não enviada
      chip.destroy();
      chat.destroy();
    },
  };
}

