import { useEffect, useRef } from 'react';
import { rgba } from './introShared.js';

// The "how would you like to enter?" choice at the end of the intro.
// Clicking "with sound" is the user gesture browsers need before audio can
// play, so the violin can sound the open A and then play her name.
export default function IntroGate({ visible, tint, onChoose, style }) {
  const soundRef = useRef(null);

  useEffect(() => {
    if (!visible) return;
    // Focus the primary choice so Enter / Space work, without scrolling.
    const id = setTimeout(() => {
      try { soundRef.current?.focus({ preventScroll: true }); } catch { /* old browsers */ }
    }, 450);
    return () => clearTimeout(id);
  }, [visible]);

  return (
    <div
      className={`intro-gate${visible ? ' visible' : ''}`}
      role="group"
      aria-label="Enter the portfolio"
      aria-hidden={!visible}
      style={{
        '--ig-primary': tint.primary,
        '--ig-accent': tint.accent,
        '--ig-soft': tint.soft,
        '--ig-glow': rgba(tint.primary, 0.35),
        '--ig-edge': rgba(tint.primary, 0.55),
        '--ig-fill': rgba(tint.primary, 0.12),
        ...style,
      }}
    >
      <div className="intro-gate-row">
        <button
          ref={soundRef}
          type="button"
          className="intro-gate-btn primary"
          tabIndex={visible ? 0 : -1}
          onClick={() => onChoose(true, false)}
        >
          <span className="intro-gate-icon" aria-hidden="true">♪</span>
          enter with sound
        </button>
        <button
          type="button"
          className="intro-gate-btn"
          tabIndex={visible ? 0 : -1}
          onClick={() => onChoose(false, false)}
        >
          enter quietly
        </button>
      </div>
      <div className="intro-gate-hint" aria-hidden="true">
        <span><kbd>enter</kbd> sound</span>
        <span className="intro-gate-dot">·</span>
        <span>wait, <kbd>esc</kbd>, or scroll · quiet</span>
      </div>
    </div>
  );
}
