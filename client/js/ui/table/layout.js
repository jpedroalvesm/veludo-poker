/** Geometria da mesa: onde fica cada assento, aposta e o botão, em qualquer tamanho de tela. */

/**
 * Pontos igualmente espaçados pelo comprimento da elipse, em sentido horário a partir de baixo.
 * Os adversários ficam acima de `lowest`, para não cobrir os controles nem as cartas do jogador.
 * @param {number} n @param {number} cx @param {number} cy @param {number} rx @param {number} ry @param {number} lowest
 */
function aroundEllipse(n, cx, cy, rx, ry, lowest) {
  const steps = 720;
  const points = [];
  let total = 0;
  let prev = null;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + (i / steps) * Math.PI * 2;
    const p = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), d: 0 };
    if (prev) total += Math.hypot(p.x - prev.x, p.y - prev.y);
    p.d = total;
    points.push(p);
    prev = p;
  }
  const first = Math.max(total / n, Math.min(points.find((p) => p.y <= lowest)?.d ?? 0, total * 0.3));
  const step = n > 2 ? (total - 2 * first) / (n - 2) : 0;
  return Array.from({ length: n }, (_, k) => (k === 0 ? points[0] : points.find((p) => p.d >= first + (k - 1) * step - 1e-6)));
}

/**
 * @param {number} width @param {number} height @param {number} seats
 * @param {number} reserved faixa inferior ocupada pelos controles
 */
export function tableLayout(width, height, seats, reserved) {
  const portrait = height > width * 0.95;
  const free = height - reserved;
  const u = portrait ? Math.min(width / 400, height / 590) : Math.min(width / 1160, free / 520, 1.45);
  const fullCard = (portrait ? 46 : 80) * u;
  const heroCard = (portrait ? 70 : 88) * u;

  const top = (portrait ? 70 : 68) * u;
  const heroHeight = heroCard * 1.4 + 46 * u;
  const bottom = portrait ? height - heroHeight * 0.72 : Math.min(free + 8, height - heroHeight * 0.62);
  // Em celulares as placas laterais encostam na borda; em tablets há folga para as cartas delas também.
  const sideGap = portrait ? Math.max(45 * u, 42) + Math.max(0, u - 1) * 28 : Math.max(92 * u, (width - free * 2.35) / 2);
  const cx = width / 2, cy = (top + bottom) / 2;
  const rx = width / 2 - sideGap, ry = (bottom - top) / 2;

  const spots = aroundEllipse(seats, cx, cy, rx, ry, portrait ? bottom - 74 * u : free - 62 * u);
  // As placas têm tamanho mínimo de leitura; em telas pequenas a aposta precisa se afastar mais.
  const podX = Math.max(130 * u, 84), podY = Math.max(82 * u, 50);
  const plate = { half: Math.max(46 * u, 32), bottom: (43 * u + 9 * u + 2 + Math.max(13, 14.5 * u) * 1.25 + Math.max(14, 16 * u) * 1.22) / 2 };
  const places = spots.map((p, i) => {
    const x = p.x, y = i === 0 ? height - 8 - heroHeight / 2 : p.y;
    if (i === 0) return {
      x, y,
      bet: { x: cx, y: height - 8 - heroHeight - 20 * u },
      button: { x: cx - heroCard * 1.28, y: height - 8 - heroHeight * 0.72 },
    };
    const inward = x <= cx ? 1 : -1;
    // Em retrato não há espaço entre as placas e as cartas da mesa: a aposta fica sob a placa e o botão, no canto dela.
    if (portrait) return {
      x, y,
      bet: { x: x - inward * 7 * u, y: y + plate.bottom + 8 },
      button: { x: x + inward * (plate.half - 1), y: y + plate.bottom - 2 },
    };
    const dx = cx - x, dy = cy - y;
    const reach = Math.min(podX / (Math.abs(dx) || 1e-6), podY / (Math.abs(dy) || 1e-6));
    const bet = { x: x + dx * reach, y: y + dy * reach };
    // O botão fica ao lado da aposta, deslocado ao longo da borda, do lado que não encosta nas cartas da mesa.
    const len = Math.hypot(dx, dy) || 1;
    const beside = (side) => ({ x: bet.x - (dy / len) * 62 * u * side, y: bet.y + (dx / len) * 46 * u * side });
    const covers = (q) => Math.abs(q.x - cx) < 2.5 * fullCard + 32 * u && Math.abs(q.y - cy) < 0.7 * fullCard + 26 * u;
    return { x, y, bet, button: beside(covers(beside(1)) ? -1 : 1) };
  });
  const middle = { x: cx, y: cy - (portrait ? 14 : 12) * u };
  const { card, shift } = portrait ? fitBoard() : { card: fullCard, shift: 0 };

  /** Em retrato, procura a altura em que as cinco cartas da mesa cabem maiores entre os assentos laterais. */
  function fitBoard() {
    let best = { card: 0, shift: 0 };
    for (let k = 0; k <= 14; k++) for (const s of k ? [k * 2 * u, -k * 2 * u] : [0]) {
      const y = middle.y + 3 + s, half = 0.7 * fullCard;
      const room = places.slice(1).filter((p) => p.y - plate.bottom - 8 < y + half && p.y + plate.bottom + 19 > y - half)
        .map((p) => (2 * (Math.abs(cx - p.x) - plate.half - 3) - 28 * u) / 5);
      const fit = Math.min(fullCard, ...room);
      if (fit > best.card + 0.5) best = { card: fit, shift: s };
    }
    return best;
  }

  const inset = portrait ? 4 * u : 0;
  return {
    portrait, u, card, heroCard,
    table: { left: cx - rx - inset, top: cy - ry, width: 2 * (rx + inset), height: 2 * ry },
    center: { x: cx, y: middle.y + shift },
    places,
  };
}
