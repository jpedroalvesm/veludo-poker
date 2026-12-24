/** Entrada do modo Online: cria a ligação com o servidor e leva cada novidade à tela certa. */
import { CALL } from '../../../shared/online/protocol.js';
import { button, dialog, pageHeader, toast } from '../ui/components.js';
import { h } from '../ui/dom.js';
import { Online } from './connection.js';
import { createScreen, joinScreen } from './entrance.js';
import { onlineResultsScreen } from './finale.js';
import { lobbyScreen } from './lobby.js';
import { onlineTableScreen } from './onlineTable.js';
import { attempt } from './people.js';
import { watchConnection } from './status.js';

export { onlineMenu } from './entrance.js';

const online = (nav) => /** @type {Online} */ (nav.online);

/** `ready` diz se a tela pode abrir agora; sem isso, volta-se ao menu. */
export const ONLINE_SCREENS = {
  create: { hash: 'criar-sala', view: createScreen, ready: (nav) => !online(nav).room },
  join: { hash: 'entrar', view: joinScreen, ready: (nav) => !online(nav).room },
  returning: { hash: 'voltando', view: returningScreen, ready: (nav) => online(nav).wasInRoom && online(nav).status !== 'online' },
  room: { hash: 'sala', view: lobbyScreen, ready: (nav) => Boolean(online(nav).room) },
  onlineTable: { hash: 'mesa-online', view: onlineTableScreen, ready: (nav) => Boolean(online(nav).game) },
  onlineResults: { hash: 'resultado-online', view: onlineResultsScreen, needs: 'record' },
};
/** Telas em que a pessoa está dentro da sala. */
const INSIDE = ['room', 'onlineTable', 'onlineResults'];

/** Depois de recarregar a página ou reabrir o navegador, enquanto o servidor confirma o lugar. */
function returningScreen(app, nav) {
  const link = online(nav);
  return { el: h('main.tela', pageHeader('Voltando à sala', () => nav.go('menu', { tab: 'online' })), h('div.pagina', h('div.vazio',
    h('div.conexao-onda', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('h2', `Sala ${link.saved.code}`), h('p', { role: 'status' }, 'Recuperando seu lugar, suas cartas e suas fichas…'),
    button('Ir para o menu', { kind: 'contorno', onclick: () => nav.go('menu', { tab: 'online' }) })))) };
}

/**
 * Liga o modo Online ao aplicativo. Devolve true quando já escolheu a primeira tela.
 * @param {import('../state/app.js').App} app @param {any} nav
 */
export function startOnline(app, nav) {
  const link = nav.online = new Online(app);
  const inside = () => INSIDE.includes(nav.name);
  const toMenu = () => nav.go('menu', { tab: 'online' });

  watchConnection(link, { inRoom: inside, onleave: toMenu });

  link.on('session', ({ lostRoom }) => {
    if (link.room && (nav.name === 'returning' || nav.name === 'join')) return nav.go(link.game ? 'onlineTable' : 'room');
    if (lostRoom && (inside() || nav.name === 'returning')) {
      toMenu();
      dialog({ title: 'A sala não está mais aberta', body: h('p', 'Ela foi encerrada, ou o prazo da reserva do seu lugar terminou. Se a partida continua, entre de novo com o código.'), actions: [{ label: 'Entendi', value: true, kind: 'ouro' }] });
      return;
    }
    // A partida terminou enquanto a conexão estava fora.
    if (nav.name === 'onlineTable' && link.room && !link.game) nav.go(link.room.last ? 'onlineResults' : 'room', { record: link.room.last });
  });
  link.on('game', () => {
    if (nav.name !== 'room' && nav.name !== 'onlineResults') return;
    nav.go('onlineTable');
  });
  link.on('left', toMenu);
  link.on('closed', async ({ message }) => {
    const was = inside();
    if (was) toMenu();
    await dialog({ title: 'Você saiu da sala', body: h('p', message), actions: [{ label: 'Entendi', value: true, kind: 'ouro' }] });
  });
  link.on('problem', ({ message }) => toast(message));
  link.on('claim', async ({ id, name }) => {
    const accept = await dialog({
      title: `${name} quer voltar`, body: h('p', `Alguém pede o lugar de ${name}, que está sem conexão. Confirme com a pessoa por outro meio antes de aceitar: quem entrar assume as cartas e as fichas dela.`),
      actions: [{ label: 'É a mesma pessoa', value: true, kind: 'ouro' }, { label: 'Recusar', value: false }], dismiss: false,
    });
    await attempt(link.request(CALL.answerClaim, { id, accept: accept === true }));
  });

  // Convite: /?sala=ABC234. O código sai da barra de endereço para não prender a pessoa a ele.
  const invited = new URLSearchParams(location.search).get('sala');
  if (invited !== null) history.replaceState(null, '', location.pathname + location.hash);
  if (link.wasInRoom && (!invited || invited.toUpperCase() === link.saved.code)) {
    link.open();
    nav.go('returning');
    return true;
  }
  if (invited) {
    nav.go('join', { code: invited });
    return true;
  }
  return false;
}
