// ===== Film 3D de la page d'accueil (Three.js) =====
// Une ville-réseau raconte « Construire, attaquer, défendre ». Le défilement fait avancer le film :
//   1. les étages tombent du ciel et s'empilent ; 2. une intrusion fait éclater la ville ;
//   3. un dôme se referme, une onde remet chaque étage à sa place et l'intrus est repoussé.
// Toute l'image dépend d'un seul nombre, P (0 = début, 1 = fin) : on peut avancer, reculer, s'arrêter.
// Si la 3D est impossible, la section reste une simple grille de trois textes.
(() => {
const film = document.querySelector('[data-film]'), root = document.documentElement;
if (!film) return;
const forced = new URLSearchParams(location.search).get('fx');
if (forced === 'off' || !root.classList.contains('motion-ok') || !('IntersectionObserver' in window)) return;
// Témoin de scene3d.js : après une fermeture brutale sur téléphone, film allégé ; après deux, on garde la grille
let crashes = 0; try { if (forced !== 'low') crashes = +localStorage.getItem('fx3d-crash') || 0; } catch (e) { /* stockage bloqué */ }
if (crashes >= 2) return;
const phone = forced === 'low' || (!forced && (matchMedia('(pointer: coarse)').matches || innerWidth < 768));
{ const c = document.createElement('canvas'), gl = c.getContext('webgl2'); if (!gl) return; const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }

const stage = film.querySelector('.film-stage'), acts = [...film.querySelectorAll('.act')], bar = film.querySelector('.film-bar');
film.classList.add('is-film');

// ----- Textes : chaque lettre du grand mot monte dans son cache -----
const WINDOWS = [[0.05, 0.335], [0.375, 0.655], [0.70, 9]];
const words = acts.map((act) => {
  const h = act.querySelector('h3'), text = h.textContent.trim();
  const label = document.createElement('span'); label.className = 'sr-only'; label.textContent = text;
  const view = document.createElement('span'); view.className = 'act-word'; view.setAttribute('aria-hidden', 'true');
  const chars = Array.from(text, (c) => { const s = document.createElement('span'); s.textContent = c; view.append(s); return s; });
  h.replaceChildren(label, view);
  return { act, chars, p: act.querySelector('p') };
});
const clamp = (x) => Math.max(0, Math.min(1, x)), out = (x) => 1 - Math.pow(1 - clamp(x), 4), inn = (x) => Math.pow(clamp(x), 3);
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
function titles(P) {
  words.forEach(({ act, chars, p }, i) => {
    const [a, b] = WINDOWS[i], on = P > a - 0.01 && P < b + 0.01;
    act.style.visibility = on ? 'visible' : 'hidden'; if (!on) return;
    chars.forEach((c, k) => {
      const y = (1 - out((P - a - k * 0.0045) / 0.05)) * 115 - inn((P - b + 0.05 - k * 0.002) / 0.032) * 115;
      c.style.transform = `translate3d(0,${y.toFixed(1)}%,0)`;
    });
    const show = out((P - a - 0.03) / 0.05) * (1 - clamp((P - b + 0.045) / 0.03));
    p.style.opacity = show.toFixed(3); p.style.transform = `translate3d(0,${((1 - show) * 24).toFixed(1)}px,0)`;
  });
  bar.style.transform = `scaleX(${clamp(P).toFixed(4)})`;
  film.dataset.act = P < 0.36 ? 1 : P < 0.68 ? 2 : 3;
}

// ----- Avancement : le film commence quand la section occupe la moitié de l'écran -----
const progress = () => { const r = film.getBoundingClientRect(), v = stage.clientHeight; return clamp((v * 0.5 - r.top) / (r.height - v * 0.5)); };
let P = progress(), near = false, start = null;
titles(P);

const boot = async () => {
  let THREE;
  for (const url of ['https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js', 'https://unpkg.com/three@0.160.0/build/three.module.min.js']) {
    try { THREE = await import(url); break; } catch (e) { /* adresse suivante */ }
  }
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, stencil: false, powerPreference: phone ? 'default' : 'high-performance' }); }
  catch (e) { follow.stop(); film.classList.remove('is-film'); words.forEach(({ act, chars, p }) => [act, p, ...chars].forEach((x) => x.removeAttribute('style'))); return null; }
  const canvas = renderer.domElement; canvas.setAttribute('aria-hidden', 'true'); stage.prepend(canvas);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // les shaders donnent directement la couleur finale
  const BG = new THREE.Color(0x020617).convertLinearToSRGB(); renderer.setClearColor(BG, 1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
  const S = 1.2, W = 0.88, FH = 0.3, STEP = 0.36, HIT = [3 * S, 1 * S], DOME = 6.7;
  const U = { P: { value: P }, T: { value: 0 }, uBg: { value: BG }, uImp: { value: new THREE.Vector3(HIT[0], 1.6, HIT[1]) }, uBounce: { value: new THREE.Vector3(0.75, 0.52, 0.42).normalize() } };

  // État de la ville en un point du sol : x = contaminé, y = passage d'une onde
  const COMMON = `
  uniform float P,T; uniform vec3 uBg;
  const vec3 BLUE=vec3(.16,.42,1.), CYAN=vec3(.13,.83,.95), RED=vec3(1.,.16,.2), AMBER=vec3(1.,.55,.2);
  float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
  vec2 state(vec2 g){
    float d=distance(g,vec2(${HIT[0].toFixed(2)},${HIT[1].toFixed(2)})), r=smoothstep(.40,.60,P)*13., l=length(g), q=smoothstep(.74,.89,P)*13.;
    float sick=1.-smoothstep(r-2.,r+.001,d), heal=1.-smoothstep(q-2.2,q+.001,l);
    float f1=exp(-pow((d-r)/.7,2.))*smoothstep(0.,.6,r)*step(r,12.9), f2=exp(-pow((l-q)/.8,2.))*smoothstep(0.,.6,q)*step(q,12.9);
    return vec2(sick*(1.-heal), max(f1*(1.-heal),f2)); }
  vec3 tint(float s,vec2 st){ vec3 c=mix(BLUE,CYAN,s*s); c=mix(c,mix(RED,AMBER,s*s*.7),st.x); return c; }
  vec3 fog(vec3 c,float z){ return mix(c,uBg,1.-exp(-max(0.,z-7.)*.052)); }`;
  const mat = (vertexShader, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: COMMON + vertexShader, fragmentShader: COMMON + fragmentShader, ...o });
  const GLOW = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const put = (geo, m, order = 0) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };
  let sd = 7; const rand = () => (sd = (sd * 16807) % 2147483647) / 2147483647;   // toujours la même ville

  // ----- 1. La ville : chaque étage est une instance, tout le mouvement se calcule sur la carte graphique -----
  const towers = [], cells = [];
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    const d = Math.hypot(x, z); if (d > 4.6) continue;
    let n = d < 0.5 ? 10 : Math.max(1, Math.round((5.6 - d) * (0.35 + rand() * 0.95)));
    if (x === 3 && z === 1) n = 4;
    towers.push([x * S, z * S, n]); for (let f = 0; f < n; f++) cells.push([x * S, z * S, f, n, rand()]);
  }
  {
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.BoxGeometry(W, FH, W);
    g.index = b.index; ['position', 'normal', 'uv'].forEach(k => g.setAttribute(k, b.attributes[k]));
    g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(cells.flatMap(c => c.slice(0, 4))), 4));
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(cells.map(c => c[4])), 1));
    g.instanceCount = cells.length;
    put(g, mat(`
      attribute vec4 aC; attribute float aS; varying vec3 vN,vW; varying vec2 vUv,vDim; varying vec2 vSt; varying float vS,vZ,vTop;
      mat3 rot(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.x*a.z-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,o*a.x*a.z+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
      void main(){
        float d=length(aC.xy), t0=.015+d*.016+aC.z*.011, k=clamp((P-t0)/.06,0.,1.);
        float drop=1.-k; drop*=drop*drop; float squash=sin(k*3.1416)*.0;
        vec2 st=state(aC.xy); vec3 q=position; q.xz*=smoothstep(0.,.35,k);
        float a=h1(aS*91.)*6.283, e=st.x*(.35+.65*aC.z/max(aC.w,1.)+aS*.5); vec3 axis=normalize(vec3(cos(a),.4,sin(a)));
        vec2 away=normalize(aC.xy-vec2(${HIT[0].toFixed(2)},${HIT[1].toFixed(2)})+vec2(cos(a),sin(a))*.6);
        mat3 R=rot(axis,e*(.5+aS*1.5)+st.x*sin(T*.5+aS*20.)*.12);
        q=R*q; vN=R*normal;
        vec3 w=vec3(aC.x,${(FH / 2).toFixed(2)}+aC.z*${STEP},aC.y);
        w.y+=drop*(7.+aS*4.); w.xz+=away*e*1.25; w.y+=e*(.5+aS*1.7)+st.x*sin(T*.9+aS*30.)*.09;
        w+=vec3(sin(T*47.+aS*80.),sin(T*53.+aS*50.),sin(T*41.+aS*20.))*.045*st.y*step(P,.7);
        w.y+=st.y*.14*step(.7,P);
        w+=q; vW=w; vUv=uv; vDim=abs(normal.y)>.5?vec2(${W}):vec2(${W},${FH}); vSt=st; vS=aS; vTop=step(aC.w-1.5,aC.z);
        vec4 mv=viewMatrix*vec4(w,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; if(k<=0.) gl_Position=vec4(2.,2.,2.,1.); }`, `
      varying vec3 vN,vW; varying vec2 vUv,vDim; varying vec2 vSt; varying float vS,vZ,vTop;
      void main(){
        vec3 N=normalize(vN), V=normalize(cameraPosition-vW), R=reflect(-V,N); vec3 c=tint(vS,vSt);
        float key=max(0.,dot(N,normalize(vec3(.35,.9,.5)))), side=max(0.,dot(N,normalize(vec3(-.8,.1,.4))));
        vec3 col=vec3(.012,.026,.075)+vec3(.05,.09,.2)*key+c*.13*side;
        col+=c*(.35*smoothstep(.45,.95,R.y)+.22*smoothstep(.92,1.,sin(R.x*5.+R.y*3.)))*pow(1.-max(0.,dot(N,V)),2.);
        vec2 m=min(vUv,1.-vUv)*vDim, px=fwidth(vUv)*vDim; float e=min(m.x,m.y), w=max(px.x,px.y);
        float line=1.-smoothstep(.012,.012+w*1.4,e), soft=exp(-e*22.);
        col+=c*(line*(.75+vTop*.5)+soft*.2);
        if(vDim.y<.5){ vec2 q=vec2(vUv.x*8.,vUv.y*2.); vec2 id=floor(q), f=abs(fract(q)-.5); float on=step(.52,h1(id.x*3.1+id.y*7.7+vS*41.+floor(T*.6+vS*9.)*.13));
          float far=1.-smoothstep(.1,.5,fwidth(q.x)); col+=c*on*(1.-smoothstep(.26,.34,f.x))*(1.-smoothstep(.2,.3,f.y))*(.25+.75*far)*.9*step(.05,m.x); }
        col+=mix(c,vec3(1.),.35)*vSt.y*.85;
        gl_FragColor=vec4(fog(col,vZ),1.); }`));
  }

  // ----- 2. Le sol : rues lumineuses parcourues par des paquets de données -----
  put(new THREE.PlaneGeometry(46, 46).rotateX(-Math.PI / 2), mat(`varying vec3 vW; varying float vZ; void main(){ vW=position; vec4 mv=viewMatrix*vec4(position,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }`, `
    varying vec3 vW; varying float vZ;
    float street(float a,float b,float s){ float q=a/${S}+.5, id=floor(q), d=abs(fract(q)-.0); d=min(d,1.-d)*${S}; float w=fwidth(a)+.001;
      float l=1.-smoothstep(.008,.008+w*1.3,d); float dir=h1(id+s)>.5?1.:-1.; float x=fract(b*.09*dir-T*(.12+.16*h1(id*3.+s))+h1(id*5.+s)); float head=pow(x,18.);
      return l*.2+(1.-smoothstep(.02,.02+w*1.6,d))*head*1.6+exp(-d*14.)*head*.5; }
    void main(){ vec2 g=vW.xz; float r=length(g); vec2 st=state(g); float seen=1.-smoothstep(-3.,0.,r-smoothstep(-.02,.22,P)*20.);
      vec3 c=tint(.35,st); float l=max(street(g.x,g.y,1.),street(g.y,g.x,9.))*seen;
      float fall=exp(-r*r*.012); vec3 col=uBg+c*l*fall*1.15+c*exp(-r*r*.05)*.075*seen+mix(c,vec3(1.),.25)*st.y*(.16+l*1.5)*fall;
      gl_FragColor=vec4(fog(col,vZ*.8),1.); }`), -1);

  // ----- 3. Liaisons aériennes -----
  {
    const pos = [], uvs = [], aA = [], idx = []; let base = 0;
    for (let i = 0; i < 15; i++) {
      const a = towers[Math.floor(rand() * towers.length)], b = towers[Math.floor(rand() * towers.length)], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l < 2.6) { i -= 0.5; continue; }
      const ya = a[2] * STEP, yb = b[2] * STEP, top = Math.max(ya, yb) + l * 0.34, v = (x, y, z) => new THREE.Vector3(x, y, z);
      const g = new THREE.TubeGeometry(new THREE.CubicBezierCurve3(v(a[0], ya, a[1]), v(a[0], top, a[1]), v(b[0], top, b[1]), v(b[0], yb, b[1])), 40, 0.013, 5);
      pos.push(...g.attributes.position.array); uvs.push(...g.attributes.uv.array); const s = rand();
      for (let k = 0; k < g.attributes.position.count; k++) aA.push(s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      idx.push(...Array.from(g.index.array, (n) => n + base)); base += g.attributes.position.count;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 3)); g.setIndex(idx);
    put(g, mat(`attribute vec3 aA; varying float vU,vS,vK; void main(){ vU=uv.x; vS=aA.x; vK=1.-state(aA.yz).x; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, `
      varying float vU,vS,vK; void main(){ float d=smoothstep(.17+vS*.06,.27+vS*.06,P); if(vU>d) discard; float x=fract(vU-T*(.22+vS*.2)+vS*7.);
        float cut=step(1.-vK,h1(floor(vU*40.)+vS*9.)); gl_FragColor=vec4(mix(BLUE,CYAN,vS)*(.3+pow(x,16.)*2.6+(1.-smoothstep(0.,.05,abs(vU-d)))*step(d,.99)*2.)*cut*vK,1.); }`, GLOW), 3);
  }

  // ----- 4. Le dôme : vrai pavage hexagonal, dual d'un icosaèdre subdivisé -----
  {
    const ico = new THREE.IcosahedronGeometry(1, phone ? 4 : 6).attributes.position, map = new Map(), v = new THREE.Vector3();
    for (let i = 0; i < ico.count; i += 3) {
      const t = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(ico, i + k)), mid = t[0].clone().add(t[1]).add(t[2]).normalize();
      t.forEach(q => { const key = [q.x, q.y, q.z].map(n => Math.round(n * 1000)).join(); if (!map.has(key)) map.set(key, { c: q, m: [] }); map.get(key).m.push(mid); });
    }
    const pos = [], cen = [], inf = [];
    map.forEach(({ c, m }) => {
      if (c.y < 0.02) return; const s = rand(), x = v.set(0, 1, 0).cross(c).lengthSq() > 1e-4 ? v.clone().normalize() : new THREE.Vector3(1, 0, 0), y = c.clone().cross(x);
      m.sort((a, b) => Math.atan2(a.dot(y), a.dot(x)) - Math.atan2(b.dot(y), b.dot(x)));
      m.forEach((a, i) => { const b = m[(i + 1) % m.length]; [[c, 0], [a, 1], [b, 1]].forEach(([p, e]) => { pos.push(p.x, p.y, p.z); cen.push(c.x, c.y, c.z); inf.push(e, s); }); });
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(cen, 3)); g.setAttribute('aI', new THREE.Float32BufferAttribute(inf, 2));
    put(g, mat(`attribute vec3 aC; attribute vec2 aI; uniform vec3 uBounce; varying float vE,vK,vF,vS,vH;
      void main(){ float k=clamp((P-.665-(1.-aC.y)*.05-aI.y*.05)/.075,0.,1.), o=1.-pow(1.-k,3.); vec3 d=(position-aC)*.955; float a=(1.-o)*5.; vec3 n=normalize(aC), t=normalize(cross(vec3(.01,1.,.02),n));
        d=d*cos(a)+cross(t,d)*sin(a)+t*dot(t,d)*(1.-cos(a)); vec3 w=(aC+d)*${DOME.toFixed(1)}+n*(1.-o)*9.; vE=aI.x; vK=k; vS=aI.y;
        vH=exp(-pow((acos(clamp(dot(n,uBounce),-1.,1.))-max(0.,P-.80)*16.)/.16,2.))*step(.80,P)*(1.-smoothstep(.80,.93,P));
        vF=pow(1.-abs(dot(normalize(cameraPosition-w),n)),2.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(k<=0.) gl_Position=vec4(2.,2.,2.,1.); }`, `
      varying float vE,vK,vF,vS,vH; void main(){ float w=fwidth(vE), l=smoothstep(.955-w*1.3,.955,vE); float fresh=vK*(1.-vK)*4., wave=pow(.5+.5*sin(T*1.1+vS*6.),8.);
        gl_FragColor=vec4(mix(BLUE,CYAN,.55+vS*.3)*(l*(.34+vF*.7+fresh*1.2)+smoothstep(.4,1.,vE)*.05+vF*.12+fresh*.25+wave*.035+vH*.9)*smoothstep(0.,.15,vK),1.); }`, { ...GLOW, side: THREE.DoubleSide }), 6);
  }

  // ----- 5. L'intrus, sa traînée et les éclats -----
  const intruder = new THREE.Group(); scene.add(intruder);
  const RIM = mat(`varying vec3 vN,vW; void main(){ vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, `
    varying vec3 vN,vW; void main(){ float f=1.-abs(dot(normalize(vN),normalize(cameraPosition-vW))); gl_FragColor=vec4(vec3(.12,.01,.02)+RED*pow(f,1.4)*1.7+AMBER*pow(f,5.)*1.4,1.); }`);
  const spikes = new THREE.Group(); intruder.add(spikes);
  spikes.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), RIM));
  { const p = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < p.count; i++) { const n = new THREE.Vector3().fromBufferAttribute(p, i).normalize(), key = n.toArray().map(x => x.toFixed(2)).join(); if (seen.has(key)) continue; seen.add(key);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 5), RIM); c.position.copy(n).multiplyScalar(0.46); c.quaternion.setFromUnitVectors(up, n); spikes.add(c); } }
  const sprite = (size, color, power) => { const m = new THREE.ShaderMaterial({ uniforms: { k: { value: 1 }, c: { value: new THREE.Color(...color) } }, vertexShader: 'varying vec2 u; void main(){ u=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 u; uniform float k; uniform vec3 c; void main(){ float r=length(u)*2.; float g=pow(max(0.,1.-r),${power}); gl_FragColor=vec4(c*g*k,1.); }`, ...GLOW, depthTest: false });
    const o = put(new THREE.PlaneGeometry(size, size), m, 8); return o; };
  const redHalo = sprite(3.4, [1, 0.14, 0.16], '2.6'), flash = sprite(15, [1, 0.45, 0.3], '3.'), core = sprite(9, [0.1, 0.42, 1], '2.8'), save = sprite(16, [0.35, 0.8, 1], '3.');
  core.position.set(0, 2.6, 0); save.position.set(0, 1.5, 0); flash.position.copy(U.uImp.value);
  const trail = put(new THREE.CylinderGeometry(0.02, 0.17, 1, 10, 1, true).translate(0, 0.5, 0).scale(1, 5, 1), new THREE.ShaderMaterial({ uniforms: { k: { value: 1 } }, vertexShader: 'varying float y; void main(){ y=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float y; uniform float k; void main(){ gl_FragColor=vec4(vec3(1.,.22,.18)*pow(1.-y,2.2)*1.1*k,1.); }', ...GLOW, side: THREE.DoubleSide }), 7);
  // Éclats de l'impact + poussière de données dans l'air
  { const N = phone ? 420 : 1300, a = new Float32Array(N * 3), s = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { const q = rand() * 6.283, y = rand(), r = 2 + rand() * 9; a.set([Math.cos(q) * r, y * 7, Math.sin(q) * r], i * 3); s.set([rand(), rand(), rand(), i % 2], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4)); U.uPx = { value: 1 };
    const o = new THREE.Points(g, mat(`attribute vec4 aS; uniform vec3 uImp; uniform float uPx; varying vec3 vC; void main(){ vec3 w=position; float size=1.6+aS.x*2.4;
        if(aS.w>.5){ float t=(P-.415)*9.; float a=aS.x*6.283,e=aS.y*1.45; vec3 d=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e))*(2.+aS.z*7.); w=uImp+d*t/(1.+t*.55)-vec3(0.,1.6*t*t,0.); w.y=max(w.y,.03);
          float l=step(0.,t)*(1.-smoothstep(.25,1.6+aS.z*.5,t)); vC=mix(RED,AMBER,aS.z)*l*1.6; size*=1.5*l; }
        else { w.y=mod(w.y+T*(.1+aS.y*.22),7.); vec2 st=state(w.xz); vC=tint(aS.z,st)*(.25+.75*pow(.5+.5*sin(T*1.7+aS.x*40.),3.))*smoothstep(.1,.24,P)*smoothstep(7.,5.,w.y)*.9; }
        vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(size*uPx*11./-mv.z,1.,22.*uPx); }`,
      `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; gl_FragColor=vec4(vC*(1.-d)*(1.-d)*2.,1.); }`, GLOW)); o.frustumCulled = false; o.renderOrder = 7; scene.add(o); }

  // ----- 6. Caméra : un seul mouvement continu, sans coupe -----
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const KEYS = [[0, V(1.6, 0.7, 8.2), V(0, 2.1, 0)], [0.15, V(6.4, 2.3, 8), V(0, 1.4, 0)], [0.32, V(9, 8, 9), V(0, 0.7, 0)], [0.42, V(9.2, 3.1, 6.2), V(2.6, 1.2, 0.8)], [0.55, V(3.4, 3.8, 11.2), V(0.6, 1.5, 0)], [0.67, V(-5, 8.6, 11.4), V(0, 1.4, 0)], [0.82, V(-10, 5.2, 13.8), V(0, 2.1, 0)], [1, V(-3.4, 4.2, 18.2), V(0, 2.5, 0)]];
  const eye = V(0, 0, 0), look = V(0, 0, 0);
  const spline = (n, p, o) => { let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
    const [k0, k1, k2, k3] = [Math.max(0, i - 1), i, i + 1, Math.min(KEYS.length - 1, i + 2)].map(j => KEYS[j]), h = k2[0] - k1[0], t = clamp((p - k1[0]) / h), t2 = t * t, t3 = t2 * t;
    ['x', 'y', 'z'].forEach(c => { const m1 = (k2[n][c] - k0[n][c]) / (k2[0] - k0[0] || 1) * h, m2 = (k3[n][c] - k1[n][c]) / (k3[0] - k1[0] || 1) * h;
      o[c] = (2 * t3 - 3 * t2 + 1) * k1[n][c] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * k2[n][c] + (t3 - t2) * m2; }); };

  let dpr = Math.min(devicePixelRatio || 1, crashes ? 1 : phone ? 1.5 : 1.75), w = 0, h = 0, far = 1;
  const resize = () => { w = stage.clientWidth; h = stage.clientHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); U.uPx.value = dpr * Math.min(1.2, h / 800);
    const a = w / h, tall = a < 0.9; far = tall ? 1.42 : a < 1.35 ? 1.2 : 1; camera.fov = tall ? 46 : 38; camera.aspect = a;
    if (tall) camera.setViewOffset(w, h, 0, h * 0.13, w, h); else camera.setViewOffset(w, h, -w * 0.2, -h * 0.02, w, h); camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(stage); resize();

  const FROM = V(9, 11, 5), IMP = U.uImp.value, BOUNCE = U.uBounce.value.clone().multiplyScalar(DOME + 0.35), GONE = V(24, 15, 9), HOVER = V(8.4, 7.2, 3.4), prev = V(0, 0, 0), dir = V(0, 1, 0), UP = V(0, 1, 0), pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const path = (p, o) => {   // trajet de l'intrus
    if (p < 0.415) o.copy(FROM).multiplyScalar(1.7).lerp(IMP, inn((p - 0.335) / 0.08));
    else if (p < 0.70) o.copy(IMP).lerp(HOVER, smooth(0.46, 0.66, p));
    else if (p < 0.80) o.copy(HOVER).addScaledVector(U.uBounce.value, smooth(0.70, 0.75, p) * 3).lerp(BOUNCE, inn((p - 0.755) / 0.045));
    else o.copy(BOUNCE).lerp(GONE, out((p - 0.80) / 0.13)); return o; };
  if (!phone) addEventListener('pointermove', (e) => { pointer.tx = e.clientX / innerWidth - 0.5; pointer.ty = e.clientY / innerHeight - 0.5; }, { passive: true });

  function draw(p, t) {
    U.P.value = p; U.T.value = t; titles(p);
    spline(1, p, eye); spline(2, p, look);
    const sway = Math.sin(t * 0.25) * 0.05 + pointer.x * 0.22; eye.sub(look); const c = Math.cos(sway), s = Math.sin(sway); eye.set(eye.x * c - eye.z * s, eye.y * (1 - pointer.y * 0.25), eye.x * s + eye.z * c).multiplyScalar(far).add(look);
    const shake = Math.exp(-Math.max(0, p - 0.415) * 45) * smooth(0.41, 0.415, p) * 0.28 + Math.exp(-Math.max(0, p - 0.80) * 60) * smooth(0.795, 0.80, p) * 0.12;
    camera.position.copy(eye).add(V(Math.sin(t * 61), Math.sin(t * 73), Math.sin(t * 57)).multiplyScalar(shake)); if (camera.position.y < 0.35) camera.position.y = 0.35; camera.lookAt(look);
    camera.rotateZ(Math.sin(smooth(0.36, 0.68, p) * Math.PI) * -0.07);
    path(p, intruder.position); path(p - 0.004, prev); dir.copy(prev).sub(intruder.position); const fast = Math.min(1, dir.length() * 1.6);
    intruder.visible = p > 0.335 && p < 0.93; intruder.scale.setScalar(1 + Math.sin(t * 5) * 0.05); spikes.rotation.set(t * 1.3, t * 1.7, 0);
    trail.visible = intruder.visible && fast > 0.02; trail.position.copy(intruder.position); if (trail.visible) trail.quaternion.setFromUnitVectors(UP, dir.normalize()); trail.material.uniforms.k.value = fast;
    redHalo.visible = intruder.visible; redHalo.position.copy(intruder.position); redHalo.material.uniforms.k.value = 0.75 + Math.sin(t * 6) * 0.12;
    const f = smooth(0.408, 0.416, p) * (1 - smooth(0.416, 0.5, p)), r = smooth(0.735, 0.76, p) * (1 - smooth(0.76, 0.9, p));
    flash.visible = f > 0.003; flash.material.uniforms.k.value = f * 0.95; save.visible = r > 0.003; save.material.uniforms.k.value = r * 0.75;
    core.material.uniforms.k.value = 0.3 * smooth(0.05, 0.3, p) * (1 - smooth(0.42, 0.5, p) * (1 - smooth(0.74, 0.8, p)));
    [redHalo, flash, core, save].forEach(o => o.quaternion.copy(camera.quaternion));
    renderer.render(scene, camera);
  }

  // ----- 7. Boucle : ne tourne que lorsque le film est à l'écran, et s'allège si l'appareil peine -----
  let last = 0, time = 0, alive = true, looping = false, still = 0; const times = [];
  const loop = (now) => {
    if (!alive || !near) { looping = false; root.classList.remove('film-on'); return; }
    requestAnimationFrame(loop);
    const goal = progress(), moving = Math.abs(goal - P) > 0.0004; still = moving ? 0 : still + 1;
    if (phone && still > 20 && now - last < 32) return;   // à l'arrêt : 30 images par seconde suffisent
    const raw = (now - last) / 1000; last = now; if (raw <= 0) return; const dt = Math.min(raw, 0.05);
    const r = film.getBoundingClientRect(); root.classList.toggle('film-on', r.top <= 0 && r.bottom >= innerHeight - 2);
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3); pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
    P += (goal - P) * (1 - Math.exp(-dt * 7)); time += dt; draw(P, time);
    if (forced) return; times.push(raw); if (times.length < 40) return;
    const mid = times.sort((a, b) => a - b)[20]; times.length = 0; if (mid > 0.036 && dpr > 0.7) { dpr = Math.max(0.65, dpr * 0.75); resize(); }
  };
  const wake = () => { if (!looping && alive && near) { looping = true; last = performance.now(); requestAnimationFrame(loop); } };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); alive = false; canvas.remove(); follow(); });
  addEventListener('pagehide', () => { if (phone && alive) { alive = false; renderer.dispose(); renderer.forceContextLoss(); } });
  document.addEventListener('visibilitychange', () => { last = performance.now(); times.length = 0; });
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* préparés au premier dessin */ }
  draw(P, 0); canvas.classList.add('ready'); return wake;
};

// Sans 3D (chargement en cours, panne), les textes suivent quand même le défilement
let following = false;
const follow = () => { if (following) return; following = true; const go = () => { if (near) { P = progress(); titles(P); } }; addEventListener('scroll', go, { passive: true }); go(); follow.stop = () => { removeEventListener('scroll', go); following = false; }; };
follow();
new IntersectionObserver(async ([e]) => {
  near = e.isIntersecting; if (!near) { root.classList.remove('film-on'); return; }
  if (start === null) { start = undefined; try { start = await boot(); if (start) follow.stop(); } catch (err) { console.warn('Film 3D indisponible', err); } }
  if (start) start();
}, { rootMargin: '60% 0px' }).observe(film);
})();
