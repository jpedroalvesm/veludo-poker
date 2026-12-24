/** Criar uma sala, entrar por código e o painel Online do menu. */
import { CALL, DEFAULT_CONFIG, LIMITS, PLAYER_AVATARS } from '../../../shared/online/protocol.js';
import { button, dialog, pageHeader, toast } from '../ui/components.js';
import { fill, h, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { profileForm } from '../ui/screens/settings.js';
import { MODE_LABEL } from '../ui/table/tableScreen.js';
import { copyText } from './people.js';
import { rulesForm, rulesSummary } from './rules.js';

/** Letras e números que o servidor usa nos códigos: sem O, 0, I, 1 e L, que se confundem. */
const tidyCode = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/** Apelido e retrato: começa com o perfil do modo Solo e o mantém atualizado. */
function identity(app) {
  const draft = { name: app.profile.welcomed && app.profile.name !== 'Você' ? app.profile.name : '', avatar: app.profile.welcomed ? app.profile.avatar : PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)] };
  const el = h('section', h('h2', 'Quem é você na mesa'), profileForm(draft, (patch) => Object.assign(draft, patch), 'Apelido'));
  const field = /** @type {HTMLInputElement} */ (el.querySelector('input[type="text"]'));
  field.placeholder = 'Como seus amigos chamam você';
  field.maxLength = LIMITS.name;
  return {
    el, field,
    /** Confirma com o servidor e guarda no perfil. @param {import('./connection.js').Online} online */
    async confirm(online) {
      const name = draft.name.trim();
      if (name.length < 2) {
        field.focus();
        throw new Error('Escolha um apelido com pelo menos 2 letras.');
      }
      await online.identify({ name, avatar: draft.avatar });
      app.updateProfile({ name: online.player.name, avatar: online.player.avatar, welcomed: true });
    },
  };
}

/** Botão que mostra que o pedido está em andamento e o erro logo abaixo. */
function submit(label, run) {
  const problem = h('p.alerta', { role: 'alert', hidden: true });
  const say = (message) => { problem.textContent = message; problem.hidden = !message; };
  const el = button(label, { kind: 'ouro grande', onclick: () => go() });
  async function go() {
    if (el.disabled) return;
    el.disabled = true;
    say('');
    try { await run(say); } catch (error) { say(error.message); } finally { el.disabled = false; }
  }
  return { el, problem, go, say };
}

const textField = (label, props, hint) => h('div.campo', h('label', { for: props.id }, label), h('span.entrada', h('input', { type: 'text', autocomplete: 'off', ...props })), hint && h('p.campo-dica', hint));

// ==================================================== criar

export function createScreen(app, nav) {
  /** @type {import('./connection.js').Online} */
  const online = nav.online;
  online.open();
  const me = identity(app);
  const config = { ...DEFAULT_CONFIG, ...(online.saved.config || {}) };
  const summary = h('div');
  const drawSummary = () => fill(summary, rulesSummary(config));
  const rules = rulesForm(config, drawSummary);
  drawSummary();
  const name = textField('Nome da sala', { id: 'sala-nome', maxlength: LIMITS.room, placeholder: 'Mesa de sexta' });
  const password = textField('Senha', { id: 'sala-senha', maxlength: LIMITS.password, placeholder: 'Sem senha' }, 'Opcional. O código já é secreto; a senha é uma proteção a mais.');
  const send = submit('Criar sala', async () => {
    await me.confirm(online);
    await online.create({ name: name.querySelector('input').value, password: password.querySelector('input').value, config });
    online.save({ config });
    nav.go('room');
  });
  return {
    el: h('main.tela', pageHeader('Criar sala', () => nav.go('menu', { tab: 'online' })), h('div.pagina.preparo',
      h('div', me.el, h('section.sala-dados', h('h2', 'A sala'), h('div.duplo', name, password)), h('section', h('h2', 'Regras da mesa'), rules)),
      h('aside.preparo-resumo', { 'aria-label': 'Resumo da sala' }, h('h2', 'Como fica'), summary, send.problem, send.el,
        h('p.campo-dica', 'Os bots entram na próxima tela, e as regras podem mudar até o início.')))),
  };
}

// ==================================================== entrar

export function joinScreen(app, nav, { code: invited = '' }) {
  /** @type {import('./connection.js').Online} */
  const online = nav.online;
  online.open();
  const me = identity(app);
  const code = h('input.codigo-campo', {
    type: 'text', id: 'codigo', value: tidyCode(invited), maxlength: 12, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false,
    placeholder: 'ABC234', 'aria-label': 'Código da sala', oninput: (e) => { e.target.value = tidyCode(e.target.value); look(); },
  });
  const password = h('input', { type: 'password', id: 'senha', maxlength: LIMITS.password, autocomplete: 'off' });
  const passwordRow = h('div.campo', { hidden: true }, h('label', { for: 'senha' }, 'Senha da sala'), h('span.entrada', password));
  const found = h('div.sala-achada', { role: 'status' });
  const claimRow = h('div.sala-retorno', { hidden: true });
  let asked = 0;

  /** Mostra a sala assim que o código fica completo. */
  async function look() {
    const ticket = ++asked;
    send.say('');
    claimRow.hidden = true;
    if (code.value.length < 6) return fill(found, h('p.campo-dica', 'São 6 letras e números. O anfitrião vê o código na sala dele.'));
    if (online.status !== 'online') return fill(found, h('p.campo-dica', 'Conectando ao servidor…'));
    try {
      const room = await online.request(CALL.peek, { code: code.value });
      if (ticket !== asked) return;
      passwordRow.hidden = !room.locked || room.mine;
      fill(found, h('strong', room.name), h('p.campo-dica', `${plural(room.people, 'participante', 'participantes')} de ${room.seats}${room.locked ? ', com senha' : ''}. ${room.mine ? 'Você já está nesta sala.' : room.playing ? 'A partida já começou.' : 'Ainda na preparação.'}`));
    } catch (error) {
      if (ticket !== asked) return;
      passwordRow.hidden = true;
      fill(found, h('p.campo-dica.erro', error.message));
    }
  }

  const send = submit('Entrar na sala', async () => {
    if (code.value.length !== 6) { code.focus(); throw new Error('O código tem 6 letras e números.'); }
    claimRow.hidden = true;
    await me.confirm(online);
    try {
      await online.join(code.value, password.value);
    } catch (error) {
      if (error.code === 'NEED_PASSWORD') { passwordRow.hidden = false; password.focus(); }
      if (error.code === 'NAME_TAKEN' && error.extra?.claimable) return offerReturn();
      throw error;
    }
    nav.go(online.game ? 'onlineTable' : 'room');
  });

  /** O lugar com este apelido está vazio por queda: pode ser a mesma pessoa em outro endereço ou aparelho. */
  function offerReturn() {
    claimRow.hidden = false;
    fill(claimRow, h('p', `Alguém chamado ${online.player.name} está nesta sala, sem conexão no momento. Se é você, peça o lugar de volta: o anfitrião confirma. Se não é, escolha outro apelido.`),
      button('Sou eu, quero meu lugar', { kind: 'contorno', onclick: async (e) => {
        /** @type {HTMLButtonElement} */ (e.target).disabled = true;
        try {
          await online.request(CALL.claim, { code: code.value, password: password.value });
          fill(claimRow, h('p', 'Pedido enviado. Você entra assim que o anfitrião confirmar.'));
        } catch (error) {
          claimRow.hidden = true;
          send.say(error.message);
        }
      } }));
  }

  for (const field of [me.field, password]) field.addEventListener('keydown', (e) => { if (e.key === 'Enter') send.go(); });
  code.addEventListener('keydown', (e) => { if (e.key === 'Enter') send.go(); });
  const offs = [
    online.on('status', () => { if (online.status === 'online') look(); }),
    online.on('problem', () => { claimRow.hidden = true; }),
  ];
  look();
  return {
    el: h('main.tela', pageHeader('Entrar em uma sala', () => nav.go('menu', { tab: 'online' })), h('div.pagina.preparo.entrada-sala',
      me.el,
      h('div.sala-lado',
        h('aside.preparo-resumo', { 'aria-label': 'Código da sala' }, h('label.codigo-rotulo', { for: 'codigo' }, 'Código da sala'), code, found, passwordRow),
        h('div.entrada-enviar', claimRow, send.problem, send.el)))),
    mounted: () => (code.value ? me.field : code).focus({ preventScroll: true }),
    destroy: () => offs.forEach((off) => off()),
  };
}

// ==================================================== menu

const row = (title, text, onclick) => h('button.modo', { type: 'button', onclick }, h('strong', title), h('span', text), h('i', { html: icon('next') }));

/** Conteúdo da opção Online no menu. @returns {{ el: Element, open: () => void, destroy: () => void }} */
export function onlineMenu(app, nav) {
  /** @type {import('./connection.js').Online} */
  const online = nav.online;
  const back = h('section.retomar', { 'aria-label': 'Sala em andamento' });
  const state = h('div.menu-servidor');
  const busy = () => dialog({
    title: 'Você já está em uma sala', body: h('p', `Volte à sala ${online.room.code} ou saia dela antes de entrar em outra.`),
    actions: [{ label: 'Voltar à sala', value: true, kind: 'ouro' }, { label: 'Fechar', value: false }], dismiss: false,
  }).then((go) => go && nav.go(online.game ? 'onlineTable' : 'room'));

  function draw() {
    const { room } = online;
    back.hidden = !room;
    fill(back, room && h('div.retomar-item', h('button.retomar-botao', { type: 'button', onclick: () => nav.go(online.game ? 'onlineTable' : 'room') },
      h('span.retomar-icone', { html: icon('play') }),
      h('span', h('strong', `Voltar à sala ${room.code}`), h('span', `${room.name} · ${MODE_LABEL[room.config.mode].toLowerCase()} · ${online.game ? 'partida em andamento' : 'na preparação'}`)))));
    const { url } = online.address;
    const text = {
      idle: 'Conectando ao servidor…', connecting: 'Conectando ao servidor…', offline: 'Sem conexão com o servidor. Tentando de novo…',
      replaced: 'O modo Online está aberto em outra aba.', online: online.isLocal ? (url ? 'Aberto para a internet' : 'Aberto só neste computador e na rede local') : 'Conectado ao servidor',
    }[online.status];
    state.dataset.estado = online.status;
    fill(state, h('p', h('i'), text),
      online.status === 'replaced' && button('Usar aqui', { kind: 'contorno', onclick: () => online.open() }),
      online.status === 'online' && online.isLocal && (url
        ? h('div.menu-endereco', h('span', url.replace('https://', '')), button('Copiar endereço', { icon: 'copy', kind: 'contorno', onclick: async () => toast(await copyText(url) ? 'Endereço copiado' : url) }))
        : h('p.campo-dica', 'Para jogar com amigos de outros lugares, feche o servidor e abra pelo iniciar-online.bat.')));
  }
  const offs = ['room', 'status', 'address', 'left', 'closed', 'session', 'game', 'finish'].map((event) => online.on(event, draw));
  draw();
  return {
    el: h('div', back, h('nav.modos', { 'aria-label': 'Jogar online' },
      row('Criar uma sala', 'Você define as regras, chama bots se quiser e envia o convite.', () => (online.room ? busy() : nav.go('create'))),
      row('Entrar com código', 'Use as 6 letras e números que o anfitrião enviou.', () => (online.room ? busy() : nav.go('join')))), state),
    open: () => online.open(),
    destroy: () => offs.forEach((off) => off()),
  };
}
