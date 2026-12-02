/* ============================================================
   sky.js —— 浅色星空 / 星座背景层（鼠标联动）
   浅白底 + 冷灰蓝星点，鼠标靠近时星点连线成星座。
   不依赖任何库，不读取也不修改页面内容与排版。
   接入：<script src="/assets/js/sky.js" defer></script>
   ============================================================ */
(function () {
  'use strict';

  if (document.getElementById('sky')) return;   /* 避免重复初始化 */

  var canvas = document.createElement('canvas');
  canvas.id = 'sky';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(canvas, document.body.firstChild);

  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var W = 0, H = 0, dpr = 1;
  var stars = [], figures = [];
  var pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999, inside: false };
  var parallax = { x: 0, y: 0 };
  var raf = null, running = true;

  var INK = '46, 82, 132';        /* 星点主色：冷灰蓝 */
  var INK_SOFT = '110, 146, 196'; /* 光晕色 */

  /* ---------- 星座图形：放在页面四角的留白里 ---------- */
  var SHAPES = [
    {   /* 大熊座（北斗七星）· 右上角 */
      box: { x: 0.50, y: 0.018, w: 0.44, h: 0.07 }, a: 1,
      pts: [[0.04,0.80],[0.17,0.62],[0.31,0.52],[0.46,0.42],[0.60,0.26],[0.77,0.20],[0.93,0.31]],
      links: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6]],
      mag: [1, .78, .9, 1.05, .85, 1.1, .8]
    },
    {   /* 天鹅座 · 左下角 */
      box: { x: -0.01, y: 0.52, w: 0.15, h: 0.44 }, a: .9,
      pts: [[0.50,0.03],[0.50,0.33],[0.46,0.65],[0.40,0.98],[0.10,0.44],[0.94,0.28]],
      links: [[0,1],[1,2],[2,3],[1,4],[1,5]],
      mag: [1.1, .95, .8, .7, .9, .85]
    },
    {   /* 猎户座 · 右下角 */
      box: { x: 0.85, y: 0.66, w: 0.15, h: 0.30 }, a: .95,
      pts: [[0.30,0.06],[0.16,0.34],[0.38,0.36],[0.60,0.38],[0.72,0.10],[0.10,0.72],[0.52,0.86],[0.86,0.80]],
      links: [[0,1],[0,2],[0,3],[4,2],[4,3],[1,5],[3,6],[6,7],[3,7],[1,2],[2,3]],
      mag: [1, .9, .75, .75, .95, .8, .85, .8]
    }
  ];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
    buildFigures();
  }

  function buildStars() {
    var count = Math.round(Math.min(170, Math.max(50, (W * H) / 8500)));
    stars = [];
    for (var i = 0; i < count; i++) {
      var bright = Math.random() < 0.14;
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: bright ? 1.9 + Math.random() * 0.9 : 0.9 + Math.random() * 1.1,
        a: bright ? 0.45 + Math.random() * 0.25 : 0.22 + Math.random() * 0.3,
        vx: (Math.random() - 0.5) * 0.09,
        vy: (Math.random() - 0.5) * 0.09,
        ph: Math.random() * Math.PI * 2,
        sp: 0.5 + Math.random() * 1.3,
        depth: 0.4 + Math.random() * 0.9,
        halo: bright
      });
    }
  }

  function buildFigures() {
    figures = SHAPES.map(function (s) {
      return {
        box: { x: s.box.x * W, y: s.box.y * H, w: s.box.w * W, h: s.box.h * H },
        pts: s.pts.map(function (p) {
          return {
            x: s.box.x * W + p[0] * s.box.w * W,
            y: s.box.y * H + p[1] * s.box.h * H
          };
        }),
        links: s.links,
        mag: s.mag,
        a: s.a,
        glow: 0
      };
    }).filter(function (f) { return f.box.w > 60 && f.box.h > 30; });
  }

  /* ---------- 绘制 ---------- */
  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    var t = now * 0.001;

    /* 两团极淡的星云 */
    haze(0.14 * W, 0.18 * H, Math.max(W, H) * 0.55, 0.035);
    haze(0.88 * W, 0.82 * H, Math.max(W, H) * 0.5, 0.028);

    /* 光标光晕 */
    if (pointer.inside) {
      var g = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 190);
      g.addColorStop(0, 'rgba(' + INK_SOFT + ',0.085)');
      g.addColorStop(0.55, 'rgba(' + INK_SOFT + ',0.028)');
      g.addColorStop(1, 'rgba(' + INK_SOFT + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 190, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 星座图形：静态细线 + 闪烁节点，鼠标靠近时整体提亮 */
    for (var f = 0; f < figures.length; f++) {
      var fig = figures[f];
      var near = pointer.inside
        ? dist(pointer.x, pointer.y, fig.box.x + fig.box.w / 2, fig.box.y + fig.box.h / 2)
        : 9999;
      var target = near < Math.max(fig.box.w, fig.box.h) * 0.9 ? 1 : 0;
      fig.glow += (target - fig.glow) * 0.06;
      var baseA = (0.075 + fig.glow * 0.07) * fig.a;

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(' + INK + ',' + baseA + ')';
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
        var al = (0.30 + 0.22 * tw) * fig.mag[p] * fig.a + fig.glow * 0.28;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.2 + fig.mag[p] * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + INK + ',' + Math.min(al, 0.66) + ')';
        ctx.fill();
        if (fig.mag[p] > 0.9) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(' + INK_SOFT + ',0.055)';
          ctx.fill();
        }
      }
    }

    /* 视差 */
    parallax.x += ((pointer.inside ? (pointer.x - W / 2) * 0.012 : 0) - parallax.x) * 0.05;
    parallax.y += ((pointer.inside ? (pointer.y - H / 2) * 0.012 : 0) - parallax.y) * 0.05;

    /* 自由粒子 */
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      if (!reduce) { s.x += s.vx; s.y += s.vy; }

      if (pointer.inside) {
        var dx = pointer.x - s.x, dy = pointer.y - s.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d < 150) {
          var k = (1 - d / 150) * 0.020;
          s.x += dx / d * k * 6;
          s.y += dy / d * k * 6;
        }
      }

      if (s.x < -20) s.x = W + 20;
      if (s.x > W + 20) s.x = -20;
      if (s.y < -20) s.y = H + 20;
      if (s.y > H + 20) s.y = -20;

      var px = s.x + parallax.x * s.depth;
      var py = s.y + parallax.y * s.depth;
      var twk = 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);

      if (s.halo) {
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + INK_SOFT + ',0.045)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(px, py, s.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + INK + ',' + (s.a * twk).toFixed(3) + ')';
      ctx.fill();
      s._px = px;
      s._py = py;
    }

    /* 星点之间：距离近则连线 */
    ctx.lineWidth = 0.7;
    for (var m = 0; m < stars.length; m++) {
      var s1 = stars[m];
      for (var n = m + 1; n < stars.length; n++) {
        var s2 = stars[n];
        var ddx = s1._px - s2._px, ddy = s1._py - s2._py;
        var d2 = ddx * ddx + ddy * ddy;
        if (d2 < 132 * 132) {
          var op = (1 - Math.sqrt(d2) / 132) * 0.16;
          ctx.strokeStyle = 'rgba(' + INK_SOFT + ',' + op.toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(s1._px, s1._py);
          ctx.lineTo(s2._px, s2._py);
          ctx.stroke();
        }
      }
    }

    /* 鼠标与附近星点连线 */
    if (pointer.inside) {
      for (var q = 0; q < stars.length; q++) {
        var st = stars[q];
        var ddx2 = st._px - pointer.x, ddy2 = st._py - pointer.y;
        var dd = Math.sqrt(ddx2 * ddx2 + ddy2 * ddy2);
        if (dd < 150) {
          ctx.strokeStyle = 'rgba(' + INK + ',' + ((1 - dd / 150) * 0.42).toFixed(3) + ')';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(pointer.x, pointer.y);
          ctx.lineTo(st._px, st._py);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(st._px, st._py, st.r * 1.4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(' + INK + ',0.30)';
          ctx.fill();
        }
      }
    }
  }

  function dist(x1, y1, x2, y2) {
    var a = x1 - x2, b = y1 - y2;
    return Math.sqrt(a * a + b * b);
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
    if (running) { raf = requestAnimationFrame(loop); }
    else if (raf) { cancelAnimationFrame(raf); raf = null; }
  });

  resize();
  raf = requestAnimationFrame(loop);

  /* 可选：外部控制开关 —— skyBackground.show() / skyBackground.hide() */
  window.skyBackground = {
    show: function () { canvas.style.opacity = 1; },
    hide: function () { canvas.style.opacity = 0; }
  };
})();
