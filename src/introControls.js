import { useEffect, useRef } from 'react';

// Shared timeline + input handling for both intros.
//
// The intro runs on a *virtual* timeline `vt`, so it can be fast-forwarded
// (scroll, click, Enter) without the choreography skipping frames, and it can
// hold on the "enter" gate while the ambient motion keeps breathing.
//
//   vt  — choreography time. Runs 1×, FF× while fast-forwarding, and stops at
//         `gateAt` until the visitor chooses how to enter.
//   ta  — ambient time for shimmer, sway and twinkle. Never stops.
//   exit.t — seconds into the hand-off, once a choice is made.

const FF_SPEED = 6;        // fast-forward rate up to the name reveal
const FF_NAME_SPEED = 2.5; // gentler through the name, so it still reads as writing
const EXIT_SPRINT = 12;    // if someone skips early, sprint the choreography home
const QUIET_ENTER_MS = 4000; // no press at the gate → enter quietly

export function createIntroClock({ nameAt, gateAt, startAt = 0, short = false }) {
  const s = {
    vt: startAt,
    ta: startAt,
    ff: short,
    short,
    atGate: false,
    gateAt,
    nameAt,
    exit: null, // { t, speed, sound, quick }
  };
  return {
    s,
    fastForward() { if (!s.exit) s.ff = true; },
    beginExit({ sound = false, quick = false } = {}) {
      if (s.exit) return false;
      // Returning visitors' short cut leaves fastest; a skip is quick; a
      // considered choice at the gate gets the full, unhurried hand-off.
      s.exit = { t: 0, speed: s.short ? 2.2 : quick ? 1.7 : 1, sound, quick };
      return true;
    },
    // Advance by real seconds. Clamped so a stalled tab does not jump ahead.
    tick(dtReal) {
      const dt = Math.min(0.1, Math.max(0, dtReal || 0));
      let speed = 1;
      if (s.exit) speed = s.vt < gateAt ? EXIT_SPRINT : 1;
      else if (s.ff) speed = s.vt < nameAt ? FF_SPEED : FF_NAME_SPEED;
      s.ta += dt * Math.min(speed, 2);
      if (s.vt < gateAt) s.vt = Math.min(gateAt, s.vt + dt * speed);
      s.atGate = s.vt >= gateAt;
      if (s.exit) s.exit.t += dt * s.exit.speed;
      return dt;
    },
  };
}

/**
 * Keyboard, wheel, touch and click handling shared by both intros.
 *
 * Before the gate, any of them fast-forwards; Escape skips straight to the
 * site. At the gate, Enter = enter with sound, Escape or a fresh scroll /
 * swipe = enter quietly. Trackpad momentum from fast-forwarding is ignored,
 * so nobody gets pushed past the gate by their own scroll. If the gate sits
 * for 4 seconds with no choice, the site enters quietly on its own.
 */
export function useIntroControls({ clock, gateVisibleRef, stageRef, choose }) {
  const chooseRef = useRef(choose);
  useEffect(() => { chooseRef.current = choose; }, [choose]);

  useEffect(() => {
    let lastWheel = 0;
    let gateSince = 0;
    let touchY = null;

    const atGate = () => {
      const visible = !!gateVisibleRef.current;
      if (visible && !gateSince) gateSince = performance.now();
      if (!visible) gateSince = 0;
      return visible;
    };
    const gateSettled = () => atGate() && performance.now() - gateSince > 1200;
    const exiting = () => !!clock.s.exit;
    const ff = () => clock.fastForward();

    const onKey = (e) => {
      if (exiting()) return;
      const inGateButton = e.target && e.target.closest && e.target.closest('.intro-gate');
      if (e.key === 'Escape') {
        e.preventDefault();
        chooseRef.current(false, !atGate());
      } else if (e.key === 'Enter') {
        if (inGateButton) return; // the focused button handles its own Enter
        e.preventDefault();
        if (atGate()) chooseRef.current(true, false);
        else ff();
      } else if ([' ', 'ArrowDown', 'ArrowRight', 'PageDown'].includes(e.key)) {
        if (inGateButton && e.key === ' ') return;
        e.preventDefault();
        if (!atGate()) ff();
      }
    };
    const onWheel = (e) => {
      if (exiting()) return;
      const now = performance.now();
      const freshGesture = now - lastWheel > 350;
      lastWheel = now;
      if (!atGate()) { ff(); return; }
      if (gateSettled() && freshGesture && e.deltaY > 0) chooseRef.current(false, false);
    };
    const onTouchStart = (e) => {
      if (exiting()) return;
      touchY = e.touches && e.touches[0] ? e.touches[0].clientY : null;
      if (!atGate() && !(e.target.closest && e.target.closest('button'))) ff();
    };
    const onTouchMove = (e) => {
      if (exiting() || touchY == null || !e.touches || !e.touches[0]) return;
      const dy = e.touches[0].clientY - touchY;
      // A swipe up means they want the page. Leave quietly instead of holding the film.
      if (dy < -48) { touchY = null; chooseRef.current(false, true); }
    };
    const onPointerDown = (e) => {
      if (exiting() || e.pointerType === 'touch') return;
      if (e.target.closest && e.target.closest('button')) return;
      if (!atGate()) ff();
    };

    const stage = stageRef.current;
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    if (stage) stage.addEventListener('pointerdown', onPointerDown);

    // The choice can sit on screen after the film. With no press, go in quiet.
    let quietTimer = 0;
    let quietArmed = false;
    const armQuiet = () => {
      if (quietArmed || clock.s.exit || !gateVisibleRef.current) return;
      quietArmed = true;
      quietTimer = window.setTimeout(() => {
        if (gateVisibleRef.current && !clock.s.exit) chooseRef.current(false, false);
      }, QUIET_ENTER_MS);
    };
    const quietWatch = window.setInterval(armQuiet, 200);

    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      if (stage) stage.removeEventListener('pointerdown', onPointerDown);
      clearInterval(quietWatch);
      clearTimeout(quietTimer);
    };
  }, [clock, gateVisibleRef, stageRef]);
}
