/** Geometria da mesa: nada pode sair da tela nem se sobrepor, com qualquer número de jogadores. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { tableLayout } from '../client/js/ui/table/layout.js';

/** Área da mesa em telas comuns: [largura, altura, faixa reservada aos controles]. */
const SCREENS = { 'computador': [1280, 668, 168], 'monitor grande': [1920, 1028, 168], 'tablet em pé': [768, 760, 0], 'celular': [390, 580, 0], 'celular pequeno': [360, 480, 0], 'celular deitado': [558, 338, 0] };
const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;

for (const [name, [w, h, reserved]] of Object.entries(SCREENS)) {
  test(`mesa sem sobreposições: ${name}`, () => {
    for (let n = 2; n <= 10; n++) {
      const L = tableLayout(w, h, n, reserved);
      const width = (L.portrait ? 92 : 134) * L.u;
      const lines = 9 * L.u + 2 + Math.max(13, 14.5 * L.u) * 1.25 + Math.max(14, 16 * L.u) * 1.22;
      const height = (L.portrait ? 43 : 57) * L.u + lines;
      const plates = L.places.slice(1).map((p) => ({ x: p.x - width / 2, y: p.y + height / 2 - lines, w: width, h: lines }));
      const boardWidth = 5 * L.card + 28 * L.u;
      const board = { x: L.center.x - boardWidth / 2, y: L.center.y + 3 - 0.7 * L.card, w: boardWidth, h: 1.4 * L.card };
      assert.equal(L.places.length, n);
      assert.ok(L.card >= 26, `${n} jogadores: cartas da mesa com ${L.card.toFixed(0)}px`);
      plates.forEach((p, i) => {
        assert.ok(p.x >= -2 && p.x + p.w <= w + 2 && p.y + p.h <= h, `${n} jogadores: placa ${i + 1} dentro da tela`);
        assert.ok(!overlap(p, board), `${n} jogadores: placa ${i + 1} fora das cartas da mesa`);
        for (let j = 0; j < i; j++) assert.ok(!overlap(p, plates[j]), `${n} jogadores: placas ${j + 1} e ${i + 1} separadas`);
      });
      // Sentido horário a partir de baixo: primeiro à esquerda, por último à direita.
      if (n > 2) assert.ok(L.places[1].x < L.center.x && L.places[n - 1].x > L.center.x);
    }
  });
}
