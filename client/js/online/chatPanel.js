/** Conversa da sala, usada na preparação e na mesa. Todo texto entra como texto puro, nunca como HTML. */
import { CALL, LIMITS } from '../../../shared/online/protocol.js';
import { iconButton, toast } from '../ui/components.js';
import { fill, h } from '../ui/dom.js';

const clock = (at) => new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export class ChatPanel {
  /** @param {import('./connection.js').Online} online @param {{ onsound?: () => void }} [hooks] */
  constructor(online, { onsound = () => {} } = {}) {
    this.online = online;
    this.list = h('ol.conversa-lista', { role: 'log', 'aria-label': 'Mensagens', tabindex: 0 });
    this.field = h('input', { type: 'text', id: 'mensagem', maxlength: LIMITS.message, autocomplete: 'off', enterkeyhint: 'send', placeholder: 'Escreva uma mensagem', 'aria-label': 'Mensagem' });
    this.field.addEventListener('keydown', (e) => {
      e.stopPropagation(); // as letras são atalhos da mesa
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.send(); }
      if (e.key === 'Escape') this.field.blur();
    });
    this.sendButton = iconButton('send', 'Enviar', () => this.send());
    this.notice = h('p.conversa-aviso', { hidden: true }, 'O anfitrião silenciou você.');
    this.el = h('div.conversa', this.list, this.notice, h('div.conversa-escrita', this.field, this.sendButton));
    this.offs = [
      online.on('chat', (message) => {
        if (!message) return this.draw();
        if (message.kind === 'person' && message.from !== online.player.id && !online.hushed.has(message.from)) onsound();
        this.add(message);
      }),
      online.on('room', () => this.permission()), online.on('hushed', () => this.draw()),
    ];
    this.draw();
    this.permission();
  }

  destroy() {
    this.offs.forEach((off) => off());
    this.online.chatOpen = false;
  }

  /** Visível ao jogador: zera as não lidas. @param {boolean} open */
  setOpen(open) {
    this.online.chatOpen = open;
    if (!open) return;
    this.online.unread = 0;
    this.online.emit('read');
    this.list.scrollTop = this.list.scrollHeight;
  }

  draw() {
    fill(this.list);
    for (const m of this.online.chat) this.add(m, true);
    this.list.scrollTop = this.list.scrollHeight;
  }

  add(m, quiet = false) {
    if (m.from && this.online.hushed.has(m.from)) return;
    const near = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 80;
    const mine = m.from === this.online.player.id;
    this.list.append(m.kind === 'system'
      ? h('li.conversa-sistema', h('span', m.text), ' ', h('time', clock(m.at)))
      : h('li', { class: mine ? 'minha' : '' }, h('div.conversa-autor', h('strong', mine ? 'Você' : m.name), h('time', clock(m.at))), h('p', m.text)));
    if (this.list.children.length > 200) this.list.firstChild.remove();
    if (near || mine || quiet) this.list.scrollTop = this.list.scrollHeight;
  }

  permission() {
    const muted = Boolean(this.online.room?.members.find((m) => m.id === this.online.player.id)?.muted);
    this.field.disabled = muted;
    this.sendButton.disabled = muted;
    this.notice.hidden = !muted;
  }

  async send() {
    const text = this.field.value.trim();
    if (!text) return;
    this.field.value = '';
    try {
      await this.online.request(CALL.say, { text });
    } catch (error) {
      if (!this.field.value) this.field.value = text; // não perde o que foi escrito
      toast(error.message);
    }
  }
}

/** Conversa recolhível, para a sala no celular. @param {ChatPanel} chat @param {import('./connection.js').Online} online */
export function collapsibleChat(chat, online) {
  const count = h('span.contador', { hidden: true });
  const toggle = h('button.conversa-topo', { type: 'button', onclick: () => set(!open) }, h('h2', 'Conversa'), count);
  const el = h('section.sala-conversa', toggle, chat.el);
  let open = matchMedia('(min-width: 900px)').matches;
  const set = (value) => {
    open = value;
    el.classList.toggle('recolhida', !open);
    toggle.setAttribute('aria-expanded', String(open));
    chat.setOpen(open);
    paint();
  };
  const paint = () => { count.hidden = !online.unread; count.textContent = String(online.unread); };
  const offs = [online.on('chat', paint), online.on('read', paint)];
  set(open);
  return { el, destroy: () => { offs.forEach((off) => off()); chat.destroy(); } };
}

