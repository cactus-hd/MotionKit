import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent } from 'react';
import { ImagePlus, Images, MoveHorizontal, Type, ZoomIn, ZoomOut, Magnet, Maximize2 } from 'lucide-react';
import { CL, PRE, timelineEnd, positionInTimeline } from '../engine/renderer.js';
import type { PhotoAsset, ToolTab } from '../types';
import { clampTimelineZoom, snapTimelineTime, timelineContentWidth, timelineProgress, timelineTimeFromClientX } from '../timeline-model.js';

type TimelineStrings = {
  timeline: string;
  playback: string;
  loop: string;
  once: string;
  addPhotos: string;
};

interface Props {
  t: TimelineStrings;
  duration: number;
  endHold: number;
  currentTime: number;
  photos: PhotoAsset[];
  text: string;
  weight: number;
  motionName: string;
  curve: string;
  looping: boolean;
  setLooping: (value: boolean) => void;
  speed: number;
  setSpeed: (value: number) => void;
  playing: boolean;
  onSeek: (time: number) => void;
  onAddPhotos: () => void;
  onOpenTool: (tool: ToolTab) => void;
  onReorderPhotos: (fromIndex: number, toIndex: number) => void;
}

const formatTime = (seconds: number) => {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
};

export function TimelineEditor({
  t, duration, endHold, currentTime, photos, text, weight, motionName, curve,
  looping, setLooping, speed, setSpeed, playing, onSeek, onAddPhotos, onOpenTool, onReorderPhotos,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [userScrolling, setUserScrolling] = useState(false);
  const scrollIdleRef = useRef<number | null>(null);
  const scrubPointerRef = useRef<number | null>(null);
  const programmaticScrollRef = useRef(false);
  const autoScrollTimerRef = useRef<number | null>(null);
  const dragPhotoIndexRef = useRef<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [snapToFrames, setSnapToFrames] = useState(true);
  const baseScale = viewportWidth <= 620 ? 42 : viewportWidth <= 980 ? 48 : 56;
  const scale = baseScale * zoom;
  const contentWidth = timelineContentWidth(duration, scale, 720, 64);
  const photoCount = Math.max(1, photos.length);
  const playTime = positionInTimeline(currentTime, photoCount, endHold);
  const playX = Math.min(contentWidth, playTime * scale);
  const activeIndex = photos.length ? Math.max(0, Math.min(photos.length - 1, Math.floor(Math.max(0, playTime - PRE) / CL))) : 0;
  const finalPhotoDuration = Math.max(0, timelineEnd(photoCount) - (PRE + (photoCount - 1) * CL));
  const clipWidth = Math.max(100, Math.min(260, CL * scale));
  const tickStep = duration > 28 ? 5 : 1;
  const ticks = useMemo(() => {
    const values: number[] = [];
    for (let value = 0; value <= duration + 0.001; value += tickStep) values.push(Number(value.toFixed(2)));
    if (values.at(-1) !== duration) values.push(duration);
    return values;
  }, [duration, tickStep]);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? node.clientWidth;
      setViewportWidth(width);
    });
    observer.observe(node);
    setViewportWidth(node.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => {
    if (scrollIdleRef.current !== null) window.clearTimeout(scrollIdleRef.current);
    if (autoScrollTimerRef.current !== null) window.clearTimeout(autoScrollTimerRef.current);
  }, []);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node || !playing || userScrolling) return;
    const left = node.scrollLeft;
    const right = left + node.clientWidth;
    let target: number | null = null;
    if (playX > right - 56) target = Math.max(0, playX - node.clientWidth * 0.72);
    else if (playX < left + 20 && left > 0) target = Math.max(0, playX - 20);
    if (target !== null && Math.abs(target - left) > 2) {
      programmaticScrollRef.current = true;
      node.scrollTo({ left: target, behavior: 'auto' });
      if (autoScrollTimerRef.current !== null) window.clearTimeout(autoScrollTimerRef.current);
      autoScrollTimerRef.current = window.setTimeout(() => {
        programmaticScrollRef.current = false;
        autoScrollTimerRef.current = null;
      }, 120);
    }
  }, [playX, playing, userScrolling]);

  const seek = (time: number) => {
    const clamped = Math.max(0, Math.min(duration, time));
    const aligned = snapToFrames ? snapTimelineTime(clamped, 30) : clamped;
    onSeek(Math.max(0, Math.min(duration, aligned)));
  };
  const seekFromClientX = (clientX: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const bounds = viewport.getBoundingClientRect();
    seek(timelineTimeFromClientX(clientX, bounds.left, viewport.scrollLeft, scale, duration));
  };
  const beginScrub = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubPointerRef.current = event.pointerId;
    seekFromClientX(event.clientX);
  };
  const moveScrub = (event: ReactPointerEvent<HTMLElement>) => {
    if (scrubPointerRef.current !== event.pointerId) return;
    event.preventDefault();
    seekFromClientX(event.clientX);
  };
  const endScrub = (event: ReactPointerEvent<HTMLElement>) => {
    if (scrubPointerRef.current === event.pointerId) scrubPointerRef.current = null;
  };
  const choosePhoto = (index: number) => seek(Math.min(duration, PRE + index * CL + Math.min(1.15, CL * 0.35)));

  return (
    <section className="timeline-panel" aria-label={t.timeline}>
      <div className="timeline-topline">
        <strong>{t.timeline}</strong>
        <div className="timeline-top-actions">
          <div className="timeline-zoom-controls" aria-label="Timeline zoom">
            <button type="button" onClick={() => setZoom(value => clampTimelineZoom(value - .25))} disabled={zoom <= .5} aria-label="Zoom timeline out"><ZoomOut size={14} /></button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom(value => clampTimelineZoom(value + .25))} disabled={zoom >= 2.5} aria-label="Zoom timeline in"><ZoomIn size={14} /></button>
            <button type="button" onClick={() => setZoom(1)} title="Reset zoom" aria-label="Reset timeline zoom"><Maximize2 size={13} /></button>
          </div>
          <button type="button" className={`timeline-snap-toggle ${snapToFrames ? 'active' : ''}`} onClick={() => setSnapToFrames(value => !value)} aria-pressed={snapToFrames} title="Snap playhead to 30 fps frames"><Magnet size={13} />Snap</button>
          <div className="timeline-meta"><span>{photos.length} images</span><bdi>{duration.toFixed(1)}s</bdi></div>
        </div>
      </div>

      <div className="timeline-grid" dir="ltr">
        <div className="timeline-label-rail" aria-hidden="true" dir="ltr">
          <span className="timeline-label-spacer" />
          <span className="timeline-track-label">
            <Type size={14} /><span>Text</span>
          </span>
          <span className="timeline-track-label">
            <MoveHorizontal size={14} /><span>Motion</span>
          </span>
          <span className="timeline-track-label">
            <Images size={14} /><span>Images</span>
          </span>
          <span className="timeline-label-spacer timeline-scrub-label" />
        </div>

        <div
          className="timeline-scroll"
          ref={viewportRef}
          onScroll={() => {
            if (programmaticScrollRef.current) return;
            setUserScrolling(true);
            if (scrollIdleRef.current !== null) window.clearTimeout(scrollIdleRef.current);
            scrollIdleRef.current = window.setTimeout(() => setUserScrolling(false), 700);
          }}
        >
          <div className="timeline-scroll-content" style={{ width: `${contentWidth}px`, '--timeline-scale': `${scale}px` } as CSSProperties & { '--timeline-scale': string }}>
            <div
              className="timeline-ruler"
              style={{ width: `${contentWidth}px` }}
              onPointerDown={beginScrub}
              onPointerMove={moveScrub}
              onPointerUp={endScrub}
              onPointerCancel={endScrub}
            >
              {ticks.map((tick, index) => (
                <span
                  key={`${tick}-${index}`}
                  className={`timeline-tick ${tick === 0 || tick % 5 === 0 ? 'major' : ''}`}
                  style={{ left: `${tick * scale}px` }}
                >
                  {(tick === 0 || tick === 1 || tick % 5 === 0 || tick === duration) && <bdi>{Number.isInteger(tick) ? tick : tick.toFixed(1)}s</bdi>}
                </span>
              ))}
            </div>

            <div className="timeline-track-stack" style={{ width: `${contentWidth}px` }}>
              <button className="timeline-track-row timeline-text-row" onClick={() => onOpenTool('text')} style={{ width: `${contentWidth}px` }}>
                <span className="timeline-clip" style={{ width: `${clipWidth}px` }}>
                  <Type size={15} /><bdi className="timeline-clip-title">{text || 'Text'}</bdi><small>{weight}</small>
                </span>
              </button>
              <button className="timeline-track-row timeline-motion-row" onClick={() => onOpenTool('motion')} style={{ width: `${contentWidth}px` }}>
                <span className="timeline-clip" style={{ width: `${clipWidth}px` }}>
                  <MoveHorizontal size={15} /><bdi className="timeline-clip-title">{motionName}</bdi><small>{curve}</small>
                </span>
              </button>
              <div className="timeline-track-row timeline-photo-row" style={{ width: `${contentWidth}px`, paddingInlineStart: `${PRE * scale}px` }}>
                {photos.map((photo, index) => {
                  const width = index === photos.length - 1 ? Math.max(42, finalPhotoDuration * scale) : CL * scale;
                  return <button
                    type="button"
                    key={photo.id}
                    className={`timeline-photo-clip ${index === activeIndex ? 'is-current' : ''}`}
                    style={{ width: `${width}px`, flexBasis: `${width}px` }}
                    onClick={() => choosePhoto(index)}
                    title={photo.name || `Image ${index + 1}`}
                    aria-label={`Go to image ${index + 1}`}
                    draggable
                    onDragStart={(event: ReactDragEvent<HTMLButtonElement>) => {
                      dragPhotoIndexRef.current = index;
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('application/x-motion-kit-photo-index', String(index));
                    }}
                    onDragOver={(event: ReactDragEvent<HTMLButtonElement>) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
                    onDrop={(event: ReactDragEvent<HTMLButtonElement>) => {
                      event.preventDefault();
                      const rawIndex = event.dataTransfer.getData('application/x-motion-kit-photo-index');
                      const parsedIndex = rawIndex.trim() === '' ? Number.NaN : Number(rawIndex);
                      const from = dragPhotoIndexRef.current ?? parsedIndex;
                      dragPhotoIndexRef.current = null;
                      if (Number.isInteger(from) && from >= 0 && from < photos.length && from !== index) onReorderPhotos(from, index);
                    }}
                    onDragEnd={() => { dragPhotoIndexRef.current = null; }}
                  >
                    <img src={photo.src} alt="" draggable={false} />
                    <span className="timeline-photo-number">{String(index + 1).padStart(2, '0')}</span>
                  </button>;
                })}
                {endHold > 0 && <div className="timeline-end-hold" style={{ width: `${endHold * scale}px`, flexBasis: `${endHold * scale}px` }} title={`Final reveal hold · ${endHold.toFixed(1)}s`}><span>Hold</span><bdi>{endHold.toFixed(1)}s</bdi></div>}
                <button type="button" className="timeline-add-photo" onClick={onAddPhotos} aria-label={t.addPhotos} title={t.addPhotos}>
                  <ImagePlus size={19} />
                </button>
              </div>
            </div>
            <div
              className="timeline-playhead"
              style={{ left: `${playX}px`, height: '166px' }}
            >
              <button
                type="button"
                className="timeline-playhead-handle"
                aria-label="Move playhead"
                onPointerDown={beginScrub}
                onPointerMove={moveScrub}
                onPointerUp={endScrub}
                onPointerCancel={endScrub}
              />
            </div>

            <div className="timeline-scrub-row">
              <output className="timeline-time-readout">{formatTime(playTime)}</output>
              <input
                className="timeline-scrubber"
                aria-label={t.timeline}
                type="range"
                min="0"
                max={duration}
                step="0.01"
                value={Math.min(duration, playTime)}
                style={{ '--timeline-progress': `${timelineProgress(playTime, duration)}%` } as CSSProperties & { '--timeline-progress': string }}
                onChange={event => seek(Number(event.currentTarget.value))}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="timeline-footer">
        <span>{t.playback}</span>
        <div className="playback-toggle">
          <button className={looping ? 'active' : ''} onClick={() => setLooping(true)}>{t.loop}</button>
          <button className={!looping ? 'active' : ''} onClick={() => setLooping(false)}>{t.once}</button>
        </div>
        <button className="speed-chip" onClick={() => {
          const options = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
          const index = options.indexOf(speed);
          setSpeed(options[(index + 1) % options.length] ?? 1);
        }}>{speed}×</button>
      </div>
    </section>
  );
}
