/** Preparação da partida: regras da mesa e escolha dos adversários. */
import { BOTS, LEVELS, STYLES, botById } from '../../../../shared/ai/profiles.js';
import { secureRng, shuffle } from '../../../../shared/core/rng.js';
import { HUMAN_ID, createSession } from '../../../../shared/game/session.js';
import { PACES, payouts } from '../../../../shared/game/structure.js';
import { MAX_SAVES } from '../../state/app.js';
import { button, dialog, iconButton, numberField, pageHeader, portrait, range, segmented, select, styleTag, toast, toggle } from '../components.js';
import { chips, fill, h, plural } from '../dom.js';
import { MODE_LABEL } from '../table/tableScreen.js';
import { CLOCKS, levelOptions } from './settings.js';

export const BLINDS = [[5, 10], [10, 20], [25, 50], [50, 100], [100, 200], [250, 500], [500, 1000]];
const INTRO = {
  cash: 'Fichas valem o que está escrito nelas. Você pode recomprar entre as mãos e sair quando quiser.',
  tournament: 'Todos começam iguais e os blinds sobem. O último com fichas vence; os melhores dividem o prêmio.',
  headsup: 'Um contra um até alguém ficar com tudo. O dealer paga o small blind e fala primeiro no pré-flop.',
  training: 'As fichas do treino são livres e não mexem no saldo nem nas suas estatísticas principais.',
};
const random = secureRng();

/**
 * Preparação guardada por modo no perfil.
 * @typedef {{ sb: number, bb: number, stackBb: number, clock: number, buyIn: number, pace: string, antes: boolean,
 *   rising: boolean, difficulty: string, lineup: Array<{ id: string, level: string }> }} Setup
 */

/** @returns {Setup} */
function defaultSetup(app, mode) {
  const s = app.settings;
  const count = mode === 'headsup' ? 1 : mode === 'tournament' ? Math.max(2, s.opponents) : s.opponents;
  return {
    sb: s.bb / 2, bb: s.bb, stackBb: s.stackBb, clock: mode === 'training' ? 0 : s.clock, buyIn: 2500, pace: 'regular', antes: true,
    rising: false, difficulty: s.difficulty, lineup: pickLineup(count, s.difficulty),
  };
}

/** Sorteia adversários variando os estilos. @param {number} count @param {string} level @param {string[]} [taken] */
function pickLineup(count, level, taken = []) {
  const pool = shuffle(BOTS.filter((b) => !taken.includes(b.id)), random);
  const picked = [];
  const used = {};
  for (const id of taken) used[botById(id).style] = (used[botById(id).style] || 0) + 1;
  while (picked.length < count && pool.length) {
    pool.sort((a, b) => (used[a.style] || 0) - (used[b.style] || 0));
    const bot = pool.shift();
    used[bot.style] = (used[bot.style] || 0) + 1;
    picked.push({ id: bot.id, level });
  }
  return picked;
}

/** Mantém válida uma preparação salva por versões anteriores ou alterada à mão. */
function cleanSetup(app, mode) {
  const base = defaultSetup(app, mode);
  const setup = { ...base, ...(app.profile.setups[mode] || {}) };
  setup.lineup = setup.lineup.filter((x) => botById(x.id) && LEVELS[x.level]);
  const min = mode === 'tournament' ? 2 : 1;
  if (setup.lineup.length < min) setup.lineup = base.lineup;
  return setup;
}

const stackOf = (setup) => setup.bb * setup.stackBb;
/** Quanto sai do saldo ao sentar. */
const costOf = (mode, setup) => (mode === 'training' ? 0 : mode === 'tournament' ? setup.buyIn : stackOf(setup));

/** @param {any} app @param {any} nav @param {{ mode?: import('../../../../shared/game/session.js').Mode, setup?: any }} params */
export function newGameScreen(app, nav, { mode = 'cash', setup = cleanSetup(app, mode) }) {
  const form = h('div.preparo-forma');
  const side = h('aside.preparo-resumo', { 'aria-label': 'Resumo da mesa' });
  const max = mode === 'headsup' ? 1 : 8, min = mode === 'tournament' ? 2 : 1;

  const update = (patch, redraw = false) => {
    Object.assign(setup, patch);
    if (redraw) drawForm();
    drawSide();
  };
  const setCount = (n) => {
    const { lineup } = setup;
    if (n > lineup.length) lineup.push(...pickLineup(n - lineup.length, setup.difficulty, lineup.map((x) => x.id)));
    else lineup.length = n;
    drawSide();
  };
  const setDifficulty = (level) => update({ difficulty: level, lineup: setup.lineup.map((x) => ({ ...x, level })) });

  function drawForm() {
    const custom = !BLINDS.some(([sb, bb]) => sb === setup.sb && bb === setup.bb) || setup.custom;
    const blindOptions = [...BLINDS.map(([sb, bb]) => ({ value: `${sb}/${bb}`, label: `${chips(sb)}/${chips(bb)}` })), { value: 'custom', label: 'Personalizado' }];
    const blindField = select({
      label: mode === 'tournament' ? 'Blinds iniciais' : 'Blinds', value: /** @type {any} */ (custom ? 'custom' : `${setup.sb}/${setup.bb}`), options: blindOptions,
      onchange: (v) => {
        if (v === 'custom') return update({ custom: true }, true);
        const [sb, bb] = v.split('/').map(Number);
        update({ sb, bb, custom: false }, true);
      },
    });
    const customFields = custom && h('div.duplo',
      numberField({ label: 'Small blind', value: setup.sb, min: 1, max: 5000, onchange: (sb) => update({ sb, bb: Math.max(setup.bb, sb) }, true) }),
      numberField({ label: 'Big blind', value: setup.bb, min: 2, max: 10000, onchange: (bb) => update({ bb, sb: Math.min(setup.sb, bb) }, true) }));
    const levels = segmented({ label: 'Dificuldade', value: setup.lineup.every((x) => x.level === setup.lineup[0].level) ? setup.lineup[0].level : null, options: levelOptions(), onchange: setDifficulty });

    fill(form,
      h('p.introducao', INTRO[mode]),
      mode !== 'headsup' && range({ label: 'Jogadores à mesa', value: setup.lineup.length + 1, min: min + 1, max: max + 1, format: (v) => `${v}, contando você`, onchange: (v) => setCount(v - 1) }),
      levels,
      mode === 'tournament' && select({ label: 'Entrada', value: setup.buyIn, options: [500, 1000, 2500, 5000, 10000].map((value) => ({ value, label: `${chips(value)} fichas` })), onchange: (buyIn) => update({ buyIn }) }),
      mode !== 'tournament' && blindField, mode !== 'tournament' && customFields,
      range({ label: 'Stack inicial', value: setup.stackBb, min: 20, max: 300, step: 10, format: (v) => `${chips(v * setup.bb)} (${v} big blinds)`, onchange: (stackBb) => update({ stackBb }) }),
      mode === 'headsup' && toggle({ label: 'Blinds progressivos', hint: 'Os blinds sobem durante o duelo, que termina mais cedo', checked: setup.rising, onchange: (rising) => update({ rising }, true) }),
      (mode === 'tournament' || (mode === 'headsup' && setup.rising)) && segmented({ label: 'Ritmo', value: setup.pace, options: Object.entries(PACES).map(([value, p]) => ({ value, label: p.label, hint: `${p.hint}.` })), onchange: (pace) => update({ pace }) }),
      mode === 'tournament' && blindField, mode === 'tournament' && customFields,
      mode === 'tournament' && toggle({ label: 'Ante do big blind', hint: 'A partir do 4º nível, o big blind paga também um ante pela mesa', checked: setup.antes, onchange: (antes) => update({ antes }) }),
      segmented({ label: 'Tempo de decisão', value: setup.clock, options: CLOCKS, onchange: (clock) => update({ clock }) }));
  }

  function drawSide() {
    const cost = costOf(mode, setup);
    const afford = cost <= app.profile.bankroll;
    const full = Object.keys(app.saves).length >= MAX_SAVES;
    const entrants = setup.lineup.length + 1;
    const prizes = payouts(setup.buyIn * entrants, entrants);
    fill(side,
      h('h2', mode === 'headsup' ? 'Seu adversário' : 'Seus adversários'),
      h('ul.escalacao', setup.lineup.map((x) => {
        const bot = botById(x.id);
        return h('li', portrait(bot.id), h('span', h('strong', bot.name), h('span', `${STYLES[bot.style].label}, ${LEVELS[x.level].label.toLowerCase()}`)));
      })),
      h('div.botoes', button(mode === 'headsup' ? 'Escolher adversário' : 'Escolher adversários', { kind: 'contorno', onclick: () => nav.go('opponents', { mode, setup }) }),
        button('Sortear', { icon: 'dice', kind: 'contorno', onclick: () => update({ lineup: pickLineup(setup.lineup.length, setup.difficulty) }) })),
      mode === 'tournament' && h('dl.dados', prizes.map((p, i) => [h('dt', `${i + 1}º lugar`), h('dd', chips(p))])),
      h('dl.dados',
        h('dt', mode === 'tournament' ? 'Entrada' : 'Fichas que você leva'), h('dd', mode === 'training' ? `${chips(stackOf(setup))} de treino` : chips(cost)),
        h('dt', 'Saldo depois de sentar'), h('dd', chips(app.profile.bankroll - cost))),
      !afford && h('p.alerta', 'Seu saldo não cobre esta mesa. Escolha blinds ou stack menores, ou recarregue nas configurações.'),
      full && h('p.alerta', `Você já tem ${MAX_SAVES} partidas em andamento. Termine ou encerre uma no menu.`),
      button('Sentar à mesa', { kind: 'ouro grande', disabled: !afford || full, onclick: start }));
  }

  function start() {
    try {
      const { custom, ...saved } = /** @type {any} */ (setup);
      app.updateProfile({ setups: { ...app.profile.setups, [mode]: saved } });
      const session = buildSession(app, mode, setup);
      app.openSession(session);
      nav.go('table', { session });
    } catch (error) { toast(/** @type {Error} */ (error).message); }
  }

  drawForm();
  drawSide();
  return { el: h('main.tela', pageHeader(MODE_LABEL[mode], () => nav.go('menu')), h('div.pagina.preparo', form, side)) };
}

/** @param {any} app @param {import('../../../../shared/game/session.js').Mode} mode @param {Setup} setup */
export function buildSession(app, mode, setup) {
  const stack = stackOf(setup);
  const bots = setup.lineup.map((x) => {
    const bot = botById(x.id);
    return { id: bot.id, kind: /** @type {const} */ ('bot'), name: bot.name, avatar: bot.id, style: bot.style, level: x.level };
  });
  return createSession({
    mode, sb: setup.sb, bb: setup.bb, stack, buyIn: mode === 'tournament' ? setup.buyIn : stack, pace: setup.pace,
    antes: setup.antes, rising: mode === 'headsup' && setup.rising, clock: setup.clock,
  }, [{ id: HUMAN_ID, kind: 'human', name: app.profile.name, avatar: app.profile.avatar }, ...bots], random);
}

/** Escolha individual de adversários, em ordem de assento. */
export function opponentsScreen(app, nav, { mode = 'cash', setup = cleanSetup(app, mode) }) {
  const max = mode === 'headsup' ? 1 : 8, min = mode === 'tournament' ? 2 : 1;
  let style = 'all';
  const seats = h('ol.assentos');
  const gallery = h('div.elenco');
  const count = h('p.assentos-conta', { 'aria-live': 'polite' });
  const { lineup } = setup;

  function toggleBot(id) {
    const at = lineup.findIndex((x) => x.id === id);
    if (at >= 0) {
      if (lineup.length <= min) return toast(min === 1 ? 'A mesa precisa de ao menos um adversário' : `O torneio precisa de ao menos ${min} adversários`);
      lineup.splice(at, 1);
    } else if (max === 1) lineup[0] = { id, level: lineup[0]?.level || setup.difficulty };
    else if (lineup.length >= max) return toast('A mesa está cheia. Remova alguém para trocar.');
    else lineup.push({ id, level: setup.difficulty });
    draw();
  }

  function draw() {
    count.textContent = max === 1 ? 'Toque em um perfil para desafiá-lo' : `${plural(lineup.length, 'adversário', 'adversários')} de ${max} lugares`;
    fill(seats, lineup.map((x, i) => {
      const bot = botById(x.id);
      const move = (d) => () => { [lineup[i], lineup[i + d]] = [lineup[i + d], lineup[i]]; draw(); };
      return h('li', portrait(bot.id), h('div.assento-texto', h('strong', bot.name), h('span', STYLES[bot.style].label)),
        select({ label: `Nível de ${bot.name}`, value: /** @type {any} */ (x.level), options: Object.entries(LEVELS).map(([value, l]) => ({ value, label: l.label })), onchange: (v) => { x.level = v; } }),
        max > 1 && h('div.assento-acoes',
          iconButton('back', 'Mover para o assento anterior', move(-1), { class: 'girar', disabled: i === 0 }),
          iconButton('next', 'Mover para o próximo assento', move(1), { class: 'girar', disabled: i === lineup.length - 1 }),
          iconButton('close', `Remover ${bot.name}`, () => toggleBot(x.id))));
    }));
    fill(gallery, BOTS.filter((b) => style === 'all' || b.style === style).map((bot) => {
      const chosen = lineup.some((x) => x.id === bot.id);
      return h('button.adversario', { type: 'button', class: chosen ? 'escolhido' : '', 'aria-pressed': String(chosen), onclick: () => toggleBot(bot.id) },
        portrait(bot.id), h('strong', bot.name), styleTag(bot.style), h('span.adversario-bio', bot.bio), h('span.adversario-dica', STYLES[bot.style].summary));
    }));
  }

  const filter = segmented({
    label: 'Perfil', value: 'all', hideLabel: true,
    options: [{ value: 'all', label: 'Todos' }, ...Object.entries(STYLES).map(([value, s]) => ({ value, label: s.label, hint: `${s.summary}. ${s.tip}` }))],
    onchange: (v) => { style = v; draw(); },
  });
  draw();
  const back = () => nav.go('new', { mode, setup });
  return { el: h('main.tela', pageHeader(max === 1 ? 'Escolha seu adversário' : 'Escolha seus adversários', back),
    h('div.pagina.selecao', h('div.selecao-elenco', filter, gallery),
      h('aside.selecao-mesa', h('h2', max === 1 ? 'No duelo' : 'Na mesa, em ordem de assento'), count, seats, button('Pronto', { kind: 'ouro grande', onclick: back })))) };
}

/** Repete a última mesa do modo, se o saldo permitir. */
export async function playAgain(app, nav, mode) {
  const setup = cleanSetup(app, mode);
  if (costOf(mode, setup) > app.profile.bankroll) {
    await dialog({ title: 'Saldo insuficiente', body: h('p', `Esta mesa pede ${chips(costOf(mode, setup))} fichas e você tem ${chips(app.profile.bankroll)}. Ajuste a mesa ou recarregue no menu.`), actions: [{ label: 'Ajustar a mesa', value: true, kind: 'ouro' }] });
    nav.go('new', { mode });
    return;
  }
  const session = buildSession(app, mode, setup);
  try { app.openSession(session); } catch (error) { toast(/** @type {Error} */ (error).message); nav.go('menu'); return; }
  nav.go('table', { session });
}
