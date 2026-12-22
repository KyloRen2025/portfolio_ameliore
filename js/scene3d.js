// ===== Modèles 3D du portfolio (Three.js) =====
// Utilisation : <div data-scene="globe|shield|lock|orbit|server"></div>
// Script classique (pas de module local) pour fonctionner aussi en ouvrant le fichier directement.
(async () => {
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
let THREE;
try { THREE = await import(THREE_URL); } catch (e) { console.warn('Three.js non chargé (pas de connexion ?)', e); return; }

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const BLUE = 0x3b82f6, LIGHT_BLUE = 0x93c5fd, CYAN = 0x22d3ee;

// --- Matériaux réutilisables ---
const metal = () => new THREE.MeshStandardMaterial({ color: 0x1e3a8a, metalness: 0.8, roughness: 0.25, emissive: 0x0b1e4d, emissiveIntensity: 0.6 });
const glow = (c = BLUE, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o });
const wire = (c = BLUE, o = 0.35) => new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: o });
const edges = (geo, pos, o = 0.6) => {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: LIGHT_BLUE, transparent: true, opacity: o }));
  if (pos) l.position.copy(pos);
  return l;
};

// Point sur une sphère à partir de latitude / longitude
function latLon(lat, lon, r) {
  const phi = (90 - lat) * Math.PI / 180, theta = (lon + 180) * Math.PI / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

// Rectangle à coins arrondis
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// ===== Modèles =====
const MODELS = {
  // Globe en réseau, avec Dakar relié au monde
  globe(group, update) {
    const R = 1.6;
    group.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.98, 48, 48), new THREE.MeshStandardMaterial({ color: 0x0b1530, roughness: 0.9, transparent: true, opacity: 0.85 })));
    group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(R, 4), wire(BLUE, 0.18)));
    const pts = [];
    for (let i = 0; i < 700; i++) {
      const y = 1 - (i / 699) * 2, r = Math.sqrt(1 - y * y), t = i * 2.399963;
      pts.push(new THREE.Vector3(Math.cos(t) * r * R, y * R, Math.sin(t) * r * R));
    }
    group.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: LIGHT_BLUE, size: 0.025 })));
    const dakar = latLon(14.7, -17.4, R);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 16), glow(CYAN));
    pin.position.copy(dakar); group.add(pin);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.12, 32), glow(CYAN, 0.8));
    halo.material.side = THREE.DoubleSide;
    halo.position.copy(dakar.clone().multiplyScalar(1.01)); halo.lookAt(dakar.clone().multiplyScalar(2)); group.add(halo);
    const cities = [[48.8, 2.3], [40.7, -74], [5.3, -4], [35.7, 139.7], [-23.5, -46.6], [51.5, -0.1], [30, 31.2]];
    const packets = [];
    cities.forEach(([la, lo]) => {
      const end = latLon(la, lo, R);
      const mid = dakar.clone().add(end).multiplyScalar(0.5).normalize().multiplyScalar(R * 1.45);
      const curve = new THREE.QuadraticBezierCurve3(dakar, mid, end);
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(50)), new THREE.LineBasicMaterial({ color: BLUE, transparent: true, opacity: 0.6 })));
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), glow(LIGHT_BLUE));
      p.userData = { curve, t: Math.random() }; group.add(p); packets.push(p);
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 1.35, 0.006, 8, 128), glow(BLUE, 0.5));
    ring.rotation.x = Math.PI / 2.4; group.add(ring);
    group.rotation.y = -1.9; group.rotation.x = 0.25;
    update((t, dt) => {
      group.rotation.y += dt * 0.15;
      halo.scale.setScalar(1 + Math.sin(t * 3) * 0.3);
      packets.forEach(p => { p.userData.t = (p.userData.t + dt * 0.35) % 1; p.position.copy(p.userData.curve.getPoint(p.userData.t)); });
    });
  },

  // Bouclier de sécurité avec coche et anneaux de scan
  shield(group, update) {
    const s = new THREE.Shape();
    s.moveTo(0, 1.4); s.bezierCurveTo(0.5, 1.15, 0.9, 1.1, 1.15, 1.1);
    s.bezierCurveTo(1.15, 0.2, 0.95, -0.8, 0, -1.4);
    s.bezierCurveTo(-0.95, -0.8, -1.15, 0.2, -1.15, 1.1);
    s.bezierCurveTo(-0.9, 1.1, -0.5, 1.15, 0, 1.4);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 6, curveSegments: 32 });
    geo.center();
    group.add(new THREE.Mesh(geo, metal()));
    group.add(edges(geo, null, 0.9));
    const check = new THREE.Group();
    const bar = (len, x, y, rot) => { const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.16), glow(CYAN)); m.position.set(x, y, 0.3); m.rotation.z = rot; check.add(m); };
    bar(0.5, -0.28, -0.05, -Math.PI / 4); bar(0.95, 0.15, 0.12, Math.PI / 3.6);
    group.add(check);
    const rings = [0, 1, 2].map(i => { const r = new THREE.Mesh(new THREE.TorusGeometry(1.9 + i * 0.25, 0.008, 8, 100), glow(BLUE, 0.4)); r.rotation.x = Math.PI / 2; group.add(r); return r; });
    update((t) => {
      group.rotation.y = Math.sin(t * 0.6) * 0.6;
      rings.forEach((r, i) => { r.position.y = Math.sin(t * 1.2 + i) * 1.3; r.material.opacity = 0.1 + 0.4 * (1 - Math.abs(r.position.y) / 1.3); });
      check.children.forEach(c => c.material.color.setHSL(0.53, 0.9, 0.5 + Math.sin(t * 3) * 0.1));
    });
  },

  // Cadenas qui s'ouvre et se referme
  lock(group, update) {
    const bodyGeo = new THREE.ExtrudeGeometry(roundedRect(1.8, 1.5, 0.25), { depth: 0.6, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 5 });
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, metal());
    body.position.y = -0.5; group.add(body);
    group.add(edges(bodyGeo, body.position));
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.14, 32), glow(CYAN)); hole.position.set(0, -0.4, 0.37); group.add(hole);
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.35), glow(CYAN)); slot.position.set(0, -0.62, 0.37); group.add(slot);
    const shackle = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 1, roughness: 0.2 });
    shackle.add(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.11, 16, 48, Math.PI), steel));
    [-0.55, 0.55].forEach(x => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 16), steel); leg.position.set(x, -0.25, 0); shackle.add(leg); });
    shackle.position.y = 0.45; group.add(shackle);
    const pts = Array.from({ length: 120 }, () => new THREE.Vector3((Math.random() - .5) * 5, (Math.random() - .5) * 4, (Math.random() - .5) * 3));
    const cloud = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: BLUE, size: 0.04, transparent: true, opacity: 0.7 }));
    group.add(cloud);
    update((t) => {
      const open = Math.max(0, Math.sin(t * 0.9));
      shackle.position.y = 0.45 + open * 0.35;
      shackle.rotation.y = open * 0.9;
      group.rotation.y = Math.sin(t * 0.5) * 0.5;
      hole.material.color.setHSL(open > 0.1 ? 0.0 : 0.53, 0.85, 0.55);
      slot.material.color.copy(hole.material.color);
      cloud.rotation.y = t * 0.1;
    });
  },

  // Anneaux en orbite (autour de la photo)
  orbit(group, update) {
    const rings = [];
    [[1.7, 1.2, 0.3], [1.85, -0.9, 1.1], [2.0, 0.4, -1.2]].forEach(([r, rx, rz], i) => {
      const g = new THREE.Group(); g.rotation.set(rx, 0, rz);
      g.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 8, 160), glow(i === 1 ? CYAN : BLUE, 0.55)));
      const sat = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 16), glow(i === 1 ? CYAN : LIGHT_BLUE));
      sat.position.x = r; g.add(sat);
      group.add(g); rings.push({ g, speed: 0.4 + i * 0.25 });
    });
    update((t, dt) => rings.forEach(({ g, speed }) => { g.rotation.y += dt * speed; }));
  },

  // Baie de serveurs avec LED qui clignotent
  server(group, update) {
    const leds = [];
    for (let i = 0; i < 4; i++) {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 1.2), metal());
      unit.position.y = (i - 1.5) * 0.5; group.add(unit);
      group.add(edges(unit.geometry, unit.position, 0.5));
      for (let j = 0; j < 5; j++) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), glow(j % 2 ? CYAN : 0x22c55e));
        led.position.set(-0.9 + j * 0.15, unit.position.y, 0.61); group.add(led); leds.push(led);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.02), glow(BLUE, 0.8));
      bar.position.set(0.5, unit.position.y, 0.61); group.add(bar);
    }
    update((t) => {
      group.rotation.y = -0.6 + Math.sin(t * 0.5) * 0.35;
      leds.forEach((l, i) => { l.visible = Math.sin(t * (4 + i % 3) + i) > -0.3; });
    });
  }
};

// ===== Création d'une scène dans un conteneur =====
function createScene(el) {
  const type = el.dataset.scene;
  if (!MODELS[type]) return;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, parseFloat(el.dataset.distance || 6.5));
  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(3, 4, 5); scene.add(key);
  const rim = new THREE.PointLight(CYAN, 30, 20); rim.position.set(-4, -2, 3); scene.add(rim);

  const pivot = new THREE.Group(); scene.add(pivot);
  const group = new THREE.Group(); pivot.add(group);
  const updates = [];
  MODELS[type](group, fn => updates.push(fn));

  // Le modèle s'incline selon la position de la souris
  const mouse = { x: 0, y: 0 };
  window.addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; }, { passive: true });

  const resize = () => {
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(el); resize();

  // Pause quand la scène n'est pas visible (économise la batterie)
  let visible = true, last = performance.now(), t = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(el);

  const loop = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (visible) {
      t += dt;
      updates.forEach(fn => fn(t, dt));
      pivot.rotation.y += (mouse.x * 0.6 - pivot.rotation.y) * 0.05;
      pivot.rotation.x += (mouse.y * 0.4 - pivot.rotation.x) * 0.05;
      group.position.y = Math.sin(t * 1.2) * 0.08;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(loop);
  };
  if (reduceMotion) { updates.forEach(fn => fn(1, 0)); renderer.render(scene, camera); }
  else requestAnimationFrame(loop);
}

document.querySelectorAll('[data-scene]').forEach(createScene);
})();
