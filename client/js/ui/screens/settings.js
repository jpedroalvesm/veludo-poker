/** Configurações, perfil e dados locais. */
import { parseCards } from '../../../../shared/core/cards.js';
import { LEVELS } from '../../../../shared/ai/profiles.js';
import { MAX_SAVES, SPEEDS, STARTING_BANKROLL } from '../../state/app.js';
import { PLAYER_AVATARS } from '../art/avatars.js';
import { button, dialog, nextId, pageHeader, playingCard, portrait, range, segmented, toast, toggle } from '../components.js';
import { chips, h } from '../dom.js';

export const CLOCKS = [{ value: 0, label: 'Livre' }, { value: 15, label: '15 s' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }];
export const levelOptions = () => Object.entries(LEVELS).map(([value, l]) => ({ value, label: l.label, hint: `${l.summary}.` }));
const FELTS = [['esmeralda', 'Esmeralda'], ['onix', 'Ônix'], ['petroleo', 'Petróleo'], ['bordo', 'Bordô']];
const RAILS = [['couro', 'Couro preto'], ['nogueira', 'Nogueira'], ['grafite', 'Grafite']];
const BACKS = [['esmeralda', 'Esmeralda'], ['onix', 'Ônix'], ['bordo', 'Bordô'], ['petroleo', 'Petróleo']];
const FACES = [['classic', 'Clássica'], ['jumbo', 'Índice grande']];

/** @param {{ name: string, avatar: string }} value @param {(patch: object) => void} onchange @param {string} [label] */
export function profileForm(value, onchange, label = 'Seu nome') {
  const id = nextId('nome'), group = nextId('retrato');
  return h('div.perfil-forma',
    h('div.campo', h('label', { for: id }, label),
      h('span.entrada', h('input', { type: 'text', id, maxlength: 16, value: value.name, placeholder: 'Você', autocomplete: 'off', oninput: (e) => onchange({ name: e.target.value }) }))),
    h('fieldset.campo', h('legend', 'Retrato'), h('div.retratos', PLAYER_AVATARS.map((a, i) => h('label.retrato-opcao',
      h('input', { type: 'radio', name: group, checked: a === value.avatar, 'aria-label': `Retrato ${i + 1}`, onchange: () => onchange({ avatar: a }) }), portrait(a))))));
}

/** Amostras visuais de cor ou desenho. */
function swatches(label, options, value, onchange, content) {
  const group = nextId('amostra');
  return h('fieldset.campo', h('legend', label), h('div.amostras', options.map(([id, name]) => h('label.amostra',
    h('input', { type: 'radio', name: group, checked: id === value, onchange: () => onchange(id) }), content(id), h('span', name)))));
}

export function settingsScreen(app, nav, { audio }) {
  const s = app.settings;
  const set = (key) => (value) => app.configure({ [key]: value });
  const section = (title, ...children) => h('section.bloco', h('h2', title), children);

  const preview = h('div.previa-mesa', h('div.mesa', h('div.mesa-filete', h('div.mesa-feltro'))), h('div.previa-cartas'));
  const drawPreview = () => {
    preview.lastChild.replaceChildren(...parseCards('Ah Kd Qc 9s').map((c) => playingCard(c, { design: app.settings.cardFace })), playingCard(null, { up: false }));
  };
  drawPreview();
  const look = (key) => (value) => { app.configure({ [key]: value }); drawPreview(); };

  const el = h('main.tela', pageHeader('Configurações', () => nav.back()),
    h('div.pagina.blocos',
      section('Perfil', profileForm(app.profile, (/** @type {any} */ patch) => app.updateProfile('name' in patch ? { name: patch.name.trim() || 'Você' } : patch)),
        h('div.linha-dado', h('span', 'Saldo de fichas virtuais'), h('strong', chips(app.profile.bankroll))),
        button(`Completar saldo até ${chips(STARTING_BANKROLL)}`, { kind: 'contorno', disabled: app.balance() >= STARTING_BANKROLL, onclick: () => { toast(`Você recebeu ${chips(app.refill())} fichas virtuais`); nav.go('settings'); } })),
      section('Mesa e cartas', preview,
        swatches('Feltro', FELTS, s.felt, look('felt'), (id) => h('i.cor', { dataset: { feltro: id } })),
        swatches('Borda', RAILS, s.rail, look('rail'), (id) => h('i.cor', { dataset: { borda: id } })),
        swatches('Verso das cartas', BACKS, s.cardBack, look('cardBack'), (id) => h('i.cor', { dataset: { verso: id } })),
        segmented({ label: 'Face das cartas', value: s.cardFace, options: FACES.map(([value, label]) => ({ value, label })), onchange: look('cardFace') }),
        toggle({ label: 'Baralho de quatro cores', hint: 'Ouros em azul e paus em verde, para distinguir naipes de relance', checked: s.fourColor, onchange: look('fourColor') })),
      section('Partida',
        range({ label: 'Adversários', value: s.opponents, min: 1, max: 8, onchange: set('opponents') }),
        segmented({ label: 'Dificuldade', value: s.difficulty, options: levelOptions(), onchange: set('difficulty') }),
        segmented({ label: 'Big blind', value: s.bb, options: [20, 50, 100, 200, 500].map((value) => ({ value, label: chips(value) })), onchange: set('bb') }),
        range({ label: 'Stack inicial', value: s.stackBb, min: 20, max: 250, step: 10, format: (v) => `${v} big blinds`, onchange: set('stackBb') }),
        segmented({ label: 'Tempo de decisão', value: s.clock, options: CLOCKS, onchange: set('clock') }),
        h('p.campo-dica', 'Valem como ponto de partida para cada nova mesa. Você pode mudar tudo antes de sentar.')),
      section('Ritmo e som',
        segmented({ label: 'Velocidade da partida', value: s.speed, options: Object.entries(SPEEDS).map(([value, x]) => ({ value, label: x.label })), onchange: set('speed') }),
        toggle({ label: 'Animações', hint: 'Movimento de cartas e fichas', checked: s.animations, onchange: set('animations') }),
        toggle({ label: 'Som', checked: s.sound, onchange: (v) => { app.configure({ sound: v }); audio.play('chips', 3); } }),
        range({ label: 'Volume', value: Math.round(s.volume * 100), min: 0, max: 100, format: (v) => `${v}%`, onchange: (v) => { app.configure({ volume: v / 100 }); audio.play('chips', 2); } }),
        toggle({ label: 'Informações estratégicas', hint: 'Mostra equidade, pot odds e sugestões também fora do treinamento', checked: s.hints, onchange: set('hints') })),
      section('Dados neste aparelho',
        !app.storage.persistent && h('p.alerta', 'Este navegador bloqueou o armazenamento local. O jogo funciona, mas nada será guardado ao fechar.'),
        h('p.campo-dica', `Perfil, saldo, estatísticas, histórico e até ${MAX_SAVES} partidas em andamento ficam só neste navegador. Guarde uma cópia para levar a outro aparelho.`),
        h('div.botoes',
          button('Criar cópia', { icon: 'copy', kind: 'contorno', onclick: () => exportData(app) }),
          button('Restaurar cópia', { kind: 'contorno', onclick: () => importData(app, nav) })),
        h('div.botoes',
          button('Zerar estatísticas', { kind: 'perigo', onclick: () => confirmReset(app, nav, 'Zerar estatísticas?', 'Indicadores, desempenho e curva de saldo recomeçam do zero. O histórico permanece.', () => app.resetStats()) }),
          button('Apagar histórico', { kind: 'perigo', onclick: () => confirmReset(app, nav, 'Apagar histórico?', 'As mãos e sessões registradas serão removidas. As estatísticas permanecem.', () => app.clearHistory()) }),
          button('Apagar tudo', { kind: 'perigo', onclick: () => confirmReset(app, nav, 'Apagar todos os dados?', 'Perfil, saldo, estatísticas, histórico e partidas em andamento serão removidos. Não há como desfazer.', () => app.resetAll()) })))));
  return { el };
}

async function confirmReset(app, nav, title, text, run) {
  if (await dialog({ title, body: h('p', text), actions: [{ label: 'Apagar', value: true, kind: 'perigo' }, { label: 'Cancelar', value: false }], dismiss: false })) {
    run();
    toast('Pronto, dados apagados');
    nav.go('settings');
  }
}

function exportData(app) {
  const text = app.storage.exportAll();
  const area = h('textarea.copia', { readonly: true, rows: 6, 'aria-label': 'Cópia de segurança' });
  area.value = text;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast('Cópia na área de transferência'); } catch { area.select(); toast('Selecione e copie o texto'); }
  };
  const download = () => {
    const link = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: `veludo-${new Date().toISOString().slice(0, 10)}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
  // Páginas publicadas em ambiente restrito bloqueiam downloads; lá, resta copiar o texto.
  const canDownload = location.protocol === 'file:' || window.top === window;
  dialog({
    title: 'Cópia de segurança', wide: true,
    body: h('div', h('p', 'Guarde este texto em um lugar seguro. Para restaurar, cole-o em “Restaurar cópia”.'), area,
      h('div.botoes', button('Copiar texto', { icon: 'copy', kind: 'ouro', onclick: copy }), canDownload && button('Salvar arquivo', { kind: 'contorno', onclick: download }))),
    actions: [{ label: 'Fechar', value: null }],
  });
}

async function importData(app, nav) {
  const area = h('textarea.copia', { rows: 6, 'aria-label': 'Texto da cópia', placeholder: 'Cole aqui o texto da cópia' });
  const file = h('input', { type: 'file', accept: '.json,application/json,text/plain', id: 'arquivo-copia', onchange: async (e) => { if (e.target.files[0]) area.value = await e.target.files[0].text(); } });
  const ok = await dialog({
    title: 'Restaurar cópia', wide: true,
    body: h('div', h('p', 'Os dados atuais serão substituídos pelos da cópia.'), area, h('div.campo', h('label', { for: 'arquivo-copia' }, 'Ou escolha um arquivo'), file)),
    actions: [{ label: 'Restaurar', value: true, kind: 'ouro' }, { label: 'Cancelar', value: false }], dismiss: false,
  });
  if (!ok) return;
  try {
    app.importBackup(area.value);
    toast('Cópia restaurada');
    nav.go('settings');
  } catch (error) { toast(/** @type {Error} */ (error).message); }
}
