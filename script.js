// Fills in the current year in the footer (any element with class "year")
document.querySelectorAll('.year').forEach(function (el) {
  el.textContent = new Date().getFullYear();
});

const heroVideo = document.getElementById('heroVideo');
if (heroVideo) {
  heroVideo.addEventListener('ended', () => {
    heroVideo.removeAttribute('autoplay'); // so it doesn't restart itself
    heroVideo.load();                      // resets to the poster (thumbnail)
  }, { once: true });
}
const sections = document.querySelectorAll('.project-section');
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    entry.target.classList.toggle('is-active', entry.isIntersecting);
  });
}, { rootMargin: '-40% 0px -55% 0px' });  // active when a section crosses the middle of the screen

sections.forEach((section) => observer.observe(section));

// intro animation code 
// OPTIONAL: click the name to replay the landing. Paste at the bottom of script.js.
const nameEl = document.querySelector('.masthead .name');
if (nameEl) {
  nameEl.style.cursor = 'pointer';
  nameEl.addEventListener('click', () => {
    const targets = document.querySelectorAll(
      '.name span, .masthead .contact, .masthead .tagline, .masthead .portrait, .work'
    );
    targets.forEach((el) => { el.style.animation = 'none'; });
    void nameEl.offsetWidth;                       // forces a reflow so the animation can restart
    targets.forEach((el) => { el.style.animation = ''; });
  });
}

/*
  cursor-blocks.js
  Orange square cursor, a tumbling block trail, and elastic collisions with the
  home page elements. Knocked things reset once you scroll past them.

  Add it AFTER script.js in index.html:
    <script src="script.js" defer></script>
    <script src="cursor-blocks.js" defer></script>

  It is self-contained (injects its own CSS) and wrapped in a function, so it
  can't clash with variables in script.js.
*/
(function () {
  'use strict';

  // Only for real mice, and only if the visitor hasn't asked for less motion.
  var isMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!isMouse || reduceMotion) return;

  /* ------------------------------------------------------------------
     Tweak these
  ------------------------------------------------------------------ */
  var CURSOR_SIZE = 14;                         // px
  var ORANGE = { h: 22, s: 100, l: 55 };        // hsl of the cursor and trail
  var TRAIL_MAX = 360;                          // max trail squares alive at once

  // What can be knocked around. Each entry matches elements by CSS selector.
  //   push     how far (px) it slides per px/frame of cursor speed
  //   maxMove  furthest it can be knocked from its home spot (px)
  //   spin     degrees of twist per hit; maxSpin caps the total tilt
  //   k, damp  spring stiffness / damping (lower damp = more wobble)
  //   fit      shrink block-level text to its real width so hits feel accurate
  //   tip      the element can be knocked right over onto its side
  var BLOCKS = [
    { sel: '.masthead .name span', push: 1.1,  maxMove: 280, spin: 0.9,  maxSpin: 30, k: 0.10, damp: 0.80, fit: true },
    { sel: '.masthead .contact',   push: 0.9,  maxMove: 220, spin: 0.7,  maxSpin: 22, k: 0.10, damp: 0.80, fit: true },
    { sel: '.masthead .tagline',   push: 0.9,  maxMove: 240, spin: 0.7,  maxSpin: 20, k: 0.10, damp: 0.80, fit: true },
    { sel: '.masthead .portrait',  push: 0.5,  maxMove: 240, spin: 0.25, maxSpin: 7,  k: 0.07, damp: 0.84,
      tip: true, tipSpeed: 9 },
    { sel: '.section-title',       push: 0.8,  maxMove: 200, spin: 0.6,  maxSpin: 14, k: 0.10, damp: 0.80, fit: true },
    { sel: '.card',                push: 0.35, maxMove: 50,  spin: 0.15, maxSpin: 4,  k: 0.12, damp: 0.78 }
  ];

  /* ------------------------------------------------------------------
     Setup: styles, cursor, trail canvas
  ------------------------------------------------------------------ */
  var orangeCss = 'hsl(' + ORANGE.h + ' ' + ORANGE.s + '% ' + ORANGE.l + '%)';
  var style = document.createElement('style');
  style.textContent =
    'html.bc-on, html.bc-on * { cursor: none !important; }' +
    'html { overflow-x: clip; }' +
    '#bc-cursor { position: fixed; left: 0; top: 0; width: ' + CURSOR_SIZE + 'px; height: ' + CURSOR_SIZE + 'px;' +
    ' background: ' + orangeCss + '; border-radius: 3px; pointer-events: none; z-index: 2147483647;' +
    ' box-shadow: 0 0 0 1.5px rgba(255,255,255,.9), 0 3px 10px rgba(255,106,26,.5);' +
    ' opacity: 0; transition: opacity .15s; will-change: transform; }' +
    '#bc-trail { position: fixed; left: 0; top: 0; width: 100%; height: 100%;' +
    ' pointer-events: none; z-index: 2147483646; }';
  document.head.appendChild(style);

  var cursor = document.createElement('div');
  cursor.id = 'bc-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cursor);

  var canvas = document.createElement('canvas');
  canvas.id = 'bc-trail';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');
  var dpr = 1;

  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }

  /* ------------------------------------------------------------------
     Blocks: the page elements that get knocked around.
     They move with the individual CSS properties translate / rotate / scale
     (not "transform"), so they never fight your intro bounce animation.
  ------------------------------------------------------------------ */
  var blocks = [];
  BLOCKS.forEach(function (cfg) {
    document.querySelectorAll(cfg.sel).forEach(function (el) {
      var display = getComputedStyle(el).display;
      if (display === 'inline') { el.style.display = 'inline-block'; }          // transforms need a box
      if (cfg.fit && (display === 'block' || display === 'list-item')) { el.style.width = 'fit-content'; }
      blocks.push({
        el: el, cfg: cfg,
        x: 0, y: 0, r: 0, q: 0,            // current offset, rotation, squash
        vx: 0, vy: 0, vr: 0, vq: 0,        // velocities
        tx: 0, ty: 0, tr: 0,               // where the springs are pulling it (its "knocked" spot)
        ax: 0, ay: 0,                      // axis of the last hit, for squash direction
        tipped: false, touching: false, awake: false, lastHit: 0
      });
    });
  });

  function writeBlock(b) {
    var sx = 1 - b.q * b.ax + b.q * b.ay * 0.6;
    var sy = 1 - b.q * b.ay + b.q * b.ax * 0.6;
    b.el.style.translate = b.x.toFixed(2) + 'px ' + b.y.toFixed(2) + 'px';
    b.el.style.rotate = b.r.toFixed(2) + 'deg';
    b.el.style.scale = sx.toFixed(3) + ' ' + sy.toFixed(3);
  }

  function clearBlockStyles(b) {
    b.el.style.translate = '';
    b.el.style.rotate = '';
    b.el.style.scale = '';
    b.el.style.willChange = '';
  }

  function atHome(b) { return b.tx === 0 && b.ty === 0 && b.tr === 0; }

  function resetBlock(b) {
    b.x = b.y = b.r = b.q = 0;
    b.vx = b.vy = b.vr = b.vq = 0;
    b.tx = b.ty = b.tr = 0;
    b.tipped = false;
    b.touching = false;
    b.awake = false;
    clearBlockStyles(b);
  }

  function resetAll() { blocks.forEach(resetBlock); }

  function stepBlocks(dt) {
    blocks.forEach(function (b) {
      if (!b.awake) return;
      var c = b.cfg;
      var d = Math.pow(c.damp, dt);

      b.vx = (b.vx + (b.tx - b.x) * c.k * dt) * d;  b.x += b.vx * dt;
      b.vy = (b.vy + (b.ty - b.y) * c.k * dt) * d;  b.y += b.vy * dt;
      b.vr = (b.vr + (b.tr - b.r) * c.k * dt) * d;  b.r += b.vr * dt;
      b.vq = (b.vq - b.q * 0.22 * dt) * Math.pow(0.75, dt);  b.q += b.vq * dt;

      var settled =
        Math.abs(b.tx - b.x) < 0.05 && Math.abs(b.vx) < 0.05 &&
        Math.abs(b.ty - b.y) < 0.05 && Math.abs(b.vy) < 0.05 &&
        Math.abs(b.tr - b.r) < 0.05 && Math.abs(b.vr) < 0.05 &&
        Math.abs(b.q) < 0.002 && Math.abs(b.vq) < 0.002;

      if (settled) {
        b.x = b.tx; b.y = b.ty; b.r = b.tr; b.q = 0;
        b.vx = b.vy = b.vr = b.vq = 0;
        b.awake = false;
        if (atHome(b)) { clearBlockStyles(b); }
        else { writeBlock(b); b.el.style.willChange = ''; }
      } else {
        writeBlock(b);
      }
    });
  }

  function hitBlock(b, rect, hx, hy, vx, vy, sp, now) {
    if (sp < 2) return false;
    var c = b.cfg;
    var s = Math.min(sp, 45);
    var nx = vx / sp, ny = vy / sp;
    var w = b.el.offsetWidth, h = b.el.offsetHeight;
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;

    // Torque: hitting off-center twists it, hitting dead-center just shoves it.
    var torque = clamp(((hx - cx) * ny - (hy - cy) * nx) / ((Math.max(w, h) / 2) || 1), -1, 1);

    var push = b.tipped ? c.push * 0.5 : c.push;
    b.tx = clamp(b.tx + nx * s * push, -c.maxMove, c.maxMove);
    b.ty = clamp(b.ty + ny * s * push, -c.maxMove, c.maxMove);
    b.vx += nx * s * 0.4;
    b.vy += ny * s * 0.4;

    if (c.tip && !b.tipped && s >= c.tipSpeed) {
      // Knocked right over onto its side, toward whichever way keeps it on screen.
      var dir = nx >= 0 ? 1 : -1;
      var reach = h / 2 + w * 0.25;
      if (dir > 0 && cx + reach > window.innerWidth - 8) dir = -1;
      else if (dir < 0 && cx - reach < 8) dir = 1;
      b.tipped = true;
      b.tr = dir * 84;
      b.tx += dir * w * 0.25;
      b.ty += (h - w) / 2;          // lands on the floor instead of hovering
      b.vr += dir * 6;
    } else if (!b.tipped) {
      b.tr = clamp(b.tr + torque * s * c.spin, -c.maxSpin, c.maxSpin);
    }
    b.vr += torque * s * 0.25;

    b.ax = Math.abs(nx);
    b.ay = Math.abs(ny);
    b.vq += 0.03 + s * 0.004;       // squash on impact, springs back with a wobble

    b.lastHit = now;
    if (!b.awake) { b.awake = true; b.el.style.willChange = 'translate, rotate, scale'; }
    return true;
  }

  // Everything resets once you scroll past it (its home spot leaves the top of the screen).
  window.addEventListener('scroll', function () {
    blocks.forEach(function (b) {
      if (atHome(b) && !b.awake && b.x === 0 && b.y === 0 && b.r === 0) return;
      var rect = b.el.getBoundingClientRect();
      var homeBottom = rect.top + rect.height / 2 - b.y + b.el.offsetHeight / 2;
      if (homeBottom < -20) resetBlock(b);
    });
  }, { passive: true });

  // Clicking the name replays your landing animation, so tidy up the knocked pieces too.
  var nameEl = document.querySelector('.masthead .name');
  if (nameEl) nameEl.addEventListener('click', resetAll);

  /* ------------------------------------------------------------------
     Trail: little orange blocks that tumble and fall
  ------------------------------------------------------------------ */
  var particles = [];
  var canvasDirty = false;

  function spawn(x, y, vx, vy, size, decay) {
    if (particles.length >= TRAIL_MAX) particles.shift();
    particles.push({
      x: x, y: y, vx: vx, vy: vy, size: size,
      life: 1, decay: decay,
      rot: rand(0, Math.PI / 2), vr: rand(-0.15, 0.15),
      hue: ORANGE.h + rand(-4, 14)
    });
  }

  function layTrail(x0, y0, x1, y1, sp, vx, vy) {
    var n = Math.min(12, Math.floor(sp / 7));
    if (n < 1 && sp > 0.8 && Math.random() < 0.5) n = 1;
    for (var i = 1; i <= n; i++) {
      var t = i / n;
      spawn(
        x0 + (x1 - x0) * t, y0 + (y1 - y0) * t,
        rand(-0.5, 0.5) - vx * 0.03, rand(-0.6, 0.3) - vy * 0.03,
        clamp(5 + sp * 0.18, 5, 12) * rand(0.8, 1.2),
        rand(0.018, 0.03)
      );
    }
  }

  function burst(x, y) {
    for (var i = 0; i < 8; i++) {
      var a = rand(0, Math.PI * 2), v = rand(1.5, 4.5);
      spawn(x, y, Math.cos(a) * v, Math.sin(a) * v - 1, rand(5, 9), rand(0.02, 0.035));
    }
  }

  function drawParticles(dt) {
    if (!particles.length) {
      if (canvasDirty) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvasDirty = false;
      }
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvasDirty = true;

    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= p.decay * dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 0.035 * dt;                       // gravity: they tumble like dropped blocks
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;

      var s = p.size * (0.25 + 0.75 * p.life);
      var cos = Math.cos(p.rot) * dpr, sin = Math.sin(p.rot) * dpr;
      ctx.setTransform(cos, sin, -sin, cos, p.x * dpr, p.y * dpr);
      ctx.fillStyle = 'hsla(' + p.hue + ',' + ORANGE.s + '%,' +
        (ORANGE.l + (1 - p.life) * 18) + '%,' + (p.life * 0.9).toFixed(3) + ')';
      ctx.fillRect(-s / 2, -s / 2, s, s);
    }
  }

  /* ------------------------------------------------------------------
     Pointer + main loop
  ------------------------------------------------------------------ */
  var mx = 0, my = 0, px = 0, py = 0;
  var active = false;
  var overLink = false;
  var rot = 0, pulse = 0, linkScale = 0;
  var half = CURSOR_SIZE / 2;

  document.addEventListener('pointermove', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    mx = e.clientX; my = e.clientY;
    if (!active) {
      active = true;
      px = mx; py = my;                         // no streak from wherever the cursor last was
      document.documentElement.classList.add('bc-on');
      cursor.style.opacity = '1';
    }
  }, { passive: true });

  document.addEventListener('pointerover', function (e) {
    overLink = !!(e.target.closest && e.target.closest('a, button'));
  }, { passive: true });

  document.documentElement.addEventListener('mouseleave', function () {
    active = false;
    cursor.style.opacity = '0';
  });

  function collide(x0, y0, x1, y1, vx, vy, sp, now) {
    var steps = Math.max(1, Math.ceil(sp / 8));   // sample along the path so fast flicks can't skip over thin text
    var pad = half;
    blocks.forEach(function (b) {
      var rect = b.el.getBoundingClientRect();
      if (rect.bottom < -50 || rect.top > window.innerHeight + 50) { b.touching = false; return; }

      var inside = false, hx = x1, hy = y1;
      for (var i = 1; i <= steps; i++) {
        var t = i / steps;
        var sx = x0 + (x1 - x0) * t, sy = y0 + (y1 - y0) * t;
        if (sx > rect.left - pad && sx < rect.right + pad && sy > rect.top - pad && sy < rect.bottom + pad) {
          inside = true; hx = sx; hy = sy;
          break;
        }
      }
      if (inside && (!b.touching || (sp > 9 && now - b.lastHit > 110))) {
        if (hitBlock(b, rect, hx, hy, vx, vy, sp, now)) { pulse = 1; burst(hx, hy); }
      }
      b.touching = inside;
    });
  }

  var last = 0;
  function frame(t) {
    var dt = last ? Math.min((t - last) / 16.667, 2.5) : 1;
    last = t;

    if (active) {
      var vx = mx - px, vy = my - py;
      var sp = Math.sqrt(vx * vx + vy * vy);
      if (sp > 0) {
        layTrail(px, py, mx, my, sp, vx, vy);
        collide(px, py, mx, my, vx, vy, sp, t);
      }
      px = mx; py = my;

      // Cursor: tilts with speed, pops on impact, grows a touch over links.
      rot += (clamp(vx * 1.6, -40, 40) - rot) * 0.25;
      pulse *= Math.pow(0.86, dt);
      linkScale += ((overLink ? 0.35 : 0) - linkScale) * 0.2;
      var scale = 1 + pulse * 0.6 + linkScale;
      cursor.style.transform =
        'translate3d(' + (mx - half).toFixed(1) + 'px,' + (my - half).toFixed(1) + 'px,0) ' +
        'rotate(' + rot.toFixed(1) + 'deg) scale(' + scale.toFixed(3) + ')';
    }

    stepBlocks(dt);
    drawParticles(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();