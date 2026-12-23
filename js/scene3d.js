// ===== Moteur 3D du portfolio (Three.js) =====
// Un seul canvas WebGL, fixé derrière toute la page.
// Chaque page place son modèle avec <div data-scene="globe|shield|lock|orbit|server">.
//   - le modèle est entouré de milliers de particules simulées sur la carte graphique ;
//   - au défilement il se désintègre et ses particules deviennent un océan de données ;
//   - sur téléphone : version légère qui défile avec la page, figée en image si l'appareil est trop lent ;
//   - la souris repousse les particules, un clic déclenche une onde de choc ;
//   - un lien vers une autre page lance un passage en « hyperespace ».
// Réglage manuel pour tester : ajouter ?fx=high, ?fx=mid, ?fx=low ou ?fx=off à l'adresse.
// Script classique (pas de module local) pour fonctionner aussi en ouvrant le fichier directement.
(async () => {
const placeholder = document.querySelector('[data-scene]');
const forced = new URLSearchParams(location.search).get('fx');
if (!placeholder || forced === 'off') return;

// Sécurité téléphone : si la page s'est fermée brutalement pendant la 3D, on repart en qualité réduite,
// et au bout de trois fois on ne la relance plus sur cet appareil (?fx=low la réactive). Le témoin est retiré dès que la page est quittée normalement.
const RUN = 'fx3d-run', CRASH = 'fx3d-crash';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v = '1') => { try { localStorage.setItem(k, v); } catch (e) { /* stockage bloqué */ } }, del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* rien */ } } };
const phone = forced === 'low' || (!forced && (matchMedia('(pointer: coarse)').matches || innerWidth < 768));
if (phone) {
  if (forced) store.del(CRASH); else if (store.get(RUN)) store.set(CRASH, String((+store.get(CRASH) || 0) + 1));
  store.del(RUN);
  if (+store.get(CRASH) >= 3) return;
  if (document.readyState !== 'complete') await new Promise(r => { addEventListener('load', r, { once: true }); setTimeout(r, 2500); });   // le texte d'abord
}

let THREE;
for (const url of ['https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js', 'https://unpkg.com/three@0.160.0/build/three.module.min.js']) {
  try { THREE = await import(url); break; } catch (e) { /* on essaie l'adresse suivante */ }
}
if (!THREE) { console.warn('Three.js non chargé (pas de connexion ?)'); return; }

// ===== 1. Niveau de qualité selon l'appareil =====
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('motion-ok');   // motion-ok : voir main.js
const TIERS = {
  high: { grid: 192, dpr: 1.75, bloom: 5, msaa: 4, size: 1.0 },
  mid:  { grid: 136, dpr: 1.5,  bloom: 4, msaa: 4, size: 1.2 },
  low:  { grid: 64,  dpr: 1.25, bloom: 3, msaa: 0, size: 1.7 }
};
const saveData = navigator.connection && navigator.connection.saveData;
const tier = TIERS[forced] || ((phone || saveData) ? TIERS.low : (navigator.hardwareConcurrency || 4) >= 8 ? TIERS.high : TIERS.mid);

let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: phone ? 'default' : 'high-performance' }); } catch (e) { return; }
if (!renderer.capabilities.isWebGL2 || !(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))) { renderer.dispose(); return; }
renderer.autoClear = false;
let dpr = Math.min(devicePixelRatio || 1, tier.dpr);

const canvas = renderer.domElement;
canvas.id = 'fx3d-canvas';
canvas.setAttribute('aria-hidden', 'true');
document.body.prepend(canvas);
document.documentElement.classList.add('fx3d');
// Téléphone : le canvas défile avec la page au lieu de rester fixe, donc le défilement ne coûte rien
if (phone) document.documentElement.classList.add('fx3d-phone');

// ===== 2. Caméra, lumières, reflets =====
const CAM_Z = 12, FOV = 35;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
camera.position.z = CAM_Z;

const BLUE = new THREE.Color(0x3b82f6), CYAN = new THREE.Color(0x22d3ee), PALE = new THREE.Color(0xbfdbfe), GREEN = new THREE.Color(0x34d399);
const hdr = (c, k) => c.clone().multiplyScalar(k);

// Petit studio virtuel : ses panneaux lumineux se reflètent dans le métal
{
  const studio = new THREE.Scene();
  const panel = (color, k, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: hdr(new THREE.Color(color), k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
  };
  studio.background = new THREE.Color(0x030814);
  panel(0xdbeafe, 9, 5, 1.2, 0, 6, 3);
  panel(0x3b82f6, 14, 1, 7, -6, 0, 2);
  panel(0x22d3ee, 6, 0.7, 6, 6, 1, 1);
  panel(0x6366f1, 6, 6, 1.5, 0, -6, -1);
  panel(0xffffff, 5, 1.2, 1.2, 3, 3, 6);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.03).texture;
  pmrem.dispose();
}
const keyLight = new THREE.DirectionalLight(0xdbeafe, 1.6); keyLight.position.set(3, 5, 6); scene.add(keyLight);
const mouseLight = new THREE.PointLight(0x38bdf8, 0, 9, 1.6); scene.add(mouseLight);   // suit la souris

// ===== 3. Variables partagées par tous les shaders =====
const U = {
  uTime: { value: 0 }, uHero: { value: new THREE.Matrix4() }, uView: { value: new THREE.Vector2(1, 1) },
  uDisp: { value: 0 },      // 0 = modèle entier, 1 = tout est devenu océan
  uDissolve: { value: 1.1 },// désintégration de la matière du modèle
  uScroll: { value: 0 }, uWarp: { value: 0 }, uKepler: { value: 0 },
  uRay: { value: new THREE.Vector3(0, 0, -1) }, uMouseVel: { value: new THREE.Vector3() }, uMouseOn: { value: 0 },
  uShockO: { value: new THREE.Vector3() }, uShockT: { value: 9 }
};

const NOISE = `
float hash31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return vnoise(p)*.55+vnoise(p*2.1+7.)*.3+vnoise(p*4.3+3.)*.15; }`;

// ===== 4. Matériaux =====
// Tous les matériaux du modèle peuvent se désintégrer, avec un bord incandescent.
function dissolvable(mat, rim = 0) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uDissolve = U.uDissolve; s.uniforms.uTime = U.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj = position;
        #ifdef USE_INSTANCING
          vObj += instanceMatrix[3].xyz;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform float uDissolve, uTime;\n${NOISE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float dn = smoothstep(.2,.8,fbm(vObj*2.6)) ;
        if (dn < uDissolve) discard;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        ${rim ? `float fr = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 3.);
        gl_FragColor.rgb += vec3(.05,.32,.95) * fr * ${rim.toFixed(2)};
        float sweep = fract(vObj.y*.22 - uTime*.13);
        gl_FragColor.rgb += vec3(.05,.5,.9) * smoothstep(.965,1.,sweep) * .55;` : ''}
        gl_FragColor.rgb += vec3(.12,.7,1.) * 7. * (1.-smoothstep(uDissolve, uDissolve+.07, dn)) * step(.001, uDissolve);`);
  };
  mat.customProgramCacheKey = () => 'dissolve' + rim;
  return mat;
}
// Sur téléphone, un métal plus simple : bien plus léger à calculer
const metal = (color = 0x16306e, rough = 0.28) => dissolvable(phone ? new THREE.MeshStandardMaterial({ color, metalness: 0.95, roughness: rough, envMapIntensity: rough > 0.35 ? 1 : 2.2 }) : new THREE.MeshPhysicalMaterial({ color, metalness: 0.95, roughness: rough, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: rough > 0.35 ? 1 : 2.2 }), 1.1);
const chrome = () => dissolvable(new THREE.MeshStandardMaterial({ color: 0xc7d6ee, metalness: 1, roughness: 0.12, envMapIntensity: 1.8 }), 0.5);
const neon = (c, k = 3) => dissolvable(new THREE.MeshBasicMaterial({ color: hdr(c, k) }));

// Matériau écrit à la main, additif, qui disparaît avec le modèle
const fx = (fragmentShader, uniforms = {}, vertexBody = '', opts = {}) => new THREE.ShaderMaterial({
  uniforms: { ...uniforms, uTime: U.uTime, uDissolve: U.uDissolve, uRay: U.uRay, uMouseOn: U.uMouseOn, uShockO: U.uShockO, uShockT: U.uShockT },
  vertexShader: `varying vec2 vUv; varying vec3 vP, vN, vW, vV;
    void main(){ vUv=uv; vP=position; vec3 pos=position; ${vertexBody}
      vec4 w=modelMatrix*vec4(pos,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz);
      gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform float uTime,uDissolve,uMouseOn,uShockT; uniform vec3 uRay,uShockO; varying vec2 vUv; varying vec3 vP, vN, vW, vV;\n${NOISE}\n${fragmentShader}`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...opts
});
const FADE = 'clamp(1.-uDissolve*1.3,0.,1.)';

// Câble lumineux parcouru par des paquets de données
const cable = (curve, radius, color, speed, offset) => new THREE.Mesh(
  new THREE.TubeGeometry(curve, 64, radius, 6),
  fx(`uniform vec3 c; uniform float s,o; void main(){
      float d=fract(vUv.x-uTime*s+o); float head=pow(d,14.)*7.; float base=.22*sin(vUv.x*3.1416);
      gl_FragColor=vec4(c*(head+base)*${FADE},1.); }`, { c: { value: color }, s: { value: speed }, o: { value: offset } }));

// ===== 5. Modèles =====
const latLon = (lat, lon, r) => {
  const phi = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
};
const roundedRect = (w, h, r) => {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
};
const slab = (w, h, d, r, b = 0.03) => {
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 2 * b, h - 2 * b, r), { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 10 });
  g.center(); return g;
};
const add = (parent, geo, mat, x = 0, y = 0, z = 0, sample = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.userData.sample = sample; parent.add(m); return m;
};
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

// Terres émergées, grille de 1,5° (données Natural Earth, domaine public)
const LAND = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPj/z////3EAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/++f///wcAAPADgAEAAOADAAAAAAAAAAAAAAAg3N4f/v///wcAAB8AAAAAAAA4AAAAAAAAAAAAAAADAOAH/P///wcAAA4AAAAAAAAwAAAAAAAAAAAAAAC8cQwBAP///wcAAAAAAIAHAMD/DwDwAAAAAAAAAOAAAAAAAPz//wMAAAAAAGAAAPz/AQAAAAAAAAAAAOBdc/MDAPj//wEAAAAAABjAwP///z9gAAAAA4AAAED8A/P/AOD//wEAAAAAADjg/v///z//HwCAAPj/A0/8X4PwB/D//wAAAOA/AADh/v///////wM+A/7///8Pw56BB+D/DwAAAPz/Y+zf/f//////////N/D///////+Bf/D/AQAAAP7/x////v//////////GP7//////7/wJ+AfAH4AAD9++P//////////////AOD//////88GH8AfAAwAwJ////////////////9/APz//////wNxDIAPAAAA8M///////////////98/APzf/////wHwAwAGAAAA+M///////////////+ADAPAB+P///wHwMwAAAAAA8A//////////////ZBgAAIACgP///wPgfwAAAAAQAAf///////////8fAA4AACAAAP///z/gfwAAAAAwYMf///////////8PAB8AAAQAAP7////5/wMAAABoQOj///////////8DAA8AAAAAgPz////5/wcAAADs+P////////////9/AAcAAAAAAPj////7/wMAAADg+f////////////9/AAEAAAAAAPj/////zwAAAAAw/v////////////+/AAAAAAAAAPD/////Gw4AAACg//////////////8fAAAAAAAAAOD/////HxAAAADA//////////////8fAAAAAAAAAOD//////wAAAACA//9P/vj///////8PAAAAAAAAAOD/////EwAAAACA//wHfPz////////HAAAAAAAAAOD/////AQAAAAD8g/EH8Pj////////gAAAAAAAAAOD/////AAAAAAD8Aebn+fH//////z8AAAAAAAAAAOD///9/AAAAAAD8AGT8//H//////xpgAAAAAAAAAMD///8/AAAAAAD8AMT8//H/////fzggAAAAAAAAAID///8fAAAAAABwdAD8/////////zE4AAAAAAAAAID///8fAAAAAACwfwBD/////////zA/AAAAAAAAAAD+//8PAAAAAAD4fwAA/////////wAHAAAAAAAAAAD8//8DAAAAAAD8/2OA/////////4EAAAAAAAAAAADo//8DAAAAAAD8/+///////////wEAAAAAAAAAAADo/wkCAAAAAAD+//////z//////wEAAAAAAAAAAADYfwACAAAAAID///8///n//////wEAAAAAAAAAAACgfwAWAAAAAMD///9//+H//////wAAAAAAAAAAAAAgfwAAAAAAAMD///9//jPg////fwAAAAAAAAAAAAAAfgAAAAAAAOD//////H/A////PwEAAAAAAAAAAAAAfAAIAAAAAOD//////f/A/+f/BwAAAAAAAAAAAAAAfDBwAAAAAOD/////+X8A/sN/AAAAAAAAAAAAAAAA+DgAAwAAAOD/////+T8A/oB/AwAAAAAAAAAAAAAA4B8AAAAAAOD/////8x8AfoB/AAMAAAAAAAAAAAAAgPwAAAAAAOD/////8wcAPoD+AAEAAAAAAAAAAAAAAPgBAAAAAOD/////7wEAHAD+AQEAAAAAAAAAAAAAAMAAAAAAAOD/////PwAAHAD8AQQAAAAAAAAAAAAAAICAAgAAAMD/////HwMAGADgAAoAAAAAAAAAAAAAAADBfgAAAID//////wMAGABAAAAAAAAAAAAAAAAAAADy/wAAAID//////wEAIAAGAAwAAAAAAAAAAAAAAADw/wEAAAD//////wEAIAAIAAgAAAAAAAAAAAAAAADw/x8AAAD8+P///wAAAAAZYAAAAAAAAAAAAAAAAADg/z8AAAAAwP///wAAAAAbMAAAAAAAAAAAAAAAAADw/z8AAAAAwP//fwAAAAAWfAAAAAAAAAAAAAAAAAD4/38AAAAAwP//HwAAAAAcficAAAAAAAAAAAAAAAD8//8BAAAAwP//DwAAAAAYPiABAAAAAAAAAAAAAAD8//8DAAAAwP//BwAAAAA4vgEaAAAAAAAAAAAAAAD8//8/AAAAgP//BwAAAABwEBL+AAAAAAAAAAAAAAD8////AAAAAP//AwAAAABgAADwAQAAAAAAAAAAAAD8////AQAAAP//AwAAAADABADyAwEAAAAAAAAAAAD4////AQAAAP7/AwAAAAAAHADwBgQAAAAAAAAAAADw////AAAAAP7/BwAAAAAAAAQADAAAAAAAAAAAAADw//9/AAAAAP7/BwAAAAAAAAAAAAAAAAAAAAAAAADg//9/AAAAAP7/BwAAAAAAAICHAAAAAAAAAAAAAADg//8/AAAAAP//BwEAAAAAANDHAAAAAAAAAAAAAADA//8/AAAAAP//hwMAAAAAAPjHAQAAAAAAAAAAAAAA//8/AAAAAP//4QEAAAAAAPzfAQAAAAAAAAAAAAAA/v8/AAAAAP//4AEAAAAAAP7/AwAAAAAAAAAAAAAA/v8fAAAAAP5/wAAAAAAAgP//ByAAAAAAAAAAAAAA/v8fAAAAAP7/4AAAAAAA4P//D0AAAAAAAAAAAAAA/v8HAAAAAPz/4AAAAAAA8P//HwAAAAAAAAAAAAAA/v8AAAAAAPx/YAAAAAAA8P//PwAAAAAAAAAAAAAA/v8AAAAAAPw/AAAAAAAA8P//PwAAAAAAAAAAAAAA/v8AAAAAAPw/AAAAAAAA8P//PwAAAAAAAAAAAAAA/38AAAAAAPgfAAAAAAAA4P//PwAAAAAAAAAAAAAA/z8AAAAAAPAPAAAAAAAA4P//PwAAAAAAAAAAAAAA/x8AAAAAAPAHAAAAAAAA4B/+PwAAAAAAAAAAAAAA/w8AAAAAAPABAAAAAAAA4Af0HwAAAAAAAAAAAAAA/wMAAAAAAAAAAAAAAAAAAADwDwAIAAAAAAAAAACA/wMAAAAAAAAAAAAAAAAAAADgDwAQAAAAAAAAAACA/wEAAAAAAAAAAAAAAAAAAADAAgBwAAAAAAAAAACAfwAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAACAHwAAAAAAAAAAAAAAAAAAAAAABgAQAAAAAAAAAACAHwAAAAAAAAAAAAAAAAAAAAAABgAMAAAAAAAAAADADwAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAADABwAAAAAAAAAAAAAAAAAAAAAAAIADAAAAAAAAAADADwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADABwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAgwEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACABwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

// Chaque modèle renvoie { update, extra, kepler, drag }.
// extra(i) peut fournir une position de particule à la place d'un point pris sur la surface.
const MODELS = {
  // --- Globe : vrais continents en particules, Dakar relié au monde ---
  globe(g) {
    const R = 1.62, bits = Uint8Array.from(atob(LAND), c => c.charCodeAt(0));
    const isLand = (lat, lon) => { const i = Math.min(119, Math.floor((90 - lat) / 1.5)) * 240 + Math.floor((lon + 180) / 1.5) % 240; return bits[i >> 3] >> (i & 7) & 1; };
    add(g, new THREE.SphereGeometry(R * 0.985, 64, 64), dissolvable(new THREE.MeshStandardMaterial({ color: 0x050d24, metalness: 0.6, roughness: 0.5, envMapIntensity: 0.9 }), 0.7));
    add(g, new THREE.SphereGeometry(R * 1.16, 48, 48), fx(`void main(){ float f=pow(clamp(dot(vN,-vV),0.,1.),2.6); gl_FragColor=vec4(vec3(.06,.36,1.)*f*2.4*${FADE},1.); }`, {}, '', { side: THREE.BackSide }));
    const dakar = latLon(14.7, -17.4, R);
    const beacon = add(g, new THREE.PlaneGeometry(0.9, 0.9), fx(`void main(){ float r=length(vUv-.5)*2.; float w=0.;
        for(int i=0;i<3;i++){ float t=fract(uTime*.45+float(i)/3.); w+=exp(-pow((r-t)/.035,2.))*(1.-t); }
        gl_FragColor=vec4(vec3(.1,.85,1.)*(w*1.6+exp(-r*r*90.)*7.)*${FADE},1.); }`));
    beacon.position.copy(dakar).multiplyScalar(1.012); beacon.lookAt(dakar.clone().multiplyScalar(3));
    add(g, new THREE.CylinderGeometry(0.004, 0.02, 0.9, 8, 1, true), fx(`void main(){ gl_FragColor=vec4(vec3(.1,.8,1.)*(1.-vUv.y)*2.2*${FADE},1.); }`))
      .position.copy(dakar).multiplyScalar(1 + 0.45 / R);
    g.children[g.children.length - 1].quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dakar.clone().normalize());
    [[48.8, 2.3], [40.7, -74], [5.3, -4], [35.7, 139.7], [-23.5, -46.6], [51.5, -0.1], [30, 31.2], [45.5, -73.6], [-26.2, 28], [25.2, 55.3], [33.6, -7.6]].forEach(([la, lo], i) => {
      const end = latLon(la, lo, R), lift = 1 + 0.22 * dakar.distanceTo(end) / R;
      const a = dakar.clone().lerp(end, 0.25).normalize().multiplyScalar(R * lift), b = dakar.clone().lerp(end, 0.75).normalize().multiplyScalar(R * lift);
      g.add(cable(new THREE.CubicBezierCurve3(dakar, a, b, end), 0.007, i % 3 ? CYAN : PALE, 0.28 + (i % 4) * 0.05, i * 0.37));
      add(g, new THREE.SphereGeometry(0.022, 10, 10), neon(CYAN, 4)).position.copy(end);
    });
    const face = -Math.atan2(dakar.x, dakar.z);
    return {
      extra: (i) => {
        if (i % 9 === 0) { const a = rnd(Math.PI * 2), r = R * rnd(1.42, 1.62); return [Math.cos(a) * r, Math.sin(a) * r * 0.32, Math.sin(a) * r * 0.95]; }
        for (;;) { const y = rnd(-1, 1), lat = Math.asin(y) * 180 / Math.PI, lon = rnd(-180, 180); if (isLand(lat, lon)) return latLon(lat, lon, R * 1.006).toArray(); }
      },
      update: (t) => { g.rotation.set(0.22, face - Math.sin(t * 0.16) * 0.6, 0); }
    };
  },

  // --- Bouclier : métal, anneaux de scan et champ de force hexagonal ---
  shield(g) {
    const outline = (k) => { const s = new THREE.Shape(); s.moveTo(0, 1.4 * k);
      s.bezierCurveTo(0.5 * k, 1.15 * k, 0.9 * k, 1.1 * k, 1.15 * k, 1.1 * k); s.bezierCurveTo(1.15 * k, 0.2 * k, 0.95 * k, -0.8 * k, 0, -1.4 * k);
      s.bezierCurveTo(-0.95 * k, -0.8 * k, -1.15 * k, 0.2 * k, -1.15 * k, 1.1 * k); s.bezierCurveTo(-0.9 * k, 1.1 * k, -0.5 * k, 1.15 * k, 0, 1.4 * k); return s; };
    const ext = (s, d, b) => { const x = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 6, curveSegments: 40 }); x.translate(0, 0, -d / 2); return x; };
    const frame = outline(1); frame.holes.push(outline(0.8));
    add(g, ext(frame, 0.34, 0.06), metal(0x24489c, 0.2), 0, 0, 0, 3);
    add(g, ext(outline(0.8), 0.16, 0.02), metal(0x0a1a44, 0.38), 0, 0, 0, 1);
    const rim = new THREE.CatmullRomCurve3(outline(0.8).getSpacedPoints(140).slice(0, -1).map(p => new THREE.Vector3(p.x, p.y, 0.2)), true);
    add(g, new THREE.TubeGeometry(rim, 220, 0.014, 8, true), neon(BLUE, 5));
    const tick = new THREE.CurvePath();
    tick.add(new THREE.LineCurve3(new THREE.Vector3(-0.42, 0.06, 0.2), new THREE.Vector3(-0.1, -0.3, 0.2)));
    tick.add(new THREE.LineCurve3(new THREE.Vector3(-0.1, -0.3, 0.2), new THREE.Vector3(0.5, 0.42, 0.2)));
    tick.curves.forEach(c => add(g, new THREE.TubeGeometry(c, 2, 0.065, 12), neon(CYAN, 2.6)));
    [[-0.42, 0.06], [-0.1, -0.3], [0.5, 0.42]].forEach(([x, y]) => add(g, new THREE.SphereGeometry(0.065, 16, 16), neon(CYAN, 2.6), x, y, 0.2));
    const rings = [0, 1, 2].map(i => { const r = add(g, new THREE.TorusGeometry(1.75 + i * 0.22, 0.007, 6, 160), neon(i === 1 ? CYAN : BLUE, 2.6)); r.rotation.x = Math.PI / 2; return r; });
    add(g, new THREE.SphereGeometry(2.15, 64, 48), fx(`
      float hex(vec2 p){ p=abs(p); return max(dot(p,vec2(.5,.8660254)),p.x); }
      void main(){
        vec2 q=vec2(vUv.x*56.,vUv.y*32.3), r=vec2(1.,1.7320508), h=r*.5; vec2 a=mod(q,r)-h, b=mod(q-h,r)-h; vec2 gv=dot(a,a)<dot(b,b)?a:b;
        float line=smoothstep(.43,.5,hex(gv));
        vec3 rel=vW-cameraPosition; float md=length(rel-uRay*dot(rel,uRay));
        float hot=exp(-md*md*3.2)*uMouseOn, sd=distance(vW,uShockO); hot+=exp(-pow((sd-uShockT*7.)/.45,2.))*max(0.,1.-uShockT)*2.;
        float f=pow(1.-abs(dot(vN,vV)),4.); float pole=smoothstep(.0,.16,vUv.y)*smoothstep(1.,.84,vUv.y);
        gl_FragColor=vec4(vec3(.08,.45,1.)*(line*(hot*1.5+f*.6)+hot*.09+f*.12)*pole*${FADE},1.); }`, {}, '', { side: THREE.FrontSide }));
    return {
      extra: (i) => i % 5 === 0 ? (() => { const a = rnd(Math.PI * 2), r = rnd(1.75, 2.5); return [Math.cos(a) * r, rnd(-0.05, 0.05) - 0.1, Math.sin(a) * r]; })() : null,
      update: (t) => { g.rotation.y = Math.sin(t * 0.5) * 0.5; rings.forEach((r, i) => { r.position.y = Math.sin(t * 0.9 + i * 0.7) * 1.35; }); }
    };
  },

  // --- Cadenas : s'ouvre au survol, entouré d'anneaux de bits ---
  lock(g) {
    add(g, slab(1.9, 1.6, 0.72, 0.26, 0.07), metal(0x1d3f90, 0.22), 0, -0.55, 0, 3);
    add(g, slab(1.55, 1.25, 0.1, 0.2, 0.03), metal(0x0a1a44, 0.42), 0, -0.55, 0.36, 1);
    const keyMat = new THREE.MeshBasicMaterial({ color: hdr(CYAN, 4) }); dissolvable(keyMat);
    add(g, new THREE.CylinderGeometry(0.15, 0.15, 0.04, 40).rotateX(Math.PI / 2), keyMat, 0, -0.45, 0.42);
    add(g, new THREE.BoxGeometry(0.1, 0.36, 0.04), keyMat, 0, -0.68, 0.42);
    const halo = add(g, new THREE.TorusGeometry(0.3, 0.012, 8, 80), keyMat, 0, -0.55, 0.42);
    const shackle = new THREE.Group(), steel = chrome(); g.add(shackle);
    add(shackle, new THREE.TorusGeometry(0.58, 0.125, 24, 72, Math.PI), steel, 0, 0, 0, 2);
    [-0.58, 0.58].forEach(x => add(shackle, new THREE.CylinderGeometry(0.125, 0.125, 0.6, 28), steel, x, -0.3, 0, 1));
    const N = 132, bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.1, 0.012), dissolvable(new THREE.MeshBasicMaterial()), N), o = new THREE.Object3D();
    const orbit = new THREE.Group(); orbit.rotation.set(0.35, 0, 0.18); orbit.add(bits); g.add(orbit);
    for (let i = 0; i < N; i++) {
      const row = i % 3, a = Math.floor(i / 3) / 44 * Math.PI * 2, one = Math.random() > 0.5;
      o.position.set(Math.cos(a) * 1.85, (row - 1) * 0.16, Math.sin(a) * 1.85); o.rotation.y = -a + Math.PI / 2; o.scale.set(one ? 0.6 : 1.4, one ? 1 : 0.6, 1); o.updateMatrix();
      bits.setMatrixAt(i, o.matrix); bits.setColorAt(i, hdr(one ? CYAN : BLUE, one ? 2.6 : 1.2));
    }
    let open = 0; const col = new THREE.Color();
    return {
      extra: (i) => i % 6 === 0 ? (() => { const a = rnd(Math.PI * 2), r = rnd(1.7, 2.4); return [Math.cos(a) * r, Math.sin(a) * r * 0.36 + rnd(-0.1, 0.1), Math.sin(a) * r]; })() : null,
      update: (t, dt, s) => {
        const want = s.hover || (t % 9 > 6.6) ? 1 : 0; open += (want - open) * Math.min(1, dt * 5);
        shackle.position.y = 0.42 + open * 0.34; shackle.rotation.y = open * 0.75;
        keyMat.color.copy(col.copy(CYAN).lerp(GREEN, open)).multiplyScalar(4);
        halo.scale.setScalar(1 + open * 0.25 + Math.sin(t * 3) * 0.04);
        orbit.rotation.y = t * 0.25; g.rotation.y = Math.sin(t * 0.45) * 0.45; g.rotation.x = 0.06;
      }
    };
  },

  // --- Trou noir : disque d'accrétion autour de la photo ---
  orbit(g) {
    const TILT = 0.4;
    const ring = new THREE.RingGeometry(1.25, 2.75, 160, 24); ring.rotateX(-Math.PI / 2);
    add(g, ring, fx(`
      float streak(float r,float a,float t){ float w=2.6/pow(r,1.5); float x=a+t*w; return fbm(vec3(cos(x)*1.6,sin(x)*1.6,r*9.)); }
      void main(){
        float r=length(vP.xz), a=atan(vP.z,vP.x);
        float p1=fract(uTime*.09), p2=fract(p1+.5); float n=mix(streak(r,a,p1*11.),streak(r,a,p2*11.+4.),abs(p1*2.-1.));
        float edge=smoothstep(1.25,1.36,r)*smoothstep(2.75,1.5,r); float dop=1.+.65*sin(a+1.57+1.57);
        vec3 c=mix(vec3(.04,.2,1.),vec3(.35,.85,1.),smoothstep(2.1,1.3,r));
        gl_FragColor=vec4(c*pow(n,2.2)*edge*dop*3.4*${FADE},1.); }`, {}, '', { side: THREE.DoubleSide }));
    // Lumière du disque arrière courbée autour du trou noir : toujours face à nous
    const lens = add(g, new THREE.PlaneGeometry(5, 5), fx(`void main(){ vec2 p=(vUv-.5)*5.; float r=length(p); float a=atan(p.y,p.x);
        float ph=exp(-pow((r-1.13)/.022,2.))*2.6; float arc=smoothstep(1.1,1.16,r)*exp(-(r-1.16)*4.2)*(.35+.65*smoothstep(-.35,.9,p.y/r));
        float n=.55+.8*fbm(vec3(cos(a+uTime*.35)*2.,sin(a+uTime*.35)*2.,r*7.));
        gl_FragColor=vec4((vec3(.5,.85,1.)*ph+vec3(.06,.35,1.)*arc*n*1.15)*(1.-.45*p.x/r)*${FADE},1.); }`));
    lens.rotation.x = -TILT;
    return {
      kepler: 1.5, front: true,
      extra: () => { const r = 1.3 + Math.pow(Math.random(), 1.7) * 1.45, a = rnd(Math.PI * 2); return [Math.cos(a) * r, (Math.random() - 0.5) * 0.09 * r, Math.sin(a) * r]; },
      update: (t) => { g.rotation.set(TILT, 0, Math.sin(t * 0.3) * 0.06 - 0.12); }
    };
  },

  // --- Datacenter : trois baies de serveurs reliées par des câbles lumineux ---
  server(g) {
    const unitGeo = slab(1.3, 0.29, 1.0, 0.03, 0.02), unitMat = metal(0x1a3478, 0.3), dark = metal(0x081230, 0.45), o = new THREE.Object3D(), leds = [];
    const tops = [];
    [[-1.62, -0.35, 0.5, 7], [0, 0.35, 0, 9], [1.62, -0.35, -0.5, 7]].forEach(([x, z, ry, n]) => {
      const rack = new THREE.Group(); rack.position.set(x, 0, z); rack.rotation.y = ry; g.add(rack);
      const H = n * 0.34 + 0.16, base = -1.62;
      [-0.73, 0.73].forEach(px => add(rack, slab(0.09, H, 1.12, 0.02, 0.015), dark, px, base + H / 2, 0, 1));
      [base, base + H].forEach(y => add(rack, slab(1.55, 0.07, 1.12, 0.02, 0.015), dark, 0, y, 0, 1));
      add(rack, new THREE.BoxGeometry(1.5, 0.018, 0.02), neon(CYAN, 3.5), 0, base + H + 0.005, 0.57);
      const units = new THREE.InstancedMesh(unitGeo, unitMat, n); rack.add(units);
      rack.updateMatrix(); tops.push(new THREE.Vector3(0, base + H + 0.04, 0).applyMatrix4(rack.matrix));
      for (let i = 0; i < n; i++) {
        const y = base + 0.25 + i * 0.34;
        o.position.set(0, y, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); units.setMatrixAt(i, o.matrix);
        for (let j = 0; j < 14; j++) {
          const led = j < 6; o.position.set(led ? -0.56 + j * 0.065 : -0.1 + (j - 6) * 0.09, y + (led ? 0.05 : 0), 0.507); o.scale.set(led ? 0.028 : 0.055, led ? 0.028 : 0.15, 0.01);
          o.updateMatrix(); leds.push([rack.matrix.clone().multiply(o.matrix), led]);
        }
      }
    });
    const ledGeo = new THREE.BoxGeometry(1, 1, 1), seeds = new Float32Array(leds.length * 2);
    leds.forEach(([, led], i) => { seeds[i * 2] = Math.random(); seeds[i * 2 + 1] = led ? 1 : 0; });
    ledGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 2));
    const ledMesh = new THREE.InstancedMesh(ledGeo, new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uDissolve: U.uDissolve, uShockT: U.uShockT },
      vertexShader: `attribute vec2 aSeed; varying vec2 vS; varying float vY; void main(){ vS=aSeed; vec4 p=instanceMatrix*vec4(position,1.); vY=p.y; gl_Position=projectionMatrix*modelViewMatrix*p; }`,
      fragmentShader: `uniform float uTime,uDissolve,uShockT; varying vec2 vS; varying float vY; void main(){
        if(vS.x<uDissolve) discard;
        float b=step(.35,fract(sin(floor(uTime*(3.+vS.x*7.))*12.9+vS.x*78.2)*43758.5));
        vec3 led=mix(vec3(.05,.9,.45),vec3(.05,.7,1.),step(.45,vS.x))*b*4.5;
        float wave=pow(.5+.5*sin(vY*2.4-uTime*2.6+vS.x*.9),6.); vec3 bay=vec3(.02,.14,.5)*(.35+wave*3.2);
        gl_FragColor=vec4(mix(bay,led,vS.y)*(1.+4.*max(0.,1.-uShockT*1.5)),1.); }`
    }), leds.length);
    leds.forEach(([m], i) => ledMesh.setMatrixAt(i, m)); g.add(ledMesh);
    [[0, 1], [1, 2], [0, 2]].forEach(([a, b], i) => { for (let k = 0; k < 3; k++) {
      const A = tops[a].clone(), B = tops[b].clone(); A.z += (k - 1) * 0.22; B.z += (k - 1) * 0.22;
      const up = i === 2 ? 1.9 : 0.75 + k * 0.12;
      g.add(cable(new THREE.CubicBezierCurve3(A, A.clone().setY(A.y + up), B.clone().setY(B.y + up), B), 0.008, k === 1 ? PALE : CYAN, 0.3 + k * 0.11, i * 0.3 + k * 0.4));
    } });
    return {
      extra: (i) => i % 4 === 0 ? [rnd(-2.6, 2.6), -1.68, rnd(-1.6, 1.9)] : null,
      update: (t) => { g.rotation.set(0.16, Math.sin(t * 0.32) * 0.38, 0); }
    };
  }
};

// ===== 6. Mise en place du modèle =====
const type = MODELS[placeholder.dataset.scene] ? placeholder.dataset.scene : 'shield';
const pivot = new THREE.Group(), model = new THREE.Group(); pivot.add(model); scene.add(pivot);
const hero = MODELS[type](model);
U.uKepler.value = hero.kepler || 0;

// Point aléatoire sur les surfaces du modèle (proportionnel à l'aire)
function surfaceSampler(root) {
  const tris = [], cum = []; let sum = 0; const inv = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), im = new THREE.Matrix4();
  root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert();
  root.traverse(o => {
    const weight = o.isInstancedMesh && o.material.isMeshStandardMaterial ? 1 : o.userData.sample; if (!weight) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position;
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      m.multiplyMatrices(inv, o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(k, im); m.multiply(im); }
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i).applyMatrix4(m); b.fromBufferAttribute(p, i + 1).applyMatrix4(m); c.fromBufferAttribute(p, i + 2).applyMatrix4(m);
        const e = b.clone().sub(a), f = c.clone().sub(a), n = e.clone().cross(f), area = n.length(); if (area < 1e-9) continue;
        sum += area * weight; cum.push(sum); tris.push([a.clone(), e, f, n.divideScalar(area)]);
      }
    }
  });
  if (!tris.length) return null;
  return () => {
    const r = Math.random() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const k = lo + hi >> 1; if (cum[k] < r) lo = k + 1; else hi = k; }
    const [p, e, f, n] = tris[lo]; let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    return p.clone().addScaledVector(e, u).addScaledVector(f, v).addScaledVector(n, 0.012 + Math.pow(Math.random(), 6) * 0.35).toArray();
  };
}

// ===== 7. Particules simulées sur la carte graphique =====
const G = tier.grid, COUNT = G * G;
const floatType = renderer.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType;
const shapeData = new Float32Array(COUNT * 4), startData = new Float32Array(COUNT * 4);
{
  model.rotation.set(0, 0, 0);
  const pick = surfaceSampler(model);
  for (let i = 0; i < COUNT; i++) {
    const p = (hero.extra && hero.extra(i)) || pick();
    shapeData.set([p[0], p[1], p[2], Math.random()], i * 4);
    const a = rnd(Math.PI * 2), y = rnd(-1, 1), r = rnd(4, 11), s = Math.sqrt(1 - y * y);
    startData.set(reduceMotion ? [0, 0, 0, 0] : [Math.cos(a) * s * r, y * r * 0.7, Math.sin(a) * s * r, 0], i * 4);
  }
}
const dataTex = (d) => { const t = new THREE.DataTexture(d, G, G, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
const simTarget = () => new THREE.WebGLRenderTarget(G, G, { type: floatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
let offA = simTarget(), offB = simTarget(), velA = simTarget(), velB = simTarget();

// Position visée par chaque particule : sur le modèle, ou dans l'océan de données
const TARGET = `
uniform sampler2D tShape; uniform mat4 uHero; uniform vec2 uView; uniform float uTime,uDisp,uScroll,uWarp,uKepler;
const float SHARE=.72;
vec3 aim(vec2 uv, out float prog, out float fade, out float seed){
  vec4 s=texture2D(tShape,uv); seed=s.w; float k=min(seed/SHARE,1.);
  prog = seed>SHARE ? 1. : smoothstep(k*.55,k*.55+.45,uDisp);
  vec3 h=s.xyz;
  if(uKepler>0.){ float r=length(h.xz), a=-uTime*uKepler/pow(r,1.5), c=cos(a), n=sin(a); h.xz=mat2(c,n,-n,c)*h.xz; }
  h=(uHero*vec4(h,1.)).xyz;
  float zf=fract(uv.y+uScroll*.35+uTime*.012), z=mix(-22.,7.,zf);
  float x=(uv.x-.5)*uView.x*2.5*(${CAM_Z.toFixed(1)}-z)/${CAM_Z.toFixed(1)};
  float y=-uView.y*1.02 - (z<0. ? 0. : z*.05) + sin(x*.55+uTime*.5)*.34 + sin(z*.6-uTime*.4+x*.2)*.42 + sin(x*1.7+z*1.3+uTime*.9)*.12 - z*z*.0012;
  y -= max(0.,-z)*.035;
  vec3 o=vec3(x,y,z);
  fade = mix(1., smoothstep(0.,.35,zf)*smoothstep(1.,.86,zf), prog);
  float m=sin(prog*3.14159);
  vec3 swirl=vec3(sin(seed*91.+uTime*.6),cos(seed*57.+uTime*.5),sin(seed*133.))*m*1.7;
  vec3 p=mix(h,o,prog*prog*(3.-2.*prog))+swirl;
  p.xy*=1.+uWarp*uWarp*(1.+seed*4.); p.z+=uWarp*uWarp*seed*9.;
  return p;
}`;
const targetU = { uHero: U.uHero, uView: U.uView, uTime: U.uTime, uDisp: U.uDisp, uScroll: U.uScroll, uWarp: U.uWarp, uKepler: U.uKepler, tShape: { value: dataTex(shapeData) } };

const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadScene = new THREE.Scene();
const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)));
quad.frustumCulled = false; quadScene.add(quad);
const pass = (fragmentShader, uniforms, opts) => new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, depthTest: false, depthWrite: false, ...opts });
const draw = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };

const velMat = pass(`${TARGET}
  uniform sampler2D tOff,tVel; uniform vec3 uRay,uMouseVel,uShockO,uCam; uniform float uMouseOn,uShockT,uDt,uK;
  void main(){
    vec3 o=texture2D(tOff,vUv).xyz, v=texture2D(tVel,vUv).xyz; float pr,fa,se; vec3 p=aim(vUv,pr,fa,se)+o;
    float k=uK*(.6+se*.8); vec3 a=-k*o-1.15*sqrt(k)*v;
    vec3 rel=p-uCam, d=rel-uRay*dot(rel,uRay); float f=exp(-dot(d,d)/.42)*uMouseOn; vec3 nd=d/(length(d)+.05);
    a+=(nd*17.+cross(uRay,nd)*15.+uMouseVel*2.2)*f;
    vec3 sd=p-uShockO; float r=length(sd); a+=sd/(r+.1)*exp(-pow((r-uShockT*8.)/.7,2.))*max(0.,1.-uShockT)*62.;
    a+=sin(p.yzx*2.3+uTime*.8+se*6.)*.35;
    v+=a*uDt; float l=length(v); if(l>14.) v*=14./l;
    gl_FragColor=vec4(v,1.); }`,
  { ...targetU, tOff: { value: null }, tVel: { value: null }, uRay: U.uRay, uMouseVel: U.uMouseVel, uMouseOn: U.uMouseOn, uShockO: U.uShockO, uShockT: U.uShockT, uCam: { value: camera.position }, uDt: { value: 0 }, uK: { value: 1 } });
const offMat = pass('uniform sampler2D tOff,tVel; uniform float uDt; void main(){ gl_FragColor=vec4(texture2D(tOff,vUv).xyz+texture2D(tVel,vUv).xyz*uDt,1.); }', { tOff: { value: null }, tVel: { value: null }, uDt: { value: 0 } });
const copyMat = pass('uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,vUv); }', { t: { value: dataTex(startData) } });
draw(copyMat, offA);
renderer.setRenderTarget(velA); renderer.setClearColor(0x000000, 0); renderer.clear();

const pointGeo = new THREE.BufferGeometry();
{
  const ref = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) ref.set([(i % G + 0.5) / G, (Math.floor(i / G) + 0.5) / G, 0], i * 3);
  pointGeo.setAttribute('position', new THREE.BufferAttribute(ref, 3));
}
const pointMat = new THREE.ShaderMaterial({
  uniforms: { ...targetU, tOff: { value: null }, tVel: { value: null }, uPx: { value: 1 }, uGain: { value: 1 } },
  vertexShader: `${TARGET}
    uniform sampler2D tOff,tVel; uniform float uPx,uGain; varying vec3 vC;
    void main(){ float pr,fa,se; vec3 p=aim(position.xy,pr,fa,se)+texture2D(tOff,position.xy).xyz; float sp=length(texture2D(tVel,position.xy).xyz);
      vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float dz=-mv.z; if(dz<.6) gl_Position=vec4(2.,2.,2.,1.);
      float coc=abs(dz-${CAM_Z.toFixed(1)})*.09*pr; float s=(1.5+fract(se*37.)*1.7+coc)*uPx*${CAM_Z.toFixed(1)}/dz;
      gl_PointSize=clamp(s,1.,26.*uPx);
      vec3 c=mix(vec3(.05,.24,.95),vec3(.06,.66,.9),smoothstep(.25,.8,fract(se*13.7))); c=mix(c,vec3(.65,.85,1.),step(.93,fract(se*71.)));
      c=mix(c,vec3(.45,.92,1.),min(sp*.16,.8));
      vC=c*(.62+min(sp*.3,1.6))*fa*mix(1.,.42,pr)*uGain/(1.+coc*.9)*(.75+.25*sin(uTime*2.+se*60.)); }`,
  fragmentShader: 'varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; float a=1.-d; gl_FragColor=vec4(vC*a*a*2.1,1.); }',
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
});
const points = new THREE.Points(pointGeo, pointMat); points.frustumCulled = false; points.renderOrder = 5; scene.add(points);

// ===== 8. Ciel de fond =====
const sky = new THREE.Mesh(quad.geometry, pass(`uniform float uTime,uAspect,uScroll,uGlow; uniform vec2 uC; ${NOISE}
  void main(){ vec2 p=(vUv-.5)*vec2(uAspect,1.); float n=fbm(vec3(p*1.7+vec2(0.,-uScroll*.25),uTime*.03)); n=smoothstep(.42,.85,n);
    vec3 c=vec3(.0006,.0018,.0086)+vec3(.0015,.008,.04)*n; vec2 q=(vUv-uC)*vec2(uAspect,1.); c+=vec3(.002,.014,.065)*exp(-dot(q,q)*7.)*uGlow;
    c+=vec3(.002,.012,.04)*pow(1.-vUv.y,5.); gl_FragColor=vec4(c,1.); }`,
  { uTime: U.uTime, uScroll: U.uScroll, uAspect: { value: 1 }, uGlow: { value: 1 }, uC: { value: new THREE.Vector2(0.5, 0.5) } }));
sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

// ===== 9. Post-traitement : bloom, aberration, onde de choc, hyperespace =====
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
let sceneRT = rt(4, 4, { depthBuffer: true, samples: tier.msaa }), mips = [], bloomOn = true;
const downMat = pass(`uniform sampler2D t; uniform vec2 px; uniform float first; void main(){
    vec3 c=texture2D(t,vUv).rgb*4.; c+=texture2D(t,vUv+px*vec2(1,1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,-1)).rgb; c/=8.;
    if(first>.5){ c=min(c,vec3(9.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.25,1.1,l); } gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
const upMat = pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.);
    c+=(texture2D(t,vUv+px*vec2(-1,0)).rgb+texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(0,-1)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb)*2.;
    c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb; gl_FragColor=vec4(c/12.*.85,1.); }`,
  { t: { value: null }, px: { value: new THREE.Vector2() } }, { transparent: true, blending: THREE.AdditiveBlending });
const finalMat = pass(`uniform sampler2D t,b; uniform float uFade,uBloom,uWarp,uAspect,uTime,uShockT; uniform vec2 uShockUV;
  float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  void main(){ vec2 uv=vUv; float w=0.;
    if(uShockT<1.){ vec2 d=(uv-uShockUV)*vec2(uAspect,1.); float r=length(d); w=exp(-pow((r-uShockT*1.25)/.06,2.))*(1.-uShockT); uv-=d/(r+.001)/vec2(uAspect,1.)*w*.035; }
    vec2 c=uv-.5; vec3 col;
    if(uWarp>.01){ col=vec3(0.); float j=h(vUv+uTime); for(int i=0;i<14;i++){ float s=1.-uWarp*.55*(float(i)+j)/14.; vec2 q=.5+c*s; float a=uWarp*.012*float(i)/14.;
        col+=vec3(texture2D(t,q+c*a).r,texture2D(t,q).g,texture2D(t,q-c*a).b)+texture2D(b,q).rgb*uBloom; } col/=14.; col*=1.+uWarp*2.4; col+=vec3(.02,.1,.3)*uWarp*uWarp*exp(-dot(c,c)*9.);
    } else { float a=.0035*dot(c,c)+w*.012; col=vec3(texture2D(t,uv+c*a*2.).r,texture2D(t,uv).g,texture2D(t,uv-c*a*2.).b)+texture2D(b,uv).rgb*uBloom; }
    col=1.-exp(-col*1.08); col=mix(col*12.92,1.055*pow(max(col,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,col));
    col*=1.-.35*smoothstep(.25,1.1,dot(c,c)*2.2); col+=(h(vUv*1.7+fract(uTime))-.5)*.012; if(uFade>0.) col=mix(vec3(.0078,.0235,.0902),col,smoothstep(0.,uFade,vUv.y)); gl_FragColor=vec4(col,1.); }`,
  { t: { value: null }, b: { value: null }, uFade: { value: phone ? 0.25 : 0 }, uBloom: { value: 1.0 }, uWarp: U.uWarp, uAspect: sky.material.uniforms.uAspect, uTime: U.uTime, uShockT: U.uShockT, uShockUV: { value: new THREE.Vector2(0.5, 0.5) } });

// ===== 10. Avant-plan : le disque du trou noir passe devant la photo =====
let front = null;
if (hero.front && tier !== TIERS.low && !reduceMotion) {
  const c = document.createElement('canvas'); c.className = 'fx3d-front'; c.setAttribute('aria-hidden', 'true');
  placeholder.parentElement.appendChild(c); front = c.getContext('2d');
}

// ===== 11. Dimensions et position =====
let W = 1, H = 1, unit = 1, rect = { left: 0, top: 0, width: 1, height: 1 }, sizeKey = '';
function resize() {
  const w = document.documentElement.clientWidth, h = canvas.clientHeight || innerHeight, key = [w, h, dpr].join();
  if (key === sizeKey) return; sizeKey = key; W = w; H = h;
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  unit = 2 * CAM_Z * Math.tan(FOV * Math.PI / 360) / H;
  U.uView.value.set(W * unit / 2, H * unit / 2); sky.material.uniforms.uAspect.value = W / H;
  const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
  sceneRT.setSize(pw, ph); mips.forEach(m => m.dispose()); mips = [];
  for (let i = 1; i <= tier.bloom; i++) mips.push(rt(pw >> i, ph >> i));
  pointMat.uniforms.uPx.value = dpr * tier.size * Math.min(1.15, Math.max(0.8, H / 850));
}
new ResizeObserver(resize).observe(document.documentElement);
addEventListener('resize', resize);
resize();

const clamp01 = (x) => Math.max(0, Math.min(1, x)), smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const distance = parseFloat(placeholder.dataset.distance || 6.5);

// ===== 12. Interactions =====
const mouse = { x: 0, y: 0, px: 0, py: 0, on: 0, seen: false }, drag = { on: false, x: 0, y: 0, vx: 0, vy: 0, rx: 0, ry: 0 };
let hover = false, warpGoal = 0, leaving = false;
const ndcRay = (x, y, out) => out.set(x / W * 2 - 1, 1 - y / H * 2, 0.5).unproject(camera).sub(camera.position).normalize();
const onPlane = (x, y, z = 0) => new THREE.Vector3((x - W / 2) * unit, (H / 2 - y) * unit, 0).multiplyScalar((CAM_Z - z) / CAM_Z).setZ(z);

if (phone && !reduceMotion) {
  // Au doigt : un simple toucher lance l'onde de choc
  document.addEventListener('click', (e) => {
    const y = e.clientY + scrollY; if (y > H || (e.target.closest && e.target.closest('input, textarea, #mobile-menu'))) return;
    U.uShockT.value = 0; U.uShockO.value.copy(onPlane(e.clientX, y, 0.3)); finalMat.uniforms.uShockUV.value.set(e.clientX / W, 1 - y / H);
  });
}
if (!phone && !reduceMotion) {
  addEventListener('pointermove', (e) => {
    if (!mouse.seen) { mouse.px = e.clientX; mouse.py = e.clientY; mouse.seen = true; }
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = 1;
    hover = e.clientX > rect.left && e.clientX < rect.left + rect.width && e.clientY > rect.top && e.clientY < rect.top + rect.height;
    if (drag.on) { drag.vy += (e.clientX - drag.x) * 0.0016; drag.vx += (e.clientY - drag.y) * 0.0009; drag.x = e.clientX; drag.y = e.clientY; }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.on = 0; hover = false; });
  addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest('input, textarea, #mobile-menu')) return;
    U.uShockT.value = 0; U.uShockO.value.copy(onPlane(e.clientX, e.clientY, 0.3)); finalMat.uniforms.uShockUV.value.set(e.clientX / W, 1 - e.clientY / H);
    if (placeholder.contains(e.target)) { drag.on = true; drag.x = e.clientX; drag.y = e.clientY; }
  }, { passive: true });
  const release = (e) => { drag.on = false; if (e.pointerType !== 'mouse') { mouse.on = 0; hover = false; mouse.seen = false; } };
  addEventListener('pointerup', release); addEventListener('pointercancel', release);

  // Passage en hyperespace entre les pages du site
  const FLAG = 'fx3d-warp';
  try { if (sessionStorage.getItem(FLAG)) { sessionStorage.removeItem(FLAG); U.uWarp.value = 1; } } catch (e) { /* stockage bloqué */ }
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || leaving || !running || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank' || a.hasAttribute('download')) return;
    const u = new URL(a.href, location.href);
    if (u.protocol !== location.protocol || u.host !== location.host || !/\.html$/.test(u.pathname) || u.pathname === location.pathname) return;
    e.preventDefault(); leaving = true; warpGoal = 1; document.documentElement.classList.add('fx3d-leave');
    try { sessionStorage.setItem(FLAG, '1'); } catch (err) { /* stockage bloqué */ }
    setTimeout(() => { location.href = a.href; }, 520);
  });
  // Retour arrière du navigateur : la page revient telle quelle, on annule la sortie
  addEventListener('pageshow', (e) => { if (e.persisted) { leaving = false; warpGoal = 0; document.documentElement.classList.remove('fx3d-leave'); try { sessionStorage.removeItem(FLAG); } catch (err) { /* rien */ } } });
}

// ===== 13. Boucle d'animation =====
let running = true, frozen = false, scrolled = 0, last = 0, age = 0, slow = 0, frames = 0, level = 0;

function place(dt) {
  rect = placeholder.getBoundingClientRect();
  const cx = rect.left + rect.width / 2, y = scrollY, cy = rect.top + rect.height / 2 + (phone ? y : 0);
  pivot.position.set((cx - W / 2) * unit, (H / 2 - cy) * unit, 0);
  pivot.scale.setScalar(rect.height * unit / (0.728 * distance));
  sky.material.uniforms.uC.value.set(cx / W, 1 - cy / H);
  const startTop = Math.min(rect.top + y, 100) - 30;
  const goal = reduceMotion || phone ? 0 : clamp01((startTop - rect.top) / (rect.height * 0.85));
  U.uDisp.value += (goal - U.uDisp.value) * Math.min(1, dt * 7);
  U.uScroll.value += ((phone ? 0 : y / H) - U.uScroll.value) * Math.min(1, dt * 6);
  sky.material.uniforms.uGlow.value = 1 - U.uDisp.value;
}

function step(dt) {
  age += dt; U.uTime.value += dt; U.uShockT.value += dt * 0.95;
  place(dt);
  U.uDissolve.value = Math.max(1.08 * (1 - smooth((age - 0.7) / 1.7)), U.uDisp.value * 1.5) - 0.0005;
  pivot.visible = U.uDissolve.value < 1;

  // Souris : inclinaison, lumière et force sur les particules
  const k = Math.min(1, dt * 14), dx = (mouse.x - mouse.px) * k, dy = (mouse.y - mouse.py) * k; mouse.px += dx; mouse.py += dy;
  U.uMouseVel.value.set(dx * unit / dt, -dy * unit / dt, 0).clampLength(0, 14);
  U.uMouseOn.value += ((mouse.on ? 1 : 0) - U.uMouseOn.value) * Math.min(1, dt * 6);
  ndcRay(mouse.px, mouse.py, U.uRay.value);
  mouseLight.position.copy(onPlane(mouse.px, mouse.py, 2.4)); mouseLight.intensity = U.uMouseOn.value * 8;
  drag.vx *= Math.exp(-dt * 3); drag.vy *= Math.exp(-dt * 2.2);
  drag.ry += drag.vy * dt * 14; drag.rx = Math.max(-0.7, Math.min(0.7, drag.rx + drag.vx * dt * 14));
  if (!drag.on) { drag.rx *= Math.exp(-dt * 1.2); drag.ry = drag.ry % (Math.PI * 2); drag.ry *= Math.exp(-dt * 0.35); }
  const tx = mouse.seen ? (mouse.px / W - 0.5) * U.uMouseOn.value : 0, ty = mouse.seen ? (mouse.py / H - 0.5) * U.uMouseOn.value : 0;
  pivot.rotation.set(ty * 0.4 + drag.rx, tx * 0.7 + drag.ry, 0);
  hero.update(U.uTime.value, dt, { hover });
  if (type !== 'orbit') model.position.y = Math.sin(U.uTime.value * 1.1) * 0.06;
  pivot.updateMatrixWorld(true); U.uHero.value.copy(model.matrixWorld);

  if (warpGoal) U.uWarp.value = Math.min(1, U.uWarp.value + dt / 0.5); else U.uWarp.value *= Math.exp(-dt * 3.2);

  // Simulation des particules
  const s = Math.min(dt, 0.034);
  velMat.uniforms.uK.value = 1.2 + 15 * smooth(age / 2.2); velMat.uniforms.uDt.value = offMat.uniforms.uDt.value = s;
  velMat.uniforms.tOff.value = offA.texture; velMat.uniforms.tVel.value = velA.texture; draw(velMat, velB); [velA, velB] = [velB, velA];
  offMat.uniforms.tOff.value = offA.texture; offMat.uniforms.tVel.value = velA.texture; draw(offMat, offB); [offA, offB] = [offB, offA];
}

function render() {
  pointMat.uniforms.tOff.value = offA.texture; pointMat.uniforms.tVel.value = velA.texture;
  renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera);
  if (bloomOn) {
    let src = sceneRT;
    mips.forEach((m, i) => { downMat.uniforms.t.value = src.texture; downMat.uniforms.px.value.set(1 / src.width, 1 / src.height); downMat.uniforms.first.value = i ? 0 : 1; draw(downMat, m); src = m; });
    for (let i = mips.length - 1; i > 0; i--) { upMat.uniforms.t.value = mips[i].texture; upMat.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); draw(upMat, mips[i - 1]); }
  }
  finalMat.uniforms.t.value = sceneRT.texture; finalMat.uniforms.b.value = mips[0].texture; finalMat.uniforms.uBloom.value = bloomOn ? 0.62 : 0;
  draw(finalMat, null);
  if (front) {
    const r = front.canvas.getBoundingClientRect(), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (front.canvas.width !== w || front.canvas.height !== h) { front.canvas.width = w; front.canvas.height = h; }
    front.clearRect(0, 0, w, h);
    if (r.bottom > 0 && r.top < H && U.uDisp.value < 0.98) front.drawImage(canvas, r.left * dpr, r.top * dpr, w, h, 0, 0, w, h);
  }
}

// Si l'appareil peine, on allège par étapes ; en dernier recours on revient au fond simple
function adapt(raw) {
  if (forced || age < 1.5) return;
  slow += Math.min(raw, 0.5); if (++frames < 50 && slow < 2.5) return;   // 50 images, ou 2,5 s si c'est très lent
  const avg = slow / frames; slow = frames = 0;
  if (avg < 1 / 42) return;
  level++;
  if (level === 1) { dpr = Math.min(dpr, 1); resize(); }
  else if (level === 2) { bloomOn = false; if (sceneRT.samples) { const { width, height } = sceneRT; sceneRT.dispose(); sceneRT = rt(width, height, { depthBuffer: true }); } }
  else if (level === 3) pointGeo.setDrawRange(0, COUNT >> 1);
  else if (level === 4) { dpr = 0.7; resize(); }
  else if (avg > 1 / 20) stop();
}
// Téléphone trop lent : on garde une belle image fixe et on arrête tout calcul
function freeze() {
  if (frozen) return; frozen = true; age = 5;
  [offA, offB, velA, velB].forEach((t) => { renderer.setRenderTarget(t); renderer.setClearColor(0x000000, 0); renderer.clear(); });
  U.uShockT.value = 9; step(0.0001); render();
}
// Téléphone : on baisse la qualité par étapes, et on ne fige qu'en tout dernier recours
let gap = 30; const times = [];
function lighten() {
  level++;
  if (level === 1) { dpr = Math.min(dpr, 0.9); resize(); }
  else if (level === 2) { bloomOn = false; pointGeo.setDrawRange(0, COUNT >> 1); }
  else if (level === 3) { dpr = 0.65; gap = 60; resize(); }
  else freeze();
}
function adaptPhone(raw) {
  if (forced || age < 2.6) return;
  times.push(raw); if (times.length < 30) return;
  const median = times.sort((a, b) => a - b)[15]; times.length = 0;   // la médiane ignore les à-coups isolés
  if (median > (level < 3 ? 0.05 : 0.14)) lighten();
}
function stop() {
  running = false; store.del(RUN); document.documentElement.classList.remove('fx3d', 'fx3d-leave', 'fx3d-phone'); canvas.remove(); if (front) front.canvas.remove(); renderer.dispose(); if (phone) renderer.forceContextLoss();
  dispatchEvent(new Event('resize'));   // réveille le fond « réseau » de main.js
}
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (running) stop(); });

function loop(now) {
  if (!running || frozen) return;
  requestAnimationFrame(loop);
  // Le film de l'accueil couvre tout l'écran : inutile de calculer ce fond
  if (document.documentElement.classList.contains('film-on')) { last = now; slow = frames = 0; return; }
  if (phone) {
    // 30 images par seconde au plus, et pause pendant le défilement ou quand la 3D est hors de l'écran
    if (now - last < gap) return;
    if (scrollY > H || performance.now() - scrolled < 160) { last = now; return; }
  }
  const raw = (now - last) / 1000; last = now;
  if (raw > 0) { if (phone) adaptPhone(raw); else adapt(raw); if (!running || frozen) return; step(Math.min(raw, 0.05)); render(); }
}

if (phone) {
  // Une seule scène 3D en mémoire à la fois : on la libère en quittant la page, on la recrée au retour
  store.set(RUN); if (store.get(CRASH)) { lighten(); lighten(); }
  addEventListener('scroll', () => { scrolled = performance.now(); }, { passive: true });
  let shape = innerWidth; addEventListener('resize', () => { if (frozen && running && innerWidth !== shape) { shape = innerWidth; step(0.0001); render(); } });
  document.addEventListener('visibilitychange', () => { if (!running) return; if (document.hidden) store.del(RUN); else { store.set(RUN); if (frozen) { step(0.0001); render(); } } });
  addEventListener('pagehide', () => { store.del(RUN); if (running) stop(); });
  addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
}

if (reduceMotion) {
  // Animations désactivées par la personne : image fixe, simplement recalée au défilement
  age = 5; U.uTime.value = 1; let queued = false;
  const still = () => { queued = false; if (!running) return; resize(); step(0.0001); age = 5; U.uScroll.value = 0; render(); };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(still); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); addEventListener('load', ask); ask();
} else {
  // Préparer les matériaux avant la première image évite un gel de la page
  if (phone) { renderer.setRenderTarget(sceneRT); try { await renderer.compileAsync(scene, camera); } catch (e) { /* ils seront préparés au premier dessin */ } if (!running) return; }
  document.addEventListener('visibilitychange', () => { last = performance.now(); slow = frames = 0; });
  requestAnimationFrame((n) => { last = n; requestAnimationFrame(loop); });
}
})();
