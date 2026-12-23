// ===== Animations du portfolio =====
(function () {
  // Les animations sont actives pour tout le monde, même si l'appareil en demande moins.
  // Dans ce cas, un lien discret en bas de page permet de les couper (et de les remettre).
  const root = document.documentElement;
  const wantsLess = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let motionOk = true;
  try { motionOk = localStorage.getItem('fx-motion') !== '0'; } catch (e) { /* stockage bloqué */ }
  if (motionOk) root.classList.add('motion-ok');
  const reduceMotion = wantsLess && !motionOk;
  const place = document.querySelector('footer') || (!motionOk && document.querySelector('.intro-card'));
  if (wantsLess && place) {
    const toggle = document.createElement('button');
    toggle.type = 'button'; toggle.className = 'motion-toggle';
    toggle.textContent = motionOk ? 'Couper les animations' : 'Activer les animations';
    toggle.addEventListener('click', () => {
      try { localStorage.setItem('fx-motion', motionOk ? '0' : '1'); } catch (e) { return; }
      location.reload();
    });
    place.appendChild(toggle);
  }

  // --- 1. Menu mobile ---
  const btn = document.getElementById('hamburger-btn');
  const menu = document.getElementById('mobile-menu');
  if (btn && menu) {
    menu.classList.remove('hidden');
    menu.classList.add('menu-closed');
    const iconOpen = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>';
    const iconClose = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>';
    const svg = btn.querySelector('svg');
    const setOpen = (open) => {
      menu.classList.toggle('menu-closed', !open);
      btn.setAttribute('aria-expanded', open);
      btn.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
      if (svg) svg.innerHTML = open ? iconClose : iconOpen;
    };
    setOpen(false);
    btn.addEventListener('click', () => setOpen(menu.classList.contains('menu-closed')));
    menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setOpen(false)));
  }

  // --- 2. Header qui change au défilement + bouton retour en haut ---
  const header = document.getElementById('site-header');
  const topBtn = document.createElement('button');
  topBtn.id = 'back-to-top';
  topBtn.setAttribute('aria-label', 'Retour en haut');
  topBtn.className = 'fixed bottom-6 right-6 z-50 w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg flex items-center justify-center';
  topBtn.innerHTML = '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7"/></svg>';
  topBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  if (header) document.body.appendChild(topBtn);
  const onScroll = () => {
    if (header) header.classList.toggle('scrolled', window.scrollY > 10);
    topBtn.classList.toggle('show', window.scrollY > 400);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // --- 3. Apparition des éléments au défilement ---
  const targets = document.querySelectorAll(
    'section .grid > div:not(.fact), #certifications .space-y-6 > div, #contact form, footer .grid > div, .steps > li, .timeline > li'
  );
  targets.forEach((el, i) => {
    el.classList.add('reveal');
    const siblings = el.parentElement ? Array.from(el.parentElement.children) : [];
    el.style.transitionDelay = (siblings.indexOf(el) % 6) * 90 + 'ms';
  });
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    targets.forEach(el => io.observe(el));
  } else {
    targets.forEach(el => el.classList.add('is-visible'));
  }

  // --- 4. Lumière qui suit la souris sur les cartes (pas au doigt : la carte resterait penchée) ---
  if (window.matchMedia('(hover: hover)').matches) document.querySelectorAll('.spotlight').forEach(card => {
    card.addEventListener('mousemove', (e) => {
      const r = card.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      card.style.setProperty('--mx', x + 'px');
      card.style.setProperty('--my', y + 'px');
      if (reduceMotion) return;
      // Inclinaison 3D de la carte vers la souris
      const rx = ((y / r.height) - 0.5) * -10, ry = ((x / r.width) - 0.5) * 10;
      if (!card.classList.contains('is-visible') && card.classList.contains('reveal')) return;
      card.classList.remove('tilt-reset'); card.classList.add('tilting');
      card.style.transitionDelay = '0ms';
      card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(8px)`;
    });
    card.addEventListener('mouseleave', () => {
      card.classList.remove('tilting'); card.classList.add('tilt-reset');
      card.style.transform = '';
    });
  });

  // --- 5. Effet machine à écrire ---
  // data-typed="mot1|mot2|mot3" : fait défiler les mots en boucle
  // data-type-once : tape le texte une seule fois
  // On modifie le texte sur place : remplacer le nœud relancerait Tailwind à chaque lettre
  const textNode = (el) => { el.textContent = el.textContent.trim(); return el.firstChild || el.appendChild(document.createTextNode('')); };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  document.querySelectorAll('[data-typed]').forEach(async (el) => {
    const words = el.dataset.typed.split('|');
    if (reduceMotion) { el.textContent = words[0]; return; }
    el.classList.add('cursor');
    const node = textNode(el);
    let i = 0;
    while (true) {
      const w = words[i % words.length];
      for (let k = node.data.length; k <= w.length; k++) { node.data = w.slice(0, k); await sleep(90); }
      await sleep(1800);
      for (let k = w.length; k >= 0; k--) { node.data = w.slice(0, k); await sleep(45); }
      await sleep(300);
      i++;
    }
  });
  document.querySelectorAll('[data-type-once]').forEach(async (el) => {
    const text = el.textContent.trim();
    if (reduceMotion) return;
    const node = textNode(el); node.data = '';
    el.classList.add('cursor');
    await sleep(parseInt(el.dataset.typeOnce || '0', 10));
    for (let k = 1; k <= text.length; k++) { node.data = text.slice(0, k); await sleep(55); }
  });

  // --- 5b. Déchiffrement : data-decrypt affiche des symboles puis révèle le texte ---
  const GLYPHS = '01<>/#$%&*+=?ABCDEF';
  if (!reduceMotion) document.querySelectorAll('[data-decrypt]').forEach((el) => {
    const text = el.textContent; let start = null;
    const label = document.createElement('span'); label.className = 'sr-only'; label.textContent = text;
    const view = document.createElement('span'); view.setAttribute('aria-hidden', 'true');
    view.textContent = text; const node = view.firstChild;
    el.replaceChildren(label, view);
    const tick = (now) => {
      if (start === null) start = now;
      const done = (now - start) / 1100 * text.length;
      node.data = Array.from(text, (c, i) => i < done || c === ' ' ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).join('');
      if (done < text.length) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  // --- 5c. Mots qui s'allument au défilement : data-light ---
  if (!reduceMotion) document.querySelectorAll('[data-light]').forEach((el) => {
    const words = el.textContent.trim().split(/\s+/).map((w) => { const s = document.createElement('span'); s.textContent = w; return s; });
    el.replaceChildren(...words.flatMap((s) => [s, ' ']));
    const update = () => {
      const r = el.getBoundingClientRect();
      const p = (innerHeight * 0.88 - r.top) / (innerHeight * 0.4 + r.height) * (words.length + 4);
      words.forEach((s, i) => s.style.setProperty('--lit', Math.max(0.2, Math.min(1, (p - i) / 4)).toFixed(2)));
    };
    addEventListener('scroll', update, { passive: true }); addEventListener('resize', update); update();
  });

  // --- 6. Fond animé « réseau » ---
  document.querySelectorAll('canvas.bg-network').forEach((canvas) => {
    const ctx = canvas.getContext('2d');
    let w, h, points = [];
    const mouse = { x: -9999, y: -9999 };
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.offsetWidth; h = canvas.offsetHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(90, Math.floor((w * h) / 16000));
      points = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - .5) * .4, vy: (Math.random() - .5) * .4
      }));
    };
    const draw = () => {
      // Caché quand la 3D tourne : inutile de le dessiner
      if (document.documentElement.classList.contains('fx3d')) { if (!reduceMotion) requestAnimationFrame(draw); return; }
      ctx.clearRect(0, 0, w, h);
      for (const p of points) {
        if (!reduceMotion) {
          p.x += p.vx; p.y += p.vy;
          if (p.x < 0 || p.x > w) p.vx *= -1;
          if (p.y < 0 || p.y > h) p.vy *= -1;
        }
        ctx.fillStyle = 'rgba(96,165,250,.7)';
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i], b = points[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 130) {
            ctx.strokeStyle = `rgba(59,130,246,${(1 - d / 130) * .35})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
        const md = Math.hypot(points[i].x - mouse.x, points[i].y - mouse.y);
        if (md < 180) {
          ctx.strokeStyle = `rgba(147,197,253,${(1 - md / 180) * .6})`;
          ctx.beginPath(); ctx.moveTo(points[i].x, points[i].y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
        }
      }
      if (!reduceMotion) requestAnimationFrame(draw);
    };
    const host = canvas.parentElement;
    host.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    });
    host.addEventListener('mouseleave', () => { mouse.x = mouse.y = -9999; });
    window.addEventListener('resize', resize);
    resize(); draw();
  });

  // --- 6b. Formulaire de contact ---
  // Avec une clé Web3Forms (data-key), le message part directement, sans quitter la page.
  // Sans clé, ou si l'envoi échoue, on passe par la messagerie du visiteur avec le message déjà rédigé.
  const form = document.getElementById('contact-form');
  if (form) {
    const $ = (id) => document.getElementById(id), v = (n) => form.elements[n].value.trim();
    const send = form.querySelector('button[type="submit"]'), label = send.textContent;
    const to = form.getAttribute('action').slice('mailto:'.length), key = form.dataset.key;
    const busy = (on) => { send.disabled = on; send.textContent = on ? 'Envoi en cours…' : label; send.classList.toggle('is-busy', on); };
    // Prépare les liens de secours et renvoie l'adresse mailto: complète
    const byMail = (hint) => {
      const subject = `Portfolio : message de ${v('name')}`, body = `${v('message')}\n\n${v('name')}\n${v('email')}`;
      const q = (t) => encodeURIComponent(t.replace(/\r?\n/g, '\r\n'));
      $('contact-gmail').href = `https://mail.google.com/mail/?view=cm&fs=1&to=${q(to)}&su=${q(subject)}&body=${q(body)}`;
      $('contact-copy').textContent = 'Copier le message';
      $('contact-copy').onclick = async (ev) => {
        const b = ev.currentTarget;
        try { await navigator.clipboard.writeText(`À : ${to}\n${subject}\n\n${body}`); b.textContent = 'Message copié'; } catch (err) { b.textContent = 'Copie impossible : sélectionne le texte'; }
      };
      if (hint) $('contact-hint').textContent = hint;
      $('contact-status').hidden = false;
      return `mailto:${to}?subject=${q(subject)}&body=${q(body)}`;
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      $('contact-done').hidden = true; $('contact-status').hidden = true;
      if (!key) { location.href = byMail(); return; }
      busy(true);
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
      try {
        const r = await fetch('https://api.web3forms.com/submit', {
          method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ access_key: key, subject: `Portfolio : message de ${v('name')}`, from_name: 'Portfolio', name: v('name'), email: v('email'), message: v('message') })
        });
        const answer = await r.json();
        if (!r.ok || answer.success !== true) throw new Error('refusé');
        form.reset(); $('contact-done').hidden = false;
      } catch (err) {
        byMail("L'envoi n'a pas abouti. Ton message est gardé : tu peux me l'envoyer autrement.");
      } finally { clearTimeout(timer); busy(false); }
    });
  }

  // --- 7. Année automatique dans le footer ---
  document.querySelectorAll('[data-year]').forEach(el => el.textContent = new Date().getFullYear());
})();
