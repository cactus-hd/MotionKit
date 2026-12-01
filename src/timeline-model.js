/** Shared coordinate math for the timeline ruler, playhead and range control. */
export function clampTimelineTime(time, duration) {
  const end = Math.max(0, Number.isFinite(duration) ? duration : 0);
  const value = Number.isFinite(time) ? time : 0;
  return Math.min(end, Math.max(0, value));
}

export function timelineContentWidth(duration, pixelsPerSecond, minimum = 720, padding = 32) {
  const safeDuration = Math.max(0, Number.isFinite(duration) ? duration : 0);
  const safeScale = Math.max(1, Number.isFinite(pixelsPerSecond) ? pixelsPerSecond : 1);
  return Math.max(minimum, Math.ceil(safeDuration * safeScale) + padding);
}

export function timelineTimeFromClientX(clientX, viewportLeft, scrollLeft, pixelsPerSecond, duration) {
  const scale = Math.max(1, Number.isFinite(pixelsPerSecond) ? pixelsPerSecond : 1);
  const offset = (clientX - viewportLeft + Math.max(0, scrollLeft)) / scale;
  return clampTimelineTime(offset, duration);
}

export function timelineProgress(time, duration) {
  const end = Math.max(0, Number.isFinite(duration) ? duration : 0);
  if (end === 0) return 0;
  return (clampTimelineTime(time, end) / end) * 100;
}
