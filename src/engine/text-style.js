const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const WORD_PATTERN = /[\p{L}\p{N}]+(?:[’'_-][\p{L}\p{N}]+)*/gu;

export const TEXT_EFFECTS = Object.freeze(['none', 'blur', 'glow', 'shadow', 'outline']);
export const HORIZONTAL_ALIGNMENTS = Object.freeze(['left', 'center', 'right']);
export const VERTICAL_ALIGNMENTS = Object.freeze(['top', 'center', 'bottom']);

export function normalizeWordColors(value, maxEntries = 24) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  for (const [rawWord, rawColor] of Object.entries(value).slice(0, maxEntries)) {
    const word = String(rawWord).trim().toLocaleUpperCase().slice(0, 32);
    const color = typeof rawColor === 'string' ? rawColor.trim() : '';
    if (!word || !HEX_COLOR.test(color)) continue;
    result[word] = color.toLowerCase();
  }
  return result;
}

export function normalizeTextCustomization(settings = {}) {
  const color = settings.textColor;
  const textColor = color === 'auto' || (typeof color === 'string' && HEX_COLOR.test(color))
    ? (color === 'auto' ? 'auto' : color.toLowerCase())
    : 'auto';
  const effect = TEXT_EFFECTS.includes(settings.textEffect) ? settings.textEffect : 'none';
  const amount = Number(settings.textEffectAmount);
  return {
    textColor,
    wordColors: normalizeWordColors(settings.wordColors),
    italic: settings.italic === true,
    textEffect: effect,
    textEffectAmount: Number.isFinite(amount) ? Math.max(1, Math.min(10, amount)) : 4,
    textAlignX: HORIZONTAL_ALIGNMENTS.includes(settings.textAlignX) ? settings.textAlignX : 'center',
    textAlignY: VERTICAL_ALIGNMENTS.includes(settings.textAlignY) ? settings.textAlignY : 'center',
  };
}

export function extractWords(value) {
  const words = String(value || '').match(WORD_PATTERN) || [];
  return [...new Set(words.map(word => word.toLocaleUpperCase()))];
}

/**
 * Splits text into visual runs without dropping whitespace or punctuation.
 * Word overrides are case-insensitive and only apply to complete tokens.
 */
export function buildStyledTextRuns(value, wordColors = {}, baseColor = '#ffffff') {
  const text = String(value || '');
  if (!text) return [];
  const colors = normalizeWordColors(wordColors);
  const runs = [];
  let cursor = 0;
  for (const match of text.matchAll(WORD_PATTERN)) {
    const index = match.index ?? 0;
    const word = match[0];
    if (index > cursor) runs.push({ text: text.slice(cursor, index), color: baseColor, word: false });
    const color = colors[word.toLocaleUpperCase()] || baseColor;
    const previous = runs[runs.length - 1];
    if (previous && previous.color === color && previous.word === Boolean(colors[word.toLocaleUpperCase()])) {
      previous.text += word;
    } else {
      runs.push({ text: word, color, word: Boolean(colors[word.toLocaleUpperCase()]) });
    }
    cursor = index + word.length;
  }
  if (cursor < text.length) runs.push({ text: text.slice(cursor), color: baseColor, word: false });
  return runs;
}


export function buildStyledTextRunsForRange(value, wordColors = {}, start = 0, end = String(value || '').length, baseColor = '#ffffff') {
  const text = String(value || '');
  const from = Math.max(0, Math.min(text.length, Math.floor(start)));
  const to = Math.max(from, Math.min(text.length, Math.floor(end)));
  if (from === to) return [];
  const colors = normalizeWordColors(wordColors);
  const boundaries = [];
  for (const match of text.matchAll(WORD_PATTERN)) {
    const index = match.index ?? 0;
    const key = match[0].toLocaleUpperCase();
    boundaries.push({ start: index, end: index + match[0].length, color: colors[key] || baseColor, word: Boolean(colors[key]) });
  }
  const points = new Set([from, to]);
  for (const item of boundaries) {
    if (item.end > from && item.start < to) { points.add(Math.max(from, item.start)); points.add(Math.min(to, item.end)); }
  }
  const ordered = [...points].sort((a, b) => a - b);
  const runs = [];
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i], b = ordered[i + 1];
    if (b <= a) continue;
    const owner = boundaries.find(item => a >= item.start && a < item.end);
    const color = owner?.color || baseColor;
    const word = owner?.word || false;
    const chunk = text.slice(a, b);
    const previous = runs[runs.length - 1];
    if (previous && previous.color === color && previous.word === word) previous.text += chunk;
    else runs.push({ text: chunk, color, word });
  }
  return runs;
}

export function alignedStartX(canvasWidth, rowWidth, alignment = 'center', margin = 0.05) {
  const safeMargin = Math.max(0, Math.min(0.25, margin)) * canvasWidth;
  if (alignment === 'left') return safeMargin;
  if (alignment === 'right') return canvasWidth - safeMargin - rowWidth;
  return (canvasWidth - rowWidth) / 2;
}

export function alignedCenterY(canvasHeight, alignment = 'center', margin = 0.24) {
  const safeMargin = Math.max(0.1, Math.min(0.4, margin));
  if (alignment === 'top') return canvasHeight * safeMargin;
  if (alignment === 'bottom') return canvasHeight * (1 - safeMargin);
  return canvasHeight / 2;
}

export function isDarkTextPaint(value) {
  const color = String(value || '').trim();
  if (HEX_COLOR.test(color)) {
    const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255);
    const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] < 0.179;
  }
  const match = color.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (!match) return false;
  const channels = match.slice(1, 4).map(channel => Number(channel) / 255);
  const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] < 0.179;
}

export function textEffectPixels(effect, amount, fontSize) {
  const strength = Math.max(1, Math.min(10, Number(amount) || 1)) / 10;
  const scale = Math.max(0.25, Math.min(1.4, fontSize / 320));
  if (effect === 'blur') return { filter: `blur(${(0.35 + strength * 2.4) * scale}px)` };
  if (effect === 'glow') return { shadowBlur: (4 + strength * 24) * scale, shadowX: 0, shadowY: 0 };
  if (effect === 'shadow') return { shadowBlur: (2 + strength * 10) * scale, shadowX: (1 + strength * 5) * scale, shadowY: (2 + strength * 8) * scale };
  if (effect === 'outline') return { lineWidth: (1 + strength * 5) * scale };
  return { filter: 'none' };
}
