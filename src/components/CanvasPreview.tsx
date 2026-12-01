import { useEffect, useRef } from 'react';
import { drawFrame, positionInTimeline, timelineDuration } from '../engine/renderer.js';
import type { PhotoAsset, ProjectSettings } from '../types';

interface Props {
  settings: ProjectSettings;
  photos: PhotoAsset[];
  backgroundImage: HTMLImageElement | null;
  backgroundDark: boolean;
  grainImage: HTMLImageElement | null;
  time: number;
  seekToken: number;
  playing: boolean;
  speed: number;
  looping: boolean;
  endHold: number;
  showGuides?: boolean;
  maxDpr?: number;
  maxFps?: number;
  onTime: (time: number) => void;
  onPlaybackEnd: () => void;
}

export function CanvasPreview({ settings, photos, backgroundImage, backgroundDark, grainImage, time, seekToken, playing, speed, looping, endHold, showGuides = false, maxDpr = 2, maxFps = 60, onTime, onPlaybackEnd }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const guideRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef(time);
  const onTimeRef = useRef(onTime);
  const onEndRef = useRef(onPlaybackEnd);
  const renderRef = useRef({ settings, photos, backgroundImage, backgroundDark, grainImage });

  useEffect(() => { onTimeRef.current = onTime; onEndRef.current = onPlaybackEnd; }, [onTime, onPlaybackEnd]);
  useEffect(() => {
    renderRef.current = { settings, photos, backgroundImage, backgroundDark, grainImage };
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const draw = () => {
      const box = host.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const [ratioW, ratioH] = renderRef.current.settings.ratio.split(':').map(Number);
      let width = Math.min(box.width, box.height * ratioW! / ratioH!);
      let height = width * ratioH! / ratioW!;
      const dpr = Math.min(Math.max(0.5, maxDpr), window.devicePixelRatio || 1);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      if (guideRef.current) { guideRef.current.style.width = `${width}px`; guideRef.current.style.height = `${height}px`; }
      const pixelWidth = Math.max(2, Math.round(width * dpr));
      const pixelHeight = Math.max(2, Math.round(height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth; canvas.height = pixelHeight;
      }
      const context = canvas.getContext('2d');
      if (!context) return;
      drawFrame(context, canvas.width, canvas.height, timeRef.current, {
        settings: renderRef.current.settings,
        photos: renderRef.current.photos,
        backgroundImage: renderRef.current.backgroundImage,
        backgroundDark: renderRef.current.backgroundDark,
        grainImage: renderRef.current.grainImage || undefined,
      });
    };
    let alive = true;
    const observer = new ResizeObserver(draw);
    observer.observe(host);
    draw();
    void document.fonts.ready.then(() => { if (alive) draw(); });
    return () => { alive = false; observer.disconnect(); };
  }, [settings, photos, backgroundImage, backgroundDark, grainImage, maxDpr]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const guides = guideRef.current;
    if (canvas && guides) {
      guides.style.width = canvas.style.width || `${canvas.clientWidth}px`;
      guides.style.height = canvas.style.height || `${canvas.clientHeight}px`;
    }
  }, [showGuides, settings.ratio]);

  useEffect(() => {
    timeRef.current = time;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (context && canvas.width && canvas.height) {
      drawFrame(context, canvas.width, canvas.height, time, {
        settings, photos, backgroundImage, backgroundDark, grainImage: grainImage || undefined,
      });
    }
  }, [time, settings, photos, backgroundImage, backgroundDark, grainImage]);

  useEffect(() => {
    timeRef.current = time;
  // seekToken changes only on direct timeline scrubbing; periodic clock updates do not restart playback.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekToken]);

  useEffect(() => {
    if (!playing) return;
    const startTime = timeRef.current;
    const startAt = performance.now();
    let frameId = 0;
    let lastNotified = 0;
    let lastDrawnAt = 0;
    const frameInterval = 1000 / Math.max(1, Math.min(60, maxFps));
    let alive = true;
    const tick = (now: number) => {
      if (!alive) return;
      let nextTime = startTime + ((now - startAt) / 1000) * speed;
      const count = Math.max(1, photos.length);
      const totalDuration = timelineDuration(count, endHold);
      if (looping) nextTime = positionInTimeline(nextTime, count, endHold);
      else if (nextTime >= totalDuration) {
        nextTime = totalDuration;
        timeRef.current = nextTime;
        onTimeRef.current(nextTime);
        onEndRef.current();
        return;
      }
      timeRef.current = nextTime;
      if (now - lastDrawnAt >= frameInterval) {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx && canvas.width && canvas.height) {
          const current = renderRef.current;
          drawFrame(ctx, canvas.width, canvas.height, nextTime, {
            settings: current.settings, photos: current.photos,
            backgroundImage: current.backgroundImage, backgroundDark: current.backgroundDark,
            grainImage: current.grainImage || undefined,
          });
          lastDrawnAt = now;
        }
      }
      if (now - lastNotified > 90) {
        lastNotified = now;
        onTimeRef.current(nextTime);
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(frameId); };
  }, [playing, speed, looping, endHold, photos.length, maxFps]);

  return (
    <div className="canvas-preview-host" ref={hostRef}>
      <canvas ref={canvasRef} className="canvas-preview" aria-label="Live animation preview" />
      {showGuides && <div className="canvas-guide-overlay" ref={guideRef} aria-hidden="true"><i className="guide-third-v guide-third-v-one" /><i className="guide-third-v guide-third-v-two" /><i className="guide-third-h guide-third-h-one" /><i className="guide-third-h guide-third-h-two" /><i className="guide-safe-area" /></div>}
    </div>
  );
}
