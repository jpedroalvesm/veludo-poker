/** Tela de reconexão: cobre a sala enquanto não há ligação com o servidor e some sozinha quando ela volta. */
import { button } from '../ui/components.js';
import { fill, h } from '../ui/dom.js';
import { countdown } from './people.js';

/** Quedas curtas passam sem interromper ninguém. */
const PATIENCE = 1500;
/** A partir daqui o problema provavelmente está no computador do servidor. */
const LONG = 25000;

/** @param {import('./connection.js').Online} online @param {{ inRoom: () => boolean, onleave: () => void }} hooks */
export function watchConnection(online, { inRoom, onleave }) {
  const title = h('h2', { id: 'conexao-titulo' }), text = h('div.janela-corpo'), actions = h('div.janela-acoes');
  const el = h('dialog.conexao', { 'aria-labelledby': 'conexao-titulo' }, h('div.conexao-onda', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), title, text, actions);
  el.addEventListener('cancel', (e) => e.preventDefault());
  let shown = '';

  function show(kind, content, buttons) {
    if (!el.isConnected) document.body.append(el);
    if (!el.open) el.showModal();
    fill(text, content);
    if (shown === kind) return;
    shown = kind;
    el.dataset.tipo = kind;
    title.textContent = kind === 'replaced' ? 'A sala está aberta em outro lugar' : 'Conexão perdida';
    fill(actions, buttons());
  }
  function hide() {
    if (!el.open) return;
    el.close();
    el.remove();
    shown = '';
  }
  const leave = (label) => button(label, { kind: 'contorno', onclick: () => { hide(); onleave(); } });

  function check() {
    if (online.status === 'replaced' && inRoom()) {
      return show('replaced', h('p', 'Você entrou por outra aba ou janela deste navegador. Só uma pode jogar por vez.'),
        () => [button('Continuar aqui', { kind: 'ouro', onclick: () => { hide(); online.open(); } }), leave('Ir para o menu')]);
    }
    const away = Date.now() - online.lostAt;
    if (online.status !== 'offline' || !inRoom() || away < PATIENCE) return hide();
    const reserve = (online.room?.config.reserve ?? 0) * 1000 - away;
    show('offline', [
      h('p', 'Tentando voltar para a sala. Isso acontece sozinho assim que a internet voltar.'),
      online.game && reserve > 0 && h('p', 'Seu lugar está reservado por ', h('strong', countdown(reserve)), '. Na sua vez, a mesa passa ou desiste por você.'),
      reserve <= 0 && h('p', 'O prazo da reserva terminou. Quando a conexão voltar, entre de novo pelo código da sala.'),
      away > LONG && h('p.alerta', 'Está demorando. O computador do servidor pode ter sido desligado, ou o endereço mudou. Peça um link novo a quem abriu o jogo.'),
    ], () => [button('Tentar agora', { kind: 'ouro', onclick: () => online.retryNow() }), leave('Ir para o menu')]);
  }
  online.on('status', check);
  setInterval(check, 500);
}
