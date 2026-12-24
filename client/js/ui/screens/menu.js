/** Menu principal: modo Solo, contra os bots, e modo Online, com outras pessoas. */
import { STARTING_BANKROLL, liveStack } from '../../state/app.js';
import { onlineMenu } from '../../online/index.js';
import { human } from '../../../../shared/game/session.js';
import { parseCards } from '../../../../shared/core/cards.js';
import { button, dialog, playingCard, portrait, toast } from '../components.js';
import { chipStack } from '../art/chips.js';
import { chips, dateTime, h } from '../dom.js';
import { icon } from '../icons.js';
import { MODE_LABEL } from '../table/tableScreen.js';
import { profileForm } from './settings.js';

const MODES = [
  ['cash', 'Cash game', 'De 2 a 9 jogadores. Recompre e saia quando quiser.'],
  ['tournament', 'Torneio', 'Os blinds sobem e só os melhores levam o prêmio.'],
  ['headsup', 'Heads-up', 'Duelo contra o adversário que você escolher.'],
  ['training', 'Treinamento', 'Probabilidades, sugestões e análise das decisões.'],
];
const SLOGAN = { solo: "Texas Hold'em sem limite, contra adversários que pensam.", online: "Texas Hold'em sem limite, com seus amigos na mesma mesa." };
const LINKS = [
  ['stats', 'chart', 'Estatísticas'], ['history', 'history', 'Histórico'], ['tutorial', 'book', 'Tutorial'],
  ['rankings', 'crown', 'Ranking das mãos'], ['settings', 'gear', 'Configurações'],
];

export function menuScreen(app, nav) {
  const open = app.openSessions();
  const balance = app.balance();
  const profile = h('button.perfil', { type: 'button', onclick: () => nav.go('settings'), title: 'Editar perfil' },
    portrait(app.profile.avatar), h('span', h('strong', app.profile.name), h('span', `${chips(app.profile.bankroll)} fichas`)));
  const low = balance < STARTING_BANKROLL / 5;

  const online = onlineMenu(app, nav);
  const solo = h('div', open.length > 0 && h('section.retomar', { 'aria-label': 'Partidas em andamento' }, open.map((s) => resumeRow(app, nav, s))),
    h('nav.modos', { 'aria-label': 'Nova partida' }, MODES.map(([mode, title, text]) =>
      h('button.modo', { type: 'button', onclick: () => nav.go('new', { mode }) }, h('strong', title), h('span', text), h('i', { html: icon('next') })))));
  const slogan = h('p');
  const panels = { solo, online: online.el };
  const tabs = [['solo', 'Solo'], ['online', 'Online']].map(([id, label]) => h('button', { type: 'button', role: 'tab', dataset: { modalidade: id }, onclick: () => choose(id) }, label));
  /** Os dois painéis ocupam o mesmo espaço, para o menu não pular na troca. */
  function choose(id) {
    nav.tab = id;
    slogan.textContent = SLOGAN[id];
    for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.modalidade === id));
    for (const [key, panel] of Object.entries(panels)) {
      panel.classList.toggle('guardado', key !== id);
      /** @type {HTMLElement} */ (panel).inert = key !== id;
    }
    if (id === 'online') online.open();
  }
  choose(nav.tab);

  const el = h('main.menu',
    h('div.menu-cena', { 'aria-hidden': 'true' },
      h('div.cena-luz'), h('div.cena-mesa', h('div.cena-feltro')),
      h('div.cena-leque', parseCards('Ts Js Qs Ks As').map((c, i) => playingCard(c, { class: `leque-${i}` }))),
      h('div.cena-fichas', [96500, 28600, 5575].map((v) => h('span', { html: chipStack(v, 1) })))),
    h('header.menu-topo', low && button('Recarregar fichas', { kind: 'contorno', onclick: () => refill(app, nav) }), profile),
    h('div.menu-corpo',
      h('div.menu-marca', h('h1', 'Veludo'), slogan),
      h('div.modalidades', { role: 'tablist', 'aria-label': 'Como jogar' }, tabs),
      h('div.modalidade-paineis', solo, online.el),
      h('nav.menu-links', { 'aria-label': 'Mais' }, LINKS.map(([screen, name, label]) =>
        h('button', { type: 'button', onclick: () => nav.go(screen), html: icon(/** @type {any} */ (name)) }, h('span', label))))));
  return { el, mounted: () => { if (!app.profile.welcomed) welcome(app, nav); }, destroy: () => online.destroy() };
}

function resumeRow(app, nav, session) {
  const me = human(session);
  const left = session.seats.filter((s) => s.status === 'active').length;
  const detail = session.mode === 'tournament' ? `${left} jogadores restantes` : `Mão ${session.handNo}`;
  return h('div.retomar-item',
    h('button.retomar-botao', { type: 'button', onclick: () => nav.go('table', { session }) },
      h('span.retomar-icone', { html: icon('play') }),
      h('span', h('strong', `Continuar ${MODE_LABEL[session.mode].toLowerCase()}`),
        h('span', `${chips(liveStack(session))} fichas · ${detail} · ${dateTime(session.updatedAt)}`))),
    h('button.botao-redondo', { type: 'button', 'aria-label': `Descartar ${MODE_LABEL[session.mode].toLowerCase()}`, title: 'Encerrar sem jogar', html: icon('trash'), onclick: async () => {
      const text = session.mode === 'tournament' ? 'Você sai na colocação atual e a entrada não é devolvida.' : session.mode === 'training' ? 'O treino será encerrado.' : `Suas ${chips(me.stack)} fichas voltam para o saldo; o que já está no pote fica na mesa.`;
      if (await dialog({ title: 'Encerrar esta partida?', body: h('p', text), actions: [{ label: 'Encerrar', value: true, kind: 'perigo' }, { label: 'Manter', value: false }], dismiss: false })) {
        app.abandon(session);
        nav.go('menu');
      }
    } }));
}

function refill(app, nav) {
  const amount = app.refill();
  toast(amount ? `Você recebeu ${chips(amount)} fichas virtuais` : 'Seu saldo já está completo');
  nav.go('menu');
}

/** Primeira abertura: nome e retrato. */
const NOT_SAVED = 'Este navegador bloqueou o armazenamento local. O jogo funciona, mas o progresso vale só até fechar a página.';

async function welcome(app, nav) {
  const draft = { name: '', avatar: app.profile.avatar };
  await dialog({
    title: 'Boas-vindas ao Veludo',
    wide: true,
    body: h('div', h('p', `Você começa com ${chips(STARTING_BANKROLL)} fichas virtuais. Elas não têm valor em dinheiro${app.storage.persistent ? ', e tudo fica salvo neste aparelho' : ''}.`), !app.storage.persistent && h('p.alerta', NOT_SAVED), profileForm(draft, (patch) => Object.assign(draft, patch))),
    actions: [{ label: 'Entrar no salão', value: true, kind: 'ouro' }],
  });
  app.updateProfile({ name: draft.name.trim() || 'Você', avatar: draft.avatar, welcomed: true });
  nav.go('menu');
}
