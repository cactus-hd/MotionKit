export type MediaKind = 'video' | 'image';
export type VideoFilter = 'none' | 'cinematic' | 'film' | 'mono' | 'warm' | 'cool' | 'fade' | 'vivid';
export type VideoRatio = 'free' | '9:16' | '4:5' | '1:1' | '16:9' | '3:4';
export type VideoFit = 'cover' | 'contain';

export interface VideoClip {
  id: string;
  kind: MediaKind;
  name: string;
  mime: string;
  blob: Blob;
  src: string;
  duration: number;
  width: number;
  height: number;
  thumbnail: string;
  trimStart: number;
  trimEnd: number;
  speed: number;
  volume: number;
  muted: boolean;
  filter: VideoFilter;
  brightness: number;
  contrast: number;
  saturation: number;
  fit: VideoFit;
  positionX: number;
  positionY: number;
  zoom: number;
}

export interface AudioTrack {
  id: string;
  name: string;
  mime: string;
  blob: Blob;
  src: string;
  duration: number;
  trimStart: number;
  trimEnd: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  waveform: number[];
}

export interface TextLayer {
  id: string;
  text: string;
  start: number;
  end: number;
  color: string;
  fontSize: number;
  fontFamily: string;
  weight: number;
  italic: boolean;
  align: 'left' | 'center' | 'right';
  x: number;
  y: number;
  stroke: string;
  strokeWidth: number;
  shadow: boolean;
}

export interface VideoProject {
  id: string;
  title: string;
  clips: VideoClip[];
  audio: AudioTrack | null;
  textLayers: TextLayer[];
  ratio: VideoRatio;
  fit: VideoFit;
  fps: 24 | 25 | 30 | 60;
  width: number;
  background: string;
  updatedAt: number;
  version: 1;
}

export interface VideoProjectSummary {
  id: string;
  title: string;
  updatedAt: number;
  thumbnail?: string;
  clipCount: number;
  duration: number;
}

export interface ClipPosition {
  clip: VideoClip;
  index: number;
  start: number;
  end: number;
  timelineDuration: number;
}

export const createId = () => globalThis.crypto?.randomUUID?.() || `mk-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
export const clipSourceDuration = (clip: VideoClip) => Math.max(0.05, clip.trimEnd - clip.trimStart);
export const clipTimelineDuration = (clip: VideoClip) => clipSourceDuration(clip) / clamp(clip.speed, 0.25, 4);

export function getClipPositions(clips: VideoClip[]): ClipPosition[] {
  let cursor = 0;
  return clips.map((clip, index) => {
    const timelineDuration = clipTimelineDuration(clip);
    const position = { clip, index, start: cursor, end: cursor + timelineDuration, timelineDuration };
    cursor += timelineDuration;
    return position;
  });
}

export function getTimelineDuration(clips: VideoClip[]): number {
  return getClipPositions(clips).reduce((sum, item) => sum + item.timelineDuration, 0);
}

export function advancePlaybackTime(current: number, deltaSeconds: number, speed: number, duration: number): number {
  const elapsed = Math.max(0, Number.isFinite(deltaSeconds) ? deltaSeconds : 0);
  const rate = clamp(speed, 0.25, 4);
  return clamp(current + elapsed * rate, 0, Math.max(0, duration));
}

export function findClipAtTime(clips: VideoClip[], time: number): ClipPosition | null {
  const positions = getClipPositions(clips);
  if (!positions.length) return null;
  const safeTime = clamp(time, 0, getTimelineDuration(clips));
  return positions.find((item, index) => safeTime < item.end || index === positions.length - 1) ?? positions[positions.length - 1];
}

export function timelineToSourceTime(position: ClipPosition, timelineTime: number): number {
  return clamp(
    position.clip.trimStart + (clamp(timelineTime, position.start, position.end) - position.start) * position.clip.speed,
    position.clip.trimStart,
    position.clip.trimEnd,
  );
}

export function normalizeClip(clip: Partial<VideoClip> & Pick<VideoClip, 'id' | 'kind' | 'name' | 'mime' | 'blob' | 'src' | 'duration' | 'width' | 'height' | 'thumbnail'>): VideoClip {
  const duration = clamp(clip.duration, 0.05, 60 * 60);
  const trimStart = clamp(clip.trimStart ?? 0, 0, Math.max(0, duration - 0.05));
  const trimEnd = clamp(clip.trimEnd ?? duration, trimStart + 0.05, duration);
  return {
    ...clip,
    duration,
    trimStart,
    trimEnd,
    speed: clamp(clip.speed ?? 1, 0.25, 4),
    volume: clamp(clip.volume ?? 1, 0, 2),
    muted: clip.muted ?? false,
    filter: clip.filter ?? 'none',
    brightness: clamp(clip.brightness ?? 0, -0.5, 0.5),
    contrast: clamp(clip.contrast ?? 1, 0.5, 2),
    saturation: clamp(clip.saturation ?? 1, 0, 2),
    fit: clip.fit ?? 'cover',
    positionX: clamp(clip.positionX ?? 0.5, 0, 1),
    positionY: clamp(clip.positionY ?? 0.5, 0, 1),
    zoom: clamp(clip.zoom ?? 1, 1, 3),
  };
}

export function normalizeVideoProject(project: Partial<VideoProject> & Pick<VideoProject, 'id'>): VideoProject {
  const clips = Array.isArray(project.clips) ? project.clips.map(clip => normalizeClip(clip as VideoClip)) : [];
  return {
    id: project.id,
    title: (project.title || 'Untitled video').slice(0, 100),
    clips,
    audio: project.audio || null,
    textLayers: Array.isArray(project.textLayers) ? project.textLayers.map(layer => ({
      ...layer,
      start: clamp(layer.start, 0, getTimelineDuration(clips)),
      end: clamp(layer.end, layer.start + 0.05, Math.max(layer.start + 0.05, getTimelineDuration(clips))),
      fontSize: clamp(layer.fontSize, 10, 180),
      x: clamp(layer.x, 0, 1), y: clamp(layer.y, 0, 1),
      strokeWidth: clamp(layer.strokeWidth, 0, 12),
    })) : [],
    ratio: ['free', '9:16', '4:5', '1:1', '16:9', '3:4'].includes(String(project.ratio)) ? project.ratio! : '9:16',
    fit: project.fit === 'contain' ? 'contain' : 'cover',
    fps: [24, 25, 30, 60].includes(Number(project.fps)) ? project.fps! : 30,
    width: [480, 720, 1080, 1440].includes(Number(project.width)) ? project.width! : 720,
    background: /^#[\da-f]{6}$/i.test(project.background || '') ? project.background! : '#050507',
    updatedAt: Number(project.updatedAt) || Date.now(),
    version: 1,
  };
}

export const createDefaultVideoProject = (id = createId()): VideoProject => ({
  id, title: 'Untitled video', clips: [], audio: null, textLayers: [], ratio: '9:16', fit: 'cover',
  fps: 30, width: 720, background: '#050507', updatedAt: Date.now(), version: 1,
});

export function splitClipAt(clip: VideoClip, playheadInClip: number): [VideoClip, VideoClip] | null {
  const sourceAt = clip.trimStart + clamp(playheadInClip, 0, clipTimelineDuration(clip)) * clip.speed;
  if (sourceAt <= clip.trimStart + 0.05 || sourceAt >= clip.trimEnd - 0.05) return null;
  return [
    { ...clip, id: createId(), trimEnd: sourceAt },
    { ...clip, id: createId(), trimStart: sourceAt },
  ];
}

export function moveClip<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return items;
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function formatTime(value: number): string {
  const seconds = Math.max(0, value);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

export function aspectDimensions(ratio: VideoRatio, width: number): { width: number; height: number } {
  const ratios: Record<VideoRatio, number> = { free: 9 / 16, '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1, '16:9': 16 / 9, '3:4': 3 / 4 };
  const w = Math.max(2, Math.floor(width / 2) * 2);
  return { width: w, height: Math.max(2, Math.floor((w / ratios[ratio]) / 2) * 2) };
}

export function atempoFactors(speed: number): number[] {
  let value = clamp(speed, 0.25, 4);
  const factors: number[] = [];
  while (value > 2) { factors.push(2); value /= 2; }
  while (value < 0.5) { factors.push(0.5); value /= 0.5; }
  factors.push(Number(value.toFixed(4)));
  return factors;
}

export function escapeConcatPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/'/g, "'\\''");
}
