import { useEffect, useState } from 'react';

// Generic modal shell for the live "try the model" demos.
// Lock body scroll while open, close on Escape or backdrop click.
export default function DemoModal({ open, title, subtitle, onClose, children }) {
  const [shouldRender, setShouldRender] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    if (open) {
      setShouldRender(true);
      setIsExiting(false);
    } else if (shouldRender) {
      setIsExiting(true);
      const timer = setTimeout(() => {
        setShouldRender(false);
        setIsExiting(false);
      }, 400); // match CSS transition time
      return () => clearTimeout(timer);
    }
  }, [open, shouldRender]);

  useEffect(() => {
    if (!shouldRender) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [shouldRender, onClose]);

  if (!shouldRender) return null;

  return (
    <div className={`demo-modal ${isExiting ? 'modal-exit' : 'modal-enter glitch-transition-enter'}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="demo-modal-backdrop" onClick={onClose} />
      <div className="demo-modal-panel">
        <header className="demo-modal-head">
          <div>
            <div className="demo-modal-eyebrow lab">live · in-browser</div>
            <h3 className="display md demo-modal-title">{title}</h3>
            {subtitle && <p className="demo-modal-sub">{subtitle}</p>}
          </div>
          <button className="demo-modal-close" onClick={onClose} aria-label="Close demo">
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="demo-modal-body">
          {children}
        </div>
      </div>
    </div>
  );
}
