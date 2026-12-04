import React, { useEffect, useRef } from 'react';

export default function CursorTrail() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    
    let w = window.innerWidth;
    let h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;

    const onResize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
    };
    window.addEventListener('resize', onResize);

    // Particle pool
    const particles = [];
    const MAX_PARTICLES = 40;

    let pointerX = w / 2;
    let pointerY = h / 2;
    let prevX = pointerX;
    let prevY = pointerY;
    let isActive = false;
    let rafId = null;

    const onMove = (e) => {
      prevX = pointerX;
      prevY = pointerY;
      pointerX = e.clientX;
      pointerY = e.clientY;
      
      const dist = Math.hypot(pointerX - prevX, pointerY - prevY);
      const count = Math.min(Math.floor(dist / 4), 3); // spawn based on distance

      for (let i = 0; i < count; i++) {
        if (particles.length >= MAX_PARTICLES) particles.shift();
        
        // Interpolate position
        const t = count === 1 ? 1 : i / (count - 1);
        const x = prevX + (pointerX - prevX) * t;
        const y = prevY + (pointerY - prevY) * t;

        particles.push({
          x: x + (Math.random() - 0.5) * 6,
          y: y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 0.5,
          vy: Math.random() * -1.5, // float upwards
          life: 1.0,
          size: Math.random() * 2 + 1,
        });
      }

      if (!isActive) {
        isActive = true;
        render();
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });

    const render = () => {
      ctx.clearRect(0, 0, w, h);
      
      let stillAlive = false;

      ctx.globalCompositeOperation = 'lighter';

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= 0.025; // fade out speed
        
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        stillAlive = true;

        p.x += p.vx;
        p.y += p.vy;

        // Custom cyber-blue color matching the theme
        ctx.fillStyle = `rgba(125, 211, 252, ${p.life * 0.4})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.life + 0.5), 0, Math.PI * 2);
        ctx.fill();
        
        // Add a tiny bright core
        ctx.fillStyle = `rgba(255, 255, 255, ${p.life * 0.8})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (stillAlive) {
        rafId = requestAnimationFrame(render);
      } else {
        isActive = false; // Pause rendering to save battery
      }
    };

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 9998,
      }}
    />
  );
}
