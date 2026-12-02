/* ============================================================
   sky.js —— 浅白星座背景（鼠标联动）
   浅白底 + 冷灰蓝星点；星点之间按距离连成星图；
   光标本身是一个"星"，靠近的星点会被点亮并连线。
   纯 canvas，无依赖，不读取也不修改页面内容与排版。
   ============================================================ */
(function () {
  'use strict';

  var canvas = document.getElementById('sky');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'sky';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(canvas, document.body.firstChild);
  }

  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var W = 0, H = 0, dpr = 1;
  var stars = [], figures = [];
  var pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999, inside: false, pulse: 0 };
  var parallax = { x: 0, y: 0 };
  var raf = null, running = true;

  var INK = '38, 74, 122';          /* 星点与连线主色：冷灰蓝 */
  var INK_SOFT = '118, 156, 204';   /* 光晕色 */

  var LINK_DIST = 125;              /* 星点互连距离 */
  var CURSOR_DIST = 190;            /* 光标牵引半径 */
  var QUIET = 0.55;                 /* 正文区域内的强度衰减（保证阅读清晰） */
  var band = null;                  /* 正文栏的横向范围，此区间内星图略淡 */

  /* ---------- 固定星座：放在页面四周的留白里 ---------- */
  var SHAPES = [
    {   /* 大熊座（北斗七星）· 右上留白 */
      box: { x: 0.56, y: 0.055, w: 0.40, h: 0.075 }, a: 1,
      pts: [[0.04, 0.80], [0.17, 0.62], [0.31, 0.52], [0.46, 0.42],
            [0.60, 0.26], [0.77, 0.20], [0.93, 0.31]],
      links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
      mag: [1, .78, .9, 1.05, .85, 1.1, .8]
    },
    {   /* 仙后座 · 左上留白 */
      box: { x: 0.005, y: 0.52, w: 0.11, h: 0.40 }, a: .9,
      pts: [[0.20, 0.92], [0.34, 0.18], [0.50, 0.62], [0.66, 0.12], [0.80, 0.80]],
      links: [[0, 1], [1, 2], [2, 3], [3, 4]],
      mag: [.85, 1, .9, 1, .85]
    },
    {   /* 猎户座 · 右下留白 */
      box: { x: 0.855, y: 0.62, w: 0.13, h: 0.30 }, a: .95,
      pts: [[0.30, 0.06], [0.16, 0.34], [0.38, 0.36], [0.60, 0.38],
            [0.72, 0.10], [0.10, 0.72], [0.52, 0.86], [0.86, 0.80]],
      links: [[0, 1], [0, 2], [4, 2], [4, 3], [1, 2], [2, 3], [1, 5], [3, 7], [5, 6], [6, 7]],
      mag: [1, .9, .75, .75, .95, .8, .85, .8]
    }
  ];

  function dist(x1, y1, x2, y2) {
    var a = x1 - x2, b = y1 - y2;
    return Math.sqrt(a * a + b * b);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
    buildFigures();
    measureBand();
  }

  /* 记录正文栏的横向范围：栏内星图略淡，栏外（左侧栏/右侧留白）保持清晰 */
  function measureBand() {
    var el = document.querySelector('.page__content') || document.querySelector('.archive');
    if (!el) { band = null; return; }
    var r = el.getBoundingClientRect();
    band = { left: r.left, right: r.right };
  }

  function fade(x) {
    if (!band) return 1;
    return (x > band.left - 8 && x < band.right + 8) ? QUIET : 1;
  }

  function buildStars() {
    var narrow = W < 900;
    var count = narrow
      ? Math.round(Math.min(80, Math.max(36, (W * H) / 14000)))
      : Math.round(Math.min(210, Math.max(80, (W * H) / 7400)));

    stars = [];
    for (var i = 0; i < count; i++) {
      var bright = Math.random() < 0.16;
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: bright ? 2.0 + Math.random() * 1.1 : 0.9 + Math.random() * 1.1,
        a: bright ? 0.62 + Math.random() * 0.30 : 0.30 + Math.random() * 0.32,
        vx: (Math.random() - 0.5) * 0.08,
        vy: (Math.random() - 0.5) * 0.08,
        ph: Math.random() * Math.PI * 2,
        sp: 0.5 + Math.random() * 1.4,
        depth: 0.35 + Math.random() * 0.9,
        halo: bright,
        glow: 0
      });
    }
  }

  function buildFigures() {
    figures = SHAPES.map(function (s) {
      var box = { x: s.box.x * W, y: s.box.y * H, w: s.box.w * W, h: s.box.h * H };
      return {
        box: box,
        pts: s.pts.map(function (p) {
          return { x: box.x + p[0] * box.w, y: box.y + p[1] * box.h };
        }),
        links: s.links,
        mag: s.mag,
        a: s.a,
        glow: 0
      };
    }).filter(function (f) { return f.box.w > 50 && f.box.h > 26; });
  }

  function haze(cx, cy, r, alpha) {
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(' + INK_SOFT + ',' + alpha + ')');
    g.addColorStop(0.5, 'rgba(' + INK_SOFT + ',' + (alpha * 0.45).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + INK_SOFT + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ---------- 绘制 ---------- */
  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    var t = now * 0.001;

    /* 两团极淡的星云 */
    haze(0.16 * W, 0.16 * H, Math.max(W, H) * 0.55, 0.05);
    haze(0.86 * W, 0.86 * H, Math.max(W, H) * 0.5, 0.042);

    /* 光标光晕 */
    if (pointer.inside) {
      var g = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 210);
      g.addColorStop(0, 'rgba(' + INK_SOFT + ',0.11)');
      g.addColorStop(0.55, 'rgba(' + INK_SOFT + ',0.036)');
      g.addColorStop(1, 'rgba(' + INK_SOFT + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 190, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 固定星座：细线 + 闪烁节点，光标靠近时整体提亮 */
    for (var f = 0; f < figures.length; f++) {
      var fig = figures[f];
      var near = pointer.inside
        ? dist(pointer.x, pointer.y, fig.box.x + fig.box.w / 2, fig.box.y + fig.box.h / 2)
        : 9999;
      var target = near < Math.max(fig.box.w, fig.box.h) * 0.95 ? 1 : 0;
      fig.glow += (target - fig.glow) * 0.06;
      var baseA = (0.15 + fig.glow * 0.12) * fig.a * fade(fig.box.x + fig.box.w / 2);

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(' + INK + ',' + baseA.toFixed(3) + ')';
      for (var l = 0; l < fig.links.length; l++) {
        var a = fig.pts[fig.links[l][0]], b = fig.pts[fig.links[l][1]];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      for (var p = 0; p < fig.pts.length; p++) {
        var pt = fig.pts[p];
        var tw = 0.5 + 0.5 * Math.sin(t * 0.9 + p * 1.7 + f);
        var al = (0.42 + 0.26 * tw) * fig.mag[p] * fig.a + fig.glow * 0.30;
        if (fig.mag[p] > 0.9) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(' + INK_SOFT + ',0.085)';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.2 + fig.mag[p] * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + INK + ',' + Math.min(al, 0.82).toFixed(3) + ')';
        ctx.fill();
      }
    }

    /* 视差 */
    var pTargetX = pointer.inside ? (pointer.x - W / 2) * 0.012 : 0;
    var pTargetY = pointer.inside ? (pointer.y - H / 2) * 0.012 : 0;
    parallax.x += (pTargetX - parallax.x) * 0.05;
    parallax.y += (pTargetY - parallax.y) * 0.05;

    /* 自由星点 */
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      if (!reduce) { s.x += s.vx; s.y += s.vy; }

      var glowTarget = 0;
      if (pointer.inside) {
        var dx = pointer.x - s.x, dy = pointer.y - s.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d < CURSOR_DIST) {
          var k = 1 - d / CURSOR_DIST;
          glowTarget = k;
          if (!reduce) {
            s.x += (dx / d) * k * 0.55;
            s.y += (dy / d) * k * 0.55;
          }
        }
      }
      s.glow += (glowTarget - s.glow) * 0.12;

      if (s.x < -20) s.x = W + 20;
      if (s.x > W + 20) s.x = -20;
      if (s.y < -20) s.y = H + 20;
      if (s.y > H + 20) s.y = -20;

      var px = s.x + parallax.x * s.depth;
      var py = s.y + parallax.y * s.depth;
      var twk = reduce ? 0.85 : 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);

      if (s.halo) {
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + INK_SOFT + ',' + ((0.08 + s.glow * 0.10) * fade(px)).toFixed(3) + ')';
        ctx.fill();

        /* 亮星加一点十字星芒 */
        var ray = 5.0 + s.glow * 3.0;
        ctx.strokeStyle = 'rgba(' + INK_SOFT + ',' + ((0.17 + s.glow * 0.18) * fade(px)).toFixed(3) + ')';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(px - ray, py); ctx.lineTo(px + ray, py);
        ctx.moveTo(px, py - ray); ctx.lineTo(px, py + ray);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(px, py, s.r + s.glow * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + INK + ',' + Math.min(0.95, (s.a * twk + s.glow * 0.35) * fade(px)).toFixed(3) + ')';
      ctx.fill();

      s._px = px;
      s._py = py;
    }

    /* 星点之间：距离近则连线 */
    ctx.lineWidth = 0.7;
    for (var m = 0; m < stars.length; m++) {
      var s1 = stars[m], s2, ddx, ddy, d2, op;
      for (var n = m + 1; n < stars.length; n++) {
        s2 = stars[n];
        ddx = s1._px - s2._px;
        ddy = s1._py - s2._py;
        d2 = ddx * ddx + ddy * ddy;
        if (d2 < LINK_DIST * LINK_DIST) {
          op = (1 - Math.sqrt(d2) / LINK_DIST) * 0.30 * fade((s1._px + s2._px) / 2);
          ctx.strokeStyle = 'rgba(' + INK_SOFT + ',' + op.toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(s1._px, s1._py);
          ctx.lineTo(s2._px, s2._py);
          ctx.stroke();
        }
      }
    }

    /* 光标与附近星点连线 */
    if (pointer.inside) {
      pointer.pulse += (1 - pointer.pulse) * 0.08;
      ctx.lineWidth = 0.8;
      for (var q = 0; q < stars.length; q++) {
        var st = stars[q];
        var ex = st._px - pointer.x, ey = st._py - pointer.y;
        var dd = Math.sqrt(ex * ex + ey * ey);
        if (dd < CURSOR_DIST) {
          var w = 1 - dd / CURSOR_DIST;
          ctx.strokeStyle = 'rgba(' + INK + ',' + (w * 0.42).toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(pointer.x, pointer.y);
          ctx.lineTo(st._px, st._py);
          ctx.stroke();
        }
      }

      /* 光标本身画成一个四芒星：中心点 + 光环 + 细芒 */
      var pulse = pointer.pulse;
      ctx.save();
      ctx.translate(pointer.x, pointer.y);

      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + INK + ',' + (0.52 * pulse).toFixed(3) + ')';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 11 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(' + INK_SOFT + ',' + (0.15 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(' + INK + ',' + (0.22 * pulse).toFixed(3) + ')';
      for (var k2 = 0; k2 < 4; k2++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(19, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* 星图首帧淡入 */
    if (!canvas.classList.contains('is-ready')) canvas.classList.add('is-ready');
  }

  function loop(now) {
    if (!running) return;
    pointer.x += (pointer.tx - pointer.x) * 0.14;
    pointer.y += (pointer.ty - pointer.y) * 0.14;
    draw(now);
    raf = requestAnimationFrame(loop);
  }

  /* ---------- 事件 ---------- */
  function onMove(e) {
    var pt = e.touches ? e.touches[0] : e;
    pointer.tx = pt.clientX;
    pointer.ty = pt.clientY;
    if (!pointer.inside) {
      pointer.x = pointer.tx;
      pointer.y = pointer.ty;
      pointer.pulse = 0;
    }
    pointer.inside = true;
  }

  function onLeave() {
    pointer.inside = false;
    pointer.tx = -9999;
    pointer.ty = -9999;
  }

  window.addEventListener('mousemove', onMove, { passive: true });
  window.addEventListener('mouseout', function (e) { if (!e.relatedTarget) onLeave(); });
  window.addEventListener('touchstart', onMove, { passive: true });
  window.addEventListener('touchmove', onMove, { passive: true });
  window.addEventListener('touchend', onLeave);

  var rt = null;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 180);
  });

  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    if (running) {
      raf = requestAnimationFrame(loop);
    } else if (raf) {
      cancelAnimationFrame(raf);
      raf = null;
    }
  });

  resize();
  raf = requestAnimationFrame(loop);
})();




