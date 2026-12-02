import { FFmpeg } from '@ffmpeg/ffmpeg';
import type { VideoClip, TextLayer, VideoProject } from './model';
import { aspectDimensions, atempoFactors, clamp, getTimelineDuration } from './model';

export interface EngineProgress { progress: number; message: string; phase: 'loading' | 'probing' | 'rendering' | 'mixing' | 'verifying' | 'done'; }
export interface RenderedVideo { blob: Blob; fileName: string; duration: number; width: number; height: number; fps: number; size: number; }
type ProgressListener = (value: EngineProgress) => void;

let engine: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;
let listener: ProgressListener | null = null;
let activeAbort: AbortController | null = null;

const progress = (value: EngineProgress) => listener?.(value);
const extFromMime = (mime: string, fallback = 'bin') => {
  const subtype = mime.split('/')[1]?.split(';')[0]?.toLowerCase();
  if (!subtype) return fallback;
  const aliases: Record<string, string> = { 'quicktime': 'mov', 'x-m4v': 'm4v', 'jpeg': 'jpg', 'svg+xml': 'svg', 'x-wav': 'wav', 'mpeg': 'mp3' };
  return aliases[subtype] || subtype.replace(/^x-/, '').replace(/[^a-z0-9]/g, '') || fallback;
};
const readText = (value: Uint8Array | string) => typeof value === 'string' ? value : new TextDecoder().decode(value);
const seconds = (value: number) => Math.max(0, value).toFixed(3);

export async function loadVideoEngine(onProgress?: ProgressListener): Promise<FFmpeg> {
  if (onProgress) listener = onProgress;
  if (engine) return engine;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    progress({ progress: 0.03, message: 'Starting the local FFmpeg engine…', phase: 'loading' });
    const instance = new FFmpeg();
    instance.on('log', ({ message }) => {
      if (/loading|wasm|core/i.test(message)) progress({ progress: 0.18, message: message.slice(0, 120), phase: 'loading' });
    });
    instance.on('progress', ({ progress: amount }) => {
      if (Number.isFinite(amount)) progress({ progress: clamp(amount, 0, 1), message: 'Rendering video…', phase: 'rendering' });
    });
    const base = new URL('ffmpeg/', document.baseURI).toString();
    try {
      await instance.load({
        coreURL: `${base}ffmpeg-core.js`,
        wasmURL: `${base}ffmpeg-core.wasm`,
      });
    } catch (error) {
      throw new Error(`FFmpeg could not load. Check that the local FFmpeg core files exist in public/ffmpeg. ${error instanceof Error ? error.message : ''}`.trim());
    }
    engine = instance;
    progress({ progress: 1, message: 'FFmpeg is ready.', phase: 'loading' });
    return instance;
  })().catch(error => { loadPromise = null; throw error; });
  return loadPromise;
}

export function cancelVideoRender() {
  activeAbort?.abort();
  activeAbort = null;
  if (engine) {
    engine.terminate();
    engine = null;
    loadPromise = null;
  }
}

async function probeHasAudio(ffmpeg: FFmpeg, fileName: string, probeName: string): Promise<boolean> {
  await ffmpeg.ffprobe([
    '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', fileName, '-o', probeName,
  ]);
  const data = await ffmpeg.readFile(probeName);
  await ffmpeg.deleteFile(probeName).catch(() => undefined);
  return readText(data).split(/\r?\n/).some(line => line.trim() === 'audio');
}

function filterSettings(clip: VideoClip): { brightness: number; contrast: number; saturation: number; extra: string } {
  const presets: Record<string, [number, number, number, string]> = {
    none: [0, 1, 1, ''],
    cinematic: [-0.025, 1.14, 0.88, ''],
    film: [0.025, 0.96, 0.76, ''],
    mono: [0, 1.04, 0, ''],
    warm: [0.025, 1.04, 1.12, ''],
    cool: [-0.01, 1.05, 0.92, ''],
    fade: [0.055, 0.88, 0.72, ''],
    vivid: [0, 1.16, 1.28, ''],
  };
  const base = presets[clip.filter] || presets.none;
  return {
    brightness: clamp(base[0] + clip.brightness, -0.5, 0.5),
    contrast: clamp(base[1] * clip.contrast, 0.5, 2.2),
    saturation: clamp(base[2] * clip.saturation, 0, 2.2),
    extra: base[3],
  };
}

export function buildClipFilter(clip: VideoClip, width: number, height: number, fps: number, hasAudio: boolean): string {
  const filter = filterSettings(clip);
  const fitFilter = clip.fit === 'contain'
    ? `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`
    : `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}:(in_w-out_w)*${clip.positionX.toFixed(3)}:(in_h-out_h)*${clip.positionY.toFixed(3)}`;
  const zoom = clamp(clip.zoom, 1, 3);
  const zoomFilter = zoom > 1.001
    ? `scale=ceil(${width}*${zoom.toFixed(3)}/2)*2:ceil(${height}*${zoom.toFixed(3)}/2)*2,crop=${width}:${height}:(in_w-out_w)/2:(in_h-out_h)/2`
    : '';
  const videoFilters = [
    `trim=start=${seconds(clip.trimStart)}:end=${seconds(clip.trimEnd)}`,
    `setpts=(PTS-STARTPTS)/${clamp(clip.speed, 0.25, 4).toFixed(4)}`,
    fitFilter,
    zoomFilter,
    `fps=${fps}`,
    `eq=brightness=${filter.brightness.toFixed(4)}:contrast=${filter.contrast.toFixed(4)}:saturation=${filter.saturation.toFixed(4)}`,
    'setsar=1', 'format=yuv420p',
  ].join(',');
  const audioSource = hasAudio && !clip.muted ? '[0:a:0]' : '[1:a:0]';
  const audioTrim = hasAudio && !clip.muted
    ? `atrim=start=${seconds(clip.trimStart)}:end=${seconds(clip.trimEnd)},asetpts=PTS-STARTPTS`
    : `atrim=duration=${seconds((clip.trimEnd - clip.trimStart) / clip.speed)},asetpts=PTS-STARTPTS`;
  const audioSpeed = atempoFactors(clip.speed).map(rate => `atempo=${rate}`).join(',');
  const audioVolume = hasAudio && !clip.muted ? clamp(clip.volume, 0, 2) : 0;
  return `[0:v:0]${videoFilters}[v];${audioSource}${audioTrim},${audioSpeed},volume=${audioVolume.toFixed(3)},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a]`;
}

async function titleOverlayBlob(layers: TextLayer[], width: number, height: number): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Canvas is unavailable for text rendering.'));
  ctx.clearRect(0, 0, width, height);
  for (const layer of layers) {
    const size = Math.max(12, layer.fontSize * width / 1080);
    const family = layer.fontFamily.replace(/["'\\]/g, '');
    ctx.save();
    ctx.font = `${layer.italic ? 'italic ' : ''}${layer.weight} ${size}px "${family}", Arial, sans-serif`;
    ctx.textAlign = layer.align;
    ctx.textBaseline = 'middle';
    if (layer.shadow) { ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = size * 0.22; ctx.shadowOffsetY = size * 0.08; }
    const x = layer.x * width, y = layer.y * height;
    const maxWidth = width * 0.88;
    const lines = layer.text.split(/\r?\n/).slice(0, 6);
    const lineHeight = size * 1.18;
    const firstLineY = y - ((lines.length - 1) * lineHeight) / 2;
    if (layer.strokeWidth > 0) {
      ctx.lineJoin = 'round'; ctx.lineWidth = layer.strokeWidth * width / 1080; ctx.strokeStyle = layer.stroke || '#000000';
    }
    ctx.fillStyle = layer.color;
    lines.forEach((line, index) => {
      const lineY = firstLineY + index * lineHeight;
      if (layer.strokeWidth > 0) ctx.strokeText(line, x, lineY, maxWidth);
      ctx.fillText(line, x, lineY, maxWidth);
    });
    ctx.restore();
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not render text overlay.')), 'image/png'));
}

async function readVideoMetadata(blob: Blob): Promise<{ duration: number; width: number; height: number }> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const video = document.createElement('video');
      const cleanup = () => { video.removeAttribute('src'); video.load(); };
      const timeout = window.setTimeout(() => { cleanup(); reject(new Error('Exported video could not be verified in this browser.')); }, 15_000);
      video.preload = 'metadata'; video.muted = true; video.playsInline = true;
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        const result = { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
        cleanup(); resolve(result);
      };
      video.onerror = () => { window.clearTimeout(timeout); cleanup(); reject(new Error('The exported MP4 is not readable by this browser.')); };
      video.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

export interface VideoRenderOptions {
  project: VideoProject;
  quality: 'draft' | 'balanced' | 'high';
  onProgress?: ProgressListener;
  signal?: AbortSignal;
}

export async function renderVideoProject(options: VideoRenderOptions): Promise<RenderedVideo> {
  const { project, quality } = options;
  if (!project.clips.length) throw new Error('Add at least one video or image before exporting.');
  const totalInputBytes = project.clips.reduce((sum, clip) => sum + clip.blob.size, 0) + (project.audio?.blob.size || 0);
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 700;
  const maxInput = isMobile ? 140 * 1024 * 1024 : 420 * 1024 * 1024;
  if (totalInputBytes > maxInput) throw new Error(`This project uses ${(totalInputBytes / 1048576).toFixed(0)} MB. For browser-based FFmpeg, reduce the input size to under ${Math.round(maxInput / 1048576)} MB on this device.`);

  const ffmpeg = await loadVideoEngine(options.onProgress);
  activeAbort = new AbortController();
  if (options.signal) {
    if (options.signal.aborted) activeAbort.abort();
    else options.signal.addEventListener('abort', () => activeAbort?.abort(), { once: true });
  }
  const signal = activeAbort.signal;
  const fps = project.fps;
  const dimensions = aspectDimensions(project.ratio, project.width);
  const q = quality === 'draft' ? 29 : quality === 'balanced' ? 24 : 20;
  const segmentNames: string[] = [];
  const cleanupNames = new Set<string>();
  const checkAbort = () => { if (signal.aborted) throw new DOMException('Export cancelled.', 'AbortError'); };
  const write = async (name: string, blob: Blob) => {
    cleanupNames.add(name);
    await ffmpeg.writeFile(name, new Uint8Array(await blob.arrayBuffer()));
  };
  const exec = async (args: string[], progressRange: [number, number], phase: EngineProgress['phase'], message: string) => {
    checkAbort();
    progress({ progress: progressRange[0], message, phase });
    const code = await ffmpeg.exec(args, 15 * 60 * 1000, { signal });
    if (code !== 0) throw new Error(`FFmpeg failed during ${message.toLowerCase()} (exit ${code}). Try a smaller resolution or a shorter project.`);
    progress({ progress: progressRange[1], message, phase });
  };

  try {
    const positions = project.clips.map((clip, index) => ({ clip, index }));
    for (let idx = 0; idx < positions.length; idx++) {
      checkAbort();
      const { clip, index } = positions[idx];
      const ext = extFromMime(clip.mime, clip.kind === 'image' ? 'jpg' : 'mp4');
      const inputName = `source_${index}.${ext}`;
      const outputName = `segment_${index}.mp4`;
      const probeName = `probe_${index}.txt`;
      await write(inputName, clip.blob);
      let hasAudio = false;
      if (clip.kind === 'video' && !clip.muted) {
        try { hasAudio = await probeHasAudio(ffmpeg, inputName, probeName); } catch { hasAudio = false; }
      }
      const outputDuration = (clip.trimEnd - clip.trimStart) / clip.speed;
      const graph = buildClipFilter(clip, dimensions.width, dimensions.height, fps, hasAudio);
      const args = clip.kind === 'image'
        ? ['-loop', '1', '-framerate', String(fps), '-t', seconds(clip.trimEnd), '-i', inputName, '-f', 'lavfi', '-t', seconds(outputDuration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000']
        : ['-i', inputName, ...(!hasAudio ? ['-f', 'lavfi', '-t', seconds(outputDuration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'] : [])];
      args.push(
        '-filter_complex', graph,
        '-map', '[v]', '-map', '[a]', '-t', seconds(outputDuration),
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(q), '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-r', String(fps),
        '-movflags', '+faststart', outputName,
      );
      cleanupNames.add(outputName);
      const start = 0.06 + (idx / positions.length) * 0.62;
      await exec(args, [start, start + 0.62 / positions.length], 'rendering', `Rendering clip ${idx + 1} of ${positions.length}`);
      segmentNames.push(outputName);
      await ffmpeg.deleteFile(inputName).catch(() => undefined);
      cleanupNames.delete(inputName);
    }

    checkAbort();
    const concatName = 'concat_list.txt';
    const baseName = 'motionkit_base.mp4';
    const concatText = segmentNames.map(name => `file '${name}'`).join('\n');
    await ffmpeg.writeFile(concatName, new TextEncoder().encode(concatText));
    cleanupNames.add(concatName); cleanupNames.add(baseName);
    await exec(['-f', 'concat', '-safe', '0', '-i', concatName, '-c', 'copy', '-movflags', '+faststart', baseName], [0.7, 0.76], 'mixing', 'Joining timeline clips');

    const totalDuration = getTimelineDuration(project.clips);
    const finalName = 'motionkit_final.mp4';
    cleanupNames.add(finalName);
    const inputArgs = ['-i', baseName];
    const filterParts: string[] = [];
    let videoLabel = '[0:v:0]';
    let audioLabel = '[0:a:0]';
    let inputIndex = 1;

    if (project.audio?.blob) {
      const audio = project.audio;
      const audioExt = extFromMime(audio.mime, 'mp3');
      const audioName = `music.${audioExt}`;
      await write(audioName, audio.blob);
      inputArgs.push('-i', audioName);
      cleanupNames.add(audioName);
      const delay = 0;
      const musicDuration = Math.max(0.05, Math.min(audio.trimEnd, audio.duration) - audio.trimStart);
      const musicFilters = [`atrim=start=${seconds(audio.trimStart)}:duration=${seconds(musicDuration)}`, 'asetpts=PTS-STARTPTS'];
      if (audio.fadeIn > 0) musicFilters.push(`afade=t=in:st=0:d=${seconds(audio.fadeIn)}`);
      if (audio.fadeOut > 0) musicFilters.push(`afade=t=out:st=${seconds(Math.max(0, musicDuration - audio.fadeOut))}:d=${seconds(audio.fadeOut)}`);
      musicFilters.push(`volume=${clamp(audio.volume, 0, 2).toFixed(3)}`, 'aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo');
      filterParts.push(`[${inputIndex}:a:0]${musicFilters.join(',')},adelay=${delay}|${delay}[music]`);
      filterParts.push(`${audioLabel}volume=1[originalAudio]`);
      filterParts.push('[originalAudio][music]amix=inputs=2:duration=first:dropout_transition=0[aout]');
      audioLabel = '[aout]';
      inputIndex++;
    }

    const visibleTextLayers = project.textLayers.filter(layer => layer.text.trim() && layer.end > layer.start && layer.start < totalDuration);
    for (let idx = 0; idx < visibleTextLayers.length; idx++) {
      const layer = visibleTextLayers[idx];
      const png = await titleOverlayBlob([layer], dimensions.width, dimensions.height);
      const fileName = `text_${idx}.png`;
      await write(fileName, png);
      inputArgs.push('-loop', '1', '-framerate', String(fps), '-i', fileName);
      cleanupNames.add(fileName);
      const nextLabel = `[vtext${idx}]`;
      const start = seconds(clamp(layer.start, 0, totalDuration));
      const end = seconds(clamp(layer.end, 0, totalDuration));
      filterParts.push(`${videoLabel}[${inputIndex}:v:0]overlay=0:0:format=auto:enable='between(t,${start},${end})'${idx === visibleTextLayers.length - 1 ? '[vout]' : nextLabel}`);
      videoLabel = nextLabel;
      inputIndex++;
    }

    const mapVideo = visibleTextLayers.length ? '[vout]' : '0:v:0';
    const mapAudio = project.audio ? audioLabel : '0:a:0';
    const finalArgs = [...inputArgs];
    if (filterParts.length) finalArgs.push('-filter_complex', filterParts.join(';'));
    finalArgs.push('-map', mapVideo, '-map', mapAudio, '-t', seconds(totalDuration), '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(q), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', finalName);
    await exec(finalArgs, [0.78, 0.96], 'mixing', 'Mixing audio and rendering text overlays');

    progress({ progress: 0.97, message: 'Verifying the exported MP4…', phase: 'verifying' });
    const outputData = await ffmpeg.readFile(finalName);
    if (typeof outputData === 'string') throw new Error('FFmpeg returned text instead of a video file.');
    const blob = new Blob([outputData.slice().buffer], { type: 'video/mp4' });
    const metadata = await readVideoMetadata(blob);
    const tolerance = Math.max(0.75, 1 / fps * 4);
    if (!Number.isFinite(metadata.duration) || Math.abs(metadata.duration - totalDuration) > tolerance) {
      throw new Error(`The export duration did not verify. Expected ${totalDuration.toFixed(2)}s, received ${metadata.duration.toFixed(2)}s.`);
    }
    if (metadata.width !== dimensions.width || metadata.height !== dimensions.height) {
      throw new Error(`The export dimensions did not verify. Expected ${dimensions.width}×${dimensions.height}, received ${metadata.width}×${metadata.height}.`);
    }
    progress({ progress: 1, message: 'Export verified.', phase: 'done' });
    return { blob, fileName: `${project.title.replace(/[^a-z0-9-_]+/gi, '-').slice(0, 50) || 'motion-kit'}-export.mp4`, duration: metadata.duration, width: metadata.width, height: metadata.height, fps, size: blob.size };
  } finally {
    for (const name of cleanupNames) await ffmpeg.deleteFile(name).catch(() => undefined);
    activeAbort = null;
  }
}
