/**
 * Players for the mini-game browser test. `install` runs inside the page and only uses
 * what a person has: the screen state and real pointer or key events on it.
 */
export function install({ id, skill, relaxed }) {
  const at = selector => document.querySelector(selector);
  const fire = (node, type, x, y) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
  const middle = node => { const box = node.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; };
  const setCapture = Element.prototype.setPointerCapture;
  // Scripted pointers are not active DOM pointers, so capture has nothing to hold.
  Element.prototype.setPointerCapture = function (pointer) { try { setCapture.call(this, pointer); } catch { /* scripted */ } };
  const playing = () => at('.mini-stage')?.dataset.phase === 'play';

  function drip() {
    let next = 0;
    let down = false;
    let y = 0;
    let pull = 0;
    return now => {
      const game = at('.drip-game'), wheel = at('.drip-clamp'), kink = at('.drip-kink');
      if (skill === 'lazy') {
        if (now > next) { next = now + 500; if (Number(game.dataset.clamp) < .3) wheel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true })); }
        return;
      }
      if (down && pull) {
        // A finger moves a few pixels in each frame.
        const move = Math.sign(pull) * Math.min(6, Math.abs(pull));
        pull -= move;
        y -= move;
        fire(wheel, 'pointermove', 0, y);
      }
      if (now < next) return;
      if (kink) { if (!kink.dataset.seen) { kink.dataset.seen = '1'; next = now + 420; } else { fire(kink, 'pointerdown', ...middle(kink)); next = now + 200; } return; }
      // Looks at the dial about five times a second and corrects what it sees.
      next = now + 190;
      const flow = Number(game.dataset.flow), target = Number(game.dataset.target);
      const off = target - flow, small = target < 40;
      if (Math.abs(off) < (small ? .7 : 2)) { pull = 0; if (down) { fire(wheel, 'pointerup', 0, y); down = false; } return; }
      if (!down) { y = middle(wheel)[1]; fire(wheel, 'pointerdown', 0, y); down = true; }
      pull = Math.max(-60, Math.min(60, off * (small ? 1.7 : .75)));
    };
  }

  function beat() {
    let answered = 0;
    let marked = -1;
    let spam = 0;
    const jitter = () => skill === 'good' ? (Math.random() - .5) * .07 : (Math.random() - .5) * .3;
    let aim = jitter();
    let round = 0;
    return now => {
      const game = at('.beat-game'), step = game.dataset.step;
      if (Number(game.dataset.round) !== round) { round = Number(game.dataset.round); marked = -1; }
      if (step === 'answer') {
        if (!answered) answered = now + 650;
        if (now < answered) return;
        answered = 0;
        const say = skill === 'good' ? game.dataset.regular === 'true' : Math.random() < .5;
        at(`[data-answer="${say ? 'regular' : 'irregular'}"]`).click();
        return;
      }
      if (step === 'reveal') { at('.beat-reveal .mini-go')?.click(); return; }
      if (skill === 'lazy') return;
      if (relaxed) {
        if (now < spam) return;
        spam = now + 220;
        const canvas = at('.beat-screen canvas').getBoundingClientRect();
        const peak = Number(game.dataset.nextPeak);
        if (Number.isFinite(peak)) fire(game, 'pointerdown', canvas.left + peak / Number(game.dataset.end) * canvas.width, canvas.top + canvas.height / 2);
        return;
      }
      if (skill === 'spam') { if (now > spam) { spam = now + 140; fire(game, 'pointerdown', 10, 10); } return; }
      const t = Number(game.dataset.clock);
      const peak = Number(game.dataset.nextPeak);
      if (Number.isFinite(peak) && peak !== marked && t >= peak + aim) { marked = peak; aim = jitter(); fire(game, 'pointerdown', ...middle(at('.beat-heart'))); }
    };
  }

  function triage() {
    let ready = 0;
    let turn = '';
    return now => {
      const game = at('.triage-game'), due = game.dataset.due;
      if (!due) { ready = 0; return; }
      const key = game.dataset.turn + game.dataset.dueCard;
      if (key !== turn || !ready) { turn = key; ready = now + (skill === 'lazy' ? 1e9 : skill === 'spam' ? 260 : 700 + Math.random() * 350); }
      if (now < ready) return;
      ready = 0;
      if (game.dataset.kind === 'sort') {
        const letter = skill === 'spam' ? 'ABC'[Math.floor(Math.random() * 3)] : due;
        const card = at('.triage-card'), [x, y] = middle(card);
        const [dx, dy] = { A: [-90, 30], B: [4, 110], C: [90, 30] }[letter];
        fire(card, 'pointerdown', x, y);
        fire(card, 'pointermove', x + dx / 2, y + dy / 2);
        fire(card, 'pointermove', x + dx, y + dy);
        fire(card, 'pointerup', x + dx, y + dy);
        return;
      }
      const cards = [...document.querySelectorAll('.triage-card')];
      (skill === 'spam' ? cards[Math.floor(Math.random() * cards.length)] : at(`[data-card="${game.dataset.dueCard}"]`)).click();
    };
  }

  const act = { drip, beat, triage }[id]();
  const tick = now => { if (playing()) act(now); if (at('.mini-stage')) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
