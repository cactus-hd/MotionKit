/*
 * Motion Kit motion system.
 * Every renderer is a pure function of the supplied frame state. The preview,
 * GIF export and video export therefore share the same deterministic drawing path.
 */

const clamp = value => Math.max(0, Math.min(1, value));
const TAU = Math.PI * 2;

const nativeCurves = Object.freeze({
  capsule: p => clamp(p),
  portal: p => {
    const t = clamp(p), overshoot = 1.28;
    return 1 + (overshoot + 1) * (t - 1) ** 3 + overshoot * (t - 1) ** 2;
  },
  wave: p => (1 - Math.cos(Math.PI * clamp(p))) / 2,
  shutter: p => 1 - (1 - clamp(p)) ** 4,
  iris: p => 1 - (1 - clamp(p)) ** 3,
  diamond: p => p < 1 ? 1 - (1 - clamp(p)) ** 2.7 : 1,
  diagonal: p => clamp(p),
  blinds: p => 1 - (1 - clamp(p)) ** 3,
  cross: p => (1 - Math.cos(Math.PI * clamp(p))) / 2,
  ripple: p => 1 - Math.pow(1 - clamp(p), 2.4),
  orbit: p => clamp(p) * clamp(p) * (3 - 2 * clamp(p)),
  scan: p => 1 - Math.pow(1 - clamp(p), 3.2),
});

const userCurves = Object.freeze({
  native: null,
  smooth: p => { const t = clamp(p); return t * t * (3 - 2 * t); },
  easeOut: p => 1 - (1 - clamp(p)) ** 4,
  easeInOut: p => { const t = clamp(p); return t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2; },
  snap: p => { const t = clamp(p); return t < .78 ? (t / .78) ** 2 * .94 : .94 + .06 * (1 - (1 - (t - .78) / .22) ** 3); },
  spring: p => {
    const t = clamp(p);
    if (t >= 1) return 1;
    const energy = 0.55;
    return 1 - Math.exp(-7 * t) * Math.cos((8 + energy * 3) * t);
  },
});

function rr(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, r);
}

function photoInRect(ctx, o, radius = 0) {
  const { x, y, width, height, drawPhoto, photo, fs, phase = 0 } = o;
  ctx.save();
  if (radius > 0) rr(ctx, x, y, width, height, radius); else { ctx.beginPath(); ctx.rect(x, y, width, height); }
  ctx.clip();
  ctx.fillStyle = '#242428';
  ctx.fillRect(x, y, width, height);
  if (photo) drawPhoto(x + width / 2, y + height / 2, width, height, 1 + .12 * Math.exp(-phase * 2.8));
  ctx.restore();
}

function outline(ctx, path, fs, opacity = .2) {
  ctx.save();
  ctx.beginPath(); path();
  ctx.strokeStyle = `rgba(255,255,255,${opacity})`;
  ctx.lineWidth = Math.max(1, fs * .014);
  ctx.stroke();
  ctx.restore();
}

function capsule(ctx, o) {
  const { x, y, width, height, drawPhoto, photo, fs, phase } = o;
  if (width <= .5 || height <= .5) return;
  rr(ctx, x, y, width, height, Math.min(width, height) / 2);
  ctx.save(); ctx.clip(); ctx.fillStyle = '#2a2a2a'; ctx.fillRect(x, y, width, height);
  if (photo) drawPhoto(x + width / 2, y + height / 2, Math.max(2.4 * fs, width), .9 * fs, 1 + .2 * Math.exp(-phase * 3.4));
  ctx.restore();
  outline(ctx, () => rr(ctx, x + .5, y + .5, width - 1, height - 1, Math.min(width, height) / 2), fs, .17);
}

function portal(ctx, o) {
  const { cx, cy, width, progress, drawPhoto, photo, fs, phase, motion } = o;
  const diameter = width * (.05 + .95 * clamp(progress));
  const radius = Math.max(.8, diameter / 2);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.clip();
  ctx.fillStyle = '#242428'; ctx.fillRect(cx - radius, cy - radius, diameter, diameter);
  if (photo) drawPhoto(cx, cy, Math.max(diameter, fs * .7), Math.max(diameter, fs * .7), 1 + .14 * Math.exp(-phase * 3));
  ctx.restore();
  if (progress > .035 && motion.detail > 4) {
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, radius + fs * .035, 0, TAU);
    ctx.strokeStyle = `rgba(20,20,20,${.08 + motion.detail / 250})`; ctx.lineWidth = Math.max(1, fs * .02); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, radius + fs * (.055 + motion.detail * .0007), phase * .9, phase * .9 + Math.PI * 1.22);
    ctx.strokeStyle = 'rgba(20,20,20,.48)'; ctx.lineWidth = Math.max(1.2, fs * .018); ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
  }
}

function wavePath(ctx, x, cy, width, height, phase, fs, intensity = 1) {
  const half = height / 2, amplitude = Math.min(fs * .055, height * .12) * intensity, count = 36;
  ctx.beginPath();
  for (let i = 0; i <= count; i++) {
    const u = i / count, envelope = Math.sin(Math.PI * u);
    const yy = cy - half + Math.sin(u * Math.PI * 2.1 + phase * 1.2) * amplitude * envelope;
    const xx = x + u * width;
    if (!i) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
  }
  for (let i = count; i >= 0; i--) {
    const u = i / count, envelope = Math.sin(Math.PI * u);
    const yy = cy + half + Math.sin(u * Math.PI * 2.1 + phase * 1.2 + Math.PI) * amplitude * envelope;
    ctx.lineTo(x + u * width, yy);
  }
  ctx.closePath();
}

function wave(ctx, o) {
  const { x, cx, cy, width, progress, drawPhoto, photo, fs, phase, motion } = o;
  const height = fs * (.045 + .83 * clamp(progress));
  if (height <= .5) return;
  wavePath(ctx, x, cy, width, height, phase, fs, .55 + motion.energy / 100);
  ctx.save(); ctx.clip(); ctx.fillStyle = '#252528'; ctx.fillRect(x, cy - height, width, height * 2);
  if (photo) drawPhoto(cx, cy, width, Math.max(fs * .9, height), 1 + .18 * Math.exp(-phase * 2.8));
  ctx.restore();
  outline(ctx, () => wavePath(ctx, x, cy, width, height, phase, fs, .55 + motion.energy / 100), fs, .2);
}

function shutter(ctx, o) {
  const { x, y, width, height, progress, drawPhoto, photo, fs, motion } = o;
  if (width <= .5 || height <= .5) return;
  const radius = Math.min(fs * .15, height * .2);
  photoInRect(ctx, o, radius);
  const cover = width * .5 * (1 - clamp(progress));
  if (cover > .35) {
    ctx.save(); rr(ctx, x, y, width, height, radius); ctx.clip();
    ctx.fillStyle = '#222225'; ctx.fillRect(x, y, cover, height); ctx.fillRect(x + width - cover, y, cover, height);
    const seam = Math.max(1, fs * .012);
    if (motion.detail > 6) {
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.fillRect(x + cover - seam, y + height * .12, seam, height * .76);
      ctx.fillRect(x + width - cover, y + height * .12, seam, height * .76);
    }
    ctx.restore();
  }
  outline(ctx, () => rr(ctx, x + .5, y + .5, width - 1, height - 1, radius), fs, .2);
}

function iris(ctx, o) {
  const { cx, cy, width, height, progress, fs, phase, motion } = o;
  const rx = Math.max(.5, width * (.015 + .5 * progress));
  const ry = Math.max(.5, height * (.015 + .5 * progress));
  ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.clip();
  ctx.fillStyle = '#242428'; ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
  const current = o.photo;
  if (current) o.drawPhoto(cx, cy, width, height, 1 + .08 * (1 - progress));
  ctx.restore();
  if (motion.detail > 8 && progress > .1) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rx * 1.08, ry * 1.08, 0, 0, TAU);
    ctx.strokeStyle = 'rgba(22,22,22,.38)'; ctx.lineWidth = Math.max(1, fs * .018); ctx.stroke(); ctx.restore();
  }
}

function diamond(ctx, o) {
  const { cx, cy, width, height, progress, fs, motion } = o;
  const angle = (motion.angle * Math.PI / 180) + phaseWobble(o.phase, .035);
  const rx = width * (.01 + .5 * progress), ry = height * (.01 + .5 * progress);
  const corners = () => {
    const points = [[0, -ry], [rx, 0], [0, ry], [-rx, 0]].map(([px, py]) => {
      const c = Math.cos(angle), s = Math.sin(angle);
      return [cx + px * c - py * s, cy + px * s + py * c];
    });
    ctx.beginPath(); ctx.moveTo(...points[0]); points.slice(1).forEach(p => ctx.lineTo(...p)); ctx.closePath();
  };
  ctx.save(); corners(); ctx.clip(); ctx.fillStyle = '#252528'; ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
  if (o.photo) o.drawPhoto(cx, cy, width, height, 1 + .12 * (1 - progress)); ctx.restore();
  if (motion.detail > 10 && progress > .12) outline(ctx, corners, fs, .24);
}

function phaseWobble(phase, amount) { return Math.sin(phase * 2.1) * amount; }

function diagonal(ctx, o) {
  const { x, y, width, height, progress, fs, motion, phase } = o;
  const p = clamp(progress), angle = (motion.angle || 18) * Math.PI / 180;
  const sweep = Math.tan(angle) * height, front = x - sweep + (width + 2 * sweep) * p;
  ctx.save(); ctx.beginPath();
  ctx.moveTo(x - height, y); ctx.lineTo(front, y); ctx.lineTo(front - sweep, y + height); ctx.lineTo(x - height, y + height); ctx.closePath(); ctx.clip();
  ctx.fillStyle = '#242428'; ctx.fillRect(x, y, width, height);
  if (o.photo) o.drawPhoto(x + width / 2, y + height / 2, width, height, 1 + .1 * (1 - p));
  ctx.restore();
  if (motion.detail > 8 && p > 0 && p < 1) {
    const edge = front - sweep / 2 + phaseWobble(phase, fs * .012);
    ctx.save(); ctx.beginPath(); ctx.moveTo(edge, y); ctx.lineTo(edge - sweep, y + height);
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1, fs * .016); ctx.stroke(); ctx.restore();
  }
}

function blinds(ctx, o) {
  const { x, y, width, height, progress, fs, motion } = o;
  const p = clamp(progress), count = 8, stride = width / count;
  photoInRect(ctx, o, Math.min(fs * .12, height * .15));
  if (p >= 1) return;
  ctx.save(); rr(ctx, x, y, width, height, Math.min(fs * .12, height * .15)); ctx.clip();
  const travel = p * (width + stride);
  for (let i = 0; i < count; i++) {
    const sign = i % 2 ? -1 : 1;
    const left = x + i * stride + sign * travel;
    ctx.fillStyle = i % 2 ? '#252529' : '#1f2023';
    ctx.fillRect(left, y, stride + 1, height);
    if (motion.detail > 15) {
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      const edge = sign > 0 ? left : left + stride;
      ctx.fillRect(edge - Math.max(1, fs * .012), y + height * .06, Math.max(1, fs * .012), height * .88);
    }
  }
  ctx.restore();
}

function cross(ctx, o) {
  const { x, y, width, height, progress, fs, motion } = o;
  const p = clamp(progress), barH = height * (.035 + .465 * p), barW = width * (.02 + .48 * p);
  const radius = Math.min(barH, barW, fs * .16);
  ctx.save();
  rr(ctx, o.cx - barW, o.cy - barH, barW * 2, barH * 2, radius); ctx.clip();
  ctx.fillStyle = '#242428'; ctx.fillRect(x, y, width, height);
  if (o.photo) o.drawPhoto(o.cx, o.cy, width, height, 1 + .1 * (1 - p));
  ctx.restore();
  if (motion.detail > 15 && p > .1) {
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = Math.max(1, fs * .014);
    ctx.beginPath(); ctx.moveTo(o.cx - barW * .78, o.cy); ctx.lineTo(o.cx + barW * .78, o.cy);
    ctx.moveTo(o.cx, o.cy - barH * .72); ctx.lineTo(o.cx, o.cy + barH * .72); ctx.stroke(); ctx.restore();
  }
}

function ripple(ctx, o) {
  const { cx, cy, width, height, progress, fs, phase, motion } = o;
  const p = clamp(progress), maxR = Math.hypot(width, height) * .54;
  const radius = Math.max(.5, maxR * p);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.clip();
  ctx.fillStyle = '#242428'; ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  if (o.photo) o.drawPhoto(cx, cy, width, height, 1 + .12 * (1 - p)); ctx.restore();
  if (motion.detail > 5 && p > .03 && p < 1) {
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const r = radius * (1.08 + i * .12) + Math.sin(phase * 2 + i) * fs * .018;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.strokeStyle = `rgba(25,25,28,${.22 - i * .06})`; ctx.lineWidth = Math.max(1, fs * .014); ctx.stroke();
    }
    ctx.restore();
  }
}

function orbit(ctx, o) {
  const { cx, cy, width, height, progress, fs, phase, motion } = o;
  const p = clamp(progress), rx = width * (.01 + .5 * p), ry = height * (.015 + .49 * p);
  ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.clip();
  ctx.fillStyle = '#242428'; ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
  if (o.photo) o.drawPhoto(cx, cy, width, height, 1 + .12 * (1 - p)); ctx.restore();
  if (motion.detail > 5 && p > .04) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rx * 1.08, ry * 1.16, 0, phase * .35, phase * .35 + Math.PI * (1.25 + motion.detail / 100));
    ctx.strokeStyle = 'rgba(25,25,28,.48)'; ctx.lineWidth = Math.max(1, fs * .014); ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * 1.2, ry * 1.32, 0, phase * -.18, phase * -.18 + Math.PI * .55);
    ctx.strokeStyle = 'rgba(25,25,28,.18)'; ctx.stroke(); ctx.restore();
  }
}

function scan(ctx, o) {
  const { x, y, width, height, progress, fs, motion, phase } = o;
  const p = clamp(progress), beam = Math.max(fs * .08, width * .055);
  const front = x + width * p;
  const left = Math.max(x, front - beam);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, Math.max(0, front - x), height); ctx.clip();
  ctx.fillStyle = '#242428'; ctx.fillRect(x, y, width, height);
  if (o.photo) o.drawPhoto(x + width / 2, y + height / 2, width, height, 1 + .08 * (1 - p)); ctx.restore();
  if (motion.detail > 5 && p > .01 && p < .99) {
    const grad = ctx.createLinearGradient(left, 0, front + beam * .3, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(.65, `rgba(255,255,255,${.12 + motion.detail / 500})`); grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad; ctx.fillRect(left, y, beam * 1.3, height);
    ctx.save(); ctx.strokeStyle = `rgba(22,22,22,${.1 + motion.detail / 300})`; ctx.lineWidth = Math.max(1, fs * .012);
    ctx.beginPath(); ctx.moveTo(front + phaseWobble(phase, fs * .006), y + height * .08); ctx.lineTo(front + phaseWobble(phase, fs * .006), y + height * .92); ctx.stroke(); ctx.restore();
  }
}

export const ANIMATION_MODES = Object.freeze({
  capsule: { gap: 2.4, render: capsule },
  portal: { gap: 1.08, render: portal },
  wave: { gap: 2.4, render: wave },
  shutter: { gap: 2.4, render: shutter },
  iris: { gap: 2.4, render: iris },
  diamond: { gap: 2.4, render: diamond },
  diagonal: { gap: 2.4, render: diagonal },
  blinds: { gap: 2.4, render: blinds },
  cross: { gap: 2.4, render: cross },
  ripple: { gap: 2.4, render: ripple },
  orbit: { gap: 2.4, render: orbit },
  scan: { gap: 2.4, render: scan },
});

/**
 * Resolve the exact eased reveal value used by both the aperture mask and the
 * typographic spacing. Keeping this in one place prevents the image from
 * opening while the word is already split (the V4.2 regression).
 */
export function getAnimationProgress(kind, progress, motionSettings = {}) {
  const motion = { curve: 'native', energy: 55, detail: 45, angle: 18, ...motionSettings };
  const native = nativeCurves[kind] || nativeCurves.capsule;
  const selected = userCurves[motion.curve];
  return clamp((selected || native)(progress));
}

/** Width of the opening between the two text fragments at a normalized reveal. */
export function revealGapWidth(kind, progress) {
  const target = animationGap(kind);
  const p = clamp(progress);
  // Capsule's target is exactly OPEN, preserving the original V1 choreography.
  return LINE_GAP + (target - LINE_GAP) * p;
}

const LINE_GAP = 0.1;

export function drawAnimationReveal(ctx, options) {
  const mode = ANIMATION_MODES[options.kind] || ANIMATION_MODES.capsule;
  const motion = { curve: 'native', energy: 55, detail: 45, angle: 18, ...(options.motion || {}) };
  const p = getAnimationProgress(options.kind, options.progress, motion);
  mode.render(ctx, { ...options, motion, progress: p });
}

export function animationGap(kind) {
  return (ANIMATION_MODES[kind] || ANIMATION_MODES.capsule).gap;
}

export function animationKinds() { return Object.keys(ANIMATION_MODES); }
