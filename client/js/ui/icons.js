/** Ícones de traço único, desenhados para o jogo. */
const paths = {
  back: '<path d="M14.500 5 8 12l6.500 7M8.500 12H20"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.500v13l10.500-6.500Z"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM16 9.500l5 5M21 9.500l-5 5"/>',
  log: '<path d="M5 6.500h14M5 12h14M5 17.500h9"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>',
  chart: '<path d="M4 19.500h16M6 16l4-5 3.500 3L19 7"/>',
  history: '<path d="M4.500 12a7.500 7.500 0 1 0 2.300-5.400L4.500 9M4.500 4.500V9H9M12 8v4.500l3 2"/>',
  book: '<path d="M12 6.500C10 5 7 4.500 4 5v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.500-6 0-8 1.500ZM12 6.500v13"/>',
  crown: '<path d="M4 17.500 3 7.500l5 4 4-6.500 4 6.500 5-4-1 10ZM4.500 20.500h15"/>',
  bulb: '<path d="M9 17.500h6M10 20.500h4M12 3.500a6 6 0 0 0-3.500 10.800c.500.500.500 1.200.500 1.700h6c0-.500 0-1.200.500-1.700A6 6 0 0 0 12 3.500Z"/>',
  forward: '<path d="m5 6 7 6-7 6ZM13 6l7 6-7 6Z"/>',
  plus: '<path d="M12 5.500v13M5.500 12h13"/>',
  minus: '<path d="M5.500 12h13"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  exit: '<path d="M10 5H5v14h5M14 8l4 4-4 4M9 12h9"/>',
  copy: '<path d="M8.500 8.500h11v11h-11ZM15.500 8.500v-4h-11v11h4"/>',
  trash: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l1 12.500h8L17 7M10.500 10.500v5.500M13.500 10.500v5.500"/>',
  dice: '<path d="M5 5h14v14H5Z"/><path d="M9 9h.010M15 15h.010M12 12h.010M15 9h.010M9 15h.010" stroke-width="2.600"/>',
  chat: '<path d="M4.500 5.500h15v10.500h-8L7 20v-4H4.500ZM8 9.300h8M8 12.300h5"/>',
  send: '<path d="M4 12 20 4.500 15.500 20 11.500 13.500ZM11.500 13.500 20 4.500"/>',
  menu: '<path d="M4.500 7h15M4.500 12h15M4.500 17h15"/>',
  more: '<path d="M6 12h.010M12 12h.010M18 12h.010" stroke-width="3"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .400l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.400l-3 3a4 4 0 0 0 5.700 5.700L12 17"/>',
  lock: '<path d="M6 11h12v8.500H6ZM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
  door: '<path d="M6 20.500V4h9l3 2v14.500M4 20.500h16M14 12.500h.010"/>',
  next: '<path d="m9.500 5 6.500 7-6.500 7"/>',
};

/** @param {keyof typeof paths} name */
export const icon = (name) =>
  `<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
