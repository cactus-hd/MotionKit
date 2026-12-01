import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { ANIMATION_MODES } from '../data/presets';
import { CanvasPreview } from './CanvasPreview';
import { PRE } from '../engine/renderer.js';
import type { AnimationKind, PhotoAsset, ProjectSettings } from '../types';
import type { LocaleStrings } from '../i18n';

interface Props {
  open: boolean;
  settings: ProjectSettings;
  photos: PhotoAsset[];
  backgroundImage: HTMLImageElement | null;
  backgroundDark: boolean;
  grainImage: HTMLImageElement | null;
  endHold?: number;
  t: LocaleStrings;
  onSelect: (mode: AnimationKind) => void;
  onClose: () => void;
}

const PAGE_SIZE = 4;
const noop = () => {};

/**
 * Compare four live, synchronized previews of the current project.
 * It changes only the animation kind when a card is selected.
 */
export function MotionCompare({ open, settings, photos, backgroundImage, backgroundDark, grainImage, endHold = 0, t, onSelect, onClose }: Props) {
  const [page, setPage] = useState(0);
  const pageCount = Math.ceil(ANIMATION_MODES.length / PAGE_SIZE);
  const modes = useMemo(() => ANIMATION_MODES.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [page]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const currentIndex = Math.max(0, ANIMATION_MODES.indexOf(settings.animation));
    setPage(Math.floor(currentIndex / PAGE_SIZE));
  }, [open, settings.animation]);

  return (
    <AnimatePresence>
      {open && <motion.div className="motion-compare-scrim" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <motion.section
          className="motion-compare-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="motion-compare-title"
          initial={{ opacity: 0, y: 18, scale: .985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: .99 }}
          transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        >
          <header className="motion-compare-header">
            <div>
              <span className="motion-compare-kicker">MOTION LAB / LIVE COMPARISON</span>
              <h2 id="motion-compare-title">Compare motion styles</h2>
              <p>Same word. Same images. Four live previews.</p>
            </div>
            <button className="motion-compare-close" onClick={onClose} aria-label="Close comparison"><X size={19} /></button>
          </header>

          <div className="motion-compare-context">
            <span className="motion-compare-word" dir="auto">{settings.text || 'MOTION'}</span>
            <span className="motion-compare-context-meta">{photos.length} images · {settings.ratio} · {settings.motion.curve} curve</span>
          </div>

          <div className="motion-compare-grid">
            {modes.map(mode => (
              <button
                key={mode}
                className={`motion-compare-card ${settings.animation === mode ? 'is-current' : ''}`}
                onClick={() => onSelect(mode)}
                aria-pressed={settings.animation === mode}
              >
                <div className="motion-compare-preview">
                  <CanvasPreview
                    settings={{ ...settings, animation: mode as AnimationKind }}
                    photos={photos}
                    backgroundImage={backgroundImage}
                    backgroundDark={backgroundDark}
                    grainImage={grainImage}
                    time={PRE}
                    seekToken={0}
                    playing
                    speed={0.9}
                    looping
                    endHold={endHold}
                    maxDpr={1}
                    maxFps={24}
                    onTime={noop}
                    onPlaybackEnd={noop}
                  />
                  <span className="motion-compare-live"><i /> LIVE</span>
                </div>
                <div className="motion-compare-card-footer">
                  <span><small>{String(ANIMATION_MODES.indexOf(mode) + 1).padStart(2, '0')}</small>{t.motionNames[mode]}</span>
                  {settings.animation === mode ? <Check size={16} /> : <ArrowRight size={15} />}
                </div>
              </button>
            ))}
          </div>

          <footer className="motion-compare-footer">
            <span className="motion-compare-page">{page + 1} / {pageCount} · {ANIMATION_MODES.length} styles</span>
            <div className="motion-compare-pagination">
              <button onClick={() => setPage(value => Math.max(0, value - 1))} disabled={page === 0} aria-label="Previous styles"><ArrowLeft size={16} />Previous</button>
              <button onClick={() => setPage(value => Math.min(pageCount - 1, value + 1))} disabled={page >= pageCount - 1} aria-label="Next styles">More styles<ArrowRight size={16} /></button>
            </div>
          </footer>
        </motion.section>
      </motion.div>}
    </AnimatePresence>
  );
}
