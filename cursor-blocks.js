/*
  cursor-blocks.js
  Orange square cursor, a tumbling block trail, elastic collisions with the home
  page elements, and a supercharge: hit something enough times and it turns teal,
  crackles with lightning, then explodes into pieces that fade. Everything resets
  once you scroll past it.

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
  var CHARGE_LEAK = 0.7;                        // charge lost per second once you stop hitting

  // What can be knocked around. Each entry matches elements by CSS selector.
  //   push     how far (px) it slides per px/frame of cursor speed
  //   maxMove  furthest it can be knocked from its home spot (px)
  //   spin     degrees of twist per hit; maxSpin caps the total tilt
  //   k, damp  spring stiffness / damping (lower damp = more wobble)
  //   fit      shrink block-level text to its real width so hits feel accurate
  //   tip      the element can be knocked right over onto its side
  //   charge   hits needed to supercharge and explode (leave out = can't explode)
  //   zap      hits needed for a blue lightning outline (no explosion, no tint)
  //   soft     scales how hard hits kick it (1 = normal, 0.3 = gentle wobble)
  var BLOCKS = [
    { sel: '.masthead .name span', push: 1.1,  maxMove: 280, spin: 0.9,  maxSpin: 30, k: 0.10, damp: 0.80, fit: true, charge: 9 },
    { sel: '.masthead .contact',   push: 0.9,  maxMove: 220, spin: 0.7,  maxSpin: 22, k: 0.10, damp: 0.80, fit: true },
    { sel: '.masthead .tagline',   push: 0.9,  maxMove: 240, spin: 0.7,  maxSpin: 20, k: 0.10, damp: 0.80, fit: true },
    { sel: '.masthead .portrait',  push: 0.15, maxMove: 12,  spin: 0.1,  maxSpin: 2.5, k: 0.10, damp: 0.74,
      soft: 0.3, zap: 8 },
    { sel: '.section-title',       push: 0.8,  maxMove: 200, spin: 0.6,  maxSpin: 14, k: 0.10, damp: 0.80, fit: true },
    { sel: '.card',                push: 0.35, maxMove: 50,  spin: 0.15, maxSpin: 4,  k: 0.12, damp: 0.78 },

    /* ---- project pages ---- */
    { sel: '.section-label .big',  push: 0.8,  maxMove: 160, spin: 0.6,  maxSpin: 14, k: 0.10, damp: 0.80, fit: true },
    { sel: '.btn-link',            push: 0.35, maxMove: 50,  spin: 0.15, maxSpin: 4,  k: 0.12, damp: 0.78 }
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
     Lightning + effects layer (drawn on the canvas)
  ------------------------------------------------------------------ */
  var particles = [];
  var bolts = [];
  var flashes = [];
  var canvasDirty = false;

  // Jagged bolt between two points (midpoint displacement).
  function makeBolt(x0, y0, x1, y1, jit) {
    var pts = [[x0, y0], [x1, y1]];
    for (var lvl = 0; lvl < 3; lvl++) {
      var out = [pts[0]];
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i];
        var dx = b[0] - a[0], dy = b[1] - a[1];
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var off = rand(-jit, jit);
        out.push([(a[0] + b[0]) / 2 - dy / len * off, (a[1] + b[1]) / 2 + dx / len * off], b);
      }
      pts = out;
      jit *= 0.55;
    }
    return pts;
  }

  function addBolt(x0, y0, x1, y1, life, width, blue) {
    if (bolts.length > 90) bolts.shift();
    var dx = x1 - x0, dy = y1 - y0;
    var len = Math.sqrt(dx * dx + dy * dy);
    bolts.push({ pts: makeBolt(x0, y0, x1, y1, len * 0.28), life: life, max: life, w: width, blue: !!blue });
  }

  function spawn(x, y, vx, vy, size, decay, teal) {
    if (particles.length >= TRAIL_MAX) particles.shift();
    particles.push({
      x: x, y: y, vx: vx, vy: vy, size: size,
      life: 1, decay: decay,
      rot: rand(0, Math.PI / 2), vr: rand(-0.15, 0.15),
      hue: ORANGE.h + rand(-4, 14), teal: !!teal
    });
  }

  function drawFx(dt) {
    if (!particles.length && !bolts.length && !flashes.length) {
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

    var i;
    // Trail squares and sparks
    for (i = particles.length - 1; i >= 0; i--) {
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
      if (p.teal) {
        ctx.fillStyle = 'hsla(172,85%,' + (70 + (1 - p.life) * 15) + '%,' + (p.life * 0.95).toFixed(3) + ')';
      } else {
        ctx.fillStyle = 'hsla(' + p.hue + ',' + ORANGE.s + '%,' +
          (ORANGE.l + (1 - p.life) * 18) + '%,' + (p.life * 0.9).toFixed(3) + ')';
      }
      ctx.fillRect(-s / 2, -s / 2, s, s);
    }

    // Flashes
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (i = flashes.length - 1; i >= 0; i--) {
      var f = flashes[i];
      f.life -= 0.09 * dt;
      if (f.life <= 0) { flashes.splice(i, 1); continue; }
      var g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      g.addColorStop(0, 'rgba(225,255,250,' + (0.85 * f.life).toFixed(3) + ')');
      g.addColorStop(0.4, 'rgba(90,235,215,' + (0.35 * f.life).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(90,235,215,0)');
      ctx.fillStyle = g;
      ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }

    // Lightning bolts (a soft teal glow stroke under a thin white-hot core)
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (i = bolts.length - 1; i >= 0; i--) {
      var bo = bolts[i];
      bo.life -= dt;
      if (bo.life <= 0) { bolts.splice(i, 1); continue; }
      var a = Math.min(1, (bo.life / bo.max) * 1.6) * rand(0.6, 1);
      ctx.beginPath();
      ctx.moveTo(bo.pts[0][0], bo.pts[0][1]);
      for (var j = 1; j < bo.pts.length; j++) ctx.lineTo(bo.pts[j][0], bo.pts[j][1]);
      ctx.strokeStyle = (bo.blue ? 'rgba(60,160,255,' : 'rgba(80,230,215,') + (0.4 * a).toFixed(3) + ')';
      ctx.lineWidth = 5 * bo.w;
      ctx.stroke();
      ctx.strokeStyle = (bo.blue ? 'rgba(225,240,255,' : 'rgba(235,255,252,') + a.toFixed(3) + ')';
      ctx.lineWidth = 1.6 * bo.w;
      ctx.stroke();
    }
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
        el: el, cfg: cfg, isImg: el.tagName === 'IMG',
        x: 0, y: 0, r: 0, q: 0,            // current offset, rotation, squash
        vx: 0, vy: 0, vr: 0, vq: 0,        // velocities
        tx: 0, ty: 0, tr: 0,               // where the springs are pulling it (its "knocked" spot)
        ax: 0, ay: 0,                      // axis of the last hit, for squash direction
        jx: 0, jy: 0, jr: 0,               // supercharge shake
        charge: 0, fxOn: false, rgb: null, dead: false, shards: [],
        tipped: false, touching: false, awake: false, lastHit: 0
      });
    });
  });

  // Zap look (portrait): the outline turns electric blue and glows. The image itself is untouched.
  function applyZap(b) {
    var cs = getComputedStyle(b.el);
    if (!b.zapBase) {
      var m = cs.borderTopColor.match(/[\d.]+/g) || [104, 83, 77];
      b.zapBase = { rgb: [+m[0], +m[1], +m[2]], shadow: cs.boxShadow === 'none' ? '' : cs.boxShadow };
    }
    var level = clamp(b.charge / b.cfg.zap, 0, 1);
    var flick = (level > 0.55 && Math.random() < (level - 0.35) * 0.6) ? rand(0.3, 1) : 0;
    var target = flick ? [215, 238, 255] : [60, 170, 255];
    var t = Math.min(1, level * 1.5);
    var base = b.zapBase.rgb;
    b.el.style.borderColor = 'rgb(' +
      Math.round(base[0] + (target[0] - base[0]) * t) + ',' +
      Math.round(base[1] + (target[1] - base[1]) * t) + ',' +
      Math.round(base[2] + (target[2] - base[2]) * t) + ')';
    var glow = 6 + 22 * level + flick * 18;
    var glowShadow = '0 0 ' + glow.toFixed(1) + 'px ' + (1 + 2 * level).toFixed(1) + 'px rgba(60,170,255,' + (0.3 + 0.55 * level).toFixed(2) + ')';
    b.el.style.boxShadow = (b.zapBase.shadow ? b.zapBase.shadow + ', ' : '') + glowShadow;
    b.fxOn = true;
  }

  // Supercharge look: light teal tint + glow, with lightning-style flicker.
  function applyFx(b) {
    if (b.cfg.zap) { applyZap(b); return; }
    var level = clamp(b.charge / b.cfg.charge, 0, 1);
    var a = Math.pow(level, 1.15);
    var flick = (level > 0.6 && Math.random() < (level - 0.5) * 0.6) ? rand(0.25, 0.7) * level : 0;
    var glow = 4 + 26 * a + flick * 30;
    var tealGlow = 'drop-shadow(0 0 ' + glow.toFixed(1) + 'px rgba(110,240,225,' + (0.35 + 0.6 * a).toFixed(2) + '))';

    if (b.isImg) {
      b.el.style.filter =
        'sepia(' + a.toFixed(2) + ') hue-rotate(' + (135 * a).toFixed(0) + 'deg) saturate(' + (1 + 2 * a).toFixed(2) + ') ' +
        'brightness(' + (1 + 0.35 * a + flick).toFixed(2) + ') ' + tealGlow;
    } else {
      if (!b.rgb) {
        var m = getComputedStyle(b.el).color.match(/[\d.]+/g) || [0, 0, 0];
        b.rgb = [+m[0], +m[1], +m[2]];
      }
      var target = flick ? [235, 255, 252] : [140, 245, 228];
      var t = flick ? Math.min(1, a + 0.3) : a;
      b.el.style.color = 'rgb(' +
        Math.round(b.rgb[0] + (target[0] - b.rgb[0]) * t) + ',' +
        Math.round(b.rgb[1] + (target[1] - b.rgb[1]) * t) + ',' +
        Math.round(b.rgb[2] + (target[2] - b.rgb[2]) * t) + ')';
      b.el.style.filter = 'brightness(' + (1 + flick * 0.8).toFixed(2) + ') ' + tealGlow;
    }
    b.fxOn = true;
  }

  function clearFx(b) {
    if (b.fxOn) {
      b.el.style.filter = '';
      if (!b.isImg) b.el.style.color = '';
      if (b.cfg.zap) { b.el.style.borderColor = ''; b.el.style.boxShadow = ''; }
      b.fxOn = false;
    }
    b.jx = b.jy = b.jr = 0;
  }

  function writeBlock(b) {
    var sx = 1 - b.q * b.ax + b.q * b.ay * 0.6;
    var sy = 1 - b.q * b.ay + b.q * b.ax * 0.6;
    b.el.style.translate = (b.x + b.jx).toFixed(2) + 'px ' + (b.y + b.jy).toFixed(2) + 'px';
    b.el.style.rotate = (b.r + b.jr).toFixed(2) + 'deg';
    b.el.style.scale = sx.toFixed(3) + ' ' + sy.toFixed(3);
    if (b.charge > 0) applyFx(b);
  }

  function clearBlockStyles(b) {
    b.el.style.translate = '';
    b.el.style.rotate = '';
    b.el.style.scale = '';
    b.el.style.willChange = '';
    clearFx(b);
  }

  function atHome(b) { return b.tx === 0 && b.ty === 0 && b.tr === 0; }

  function removeShards(b) {
    b.shards.forEach(function (s) { if (s.parentNode) s.parentNode.removeChild(s); });
    b.shards = [];
  }

  function resetBlock(b) {
    b.x = b.y = b.r = b.q = 0;
    b.vx = b.vy = b.vr = b.vq = 0;
    b.tx = b.ty = b.tr = 0;
    b.charge = 0;
    b.tipped = false;
    b.touching = false;
    b.awake = false;
    if (b.dead) { b.dead = false; b.el.style.visibility = ''; }
    removeShards(b);
    clearBlockStyles(b);
  }

  function resetAll() { blocks.forEach(resetBlock); }

  // A small crackle of lightning off the edge of a charged block.
  function arc(b, level) {
    var r = b.el.getBoundingClientRect();
    var side = Math.floor(Math.random() * 4), x, y, ang;
    if (side === 0) { x = rand(r.left, r.right); y = r.top; ang = -Math.PI / 2; }
    else if (side === 1) { x = r.right; y = rand(r.top, r.bottom); ang = 0; }
    else if (side === 2) { x = rand(r.left, r.right); y = r.bottom; ang = Math.PI / 2; }
    else { x = r.left; y = rand(r.top, r.bottom); ang = Math.PI; }
    ang += rand(-0.7, 0.7);
    var len = rand(18, 48) * (0.6 + level);
    var blue = !!b.cfg.zap;
    addBolt(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, rand(4, 8), 1, blue);
    if (!blue && level > 0.6 && Math.random() < 0.35) {
      addBolt(x, y, rand(r.left, r.right), rand(r.top, r.bottom), 5, 0.8);   // zaps across the element
    }
  }

  /* ------------------------------------------------------------------
     Explosion: lightning burst + the element shatters into fading shards.
     Each shard is a clipped clone of the real element, so images AND text
     break apart looking exactly like themselves.
  ------------------------------------------------------------------ */
  function shatter(b, cx, cy, w, h) {
    var el = b.el;
    var rot = b.r, rad = rot * Math.PI / 180;
    var cosR = Math.cos(rad), sinR = Math.sin(rad);
    var cols = b.isImg ? 5 : 4, rows = b.isImg ? 6 : 2;

    // Jittered grid of points, each cell split into two triangles.
    var grid = [], i, j;
    for (j = 0; j <= rows; j++) {
      grid[j] = [];
      for (i = 0; i <= cols; i++) {
        var gx = i / cols * w, gy = j / rows * h;
        if (i > 0 && i < cols) gx += rand(-0.3, 0.3) * w / cols;
        if (j > 0 && j < rows) gy += rand(-0.3, 0.3) * h / rows;
        grid[j][i] = [gx, gy];
      }
    }
    var tris = [];
    for (j = 0; j < rows; j++) {
      for (i = 0; i < cols; i++) {
        var p00 = grid[j][i], p10 = grid[j][i + 1], p01 = grid[j + 1][i], p11 = grid[j + 1][i + 1];
        if (Math.random() < 0.5) tris.push([p00, p10, p11], [p00, p11, p01]);
        else tris.push([p00, p10, p01], [p10, p11, p01]);
      }
    }

    var tealFilter = b.isImg
      ? 'sepia(1) hue-rotate(135deg) saturate(3) brightness(1.35) drop-shadow(0 0 14px rgba(110,240,225,.95))'
      : 'drop-shadow(0 0 14px rgba(110,240,225,.95))';
    var host = el.parentNode;
    var cs = getComputedStyle(el);

    function toLocal(x, y) {                     // world direction -> element-local direction
      return [x * cosR + y * sinR, -x * sinR + y * cosR];
    }
    function T(tx, ty, ang, px, py) {
      return 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) +
        'px) rotate(' + ang.toFixed(1) + 'deg) translate(' + (-px).toFixed(1) + 'px,' + (-py).toFixed(1) + 'px)';
    }

    tris.forEach(function (tri) {
      var ox = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
      var oy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
      var px = ox - w / 2, py = oy - h / 2;

      var s = el.cloneNode(true);
      s.removeAttribute('id');
      s.setAttribute('aria-hidden', 'true');
      s.style.cssText =
        'position:fixed;left:0;top:0;margin:0;box-sizing:border-box;pointer-events:none;' +
        'animation:none;transition:none;white-space:nowrap;width:' + w + 'px;height:' + h + 'px;' +
        'z-index:2147483645;transform-origin:50% 50%;' +
        'clip-path:polygon(' + tri.map(function (p) { return p[0].toFixed(1) + 'px ' + p[1].toFixed(1) + 'px'; }).join(',') + ');' +
        'filter:' + tealFilter + ';' + (b.isImg ? '' : 'color:rgb(140,245,228);') +
        'font:' + cs.font + ';';
      host.insertBefore(s, el.nextSibling);

      // Position it exactly over the element, even if an ancestor has its own transform.
      var m = s.getBoundingClientRect();
      s.style.left = (cx - w / 2 - m.left) + 'px';
      s.style.top = (cy - h / 2 - m.top) + 'px';
      s.style.rotate = rot.toFixed(2) + 'deg';
      b.shards.push(s);

      // Fly outward from the center, tumble, drop a little, and fade.
      var len = Math.sqrt(px * px + py * py) || 1;
      var wx = (px * cosR - py * sinR) / len + rand(-0.5, 0.5);
      var wy = (px * sinR + py * cosR) / len + rand(-0.6, 0.2) - 0.1;
      var dist = rand(90, 280), fall = rand(100, 240);
      var mid = toLocal(wx * dist * 0.55, wy * dist * 0.55);
      var end = toLocal(wx * dist, wy * dist + fall);
      var ang = rand(120, 420) * (Math.random() < 0.5 ? -1 : 1);

      var anim = s.animate([
        { transform: T(0, 0, 0, px, py), opacity: 1, offset: 0 },
        { transform: T(mid[0], mid[1], ang * 0.5, px, py), opacity: 1, offset: 0.4 },
        { transform: T(end[0], end[1], ang, px, py), opacity: 0, offset: 1 }
      ], { duration: rand(850, 1500), easing: 'cubic-bezier(.2,.65,.35,1)', fill: 'forwards' });
      anim.onfinish = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        var k = b.shards.indexOf(s);
        if (k > -1) b.shards.splice(k, 1);
      };
    });
  }

  function explode(b, rect) {
    var el = b.el;
    var w = el.offsetWidth, h = el.offsetHeight;
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    var big = Math.max(w, h);

    shatter(b, cx, cy, w, h);

    // Lightning radiating out, a couple across the whole element, a flash, and sparks.
    var i;
    for (i = 0; i < 16; i++) {
      var a = i / 16 * Math.PI * 2 + rand(-0.2, 0.2);
      var len = rand(0.45, 1) * big * 0.9 + 40;
      addBolt(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len, rand(10, 18), 1.4);
    }
    addBolt(rect.left, rect.top, rect.right, rect.bottom, 12, 1.2);
    addBolt(rect.right, rect.top, rect.left, rect.bottom, 12, 1.2);
    flashes.push({ x: cx, y: cy, r: big * 0.9, life: 1 });
    for (i = 0; i < 30; i++) {
      var sa = rand(0, Math.PI * 2), sv = rand(2, 9);
      spawn(cx, cy, Math.cos(sa) * sv, Math.sin(sa) * sv - 1.5, rand(4, 9), rand(0.02, 0.04), true);
    }

    // The real element disappears until the next reset.
    b.dead = true;
    b.awake = false;
    b.touching = false;
    b.charge = 0;
    clearBlockStyles(b);
    el.style.visibility = 'hidden';
  }

  function stepBlocks(dt, now) {
    blocks.forEach(function (b) {
      if (!b.awake || b.dead) return;
      var c = b.cfg;
      var d = Math.pow(c.damp, dt);

      b.vx = (b.vx + (b.tx - b.x) * c.k * dt) * d;  b.x += b.vx * dt;
      b.vy = (b.vy + (b.ty - b.y) * c.k * dt) * d;  b.y += b.vy * dt;
      b.vr = (b.vr + (b.tr - b.r) * c.k * dt) * d;  b.r += b.vr * dt;
      b.vq = (b.vq - b.q * 0.22 * dt) * Math.pow(0.75, dt);  b.q += b.vq * dt;

      // Charged: shake, crackle, and slowly leak away if you stop hitting it.
      if (b.charge > 0) {
        if (now - b.lastHit > 1400) b.charge = Math.max(0, b.charge - CHARGE_LEAK / 60 * dt);
        var level = clamp(b.charge / (c.charge || c.zap), 0, 1);
        var amp = (!c.zap && level > 0.4) ? (level - 0.4) * 6 : 0;
        b.jx = rand(-amp, amp); b.jy = rand(-amp, amp); b.jr = rand(-amp, amp) * 0.4;
        if (level > 0.35 && Math.random() < (level - 0.25) * 0.55 * dt) arc(b, level);
        if (level > 0.8 && Math.random() < 0.3 * dt) arc(b, level);
      } else {
        b.jx = b.jy = b.jr = 0;
      }

      var settled =
        Math.abs(b.tx - b.x) < 0.05 && Math.abs(b.vx) < 0.05 &&
        Math.abs(b.ty - b.y) < 0.05 && Math.abs(b.vy) < 0.05 &&
        Math.abs(b.tr - b.r) < 0.05 && Math.abs(b.vr) < 0.05 &&
        Math.abs(b.q) < 0.002 && Math.abs(b.vq) < 0.002 &&
        b.charge === 0;

      if (settled) {
        b.x = b.tx; b.y = b.ty; b.r = b.tr; b.q = 0;
        b.vx = b.vy = b.vr = b.vq = 0;
        b.awake = false;
        clearFx(b);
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
    var imp = c.soft || 1;
    b.vx += nx * s * 0.4 * imp;
    b.vy += ny * s * 0.4 * imp;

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
    b.vr += torque * s * 0.25 * imp;

    b.ax = Math.abs(nx);
    b.ay = Math.abs(ny);
    b.vq += (0.03 + s * 0.004) * imp;       // squash on impact, springs back with a wobble

    b.lastHit = now;
    if (!b.awake) { b.awake = true; b.el.style.willChange = 'translate, rotate, scale, filter'; }

    // Harder hits charge it faster. Enough charge and it blows up.
    if (c.charge) {
      b.charge += 0.5 + Math.min(s / 30, 1) * 0.7;
      if (b.charge >= c.charge) explode(b, rect);
    } else if (c.zap) {
      b.charge = Math.min(c.zap, b.charge + 0.5 + Math.min(s / 30, 1) * 0.7);   // builds up, never explodes
    }
    return true;
  }

  // Everything resets once you scroll past it (its home spot leaves the top of the screen).
  window.addEventListener('scroll', function () {
    blocks.forEach(function (b) {
      if (!b.dead && b.charge === 0 && atHome(b) && !b.awake && b.x === 0 && b.y === 0 && b.r === 0) return;
      var rect = b.el.getBoundingClientRect();
      var homeBottom = rect.top + rect.height / 2 - b.y + b.el.offsetHeight / 2;
      if (homeBottom < -20) resetBlock(b);
    });
  }, { passive: true });

  // Clicking the name replays your landing animation, so tidy up the knocked pieces too.
  var nameEl = document.querySelector('.masthead .name');
  if (nameEl) nameEl.addEventListener('click', resetAll);

  /* ------------------------------------------------------------------
     Pointer + main loop
  ------------------------------------------------------------------ */
  var mx = 0, my = 0, px = 0, py = 0;
  var active = false;
  var overLink = false;
  var overSpeech = false;                       // pointer is on the about-me cloud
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
    overSpeech = !!(e.target.closest && e.target.closest('.speech'));
  }, { passive: true });

  document.documentElement.addEventListener('mouseleave', function () {
    active = false;
    cursor.style.opacity = '0';
  });

  function collide(x0, y0, x1, y1, vx, vy, sp, now) {
    var steps = Math.max(1, Math.ceil(sp / 8));   // sample along the path so fast flicks can't skip over thin text
    var pad = half;
    blocks.forEach(function (b) {
      if (b.dead) return;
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
        if (hitBlock(b, rect, hx, hy, vx, vy, sp, now)) { pulse = 1; if (!b.dead) burst(hx, hy); }
      }
      b.touching = inside && !b.dead;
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
        if (!overSpeech) collide(px, py, mx, my, vx, vy, sp, t);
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

    stepBlocks(dt, t);
    drawFx(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
