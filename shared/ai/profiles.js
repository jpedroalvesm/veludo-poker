/** Perfis de comportamento, níveis de dificuldade e elenco de adversários. */

/**
 * @typedef {{
 *   width: number, raiseShare: number, threeBet: number, aggression: number,
 *   calling: number, bluff: number, trap: number, margin: number
 * }} Traits
 * width: amplitude das mãos jogadas; raiseShare: chance de entrar aumentando;
 * aggression/calling: inclinação por apostar/pagar (fração do pote); bluff: apetite por blefe;
 * trap: chance de esconder mãos fortes; margin: folga exigida para continuar (em big blinds).
 */

/** @type {Record<string, Traits>} */
const TRAITS = {
  tag: { width: 0.78, raiseShare: 0.98, threeBet: 1.1, aggression: 0.03, calling: -0.02, bluff: 0.8, trap: 0.07, margin: 0.18 },
  lag: { width: 1.5, raiseShare: 0.92, threeBet: 1.9, aggression: 0.075, calling: 0.005, bluff: 1.7, trap: 0.05, margin: -0.1 },
  tightPassive: { width: 0.68, raiseShare: 0.4, threeBet: 0.45, aggression: -0.06, calling: -0.035, bluff: 0.25, trap: 0.3, margin: 0.25 },
  loosePassive: { width: 2.1, raiseShare: 0.34, threeBet: 0.35, aggression: -0.09, calling: 0.09, bluff: 0.3, trap: 0.35, margin: -0.45 },
  balanced: { width: 1.05, raiseShare: 0.95, threeBet: 1.15, aggression: 0.02, calling: 0, bluff: 1, trap: 0.1, margin: 0 },
};

export const STYLES = {
  tag: { label: 'Tight-Aggressive', short: 'TAG', summary: 'Seletivo, disciplinado e agressivo', tip: 'Respeite os aumentos e roube os blinds: este perfil desiste sem boas cartas.' },
  lag: { label: 'Loose-Aggressive', short: 'LAG', summary: 'Imprevisível, agressivo e hábil em blefes', tip: 'Pague mais leve com mãos médias e deixe que ele aposte por você.' },
  tightPassive: { label: 'Tight-Passive', short: 'T-P', summary: 'Conservador e cauteloso', tip: 'Se este perfil aumentar, acredite. Ataque os potes que ele não disputa.' },
  loosePassive: { label: 'Loose-Passive', short: 'L-P', summary: 'Entra em muitas mãos, raramente aumenta', tip: 'Aposte por valor com firmeza e não blefe: este perfil paga.' },
  balanced: { label: 'Balanced', short: 'BAL', summary: 'Equilibrado, estratégico e adaptável', tip: 'Varie seu jogo: este perfil ajusta a estratégia ao que você mostra.' },
  unpredictable: { label: 'Unpredictable', short: 'UNP', summary: 'Alterna estratégias conforme o contexto', tip: 'Observe o momento: stack curto, revés recente ou liderança mudam o estilo dele.' },
};

/**
 * Qualidade estratégica de cada nível. Nenhum nível recebe informação extra: muda apenas
 * o quanto o bot aproveita o que é público.
 * @typedef {{
 *   sims: number, noise: number, temperature: number, rangeAware: number, adapt: number,
 *   position: number, sizes: number[], expression: number, pushFold: number, icm: boolean,
 *   implied: number, foldEquity: number, rollouts?: number, runouts?: number, initiative?: number
 * }} Skill
 */
/** @type {Record<string, Skill & { label: string, summary: string }>} */
export const LEVELS = {
  easy: {
    label: 'Fácil', summary: 'Joga pelas próprias cartas e erra com frequência',
    sims: 120, noise: 0.13, temperature: 0.11, rangeAware: 0.1, adapt: 0, position: 0,
    sizes: [0.5, 1], expression: 1, pushFold: 0, icm: false, implied: 0, foldEquity: 0.45,
  },
  medium: {
    label: 'Intermediário', summary: 'Usa posição e pot odds, lê pouco os adversários',
    sims: 400, noise: 0.06, temperature: 0.05, rangeAware: 0.5, adapt: 0, position: 0.6,
    sizes: [0.5, 0.75], expression: 0.9, pushFold: 7, icm: false, implied: 0.5, foldEquity: 0.8,
  },
  hard: {
    label: 'Difícil', summary: 'Estima ranges, simula resultados e semiblefa',
    sims: 1200, noise: 0.03, temperature: 0.045, rangeAware: 0.7, adapt: 0.35, position: 1,
    sizes: [0.33, 0.66, 1], expression: 0.75, pushFold: 11, icm: true, implied: 1, foldEquity: 1,
  },
  expert: {
    label: 'Especialista', summary: 'Compara valor esperado e se adapta ao seu jogo',
    sims: 4000, noise: 0, temperature: 0.012, rangeAware: 1, adapt: 1, position: 1,
    sizes: [0.33, 0.6, 0.9, 1.4], expression: 0.6, pushFold: 13, icm: true, implied: 1, foldEquity: 1, rollouts: 2000, runouts: 80,
  },
};

const mixTraits = (a, b, t) => {
  const out = {};
  for (const key in a) out[key] = a[key] + (b[key] - a[key]) * t;
  return /** @type {Traits} */ (out);
};

/**
 * O imprevisível muda de abordagem conforme stack, resultado recente e o momento da partida.
 * @param {import('./view.js').View} view @param {number} seed
 */
function mood(view, seed) {
  const me = view.players.find((p) => p.seat === view.seat);
  const stacks = view.players.map((p) => p.startStack);
  const average = stacks.reduce((a, b) => a + b, 0) / stacks.length;
  if (me.startStack < average * 0.4) return 'tag';
  const recent = view.recentNet ?? 0;
  if (recent < -25 * view.bb) return 'lag';
  // Bloco de quatro mãos: o estilo dura o bastante para enganar, não para ser decorado.
  let h = (seed ^ Math.imul(Math.floor(view.handNo / 4) + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  if (me.startStack > average * 1.8 && h % 3) return 'lag';
  return ['lag', 'tag', 'loosePassive', 'balanced', 'lag', 'tightPassive'][(h >>> 8) % 6];
}

/**
 * @param {string} style @param {Skill} skill @param {import('./view.js').View} view @param {number} seed
 * @returns {Traits}
 */
export function traitsFor(style, skill, view, seed) {
  const name = style === 'unpredictable' ? mood(view, seed) : style;
  return mixTraits(TRAITS.balanced, TRAITS[name] || TRAITS.balanced, skill.expression);
}

/** Elenco. `avatar` é a receita do retrato desenhado em ui/art/avatars.js. */
export const BOTS = [
  { id: 'helena', name: 'Helena Prado', style: 'tag', bio: 'Ex-auditora de Curitiba. Confere cada aposta como quem procura um erro no balanço.' },
  { id: 'viktor', name: 'Viktor Adler', style: 'tag', bio: 'Relojoeiro vienense. Espera o ponteiro certo e ataca sem hesitar.' },
  { id: 'naomi', name: 'Naomi Okafor', style: 'tag', bio: 'Cirurgiã. Poucos movimentos, todos precisos.' },
  { id: 'dante', name: 'Dante Ferraz', style: 'lag', bio: 'Piloto de rali. Freia tarde e aumenta antes de você terminar de olhar as cartas.' },
  { id: 'ivy', name: 'Ivy Chen', style: 'lag', bio: 'Compositora de trilhas. Transforma qualquer bordo em suspense.' },
  { id: 'rafa', name: 'Rafa Montez', style: 'lag', bio: 'Toureiro aposentado. Vive de provocar quem tem mais fichas.' },
  { id: 'albuquerque', name: 'Sr. Albuquerque', style: 'tightPassive', bio: 'Tabelião. Só assina embaixo quando tem certeza.' },
  { id: 'greta', name: 'Greta Lindqvist', style: 'tightPassive', bio: 'Bibliotecária em Uppsala. Fala baixo, aposta menos ainda.' },
  { id: 'otavio', name: 'Otávio Reis', style: 'tightPassive', bio: 'Colecionador de selos. Paciência é o que não lhe falta.' },
  { id: 'beto', name: 'Tio Beto', style: 'loosePassive', bio: 'Dono de padaria. Paga para ver, sempre com um pão de queijo na mão.' },
  { id: 'marlene', name: 'Marlene Duarte', style: 'loosePassive', bio: 'Cantora de rádio. Adora um flop e detesta desistir.' },
  { id: 'kiko', name: 'Kiko Santana', style: 'loosePassive', bio: 'Surfista. Entra em toda onda, inclusive nas ruins.' },
  { id: 'yara', name: 'Dra. Yara Nunes', style: 'balanced', bio: 'Matemática. Para ela, blefar é só uma questão de frequência.' },
  { id: 'elias', name: 'Elias Stern', style: 'balanced', bio: 'Enxadrista. Já pensou na sua próxima jogada.' },
  { id: 'sofia', name: 'Sofia Marchetti', style: 'balanced', bio: 'Diplomata. Dá exatamente a informação que quer que você tenha.' },
  { id: 'baltazar', name: 'Baltazar', style: 'unpredictable', bio: 'Ilusionista. O truque muda, a plateia nunca percebe quando.' },
  { id: 'lola', name: 'Lola Vega', style: 'unpredictable', bio: 'Dançarina de tango. Recua dois passos e avança cinco.' },
  { id: 'nico', name: 'Nico Raposo', style: 'unpredictable', bio: 'Antiquário. Ninguém sabe o que é autêntico na mesa dele.' },
];

export const botById = (id) => BOTS.find((b) => b.id === id);
