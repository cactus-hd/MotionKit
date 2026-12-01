import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { drawFrame, CL, PRE, stateAt, timelineDuration } from './renderer.js';
import type { ExportFormat, ExportSettings, ExportProgress, PhotoAsset, ProjectSettings, RenderOptions } from '../types';
export type { ExportProgress } from '../types';

export interface ExportRequest {
  settings: ProjectSettings;
  photos: PhotoAsset[];
  render: Omit<RenderOptions, 'settings' | 'photos'>;
  exportSettings: ExportSettings;
  speed: number;
  currentTime: number;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
}

export interface ExportResult { blob: Blob; format: ExportFormat; extension: string; width: number; height: number; }

const abortError = () => new DOMException('Export cancelled.', 'AbortError');
const checkAbort = (signal?: AbortSignal) => { if (signal?.aborted) throw abortError(); };
const yieldUI = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));
const delay = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(abortError());
  const timer = window.setTimeout(resolve, Math.max(0, ms));
  signal?.addEventListener('abort', () => { window.clearTimeout(timer); reject(abortError()); }, { once: true });
});

export function videoMime(format: 'mp4' | 'webm'): string | null {
  if (!('MediaRecorder' in window) || !('captureStream' in HTMLCanvasElement.prototype)) return null;
  const candidates = format === 'mp4'
    ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return candidates.find(type => {
    try { return MediaRecorder.isTypeSupported(type); } catch { return false; }
  }) || null;
}

export function imageMime(format: 'png' | 'jpeg' | 'webp'): string | null {
  const mime = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }[format];
  try {
    const canvas = document.createElement('canvas');
    return canvas.toDataURL(mime).startsWith(`data:${mime}`) ? mime : null;
  } catch { return null; }
}

export function getSupportedFormats(): Record<ExportFormat, boolean> {
  return {
    gif: true,
    webm: !!videoMime('webm'),
    mp4: !!videoMime('mp4'),
    png: !!imageMime('png'),
    jpeg: !!imageMime('jpeg'),
    webp: !!imageMime('webp'),
  };
}

function dimensions(settings: ExportSettings, projectSettings: ProjectSettings) {
  const [a, b] = projectSettings.ratio.split(':').map(Number);
  return { width: settings.size, height: Math.max(2, Math.round(settings.size * b! / a! / 2) * 2) };
}

function selectedPhotos(photos: PhotoAsset[], count: ExportSettings['count']) {
  const requested = count === 'all' ? photos.length : count;
  return photos.slice(0, Math.max(1, Math.min(photos.length, requested)));
}

function canvas2d(width: number, height: number, willReadFrequently = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently });
  if (!context) throw new Error('Canvas 2D is not available in this browser.');
  return { canvas, context };
}

function frameOptions(request: ExportRequest, photos: PhotoAsset[], spin: number): RenderOptions {
  return {
    settings: request.settings,
    photos,
    backgroundImage: request.render.backgroundImage,
    backgroundDark: request.render.backgroundDark,
    grainImage: request.render.grainImage,
    backgroundSpin: spin,
  };
}

function dither(pixels: Uint8ClampedArray, width: number) {
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(value => (value / 16 - 0.47) * 7);
  for (let index = 0, pixel = 0; index < pixels.length; index += 4, pixel++) {
    const offset = bayer[((Math.floor(pixel / width) & 3) * 4) + (pixel % width & 3)]!;
    pixels[index] = pixels[index]! + offset;
    pixels[index + 1] = pixels[index + 1]! + offset;
    pixels[index + 2] = pixels[index + 2]! + offset;
  }
}

async function renderGif(request: ExportRequest): Promise<ExportResult> {
  const { width, height } = dimensions(request.exportSettings, request.settings);
  const fps = Math.max(10, Math.min(60, request.exportSettings.fps));
  const photos = selectedPhotos(request.photos, request.exportSettings.count);
  const speed = Math.max(0.25, request.speed);
  const contentDuration = timelineDuration(photos.length, request.settings.endHold);
  const frameCount = Math.max(1, Math.ceil(contentDuration / speed * fps));
  const gifDuration = contentDuration;
  const spin = gifDuration / Math.max(1, Math.round(gifDuration / 9));
  const options = frameOptions(request, photos, spin);
  const { context } = canvas2d(width, height, true);
  const { context: sampleContext } = canvas2d(width, height, true);
  const paletteByPhoto = new Map<number, number[][]>();
  const encoder = GIFEncoder();
  const paletteFor = (index: number) => {
    if (!paletteByPhoto.has(index)) {
      drawFrame(sampleContext, width, height, PRE + index * CL + 1.4, options);
      const image = sampleContext.getImageData(0, 0, width, height).data;
      paletteByPhoto.set(index, quantize(image, 255, { format: 'rgb565' }));
    }
    return paletteByPhoto.get(index)!;
  };

  let previousIndices: Uint8Array | null = null;
  let previousPalette: number[][] | null = null;
  let centisecondsDone = 0;

  for (let frame = 0; frame < frameCount; frame++) {
    checkAbort(request.signal);
    const time = frame / fps * speed;
    drawFrame(context, width, height, time, options);
    const state = stateAt(time, photos.length);
    const rgba = context.getImageData(0, 0, width, height).data;
    const fading = request.settings.bg === 'photo' && photos.length > 1 && time >= PRE && state.since < 0.7;
    const palette = fading ? quantize(rgba, 255, { format: 'rgb565' }) : paletteFor(state.idx);
    if (request.settings.bg === 'photo') dither(rgba, width);
    const indices = applyPalette(rgba, palette, 'rgb565');
    const centisecondsEnd = Math.round((frame + 1) * 100 / fps);
    const delayCs = centisecondsEnd - centisecondsDone;
    centisecondsDone = centisecondsEnd;
    const fullPalette = palette.concat([[255, 0, 255]]);
    const transparentIndex = palette.length;

    if (previousIndices && previousPalette === palette) {
      const delta = new Uint8Array(indices.length);
      const loose = request.settings.bg === 'photo';
      const threshold = 14 * 14;
      for (let pixel = 0; pixel < indices.length; pixel++) {
        const current = indices[pixel]!;
        const previous = previousIndices[pixel]!;
        if (current === previous) { delta[pixel] = transparentIndex; continue; }
        if (loose) {
          const a = palette[current]!; const b = palette[previous]!;
          const dr = a[0]! - b[0]!; const dg = a[1]! - b[1]!; const db = a[2]! - b[2]!;
          if (dr * dr + dg * dg + db * db < threshold) { delta[pixel] = transparentIndex; indices[pixel] = previous; continue; }
        }
        delta[pixel] = current;
      }
      encoder.writeFrame(delta, width, height, {
        palette: fullPalette, delay: Math.max(2, delayCs) * 10,
        transparent: true, transparentIndex, dispose: 1, repeat: 0,
      });
    } else {
      encoder.writeFrame(indices, width, height, { palette: fullPalette, delay: Math.max(2, delayCs) * 10, dispose: 1, repeat: 0 });
    }
    previousIndices = indices; previousPalette = palette;
    request.onProgress?.({ progress: (frame + 1) / frameCount, phase: 'rendering' });
    if (frame % 3 === 0) await yieldUI();
  }
  checkAbort(request.signal);
  request.onProgress?.({ progress: 1, phase: 'finalizing' });
  encoder.finish();
  const blob = new Blob([encoder.bytes()], { type: 'image/gif' });
  return { blob, format: 'gif', extension: 'gif', width, height };
}

async function renderVideo(request: ExportRequest, format: 'webm' | 'mp4'): Promise<ExportResult> {
  const mimeType = videoMime(format);
  if (!mimeType) throw new Error(`${format.toUpperCase()} is not supported by this browser.`);
  const { width, height } = dimensions(request.exportSettings, request.settings);
  const photos = selectedPhotos(request.photos, request.exportSettings.count);
  const fps = Math.max(15, Math.min(60, request.exportSettings.fps));
  const speed = Math.max(0.25, request.speed);
  const contentDuration = timelineDuration(photos.length, request.settings.endHold);
  const frameCount = Math.max(2, Math.ceil(contentDuration / speed * fps));
  const length = contentDuration;
  const spin = length / Math.max(1, Math.round(length / 9));
  const options = frameOptions(request, photos, spin);
  const { canvas, context } = canvas2d(width, height);
  const baseRates = { standard: 3_000_000, high: 7_000_000, ultra: 14_000_000 };
  const bitrate = Math.max(1_500_000, Math.min(28_000_000, Math.round(baseRates[request.exportSettings.videoQuality] * (width * height / (1280 * 720)))));
  let stream: MediaStream | null = null;
  let manualTrack: MediaStreamTrack | null = null;
  let manualFrames = false;
  try {
    const candidate = canvas.captureStream(0);
    const track = candidate.getVideoTracks()[0];
    if (track && 'requestFrame' in track && typeof (track as MediaStreamTrack & { requestFrame?: () => void }).requestFrame === 'function') {
      stream = candidate; manualTrack = track; manualFrames = true;
    } else candidate.getTracks().forEach(item => item.stop());
  } catch { /* use the timed capture path below */ }
  if (!stream) stream = canvas.captureStream(fps);

  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
  const chunks: BlobPart[] = [];
  let recorderError: Error | null = null;
  recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
  recorder.addEventListener('error', event => { recorderError = (event as ErrorEvent).error || new Error('Video recording failed.'); });
  const stopped = new Promise<void>(resolve => recorder.addEventListener('stop', () => resolve(), { once: true }));
  const started = new Promise<void>((resolve, reject) => {
    recorder.addEventListener('start', () => resolve(), { once: true });
    recorder.addEventListener('error', event => reject((event as ErrorEvent).error || new Error('Video recording could not start.')), { once: true });
  });
  const abortHandler = () => { if (recorder.state !== 'inactive') recorder.stop(); };
  request.signal?.addEventListener('abort', abortHandler, { once: true });

  try {
    recorder.start();
    await started;
    const frameDelay = 1000 / fps;
    const startedAt = performance.now();
    for (let frame = 0; frame < frameCount; frame++) {
      checkAbort(request.signal);
      if (recorderError) throw recorderError;
      drawFrame(context, width, height, frame / fps * speed, options);
      if (manualFrames && manualTrack) (manualTrack as MediaStreamTrack & { requestFrame: () => void }).requestFrame();
      request.onProgress?.({ progress: (frame + 1) / frameCount, phase: 'rendering' });
      const nextFrameAt = startedAt + (frame + 1) * frameDelay;
      await delay(Math.max(0, nextFrameAt - performance.now()), request.signal);
    }
    await delay(Math.max(80, frameDelay * 2), request.signal);
    if (recorderError) throw recorderError;
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    if (recorderError) throw recorderError;
  } catch (error) {
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    throw error;
  } finally {
    request.signal?.removeEventListener('abort', abortHandler);
    stream.getTracks().forEach(track => track.stop());
  }
  if (!chunks.length) throw new Error('The browser returned an empty video. Try a lower resolution or a different format.');
  request.onProgress?.({ progress: 1, phase: 'finalizing' });
  const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
  const actualFormat = blob.type.includes('mp4') ? 'mp4' : 'webm';
  return { blob, format: actualFormat, extension: actualFormat, width, height };
}

async function renderStill(request: ExportRequest, format: 'png' | 'jpeg' | 'webp'): Promise<ExportResult> {
  const mime = imageMime(format);
  if (!mime) throw new Error(`${format.toUpperCase()} is not supported by this browser.`);
  const { width, height } = dimensions(request.exportSettings, request.settings);
  const { canvas, context } = canvas2d(width, height);
  drawFrame(context, width, height, request.currentTime, frameOptions(request, request.photos, 9));
  request.onProgress?.({ progress: 0.8, phase: 'encoding' });
  const quality = Math.max(0.5, Math.min(1, request.exportSettings.stillQuality / 100));
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => {
    if (!value) return reject(new Error('Could not encode the image.'));
    if (value.type !== mime) return reject(new Error('The requested image format is not supported.'));
    resolve(value);
  }, mime, quality));
  request.onProgress?.({ progress: 1, phase: 'finalizing' });
  const extension = format === 'jpeg' ? 'jpg' : format;
  return { blob, format, extension, width, height };
}

export async function renderExport(request: ExportRequest): Promise<ExportResult> {
  const format = request.exportSettings.format;
  if (format === 'gif') return renderGif(request);
  if (format === 'webm' || format === 'mp4') return renderVideo(request, format);
  return renderStill(request, format);
}

export function downloadExport(result: ExportResult, text: string, ratio: string) {
  const safeName = (text || 'word').replace(/[\\/:*?"<>|ـ\s]+/g, '-').replace(/^-|-$/g, '') || 'word';
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(result.blob);
  anchor.href = url;
  anchor.download = `${safeName}-${ratio.replace(':', 'x')}.${result.extension}`;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
