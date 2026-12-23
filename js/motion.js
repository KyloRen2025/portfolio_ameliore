// ===== Motion design commun à toutes les pages =====
// Titres qui montent mot par mot, icônes qui se dessinent, lignes qui suivent le défilement,
// bandeau d'outils, boutons aimantés. Rien ne bouge si la personne a coupé les animations.
(() => {
if (!document.documentElement.classList.contains('motion-ok') || !('IntersectionObserver' in window)) return;
const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (x) => Math.max(0, Math.min(1, x));

// --- 1. Titres : chaque mot sort de derrière une ligne invisible ---
const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); seen.unobserve(e.target); } }), { threshold: 0.25 });
document.querySelectorAll('h1, section h2, .fact strong').forEach((title) => {
  if (title.closest('.is-film') || title.matches('[data-letters]')) return;
  let i = 0;
  const walk = (node) => [...node.childNodes].forEach((n) => {
    if (n.nodeType === 3) {
      const parts = n.data.split(/(\s+)/).filter(Boolean);
      n.replaceWith(...parts.map((t) => {
        if (/^\s+$/.test(t)) return document.createTextNode(' ');
        const box = document.createElement('span'), word = document.createElement('span');
        box.className = 'w'; word.textContent = t; word.style.setProperty('--i', i++); box.append(word); return box;
      }));
    } else if (n.nodeType === 1 && n.matches('[data-typed], [data-decrypt]')) { n.classList.add('w-soft'); n.style.setProperty('--i', i++); }
    else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
  });
  walk(title); title.classList.add('split'); seen.observe(title);
});

// --- 2. Icônes des cartes : le trait se dessine ---
document.querySelectorAll('.spotlight svg path').forEach((p) => { p.setAttribute('pathLength', '1'); p.classList.add('draw'); });

// --- 3. Lignes qui avancent avec le défilement (parcours, étapes) ---
const rails = [...document.querySelectorAll('.timeline, .steps')].map((el) => { el.classList.add('rail'); return { el, items: [...el.children], on: false }; });
const update = () => rails.forEach((r) => {
  if (!r.on) return;
  const b = r.el.getBoundingClientRect(), wide = r.el.matches('.steps') && innerWidth >= 768;
  const p = wide ? clamp((innerHeight * 0.85 - b.top) / (innerHeight * 0.5)) : clamp((innerHeight * 0.62 - b.top) / b.height);
  r.el.style.setProperty('--p', p.toFixed(4));
  r.items.forEach((li, i) => li.classList.toggle('on', p > (wide ? i / r.items.length : (li.offsetTop + 28) / b.height) + 0.001));
});
if (rails.length) {
  const io = new IntersectionObserver((list) => { list.forEach((e) => { rails.find((r) => r.el === e.target).on = e.isIntersecting; }); update(); }, { rootMargin: '10% 0px' });
  rails.forEach((r) => io.observe(r.el));
  addEventListener('scroll', update, { passive: true }); addEventListener('resize', update);
}

// --- 4. Bandeau d'outils : défile en continu, accélère quand on fait défiler la page ---
document.querySelectorAll('[data-marquee]').forEach((el) => {
  const track = document.createElement('div'); track.className = 'marquee-track';
  const group = document.createElement('div'); group.className = 'marquee-group'; group.append(...el.children);
  const copies = [1, 2, 3].map(() => { const c = group.cloneNode(true); c.setAttribute('aria-hidden', 'true'); return c; });
  track.append(group, ...copies); el.className = 'marquee'; el.append(track);
  const anim = track.getAnimations && track.getAnimations()[0]; if (!anim) return;
  let y = scrollY, speed = 1, live = false, queued = false;
  const ease = () => { speed += (1 - speed) * 0.06; anim.playbackRate = speed; if (live && Math.abs(speed - 1) > 0.02) requestAnimationFrame(ease); else { queued = false; anim.playbackRate = speed = 1; } };
  new IntersectionObserver(([e]) => { live = e.isIntersecting; y = scrollY; if (live) anim.play(); else anim.pause(); }).observe(el);
  addEventListener('scroll', () => { const d = scrollY - y; y = scrollY; if (!live) return; speed = Math.max(-6, Math.min(6, speed + d * 0.02)); if (!queued) { queued = true; requestAnimationFrame(ease); } }, { passive: true });
});

// --- 5. Boutons aimantés (souris seulement) ---
if (mouse) document.querySelectorAll('section a.rounded-lg, form button[type="submit"]').forEach((b) => {
  b.classList.add('magnet');
  b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.translate = `${((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1)}px ${((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1)}px`; });
  b.addEventListener('pointerleave', () => { b.style.translate = ''; });
});

// --- 6. Page d'entrée : le nom monte lettre par lettre, puis réagit à la souris ou au doigt ---
document.querySelectorAll('[data-letters]').forEach((title) => {
  const lines = [...title.children], label = document.createElement('span');
  label.className = 'sr-only'; label.textContent = lines.map((l) => l.textContent.trim()).join(' ');
  let i = 0;
  const letters = lines.flatMap((line) => {
    const list = Array.from(line.textContent.trim(), (c) => { const s = document.createElement('span'); s.textContent = c; s.style.setProperty('--i', i++); return s; });
    line.setAttribute('aria-hidden', 'true'); line.replaceChildren(...list); return list;
  });
  title.prepend(label); title.classList.add('letters');
  // Une vague de lumière traverse le nom : sous la souris, ou toute seule de temps en temps
  let spots = [], x = -9999, y = -9999, active = false, wave = -1, last = 0;
  const heat = letters.map(() => 0);
  const measure = () => { spots = letters.map((l) => { const r = l.getBoundingClientRect(); return [r.left + r.width / 2, r.top + scrollY + r.height / 2]; }); };
  const frame = (now) => {
    const dt = Math.max(0.001, Math.min(0.05, (now - last) / 1000)); last = now; let hot = wave >= 0;
    if (wave >= 0) { wave += dt * 1.1; if (wave > 1.7) wave = -1; }
    const size = title.clientHeight * 0.36, w = innerWidth;
    letters.forEach((l, k) => {
      const [cx, cy] = spots[k], d = Math.hypot(cx - x, cy - y - scrollY) / size;
      let goal = Math.exp(-d * d * 1.6);
      if (wave >= 0) goal = Math.max(goal, Math.exp(-Math.pow((cx / w + (cy / innerHeight) * 0.3 - wave + 0.25) / 0.11, 2)));
      heat[k] += (goal - heat[k]) * Math.min(1, dt * 9); if (heat[k] > 0.004 || goal > 0.004) hot = true;
      l.style.setProperty('--k', heat[k].toFixed(3));
    });
    if (hot && !document.hidden) requestAnimationFrame(frame); else active = false;
  };
  const wake = () => { if (!active) { active = true; last = performance.now(); measure(); requestAnimationFrame(frame); } };
  setTimeout(() => {
    title.classList.add('ready');
    if (mouse) addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; wake(); }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { x = y = -9999; });
    addEventListener('resize', () => { if (active) measure(); });
    const pulse = () => { if (!document.hidden && x < -999) { wave = 0; wake(); } setTimeout(pulse, 6500); };
    pulse();
  }, 2300);
});
})();
