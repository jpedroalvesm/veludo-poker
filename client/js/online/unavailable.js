/** Substitui o modo Online no arquivo único (dist/veludo-solo.html), que funciona sem servidor. */
import { h } from '../ui/dom.js';

export const ONLINE_SCREENS = {};
export const startOnline = () => false;
export const onlineMenu = () => ({
  el: h('div.menu-servidor', h('p', 'Este arquivo traz só o modo Solo.'),
    h('p.campo-dica', 'Para jogar com amigos, abra o jogo pelo iniciar-online.bat, na pasta do Veludo Poker, ou pelo link que seu anfitrião enviou.')),
  open: () => {}, destroy: () => {},
});
