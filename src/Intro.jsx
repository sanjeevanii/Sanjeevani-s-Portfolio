import React, { useState, useEffect, useRef } from 'react';

export default function Intro({ onComplete }) {
  const [phase, setPhase] = useState('idle'); // idle → open → gone
  const triggeredRef = useRef(false);

  useEffect(() => {
    const trigger = () => {
      if (triggeredRef.current) return;
      triggeredRef.current = true;
      setPhase('open');
      setTimeout(() => {
        setPhase('gone');
        if (onComplete) onComplete();
      }, 1600);
    };

    window.addEventListener('wheel', trigger, { passive: true });
    window.addEventListener('touchstart', trigger, { passive: true });
    window.addEventListener('click', trigger);
    window.addEventListener('keydown', trigger);

    return () => {
      window.removeEventListener('wheel', trigger);
      window.removeEventListener('touchstart', trigger);
      window.removeEventListener('click', trigger);
      window.removeEventListener('keydown', trigger);
    };
  }, []); // run once on mount only

  if (phase === 'gone') return null;

  return (
    <div
      className={`intro-container${phase === 'open' ? ' open' : ''}`}
      onClick={() => {
        if (!triggeredRef.current) {
          triggeredRef.current = true;
          setPhase('open');
          setTimeout(() => {
            setPhase('gone');
            if (onComplete) onComplete();
          }, 1600);
        }
      }}
    >
      <div className="intro-content">
        {/* mini musical staff */}
        <div className="stave" aria-hidden="true">
          <svg width="280" height="28" viewBox="0 0 280 28">
            {[4, 10, 16, 22, 28].map(y => (
              <line key={y} x1="0" y1={y} x2="280" y2={y} strokeWidth="0.7" />
            ))}
          </svg>
        </div>
        <h2 className="display md">Scroll to Resonate</h2>
        <div className="rings">
          <div className="ring r1"></div>
          <div className="ring r2"></div>
          <div className="ring r3"></div>
        </div>
        <p className="intro-hint lab dim">click · scroll · press any key</p>
      </div>
      <div className="intro-hole"></div>
    </div>
  );
}
