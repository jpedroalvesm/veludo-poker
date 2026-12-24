/** Movimento de cartas e fichas com a Web Animations API. */

export class Motion {
  constructor() {
    this.enabled = true;
    this.pace = 1;
  }

  get active() {
    return this.enabled && !document.hidden;
  }

  /** @param {number} ms */
  time(ms) {
    return ms * this.pace;
  }

  /**
   * Anima e aguarda o fim. Sem animações, resolve na hora.
   * @param {Element} el @param {Keyframe[]} frames @param {KeyframeAnimationOptions & { duration: number }} options
   */
  async run(el, frames, options) {
    if (!this.active || !el.isConnected) return;
    const animation = el.animate(frames, {
      easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'backwards', ...options,
      duration: this.time(options.duration), delay: this.time(Number(options.delay) || 0),
    });
    try { await animation.finished; } catch { /* cancelada */ }
  }

  /** Centro de um elemento em relação ao palco. @param {Element} el @param {Element} stage */
  center(el, stage) {
    const a = el.getBoundingClientRect(), b = stage.getBoundingClientRect();
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
  }

  /**
   * Traz o elemento de outro ponto do palco até onde ele já está.
   * @param {HTMLElement} el @param {{ x: number, y: number }} from @param {Element} stage
   */
  arrive(el, from, stage, { duration = 320, delay = 0, spin = 0, scale = 1, lift = 0 } = {}) {
    const to = this.center(el, stage);
    const dx = from.x - to.x, dy = from.y - to.y;
    return this.run(el, [
      { transform: `translate(${dx}px, ${dy}px) rotate(${spin}deg) scale(${scale})`, opacity: 0.2 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - lift}px) rotate(${spin * 0.4}deg) scale(${1 + (scale - 1) * 0.4})`, opacity: 1, offset: 0.5 },
      { transform: 'none', opacity: 1 },
    ], { duration, delay });
  }

  /** Leva o elemento até outro ponto e o deixa lá invisível. @param {HTMLElement} el */
  async depart(el, to, stage, { duration = 300, delay = 0, spin = 0, scale = 1 } = {}) {
    const from = this.center(el, stage);
    await this.run(el, [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) rotate(${spin}deg) scale(${scale})`, opacity: 0.15 },
    ], { duration, delay, easing: 'cubic-bezier(.5,.05,.6,1)', fill: 'both' });
  }
}
