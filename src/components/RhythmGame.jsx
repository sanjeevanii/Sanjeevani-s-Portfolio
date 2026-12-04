import React, { useEffect, useRef, useState } from 'react';

// Each level changes the chart, not just the label: tempo, note density,
// scroll speed, and the timing window all move together.
const RHYTHM_LEVELS = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Quarter notes · 84 bpm · wide window',
    bpm: 84,
    subdiv: 1,
    measures: 12,
    scroll: 300,
    margin: 120,
    perfect: 42,
    good: 84,
    place: (m, i) => [0, 1, 2, 1][(m + i) % 4],
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Eighth notes · 112 bpm',
    bpm: 112,
    subdiv: 2,
    measures: 14,
    scroll: 440,
    margin: 88,
    perfect: 28,
    good: 56,
    place: (m, i) => {
      if (m % 2 === 0 && i % 2 === 1) return null;
      if (m % 4 === 0) return i % 4;
      if (m % 4 === 1) return 3 - (i % 4);
      if (m % 4 === 2) return i % 2 === 0 ? 0 : 2;
      return (m + i) % 4;
    },
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Sixteenth notes · 140 bpm',
    bpm: 140,
    subdiv: 4,
    measures: 16,
    scroll: 600,
    margin: 64,
    perfect: 18,
    good: 42,
    place: (m, i) => {
      if (m % 4 === 0) return i % 4;
      if (m % 4 === 1) return 3 - (i % 4);
      if (m % 4 === 2) return i % 2 === 0 ? 0 : 2;
      return (m * 3 + i) % 4;
    },
  },
  {
    id: 'veryhard',
    label: 'Very Hard',
    blurb: 'Sixteenths and chords · 172 bpm',
    bpm: 172,
    subdiv: 4,
    measures: 16,
    scroll: 820,
    margin: 44,
    perfect: 14,
    good: 28,
    place: (m, i) => {
      const lane = m % 2 === 0 ? i % 4 : 3 - (i % 4);
      if (i % 4 === 0) return [lane, (lane + 2) % 4];
      return lane;
    },
  },
  {
    id: 'impossible',
    label: 'Impossible',
    blurb: 'Constant chords · 200 bpm · razor window',
    bpm: 200,
    subdiv: 4,
    measures: 18,
    scroll: 1040,
    margin: 28,
    perfect: 10,
    good: 18,
    place: (m, i) => {
      const lane = (m + i) % 4;
      if (i % 2 === 0) return [lane, (lane + 1) % 4];
      return (lane + 2) % 4;
    },
  },
];

function buildChart(level) {
  const notes = [];
  const secPerBeat = 60 / level.bpm;
  const steps = level.subdiv * 4;
  let genTime = 1.8;
  let id = 0;
  for (let m = 0; m < level.measures; m++) {
    for (let i = 0; i < steps; i++) {
      const placed = level.place(m, i);
      if (placed != null) {
        const lanes = Array.isArray(placed) ? placed : [placed];
        for (const lane of lanes) {
          notes.push({
            id: id++,
            lane,
            time: genTime,
            hit: false,
            missed: false,
            y: -100,
          });
        }
      }
      genTime += secPerBeat / level.subdiv;
    }
  }
  return { notes, totalDuration: genTime + 2.6 };
}

export default function RhythmGame() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [levelId, setLevelId] = useState('medium');
  const levelRef = useRef('medium');
  levelRef.current = levelId;

  useEffect(() => {
    if (!isPlaying) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w, h;
    let rafId;

    // Web Audio Setup for Hitsounds
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const actx = new AudioContext();
    
    // Frequencies for G, D, A, E strings
    const stringFreqs = [196.00, 293.66, 440.00, 659.25];

    const playPluck = (lane) => {
      if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime;
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      const filter = actx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.value = stringFreqs[lane];

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3000, t);
      filter.frequency.exponentialRampToValueAtTime(100, t + 0.5);

      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.8, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(actx.destination);

      osc.start(t);
      osc.stop(t + 0.6);
    };

    // Game State
    let time = 0; // Game time in seconds
    let startTime = performance.now();
    let currentScore = 0;
    let currentCombo = 0;
    
    const level = RHYTHM_LEVELS.find((l) => l.id === levelRef.current) || RHYTHM_LEVELS[1];
    const SCROLL_SPEED = level.scroll;
    const HIT_MARGIN = level.margin;
    const PERFECT_PX = level.perfect;
    const GOOD_PX = level.good;

    // Key states
    const keys = { d: false, f: false, j: false, k: false };
    const lanes = ['d', 'f', 'j', 'k'];
    const laneLabels = ['G', 'D', 'A', 'E'];
    const laneColors = ['#00e5ff', '#c9a227', '#ff3366', '#a200ff'];
    // The glow used to be a shadowBlur on every note, every frame.
    // The same disc is baked once per lane and stamped instead.
    const noteSprites = laneColors.map((color) => {
      const c = document.createElement('canvas');
      c.width = 80;
      c.height = 80;
      const g = c.getContext('2d');
      g.shadowColor = color;
      g.shadowBlur = 15;
      g.fillStyle = color;
      g.beginPath();
      g.arc(40, 40, 20, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(40, 40, 8, 0, Math.PI * 2);
      g.fill();
      return c;
    });

    const { notes, totalDuration } = buildChart(level);

    let particles = [];
    let popups = []; // "PERFECT", "GOOD", "MISS"

    const spawnParticles = (x, y, color) => {
      for (let i = 0; i < 15; i++) {
        particles.push({
          x, y,
          vx: (Math.random() - 0.5) * 10,
          vy: (Math.random() - 0.5) * 10 - 2, // slightly upwards
          life: 1.0,
          color
        });
      }
    };

    const spawnPopup = (x, y, text, color) => {
      popups.push({ x, y, text, color, life: 1.0 });
    };

    const resize = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      w = rect.width;
      h = Math.max(rect.height, 500);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    
    window.addEventListener('resize', resize);
    resize();

    // Input Handling
    const handleHit = (laneIndex) => {
      const strikeY = h - 100;

      // Find the earliest un-hit note in this lane
      const note = notes.find(n => n.lane === laneIndex && !n.hit && !n.missed && Math.abs(n.y - strikeY) < HIT_MARGIN);
      
      const laneX = (w / 2) - 150 + laneIndex * 100;

      if (note) {
        note.hit = true;
        playPluck(laneIndex);
        
        const dist = Math.abs(note.y - strikeY);
        let pts = 0;
        let text = '';
        let color = '';

        if (dist < PERFECT_PX) {
          pts = 100; text = 'PERFECT!'; color = '#00e5ff';
        } else if (dist < GOOD_PX) {
          pts = 50; text = 'GOOD'; color = '#c9a227';
        } else {
          pts = 10; text = 'OK'; color = '#ccc';
        }

        currentCombo++;
        currentScore += pts * Math.min(currentCombo, 10);
        setScore(currentScore);
        setCombo(currentCombo);
        
        spawnParticles(laneX, strikeY, laneColors[laneIndex]);
        spawnPopup(laneX, strikeY - 40, text, color);
      } else {
        // Punish random mashing
        currentCombo = 0;
        setCombo(currentCombo);
        spawnPopup(laneX, strikeY - 40, 'MISS', '#ff3366');
      }
    };

    const handleKeyDown = (e) => {
      const k = e.key.toLowerCase();
      const idx = lanes.indexOf(k);
      if (idx !== -1 && !keys[k]) {
        keys[k] = true;
        handleHit(idx);
      }
    };
    
    const handleKeyUp = (e) => {
      const k = e.key.toLowerCase();
      if (lanes.includes(k)) keys[k] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // --- Render Loop ---
    const render = (now) => {
      time = (now - startTime) / 1000;
      
      if (time > totalDuration) {
        setIsGameOver(true);
        setIsPlaying(false);
        return;
      }

      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(0, 0, w, h);
      
      const strikeY = h - 100;

      // Draw background staves (lanes)
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const x = (w / 2) - 150 + i * 100;
        
        // String line
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();

        // Hit receptor
        ctx.strokeStyle = keys[lanes[i]] ? laneColors[i] : 'rgba(255, 255, 255, 0.3)';
        ctx.fillStyle = keys[lanes[i]] ? `rgba(${i===0?'0,229,255':i===1?'201,162,39':i===2?'255,51,102':'162,0,255'}, 0.3)` : 'transparent';
        ctx.beginPath();
        ctx.arc(x, strikeY, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Label (D, F, J, K)
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '16px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(lanes[i].toUpperCase(), x, strikeY + 50);
        
        // String Label (G, D, A, E)
        ctx.fillStyle = laneColors[i];
        ctx.font = 'bold 20px "Cinzel", serif';
        ctx.fillText(laneLabels[i], x, strikeY + 80);
      }

      // Draw Notes
      for (const note of notes) {
        if (note.hit) continue;
        
        // Calculate Y position based on time difference
        const timeDiff = note.time - time;
        note.y = strikeY - (timeDiff * SCROLL_SPEED);

        // Don't draw if too far off screen
        if (note.y < -50 || note.y > h + 50) {
          // Check for missed note
          if (!note.missed && note.y > strikeY + HIT_MARGIN) {
            note.missed = true;
            currentCombo = 0;
            setCombo(currentCombo);
            const laneX = (w / 2) - 150 + note.lane * 100;
            spawnPopup(laneX, strikeY - 40, 'MISS', '#ff3366');
          }
          continue;
        }

        const laneX = (w / 2) - 150 + note.lane * 100;

        ctx.drawImage(noteSprites[note.lane], laneX - 40, note.y - 40);
      }

      // Draw Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        let p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.5; // gravity
        p.life -= 0.03;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }

      // Draw Popups
      for (let i = popups.length - 1; i >= 0; i--) {
        let p = popups[i];
        p.y -= 1; // float up
        p.life -= 0.02;
        if (p.life <= 0) {
          popups.splice(i, 1);
          continue;
        }
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.font = 'bold 24px var(--face)';
        ctx.textAlign = 'center';
        ctx.fillText(p.text, p.x, p.y);
        ctx.globalAlpha = 1.0;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      actx.close();
    };
  }, [isPlaying]);

  return (
    <div 
      ref={containerRef} 
      style={{ 
        width: '100%', 
        height: '600px', 
        position: 'relative',
        borderRadius: '8px',
        overflow: 'hidden',
        border: '1px solid rgba(201, 162, 39, 0.3)',
        background: '#0a0a0a'
      }}
    >
      {!isPlaying && !isGameOver && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(10,10,10,0.8)', zIndex: 10 }}>
          <h2 className="display" style={{ color: 'var(--parchment)', fontSize: '2.6rem', marginBottom: '0.35rem' }}>Classical Rhythm</h2>
          <p className="lab dim" style={{ marginBottom: '1.1rem' }}>Press D, F, J, K when the notes hit the zone.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', maxWidth: '520px', marginBottom: '0.7rem' }}>
            {RHYTHM_LEVELS.map((lv) => (
              <button
                key={lv.id}
                type="button"
                className="try-pill"
                onClick={() => setLevelId(lv.id)}
                aria-pressed={levelId === lv.id}
                style={{
                  padding: '8px 14px',
                  fontSize: '0.95rem',
                  letterSpacing: '1px',
                  borderColor: levelId === lv.id ? '#c9a227' : 'rgba(201,162,39,0.35)',
                  background: levelId === lv.id ? 'rgba(201,162,39,0.18)' : 'transparent',
                  color: levelId === lv.id ? '#c9a227' : 'var(--parchment)',
                }}
              >
                {lv.label}
              </button>
            ))}
          </div>
          <p className="lab dim" style={{ marginBottom: '1.2rem', letterSpacing: '0.08em' }}>
            {RHYTHM_LEVELS.find((l) => l.id === levelId)?.blurb}
          </p>
          <button 
            className="try-pill" 
            onClick={() => setIsPlaying(true)}
            style={{ padding: '12px 30px', fontSize: '1.2rem', borderColor: 'var(--parch-d)' }}
          >
            <span className="try-pill-dot" style={{ background: '#c9a227' }} /> START PERFORMANCE
          </button>
        </div>
      )}

      {isGameOver && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(10,10,10,0.9)', zIndex: 10 }}>
          <h2 className="display" style={{ color: '#c9a227', fontSize: '3rem', marginBottom: '1rem' }}>ENCORE</h2>
          <p className="lab" style={{ color: 'var(--parchment)', fontSize: '1.2rem' }}>Final Score: {score}</p>
          <p className="lab dim" style={{ fontSize: '1rem', marginTop: '0.5rem' }}>Max Combo: {combo}x</p>
          <button 
            className="try-pill" 
            style={{ marginTop: '2rem' }}
            onClick={() => {
              setScore(0);
              setCombo(0);
              setIsGameOver(false);
              setIsPlaying(true);
            }}
          >
            <span className="try-pill-dot" /> PLAY AGAIN
          </button>
        </div>
      )}

      {(isPlaying || isGameOver) && (
        <div style={{ position: 'absolute', top: '20px', left: '20px', pointerEvents: 'none', zIndex: 5 }}>
          <p className="lab dim" style={{ margin: 0, color: '#c9a227' }}>✦ {RHYTHM_LEVELS.find((l) => l.id === levelId)?.label.toUpperCase()}</p>
          <h3 className="display" style={{ margin: '5px 0 0 0', fontSize: '2rem', color: 'var(--parchment)' }}>{score}</h3>
          <p className="lab" style={{ margin: '5px 0 0 0', fontSize: '1.2rem', color: combo > 10 ? '#00e5ff' : 'var(--parch-d)' }}>{combo}x Combo</p>
        </div>
      )}
      
      <canvas ref={canvasRef} style={{ display: 'block' }} />
    </div>
  );
}
