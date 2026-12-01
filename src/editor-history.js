/**
 * Small bounded undo/redo history for the editable project document.
 * Consecutive slider changes in the same group are coalesced into one step.
 */
export const HISTORY_LIMIT = 80;
export const HISTORY_COALESCE_MS = 350;

export function createEditorDocument(settings, photoFrames = {}, photoOrder = []) {
  return {
    settings,
    photoFrames: photoFrames && typeof photoFrames === 'object' ? photoFrames : {},
    photoOrder: Array.isArray(photoOrder) ? photoOrder : [],
  };
}

export function createHistoryState(document) {
  return {
    present: document,
    past: [],
    future: [],
    lastGroup: '',
    lastAt: 0,
  };
}

function sameValue(a, b) {
  if (Object.is(a, b)) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}

export function updateHistoryState(state, field, update, group = field, now = Date.now()) {
  if (!['settings', 'photoFrames', 'photoOrder'].includes(field)) return state;
  const current = state.present[field];
  const nextValue = typeof update === 'function' ? update(current) : update;
  if (sameValue(current, nextValue)) return state;

  const coalesce = state.lastGroup === group && now - state.lastAt <= HISTORY_COALESCE_MS;
  const past = coalesce
    ? state.past
    : [...state.past, state.present].slice(-HISTORY_LIMIT);

  return {
    present: { ...state.present, [field]: nextValue },
    past,
    future: [],
    lastGroup: group,
    lastAt: now,
  };
}

export function undoHistoryState(state) {
  if (!state.past.length) return state;
  const previous = state.past[state.past.length - 1];
  return {
    present: previous,
    past: state.past.slice(0, -1),
    future: [state.present, ...state.future].slice(0, HISTORY_LIMIT),
    lastGroup: '',
    lastAt: 0,
  };
}

export function redoHistoryState(state) {
  if (!state.future.length) return state;
  const next = state.future[0];
  return {
    present: next,
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    future: state.future.slice(1),
    lastGroup: '',
    lastAt: 0,
  };
}

export function editorHistoryReducer(state, action) {
  switch (action.type) {
    case 'update':
      return updateHistoryState(state, action.field, action.update, action.group, action.now);
    case 'undo':
      return undoHistoryState(state);
    case 'redo':
      return redoHistoryState(state);
    case 'reset':
      return createHistoryState(action.document);
    default:
      return state;
  }
}

export function moveItem(items, fromIndex, toIndex) {
  if (!Array.isArray(items)) return [];
  const from = Math.trunc(Number(fromIndex));
  const to = Math.trunc(Number(toIndex));
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) {
    return items.slice();
  }
  const result = items.slice();
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

export function normalizePhotoFrame(value, fallback = {}) {
  const source = value && typeof value === 'object' ? value : {};
  const basePos = Array.isArray(fallback.pos) ? fallback.pos : [0.5, 0.5];
  const pos = Array.isArray(source.pos) && source.pos.length === 2 ? source.pos : basePos;
  const safePos = pos.map((entry, index) => Number.isFinite(Number(entry)) ? Math.max(0, Math.min(1, Number(entry))) : (Number.isFinite(Number(basePos[index])) ? Math.max(0, Math.min(1, Number(basePos[index]))) : 0.5));
  const zoom = Number(source.zoom ?? fallback.zoom ?? 1);
  const focusSource = Object.prototype.hasOwnProperty.call(source, 'focus') ? source.focus : fallback.focus;
  const focus = Array.isArray(focusSource) && focusSource.length === 2
    ? focusSource.map(entry => Number.isFinite(Number(entry)) ? Math.max(0, Math.min(1, Number(entry))) : 0.5)
    : null;
  return { pos: safePos, zoom: Number.isFinite(zoom) ? Math.max(1, Math.min(3, zoom)) : 1, focus };
}
