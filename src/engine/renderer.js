import { alignedCenterY, alignedStartX, buildStyledTextRuns, buildStyledTextRunsForRange, isDarkTextPaint, normalizeTextCustomization, textEffectPixels } from './text-style.js';
/*
 * Motion Kit rendering core. The maths and drawing sequence below are
 * ported from the original canvas implementation so the new React shell keeps
 * the same composition, timing, image crop and reveal output.
 */
import { drawAnimationReveal, animationGap, getAnimationProgress, revealGapWidth } from '../animation-modes.js';

const DEFAULT_FAMILY = '"Ravi", "Vazirmatn", sans-serif';
const LATIN_FAMILY = '"Proxima Nova", "ProximaNova-Black", "Figtree", sans-serif';

const NO_JOIN_AFTER = new Set('اآأإٱدذرزژوؤةءى'.split(''));
const isLetter = ch => /[ؠ-يٱ-ۓۺ-ۿ]/.test(ch || '');
const isRTL = w => /[֐-ࣿ]/.test(w);
// returns [first, second] in reading order, plus whether a kashida joins them
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const graphemes = w => segmenter ? [...segmenter.segment(w)].map(x => x.segment) : Array.from(w);
export function split(raw, settings) {
  const S = settings;
  const w = raw.replace(/\s+/g, ' ').trim();
  if (!w) return { a: '', b: '', rtl: true, kash: false };
  if (!isRTL(w)) {
    // split between whole characters, so Hindi vowel signs and Chinese characters are never cut in half
    const g = graphemes(w), at = S.splitAt !== 'auto' ? Math.max(1, Math.min(+S.splitAt, g.length - 1)) : Math.ceil(g.length / 2);
    return { a: g.slice(0, at).join(''), b: g.slice(at).join(''), rtl: false, kash: false };
  }
  const T = 'ـ'.repeat(S.kashida);
  if (S.splitAt !== 'auto') {                        // the user picked the letter the capsule follows
    const plain = w.replace(/ـ/g, ''), at = Math.min(+S.splitAt, plain.length - 1);
    if (at >= 1) {
      const a = plain.slice(0, at), b = plain.slice(at), x = a[a.length - 1];
      if (!isRTL(plain)) return { a, b, rtl: false, kash: false };
      const joins = isLetter(x) && !NO_JOIN_AFTER.has(x) && isLetter(b[0]);   // only joined letters take a kashida
      return joins ? { a: a + T, b: T + b, rtl: true, kash: true } : { a, b, rtl: true, kash: false };
    }
  }
  const k = w.indexOf('ـ');
  if (k !== -1) return { a: w.slice(0, k).replace(/ـ+$/, '') + T, b: T + w.slice(k).replace(/^ـ+/, ''), rtl: true, kash: true };
  const mid = (w.length - 1) / 2; let best = -1, bestD = 1e9;
  for (let i = 0; i < w.length - 1; i++) {
    if (isLetter(w[i]) && !NO_JOIN_AFTER.has(w[i]) && isLetter(w[i + 1])) {
      const d = Math.abs(i + .5 - mid); if (d <= bestD) { bestD = d; best = i; }
    }
  }
  if (best === -1) { const m = Math.ceil(w.length / 2); return { a: w.slice(0, m), b: w.slice(m), rtl: true, kash: false }; }
  return { a: w.slice(0, best + 1) + T, b: T + w.slice(best + 1), rtl: true, kash: true };
}

// ================= timeline =================
export const OPEN = 2.4, CIRCLE = 0.9, LINE = 0.1, PH = 0.9;
const clamp = x => Math.max(0, Math.min(1, x));
// spring curves (normalised 0→1 over the step) — same family Apple uses for UI motion
const springK = (z, w) => k => {
  if (k >= 1) return 1;
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * k) * (Math.cos(wd * k) + (z * w / wd) * Math.sin(wd * k));
};
const bouncy = springK(.74, 7.2);                                  // gentle ~3% overshoot
const settle = k => k >= 1 ? 1 : 1 - Math.exp(-8 * k) * (1 + 8 * k); // critically damped, no overshoot
const smoothIn = k => k >= 1 ? 1 : (1 - Math.cos(Math.PI * k)) / 2;
const CYCLE = [
  ['open', .78, CIRCLE, OPEN, bouncy], ['hold', 2.05, OPEN, OPEN], ['close', .52, OPEN, CIRCLE, settle],
  ['hold', .06, CIRCLE, CIRCLE], ['close', .36, CIRCLE, LINE, settle], ['swap', .08, LINE, LINE],
  ['open', .46, LINE, CIRCLE, bouncy], ['hold', .04, CIRCLE, CIRCLE],
];
export const CL = CYCLE.reduce((a, s) => a + s[1], 0);
const SWAP_AT = CYCLE.slice(0, 5).reduce((a, s) => a + s[1], 0);
export const INTRO = .42, GAP = .06, POP = .46, PRE = INTRO + GAP + POP;
export function stateAt(t, photoCount = 1) {
  const N = Math.max(1, photoCount);
  const finalRevealEnd = timelineEnd(N);
  if (t >= finalRevealEnd) return { w: OPEN, h: PH, idx: N - 1, since: CYCLE[0][1] + CYCLE[1][1] };
  t = Math.max(0, t);
  let w = LINE, h = PH, idx = 0, since = 0;
  if (t < INTRO) h = PH * settle(clamp(t / INTRO));
  else if (t < INTRO + GAP) {}
  else if (t < PRE) { w = LINE + (CIRCLE - LINE) * bouncy(clamp((t - INTRO - GAP) / POP)); since = t - INTRO - GAP; }
  else {
    const u = t - PRE; idx = Math.floor(u / CL); const c = u - idx * CL; let acc = 0;
    for (const [, d, a, b, e] of CYCLE) { if (c < acc + d) { w = e ? a + (b - a) * e(clamp((c - acc) / d)) : a; break; } acc += d; }
    if (c >= SWAP_AT) { idx++; since = c - SWAP_AT; } else since = c + (idx === 0 ? POP : CL - SWAP_AT);
  }
  return { w, h, idx: idx % N, since };
}

// ================= background from the photo =================
// Reads each photo once and turns its two strongest hues into a soft gradient that sits behind the word.
// Bright photos get a pastel gradient with dark text; dark photos get a deep gradient with light text.
const toHsl = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
const toRgb = (h, s, l) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
};
const photoTones = new WeakMap();
const BG_FADE = .7;   // seconds the background takes to move to the next photo's colours
let bgSpin = 9;       // seconds per full turn of the photo gradient (the GIF export adjusts it so the loop is seamless)
// 4×4 ordered dither for GIF frames: fixed per pixel, so unchanged areas stay identical between frames
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v / 16 - .47) * 7);
const dither = (px, W) => {
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    const o = BAYER[((p / W | 0) & 3) * 4 + (p % W & 3)];
    px[i] += o; px[i + 1] += o; px[i + 2] += o;
  }
};
function tonesOf(img) {
  if (photoTones.has(img)) return photoTones.get(img);
  const N = 40, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, N, N);
  let d; try { d = x.getImageData(0, 0, N, N).data; } catch { d = null; }
  const bins = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  let lum = 0, n = 0, ar = 0, ag = 0, ab = 0;
  for (let i = 0; d && i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], [h, sat, l] = toHsl(r, g, b);
    lum += .2126 * r / 255 + .7152 * g / 255 + .0722 * b / 255; n++; ar += r; ag += g; ab += b;
    const w = sat * (1 - Math.abs(l - .5) * 1.6);             // vivid mid-tones count most
    if (w <= 0) continue;
    const bin = bins[Math.floor(h / 30) % 12]; bin.w += w; bin.r += r * w; bin.g += g * w; bin.b += b * w;
  }
  const avg = n ? [ar / n, ag / n, ab / n] : [200, 200, 200];
  const order = bins.map((bn, i) => ({ ...bn, i })).filter(bn => bn.w > 0).sort((p, q) => q.w - p.w);
  const colOf = bn => [bn.r / bn.w, bn.g / bn.w, bn.b / bn.w];
  const A = order[0] ? colOf(order[0]) : avg;
  const hueGap = bn => Math.min(Math.abs(bn.i - order[0].i), 12 - Math.abs(bn.i - order[0].i));
  const far = order.find(bn => hueGap(bn) >= 2 && hueGap(bn) <= 4 && bn.w > order[0].w * .12);
  const [hA, sA] = toHsl(...A);
  const B = far ? colOf(far) : toRgb((hA + 35) % 360, sA, .5);  // no second hue: use a close neighbour
  const [hB, sB] = toHsl(...B);
  // a third colour for the third blob: another hue from the photo, or a step the other way round the wheel
  const third = order.find(bn => bn !== far && bn !== order[0] && hueGap(bn) >= 1 && bn.w > order[0].w * .08);
  const [hC, sC] = third ? toHsl(...colOf(third)) : [(hA + 325) % 360, sA];
  const dark = n ? lum / n < .36 : false;
  const sat = v => Math.min(.78, Math.max(.38, v * 1.3));
  const t = dark
    ? { base: toRgb(hA, sat(sA) * .7, .14), a: toRgb(hA, sat(sA), .34), b: toRgb(hB, sat(sB), .28), c: toRgb(hC, sat(sC), .3), glow: toRgb(hA, sat(sA), .42), dark: 1 }
    : { base: toRgb(hA, sat(sA) * .6, .88), a: toRgb(hA, sat(sA), .74), b: toRgb(hB, sat(sB), .7), c: toRgb(hC, sat(sC), .76), glow: toRgb(hA, sat(sA) * .8, .93), dark: 0 };
  photoTones.set(img, t);
  return t;
}
const mixC = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);
const css = c => `rgb(${c.map(v => Math.round(v)).join(',')})`;
// tones for the frame: crossfades from the previous photo's tones right after each swap
function frameTones(st, intro, photoList) {
  const list = photoList, p = list[st.idx];
  if (!p || !p.img) return null;
  const cur = tonesOf(p.img);
  const k = !intro && st.since < BG_FADE && list.length > 1 ? smoothIn(st.since / BG_FADE) : 1;
  if (k >= 1) return cur;
  const prev = list[(st.idx - 1 + list.length) % list.length];
  if (!prev || !prev.img) return cur;
  const pt = tonesOf(prev.img);
  const out = { dark: pt.dark + (cur.dark - pt.dark) * k };
  for (const key of ['base', 'a', 'b', 'c', 'glow']) out[key] = mixC(pt[key], cur[key], k);
  return out;
}
function drawPhotoBg(ctx, W, H, st, intro, time, photoList, grainImg, bgSpin = 9) {
  const t = frameTones(st, intro, photoList);
  if (!t) { ctx.fillStyle = '#f3f3f3'; ctx.fillRect(0, 0, W, H); return 0; }
  // blurred backdrop: soft colour blobs drifting round the centre on their own orbits, under a light veil
  ctx.fillStyle = css(t.base); ctx.fillRect(0, 0, W, H);
  const Sz = Math.max(W, H), turn = (time || 0) / bgSpin * Math.PI * 2;
  const rgba = (c, al) => `rgba(${c.map(v => Math.round(v)).join(',')},${al})`;
  const blob = (c, orbit, size, phase, dir, al) => {
    const ang = phase + dir * turn;
    const x = W / 2 + Math.cos(ang) * orbit * Sz, y = H / 2 + Math.sin(ang) * orbit * Sz * .85, r = size * Sz;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, al)); g.addColorStop(.45, rgba(c, al * .55)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  };
  blob(t.a, .30, .62, 0, 1, .95);
  blob(t.b, .32, .58, Math.PI * .7, 1, .9);
  blob(t.c, .26, .52, Math.PI * 1.35, -1, .85);
  blob(t.a, .22, .42, Math.PI * 1.9, -1, .5);
  // calm patch behind the word so the text and the capsule photo stay the focus
  const v = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Sz * .45);
  v.addColorStop(0, rgba(t.glow, .45)); v.addColorStop(1, rgba(t.glow, 0));
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // a touch of the grain texture keeps it from looking flat (and hides banding in the GIF)
  if (grainImg.naturalWidth) {
    const pat = ctx.createPattern(grainImg, 'repeat');
    if (pat) {
      const k = Math.min(W, H) / 1440 * .75; pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      ctx.save(); ctx.globalAlpha = .14; ctx.globalCompositeOperation = t.dark > .5 ? 'screen' : 'multiply';
      ctx.fillStyle = pat; ctx.fillRect(0, 0, W, H); ctx.restore();
    }
  }
  return t.dark;
}

// ================= renderer (preview and GIF) =================
function coverDraw(ctx, img, x, y, w, h, px, py, z) {
  const ir = img.naturalWidth / img.naturalHeight, br = w / h;
  let dw, dh; if (ir > br) { dh = h; dw = h * ir; } else { dw = w; dh = w / ir; }
  let dx = x + (w - dw) * px, dy = y + (h - dh) * py;
  const cx = x + w / 2, cy = y + h / 2;
  dx = cx + (dx - cx) * z; dy = cy + (dy - cy) * z; dw *= z; dh *= z;
  ctx.drawImage(img, dx, dy, dw, dh);
}
// like coverDraw, but puts a chosen point of the photo (a face) in the horizontal centre of the box.
// It zooms in just enough that the photo still covers the box on both sides of that point,
// and centres the point vertically as far as the photo allows.
function focusDraw(ctx, img, x, y, w, h, fx, fy, z) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const room = Math.max(.05, 2 * Math.min(fx, 1 - fx));          // share of the width that can sit around the point
  const s = Math.max(w / iw, h / ih, w / (room * iw));
  const dw = iw * s, dh = ih * s, cx = x + w / 2, cy = y + h / 2;
  let dx = cx - fx * dw, dy = Math.min(y, Math.max(y + h - dh, cy - fy * dh));
  dx = cx + (dx - cx) * z; dy = cy + (dy - cy) * z;
  ctx.drawImage(img, dx, dy, dw * z, dh * z);
}
export function normalizeHexColor(value, fallback = '#252b35') {
  const input = typeof value === 'string' ? value.trim() : '';
  if (/^#[0-9a-f]{6}$/i.test(input)) return input.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(input)) return `#${input.slice(1).split('').map(ch => ch + ch).join('')}`.toLowerCase();
  return fallback;
}

export function isDarkHexColor(value) {
  const hex = normalizeHexColor(value);
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  // Pick whichever of black/white yields the stronger readable contrast.
  return luminance < 0.179;
}

export function drawFrame(ctx, W, H, t, options, override = null) {
  const { settings: S, photos: photoList, backgroundImage: bgImg = null, backgroundDark: bgDark = false, grainImage: grainImg = { naturalWidth: 0 }, backgroundSpin = 9 } = options;
  const ov = override;
  const st = ov || stateAt(t, photoList.length);
  let dark = false, darkMix = null;
  if (S.bg === 'photo') {
    darkMix = drawPhotoBg(ctx, W, H, st, !ov && t < PRE, t, photoList, grainImg, backgroundSpin); dark = darkMix > .5;
  } else if (S.bg === 'grain' && grainImg.naturalWidth) {
    const pat = W > 0 && H > 0 ? ctx.createPattern(grainImg, 'repeat') : null;
    if (pat) { const k = Math.min(W, H) / 1440 * 0.75; pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0])); ctx.fillStyle = pat; }
    else ctx.fillStyle = '#f3f3f3';
    ctx.fillRect(0, 0, W, H);
  } else if (S.bg === 'custom' && bgImg) {
    coverDraw(ctx, bgImg, 0, 0, W, H, .5, .5, 1); dark = bgDark;
  } else if (S.bg === 'color') {
    const customColor = normalizeHexColor(S.backgroundColor);
    dark = isDarkHexColor(customColor);
    ctx.fillStyle = customColor; ctx.fillRect(0, 0, W, H);
  } else {
    dark = S.bg === 'black';
    ctx.fillStyle = dark ? '#0f0f10' : (S.bg === 'white' ? '#ffffff' : '#f3f3f3'); ctx.fillRect(0, 0, W, H);
  }

  const sp = split(S.text, S);
  const gapE = sp.kash ? -0.12 : 0.07;               // kashida tucks under the reveal; Latin keeps a small gap
  const textStyle = normalizeTextCustomization(S);
  let fs = Math.min(W * .15, H * .24);
  const fam = sp.rtl || S.family !== DEFAULT_FAMILY ? S.family : LATIN_FAMILY;
  const fontPrefix = `${textStyle.italic ? 'italic ' : ''}${S.weight}`;
  ctx.font = `${fontPrefix} ${fs}px ${fam}`; ctx.direction = sp.rtl ? 'rtl' : 'ltr';
  let wA = ctx.measureText(sp.a).width, wB = ctx.measureText(sp.b).width;
  const full = wA + wB + animationGap(S.animation) * fs + 2 * gapE * fs;
  if (full > W * .9) { const k = (W * .9) / full; fs *= k; wA *= k; wB *= k; ctx.font = `${fontPrefix} ${fs}px ${fam}`; }

  const rawProgress = clamp((st.w - LINE) / (OPEN - LINE));
  const easedProgress = getAnimationProgress(S.animation, rawProgress, S.motion);
  // Every style shares one aperture value for the photo mask and the word split.
  const pw = revealGapWidth(S.animation, easedProgress) * fs, ph = st.h * fs, gap = gapE * fs;
  const rowW = wA + wB + pw + 2 * gap;
  const startX = alignedStartX(W, rowW, textStyle.textAlignX, .05);
  const cy = alignedCenterY(H, textStyle.textAlignY, .24);
  let base, pcy;
  if (sp.rtl) {
    const m = ctx.measureText('ا');
    const asc = m.fontBoundingBoxAscent ?? fs * .9, desc = m.fontBoundingBoxDescent ?? fs * .3;
    base = cy - fs / 2 + (fs - (asc + desc)) / 2 + asc - .04 * fs; pcy = cy + .02 * fs;
  } else {
    if (/[\u0900-\u097F\u2E80-\u9FFF\uF900-\uFAFF]/.test(sp.a + sp.b)) {
      const m = ctx.measureText(sp.a + sp.b);
      base = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2; pcy = cy;
    } else {
      const capH = ctx.measureText('H').actualBoundingBoxAscent || fs * .72;
      base = cy + capH / 2; pcy = cy;
    }
  }
  const automaticColor = darkMix != null
    ? css(mixC([22, 22, 22], [244, 244, 244], clamp((darkMix - .5) * 5 + .5)))
    : (dark ? '#f4f4f4' : '#161616');
  const baseColor = textStyle.textColor === 'auto' ? automaticColor : textStyle.textColor;
  const effectPixels = textEffectPixels(textStyle.textEffect, textStyle.textEffectAmount, fs);
  const drawStyledText = (text, anchorX, baseline, runs) => {
    const direction = sp.rtl ? 'rtl' : 'ltr';
    let cursor = anchorX;
    const safeRuns = runs?.length ? runs : buildStyledTextRuns(text, textStyle.wordColors, baseColor);
    for (const run of safeRuns) {
      if (!run.text) continue;
      const fill = run.color || baseColor;
      ctx.save();
      ctx.font = `${fontPrefix} ${fs}px ${fam}`;
      ctx.direction = direction;
      ctx.textAlign = direction === 'rtl' ? 'right' : 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = fill;
      ctx.filter = effectPixels.filter || 'none';
      if (textStyle.textEffect === 'glow') {
        ctx.shadowColor = fill; ctx.shadowBlur = effectPixels.shadowBlur || 0;
      } else if (textStyle.textEffect === 'shadow') {
        ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = effectPixels.shadowBlur || 0;
        ctx.shadowOffsetX = effectPixels.shadowX || 0; ctx.shadowOffsetY = effectPixels.shadowY || 0;
      }
      if (textStyle.textEffect === 'outline') {
        ctx.lineJoin = 'round'; ctx.lineWidth = effectPixels.lineWidth || 1;
        ctx.strokeStyle = isDarkTextPaint(fill) ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.82)';
        ctx.strokeText(run.text, cursor, baseline);
      }
      ctx.fillText(run.text, cursor, baseline);
      ctx.restore();
      const runWidth = ctx.measureText(run.text).width;
      cursor += direction === 'rtl' ? -runWidth : runWidth;
    }
  };

  let pillL;
  const normalizedText = S.text.replace(/\s+/g, ' ').trim();
  if (sp.rtl) {
    const xr = startX + rowW;
    const insertedKashida = sp.kash ? 'ـ'.repeat(S.kashida) : '';
    const prefixEnd = Math.max(0, sp.a.length - insertedKashida.length);
    const suffixLength = Math.max(0, sp.b.length - insertedKashida.length);
    const suffixStart = Math.max(prefixEnd, normalizedText.length - suffixLength);
    const aRuns = buildStyledTextRunsForRange(normalizedText, textStyle.wordColors, 0, prefixEnd, baseColor);
    const bRuns = [
      ...(insertedKashida ? [{ text: insertedKashida, color: baseColor, word: false }] : []),
      ...buildStyledTextRunsForRange(normalizedText, textStyle.wordColors, suffixStart, normalizedText.length, baseColor),
    ];
    const finalARuns = insertedKashida
      ? [...aRuns, { text: insertedKashida, color: baseColor, word: false }]
      : aRuns;
    drawStyledText(sp.a, xr, base, finalARuns);
    pillL = xr - wA - gap - pw;
    drawStyledText(sp.b, pillL - gap, base, bRuns);
  } else {
    const xl = startX;
    const splitIndex = Math.max(0, Math.min(normalizedText.length, sp.a.length));
    const aRuns = buildStyledTextRunsForRange(normalizedText, textStyle.wordColors, 0, splitIndex, baseColor);
    const bRuns = buildStyledTextRunsForRange(normalizedText, textStyle.wordColors, splitIndex, normalizedText.length, baseColor);
    drawStyledText(sp.a, xl, base, aRuns);
    pillL = xl + wA + gap;
    drawStyledText(sp.b, pillL + pw + gap, base, bRuns);
  }

  if (ph > .5 && pw > .5) {
    const pcx = pillL + pw / 2;
    const currentPhoto = photoList[st.idx];
    const progress = rawProgress;
    const maxApertureWidth = animationGap(S.animation) * fs;
    const drawCurrentPhoto = (cx, cy2, fw, fh, zoom = 1) => {
      if (!currentPhoto || !currentPhoto.img) return;
      const x = cx - fw / 2, y = cy2 - fh / 2;
      const photoZoom = Math.max(1, Math.min(3, Number(currentPhoto.zoom) || 1));
      const combinedZoom = zoom * photoZoom;
      if (currentPhoto.focus) focusDraw(ctx, currentPhoto.img, x, y, fw, fh, currentPhoto.focus[0], currentPhoto.focus[1], combinedZoom);
      else coverDraw(ctx, currentPhoto.img, x, y, fw, fh, currentPhoto.pos[0], currentPhoto.pos[1], combinedZoom);
    };
    // Render each mode against its full design aperture, then clip it to the
    // exact live gap between the two text fragments. The mask and typography
    // therefore share one width at every frame, not only at the endpoints.
    ctx.save();
    ctx.beginPath();
    ctx.rect(pcx - pw / 2, pcy - ph / 2, pw, ph);
    ctx.clip();
    drawAnimationReveal(ctx, {
      kind: S.animation,
      x: pcx - maxApertureWidth / 2,
      y: pcy - ph / 2,
      cx: pcx,
      cy: pcy,
      width: maxApertureWidth,
      height: ph,
      progress,
      phase: st.since,
      fs,
      motion: S.motion,
      photo: currentPhoto,
      drawPhoto: drawCurrentPhoto,
    });
    ctx.restore();
  }
}


export function timelineEnd(photoCount = 1) {
  // The one-shot motion ends at the fully-open hold of the final image,
  // before the next closing/swap cycle begins.
  const count = Math.max(1, Math.floor(Number.isFinite(photoCount) ? photoCount : 1));
  const finalOpenHold = CYCLE[0][1] + CYCLE[1][1];
  return PRE + (count - 1) * CL + finalOpenHold;
}

export function clampEndHold(value) {
  const seconds = Number.isFinite(Number(value)) ? Number(value) : 0;
  return Math.round(Math.max(0, Math.min(60, seconds)) * 10) / 10;
}

export function timelineDuration(photoCount = 1, endHold = 0) {
  return timelineEnd(photoCount) + clampEndHold(endHold);
}

export function positionInTimeline(time, photoCount = 1, endHold = 0) {
  const total = timelineDuration(photoCount, endHold);
  const value = Math.max(0, Number.isFinite(time) ? time : 0);
  if (value <= total) return value;
  const period = Math.max(0.001, total - PRE);
  return PRE + ((value - PRE) % period);
}

export function getTimelineConstants() {
  return { intro: INTRO, pre: PRE, cycle: CL, swapAt: SWAP_AT };
}
