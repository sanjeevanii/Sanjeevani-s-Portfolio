import React, { useEffect, useRef, useState } from 'react';

// Top-down combat arena. The machines are wedges, rams, and spinners.
// Motion, hit rules, and scoring stay as they were. Only the drawing changed.
export default function RoboWarsGame() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [score, setScore] = useState(0);
  const [isGameOver, setIsGameOver] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w, h;
    let rafId = 0;
    let alive = true;
    let floor = null;

    const keys = { w: false, a: false, s: false, d: false, space: false };

    let shake = 0;
    let time = 0;
    let currentScore = 0;

    const player = {
      x: 0, y: 0, vx: 0, vy: 0,
      angle: 0, speed: 0.8, friction: 0.92,
      radius: 18, mass: 10,
      weaponActive: false, weaponAngle: 0, weaponEnergy: 100,
      hp: 100,
    };

    let enemies = [];
    let particles = [];

    const paintFloor = () => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * dpr));
      c.height = Math.max(1, Math.round(h * dpr));
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      const base = g.createLinearGradient(0, 0, 0, h);
      base.addColorStop(0, '#2e2924');
      base.addColorStop(1, '#1a1714');
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);

      // Steel plates and the bolts that hold them.
      g.strokeStyle = 'rgba(0, 0, 0, 0.38)';
      g.lineWidth = 2;
      const plate = 96;
      g.beginPath();
      for (let x = plate; x < w; x += plate) { g.moveTo(x, 10); g.lineTo(x, h - 10); }
      for (let y = plate; y < h; y += plate) { g.moveTo(10, y); g.lineTo(w - 10, y); }
      g.stroke();
      for (let x = plate; x < w; x += plate) {
        for (let y = plate; y < h; y += plate) {
          g.fillStyle = '#4a433a';
          g.beginPath();
          g.arc(x, y, 2.4, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#2a241e';
          g.fillRect(x - 1.3, y - 0.35, 2.6, 0.7);
        }
      }

      // Arena wall.
      g.strokeStyle = '#0c0b0a';
      g.lineWidth = 18;
      g.strokeRect(9, 9, w - 18, h - 18);
      g.strokeStyle = '#4a3428';
      g.lineWidth = 2;
      g.strokeRect(18, 18, w - 36, h - 36);

      // Killsaw pocket. The blade itself spins on top of this each frame.
      g.beginPath();
      g.arc(w / 2, h / 2, 64, 0, Math.PI * 2);
      g.fillStyle = '#100e0c';
      g.fill();
      g.setLineDash([7, 5]);
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(201, 162, 39, 0.85)';
      g.stroke();
      g.setLineDash([]);

      g.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      g.lineWidth = 1;
      for (let i = 0; i < 16; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (Math.random() - 0.5) * 46, y + (Math.random() - 0.5) * 14);
        g.stroke();
      }
      floor = c;
    };

    const resize = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      w = rect.width;
      h = Math.max(rect.height, 500);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintFloor();
      if (player.x === 0 && player.y === 0) {
        player.x = w / 2;
        player.y = h - 60;
      }
    };

    window.addEventListener('resize', resize);
    resize();

    const gameKey = (k) => k === 'w' || k === 'a' || k === 's' || k === 'd' || k === ' ' || k.startsWith('arrow');
    const handleKeyDown = (e) => {
      const k = e.key.toLowerCase();
      if (!gameKey(k)) return;
      e.preventDefault();
      if (k === 'w' || k === 'arrowup') keys.w = true;
      if (k === 'a' || k === 'arrowleft') keys.a = true;
      if (k === 's' || k === 'arrowdown') keys.s = true;
      if (k === 'd' || k === 'arrowright') keys.d = true;
      if (k === ' ') keys.space = true;
    };
    const handleKeyUp = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') keys.w = false;
      if (k === 'a' || k === 'arrowleft') keys.a = false;
      if (k === 's' || k === 'arrowdown') keys.s = false;
      if (k === 'd' || k === 'arrowright') keys.d = false;
      if (k === ' ') keys.space = false;
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    const spawnEnemy = () => {
      const isTopBottom = Math.random() > 0.5;
      const x = isTopBottom ? Math.random() * w : (Math.random() > 0.5 ? -30 : w + 30);
      const y = isTopBottom ? (Math.random() > 0.5 ? -30 : h + 30) : Math.random() * h;

      let kind = 'drone';
      let radius = 14, mass = 5, hp = 30, speed = Math.random() * 0.3 + 0.2, isSpinner = false;

      const r = Math.random();
      if (currentScore >= 1000 && r < 0.25) {
        kind = 'spinner'; radius = 16; mass = 8; hp = 80; speed = 0.4; isSpinner = true;
      } else if (currentScore >= 500 && r > 0.75) {
        kind = 'bruiser'; radius = 25; mass = 25; hp = 200; speed = 0.15;
      } else if (currentScore >= 200 && r > 0.4 && r <= 0.75) {
        kind = 'scout'; radius = 10; mass = 2; hp = 10; speed = 0.9;
      }

      enemies.push({
        x, y, vx: 0, vy: 0,
        radius, mass, hp, speed, isSpinner, kind, weaponAngle: 0,
      });
    };

    const spawnSparks = (x, y, count) => {
      const room = 140 - particles.length;
      const n = Math.min(count, room);
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 5 + 2;
        particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0.75 + Math.random() * 0.35,
          hot: Math.random() > 0.35,
        });
      }
    };

    const bolt = (x, y) => {
      ctx.fillStyle = '#1a1917';
      ctx.beginPath();
      ctx.arc(x, y, 1.7, 0, Math.PI * 2);
      ctx.fill();
    };

    // Wheels sit under the armor, along the sides, in the bot's local frame.
    const wheels = (back, spread, len) => {
      ctx.fillStyle = '#101010';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(back, s * spread - 4.2, len, 8.4, 2);
        ctx.fill();
      }
      ctx.fillStyle = '#3c3c3c';
      for (const s of [-1, 1]) {
        ctx.fillRect(back + 2, s * spread - 2.2, 2.4, 4.4);
        ctx.fillRect(back + len - 5, s * spread - 2.2, 2.4, 4.4);
      }
    };

    const drawPlayer = () => {
      const r = player.radius;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      wheels(-r * 0.55, r * 0.95, r * 1.05);
      ctx.beginPath();
      ctx.moveTo(r * 1.02, 0);
      ctx.lineTo(r * 0.12, r * 0.7);
      ctx.lineTo(-r * 0.92, r * 0.62);
      ctx.lineTo(-r * 0.92, -r * 0.62);
      ctx.lineTo(r * 0.12, -r * 0.7);
      ctx.closePath();
      const metal = ctx.createLinearGradient(-r, -r, r, r);
      metal.addColorStop(0, '#5e656c');
      metal.addColorStop(0.45, '#c5ccd3');
      metal.addColorStop(1, '#6a727a');
      ctx.fillStyle = metal;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#24282c';
      ctx.stroke();
      ctx.fillStyle = '#128ea0';
      ctx.fillRect(-r * 0.7, -2.6, r * 0.36, 5.2);
      ctx.fillStyle = '#2a2e32';
      ctx.fillRect(-r * 0.95, -r * 0.28, r * 0.22, r * 0.56);
      bolt(-r * 0.32, r * 0.34);
      bolt(-r * 0.32, -r * 0.34);
      bolt(r * 0.02, 0);
      ctx.restore();

      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.weaponAngle);
      const len = r + 9;
      const hot = player.weaponActive;
      ctx.fillStyle = hot ? '#e8eef3' : '#8b949e';
      ctx.beginPath();
      ctx.roundRect(-len, -3.1, len * 2, 6.2, 1.5);
      ctx.fill();
      ctx.fillStyle = hot ? '#ffd0a4' : '#d7dee6';
      for (let i = -2; i <= 2; i++) {
        if (i === 0) continue;
        const tx = i * (len * 0.32);
        ctx.fillRect(tx - 1.5, -5.1, 3, 2.2);
        ctx.fillRect(tx - 1.5, 2.9, 3, 2.2);
      }
      ctx.fillStyle = '#22262a';
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawEnemy = (e) => {
      const face = Math.atan2(player.y - e.y, player.x - e.x);
      const r = e.radius;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(face);
      if (e.kind === 'bruiser') {
        wheels(-r * 0.45, r * 0.98, r * 0.95);
        ctx.beginPath();
        ctx.roundRect(-r * 0.88, -r * 0.7, r * 1.8, r * 1.4, 4);
        ctx.fillStyle = '#3a4048';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#16181c';
        ctx.stroke();
        ctx.fillStyle = '#6d3d86';
        ctx.fillRect(r * 0.12, -r * 0.52, r * 0.5, r * 1.04);
        bolt(-r * 0.5, -r * 0.38);
        bolt(-r * 0.5, r * 0.38);
        bolt(r * 0.28, -r * 0.38);
        bolt(r * 0.28, r * 0.38);
      } else if (e.kind === 'scout') {
        wheels(-r * 0.2, r * 0.62, r * 0.62);
        ctx.beginPath();
        ctx.moveTo(r * 1.2, 0);
        ctx.lineTo(-r * 0.55, r * 0.5);
        ctx.lineTo(-r * 0.85, 0);
        ctx.lineTo(-r * 0.55, -r * 0.5);
        ctx.closePath();
        ctx.fillStyle = '#c6a25a';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = '#3a2c12';
        ctx.stroke();
      } else if (e.kind === 'spinner') {
        wheels(-r * 0.15, r * 0.82, r * 0.75);
        ctx.beginPath();
        ctx.roundRect(-r * 0.9, -r * 0.5, r * 1.15, r, 3);
        ctx.fillStyle = '#4a4038';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#221c16';
        ctx.stroke();
        ctx.save();
        ctx.translate(r * 0.45, 0);
        ctx.rotate(e.weaponAngle);
        ctx.fillStyle = '#c65c2a';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f2d2b4';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.moveTo(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16);
          ctx.lineTo(Math.cos(a) * r * 0.46, Math.sin(a) * r * 0.46);
        }
        ctx.stroke();
        ctx.restore();
      } else {
        wheels(-r * 0.25, r * 0.75, r * 0.72);
        ctx.beginPath();
        ctx.moveTo(r * 0.95, 0);
        ctx.lineTo(-r * 0.1, r * 0.58);
        ctx.lineTo(-r * 0.82, r * 0.46);
        ctx.lineTo(-r * 0.82, -r * 0.46);
        ctx.lineTo(-r * 0.1, -r * 0.58);
        ctx.closePath();
        ctx.fillStyle = '#7c3038';
        ctx.fill();
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = '#2a1216';
        ctx.stroke();
        ctx.fillStyle = '#d5dae0';
        ctx.fillRect(-r * 0.42, -1.8, r * 0.32, 3.6);
      }
      ctx.restore();
    };

    const drawSaw = () => {
      const hazard = { x: w / 2, y: h / 2 };
      ctx.save();
      ctx.translate(hazard.x, hazard.y);
      ctx.rotate(time * 5);
      const disc = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
      disc.addColorStop(0, '#8b9096');
      disc.addColorStop(1, '#2a2d31');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d5dbe2';
      for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.beginPath();
        ctx.moveTo(26, -2.4);
        ctx.lineTo(44, 0);
        ctx.lineTo(26, 2.4);
        ctx.fill();
      }
      ctx.fillStyle = '#141618';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return hazard;
    };

    let lastEnemySpawn = 0;
    let looping = false;

    const render = () => {
      looping = false;
      if (!alive || document.visibilityState === 'hidden') return;
      if (player.hp <= 0) {
        setIsGameOver(true);
        return;
      }

      time += 0.016;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#1a1714';
      ctx.fillRect(0, 0, w, h);

      const shaken = shake > 0;
      if (shaken) {
        ctx.save();
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        shake *= 0.9;
        if (shake < 0.5) shake = 0;
      }

      if (floor) ctx.drawImage(floor, 0, 0, w, h);
      const hazard = drawSaw();

      const pdx = player.x - hazard.x;
      const pdy = player.y - hazard.y;
      const pDist = Math.hypot(pdx, pdy);
      if (pDist < player.radius + 45) {
        player.hp -= 1.0;
        const safeDist = pDist === 0 ? 1 : pDist;
        const nx = pdx / safeDist;
        const ny = pdy / safeDist;
        player.vx = nx * 10;
        player.vy = ny * 10;
        shake += 4;
        spawnSparks(player.x - nx * player.radius, player.y - ny * player.radius, 5);
      }

      let targetVx = 0;
      let targetVy = 0;
      if (keys.w) targetVy -= player.speed;
      if (keys.s) targetVy += player.speed;
      if (keys.a) targetVx -= player.speed;
      if (keys.d) targetVx += player.speed;

      player.vx += targetVx;
      player.vy += targetVy;
      player.vx *= player.friction;
      player.vy *= player.friction;
      player.x += player.vx;
      player.y += player.vy;

      if (player.x < player.radius) { player.x = player.radius; player.vx *= -1; }
      if (player.x > w - player.radius) { player.x = w - player.radius; player.vx *= -1; }
      if (player.y < player.radius) { player.y = player.radius; player.vy *= -1; }
      if (player.y > h - player.radius) { player.y = h - player.radius; player.vy *= -1; }

      if (Math.abs(player.vx) > 0.1 || Math.abs(player.vy) > 0.1) {
        player.angle = Math.atan2(player.vy, player.vx);
      }

      if (keys.space && player.weaponEnergy > 0) {
        player.weaponActive = true;
        player.weaponAngle += 0.5;
        player.weaponEnergy -= 0.5;
      } else {
        player.weaponActive = false;
        player.weaponAngle += 0.05;
        if (player.weaponEnergy < 100) player.weaponEnergy += 0.2;
      }

      const spawnInterval = Math.max(0.4, 2.0 - (currentScore / 2000));
      if (time - lastEnemySpawn > spawnInterval) {
        spawnEnemy();
        lastEnemySpawn = time;
      }

      for (let i = 0; i < enemies.length; i++) {
        for (let j = i + 1; j < enemies.length; j++) {
          const e1 = enemies[i];
          const e2 = enemies[j];
          const dx = e2.x - e1.x;
          const dy = e2.y - e1.y;
          const dist = Math.hypot(dx, dy);
          const minDist = e1.radius + e2.radius;
          if (dist < minDist && dist > 0) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;
            const push = overlap / 2;
            const totalMass = e1.mass + e2.mass;
            const r1 = e2.mass / totalMass;
            const r2 = e1.mass / totalMass;
            e1.x -= nx * push * r1;
            e1.y -= ny * push * r1;
            e2.x += nx * push * r2;
            e2.y += ny * push * r2;
            e1.vx -= nx * r1;
            e1.vy -= ny * r1;
            e2.vx += nx * r2;
            e2.vy += ny * r2;
          }
        }
      }

      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (e.isSpinner) e.weaponAngle += 0.3;

        const edx = e.x - hazard.x;
        const edy = e.y - hazard.y;
        const eDist = Math.hypot(edx, edy);
        if (eDist < e.radius + 45) {
          e.hp -= 2;
          const safeDist = eDist === 0 ? 1 : eDist;
          const nx = edx / safeDist;
          const ny = edy / safeDist;
          e.vx = nx * 8;
          e.vy = ny * 8;
          spawnSparks(e.x - nx * e.radius, e.y - ny * e.radius, 2);
        }

        const dx = player.x - e.x;
        const dy = player.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0) {
          e.vx += (dx / dist) * e.speed;
          e.vy += (dy / dist) * e.speed;
        }
        e.vx *= 0.9;
        e.vy *= 0.9;
        e.x += e.vx;
        e.y += e.vy;

        if (dist < player.radius + e.radius) {
          const safeDist = dist === 0 ? 1 : dist;
          const nx = dx / safeDist;
          const ny = dy / safeDist;
          if (player.weaponActive && e.isSpinner) {
            e.hp -= 20;
            player.hp -= 2;
            e.vx = -nx * 15;
            e.vy = -ny * 15;
            player.vx = nx * 10;
            player.vy = ny * 10;
            shake += 8;
            spawnSparks(player.x - nx * player.radius, player.y - ny * player.radius, 15);
          } else if (player.weaponActive) {
            e.hp -= 15;
            const knockback = 100 / e.mass;
            e.vx = -nx * knockback;
            e.vy = -ny * knockback;
            player.vx = nx * (e.mass / 5);
            player.vy = ny * (e.mass / 5);
            shake += 5;
            spawnSparks(e.x, e.y, 8);
          } else if (e.isSpinner) {
            player.hp -= 3;
            player.vx = nx * 12;
            player.vy = ny * 12;
            e.vx = -nx * 3;
            e.vy = -ny * 3;
            shake += 6;
            spawnSparks(player.x, player.y, 10);
          } else {
            player.hp -= 0.5;
            const totalMass = player.mass + e.mass;
            e.vx = -nx * (player.mass / totalMass) * 10;
            e.vy = -ny * (player.mass / totalMass) * 10;
            player.vx = nx * (e.mass / totalMass) * 10;
            player.vy = ny * (e.mass / totalMass) * 10;
            shake += 2;
          }
        }

        if (e.hp <= 0) {
          spawnSparks(e.x, e.y, 20);
          let points = 100;
          if (e.mass === 25) points = 300;
          else if (e.isSpinner) points = 250;
          else if (e.mass === 2) points = 50;
          currentScore += points;
          setScore(currentScore);
          player.hp = Math.min(100, player.hp + 2);
          enemies.splice(i, 1);
        }
      }

      drawPlayer();

      ctx.lineWidth = 2.5;
      ctx.strokeStyle = `rgba(0, 180, 196, ${0.35 + player.weaponEnergy / 180})`;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 16, -Math.PI / 2, -Math.PI / 2 + (player.weaponEnergy / 100) * Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(201, 162, 39, ${0.35 + player.hp / 180})`;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 20, -Math.PI / 2, -Math.PI / 2 + (player.hp / 100) * Math.PI * 2);
      ctx.stroke();

      for (const e of enemies) drawEnemy(e);

      ctx.lineCap = 'round';
      ctx.lineWidth = 1.6;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life -= 0.045;
        if (p.life <= 0) {
          particles[i] = particles[particles.length - 1];
          particles.pop();
          continue;
        }
        ctx.globalAlpha = Math.min(1, p.life);
        ctx.strokeStyle = p.hot ? '#ffb15a' : '#fff1d6';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.85, p.y - p.vy * 0.85);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (shaken) ctx.restore();

      looping = true;
      rafId = requestAnimationFrame(render);
    };

    const onVis = () => {
      if (!alive) return;
      if (document.visibilityState === 'hidden') {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        looping = false;
      } else if (!looping) {
        looping = true;
        rafId = requestAnimationFrame(render);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    looping = true;
    rafId = requestAnimationFrame(render);

    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [run]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '600px',
        position: 'relative',
        borderRadius: '8px',
        overflow: 'hidden',
        border: '1px solid var(--card-edge-cyan)',
        background: '#1a1714',
      }}
    >
      {isGameOver ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.8)', zIndex: 10 }}>
          <h2 className="display" style={{ color: '#ff3366', fontSize: '3rem', marginBottom: '1rem' }}>SYSTEM FAILURE</h2>
          <p className="lab" style={{ color: 'var(--parchment)', fontSize: '1.2rem' }}>Final Score: {score}</p>
          <button
            className="try-pill"
            style={{ marginTop: '2rem' }}
            onClick={() => { setIsGameOver(false); setScore(0); setRun((n) => n + 1); }}
          >
            <span className="try-pill-dot" /> reboot system
          </button>
        </div>
      ) : (
        <div style={{ position: 'absolute', top: '20px', left: '20px', pointerEvents: 'none', zIndex: 5 }}>
          <p className="lab dim" style={{ margin: 0, color: 'var(--cyan)' }}>✦ TEAM ORCUS COMBAT SIM</p>
          <h3 className="display" style={{ margin: '5px 0 0 0', fontSize: '1.5rem', color: 'var(--parchment)' }}>Score: {score}</h3>
          <p className="lab dim" style={{ margin: '10px 0 0 0', fontSize: '0.72rem', letterSpacing: '0.12em', lineHeight: 1.45 }}>WASD to drive · Space spins the bar</p>
        </div>
      )}
      <canvas ref={canvasRef} style={{ display: 'block' }} />
    </div>
  );
}
