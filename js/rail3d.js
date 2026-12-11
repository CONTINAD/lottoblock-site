// The one 3D moment: today's closest ticket as lottery balls dropping into 20 cups.
// Filled cups = zeros the rented rig found. Empty cups = the distance to a real block.
import * as THREE from '../vendor/three.module.min.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

const HEX = '0123456789abcdef';

function ballTexture(d, gold) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = gold ? '#e3a646' : '#ece6d8'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(${gold ? '110,60,10' : '90,80,60'},${Math.random() * 0.03})`; g.beginPath(); g.arc(Math.random() * 512, Math.random() * 256, 4 + Math.random() * 20, 0, 7); g.fill(); }
  for (const cx of [128, 384]) {
    g.fillStyle = '#fbf8f0'; g.beginPath(); g.arc(cx, 128, 48, 0, 7); g.fill();
    g.fillStyle = '#16130e'; g.font = '700 62px "JetBrains Mono", Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d, cx, 132);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  let metal = null;
  if (gold) {
    const m = document.createElement('canvas'); m.width = 512; m.height = 256; const mg = m.getContext('2d');
    mg.fillStyle = '#fff'; mg.fillRect(0, 0, 512, 256); mg.fillStyle = '#000';
    for (const cx of [128, 384]) { mg.beginPath(); mg.arc(cx, 128, 49, 0, 7); mg.fill(); }
    metal = new THREE.CanvasTexture(m);
  }
  return { map: t, metal };
}

export function createRail(canvas, { mobile } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);

  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x0d0d0c, 0.25));
  const key = new THREE.SpotLight(0xfff1dc, 70, 26, 0.5, 0.8, 1.6);
  key.position.set(-1.5, 6.5, 3.2); key.target.position.set(0, 0, 0);
  key.castShadow = true; key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); key.shadow.bias = -0.0003; key.shadow.radius = 5;
  scene.add(key, key.target);
  const glow = new THREE.PointLight(0xf3a73b, 0, 3.5, 2); scene.add(glow); // warms up the last filled cup
  const rim = new THREE.DirectionalLight(0xbfd0ff, 0.5); rim.position.set(4, 2, -5); scene.add(rim);

  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2926, metalness: 0.85, roughness: 0.32 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0x9b968a, metalness: 1, roughness: 0.25 });
  const goalMat = new THREE.MeshStandardMaterial({ color: 0xf3a73b, metalness: 1, roughness: 0.3, emissive: 0x3a2205 });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.55 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.002; ground.receiveShadow = true; scene.add(ground);

  const r = 0.12, sp = 0.31, COUNT = 20;
  const tray = new THREE.Group(); scene.add(tray);
  const trayBar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 0.36), steel); trayBar.castShadow = true; trayBar.receiveShadow = true; tray.add(trayBar);
  const cupGeo = new THREE.TorusGeometry(r * 0.8, 0.016, 10, 48);
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xece9e0, transparent: true, opacity: 0.045, depthWrite: false });
  const ghostGeo = new THREE.SphereGeometry(r, 24, 16);
  let slots = [], need = COUNT, cups = [], ghosts = [];
  function build(count) {
    need = count; for (const o of [...cups, ...ghosts]) tray.remove(o); cups = []; ghosts = []; slots = [];
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * sp;
      slots.push(new THREE.Vector3(x, 0.06 + r * 0.8, 0));
      const cup = new THREE.Mesh(cupGeo, i === count - 1 ? goalMat : cupMat); cup.rotation.x = Math.PI / 2; cup.position.set(x, 0.065, 0); tray.add(cup); cups.push(cup);
      const gh = new THREE.Mesh(ghostGeo, ghostMat); gh.position.copy(slots[i]); tray.add(gh); ghosts.push(gh);
    }
    trayBar.scale.x = count * sp + 0.22; trayBar.position.y = 0.03;
  }
  build(COUNT);

  const sphere = new THREE.SphereGeometry(r, 48, 28);
  const CAP = 24;
  const meshes = [...HEX].map((d) => {
    const gold = d === '0'; const { map, metal } = ballTexture(d, gold);
    const mat = new THREE.MeshPhysicalMaterial(gold
      ? { map, metalness: 1, metalnessMap: metal, roughness: 0.18, clearcoat: 0.5, clearcoatRoughness: 0.1 }
      : { map, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 });
    const m = new THREE.InstancedMesh(sphere, mat, CAP); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < CAP; i++) m.setMatrixAt(i, z);
    scene.add(m); return m;
  });
  const free = HEX.split('').map(() => Array.from({ length: CAP }, (_, i) => CAP - 1 - i));
  const balls = []; let current = [];
  const mat4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();

  function setDigits(digits, { delay = 0, stagger = 0.11 } = {}) {
    let keep = 0; while (keep < current.length && keep < digits.length && current[keep] === digits[keep]) keep++;
    const now = performance.now() / 1000;
    for (const b of balls) if (b.slot >= keep && !b.out) { b.out = true; b.t0 = now; }
    for (let k = keep; k < digits.length; k++) {
      const di = HEX.indexOf(digits[k]); const idx = free[di].pop(); if (idx == null) continue;
      balls.push({ di, idx, slot: k, t0: now + delay + (k - keep) * stagger, out: false, spin: (Math.random() - 0.5) * 9, drift: (Math.random() - 0.5) * 0.5 });
    }
    current = digits.slice();
  }

  function ballFrame(now) {
    let lastLanded = -1;
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]; const m = meshes[b.di]; const tgt = slots[b.slot]; if (!tgt) continue;
      const t = now - b.t0;
      if (b.out) {
        const k = Math.min(1, t / 0.35);
        p.copy(tgt); p.y += k * 0.2; s.setScalar(Math.max(1e-4, 1 - k)); q.identity();
        mat4.compose(p, q, s); m.setMatrixAt(b.idx, mat4);
        if (k >= 1) { mat4.makeScale(0, 0, 0); m.setMatrixAt(b.idx, mat4); free[b.di].push(b.idx); balls.splice(i, 1); }
        continue;
      }
      if (t < 0) { mat4.makeScale(0, 0, 0); m.setMatrixAt(b.idx, mat4); continue; }
      // free fall from 2.6 above, then a damped bounce in the cup
      const H = 2.6, g = 14, tf = Math.sqrt((2 * H) / g);
      let y, roll;
      if (t < tf) { y = tgt.y + H - 0.5 * g * t * t; roll = b.spin * t; p.set(tgt.x + b.drift * (1 - t / tf), y, tgt.z); }
      else { const u = t - tf; y = tgt.y + Math.abs(Math.sin(u * 13)) * Math.exp(-u * 6.5) * 0.32; roll = b.spin * tf * Math.exp(-u * 4); p.set(tgt.x, y, tgt.z); if (u > 0.05) lastLanded = Math.max(lastLanded, b.slot); }
      e.set(-0.35 + roll, 0.25 * roll, 0); q.setFromEuler(e); s.setScalar(1);
      mat4.compose(p, q, s); m.setMatrixAt(b.idx, mat4);
    }
    for (const mm of meshes) mm.instanceMatrix.needsUpdate = true;
    return lastLanded;
  }

  // camera: low, looking down the rail from the empty end, so the missing zeros sit closest to you
  let prog = 0, progS = 0;
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', (ev) => { mouse.x = ev.clientX / innerWidth - 0.5; mouse.y = ev.clientY / innerHeight - 0.5; }, { passive: true });
  const look = new THREE.Vector3();
  let narrow = false;
  function place() {
    const a = narrow ? { pos: [5.3, 1.0, 0.4], at: [-2.0, 0.0, 0.0] } : { pos: [5.6, 1.5, 3.9], at: [0.9, -0.05, 0.0] };
    const b = narrow ? { pos: [4.7, 0.85, 0.28], at: [-2.2, 0.0, 0.0] } : { pos: [4.8, 1.25, 3.5], at: [0.7, -0.05, 0.0] };
    const t = progS;
    camera.position.set(a.pos[0] + (b.pos[0] - a.pos[0]) * t + mouse.sx * 0.35, a.pos[1] + (b.pos[1] - a.pos[1]) * t - mouse.sy * 0.2, a.pos[2] + (b.pos[2] - a.pos[2]) * t);
    look.set(a.at[0] + (b.at[0] - a.at[0]) * t, a.at[1] + (b.at[1] - a.at[1]) * t, a.at[2] + (b.at[2] - a.at[2]) * t);
    camera.lookAt(look);
    // shift the frame so the rail sits low-right, under the copy
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camera.setViewOffset(w, h, 0, narrow ? -h * 0.18 : -h * 0.15, w, h);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; narrow = w / h < 0.9;
    camera.fov = narrow ? 44 : 30; camera.updateProjectionMatrix();
  }

  let running = false, frames = 0;
  function frame() {
    if (!running) return; requestAnimationFrame(frame);
    const now = performance.now() / 1000;
    progS += (prog - progS) * 0.08; mouse.sx += (mouse.x - mouse.sx) * 0.05; mouse.sy += (mouse.y - mouse.sy) * 0.05;
    const landed = ballFrame(now);
    if (landed >= 0 && slots[landed]) { glow.position.copy(slots[landed]).add(new THREE.Vector3(0, 0.35, 0.2)); glow.intensity += (2.2 - glow.intensity) * 0.08; }
    place(); renderer.render(scene, camera); frames++;
  }
  resize(); addEventListener('resize', resize);
  renderer.compile(scene, camera);

  return {
    setDigits, setNeed(k) { if (k !== need) { build(k); const c = current; current = []; for (const b of balls) b.out = true; setDigits(c, { stagger: 0 }); } },
    setProgress(v) { prog = v; },
    start() { if (!running) { running = true; frame(); } }, stop() { running = false; },
    renderOnce() { place(); ballFrame(performance.now() / 1000 + 100); renderer.render(scene, camera); },
    get frames() { return frames; },
  };
}
