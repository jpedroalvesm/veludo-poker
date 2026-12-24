/** Participantes: situação de cada um, menu de ações e indicadores de conexão. */
import { CALL } from '../../../shared/online/protocol.js';
import { button, dialog, toast } from '../ui/components.js';
import { fill, h } from '../ui/dom.js';

/** Contagem regressiva "4:32". @param {number} ms */
export const countdown = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Executa um pedido e mostra a recusa, se houver. @param {Promise<any>} request @returns {Promise<boolean>} */
export async function attempt(request) {
  try {
    await request;
    return true;
  } catch (error) {
    toast(error.message);
    return false;
  }
}

const quality = (ms) => (ms === null ? '' : ms < 120 ? 'boa' : ms < 280 ? 'media' : 'ruim');
const QUALITY = { boa: 'boa', media: 'razoável', ruim: 'lenta', '': 'medindo' };

/** Barras de sinal com a latência em milissegundos. @param {number|null} ms */
export function signal(ms) {
  const q = quality(ms);
  return h('span.sinal', { dataset: { sinal: q }, title: ms === null ? 'Medindo a conexão' : `Conexão ${QUALITY[q]}: ${ms} ms de ida e volta` },
    h('i'), h('i'), h('i'), h('span', ms === null ? '…' : `${ms} ms`));
}

/** Indicador vivo da própria conexão. @param {import('./connection.js').Online} online */
export function signalChip(online) {
  const el = h('span.sinal-proprio');
  const draw = () => fill(el, online.status === 'online' ? signal(online.latency) : h('span.sinal', { dataset: { sinal: 'fora' } }, h('i'), h('i'), h('i'), h('span', 'sem conexão')));
  const offs = [online.on('latency', draw), online.on('status', draw)];
  draw();
  return { el, destroy: () => offs.forEach((off) => off()) };
}

/** O que se pode fazer com um participante. @param {import('./connection.js').Online} online @param {any} member */
export async function personMenu(online, member) {
  const hushed = online.hushed.has(member.id);
  const host = online.isHost;
  const choice = await dialog({
    title: member.name,
    body: h('div.pessoa-acoes',
      option(hushed ? 'Voltar a ver as mensagens' : 'Ocultar mensagens só para mim', 'hush'),
      host && option(member.muted ? 'Liberar no chat' : 'Silenciar no chat para todos', 'mute'),
      host && option('Passar a função de anfitrião', 'host', !member.online),
      host && option('Remover da sala', 'kick', false, 'perigo')),
    actions: [{ label: 'Fechar', value: null }],
  });
  if (choice === 'hush') {
    if (hushed) online.hushed.delete(member.id); else online.hushed.add(member.id);
    online.emit('hushed');
    toast(hushed ? `Você voltou a ver as mensagens de ${member.name}` : `Mensagens de ${member.name} ocultas para você`);
  }
  if (choice === 'mute') await attempt(online.request(CALL.mute, { id: member.id, muted: !member.muted }));
  if (choice === 'host') await attempt(online.request(CALL.host, { id: member.id }));
  if (choice === 'kick' && await dialog({
    title: `Remover ${member.name}?`, body: h('p', online.room?.status === 'playing' ? 'A pessoa sai da mesa agora e não consegue voltar a esta sala.' : 'A pessoa não consegue voltar a esta sala.'),
    actions: [{ label: 'Remover', value: true, kind: 'perigo' }, { label: 'Cancelar', value: false }], dismiss: false,
  })) await attempt(online.request(CALL.kick, { id: member.id }));

  function option(label, value, disabled = false, kind = 'contorno') {
    return button(label, { kind, disabled, onclick: (e) => /** @type {any} */ (e.target).closest('dialog').finish(value) });
  }
}

/** @param {import('./connection.js').Online} online */
export async function confirmLeave(online) {
  const playing = online.room?.status === 'playing';
  const alone = online.room?.members.length === 1;
  const me = online.game?.session.seats[online.game.seat ?? -1];
  const knockout = ['tournament', 'headsup'].includes(online.game?.session.mode);
  const text = [
    playing && me?.status === 'active' ? (knockout ? 'Você sai da disputa na colocação atual.' : 'Você desiste da mão atual. Se voltar enquanto a partida durar, recebe as mesmas fichas.') : '',
    alone ? 'Você é a última pessoa: a sala será encerrada.' : online.isHost ? 'Outra pessoa passa a ser o anfitrião.' : '',
  ].filter(Boolean).join(' ') || 'Para voltar, use o mesmo código.';
  if (!(await dialog({ title: 'Sair da sala?', body: h('p', text), actions: [{ label: 'Sair da sala', value: true, kind: 'perigo' }, { label: 'Ficar', value: false }], dismiss: false }))) return false;
  return attempt(online.leave());
}

/** Copia um texto mesmo fora de HTTPS (rede local). @param {string} text */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* sem permissão ou sem HTTPS: usa o modo antigo */ }
  const area = h('textarea', { value: text, style: { position: 'fixed', opacity: '0' } });
  (document.querySelector('dialog[open]') || document.body).append(area);
  area.select();
  let done = false;
  try { done = document.execCommand('copy'); } catch { /* bloqueado */ }
  area.remove();
  return done;
}

/** Compartilha pelo celular ou copia o convite. @param {import('./connection.js').Online} online */
export async function invite(online) {
  const url = online.inviteUrl;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: 'Veludo Poker', text: `Vem jogar poker comigo no Veludo. Sala ${online.room.code}.`, url });
      return;
    } catch (error) { if (error.name === 'AbortError') return; }
  }
  if (await copyText(url)) return toast('Convite copiado. Cole na conversa com seus amigos.');
  await dialog({ title: 'Copie o convite', body: h('div', h('textarea.copia', { rows: 2, readonly: true, 'aria-label': 'Convite', onfocus: (e) => e.target.select() }, url)), actions: [{ label: 'Fechar', value: null, kind: 'ouro' }] });
}
