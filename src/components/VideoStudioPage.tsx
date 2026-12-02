import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, AudioLines, Check, ChevronLeft, ChevronRight,
  Crop, Download, Film, Filter, Gauge, LoaderCircle, Music2, Pause, Play,
  Plus, RotateCcw, Scissors, SlidersHorizontal, Trash2, Type,
  Volume2, VolumeX, X, Zap,
} from 'lucide-react';
import type { AudioTrack, TextLayer, VideoClip, VideoFilter, VideoProject, VideoProjectSummary, VideoRatio } from '../video/model';
import {
  advancePlaybackTime, aspectDimensions, clamp, createDefaultVideoProject, createId,
  findClipAtTime, formatTime, getClipPositions, getTimelineDuration, moveClip, normalizeVideoProject,
  splitClipAt, timelineToSourceTime,
} from '../video/model';
import { VideoProjectStore } from '../video/store';
import { cancelVideoRender, renderVideoProject, type EngineProgress } from '../video/ffmpeg-engine';
import './video-studio.css';

type Tool = 'clip' | 'speed' | 'crop' | 'filter' | 'text' | 'audio' | 'color';
type Props = { projectId: string | null; onExit: () => void; onSaved: (summary: VideoProjectSummary) => void };

const FILTERS: { id: VideoFilter; label: string; css: string }[] = [
  { id: 'none', label: 'Original', css: 'none' },
  { id: 'cinematic', label: 'Cinematic', css: 'contrast(1.12) saturate(.88) brightness(.96)' },
  { id: 'film', label: 'Film', css: 'contrast(.96) saturate(.76) brightness(1.03)' },
  { id: 'mono', label: 'Mono', css: 'grayscale(1) contrast(1.04)' },
  { id: 'warm', label: 'Warm', css: 'sepia(.15) saturate(1.1)' },
  { id: 'cool', label: 'Cool', css: 'saturate(.92) hue-rotate(8deg)' },
  { id: 'fade', label: 'Fade', css: 'brightness(1.06) contrast(.88) saturate(.72)' },
  { id: 'vivid', label: 'Vivid', css: 'contrast(1.16) saturate(1.28)' },
];
const TOOLS: { id: Tool; label: string; icon: typeof Film }[] = [
  { id: 'clip', label: 'Clip', icon: Film }, { id: 'speed', label: 'Speed', icon: Gauge },
  { id: 'crop', label: 'Canvas', icon: Crop }, { id: 'filter', label: 'Filter', icon: Filter },
  { id: 'text', label: 'Text', icon: Type }, { id: 'audio', label: 'Audio', icon: Music2 },
  { id: 'color', label: 'Adjust', icon: SlidersHorizontal },
];

function makeObjectUrl(blob: Blob, pool: Set<string>) {
  const url = URL.createObjectURL(blob);
  pool.add(url);
  return url;
}

function loadVideoInfo(file: File, pool: Set<string>): Promise<{ duration: number; width: number; height: number; thumbnail: string; src: string }> {
  return new Promise((resolve, reject) => {
    const src = makeObjectUrl(file, pool);
    const video = document.createElement('video');
    video.preload = 'metadata'; video.muted = true; video.playsInline = true;
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error(`Could not read ${file.name}. The video format may not be supported by this browser.`)); }, 20000);
    const cleanup = () => { window.clearTimeout(timeout); video.removeAttribute('src'); video.load(); };
    video.onerror = () => { cleanup(); reject(new Error(`Could not open ${file.name}. Try MP4 (H.264) or WebM.`)); };
    video.onloadedmetadata = () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) { cleanup(); reject(new Error(`Invalid video metadata in ${file.name}.`)); return; }
      const duration = video.duration, width = video.videoWidth, height = video.videoHeight;
      const capture = () => {
        let thumbnail = '';
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 360 / Math.max(width, height));
          canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
          const context = canvas.getContext('2d');
          if (context) { context.drawImage(video, 0, 0, canvas.width, canvas.height); thumbnail = canvas.toDataURL('image/jpeg', .72); }
        } catch { /* thumbnail is optional; the source video remains usable */ }
        cleanup(); resolve({ duration, width, height, thumbnail, src });
      };
      video.onseeked = capture;
      try { video.currentTime = Math.min(.35, duration * .1); } catch { capture(); }
    };
    video.src = src;
  });
}

async function loadImageInfo(file: File, pool: Set<string>) {
  const src = makeObjectUrl(file, pool);
  const image = new Image(); image.src = src;
  try { await image.decode(); } catch { throw new Error(`Could not decode image ${file.name}.`); }
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 360 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable for image thumbnails.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { src, width: image.naturalWidth, height: image.naturalHeight, thumbnail: canvas.toDataURL('image/jpeg', .78) };
}

async function loadAudioInfo(file: File, pool: Set<string>): Promise<AudioTrack> {
  const src = makeObjectUrl(file, pool);
  const audio = document.createElement('audio'); audio.preload = 'metadata'; audio.src = src;
  const duration = await new Promise<number>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error(`Could not read audio metadata for ${file.name}.`)), 15000);
    audio.onloadedmetadata = () => { window.clearTimeout(timeout); Number.isFinite(audio.duration) ? resolve(audio.duration) : reject(new Error('Audio duration is invalid.')); };
    audio.onerror = () => { window.clearTimeout(timeout); reject(new Error(`Could not open ${file.name}.`)); };
  });
  let waveform: number[] = [];
  if (file.size < 70 * 1024 * 1024 && duration < 240) {
    let context: AudioContext | null = null;
    try {
      context = new AudioContext();
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      const channel = buffer.getChannelData(0);
      const bins = 84;
      const stride = Math.max(1, Math.floor(channel.length / bins));
      waveform = Array.from({ length: bins }, (_, index) => {
        let peak = 0;
        const start = index * stride;
        for (let i = start; i < Math.min(channel.length, start + stride); i++) peak = Math.max(peak, Math.abs(channel[i]));
        return Math.max(.08, peak);
      });
    } catch { waveform = []; }
    finally { await context?.close().catch(() => undefined); }
  }
  return { id: createId(), name: file.name, mime: file.type || 'audio/mpeg', blob: file, src, duration, trimStart: 0, trimEnd: duration, volume: .8, fadeIn: 0, fadeOut: 0, waveform };
}

function styleFilter(clip: VideoClip): string {
  const preset = FILTERS.find(item => item.id === clip.filter)?.css;
  const base = preset && preset !== 'none' ? preset : '';
  const custom = `brightness(${clamp(1 + clip.brightness, .4, 1.8)}) contrast(${clamp(clip.contrast, .5, 2)}) saturate(${clamp(clip.saturation, 0, 2)})`;
  return `${base} ${custom}`.trim();
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function VideoStudioPage({ projectId, onExit, onSaved }: Props) {
  const [project, setProject] = useState<VideoProject>(() => createDefaultVideoProject(projectId || createId()));
  const [ready, setReady] = useState(false);
  const [activeTool, setActiveTool] = useState<Tool>('clip');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [saveStatus, setSaveStatus] = useState('Saved locally');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<EngineProgress>({ progress: 0, message: '', phase: 'loading' });
  const [quality, setQuality] = useState<'draft' | 'balanced' | 'high'>('balanced');
  const [textDraft, setTextDraft] = useState('Your title');
  const [textLayerId, setTextLayerId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const saveTimerRef = useRef<number | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const exportAbortRef = useRef<AbortController | null>(null);
  const projectRef = useRef(project);

  useEffect(() => { projectRef.current = project; }, [project]);
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        if (projectId) {
          const saved = await VideoProjectStore.get(projectId);
          if (saved && active) {
            const hydrated = normalizeVideoProject({ ...saved,
              clips: saved.clips.map(clip => ({ ...clip, src: makeObjectUrl(clip.blob, objectUrlsRef.current) })),
              audio: saved.audio ? { ...saved.audio, src: makeObjectUrl(saved.audio.blob, objectUrlsRef.current) } : null,
            });
            setProject(hydrated); setSelectedClipId(hydrated.clips[0]?.id || null);
          }
        }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Could not open this video project.'); }
      finally { if (active) setReady(true); }
    };
    void hydrate();
    return () => { active = false; };
  }, [projectId]);

  useEffect(() => () => {
    for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    cancelVideoRender();
  }, []);

  const positions = useMemo(() => getClipPositions(project.clips), [project.clips]);
  const duration = useMemo(() => getTimelineDuration(project.clips), [project.clips]);
  const activePosition = useMemo(() => findClipAtTime(project.clips, currentTime), [project.clips, currentTime]);
  useEffect(() => { setCurrentTime(value => clamp(value, 0, duration)); }, [duration]);
  const activeClip = activePosition?.clip || null;
  const selectedClip = project.clips.find(clip => clip.id === selectedClipId) || activeClip;
  const activeTextLayers = project.textLayers.filter(layer => currentTime >= layer.start && currentTime <= layer.end);
  const ratioValue = project.ratio === 'free' ? '9 / 16' : project.ratio.replace(':', ' / ');

  const updateProject = useCallback((patch: Partial<VideoProject> | ((current: VideoProject) => VideoProject)) => {
    setProject(current => typeof patch === 'function' ? patch(current) : { ...current, ...patch, updatedAt: Date.now() });
  }, []);

  const saveNow = useCallback(async () => {
    if (!ready) return;
    const current = { ...projectRef.current, updatedAt: Date.now() };
    setSaveStatus('Saving…');
    const task = saveQueueRef.current.catch(() => undefined).then(async () => {
      await VideoProjectStore.put(current);
      setSaveStatus('Saved locally');
      onSaved({ id: current.id, title: current.title, updatedAt: current.updatedAt, clipCount: current.clips.length, duration: getTimelineDuration(current.clips), thumbnail: current.clips[0]?.thumbnail });
    }).catch(cause => {
      const message = cause instanceof DOMException && cause.name === 'QuotaExceededError'
        ? 'Device storage is full. Remove media or export your project.'
        : cause instanceof Error ? cause.message : 'Could not save the project.';
      setSaveStatus('Save failed'); setError(message);
      throw cause;
    });
    saveQueueRef.current = task.then(() => undefined, () => undefined);
    await task.catch(() => undefined);
  }, [ready, onSaved]);

  useEffect(() => {
    if (!ready) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    setSaveStatus('Unsaved changes');
    saveTimerRef.current = window.setTimeout(() => { void saveNow(); }, 900);
    return () => { if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current); };
  }, [project, ready, saveNow]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const selected = Array.from(files);
    if (!selected.length) return;
    setError(''); setNotice(`Importing ${selected.length} item${selected.length === 1 ? '' : 's'}…`);
    const nextClips: VideoClip[] = [];
    for (const file of selected) {
      const perFileLimit = window.innerWidth < 700 ? 120 * 1024 * 1024 : 350 * 1024 * 1024;
      if (file.size > perFileLimit) { setError(`${file.name} is larger than the ${Math.round(perFileLimit / 1048576)} MB per-file limit for this device. Compress it before importing.`); continue; }
      try {
        if (file.type.startsWith('video/')) {
          const info = await loadVideoInfo(file, objectUrlsRef.current);
          nextClips.push({ id: createId(), kind: 'video', name: file.name, mime: file.type || 'video/mp4', blob: file, ...info,
            trimStart: 0, trimEnd: info.duration, speed: 1, volume: 1, muted: false, filter: 'none', brightness: 0, contrast: 1, saturation: 1,
            fit: projectRef.current.fit, positionX: .5, positionY: .5, zoom: 1 });
        } else if (file.type.startsWith('image/')) {
          const info = await loadImageInfo(file, objectUrlsRef.current);
          nextClips.push({ id: createId(), kind: 'image', name: file.name, mime: file.type || 'image/jpeg', blob: file,
            src: info.src, duration: 4, width: info.width, height: info.height, thumbnail: info.thumbnail,
            trimStart: 0, trimEnd: 4, speed: 1, volume: 0, muted: true, filter: 'none', brightness: 0, contrast: 1, saturation: 1,
            fit: projectRef.current.fit, positionX: .5, positionY: .5, zoom: 1 });
        } else if (file.type.startsWith('audio/')) {
          const audio = await loadAudioInfo(file, objectUrlsRef.current);
          updateProject(current => ({ ...current, audio }));
          setNotice(`Added audio: ${file.name}`);
        } else setError(`${file.name} is not a supported video, image or audio file.`);
      } catch (cause) { setError(cause instanceof Error ? cause.message : `Could not import ${file.name}.`); }
    }
    if (nextClips.length) {
      updateProject(current => ({ ...current, clips: [...current.clips, ...nextClips] }));
      setSelectedClipId(nextClips[0].id); setCurrentTime(getTimelineDuration(projectRef.current.clips));
      setNotice(`${nextClips.length} media item${nextClips.length === 1 ? '' : 's'} added.`);
    } else setNotice('');
  }, [updateProject]);

  const addTextLayer = () => {
    const id = createId();
    const start = clamp(currentTime, 0, Math.max(0, duration - .1));
    const layer: TextLayer = { id, text: textDraft.trim() || 'Your title', start, end: Math.min(duration || 3, start + 3), color: '#ffffff', fontSize: 56,
      fontFamily: 'Arial', weight: 700, italic: false, align: 'center', x: .5, y: .78, stroke: '#000000', strokeWidth: 0, shadow: true };
    updateProject(current => ({ ...current, textLayers: [...current.textLayers, layer] }));
    setTextLayerId(id); setNotice('Text layer added.');
  };

  const patchClip = (patch: Partial<VideoClip>) => {
    if (!selectedClip) return;
    updateProject(current => ({ ...current, clips: current.clips.map(clip => clip.id === selectedClip.id ? { ...clip, ...patch } : clip) }));
  };
  const patchText = (patch: Partial<TextLayer>) => {
    if (!textLayerId) return;
    updateProject(current => ({ ...current, textLayers: current.textLayers.map(layer => layer.id === textLayerId ? { ...layer, ...patch } : layer) }));
  };

  const splitSelected = () => {
    if (!activePosition) return setError('Select a clip and move the playhead inside it to split.');
    const halves = splitClipAt(activePosition.clip, currentTime - activePosition.start);
    if (!halves) return setError('Move the playhead away from the clip edges before splitting.');
    updateProject(current => ({ ...current, clips: [...current.clips.slice(0, activePosition.index), ...halves, ...current.clips.slice(activePosition.index + 1)] }));
    setSelectedClipId(halves[1].id); setNotice('Clip split at the playhead.');
  };

  const removeSelected = () => {
    if (!selectedClip) return;
    const index = project.clips.findIndex(item => item.id === selectedClip.id);
    const next = project.clips.filter(item => item.id !== selectedClip.id);
    updateProject(current => ({ ...current, clips: next }));
    setSelectedClipId(next[Math.min(index, next.length - 1)]?.id || null);
    const nextDuration = getTimelineDuration(next);
    setCurrentTime(value => clamp(value, 0, nextDuration));
    setPlaying(false);
  };

  const moveSelected = (delta: -1 | 1) => {
    if (!selectedClip) return;
    const index = project.clips.findIndex(item => item.id === selectedClip.id);
    const nextIndex = clamp(index + delta, 0, project.clips.length - 1);
    if (nextIndex === index) return;
    updateProject(current => ({ ...current, clips: moveClip(current.clips, index, nextIndex) }));
    setNotice('Clip order updated.');
  };

  const seek = (time: number) => { setPlaying(false); setCurrentTime(clamp(time, 0, duration)); };
  const goNext = () => {
    if (!activePosition) return;
    const next = positions[activePosition.index + 1];
    if (next) { setSelectedClipId(next.clip.id); seek(next.start); }
  };
  const goPrevious = () => {
    if (!activePosition) return;
    const previous = positions[Math.max(0, activePosition.index - 1)];
    setSelectedClipId(previous.clip.id); seek(previous.start);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeClip || activeClip.kind !== 'video') { video?.pause(); return; }
    video.playbackRate = activeClip.speed;
    video.volume = activeClip.muted ? 0 : clamp(activeClip.volume, 0, 1);
    if (playing && video.paused) void video.play().catch(() => setPlaying(false));
    if (!playing && !video.paused) video.pause();
  }, [activeClip?.id, activeClip?.src, activeClip?.speed, activeClip?.volume, activeClip?.muted, playing]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || playing || !activePosition || activePosition.clip.kind !== 'video' || video.readyState < 1) return;
    const target = timelineToSourceTime(activePosition, currentTime);
    if (Math.abs(video.currentTime - target) > .04) {
      try { video.currentTime = target; } catch { /* wait for a seekable range */ }
    }
  }, [currentTime, activePosition?.clip.id, playing]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !project.audio) { audio?.pause(); return; }
    audio.volume = clamp(project.audio.volume, 0, 1);
    if (playing && audio.paused) {
      const target = clamp(project.audio.trimStart + currentTime, project.audio.trimStart, project.audio.trimEnd);
      if (Math.abs(audio.currentTime - target) > .2) audio.currentTime = target;
      void audio.play().catch(() => setNotice('Audio preview is unavailable.'));
    } else if (!playing && !audio.paused) audio.pause();
  }, [playing, project.audio?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !playing || !project.audio) return;
    const target = clamp(project.audio.trimStart + currentTime, project.audio.trimStart, project.audio.trimEnd);
    if (Math.abs(audio.currentTime - target) > .45) audio.currentTime = target;
  }, [currentTime, playing, project.audio]);

  useEffect(() => {
    if (!playing || activeClip?.kind !== 'image') return;
    let frame = 0;
    let previous = performance.now();
    let timelineTime = currentTime;
    const tick = (now: number) => {
      const delta = Math.min(.08, (now - previous) / 1000);
      previous = now;
      timelineTime = advancePlaybackTime(timelineTime, delta, activeClip.speed, duration);
      setCurrentTime(timelineTime);
      if (timelineTime >= duration) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, activeClip?.id, activeClip?.kind, activeClip?.speed, duration]);

  const handleVideoTime = () => {
    if (!activePosition || !videoRef.current) return;
    const video = videoRef.current;
    const sourceTime = video.currentTime;
    const nextGlobal = activePosition.start + (sourceTime - activePosition.clip.trimStart) / activePosition.clip.speed;
    if (sourceTime >= activePosition.clip.trimEnd - .04) {
      const next = positions[activePosition.index + 1];
      if (next) { setSelectedClipId(next.clip.id); setCurrentTime(next.start); }
      else { setCurrentTime(duration); setPlaying(false); }
    } else setCurrentTime(clamp(nextGlobal, activePosition.start, activePosition.end));
  };

  const togglePlayback = () => {
    if (playing) {
      videoRef.current?.pause();
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    const resumeTime = currentTime >= duration - .02 ? 0 : currentTime;
    if (resumeTime !== currentTime) setCurrentTime(0);
    const position = findClipAtTime(projectRef.current.clips, resumeTime);
    const video = videoRef.current;
    if (position?.clip.kind === 'video' && video && video.src === position.clip.src) {
      try { video.currentTime = timelineToSourceTime(position, resumeTime); } catch { /* metadata may still be loading */ }
      video.playbackRate = position.clip.speed;
      void video.play().catch(() => setNotice('Video playback is unavailable in this browser.'));
    }
    const audio = audioRef.current;
    const music = projectRef.current.audio;
    if (audio && music) {
      audio.currentTime = clamp(music.trimStart + resumeTime, music.trimStart, music.trimEnd);
      void audio.play().catch(() => setNotice('Audio preview is unavailable.'));
    }
    setPlaying(true);
  };

  const exportNow = async () => {
    setError(''); setExporting(true);
    const controller = new AbortController(); exportAbortRef.current = controller;
    try {
      const result = await renderVideoProject({ project, quality, signal: controller.signal, onProgress: setExportProgress });
      download(result.blob, result.fileName);
      setNotice(`Export verified · ${result.width}×${result.height} · ${result.duration.toFixed(2)}s · ${(result.size / 1048576).toFixed(1)} MB`);
      setExportOpen(false);
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : 'Video export failed.');
    } finally { setExporting(false); exportAbortRef.current = null; }
  };

  const handleExit = async () => { setPlaying(false); await saveNow(); onExit(); };
  const setRatio = (ratio: VideoRatio) => updateProject(current => ({ ...current, ratio }));

  const handleClipPick = (clip: VideoClip) => {
    setSelectedClipId(clip.id);
    const pos = positions.find(item => item.clip.id === clip.id);
    if (pos) seek(pos.start + Math.min(.15, pos.timelineDuration * .15));
    setActiveTool('clip');
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || target.matches('input, textarea, select, button, a, [contenteditable="true"]'))) return;
      if (event.code === 'Space') { event.preventDefault(); setPlaying(value => !value); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') { event.preventDefault(); if (projectRef.current.clips.length) setExportOpen(true); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void saveNow(); }
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        setPlaying(false);
        const step = event.shiftKey ? .1 : 1;
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        setCurrentTime(value => clamp(value + direction * step, 0, getTimelineDuration(projectRef.current.clips)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveNow]);

  const timelineScale = 56;
  const timelineWidth = Math.max(340, duration * timelineScale + 100);

  return (
    <div className="video-studio" dir="ltr">
      <header className="vs-topbar">
        <button className="vs-top-icon" type="button" onClick={() => void handleExit()} aria-label="Back to Motion Kit"><ArrowLeft size={21} /></button>
        <div className="vs-title-wrap">
          <input aria-label="Project title" value={project.title} maxLength={100} onChange={event => updateProject({ title: event.target.value })} />
          <span className={`vs-save-state ${saveStatus === 'Saved locally' ? 'is-saved' : ''}`}>{saveStatus}</span>
        </div>
        <button className="vs-export-button" type="button" onClick={() => setExportOpen(true)} disabled={!project.clips.length}><Download size={16} /><span>Export</span></button>
      </header>

      <main className="vs-main">
        <section className="vs-preview-section">
          <div className="vs-preview-frame" style={{ aspectRatio: ratioValue, background: project.background }}>
            {activeClip ? activeClip.kind === 'video' ? (
              <video ref={videoRef} className="vs-preview-media" src={activeClip.src} playsInline preload="metadata" onLoadedMetadata={event => { const video = event.currentTarget; const position = findClipAtTime(projectRef.current.clips, currentTime); const sourceTime = position?.clip.id === activeClip.id ? timelineToSourceTime(position, currentTime) : activeClip.trimStart; try { video.currentTime = sourceTime; } catch { /* wait until the media seekable range is ready */ } video.playbackRate = activeClip.speed; }} onTimeUpdate={handleVideoTime} style={{ objectFit: activeClip.fit, objectPosition: `${activeClip.positionX * 100}% ${activeClip.positionY * 100}%`, transform: `scale(${activeClip.zoom})`, filter: styleFilter(activeClip) }} />
            ) : (
              <img className="vs-preview-media" src={activeClip.src} alt="Selected still" style={{ objectFit: activeClip.fit, objectPosition: `${activeClip.positionX * 100}% ${activeClip.positionY * 100}%`, transform: `scale(${activeClip.zoom})`, filter: styleFilter(activeClip) }} />
            ) : <div className="vs-preview-empty"><Film size={34} /><strong>Your video starts here</strong><span>Add video clips or photos to begin editing.</span><button type="button" onClick={() => fileInputRef.current?.click()}><Plus size={17} /> Add media</button></div>}
            {activeTextLayers.map(layer => (
              <div key={layer.id} className="vs-preview-text" style={{ left: `${layer.x * 100}%`, top: `${layer.y * 100}%`, color: layer.color, fontSize: `clamp(16px, ${layer.fontSize / 5}vw, 64px)`, fontWeight: layer.weight, fontStyle: layer.italic ? 'italic' : 'normal', textAlign: layer.align, textShadow: layer.shadow ? '0 2px 12px rgba(0,0,0,.8)' : 'none', WebkitTextStroke: `${layer.strokeWidth / 2}px ${layer.stroke}` }}>{layer.text}</div>
            ))}
            <div className="vs-preview-vignette" />
            <div className="vs-preview-topline"><span>{activeClip ? activeClip.name : 'Preview'}</span><span>{project.ratio}</span></div>
            <div className="vs-preview-controls">
              <span>{formatTime(currentTime)} <i>/</i> {formatTime(duration)}</span>
              <button type="button" onClick={togglePlayback} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}</button>
              <button type="button" onClick={() => { setPlaying(false); setCurrentTime(0); }} aria-label="Return to start"><RotateCcw size={17} /></button>
            </div>
          </div>
        </section>

        <section className="vs-timeline-section">
          <div className="vs-timeline-heading"><strong>Timeline</strong><span>{project.clips.length} clips · {formatTime(duration)}</span></div>
          <div className="vs-timeline-scroll" onPointerDown={event => {
            if ((event.target as HTMLElement).closest('button')) return;
            const element = event.currentTarget;
            element.setPointerCapture(event.pointerId);
            const bounds = element.getBoundingClientRect();
            const x = event.clientX - bounds.left + element.scrollLeft - 76;
            seek(clamp(x / timelineScale, 0, duration));
          }} onPointerMove={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId) || event.buttons === 0) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = event.clientX - bounds.left + event.currentTarget.scrollLeft - 76;
            seek(clamp(x / timelineScale, 0, duration));
          }} onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}>
            <div className="vs-timeline-inner" style={{ width: `${Math.max(420, timelineWidth + 76)}px` }}>
              <div className="vs-timeline-ruler" style={{ marginLeft: 76 }}>
                {Array.from({ length: Math.ceil(duration / 2) + 1 }, (_, index) => index * 2).filter(value => value <= duration + .01).map(value => <span key={value} style={{ left: `${value * timelineScale}px` }}>{formatTime(value).slice(3, 7)}</span>)}
              </div>
              <div className="vs-track-row">
                <div className="vs-track-label"><Film size={13} /><span>Video</span></div>
                <div className="vs-track-content">
                  {positions.map(position => (
                    <button type="button" key={position.clip.id} className={`vs-video-block ${selectedClipId === position.clip.id ? 'selected' : ''}`} style={{ width: `${Math.max(54, position.timelineDuration * timelineScale)}px` }} onClick={() => handleClipPick(position.clip)} title={position.clip.name}>
                      {position.clip.thumbnail ? <img src={position.clip.thumbnail} alt="" /> : <Film size={18} />}
                      <span>{position.clip.kind === 'image' ? 'PHOTO' : position.index + 1}</span>
                    </button>
                  ))}
                  <button className="vs-track-add" type="button" onClick={() => fileInputRef.current?.click()} aria-label="Add media"><Plus size={19} /></button>
                </div>
              </div>
              <div className="vs-track-row">
                <div className="vs-track-label"><AudioLines size={13} /><span>Audio</span></div>
                <div className="vs-track-content">
                  {project.audio ? <button type="button" className="vs-audio-block" style={{ width: `${Math.max(85, Math.min(duration, project.audio.trimEnd - project.audio.trimStart) * timelineScale)}px` }} onClick={() => setActiveTool('audio')}>
                    <div className="vs-waveform">{project.audio.waveform.length ? project.audio.waveform.map((peak, index) => <i key={index} style={{ height: `${Math.max(8, peak * 72)}%` }} />) : <span>{project.audio.name}</span>}</div><b>{project.audio.name}</b>
                  </button> : <button type="button" className="vs-audio-empty" onClick={() => audioInputRef.current?.click()}><Plus size={13} /> Add music</button>}
                </div>
              </div>
              <div className="vs-track-row">
                <div className="vs-track-label"><Type size={13} /><span>Text</span></div>
                <div className="vs-track-content">
                  {project.textLayers.map(layer => <button type="button"
                    key={layer.id} className="vs-text-block" style={{ marginLeft: `${layer.start * timelineScale}px`, width: `${Math.max(38, (layer.end - layer.start) * timelineScale)}px` }} onClick={() => { setTextLayerId(layer.id); setActiveTool('text'); seek(layer.start); }}>{layer.text}</button>)}
                  <button className="vs-track-add" type="button" onClick={() => { setActiveTool('text'); addTextLayer(); }} aria-label="Add text"><Plus size={18} /></button>
                </div>
              </div>
              <div className="vs-playhead" style={{ left: `${76 + currentTime * timelineScale}px` }}><i /></div>
            </div>
          </div>
          <div className="vs-timeline-footer">
            <button type="button" onClick={() => seek(0)}>Start</button>
            <span>{formatTime(currentTime)}</span>
            <input type="range" min="0" max={Math.max(.05, duration)} step=".01" value={clamp(currentTime, 0, Math.max(.05, duration))} onChange={event => seek(Number(event.target.value))} aria-label="Timeline position" />
            <span>{formatTime(duration)}</span>
          </div>
        </section>

        <nav className="vs-toolbar" aria-label="Editing tools">
          {TOOLS.map(({ id, label, icon: Icon }) => <button key={id} type="button" className={activeTool === id ? 'active' : ''} onClick={() => setActiveTool(id)}><Icon size={20} /><span>{label}</span></button>)}
        </nav>

        <section className="vs-inspector">
          <div className="vs-inspector-heading"><strong>{TOOLS.find(item => item.id === activeTool)?.label}</strong><span>{selectedClip?.name || 'Project settings'}</span></div>
          {activeTool === 'clip' && <div className="vs-tool-content">
            {!selectedClip ? <p className="vs-empty-note">Select a clip on the timeline to edit it.</p> : <>
              <div className="vs-action-row">
                <button type="button" onClick={splitSelected} disabled={!activePosition}><Scissors size={16} /> Split</button>
                <button type="button" onClick={() => moveSelected(-1)} disabled={project.clips.findIndex(item => item.id === selectedClip.id) <= 0}><ChevronLeft size={16} /> Move left</button>
                <button type="button" onClick={() => moveSelected(1)} disabled={project.clips.findIndex(item => item.id === selectedClip.id) >= project.clips.length - 1}><ChevronRight size={16} /> Move right</button>
                <button type="button" className="danger" onClick={removeSelected}><Trash2 size={16} /> Delete</button>
              </div>
              <label className="vs-field"><span>Trim in <b>{formatTime(selectedClip.trimStart)}</b></span><input type="range" min="0" max={Math.max(.05, selectedClip.trimEnd - .05)} step=".01" value={selectedClip.trimStart} onChange={event => patchClip({ trimStart: Math.min(Number(event.target.value), selectedClip.trimEnd - .05) })} /></label>
              <label className="vs-field"><span>Trim out <b>{formatTime(selectedClip.trimEnd)}</b></span><input type="range" min={selectedClip.trimStart + .05} max={selectedClip.duration} step=".01" value={selectedClip.trimEnd} onChange={event => patchClip({ trimEnd: Math.max(Number(event.target.value), selectedClip.trimStart + .05) })} /></label>
              <label className="vs-field"><span>Clip volume <b>{Math.round(selectedClip.volume * 100)}%</b></span><input type="range" min="0" max="2" step=".01" value={selectedClip.volume} onChange={event => patchClip({ volume: Number(event.target.value), muted: Number(event.target.value) === 0 })} /></label>
              <button type="button" className={`vs-wide-toggle ${selectedClip.muted ? 'active' : ''}`} onClick={() => patchClip({ muted: !selectedClip.muted })}>{selectedClip.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}{selectedClip.muted ? 'Clip audio muted' : 'Clip audio enabled'}</button>
            </>}
          </div>}

          {activeTool === 'speed' && <div className="vs-tool-content">
            {!selectedClip ? <p className="vs-empty-note">Select a clip to change its speed.</p> : <>
              <div className="vs-speed-presets">{[.25, .5, .75, 1, 1.5, 2, 3, 4].map(rate => <button type="button" key={rate} className={selectedClip.speed === rate ? 'selected' : ''} onClick={() => patchClip({ speed: rate })}>{rate}×</button>)}</div>
              <label className="vs-field"><span>Playback speed <b>{selectedClip.speed.toFixed(2)}×</b></span><input type="range" min=".25" max="4" step=".05" value={selectedClip.speed} onChange={event => patchClip({ speed: Number(event.target.value) })} /></label>
              <p className="vs-hint">Audio pitch is preserved with FFmpeg's atempo filter where supported.</p>
            </>}
          </div>}

          {activeTool === 'crop' && <div className="vs-tool-content">
            <div className="vs-ratio-grid">{(['9:16', '4:5', '1:1', '16:9', '3:4', 'free'] as VideoRatio[]).map(ratio => <button type="button" key={ratio} className={project.ratio === ratio ? 'selected' : ''} onClick={() => setRatio(ratio)}><span className={`vs-ratio-icon ratio-${ratio.replace(':', '-')}`} /><b>{ratio === 'free' ? 'Free' : ratio}</b></button>)}</div>
            <div className="vs-segmented"><button type="button" className={project.fit === 'cover' ? 'active' : ''} onClick={() => { updateProject({ fit: 'cover' }); if (selectedClip) patchClip({ fit: 'cover' }); }}>Crop / Fill</button><button type="button" className={project.fit === 'contain' ? 'active' : ''} onClick={() => { updateProject({ fit: 'contain' }); if (selectedClip) patchClip({ fit: 'contain' }); }}>Fit</button></div>
            {selectedClip && <>
              <label className="vs-field"><span>Zoom <b>{selectedClip.zoom.toFixed(2)}×</b></span><input type="range" min="1" max="3" step=".01" value={selectedClip.zoom} onChange={event => patchClip({ zoom: Number(event.target.value) })} /></label>
              <label className="vs-field"><span>Horizontal position <b>{Math.round(selectedClip.positionX * 100)}%</b></span><input type="range" min="0" max="1" step=".01" value={selectedClip.positionX} onChange={event => patchClip({ positionX: Number(event.target.value) })} /></label>
              <label className="vs-field"><span>Vertical position <b>{Math.round(selectedClip.positionY * 100)}%</b></span><input type="range" min="0" max="1" step=".01" value={selectedClip.positionY} onChange={event => patchClip({ positionY: Number(event.target.value) })} /></label>
            </>}
            <label className="vs-field"><span>Canvas background</span><input type="color" value={project.background} onChange={event => updateProject({ background: event.target.value })} /></label>
          </div>}

          {activeTool === 'filter' && <div className="vs-tool-content">
            {!selectedClip ? <p className="vs-empty-note">Select a clip to apply a filter.</p> : <>
              <div className="vs-filter-grid">{FILTERS.map(filter => <button type="button" key={filter.id} className={selectedClip.filter === filter.id ? 'selected' : ''} onClick={() => patchClip({ filter: filter.id })}>
                <span className={`vs-filter-swatch filter-${filter.id}`}><img src={selectedClip.thumbnail} alt="" /></span><b>{filter.label}</b>
              </button>)}</div>
              <p className="vs-hint">Filters are rendered into the final MP4, not just shown in preview.</p>
            </>}
          </div>}

          {activeTool === 'text' && <div className="vs-tool-content">
            <div className="vs-add-text-row"><input value={textDraft} onChange={event => setTextDraft(event.target.value)} maxLength={120} placeholder="Type a title…" /><button type="button" onClick={addTextLayer}><Plus size={16} /> Add</button></div>
            {project.textLayers.length > 0 && <div className="vs-layer-list">{project.textLayers.map(layer => <button type="button" key={layer.id} className={textLayerId === layer.id ? 'selected' : ''} onClick={() => setTextLayerId(layer.id)}><Type size={14} /><span>{layer.text || 'Empty title'}</span><small>{formatTime(layer.start)}–{formatTime(layer.end)}</small><i onClick={event => { event.stopPropagation(); updateProject(current => ({ ...current, textLayers: current.textLayers.filter(item => item.id !== layer.id) })); if (textLayerId === layer.id) setTextLayerId(null); }}><X size={14} /></i></button>)}</div>}
            {textLayerId && project.textLayers.some(layer => layer.id === textLayerId) && (() => {
              const layer = project.textLayers.find(item => item.id === textLayerId)!;
              return <>
                <label className="vs-field"><span>Text</span><input type="text" value={layer.text} onChange={event => patchText({ text: event.target.value })} /></label>
                <div className="vs-two-fields"><label className="vs-field"><span>Color</span><input type="color" value={layer.color} onChange={event => patchText({ color: event.target.value })} /></label><label className="vs-field"><span>Font size <b>{layer.fontSize}</b></span><input type="range" min="16" max="140" value={layer.fontSize} onChange={event => patchText({ fontSize: Number(event.target.value) })} /></label></div>
                <label className="vs-field"><span>Start <b>{formatTime(layer.start)}</b></span><input type="range" min="0" max={Math.max(.05, duration - .05)} step=".05" value={layer.start} onChange={event => patchText({ start: Math.min(Number(event.target.value), layer.end - .05) })} /></label>
                <label className="vs-field"><span>End <b>{formatTime(layer.end)}</b></span><input type="range" min={Math.min(duration, layer.start + .05)} max={Math.max(layer.start + .05, duration)} step=".05" value={layer.end} onChange={event => patchText({ end: Math.max(Number(event.target.value), layer.start + .05) })} /></label>
                <div className="vs-two-fields"><label className="vs-field"><span>Horizontal <b>{Math.round(layer.x * 100)}%</b></span><input type="range" min="0" max="1" step=".01" value={layer.x} onChange={event => patchText({ x: Number(event.target.value) })} /></label><label className="vs-field"><span>Vertical <b>{Math.round(layer.y * 100)}%</b></span><input type="range" min="0" max="1" step=".01" value={layer.y} onChange={event => patchText({ y: Number(event.target.value) })} /></label></div>
                <div className="vs-two-fields"><label className="vs-field"><span>Alignment</span><select value={layer.align} onChange={event => patchText({ align: event.target.value as TextLayer['align'] })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><label className="vs-field"><span>Font weight</span><select value={layer.weight} onChange={event => patchText({ weight: Number(event.target.value) })}><option value="400">Regular</option><option value="600">Semibold</option><option value="700">Bold</option><option value="800">Extra bold</option></select></label></div>
                <div className="vs-action-row"><button type="button" className={layer.italic ? 'selected' : ''} onClick={() => patchText({ italic: !layer.italic })}>Italic</button><button type="button" className={layer.shadow ? 'selected' : ''} onClick={() => patchText({ shadow: !layer.shadow })}>Shadow</button></div>
              </>;
            })()}
          </div>}

          {activeTool === 'audio' && <div className="vs-tool-content">
            {project.audio ? <>
              <div className="vs-audio-title"><Music2 size={17} /><span>{project.audio.name}</span><button type="button" className="danger-icon" onClick={() => updateProject({ audio: null })}><Trash2 size={16} /></button></div>
              <label className="vs-field"><span>Music volume <b>{Math.round(project.audio.volume * 100)}%</b></span><input type="range" min="0" max="1.5" step=".01" value={project.audio.volume} onChange={event => updateProject(current => ({ ...current, audio: current.audio ? { ...current.audio, volume: Number(event.target.value) } : null }))} /></label>
              <label className="vs-field"><span>Fade in <b>{project.audio.fadeIn.toFixed(1)}s</b></span><input type="range" min="0" max="8" step=".1" value={project.audio.fadeIn} onChange={event => updateProject(current => ({ ...current, audio: current.audio ? { ...current.audio, fadeIn: Number(event.target.value) } : null }))} /></label>
              <label className="vs-field"><span>Fade out <b>{project.audio.fadeOut.toFixed(1)}s</b></span><input type="range" min="0" max="8" step=".1" value={project.audio.fadeOut} onChange={event => updateProject(current => ({ ...current, audio: current.audio ? { ...current.audio, fadeOut: Number(event.target.value) } : null }))} /></label>
              <label className="vs-field"><span>Trim music end <b>{formatTime(project.audio.trimEnd)}</b></span><input type="range" min={Math.min(project.audio.duration, .05)} max={project.audio.duration} step=".1" value={project.audio.trimEnd} onChange={event => updateProject(current => ({ ...current, audio: current.audio ? { ...current.audio, trimEnd: Number(event.target.value) } : null }))} /></label>
            </> : <div className="vs-audio-empty-panel"><Music2 size={25} /><strong>Add a music track</strong><span>Import music or voice-over to mix it with your video.</span><button type="button" onClick={() => audioInputRef.current?.click()}><Plus size={16} /> Add audio</button></div>}
          </div>}

          {activeTool === 'color' && <div className="vs-tool-content">
            {!selectedClip ? <p className="vs-empty-note">Select a clip to adjust its image.</p> : <>
              <label className="vs-field"><span>Brightness <b>{Math.round(selectedClip.brightness * 100)}</b></span><input type="range" min="-.5" max=".5" step=".01" value={selectedClip.brightness} onChange={event => patchClip({ brightness: Number(event.target.value) })} /></label>
              <label className="vs-field"><span>Contrast <b>{selectedClip.contrast.toFixed(2)}</b></span><input type="range" min=".5" max="2" step=".01" value={selectedClip.contrast} onChange={event => patchClip({ contrast: Number(event.target.value) })} /></label>
              <label className="vs-field"><span>Saturation <b>{selectedClip.saturation.toFixed(2)}</b></span><input type="range" min="0" max="2" step=".01" value={selectedClip.saturation} onChange={event => patchClip({ saturation: Number(event.target.value) })} /></label>
              <button type="button" className="vs-wide-toggle" onClick={() => patchClip({ brightness: 0, contrast: 1, saturation: 1, filter: 'none' })}><RotateCcw size={15} /> Reset adjustments</button>
            </>}
          </div>}
        </section>
      </main>

      <input ref={fileInputRef} type="file" accept="video/*,image/*" multiple hidden onChange={event => { const files = event.currentTarget.files; if (files) void addFiles(files); event.currentTarget.value = ''; }} />
      <input ref={audioInputRef} type="file" accept="audio/*" hidden onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void addFiles([file]); event.currentTarget.value = ''; }} />
      {project.audio && <audio ref={audioRef} src={project.audio.src} preload="auto" onEnded={() => setNotice('The soundtrack has reached its end.')} />}

      {notice && <div className="vs-toast" role="status"><Check size={14} />{notice}<button type="button" onClick={() => setNotice('')}><X size={14} /></button></div>}
      {error && <div className="vs-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')}><X size={16} /></button></div>}

      {exportOpen && <div className="vs-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !exporting) setExportOpen(false); }}>
        <section className="vs-export-modal" role="dialog" aria-modal="true" aria-labelledby="vs-export-title">
          <div className="vs-modal-heading"><div><small>FINAL OUTPUT</small><h2 id="vs-export-title">Export video</h2></div><button type="button" onClick={() => exporting ? cancelVideoRender() : setExportOpen(false)} aria-label="Close export"><X size={19} /></button></div>
          <div className="vs-export-summary"><div><span>Duration</span><b>{formatTime(duration)}</b></div><div><span>Canvas</span><b>{aspectDimensions(project.ratio, project.width).width} × {aspectDimensions(project.ratio, project.width).height}</b></div><div><span>Frame rate</span><b>{project.fps} FPS</b></div></div>
          <label className="vs-field"><span>Resolution</span><select value={project.width} onChange={event => updateProject({ width: Number(event.target.value) })}><option value="480">480p · Faster</option><option value="720">720p · Recommended</option><option value="1080">1080p · High quality</option><option value="1440">1440p · Heavy</option></select></label>
          <label className="vs-field"><span>Frame rate</span><select value={project.fps} onChange={event => updateProject({ fps: Number(event.target.value) as VideoProject['fps'] })}><option value="24">24 FPS · Film</option><option value="25">25 FPS</option><option value="30">30 FPS · Recommended</option><option value="60">60 FPS · Smooth</option></select></label>
          <label className="vs-field"><span>Quality</span><select value={quality} onChange={event => setQuality(event.target.value as typeof quality)}><option value="draft">Draft · smaller, faster</option><option value="balanced">Balanced · recommended</option><option value="high">High · larger, slower</option></select></label>
          <div className="vs-engine-note"><Zap size={15} /><span>FFmpeg runs locally in your browser. The first export downloads the processing engine (~30 MB). Your media is not uploaded.</span></div>
          {exporting ? <div className="vs-export-progress"><div><LoaderCircle size={17} className="spin" /><span>{exportProgress.message || 'Preparing export…'}</span><b>{Math.round(exportProgress.progress * 100)}%</b></div><div className="vs-progress-track"><i style={{ width: `${Math.round(exportProgress.progress * 100)}%` }} /></div><button type="button" className="vs-cancel-export" onClick={() => { exportAbortRef.current?.abort(); cancelVideoRender(); }}>Cancel export</button></div> : <button type="button" className="vs-primary-action" onClick={() => void exportNow()} disabled={!project.clips.length}><Download size={17} /> Render MP4</button>}
        </section>
      </div>}
    </div>
  );
}
