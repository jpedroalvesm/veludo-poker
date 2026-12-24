/** Tutorial interativo: seis lições com exercícios corrigidos pelo motor do jogo. */
import { bestFive, categoryOf, describe, evaluate } from '../../../../shared/core/evaluator.js';
import { applyAction } from '../../../../shared/core/hand.js';
import { secureRng } from '../../../../shared/core/rng.js';
import { GUIDED, LESSONS, dealSeven, guidedHand, positionQuestions, potOddsSpot, potsFor, sidePotSpot, whoWins } from '../../training/lessons.js';
import { button, pageHeader, playingCard, range } from '../components.js';
import { chips, fill, h, percent } from '../dom.js';
import { icon } from '../icons.js';
import { StaticTable } from '../table/staticTable.js';

const rng = secureRng();

export function tutorialScreen(app, nav) {
  const done = app.profile.lessons;
  const next = LESSONS.find((l) => !done.includes(l.id));
  return { el: h('main.tela', pageHeader('Tutorial', () => nav.go('menu')), h('div.pagina',
    h('p.introducao', "O objetivo do Texas Hold'em é ganhar fichas: com a melhor mão no showdown ou fazendo todos desistirem antes. Estas lições levam cerca de dez minutos."),
    h('ol.licoes', LESSONS.map((l, i) => h('li', h('button.licao-item', { type: 'button', class: done.includes(l.id) ? 'feita' : '', onclick: () => nav.go('lesson', { id: l.id }) },
      h('span.licao-numero', done.includes(l.id) ? { html: icon('check') } : {}, done.includes(l.id) ? null : String(i + 1)),
      h('span.lista-texto', h('strong', l.title), h('span', l.summary)), h('span.licao-estado', done.includes(l.id) ? 'Concluída' : l === next ? 'Começar' : ''))))),
    !next && h('div.botoes', h('p.introducao', 'Você concluiu o tutorial. O próximo passo é o treinamento, com sugestões em cada decisão.'), button('Ir para o treinamento', { kind: 'ouro', onclick: () => nav.go('new', { mode: 'training' }) })))) };
}

export function lessonScreen(app, nav, { id = 'cinco', audio }) {
  const at = LESSONS.findIndex((l) => l.id === id);
  const lesson = LESSONS[at], after = LESSONS[at + 1];
  const footer = h('div.licao-rodape');
  const complete = () => {
    if (footer.childElementCount) return;
    app.completeLesson(id);
    audio.play('win');
    fill(footer, h('p', h('strong', 'Lição concluída.')), after
      ? button(`Próxima: ${after.title}`, { kind: 'ouro', onclick: () => nav.go('lesson', { id: after.id }) })
      : button('Ir para o treinamento', { kind: 'ouro', onclick: () => nav.go('new', { mode: 'training' }) }));
    footer.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const view = VIEWS[id]({ complete, audio });
  return { el: h('main.tela', pageHeader(lesson.title, () => nav.go('tutorial')), h('div.pagina.licao', view.el, footer)), destroy: view.destroy };
}

/** Resposta certa ou errada, com explicação. */
const verdict = (ok, ...text) => h('div.veredito', { class: ok ? 'certo' : 'errado', role: 'status' }, h('strong', ok ? 'Certo.' : 'Não foi dessa vez.'), ' ', text);

/** Placar de exercícios até a meta de acertos. */
function score(goal, complete) {
  let hits = 0;
  const el = h('div.placar', { 'aria-live': 'polite' });
  const draw = () => fill(el, h('span', `${Math.min(hits, goal)} de ${goal} acertos`), h('span.placar-pontos', { 'aria-hidden': 'true' }, Array.from({ length: goal }, (_, i) => h('i', { class: i < hits ? 'cheio' : '' }))));
  draw();
  return { el, hit() { hits++; draw(); if (hits === goal) complete(); } };
}

/** Exercício repetível: `ask` monta a pergunta e recebe `answer(certo, explicação)`. */
function drill({ goal, complete, audio, ask }) {
  const points = score(goal, complete);
  const stage = h('div.exercicio'), feedback = h('div.exercicio-resposta');
  const round = () => {
    fill(feedback);
    let open = true;
    ask(stage, (ok, ...why) => {
      if (!open) return;
      open = false;
      audio.play(ok ? 'win' : 'fold');
      if (ok) points.hit();
      fill(feedback, verdict(ok, why), button('Outro exercício', { icon: 'next', kind: 'contorno', onclick: round }));
      stage.querySelectorAll('.resposta, .opcoes button').forEach((b) => { b.disabled = true; });
    });
  };
  round();
  return [points.el, stage, feedback];
}

const VIEWS = {
  cinco({ complete, audio }) {
    return { el: h('div', h('p.introducao', 'Você recebe duas cartas e divide cinco com a mesa. Vale a melhor combinação de cinco entre as sete: pode usar as suas duas, uma só ou nenhuma. Toque nas cinco cartas que formam a melhor mão.'),
      drill({ goal: 3, complete, audio, ask: (stage, answer) => {
        const { hole, board, score: target } = dealSeven(rng);
        const picked = new Set();
        const check = button('Conferir', { kind: 'ouro resposta', disabled: true, onclick: () => {
          const ok = evaluate([...picked]) === target;
          const best = bestFive([...hole, ...board]);
          stage.querySelectorAll('.escolha').forEach((el) => { el.disabled = true; el.firstChild.classList.toggle('premiada', best.includes(Number(el.dataset.carta))); });
          answer(ok, `A melhor mão é ${describe(target)}.`, !ok && ` Você montou ${describe(evaluate([...picked]))}.`);
        } });
        const choice = (c) => h('button.escolha', { type: 'button', 'aria-pressed': 'false', dataset: { carta: c }, onclick: (e) => {
          const el = e.currentTarget;
          if (picked.has(c)) picked.delete(c); else if (picked.size < 5) picked.add(c); else return;
          audio.play('tap');
          el.setAttribute('aria-pressed', String(picked.has(c)));
          el.classList.toggle('escolhida', picked.has(c));
          check.disabled = picked.size !== 5;
          check.lastChild.textContent = picked.size === 5 ? 'Conferir' : `Escolha mais ${5 - picked.size}`;
        } }, playingCard(c));
        check.lastChild.textContent = 'Escolha 5 cartas';
        fill(stage, h('div.sete', h('div', h('h2', 'Suas cartas'), h('div.fileira', hole.map(choice))), h('div', h('h2', 'Mesa'), h('div.fileira', board.map(choice)))), check);
      } })) };
  },

  mao({ complete, audio }) {
    const table = new StaticTable(GUIDED.seats.map((s) => ({ avatar: 'j1', ...s })));
    const panel = h('div.licao-painel', { 'aria-live': 'polite' });
    let hand, step;
    const phase = { preflop: 'Pré-flop', flop: 'Flop', turn: 'Turn', river: 'River' };
    const show = () => {
      const s = GUIDED.steps[step];
      for (const [seat, type, amount] of s.before) applyAction(hand, seat, /** @type {any} */ ({ type, amount }));
      table.show(hand);
      audio.play(step ? 'flip' : 'deal');
      const [type, amount] = s.play;
      const note = h('p.licao-nota');
      const options = hand.currentBet > hand.players[0].bet
        ? [['fold', 'Fold'], ['call', `Call ${chips(hand.currentBet - hand.players[0].bet)}`], ['raise', type === 'raise' ? `Raise para ${chips(amount)}` : `Raise para ${chips(hand.currentBet * 3)}`]]
        : [['check', 'Check'], ['bet', `Bet ${chips(type === 'bet' ? amount : 2500)}`]];
      fill(panel, h('h2', phase[hand.phase]), h('p', s.text), h('div.opcoes', options.map(([id, label]) => button(label, {
        kind: 'contorno', onclick: () => {
          if (id !== type) { note.textContent = s.wrong[id]; audio.play('tap'); return; }
          audio.play(type === 'check' ? 'check' : 'chips', 4);
          applyAction(hand, 0, /** @type {any} */ ({ type, amount }));
          step++;
          if (step < GUIDED.steps.length) show(); else finish();
        },
      }))), note);
    };
    const finish = () => {
      table.show(hand);
      hand.result.showdown.forEach((s) => table.seats[s.seat].setHand(describe(s.score)));
      table.seats[0].setWinner(true);
      const best = bestFive([...hand.players[0].hole, ...hand.board]);
      table.el.querySelectorAll('.bordo .carta').forEach((el, i) => el.classList.toggle('premiada', best.includes(hand.board[i])));
      fill(panel, h('h2', 'Showdown'), h('p', GUIDED.end), h('div.opcoes', button('Repetir a mão', { kind: 'contorno', onclick: begin })));
      complete();
    };
    const begin = () => { hand = guidedHand(); step = 0; fill(table.board); show(); };
    begin();
    return { el: h('div.licao-mesa', table.el, panel), destroy: () => table.destroy() };
  },

  posicoes({ complete, audio }) {
    const people = ['j1', 'greta', 'beto', 'dante', 'yara', 'baltazar'];
    const names = ['Você', 'Greta', 'Tio Beto', 'Dante', 'Yara', 'Baltazar'];
    const points = score(5, complete);
    const panel = h('div.licao-painel', { 'aria-live': 'polite' });
    let questions, q, open;
    const table = new StaticTable(people.map((avatar, i) => ({ avatar, name: names[i], kind: i ? 'bot' : 'human', style: 'balanced' })), { onseat: (seat) => {
      if (!open) return;
      open = false;
      const ok = seat === questions[q].seat;
      audio.play(ok ? 'win' : 'fold');
      if (ok) points.hit();
      table.seats[questions[q].seat].setWinner(true);
      fill(panel, h('h2', questions[q].ask), verdict(ok, `${ok ? '' : `A resposta é ${names[questions[q].seat]}. `}${questions[q].why}`),
        button(q + 1 < questions.length ? 'Próxima pergunta' : 'Mover o botão e repetir', { kind: 'contorno', onclick: () => { if (q + 1 < questions.length) { q++; ask(); } else begin(); } }));
    } });
    table.seats.forEach((v) => { v.stack.textContent = ''; });
    const ask = () => {
      open = true;
      table.seats.forEach((v) => v.setWinner(false));
      fill(panel, h('h2', questions[q].ask), h('p', 'Toque no jogador. O disco branco com a letra D marca o dealer, e a ação segue em sentido horário.'));
    };
    const begin = () => {
      const b = rng.int(6);
      table.setButton(b);
      questions = positionQuestions(b);
      q = 0;
      ask();
    };
    begin();
    return { el: h('div', h('p.introducao', 'A cada mão, o botão do dealer passa para a esquerda. Ele decide quem paga os blinds, as apostas obrigatórias, e quem fala por último: a maior vantagem da mesa.'), points.el, h('div.licao-mesa', table.el, panel)), destroy: () => table.destroy() };
  },

  vencedor({ complete, audio }) {
    return { el: h('div', h('p.introducao', 'Compare primeiro a categoria da mão, depois os valores que a formam e, por fim, as cartas que sobram para completar cinco. Se as cinco empatam, o pote é dividido.'),
      drill({ goal: 5, complete, audio, ask: (stage, answer) => {
        const spot = whoWins(rng);
        const reply = (v) => () => {
          const [a, b] = spot.scores.map(describe);
          const why = spot.answer === 'empate' ? `As duas melhores mãos de cinco cartas são iguais: ${a}.`
            : a === b ? `Os dois têm ${a}; a carta de desempate favorece ${spot.answer === 'a' ? 'Ana' : 'Bruno'}.`
              : categoryOf(spot.scores[0]) === categoryOf(spot.scores[1]) ? `Ana tem ${a} e Bruno tem ${b}. Na mesma categoria, vale o maior valor.` : `Ana tem ${a} e Bruno tem ${b}.`;
          const five = spot.answer === 'empate' ? [] : bestFive([...spot[spot.answer], ...spot.board]);
          stage.querySelectorAll('.carta').forEach((el) => el.classList.toggle('premiada', five.includes(Number(el.dataset.carta))));
          answer(v === spot.answer, why);
        };
        fill(stage, h('div.duelo', h('div', h('h2', 'Ana'), withCards(spot.a)), h('div', h('h2', 'Mesa'), withCards(spot.board)), h('div', h('h2', 'Bruno'), withCards(spot.b))),
          h('div.opcoes', button('Ana vence', { kind: 'contorno', onclick: reply('a') }), button('Empate', { kind: 'contorno', onclick: reply('empate') }), button('Bruno vence', { kind: 'contorno', onclick: reply('b') })));
      } })) };
  },

  odds({ complete, audio }) {
    return { el: h('div', h('p.introducao', 'Outs são as cartas que completam a sua mão. Pot odds são o preço do call: o que você paga dividido pelo pote depois de pagar. Se a sua chance é maior que o preço, o call dá lucro no longo prazo.'),
      drill({ goal: 4, complete, audio, ask: (stage, answer) => {
        const s = potOddsSpot(rng);
        const reply = (call) => () => answer(call === s.call,
          `São ${s.outs} outs em ${s.unseen} cartas desconhecidas: ${percent(s.chance)} de chance. O preço é ${chips(s.bet)} ÷ ${chips(s.pot + s.bet * 2)}, ou ${percent(s.need)}. ${s.call ? 'Pagar dá lucro.' : 'Pagar custa mais do que rende.'}`);
        fill(stage, h('div.duelo', h('div', h('h2', 'Suas cartas'), withCards(s.hole)), h('div', h('h2', 'Mesa, no turn'), withCards(s.board))),
          h('dl.fatos', h('div', h('dt', 'Pote antes da aposta'), h('dd', chips(s.pot))), h('div', h('dt', 'Aposta a pagar'), h('dd', chips(s.bet)))),
          h('p', 'Falta uma carta. Considere que você só vence se completar sequência ou flush. Vale a pena pagar?'),
          h('div.opcoes', button('Pagar', { kind: 'contorno', onclick: reply(true) }), button('Desistir', { kind: 'contorno', onclick: reply(false) })));
      } })) };
  },

  potes({ complete, audio }) {
    const names = ['Ana', 'Bruno', 'Caio'];
    const stacks = [600, 1500, 2400];
    const out = h('div.potes-demo', { 'aria-live': 'polite' });
    const draw = () => {
      const pots = potsFor(stacks), sorted = [...stacks].sort((a, b) => b - a);
      const back = sorted[0] - sorted[1];
      fill(out, pots.map((p, i) => h('div', h('span', i ? `Pote lateral${pots.length > 2 ? ` ${i}` : ''}` : 'Pote principal'), h('strong', chips(p.amount)), h('small', `Disputam: ${p.eligible.map((x) => names[x]).join(', ')}`))),
        back > 0 && h('div', h('span', 'Devolvido'), h('strong', chips(back)), h('small', `${names[stacks.indexOf(sorted[0])]} recebe de volta o que ninguém cobriu`)));
    };
    draw();
    return { el: h('div', h('p.introducao', 'Quem vai all-in só pode ganhar de cada adversário o mesmo que apostou. O excedente forma potes laterais, disputados por quem tem mais fichas. Mude os stacks e veja os potes, com os três em all-in.'),
      h('div.potes-controles', names.map((n, i) => range({ label: n, value: stacks[i], min: 100, max: 3000, step: 100, format: chips, onchange: (v) => { stacks[i] = v; draw(); } }))), out,
      h('h2', 'Agora calcule'),
      drill({ goal: 3, complete, audio, ask: (stage, answer) => {
        const s = sidePotSpot(rng);
        const why = s.best === 0 ? `Ana só disputa o pote principal: ${chips(s.stacks[0])} de cada um dos três, ${chips(s.answer)} no total.`
          : `Bruno ganha o pote principal, ${chips(s.pots[0].amount)}, e o lateral, ${chips(s.pots[1].amount)}. O que Caio apostou a mais volta para ele.`;
        fill(stage, h('p', `Os três vão all-in: Ana com ${chips(s.stacks[0])}, Bruno com ${chips(s.stacks[1])} e Caio com ${chips(s.stacks[2])}. ${names[s.best]} tem a melhor mão. Quanto recebe?`),
          h('div.opcoes', s.options.map((v) => button(chips(v), { kind: 'contorno', onclick: () => answer(v === s.answer, why) }))));
      } })) };
  },
};

function withCards(cards) {
  return h('div.fileira', cards.map((c) => { const el = playingCard(c); el.dataset.carta = String(c); return el; }));
}
