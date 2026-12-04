import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

// Highly optimized quantum fluid shader
const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform float u_time;
  uniform vec2 u_resolution;
  uniform vec2 u_mouse;
  uniform vec3 u_colorBase;
  uniform vec3 u_colorAccent;

  varying vec2 vUv;

  // Cheap noise for 60fps
  float noise(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 st = gl_FragCoord.xy / u_resolution.xy;
    st.x *= u_resolution.x / u_resolution.y;
    
    vec2 mouse = u_mouse;
    mouse.x *= u_resolution.x / u_resolution.y;

    // Base fluid movement
    float waveX = sin(st.y * 3.0 + u_time * 0.5) * 0.5;
    float waveY = cos(st.x * 2.0 + u_time * 0.4) * 0.5;
    
    // Mouse repulsion
    float dist = distance(st, mouse);
    float repel = smoothstep(0.4, 0.0, dist) * 0.2;
    
    vec2 distorted = st + vec2(waveX, waveY) * 0.1 + (st - mouse) * repel;
    
    // Composite noise waves
    float n = noise(distorted * 2.0);
    float n2 = sin(distorted.x * 10.0 + u_time) * cos(distorted.y * 8.0 - u_time);
    
    float intensity = smoothstep(0.0, 1.0, (n * 0.3 + n2 * 0.7 + repel) * 0.8);
    
    vec3 finalColor = mix(u_colorBase, u_colorAccent, intensity);
    
    // Add subtle vignette
    float vignette = smoothstep(1.5, 0.5, length(vUv - 0.5) * 2.0);
    
    // Low opacity so it acts as a subtle ambient backdrop
    gl_FragColor = vec4(finalColor, intensity * 0.15 * vignette);
  }
`;

export default function FluidBackground() {
  const mountRef = useRef(null);

  useEffect(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;

    const scene = new THREE.Scene();
    // Use orthogonal camera for a flat shader plane
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    
    // Transparent renderer so it blends with CSS background
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // cap dpr for performance
    mountRef.current.appendChild(renderer.domElement);

    const uniforms = {
      u_time: { value: 0 },
      u_resolution: { value: new THREE.Vector2(w, h) },
      u_mouse: { value: new THREE.Vector2(0.5, 0.5) },
      u_colorBase: { value: new THREE.Color(0x0a0502) }, // Dark amber
      u_colorAccent: { value: new THREE.Color(0xc9a227) }, // Gold
    };

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    let mouseX = 0;
    let mouseY = 0;
    let targetMouseX = 0.5;
    let targetMouseY = 0.5;

    const onMouseMove = (e) => {
      targetMouseX = e.clientX / window.innerWidth;
      targetMouseY = 1.0 - (e.clientY / window.innerHeight); // GL coordinates are bottom-up
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    const onResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      renderer.setSize(nw, nh);
      uniforms.u_resolution.value.set(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let time = 0;
    let lastDraw = 0;
    let covered = false;
    let coverTick = 0;
    const mark = () => {
      if (mountRef.current) mountRef.current.dataset.fluid = covered ? 'off' : 'on';
    };
    // Sections paint an opaque page over this wash, plus an 80px fade above
    // them. Once that whole stack covers the window, the wash is invisible.
    const viewportCovered = () => {
      const h = window.innerHeight;
      const nodes = document.querySelectorAll('.section-reveal:not(.coda)');
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        if (r.top <= -80 && r.bottom >= h) return true;
      }
      return false;
    };
    const stop = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    };
    // The wash moves over seconds. Drawing it at 30fps keeps that speed
    // and skips every other full-screen pass.
    const animate = (now) => {
      if (document.visibilityState === 'hidden' || covered) { rafId = 0; return; }
      rafId = requestAnimationFrame(animate);
      const t = now || performance.now();
      if (t - lastDraw < 32) return;
      const dt = lastDraw ? Math.min(0.05, (t - lastDraw) / 1000) : 0.016;
      lastDraw = t;
      time += dt * 0.6;
      uniforms.u_time.value = time;

      const follow = 1 - Math.exp(-dt * 3);
      mouseX += (targetMouseX - mouseX) * follow;
      mouseY += (targetMouseY - mouseY) * follow;
      uniforms.u_mouse.value.set(mouseX, mouseY);

      renderer.render(scene, camera);
    };
    const start = () => {
      if (!rafId && !covered && document.visibilityState !== 'hidden') animate(performance.now());
    };
    const refreshCover = () => {
      const next = viewportCovered();
      // A hidden tab clears the loop without changing `covered`, so a return
      // to the same state still has to start the wash again.
      if (next === covered && (next || rafId)) return;
      covered = next;
      mark();
      if (covered || document.visibilityState === 'hidden') stop();
      else start();
    };
    const onScroll = () => {
      if (coverTick) return;
      coverTick = requestAnimationFrame(() => {
        coverTick = 0;
        refreshCover();
      });
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') stop();
      else refreshCover();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    mark();
    refreshCover();

    return () => {
      stop();
      if (coverTick) cancelAnimationFrame(coverTick);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      if (mountRef.current) {
        // eslint-disable-next-line react-hooks/exhaustive-deps
        mountRef.current.removeChild(renderer.domElement);
      }
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div 
      ref={mountRef} 
      style={{ 
        position: 'fixed', 
        top: 0, 
        left: 0, 
        width: '100%', 
        height: '100%', 
        zIndex: 0, // Behind everything
        pointerEvents: 'none' // Let clicks pass through
      }} 
      aria-hidden="true" 
    />
  );
}
