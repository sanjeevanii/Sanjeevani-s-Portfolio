import React, { useEffect, useRef } from 'react';

export default function CanvasStarWars() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let reqId;
    let lastTime = performance.now();

    let W = canvas.width = canvas.parentElement.clientWidth;
    let H = canvas.height = 320; 
    
    const stars = Array.from({ length: 250 }, () => ({
      x: Math.random() * W, y: Math.random() * H, z: Math.random() * 3 + 1
    }));

    let ships = [];
    let lasers = [];
    let particles = [];
    let seismicCharges = []; // For Boba Fett's Seismic Charge
    let t = 0; 
    const LOOP_DUR = 30000; 
    let hyperspaceFlash = 0;
    let screenShake = 0;
    let silenceFlash = 0; // For seismic charge silence visual

    class Ship {
      constructor(id, type, radius) {
        this.id = id; this.type = type; this.r = radius;
        this.x = -200; this.y = -200; this.vx = 0; this.vy = 0;
        this.rot = 0; this.dead = false; this.spin = 0; this.roll = 0;
        this.scale = 1; this.stretch = 1;
      }

      draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rot);
        ctx.scale(this.scale * this.stretch, this.scale);
        if (this.roll !== 0) ctx.scale(1, Math.abs(Math.cos(this.roll)));

        if (this.type === 'xwing') {
          ctx.fillStyle = '#d0d0d0';
          ctx.beginPath(); ctx.moveTo(14,0); ctx.lineTo(-14,-2); ctx.lineTo(-14,2); ctx.fill();
          ctx.beginPath(); ctx.moveTo(2,-2); ctx.lineTo(-8,-12); ctx.lineTo(-12,-12); ctx.lineTo(-6,-2); ctx.fill();
          ctx.beginPath(); ctx.moveTo(2,2); ctx.lineTo(-8,12); ctx.lineTo(-12,12); ctx.lineTo(-6,2); ctx.fill();
          ctx.fillStyle = '#222'; ctx.fillRect(-2, -1, 6, 2);
          ctx.fillStyle = '#d33'; ctx.fillRect(4, -1, 4, 2);
          ctx.fillStyle = '#aaf'; ctx.shadowBlur = 8; ctx.shadowColor = '#aaf';
          ctx.beginPath(); ctx.arc(-14, -4, 2, 0, 7); ctx.arc(-14, 4, 2, 0, 7); ctx.fill();
        } 
        else if (this.type === 'ywing') {
          ctx.fillStyle = '#eee';
          ctx.beginPath(); ctx.arc(10, 0, 4, 0, 7); ctx.fill();
          ctx.fillRect(0, -1, 10, 2); ctx.fillRect(-6, -8, 4, 16);
          ctx.fillStyle = '#aaa';
          ctx.beginPath(); ctx.arc(-12, -8, 3, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.arc(-12, 8, 3, 0, 7); ctx.fill();
          ctx.fillRect(-12, -9, 10, 2); ctx.fillRect(-12, 7, 10, 2);
          ctx.fillStyle = '#fa4'; ctx.shadowBlur = 8; ctx.shadowColor = '#fa4';
          ctx.beginPath(); ctx.arc(-15, -8, 2, 0, 7); ctx.arc(-15, 8, 2, 0, 7); ctx.fill();
        }
        else if (this.type === 'tie') {
          ctx.fillStyle = '#666'; ctx.beginPath(); ctx.arc(0,0, 4, 0, 7); ctx.fill();
          ctx.fillStyle = '#888'; ctx.fillRect(-2, -12, 4, 24);
          ctx.fillStyle = '#222'; ctx.fillRect(-1, -11, 2, 22);
          ctx.fillStyle = '#f44'; ctx.shadowBlur = 6; ctx.shadowColor = '#f44';
          ctx.beginPath(); ctx.arc(-4, 0, 1.5, 0, 7); ctx.fill();
        }
        else if (this.type === 'falcon') {
          ctx.fillStyle = '#d0d0d0';
          ctx.beginPath(); ctx.arc(0,0, 16, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.moveTo(10, -6); ctx.lineTo(24, -4); ctx.lineTo(24, 4); ctx.lineTo(10, 6); ctx.fill();
          ctx.beginPath(); ctx.arc(6, 14, 4, 0, 7); ctx.fill();
          ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(-4, 0, 4, 0, 7); ctx.fill();
          ctx.fillStyle = '#4cf'; ctx.shadowBlur = 12; ctx.shadowColor = '#4cf';
          ctx.fillRect(-18, -6, 2, 12);
        }
        else if (this.type === 'slave1') {
          ctx.fillStyle = '#7b8c7c'; // greenish grey
          ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(-8, -12); ctx.lineTo(2, -10); ctx.lineTo(2, 10); ctx.fill();
          ctx.fillStyle = '#999';
          ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(16, -3); ctx.lineTo(16, 3); ctx.lineTo(2, 6); ctx.fill();
          ctx.fillStyle = '#111';
          ctx.beginPath(); ctx.moveTo(6, -1.5); ctx.lineTo(13, -1.5); ctx.lineTo(13, 1.5); ctx.lineTo(6, 1.5); ctx.fill();
          ctx.fillStyle = '#555'; ctx.fillRect(-10, 8, 4, 1); ctx.fillRect(-10, -9, 4, 1);
          ctx.fillStyle = '#fa4'; ctx.shadowBlur = 10; ctx.shadowColor = '#fa4';
          ctx.fillRect(-10, -5, 2, 10);
        }
        else if (this.type === 'destroyer') {
          ctx.fillStyle = '#555'; ctx.beginPath(); ctx.moveTo(90, 0); ctx.lineTo(-90, -40); ctx.lineTo(-90, 40); ctx.fill();
          ctx.fillStyle = '#444'; ctx.fillRect(-80, -10, 20, 20); 
          ctx.fillStyle = '#fff';
          for(let i=0; i<15; i++) {
             let lx = -80 + (i*10); let ly = Math.sin(i*2) * ((lx+90)/180)*30;
             ctx.fillRect(lx, ly, 1, 1);
          }
        }
        
        ctx.restore();
      }
    }

    function initScene() {
      t = 0; screenShake = 0; silenceFlash = 0;
      ships = [
        new Ship('x1', 'xwing', 14), new Ship('x2', 'xwing', 14), new Ship('x3', 'xwing', 14),
        new Ship('y1', 'ywing', 14),
        new Ship('t1', 'tie', 12), new Ship('t2', 'tie', 12), new Ship('t3', 'tie', 12),
        new Ship('t4', 'tie', 12), new Ship('t5', 'tie', 12),
        new Ship('f1', 'falcon', 24),
        new Ship('s1', 'slave1', 18), // Boba Fett!
        new Ship('sd', 'destroyer', 90)
      ];
      lasers = []; particles = []; seismicCharges = []; hyperspaceFlash = 0;
    }

    function fireLaser(ship, color, thick = false, customSpeed = null, angleOffset = 0) {
      let speed = customSpeed || (thick ? 300 : 800);
      let angle = ship.rot + angleOffset; let dx = Math.cos(angle); let dy = Math.sin(angle);
      let offset = ship.r + 5;
      if(ship.type === 'destroyer') offset = -40; 
      lasers.push({ x: ship.x + dx*offset, y: ship.y + dy*offset, vx: dx * speed, vy: dy * speed, color: color, thick: thick, life: 2.5 });
    }

    function spawnExplosion(x, y, scale=1) {
      for(let i=0; i<15 * scale; i++) {
        let angle = Math.random() * Math.PI * 2; let speed = (50 + Math.random() * 150) * scale;
        particles.push({
          x: x, y: y, vx: Math.cos(angle)*speed, vy: Math.sin(angle)*speed,
          life: 0.4 + Math.random()*0.3, color: Math.random() > 0.4 ? '#f84' : '#ff2'
        });
      }
    }

    initScene();

    function update(dt) {
      t += dt; if (t >= LOOP_DUR) initScene();
      const sec = t / 1000;

      stars.forEach(s => { s.x -= (10 / s.z) * (dt/1000); if (s.x < 0) s.x += W; });

      const [x1, x2, x3, y1, t1, t2, t3, t4, t5, f1, s1, sd] = ships;

      // Dogfight (0-14s)
      if (sec < 14) {
        x1.x = sec * 90; x1.y = 120 + Math.sin(sec*2)*30; x1.rot = Math.cos(sec*2)*0.1;
        x2.x = sec * 90 - 50; x2.y = 160 + Math.sin(sec*2+1)*30; x2.rot = Math.cos(sec*2+1)*0.1;
        x3.x = sec * 90 - 30; x3.y = 80 + Math.sin(sec*2+2)*20; x3.rot = Math.cos(sec*2+2)*0.1;

        if(!t1.dead) { t1.x = sec * 95 - 120; t1.y = 110 + Math.sin(sec*3)*40; t1.rot = Math.cos(sec*3)*0.15; }
        if(!t2.dead) { t2.x = sec * 92 - 160; t2.y = 150 + Math.sin(sec*3+1)*40; t2.rot = Math.cos(sec*3+1)*0.15; }
        if(!t3.dead) { t3.x = sec * 90 - 140; t3.y = 190 + Math.sin(sec*3+2)*40; t3.rot = Math.cos(sec*3+2)*0.15; }
        if(!t4.dead) { t4.x = sec * 93 - 180; t4.y = 70 + Math.sin(sec*2.5)*40; t4.rot = Math.cos(sec*2.5)*0.15; }
      } else if (sec < 23.5) {
        [x1, x2, x3, t3, t4].forEach(s => { if(!s.dead) s.x += 150 * (dt/1000); });
      }

      // Y-Wing
      if (sec > 6 && sec < 15) {
        y1.x = W - (sec - 6) * 150; y1.y = 40; y1.rot = Math.PI;
        if (sec > 8 && sec < 11 && Math.random() < 0.05) particles.push({ x: y1.x, y: y1.y, vx: y1.vx, vy: 100, life: 2, color: '#4af', bomb: true });
      } else if (sec >= 15) { y1.x -= 150 * (dt/1000); }

      // Slave I & Seismic Charge (13s - 18s)
      if (sec > 13 && sec < 18) {
         s1.x = W - (sec - 13) * 220; s1.y = 60 + (sec - 13) * 30; s1.rot = Math.PI - 0.1;
         if (sec > 15.0 && sec < 15.1 && seismicCharges.length === 0) {
            seismicCharges.push({x: s1.x, y: s1.y, life: 0, state: 'dropping'});
         }
      }

      seismicCharges.forEach(c => {
         c.life += dt / 1000;
         if (c.state === 'dropping') {
            c.y += 30 * (dt / 1000); // Drifts down
            if (c.life > 1.8) { 
               c.state = 'exploding'; c.life = 0; 
               silenceFlash = 1.0; // The iconic visual pause
               screenShake = 10;
            }
         } else if (c.state === 'exploding') {
            let radius = c.life * 800; 
            ships.forEach(s => {
               if (!s.dead && s.type === 'tie' && Math.hypot(s.x - c.x, s.y - c.y) < radius) {
                  s.dead = true; s.vx = -150; s.vy = -100; spawnExplosion(s.x, s.y, 3);
               }
            });
            if (c.life > 0.8) c.state = 'done';
         }
      });
      seismicCharges = seismicCharges.filter(c => c.state !== 'done');

      // Star Destroyer
      sd.x = W + 150 - sec * 8; sd.y = -10 + sec * 2.5; sd.rot = -0.05;

      // Falcon Loop
      if (sec > 14 && sec < 23.5) {
        if (f1.x < -100) { f1.x = -20; f1.y = 240; hyperspaceFlash = 1.0; }
        let localT = sec - 14; 
        if (localT < 3) {
           f1.x += 300 * (dt/1000); f1.y -= 20 * (dt/1000); f1.rot = -0.1;
        } else if (localT < 6) {
           let loopT = (localT - 3) / 3; let angle = loopT * Math.PI * 2;
           f1.x += 100 * (dt/1000) + Math.sin(angle)*3; f1.y -= Math.cos(angle)*6; f1.rot = angle - 0.1;
        } else {
           f1.x += 250 * (dt/1000); f1.y -= 10 * (dt/1000); f1.rot = -0.05;
        }
        if (localT > 6 && localT < 8) f1.roll += dt * 0.015; else f1.roll = 0;
      }

      // TIE 5 chases Falcon
      if (sec > 14.5 && sec < 23.5 && !t5.dead) { t5.x = f1.x - 120; t5.y = f1.y + 10; t5.rot = f1.rot; }

      // Hyperspace Escape
      if (sec >= 23.5) {
         [x1, x2, x3, f1].forEach(s => {
            if(!s.dead && s.x > -50 && s.x < W + 100) { s.stretch += dt * 0.02; s.x += 3000 * (dt/1000) * (s.stretch - 0.5); }
         });
      }

      // Lasers Logic
      if (sec > 4 && sec < 14) {
        if (Math.random() < 0.03) fireLaser(x1, '#f22');
        if (Math.random() < 0.03) fireLaser(x2, '#f22');
        if (Math.random() < 0.03) fireLaser(t2, '#2f2');
        if (Math.random() < 0.03) fireLaser(t3, '#2f2');
        if (Math.random() < 0.02) fireLaser(t4, '#2f2');
      }
      if (sec > 15 && sec < 19 && !t5.dead) {
         if (Math.random() < 0.05) fireLaser(t5, '#2f2');
         if (sec > 18.5 && Math.random() < 0.2) fireLaser(f1, '#f22', false, 800, Math.PI); 
      }
      if (sec > 20 && sec < 23.5) {
         if (Math.random() < 0.1) fireLaser(sd, '#2f2', false, 500, Math.PI - 0.2 + Math.random()*0.4);
      }
      if (sec > 22 && sec < 22.1 && lasers.filter(l => l.thick).length === 0) {
        fireLaser(sd, '#f44', true, 600, Math.PI - 0.1);
      }

      if (screenShake > 0) screenShake -= dt * 0.02;
      if (screenShake < 0) screenShake = 0;
      if (silenceFlash > 0) silenceFlash -= dt * 0.005;

      // Death Star Superlaser fires
      if (sec >= 26.0 && sec < 26.1 && screenShake === 0) screenShake = 15; 

      // Collisions
      lasers.forEach(l => {
        ships.forEach(s => {
          if (s.dead || s.type === 'destroyer' || s.type === 'slave1' || s.x < -50 || s.x > W + 50) return;
          if ((s.type === 'xwing' || s.type === 'ywing' || s.type === 'falcon') && l.color === '#f22') return;
          if (s.type === 'tie' && l.color === '#2f2') return;
          if (Math.hypot(s.x - l.x, s.y - l.y) < s.r + 5) {
            spawnExplosion(l.x, l.y); l.life = 0; 
            if (s.id === 't1' && sec > 8) { s.dead = true; s.vx = 60; s.vy = 150; }
            if (s.id === 't2' && sec > 12) { s.dead = true; s.vx = 40; s.vy = 200; spawnExplosion(s.x, s.y, 2); }
            if (s.id === 't5' && sec > 18.5) { s.dead = true; s.vx = -50; s.vy = 100; spawnExplosion(s.x, s.y, 2); }
          }
        });
      });

      ships.filter(s => s.dead).forEach(s => {
        s.x += s.vx * (dt/1000); s.y += s.vy * (dt/1000); s.spin += dt * 0.005; s.rot = s.spin;
        if (Math.random() < 0.6) particles.push({ x: s.x, y: s.y, vx: -30 + Math.random()*10, vy: -10 + Math.random()*20, life: 1.2, color: Math.random() > 0.5 ? '#666' : '#fa4' });
      });

      lasers.forEach(l => { l.x += l.vx * (dt/1000); l.y += l.vy * (dt/1000); l.life -= dt/1000; });
      lasers = lasers.filter(l => l.life > 0);
      particles.forEach(p => {
        p.x += p.vx * (dt/1000); p.y += p.vy * (dt/1000);
        if (p.bomb) { p.vy += 100 * (dt/1000); if(p.y > H + 20) p.life = 0; } else p.life -= dt/1000;
      });
      particles = particles.filter(p => p.life > 0);
      
      if (hyperspaceFlash > 0) hyperspaceFlash -= dt/500;
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      
      ctx.save();
      if (screenShake > 0) ctx.translate((Math.random()-0.5)*screenShake, (Math.random()-0.5)*screenShake);

      stars.forEach(s => { ctx.fillStyle = `rgba(255,255,255,${1 / s.z})`; ctx.fillRect(s.x, s.y, s.z > 2 ? 1 : 2, s.z > 2 ? 1 : 2); });

      ctx.fillStyle = 'rgba(200, 120, 40, 0.08)'; ctx.beginPath(); ctx.arc(40, 20, 90, 0, Math.PI*2); ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'; ctx.beginPath(); ctx.arc(W - 40, H/2, 140, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)'; ctx.lineWidth = 4;
      let dishX = W - 100; let dishY = H/2 - 40;
      ctx.beginPath(); ctx.arc(dishX, dishY, 24, 0, Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(W - 200, H/2); ctx.lineTo(W, H/2); ctx.stroke();

      const sec = t / 1000;
      let dsPower = 0; let dsFired = false;
      if (sec > 24.0 && sec < 26.0) dsPower = (sec - 24.0) / 2.0; 
      else if (sec >= 26.0 && sec < 27.5) dsFired = true;

      if (dsPower > 0 || dsFired) {
         if (dsPower > 0 && !dsFired) {
            ctx.strokeStyle = `rgba(50, 255, 50, ${dsPower})`; ctx.lineWidth = 1; ctx.beginPath();
            for(let i=0; i<8; i++) {
               let ang = (i/8) * Math.PI * 2 + t*0.005;
               ctx.moveTo(dishX + Math.cos(ang)*24, dishY + Math.sin(ang)*24); ctx.lineTo(dishX, dishY);
            }
            ctx.stroke();
            ctx.fillStyle = `rgba(50, 255, 50, ${dsPower})`; ctx.shadowBlur = 20; ctx.shadowColor = '#2f2';
            ctx.beginPath(); ctx.arc(dishX, dishY, 4 + dsPower*6, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
         }
         if (dsFired) {
            let fireT = sec - 26.0; let alpha = Math.max(0, 1 - (fireT / 1.5));
            ctx.fillStyle = `rgba(50, 255, 50, ${alpha})`; ctx.shadowBlur = 40; ctx.shadowColor = '#2f2';
            ctx.fillRect(0, dishY - 12, dishX, 24); ctx.fillStyle = '#fff'; ctx.fillRect(0, dishY - 4, dishX, 8); ctx.shadowBlur = 0;
         }
      }

      const sd = ships.find(s=>s.id==='sd');
      if (sd && !dsFired && dsPower === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.015)'; ctx.beginPath();
        ctx.moveTo(sd.x - 90, sd.y); ctx.lineTo(sd.x - 500, sd.y - 120); ctx.lineTo(sd.x - 500, sd.y + 120); ctx.fill();
      }

      ships.forEach(s => s.draw(ctx));

      // Seismic Charges
      seismicCharges.forEach(c => {
         if (c.state === 'dropping') {
            ctx.fillStyle = (Math.floor(c.life * 10) % 2 === 0) ? '#4af' : '#fff';
            ctx.shadowBlur = 10; ctx.shadowColor = '#4af';
            ctx.beginPath(); ctx.arc(c.x, c.y, 3, 0, Math.PI*2); ctx.fill(); ctx.shadowBlur = 0;
         } else if (c.state === 'exploding') {
            let radius = Math.max(0.1, c.life * 800); 
            ctx.beginPath(); ctx.ellipse(c.x, c.y, radius, Math.max(0.1, radius * 0.15), 0, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(100, 200, 255, ${Math.max(0, 1 - c.life)})`; ctx.lineWidth = 6;
            ctx.shadowBlur = 20; ctx.shadowColor = '#4af'; ctx.stroke();
            
            let innerRadius = Math.max(0.1, radius - 6);
            ctx.beginPath(); ctx.ellipse(c.x, c.y, innerRadius, Math.max(0.1, innerRadius * 0.15), 0, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0, 1 - c.life)})`; ctx.lineWidth = 2; ctx.stroke();
            ctx.shadowBlur = 0;
         }
      });

      lasers.forEach(l => {
        ctx.fillStyle = l.color; ctx.shadowBlur = l.thick ? 15 : 8; ctx.shadowColor = l.color;
        ctx.fillRect(l.x, l.y, l.thick ? 60 : 16, l.thick ? 8 : 2); ctx.shadowBlur = 0;
      });

      particles.forEach(p => {
        ctx.fillStyle = p.color; ctx.globalAlpha = Math.max(0, p.life);
        if (p.bomb) { ctx.shadowBlur = 10; ctx.shadowColor = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI*2); ctx.fill(); ctx.shadowBlur = 0; } 
        else ctx.fillRect(p.x, p.y, 3, 3);
        ctx.globalAlpha = 1.0;
      });

      if (hyperspaceFlash > 0) { ctx.fillStyle = `rgba(255,255,255,${hyperspaceFlash})`; ctx.fillRect(0, 0, W, H); }

      // The silent flash
      if (silenceFlash > 0) { ctx.fillStyle = `rgba(200,220,255,${silenceFlash})`; ctx.fillRect(0, 0, W, H); }

      if (sec > 27) {
        ctx.fillStyle = `rgba(201, 162, 39, ${Math.min(1, (sec - 27) * 0.8)})`;
        ctx.font = '14px "Space Mono", monospace'; ctx.textAlign = 'center'; ctx.letterSpacing = '2px';
        ctx.fillText("THE FORCE IS STRONG WITH THIS ONE...", W/2, H/2);
      }

      ctx.restore();
    }

    let onScreen = false;
    function loop(time) {
      if (!onScreen || document.visibilityState === 'hidden') { reqId = 0; return; }
      let dt = time - lastTime; if (dt > 50) dt = 50; lastTime = time;
      update(dt); draw(); reqId = requestAnimationFrame(loop);
    }
    const kick = () => {
      if (!reqId && onScreen && document.visibilityState !== 'hidden') {
        lastTime = performance.now();
        reqId = requestAnimationFrame(loop);
      }
    };
    const battleIo = new IntersectionObserver((entries) => {
      const next = entries.some((e) => e.isIntersecting);
      if (next === onScreen) return;
      onScreen = next;
      if (onScreen) kick();
      else if (reqId) { cancelAnimationFrame(reqId); reqId = 0; }
    }, { rootMargin: '180px 0px', threshold: 0 });
    if (canvas.parentElement) battleIo.observe(canvas.parentElement);
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        if (reqId) cancelAnimationFrame(reqId);
        reqId = 0;
      } else kick();
    };
    document.addEventListener('visibilitychange', onVis);

    const handleResize = () => { W = canvas.width = canvas.parentElement.clientWidth; };
    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(reqId);
      battleIo.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <section id="battle" className="sw-canvas-container" aria-hidden="true" style={{
      width: '100%', height: '320px', position: 'absolute', bottom: 0, left: 0, overflow: 'hidden',
      opacity: 0.85, zIndex: 0, pointerEvents: 'none',
      maskImage: 'linear-gradient(to bottom, transparent 0%, black 30%, black 100%)',
      WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 30%, black 100%)'
    }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', background: 'transparent' }} />
    </section>
  );
}
