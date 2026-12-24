/** Regras da sala: formulário do anfitrião e resumo para os demais. Mesmos campos e textos do modo Solo. */
import { PACES, payouts } from '../../../shared/game/structure.js';
import { OPTIONS, RANGES } from '../../../shared/online/protocol.js';
import { SPEEDS } from '../state/app.js';
import { numberField, range, segmented, select, toggle } from '../ui/components.js';
import { chips, fill, h } from '../ui/dom.js';
import { BLINDS } from '../ui/screens/newGame.js';
import { MODE_LABEL } from '../ui/table/tableScreen.js';

const MODE_HINT = {
  cash: 'Fichas valem o que está escrito nelas. Entra e sai quem quiser, entre as mãos.',
  tournament: 'Todos começam iguais e os blinds sobem. Vence o último com fichas.',
  headsup: 'Um contra um até alguém ficar com tudo.',
  training: 'Como o cash game, com probabilidades e sugestões na vez de cada um. Não conta no placar.',
};
const seconds = (s) => (s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`);

/**
 * Formulário vivo: chama `onchange` com o que mudou.
 * @param {import('../../../shared/online/protocol.js').RoomConfig} config é alterado aqui
 * @param {(patch: Partial<import('../../../shared/online/protocol.js').RoomConfig>) => void} onchange
 * @param {{ people?: number }} [o] participantes já presentes
 */
export function rulesForm(config, onchange, { people = 1 } = {}) {
  const el = h('div.preparo-forma');
  let custom = !BLINDS.some(([sb, bb]) => sb === config.sb && bb === config.bb);
  const update = (patch, redraw = false) => {
    Object.assign(config, patch);
    onchange(patch);
    if (redraw) draw();
  };

  function draw() {
    const { mode } = config, knockout = mode === 'tournament' || mode === 'headsup';
    const blinds = select({
      label: mode === 'tournament' ? 'Blinds iniciais' : 'Blinds', value: /** @type {any} */ (custom ? 'custom' : `${config.sb}/${config.bb}`),
      options: [...BLINDS.map(([sb, bb]) => ({ value: `${sb}/${bb}`, label: `${chips(sb)}/${chips(bb)}` })), { value: 'custom', label: 'Personalizado' }],
      onchange: (v) => {
        custom = v === 'custom';
        if (custom) return draw();
        const [sb, bb] = v.split('/').map(Number);
        update({ sb, bb }, true);
      },
    });
    fill(el,
      segmented({ label: 'Modo de jogo', value: mode, options: OPTIONS.mode.map((value) => ({ value, label: MODE_LABEL[value], hint: MODE_HINT[value] })),
        onchange: (value) => update({ mode: value, antes: value === 'tournament', ...(value === 'headsup' ? { seats: 2 } : mode === 'headsup' ? { seats: Math.max(6, people) } : {}) }, true) }),
      mode !== 'headsup' && range({ label: 'Lugares na mesa', value: Math.max(config.seats, people), min: Math.max(RANGES.seats[0], people), max: RANGES.seats[1], format: (v) => `até ${v} participantes`, onchange: (seats) => update({ seats }) }),
      blinds,
      custom && h('div.duplo',
        numberField({ label: 'Small blind', value: config.sb, min: RANGES.sb[0], max: RANGES.sb[1], onchange: (sb) => update({ sb, bb: Math.max(config.bb, sb, 2) }, true) }),
        numberField({ label: 'Big blind', value: config.bb, min: RANGES.bb[0], max: RANGES.bb[1], onchange: (bb) => update({ bb, sb: Math.min(config.sb, bb) }, true) })),
      range({ label: 'Fichas iniciais', value: config.stackBb, min: RANGES.stackBb[0], max: RANGES.stackBb[1], step: 10, format: (v) => `${chips(v * config.bb)} (${v} big blinds)`, onchange: (stackBb) => update({ stackBb }) }),
      mode === 'headsup' && toggle({ label: 'Blinds progressivos', hint: 'Os blinds sobem durante o duelo, que termina mais cedo', checked: config.rising, onchange: (rising) => update({ rising }, true) }),
      (mode === 'tournament' || (mode === 'headsup' && config.rising)) && segmented({ label: 'Ritmo', value: config.pace, options: Object.entries(PACES).map(([value, p]) => ({ value, label: p.label, hint: `${p.hint}.` })), onchange: (pace) => update({ pace }) }),
      mode === 'tournament' && select({ label: 'Entrada', value: config.buyIn, options: OPTIONS.buyIn.map((value) => ({ value, label: `${chips(value)} fichas` })), onchange: (buyIn) => update({ buyIn }) }),
      (mode === 'tournament' || mode === 'cash') && toggle({ label: 'Ante do big blind', hint: mode === 'cash' ? 'Em toda mão, o big blind paga também um ante pela mesa' : 'A partir do 4º nível, o big blind paga também um ante pela mesa', checked: config.antes, onchange: (antes) => update({ antes }) }),
      mode === 'cash' && toggle({ label: 'Permitir recompra', hint: 'Quem ficar sem fichas pode voltar com o valor inicial', checked: config.rebuys, onchange: (rebuys) => update({ rebuys }) }),
      segmented({ label: 'Tempo por jogada', value: config.clock, options: OPTIONS.clock.map((value) => ({ value, label: seconds(value) })), onchange: (clock) => update({ clock }) }),
      segmented({ label: 'Reserva de lugar para quem cair', value: config.reserve, options: OPTIONS.reserve.map((value) => ({ value, label: seconds(value) })), onchange: (reserve) => update({ reserve }) }),
      segmented({ label: 'Velocidade da mesa', value: config.speed, options: Object.entries(SPEEDS).map(([value, s]) => ({ value, label: s.label })), onchange: (speed) => update({ speed }) }),
      !knockout && h('p.campo-dica', 'No cash game e no treinamento a partida segue até o anfitrião encerrar.'));
  }
  draw();
  return el;
}

/** Regras em leitura, para quem não é o anfitrião. @param {import('../../../shared/online/protocol.js').RoomConfig} c */
export function rulesSummary(c) {
  const rows = [
    ['Modo', MODE_LABEL[c.mode]], c.mode !== 'headsup' && ['Lugares', `até ${c.seats}`],
    [c.mode === 'tournament' ? 'Blinds iniciais' : 'Blinds', `${chips(c.sb)}/${chips(c.bb)}`], ['Fichas iniciais', chips(c.bb * c.stackBb)],
    (c.mode === 'tournament' || (c.mode === 'headsup' && c.rising)) && ['Ritmo', PACES[c.pace].hint],
    c.mode === 'tournament' && ['Entrada', chips(c.buyIn)],
    (c.mode === 'tournament' || c.mode === 'cash') && ['Ante do big blind', !c.antes ? 'não' : c.mode === 'cash' ? 'em toda mão' : 'a partir do 4º nível'],
    c.mode === 'cash' && ['Recompra', c.rebuys ? 'permitida' : 'não'],
    ['Tempo por jogada', seconds(c.clock)], ['Reserva de lugar', seconds(c.reserve)], ['Velocidade', SPEEDS[c.speed].label],
  ].filter(Boolean);
  return h('div.regras', h('p.introducao', MODE_HINT[c.mode]), h('dl.dados', rows.map(([k, v]) => [h('dt', k), h('dd', v)])));
}

/** Prêmios do torneio com o número atual de participantes. */
export const prizeRows = (c, people) => payouts(c.buyIn * people, people).map((p, i) => [`${i + 1}º lugar`, chips(p)]);
