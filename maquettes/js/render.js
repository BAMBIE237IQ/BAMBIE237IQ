'use strict';
/* ============================================================
   Maquettes : géométrie et dessin de tous les éléments (repris de Mockup Studio)
   ============================================================ */
const R = (() => {
  const DEG = Math.PI / 180;
  /** Pixels réels par unité du plan pendant le dessin en cours : décide si la petite image suffit. */
  let scale = 1;
  const getImg = (assetId, w) => (assetId ? Assets.get(assetId, (w || 100) * scale) : null);

  /* ---------------- Géométrie ---------------- */
  const center = el => ({ x: el.x + el.w / 2, y: el.y + el.h / 2 });
  function rotPt(px, py, cx, cy, a) {
    const c = Math.cos(a), s = Math.sin(a), dx = px - cx, dy = py - cy;
    return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
  }
  function corners(el) {
    const a = (el.rotation || 0) * DEG, c = center(el);
    return [[el.x, el.y], [el.x + el.w, el.y], [el.x + el.w, el.y + el.h], [el.x, el.y + el.h]].map(([x, y]) => rotPt(x, y, c.x, c.y, a));
  }
  function ptsBounds(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function unionBounds(list) {
    const bs = list.filter(Boolean);
    if (!bs.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    bs.forEach(b => { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /** Boîte englobante (alignée sur les axes) en coordonnées monde. */
  function bounds(el, page) {
    if (el.type === 'line') return ptsBounds([{ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 }]);
    if (el.type === 'connector') { const g = connGeom(el, page); return g ? g.bounds : { x: el.x1, y: el.y1, w: 0, h: 0 }; }
    let b = !el.rotation ? { x: el.x, y: el.y, w: el.w, h: el.h } : ptsBounds(corners(el));
    if (el.type === 'widget' && el.widget === 'dropdown' && el.props.open) {
      const n = (el.props.items || '').split('\n').filter(s => s.trim()).length;
      b = { x: b.x, y: b.y, w: b.w, h: b.h + n * el.h + 8 };
    }
    return b;
  }
  /** Bornes sans rotation (x,y,w,h) — pour les lignes : boîte des points. */
  function box(el, page) {
    if (el.type === 'line' || el.type === 'connector') return bounds(el, page);
    return { x: el.x, y: el.y, w: el.w, h: el.h };
  }
  function toLocal(el, px, py) {
    const c = center(el);
    const p = rotPt(px, py, c.x, c.y, -(el.rotation || 0) * DEG);
    return { x: p.x - el.x, y: p.y - el.y };
  }
  function distSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
    let t = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
  function distPolyline(px, py, pts) {
    let d = Infinity;
    for (let i = 1; i < pts.length; i++) d = Math.min(d, distSeg(px, py, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
    return d;
  }

  /** Test de clic sur un élément (coordonnées monde, tolérance en unités monde). */
  function hit(el, px, py, tol, page) {
    if (el.hidden) return false;
    if (el.type === 'line') return distSeg(px, py, el.x1, el.y1, el.x2, el.y2) <= Math.max(tol, el.strokeWidth / 2 + tol * 0.5);
    if (el.type === 'connector') {
      const g = connGeom(el, page);
      if (!g) return false;
      if (distPolyline(px, py, g.pts) <= Math.max(tol, el.strokeWidth / 2 + tol * 0.5)) return true;
      if (g.labelBox) { const b = g.labelBox; return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h; }
      return false;
    }
    if (el.type === 'path') {
      const l = toLocal(el, px, py), p = Shapes.path2D(el);
      mctx.lineWidth = Math.max(el.strokeWidth || 0, 0) + tol * 2;
      if (el.fillMode !== 'stroke' && mctx.isPointInPath(p, l.x, l.y)) return true;
      return mctx.isPointInStroke(p, l.x, l.y);
    }
    const l = toLocal(el, px, py);
    const inBox = l.x >= -tol && l.y >= -tol && l.x <= el.w + tol && l.y <= el.h + tol;
    if (!inBox) return false;
    if (el.type === 'ellipse') {
      const rx = el.w / 2, ry = el.h / 2, nx = (l.x - rx) / (rx + tol), ny = (l.y - ry) / (ry + tol);
      const outer = nx * nx + ny * ny <= 1;
      if (!outer) return false;
      if (el.fillMode === 'stroke') {
        const ix = (l.x - rx) / Math.max(1, rx - tol - el.strokeWidth), iy = (l.y - ry) / Math.max(1, ry - tol - el.strokeWidth);
        return ix * ix + iy * iy >= 1;
      }
      return true;
    }
    if (el.type === 'rect' && el.fillMode === 'stroke') {
      const m = tol + el.strokeWidth;
      return l.x <= m || l.y <= m || l.x >= el.w - m || l.y >= el.h - m;
    }
    return true;
  }

  /* ---------------- Appareils ---------------- */
  /** Rectangle de l'écran en coordonnées locales de l'appareil. */
  function deviceScreen(el) {
    const d = DEVICES[el.device];
    const sx = el.w / d.W, sy = el.h / d.H;
    return { x: d.screen[0] * sx, y: d.screen[1] * sy, w: d.screen[2] * sx, h: d.screen[3] * sy };
  }
  /** Surface qui contient d'autres éléments : l'intérieur d'un écran, ou l'écran d'un appareil. */
  const holds = el => el.type === 'frame' || el.type === 'device';
  const inner = el => (el.type === 'device' ? deviceScreenWorld(el) : bounds(el));
  /** Pour chaque élément, l'écran (le plus petit) dans lequel il est posé. */
  function parents(page) {
    const boxes = [], out = new Map();
    page.elements.forEach((el, i) => {
      if (el.type !== 'connector') {
        const b = bounds(el, page), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        let best = null;
        boxes.forEach(o => { if (cx >= o.s.x && cx <= o.s.x + o.s.w && cy >= o.s.y && cy <= o.s.y + o.s.h && (!holds(el) || o.s.w * o.s.h > b.w * b.h) && (!best || o.s.w * o.s.h < best.s.w * best.s.h)) best = o; });
        if (best) out.set(el.id, best.el);
      }
      if (holds(el) && !el.hidden) boxes.push({ el, i, s: inner(el) });
    });
    return out;
  }
  /** Écran en coordonnées monde (AABB si l'appareil est tourné). */
  function deviceScreenWorld(el) {
    const s = deviceScreen(el);
    if (!el.rotation) return { x: el.x + s.x, y: el.y + s.y, w: s.w, h: s.h };
    const c = center(el), a = el.rotation * DEG;
    return ptsBounds([[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]].map(([x, y]) => rotPt(el.x + x, el.y + y, c.x, c.y, a)));
  }
  function shade(hex, amt) {
    const c = hexToRgb(hex);
    const f = v => clamp(Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt)), 0, 255);
    return rgbToHex(f(c.r), f(c.g), f(c.b));
  }
  function luminance(hex) { const c = hexToRgb(hex); return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255; }
  const contrast = hex => (isTransparent(hex) || luminance(hex) > 0.6 ? '#111111' : '#FFFFFF');

  function drawDevice(ctx, el) {
    const d = DEVICES[el.device];
    const sx = el.w / d.W, sy = el.h / d.H;
    const fc = el.frameColor || d.frame;
    const scr = deviceScreen(el);
    ctx.save();
    ctx.scale(sx, sy);
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    let screenRadius = 0;
    if (el.device === 'phone') {
      ctx.fillStyle = shade(fc, -0.25);
      [[-3, 150, 4, 34], [-3, 200, 4, 62], [-3, 272, 4, 62], [395, 210, 4, 96]].forEach(r => rrect(ctx, r[0], r[1], r[2], r[3], 2, true));
      ctx.fillStyle = fc;
      rrect(ctx, 0, 0, d.W, d.H, 56, true);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = shade(fc, 0.18); ctx.lineWidth = 2;
      rrect(ctx, 1.5, 1.5, d.W - 3, d.H - 3, 55, false, true);
      screenRadius = 40;
    } else if (el.device === 'monitor') {
      // pied
      ctx.fillStyle = shade(fc, 0.12);
      ctx.beginPath(); ctx.moveTo(440, 600); ctx.lineTo(552, 600); ctx.lineTo(540, 678); ctx.lineTo(452, 678); ctx.closePath(); ctx.fill();
      rrect(ctx, 356, 674, 280, 18, 9, true);
      ctx.fillStyle = fc;
      rrect(ctx, 0, 0, d.W, 606, 14, true);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = shade(fc, 0.35);
      ctx.beginPath(); ctx.arc(496, 581, 4, 0, Math.PI * 2); ctx.fill();
      screenRadius = 3;
    } else if (el.device === 'window') {
      ctx.fillStyle = fc;
      rrect(ctx, 0, 0, d.W, d.H, 10, true);
      ctx.shadowColor = 'transparent';
      ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(20 + i * 20, 20, 6, 0, Math.PI * 2); ctx.fill(); });
      const dark = luminance(fc) < 0.45;
      ctx.fillStyle = dark ? shade(fc, 0.15) : '#FFFFFF';
      rrect(ctx, 96, 9, 768, 22, 11, true);
      ctx.fillStyle = dark ? '#C9CDD4' : '#5F6368';
      ctx.font = `12px ${fontCss(FONT)}`;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      Icons.draw(ctx, 'lock', 106, 14, 12, 12, ctx.fillStyle, 2);
      ctx.fillText(el.url || '', 124, 20.5, 720);
      screenRadius = 0;
    } else if (el.device === 'tv') {
      ctx.fillStyle = shade(fc, 0.1);
      ctx.beginPath(); ctx.moveTo(150, 650); ctx.lineTo(176, 650); ctx.lineTo(150, 698); ctx.lineTo(110, 698); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(964, 650); ctx.lineTo(990, 650); ctx.lineTo(1030, 698); ctx.lineTo(990, 698); ctx.closePath(); ctx.fill();
      ctx.fillStyle = fc;
      rrect(ctx, 0, 0, d.W, 658, 8, true);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#E5243B';
      ctx.beginPath(); ctx.arc(570, 648, 2.5, 0, Math.PI * 2); ctx.fill();
      screenRadius = 2;
    }
    ctx.restore();

    // Écran (en unités réelles)
    const r = screenRadius * Math.min(sx, sy);
    ctx.save();
    ctx.beginPath();
    if (el.device === 'window') {
      const rr = 10 * Math.min(sx, sy);
      ctx.moveTo(scr.x, scr.y); ctx.lineTo(scr.x + scr.w, scr.y); ctx.lineTo(scr.x + scr.w, scr.y + scr.h - rr);
      ctx.quadraticCurveTo(scr.x + scr.w, scr.y + scr.h, scr.x + scr.w - rr, scr.y + scr.h);
      ctx.lineTo(scr.x + rr, scr.y + scr.h); ctx.quadraticCurveTo(scr.x, scr.y + scr.h, scr.x, scr.y + scr.h - rr); ctx.closePath();
    } else rrectPath(ctx, scr.x, scr.y, scr.w, scr.h, r);
    ctx.clip();
    if (!isTransparent(el.screenColor)) { ctx.fillStyle = el.screenColor; ctx.fillRect(scr.x, scr.y, scr.w, scr.h); }
    const img = getImg(el.assetId, scr.w);
    if (img) drawImageFit(ctx, img, scr.x, scr.y, scr.w, scr.h, el.fit || 'cover');
    else if (el.assetId) { ctx.fillStyle = '#999'; ctx.fillRect(scr.x, scr.y, scr.w, scr.h); }
    ctx.restore();

    // Habillage du téléphone
    if (el.device === 'phone') {
      const fg = contrast(img ? '#000000' : el.screenColor);
      const k = Math.min(sx, sy);
      if (el.statusBar) {
        ctx.fillStyle = img ? '#FFFFFF' : fg;
        ctx.font = `600 ${15 * k}px ${fontCss(FONT)}`;
        ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
        ctx.fillText('9:41', scr.x + 58 * k, scr.y + 26 * k);
        const col = ctx.fillStyle;
        // réseau
        for (let i = 0; i < 4; i++) { ctx.fillRect(scr.x + scr.w - 92 * k + i * 5 * k, scr.y + (30 - (i + 1) * 3) * k, 3 * k, (i + 1) * 3 * k); }
        Icons.draw(ctx, 'wifi', scr.x + scr.w - 68 * k, scr.y + 18 * k, 15 * k, 15 * k, col, 2.4);
        ctx.strokeStyle = col; ctx.lineWidth = 1.2 * k;
        rrect(ctx, scr.x + scr.w - 46 * k, scr.y + 20 * k, 24 * k, 12 * k, 3.5 * k, false, true);
        ctx.fillRect(scr.x + scr.w - 44 * k, scr.y + 22 * k, 16 * k, 8 * k);
        ctx.fillRect(scr.x + scr.w - 21 * k, scr.y + 24 * k, 1.8 * k, 4 * k);
      }
      if (el.notch) {
        ctx.fillStyle = '#000000';
        rrect(ctx, scr.x + scr.w / 2 - 54 * k, scr.y + 11 * k, 108 * k, 31 * k, 15.5 * k, true);
      }
      if (el.homeBar) {
        ctx.fillStyle = img ? 'rgba(255,255,255,0.85)' : fg;
        rrect(ctx, scr.x + scr.w / 2 - 66 * k, scr.y + scr.h - 13 * k, 132 * k, 5 * k, 2.5 * k, true);
      }
    }
  }

  /* ---------------- Primitives ---------------- */
  function rrectPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function rrect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); rrectPath(ctx, x, y, w, h, r);
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }
  function drawImageFit(ctx, img, x, y, w, h, fit) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) return;
    if (fit === 'stretch') return ctx.drawImage(img, x, y, w, h);
    const s = fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
    const dw = iw * s, dh = ih * s;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function arrowHead(ctx, x, y, angle, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.setLineDash([]);
    ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-size, -size * 0.55); ctx.lineTo(-size * 0.78, 0); ctx.lineTo(-size, size * 0.55); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  function isTransparent(c) { return !c || c === 'transparent' || c === 'none'; }

  /* ---------------- Texte ---------------- */
  const mctx = document.createElement('canvas').getContext('2d');
  const fontCss = f => `"${f}", Figtree, "Segoe UI", Arial, sans-serif`;
  const fontStr = el => `${el.italic ? 'italic ' : ''}${el.bold ? '700' : '400'} ${el.fontSize}px ${fontCss(el.fontFamily)}`;
  function wrap(ctx, text, maxW) {
    const out = [];
    String(text).split('\n').forEach(par => {
      if (par === '') { out.push(''); return; }
      const words = par.split(/(\s+)/);
      let line = '';
      words.forEach(w => {
        const test = line + w;
        if (ctx.measureText(test).width <= maxW || line === '') {
          if (ctx.measureText(test).width > maxW && line === '') {
            // mot trop long : coupe par caractères
            let chunk = '';
            for (const ch of w) {
              if (ctx.measureText(chunk + ch).width > maxW && chunk) { out.push(chunk); chunk = ch; } else chunk += ch;
            }
            line = chunk;
          } else line = test;
        } else {
          out.push(line.replace(/\s+$/, ''));
          line = w.trim() ? w : '';
        }
      });
      out.push(line.replace(/\s+$/, ''));
    });
    return out;
  }
  function layoutText(el) {
    mctx.font = fontStr(el);
    return wrap(mctx, el.text || '', Math.max(10, el.w - 2 * (el.padding || 0)));
  }
  /** Hauteur juste. Un texte « auto » garde aussi la largeur de ce qui est écrit, tant qu'on ne l'a pas élargi à la main. */
  function fitText(el) {
    if (el.auto) { const w = clamp(Math.ceil(textW(el)) + 2, Math.round(el.fontSize), el.auto), d = el.w - w; if (el.align === 'center') el.x += Math.round(d / 2); else if (el.align === 'right') el.x += d; el.w = w; }
    const lines = layoutText(el);
    el.h = Math.ceil(Math.max(1, lines.length) * el.fontSize * el.lineHeight + 2 * (el.padding || 0));
  }
  /** Largeur du texte sans retour à la ligne automatique. */
  const textW = el => { mctx.font = fontStr(el); return Math.max(...String(el.text || '').split('\n').map(l => mctx.measureText(l).width)) + 2 * (el.padding || 0); };
  function drawText(ctx, el) {
    const pad = el.padding || 0;
    if (!isTransparent(el.bg)) { ctx.fillStyle = el.bg; rrect(ctx, 0, 0, el.w, el.h, el.radius || 0, true); }
    ctx.font = fontStr(el);
    ctx.fillStyle = el.color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = el.align;
    const lines = wrap(ctx, el.text || '', Math.max(10, el.w - 2 * pad));
    const lh = el.fontSize * el.lineHeight;
    const x = el.align === 'center' ? el.w / 2 : el.align === 'right' ? el.w - pad : pad;
    lines.forEach((ln, i) => {
      const y = pad + i * lh + lh / 2;
      ctx.fillText(ln, x, y);
      if (el.underline && ln) {
        const tw = ctx.measureText(ln).width;
        const ux = el.align === 'center' ? x - tw / 2 : el.align === 'right' ? x - tw : x;
        ctx.fillRect(ux, y + el.fontSize * 0.42, tw, Math.max(1, el.fontSize / 14));
      }
    });
  }
  function textLine(ctx, txt, x, y, size, color, align = 'left', weight = 400, maxW) {
    ctx.font = `${weight} ${size}px ${fontCss(FONT)}`;
    ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
    if (maxW) {
      let t = String(txt);
      if (ctx.measureText(t).width > maxW) {
        while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
        t += '…';
      }
      ctx.fillText(t, x, y);
    } else ctx.fillText(txt, x, y);
  }

  /* ---------------- Widgets ---------------- */
  const W = {
    slider(ctx, el, w, h, t) {
      const kr = Math.min(h * 0.45, 14), th = clamp(h * 0.18, 3, 6), y = h / 2;
      const x0 = kr, x1 = w - kr, v = clamp(el.props.value, 0, 100) / 100, kx = x0 + (x1 - x0) * v;
      ctx.fillStyle = t.track; rrect(ctx, x0, y - th / 2, x1 - x0, th, th / 2, true);
      ctx.fillStyle = el.color; rrect(ctx, x0, y - th / 2, kx - x0, th, th / 2, true);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(kx, y, kr, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.strokeStyle = el.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(kx, y, kr - 1, 0, Math.PI * 2); ctx.stroke();
      if (el.props.showValue) {
        const bw = 36, bh = 20, by = y - kr - bh - 4;
        ctx.fillStyle = el.color; rrect(ctx, kx - bw / 2, by, bw, bh, 5, true);
        textLine(ctx, Math.round(el.props.value), kx, by + bh / 2, 11, '#FFFFFF', 'center', 600);
      }
    },
    switch(ctx, el, w, h, t) {
      const on = !!el.props.on;
      ctx.fillStyle = on ? el.color : t.off;
      rrect(ctx, 0, 0, w, h, h / 2, true);
      const r = h / 2 - Math.max(2, h * 0.09);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(on ? w - h / 2 : h / 2, h / 2, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    },
    progress(ctx, el, w, h, t) {
      const v = clamp(el.props.value, 0, 100) / 100;
      ctx.fillStyle = t.track; rrect(ctx, 0, 0, w, h, h / 2, true);
      if (v > 0) { ctx.fillStyle = el.color; rrect(ctx, 0, 0, Math.max(h, w * v), h, h / 2, true); }
      if (el.props.showLabel) {
        if (h >= 14) textLine(ctx, Math.round(v * 100) + ' %', w / 2, h / 2, h * 0.62, luminance(el.color) > 0.6 ? '#111' : '#FFF', 'center', 700);
        else textLine(ctx, Math.round(v * 100) + ' %', w, -10, 12, t.text, 'right', 600);
      }
    },
    input(ctx, el, w, h, t) {
      const p = el.props, fs = clamp(h * 0.36, 10, 18);
      if (p.label) textLine(ctx, p.label, 2, -12, 12, t.sub, 'left', 600);
      ctx.fillStyle = t.field; rrect(ctx, 0, 0, w, h, p.radius, true);
      ctx.strokeStyle = t.border; ctx.lineWidth = 1.5; rrect(ctx, 0.75, 0.75, w - 1.5, h - 1.5, p.radius, false, true);
      let x = 14;
      if (p.icon && p.icon !== 'none') { const s = fs * 1.2; Icons.draw(ctx, p.icon, 12, h / 2 - s / 2, s, s, t.sub, 2); x = 18 + s; }
      textLine(ctx, p.value || p.placeholder, x, h / 2, fs, p.value ? t.text : t.sub, 'left', 400, w - x - 10);
    },
    dropdown(ctx, el, w, h, t) {
      const p = el.props, fs = clamp(h * 0.36, 10, 18);
      ctx.fillStyle = t.field; rrect(ctx, 0, 0, w, h, p.radius, true);
      ctx.strokeStyle = p.open ? el.color : t.border; ctx.lineWidth = p.open ? 2 : 1.5; rrect(ctx, 0.75, 0.75, w - 1.5, h - 1.5, p.radius, false, true);
      textLine(ctx, p.label, 14, h / 2, fs, t.text, 'left', 400, w - h - 14);
      const s = fs * 1.2;
      Icons.draw(ctx, p.open ? 'chevronUp' : 'chevronDown', w - s - 12, h / 2 - s / 2, s, s, t.sub, 2.2);
      if (p.open) {
        const items = (p.items || '').split('\n').filter(x => x.trim());
        const ly = h + 6, lh = items.length * h;
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.2)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
        ctx.fillStyle = t.field; rrect(ctx, 0, ly, w, lh, p.radius, true); ctx.restore();
        ctx.strokeStyle = t.border; ctx.lineWidth = 1; rrect(ctx, 0.5, ly + 0.5, w - 1, lh - 1, p.radius, false, true);
        items.forEach((it, i) => {
          if (it.trim() === p.label.trim()) { ctx.fillStyle = hexA(el.color, 0.14); ctx.fillRect(1, ly + i * h + 1, w - 2, h - 2); }
          textLine(ctx, it, 14, ly + i * h + h / 2, fs, t.text, 'left', 400, w - 28);
        });
      }
    },
    button(ctx, el, w, h, t) {
      const p = el.props, fs = clamp(h * 0.38, 10, 22);
      if (p.variant === 'outline') {
        ctx.strokeStyle = el.color; ctx.lineWidth = 2; rrect(ctx, 1, 1, w - 2, h - 2, p.radius, false, true);
        textLine(ctx, p.label, w / 2, h / 2, fs, el.color, 'center', 600, w - 12);
      } else if (p.variant === 'text') {
        textLine(ctx, p.label, w / 2, h / 2, fs, el.color, 'center', 600, w - 12);
      } else {
        ctx.fillStyle = el.color; rrect(ctx, 0, 0, w, h, p.radius, true);
        textLine(ctx, p.label, w / 2, h / 2, fs, contrast(el.color), 'center', 600, w - 12);
      }
    },
    checkbox(ctx, el, w, h, t) {
      const s = Math.min(h, 28), y = (h - s) / 2;
      if (el.props.checked) {
        ctx.fillStyle = el.color; rrect(ctx, 0, y, s, s, s * 0.22, true);
        Icons.draw(ctx, 'check', s * 0.1, y + s * 0.1, s * 0.8, s * 0.8, '#FFFFFF', 3);
      } else {
        ctx.strokeStyle = t.border; ctx.lineWidth = 2; rrect(ctx, 1, y + 1, s - 2, s - 2, s * 0.22, false, true);
      }
      textLine(ctx, el.props.label, s + 10, h / 2, clamp(h * 0.62, 10, 20), t.text, 'left', 400, w - s - 12);
    },
    tabs(ctx, el, w, h, t) {
      const items = (el.props.items || '').split('\n').filter(x => x.trim());
      const n = Math.max(1, items.length), a = clamp(el.props.active, 0, n - 1), iw = (w - 8) / n;
      ctx.fillStyle = t.track; rrect(ctx, 0, 0, w, h, h / 2, true);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.15)'; ctx.shadowBlur = 4;
      ctx.fillStyle = el.color; rrect(ctx, 4 + a * iw, 4, iw, h - 8, (h - 8) / 2, true); ctx.restore();
      items.forEach((it, i) => textLine(ctx, it, 4 + i * iw + iw / 2, h / 2, clamp(h * 0.36, 10, 18), i === a ? contrast(el.color) : t.text, 'center', i === a ? 600 : 400, iw - 8));
    },
    tabbar(ctx, el, w, h, t) {
      const icons = (el.props.icons || '').split(',').map(s => s.trim()).filter(Boolean);
      const labels = (el.props.labels || '').split(',').map(s => s.trim());
      const n = Math.max(1, icons.length), iw = w / n, a = clamp(el.props.active, 0, n - 1);
      ctx.fillStyle = t.field; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = t.border; ctx.fillRect(0, 0, w, 1);
      const s = Math.min(h * 0.38, 28);
      icons.forEach((ic, i) => {
        const col = i === a ? el.color : t.sub, cx = i * iw + iw / 2;
        const hasLabel = labels[i];
        Icons.draw(ctx, Icons.has(ic) ? ic : 'home', cx - s / 2, hasLabel ? h * 0.18 : h / 2 - s / 2, s, s, col, 2);
        if (hasLabel) textLine(ctx, labels[i], cx, h * 0.78, clamp(h * 0.17, 8, 13), col, 'center', i === a ? 600 : 400, iw - 4);
      });
    },
    appbar(ctx, el, w, h, t) {
      ctx.fillStyle = el.color; ctx.fillRect(0, 0, w, h);
      const fg = contrast(el.color), s = Math.min(h * 0.45, 28);
      const p = el.props;
      if (p.left && p.left !== 'none') Icons.draw(ctx, p.left, 14, h / 2 - s / 2, s, s, fg, 2.2);
      if (p.right && p.right !== 'none') Icons.draw(ctx, p.right, w - 14 - s, h / 2 - s / 2, s, s, fg, 2.2);
      textLine(ctx, p.title, w / 2, h / 2, clamp(h * 0.32, 11, 24), fg, 'center', 600, w - 2 * (s + 28));
    },
  };
  const THEMES = {
    light: { track: '#E3E6EC', off: '#C7CBD3', field: '#FFFFFF', border: '#C9CED8', text: '#111827', sub: '#7B8494' },
    dark: { track: '#3A3D46', off: '#4A4E58', field: '#1F2229', border: '#3E434E', text: '#F3F4F6', sub: '#9AA1AE' },
  };

  /* ---------------- Liaisons (connecteurs) ---------------- */
  function anchor(el, tx, ty) {
    const c = center(el);
    let dx = tx - c.x, dy = ty - c.y;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return c;
    if (el.type === 'line') return { x: (el.x1 + el.x2) / 2, y: (el.y1 + el.y2) / 2 };
    const a = -(el.rotation || 0) * DEG;
    const ldx = dx * Math.cos(a) - dy * Math.sin(a), ldy = dx * Math.sin(a) + dy * Math.cos(a);
    let t;
    if (el.type === 'ellipse' || el.type === 'badge') t = 1 / Math.sqrt((ldx / (el.w / 2)) ** 2 + (ldy / (el.h / 2)) ** 2);
    else t = Math.min(Math.abs(ldx) > 1e-6 ? el.w / 2 / Math.abs(ldx) : Infinity, Math.abs(ldy) > 1e-6 ? el.h / 2 / Math.abs(ldy) : Infinity);
    const gap = 5 / Math.hypot(dx, dy);
    t = Math.min(1, t + gap);
    return { x: c.x + dx * t, y: c.y + dy * t };
  }
  function connGeom(el, page) {
    page = page || Store.page();
    const from = el.fromId ? page.elements.find(e => e.id === el.fromId) : null;
    const to = el.toId ? page.elements.find(e => e.id === el.toId) : null;
    const elCenter = e => e.type === 'line' ? { x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 } : center(e);
    let p1 = from ? elCenter(from) : { x: el.x1, y: el.y1 };
    let p2 = to ? elCenter(to) : { x: el.x2, y: el.y2 };
    const q1 = from ? anchor(from, p2.x, p2.y) : p1;
    const q2 = to ? anchor(to, p1.x, p1.y) : p2;
    p1 = q1; p2 = q2;
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    let pts, c1, c2;
    if (el.style === 'curved') {
      if (Math.abs(dx) >= Math.abs(dy)) { c1 = { x: p1.x + dx / 2, y: p1.y }; c2 = { x: p2.x - dx / 2, y: p2.y }; }
      else { c1 = { x: p1.x, y: p1.y + dy / 2 }; c2 = { x: p2.x, y: p2.y - dy / 2 }; }
      pts = [];
      for (let i = 0; i <= 32; i++) {
        const t = i / 32, u = 1 - t;
        pts.push({ x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x, y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y });
      }
    } else if (el.style === 'elbow') {
      if (Math.abs(dx) >= Math.abs(dy)) { const mx = p1.x + dx / 2; pts = [p1, { x: mx, y: p1.y }, { x: mx, y: p2.y }, p2]; }
      else { const my = p1.y + dy / 2; pts = [p1, { x: p1.x, y: my }, { x: p2.x, y: my }, p2]; }
    } else pts = [p1, p2];
    // milieu le long du tracé
    let total = 0; const segs = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segs.push(l); total += l; }
    let acc = 0, mid = pts[0];
    for (let i = 0; i < segs.length; i++) {
      if (acc + segs[i] >= total / 2) { const t = segs[i] ? (total / 2 - acc) / segs[i] : 0; mid = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t }; break; }
      acc += segs[i];
    }
    const label = connLabel(el);
    let labelBox = null;
    if (label) {
      mctx.font = `600 13px ${fontCss(FONT)}`;
      const lw = mctx.measureText(label).width + 18;
      labelBox = { x: mid.x - lw / 2, y: mid.y - 12, w: lw, h: 24 };
    }
    const n = pts.length;
    const b = ptsBounds(labelBox ? pts.concat([{ x: labelBox.x, y: labelBox.y }, { x: labelBox.x + labelBox.w, y: labelBox.y + labelBox.h }]) : pts);
    const pad = el.strokeWidth + 8;
    return {
      p1, p2, c1, c2, pts, mid, label, labelBox,
      endAngle: Math.atan2(pts[n - 1].y - pts[n - 2].y, pts[n - 1].x - pts[n - 2].x),
      startAngle: Math.atan2(pts[0].y - pts[1].y, pts[0].x - pts[1].x),
      bounds: { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 },
    };
  }
  const connLabel = el => el.label || '';
  function drawConnector(ctx, el, page) {
    const g = connGeom(el, page);
    if (!g) return;
    ctx.strokeStyle = el.stroke; ctx.lineWidth = el.strokeWidth; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(el.dashed ? [el.strokeWidth * 3, el.strokeWidth * 2.2] : []);
    const asz = 8 + el.strokeWidth * 2.2;
    // raccourcit le tracé sous les pointes de flèche
    const pts = g.pts.slice();
    const shorten = (a, b, by) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: b.x - (b.x - a.x) / l * by, y: b.y - (b.y - a.y) / l * by }; };
    if (el.arrowEnd && pts.length > 1) pts[pts.length - 1] = shorten(pts[pts.length - 2], pts[pts.length - 1], asz * 0.7);
    if (el.arrowStart && pts.length > 1) pts[0] = shorten(pts[1], pts[0], asz * 0.7);
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    if (el.style === 'curved') {
      // tracé de Bézier exact
      ctx.setLineDash(el.dashed ? [el.strokeWidth * 3, el.strokeWidth * 2.2] : []);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    } else for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (el.arrowEnd) arrowHead(ctx, g.p2.x, g.p2.y, g.endAngle, asz, el.stroke);
    if (el.arrowStart) arrowHead(ctx, g.p1.x, g.p1.y, g.startAngle, asz, el.stroke);
    if (!el.fromId || !el.toId) {
      ctx.fillStyle = el.stroke;
      if (!el.fromId && !el.arrowStart) { ctx.beginPath(); ctx.arc(g.p1.x, g.p1.y, el.strokeWidth + 1.5, 0, Math.PI * 2); ctx.fill(); }
    }
    if (g.labelBox) {
      const b = g.labelBox;
      ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = el.stroke; ctx.lineWidth = 1.5;
      rrect(ctx, b.x, b.y, b.w, b.h, 12, true, true);
      textLine(ctx, g.label, b.x + b.w / 2, b.y + b.h / 2 + 0.5, 13, shade(el.stroke, -0.2), 'center', 600);
    }
  }

  /* ---------------- Dessin principal ---------------- */
  function drawElement(ctx, el, page) {
    if (el.hidden) return;
    ctx.save();
    ctx.globalAlpha = el.opacity == null ? 1 : el.opacity;
    if (el.type === 'line') {
      ctx.strokeStyle = el.stroke; ctx.lineWidth = el.strokeWidth; ctx.lineCap = 'round';
      ctx.setLineDash(el.dashed ? [el.strokeWidth * 3, el.strokeWidth * 2.2] : []);
      const asz = 6 + el.strokeWidth * 2.4, ang = Math.atan2(el.y2 - el.y1, el.x2 - el.x1), L = Math.hypot(el.x2 - el.x1, el.y2 - el.y1) || 1;
      const ux = (el.x2 - el.x1) / L, uy = (el.y2 - el.y1) / L;
      const s = el.arrowStart ? asz * 0.7 : 0, e = el.arrowEnd ? asz * 0.7 : 0;
      ctx.beginPath(); ctx.moveTo(el.x1 + ux * s, el.y1 + uy * s); ctx.lineTo(el.x2 - ux * e, el.y2 - uy * e); ctx.stroke();
      if (el.arrowEnd) arrowHead(ctx, el.x2, el.y2, ang, asz, el.stroke);
      if (el.arrowStart) arrowHead(ctx, el.x1, el.y1, ang + Math.PI, asz, el.stroke);
      ctx.restore();
      return;
    }
    if (el.type === 'connector') { drawConnector(ctx, el, page); ctx.restore(); return; }
    const c = center(el);
    ctx.translate(c.x, c.y);
    if (el.rotation) ctx.rotate(el.rotation * DEG);
    ctx.translate(-el.w / 2, -el.h / 2);
    const w = el.w, h = el.h;
    switch (el.type) {
      case 'device': drawDevice(ctx, el); break;
      case 'frame': {
        ctx.beginPath(); rrectPath(ctx, 0, 0, w, h, el.radius || 0);
        if (el.section) { ctx.fillStyle = hexA(isTransparent(el.fill) ? '#8A93A3' : el.fill, 0.16); ctx.fill(); break; }
        if (!isTransparent(el.fill)) { ctx.fillStyle = el.fill; ctx.fill(); }
        if (el.assetId) {
          const img = getImg(el.assetId, w);
          ctx.save(); ctx.clip();
          if (img) drawImageFit(ctx, img, 0, 0, w, h, el.fit || 'cover');
          else waiting(ctx, w, h);
          ctx.restore();
        }
        break;
      }
      case 'rect':
      case 'ellipse': {
        if (el.hot) { if (!hideZones) { ctx.fillStyle = 'rgba(47,128,255,0.16)'; rrect(ctx, 0, 0, w, h, el.radius || 0, true); ctx.strokeStyle = '#2F80FF'; ctx.lineWidth = 1.5 / Math.max(0.2, scale) * 1.5; ctx.setLineDash([6, 4]); rrect(ctx, 0, 0, w, h, el.radius || 0, false, true); } break; }
        ctx.beginPath();
        const sw = el.fillMode === 'fill' ? 0 : el.strokeWidth;
        if (el.type === 'rect') rrectPath(ctx, sw / 2, sw / 2, w - sw, h - sw, el.radius);
        else ctx.ellipse(w / 2, h / 2, Math.max(0.1, w / 2 - sw / 2), Math.max(0.1, h / 2 - sw / 2), 0, 0, Math.PI * 2);
        if (el.fillMode !== 'stroke' && !isTransparent(el.fill)) { ctx.fillStyle = el.fill; ctx.fill(); }
        if (el.fillMode !== 'fill' && sw > 0 && !isTransparent(el.stroke)) {
          ctx.strokeStyle = el.stroke; ctx.lineWidth = sw;
          ctx.setLineDash(el.dashed ? [sw * 3, sw * 2] : []);
          ctx.stroke();
        }
        break;
      }
      case 'text': drawText(ctx, el); break;
      case 'path': {
        const p = Shapes.path2D(el, w, h);
        if (el.fillMode !== 'stroke' && !isTransparent(el.fill)) { ctx.fillStyle = el.fill; ctx.fill(p); }
        if (el.fillMode !== 'fill' && el.strokeWidth > 0 && !isTransparent(el.stroke)) {
          ctx.strokeStyle = el.stroke; ctx.lineWidth = el.strokeWidth; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.setLineDash(el.dashed ? [el.strokeWidth * 3, el.strokeWidth * 2] : []);
          ctx.stroke(p);
        }
        break;
      }
      case 'image': {
        const img = getImg(el.assetId, w);
        ctx.save();
        if (el.radius) { ctx.beginPath(); rrectPath(ctx, 0, 0, w, h, el.radius); ctx.clip(); }
        if (img) drawImageFit(ctx, img, 0, 0, w, h, el.fit || 'stretch');
        else waiting(ctx, w, h);
        ctx.restore();
        break;
      }
      case 'icon': Icons.draw(ctx, el.icon, 0, 0, w, h, el.color, el.strokeWidth); break;
      case 'widget': {
        const fn = W[el.widget];
        if (fn) fn(ctx, el, w, h, THEMES[el.theme] || THEMES.light);
        break;
      }
      case 'badge': {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 1.5;
        ctx.fillStyle = el.color;
        if (el.shape === 'square') rrect(ctx, 0, 0, w, h, Math.min(w, h) * 0.22, true);
        else { ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
        ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.07);
        const inset = ctx.lineWidth / 2;
        if (el.shape === 'square') rrect(ctx, inset, inset, w - 2 * inset, h - 2 * inset, Math.min(w, h) * 0.2, false, true);
        else { ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w / 2 - inset, h / 2 - inset, 0, 0, Math.PI * 2); ctx.stroke(); }
        const txt = String(el.num);
        textLine(ctx, txt, w / 2, h / 2 + 0.5, Math.min(h * 0.56, (w * 1.1) / Math.max(1, txt.length * 0.62)), el.textColor, 'center', 700);
        break;
      }
    }
    ctx.restore();
  }

  /** Image pas encore arrivée : surface grise et pictogramme, jamais de blanc. */
  function waiting(ctx, w, h) {
    ctx.fillStyle = '#D5D8DE'; ctx.fillRect(0, 0, w, h);
    const s = Math.min(w, h, 160) * 0.4;
    Icons.draw(ctx, 'image', w / 2 - s / 2, Math.min(h / 2, w) - s / 2, s, s, '#6B7280', 1.6);
  }
  let hideZones = false;
  const CLIPPED = new Set(['rect', 'ellipse', 'image', 'widget', 'icon']);
  /** Dessine une page. view = partie visible (le reste est sauté) ; only = éléments voulus ; skip = élément à laisser. */
  function drawPage(ctx, page, { view = null, only = null, skip = null, zones = true } = {}) {
    const par = parents(page);
    hideZones = !zones;
    page.elements.forEach(el => {
      if (el.hidden || el.id === skip || (only && !only.has(el.id))) return;
      const b = bounds(el, page);
      if (view && (b.x > view.x + view.w || b.x + b.w < view.x || b.y > view.y + view.h || b.y + b.h < view.y)) return;
      const p = CLIPPED.has(el.type) && par.get(el.id);
      const s = p && !p.section && inner(p);
      if (s && (b.x < s.x - 0.5 || b.y < s.y - 0.5 || b.x + b.w > s.x + s.w + 0.5 || b.y + b.h > s.y + s.h + 0.5)) {
        ctx.save(); ctx.beginPath(); rrectPath(ctx, s.x, s.y, s.w, s.h, p.radius || 0); ctx.clip();
        drawElement(ctx, el, page); ctx.restore();
      } else drawElement(ctx, el, page);
    });
    hideZones = false;
  }
  function pageBounds(page) { return unionBounds(page.elements.filter(e => !e.hidden).map(e => bounds(e, page))); }

  /* ---------------- Couleurs ---------------- */
  function hexToRgb(hex) {
    let h = String(hex || '#000').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16) || 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) { return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase(); }
  function hexA(hex, a) { const c = hexToRgb(hex); return `rgba(${c.r},${c.g},${c.b},${a})`; }

  return {
    set scale(v) { scale = v; }, get scale() { return scale; }, center, rotPt, corners, bounds, box, unionBounds, toLocal, hit, holds, inner, parents,
    deviceScreen, deviceScreenWorld, drawElement, drawPage, pageBounds, drawImageFit, connGeom, layoutText, fitText, textW, fontStr, fontCss,
    rrect, rrectPath, textLine, wrap, hexToRgb, rgbToHex, hexA, shade, luminance, isTransparent, contrast, arrowHead, DEG,
  };
})();
