import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownToLine, ArrowUpRight, Check, CircleHelp, Clock3, Download,
  Expand, FileImage, ImagePlus, Layers3, Pause, Play,
  RotateCcw, Share2, Settings2, Trash2, Type, Upload, Waves, PanelsTopLeft,
  X, Zap,
} from 'lucide-react';
import { ANIMATION_MODES, CURVE_OPTIONS, RATIO_OPTIONS } from '../data/presets';
import { getSupportedFormats } from '../engine/exporter';
import { clampEndHold, timelineDuration } from '../engine/renderer.js';
import { CanvasPreview } from './CanvasPreview';
import { TimelineEditor } from './TimelineEditor';
import { MotionCompare } from './MotionCompare';
import type {
  BackgroundMode, ExportFormat, ExportSettings, MotionSettings,
  PhotoAsset, ProjectSettings, ToolTab,
} from '../types';
import type { LocaleStrings } from '../i18n';
import type { ExportProgress, ExportResult } from '../engine/exporter';

interface Props {
  t: LocaleStrings;
  settings: ProjectSettings;
  setSettings: (next: ProjectSettings | ((previous: ProjectSettings) => ProjectSettings)) => void;
  exportSettings: ExportSettings;
  setExportSettings: (next: ExportSettings | ((previous: ExportSettings) => ExportSettings)) => void;
  defaultPhotos: PhotoAsset[];
  customPhotos: PhotoAsset[];
  useMine: boolean;
  setUseMine: (value: boolean) => void;
  onUploadPhotos: (files: File[]) => void;
  onRemovePhoto: (id: string) => void;
  backgroundImage: HTMLImageElement | null;
  backgroundDark: boolean;
  grainImage: HTMLImageElement | null;
  onUploadBackground: (file: File) => void;
  customFontName: string;
  onUploadFont: (file: File) => void;
  speed: number;
  setSpeed: (value: number) => void;
  looping: boolean;
  setLooping: (value: boolean) => void;
  projectName: string;
  setProjectName: (name: string) => void;
  onDone: () => void;
  onBackup: () => void;
  onReset: () => void;
  currentTime: number;
  onTime: (time: number) => void;
  seekToken: number;
  onSeek: (time: number) => void;
  playing: boolean;
  setPlaying: (value: boolean) => void;
  onExport: () => void;
  onCancelExport: () => void;
  exportProgress: ExportProgress | null;
  exporting: boolean;
  exportResult: ExportResult | null;
  saveStatus: string;
}

const toolItems: Array<{ id: ToolTab; icon: typeof Type }> = [
  { id: 'text', icon: Type }, { id: 'motion', icon: Waves }, { id: 'photos', icon: ImagePlus },
  { id: 'canvas', icon: Layers3 }, { id: 'timing', icon: Clock3 }, { id: 'export', icon: Download },
];
const weightOptions = [300, 400, 500, 700, 900];
const sizeOptions = [480, 720, 1080, 1440, 2160];
const fpsOptions = [25, 30, 50];
const backgroundLabelKey: Record<BackgroundMode, keyof LocaleStrings> = {
  grain: 'backgroundGrain', photo: 'backgroundPhoto', white: 'backgroundWhite', black: 'backgroundBlack', custom: 'backgroundCustom', color: 'backgroundColor',
};
const isRTLText = (value: string) => /[\u0590-\u08FF]/.test(value);
const formatClock = (time: number) => {
  const seconds = Math.max(0, Math.floor(time));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
const ratioCss = (ratio: string) => {
  const [w, h] = ratio.split(':').map(Number);
  return `${w} / ${h}`;
};

export function EditorPage(props: Props) {
  const {
    t, settings, setSettings, exportSettings, setExportSettings,
    defaultPhotos, customPhotos, useMine, setUseMine, onUploadPhotos, onRemovePhoto,
    backgroundImage, backgroundDark, grainImage, onUploadBackground, customFontName, onUploadFont,
    speed, setSpeed, looping, setLooping, projectName, setProjectName, onDone, onBackup,
    onReset, currentTime, onTime, seekToken, onSeek, playing, setPlaying, onExport,
    onCancelExport, exportProgress, exporting, exportResult, saveStatus,
  } = props;
  const [activeTool, setActiveTool] = useState<ToolTab>('motion');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(settings.backgroundColor);
  const [holdDraft, setHoldDraft] = useState(String(settings.endHold));
  const supported = useMemo(() => getSupportedFormats(), []);
  const photos = useMine && customPhotos.length ? customPhotos : defaultPhotos;
  const duration = timelineDuration(photos.length, settings.endHold);
  const exportUrl = useMemo(() => exportResult ? URL.createObjectURL(exportResult.blob) : '', [exportResult]);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => { if (exportUrl) URL.revokeObjectURL(exportUrl); }, [exportUrl]);

  useEffect(() => { setHexDraft(settings.backgroundColor); }, [settings.backgroundColor]);
  useEffect(() => { setHoldDraft(String(settings.endHold)); }, [settings.endHold]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      const isEditing = !!target?.closest('input, textarea, select, button, [contenteditable="true"]');
      if (event.code === 'Space' && !isEditing && !event.repeat) {
        event.preventDefault();
        setPlaying(!playing);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, playing, setPlaying]);

  const patchSettings = (patch: Partial<ProjectSettings>) => setSettings(previous => ({ ...previous, ...patch }));
  const patchMotion = (patch: Partial<MotionSettings>) => setSettings(previous => ({ ...previous, motion: { ...previous.motion, ...patch } }));
  const patchExport = (patch: Partial<ExportSettings>) => setExportSettings(previous => ({ ...previous, ...patch }));
  const openTool = (tool: ToolTab) => { setActiveTool(tool); setDrawerOpen(true); };
  const closeTool = () => { setDrawerOpen(false); };
  const handleSeek = (value: number) => { setPlaying(false); onSeek(value); };
  const toggleFullscreen = async () => {
    const target = previewRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement === target) await document.exitFullscreen();
      else if (target.requestFullscreen) await target.requestFullscreen();
      else openTool('canvas');
    } catch { openTool('canvas'); }
  };

  return (
    <div className={`editor-shell ${drawerOpen ? 'tools-open' : ''}`} dir="ltr">
      <header className="editor-topbar">
        <button className="editor-back" onClick={onBackup} aria-label={t.shareProject} title={t.shareProject}><Share2 size={20} /><span>{t.backup}</span></button>
        <div className="editor-project-title">
          <strong className="editor-screen-title">Edit</strong>
          {renaming ? <input autoFocus value={projectName} onChange={event => setProjectName(event.target.value)} onBlur={() => setRenaming(false)} onKeyDown={event => { if (event.key === 'Enter') setRenaming(false); if (event.key === 'Escape') setRenaming(false); }} /> : <button onClick={() => setRenaming(true)} title={t.rename}>{projectName || settings.text || t.untitled}<span className="edit-dot" /></button>}
          <small>{saveStatus || t.projectSaved}</small>
        </div>
        <div className="editor-top-actions">
          <button className="editor-done" onClick={onDone} title={t.done} aria-label={t.done}><Check size={20} /></button>
        </div>
      </header>
      <main className="editor-workspace">
        <section className="editor-stage-column">
          <div className="preview-stage" ref={previewRef}>
            <div className="preview-stage-top"><span className="preview-label">Preview</span><span className="preview-ratio">{settings.ratio}</span></div>
            <div className="preview-center" style={{ '--preview-ratio': ratioCss(settings.ratio) } as CSSProperties & { '--preview-ratio': string }}>
              <CanvasPreview
                settings={settings} photos={photos} backgroundImage={backgroundImage} backgroundDark={backgroundDark}
                grainImage={grainImage} time={currentTime} seekToken={seekToken} playing={playing}
                speed={speed} looping={looping} endHold={settings.endHold} onTime={onTime} onPlaybackEnd={() => setPlaying(false)}
              />
            </div>
            <div className="preview-controls">
              <button className="preview-control-icon" onClick={() => openTool('canvas')} title={t.canvas} aria-label={t.canvas}><Settings2 size={21} /></button>
              <div className="preview-time"><strong>{formatClock(currentTime)}</strong><span>/</span>{formatClock(duration)}</div>
              <button className="preview-play" onClick={() => setPlaying(!playing)} aria-label={playing ? t.pause : t.play}>{playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}</button>
              <button className="preview-control-icon" onClick={() => void toggleFullscreen()} title="Fullscreen" aria-label="Fullscreen"><Expand size={20} /></button>
            </div>
          </div>

          <TimelineEditor
            t={t} duration={duration} endHold={settings.endHold} currentTime={currentTime} photos={photos}
            text={settings.text} weight={settings.weight} motionName={t.motionNames[settings.animation]} curve={settings.motion.curve}
            looping={looping} setLooping={setLooping} speed={speed} setSpeed={setSpeed} playing={playing}
            onSeek={handleSeek} onAddPhotos={() => openTool('photos')} onOpenTool={openTool}
          />

          <nav className="editor-tool-dock" aria-label={t.tools}>
            {toolItems.map(item => {
              const Icon = item.icon;
              return <button key={item.id} className={activeTool === item.id && drawerOpen ? 'active' : ''} onClick={() => openTool(item.id)}><Icon size={20} /><span>{t[item.id === 'export' ? 'exportStudio' : item.id]}</span></button>;
            })}
          </nav>
        </section>

        <AnimatePresence>
          {drawerOpen && <motion.aside className="inspector-panel" initial={{ x: 22, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 22, opacity: 0 }} transition={{ duration: .2 }}>
            <div className="inspector-header"><div><h2>{t[activeTool === 'export' ? 'exportStudio' : activeTool]}</h2></div><button className="inspector-close" onClick={closeTool}><X size={18} /></button></div>
            <div className="inspector-tabs">
              {toolItems.map(item => { const Icon = item.icon; return <button key={item.id} className={activeTool === item.id ? 'active' : ''} onClick={() => setActiveTool(item.id)}><Icon size={16} />{t[item.id === 'export' ? 'exportStudio' : item.id]}</button>; })}
            </div>
            <div className="inspector-content">
              {activeTool === 'text' && <>
                <Field label={t.textLabel}><input className="field-input field-text" value={settings.text} maxLength={24} dir="auto" placeholder={t.textPlaceholder} onChange={event => patchSettings({ text: event.target.value.toUpperCase(), splitAt: 'auto' })} /></Field>
                <Field label={t.splitAt}><select className="field-input" value={settings.splitAt} onChange={event => patchSettings({ splitAt: event.target.value })}>
                  <option value="auto">{t.automatic}</option>
                  {makeSplitOptions(settings.text).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select></Field>
                <Field label={t.weight}><select className="field-input" value={settings.weight} onChange={event => patchSettings({ weight: Number(event.target.value) })}>{weightOptions.map(weight => <option key={weight} value={weight}>{weight}</option>)}</select></Field>
                {isRTLText(settings.text) && <Field label={t.kashida}><select className="field-input" value={settings.kashida} onChange={event => patchSettings({ kashida: Number(event.target.value) })}>{[1, 2, 3, 4].map(value => <option key={value} value={value}>{value}</option>)}</select></Field>}
                <div className="inspector-note"><Type size={15} /><span>A compact word leaves more room for the reveal to read clearly.</span></div>
              </>}

              {activeTool === 'motion' && <>
                <Field label={t.animationStyle}><div className="mode-grid">
                  {ANIMATION_MODES.map(mode => <button key={mode} className={`mode-choice ${settings.animation === mode ? 'selected' : ''} mode-${mode}`} onClick={() => patchSettings({ animation: mode })}>
                    <span className="mode-glyph"><i /></span><span>{t.motionNames[mode]}</span>{settings.animation === mode && <Check size={14} />}
                  </button>)}
                </div></Field>
                <button className="motion-compare-trigger" onClick={() => setCompareOpen(true)}>
                  <span className="motion-compare-trigger-icon"><PanelsTopLeft size={17} /></span>
                  <span><strong>Compare all motion styles</strong><small>Preview four live variations at once</small></span>
                  <ArrowUpRight size={15} className="motion-compare-trigger-arrow" />
                </button>
                <Field label={t.motionCurve}><select className="field-input" value={settings.motion.curve} onChange={event => patchMotion({ curve: event.target.value as MotionSettings['curve'] })}>{CURVE_OPTIONS.map(curve => <option value={curve} key={curve}>{t[curve]}</option>)}</select></Field>
                <RangeField label={t.energy} value={settings.motion.energy} min={0} max={100} onChange={value => patchMotion({ energy: value })} />
                <RangeField label={t.detail} value={settings.motion.detail} min={0} max={100} onChange={value => patchMotion({ detail: value })} />
                <RangeField label={t.angle} value={settings.motion.angle} min={-45} max={45} suffix="°" onChange={value => patchMotion({ angle: value })} />
              </>}

              {activeTool === 'timing' && <>
                <div className="timing-intro"><Clock3 size={16} /><span>{t.timingIntro}</span></div>
                <Field label={t.endHold}>
                  <div className="end-hold-control">
                    <input
                      className="end-hold-range"
                      type="range"
                      min="0"
                      max="60"
                      step="0.5"
                      value={clampEndHold(settings.endHold)}
                      onChange={event => { const value = clampEndHold(Number(event.target.value)); setHoldDraft(String(value)); patchSettings({ endHold: value }); }}
                    />
                    <label className="end-hold-number"><input
                      type="number"
                      min="0"
                      max="60"
                      step="0.1"
                      value={holdDraft}
                      onChange={event => {
                        const raw = event.target.value; setHoldDraft(raw);
                        if (raw.trim() === '') return;
                        const value = Number(raw);
                        if (Number.isFinite(value)) patchSettings({ endHold: clampEndHold(value) });
                      }}
                      onBlur={() => { const value = clampEndHold(Number(holdDraft)); setHoldDraft(String(value)); patchSettings({ endHold: value }); }}
                      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                      aria-label={t.endHold}
                    /><span>{t.seconds}</span></label>
                  </div>
                  <div className="timing-presets">
                    {[0, 1, 2, 3, 5, 10, 15, 30, 45, 60].map(value => <button key={value} type="button" className={Math.abs(clampEndHold(settings.endHold) - value) < 0.01 ? 'active' : ''} onClick={() => { setHoldDraft(String(value)); patchSettings({ endHold: value }); }}>{value}s</button>)}
                  </div>
                  <p className="field-help">{t.endHoldHint}</p>
                </Field>
                <Field label={t.playbackRate}>
                  <RangeField label={t.speed} value={speed} min={0.25} max={2.5} step={0.05} suffix="×" onChange={setSpeed} />
                </Field>
                <Field label={t.playback}>
                  <div className="segmented-control">
                    <button type="button" className={looping ? 'active' : ''} onClick={() => setLooping(true)}>{t.loop}</button>
                    <button type="button" className={!looping ? 'active' : ''} onClick={() => setLooping(false)}>{t.once}</button>
                  </div>
                </Field>
                <div className="timing-runtime-card">
                  <div><span>{t.duration}</span><strong>{duration.toFixed(1)}s</strong></div>
                  <div><span>{t.totalRuntime}</span><strong>{(duration / Math.max(0.25, speed)).toFixed(1)}s</strong></div>
                  <small>Includes the final reveal hold.</small>
                </div>
              </>}

              {activeTool === 'photos' && <>
                <Field label={t.photoSource}><div className="segmented-control"><button className={!useMine ? 'active' : ''} onClick={() => setUseMine(false)}>{t.samplePhotos}</button><button className={useMine ? 'active' : ''} onClick={() => setUseMine(true)}>{t.yourPhotos}</button></div></Field>
                {useMine && <label className="upload-card"><Upload size={19} /><strong>{t.addPhotos}</strong><small>JPG, PNG, WEBP</small><input type="file" accept="image/*" multiple onChange={event => { if (event.target.files) onUploadPhotos(Array.from(event.target.files)); event.currentTarget.value = ''; }} /></label>}
                <div className="photo-library-grid">
                  {(useMine ? customPhotos : defaultPhotos).map((photo, index) => <div className="photo-library-item" key={photo.id}>
                    <img src={photo.src} alt={photo.name} />
                    <span>{String(index + 1).padStart(2, '0')}</span>
                    {useMine && <button onClick={() => onRemovePhoto(photo.id)} aria-label={t.removePhoto}><Trash2 size={14} /></button>}
                  </div>)}
                </div>
                {useMine && !customPhotos.length && <div className="empty-tool-note">{t.noCustomPhotos}</div>}
              </>}

              {activeTool === 'canvas' && <>
                <Field label={t.aspectRatio}><div className="ratio-grid">{RATIO_OPTIONS.map(ratio => <button key={ratio} className={settings.ratio === ratio ? 'selected' : ''} onClick={() => patchSettings({ ratio })}><span style={{ aspectRatio: ratioCss(ratio) }} />{ratio}</button>)}</div></Field>
                <Field label={t.background}><div className="background-options">
                  {(['grain', 'photo', 'white', 'black', 'custom', 'color'] as BackgroundMode[]).map(mode => <button key={mode} className={settings.bg === mode ? 'selected' : ''} onClick={() => patchSettings({ bg: mode })}><span className={`background-swatch swatch-${mode}`} />{t[backgroundLabelKey[mode]]}</button>)}
                </div></Field>
                {settings.bg === 'custom' && <label className="upload-card compact-upload"><ImagePlus size={18} /><strong>{t.uploadBackground}</strong><input type="file" accept="image/*" onChange={event => { const file = event.target.files?.[0]; if (file) onUploadBackground(file); event.currentTarget.value = ''; }} /></label>}
                {settings.bg === 'color' && <Field label={t.hexColor}>
                  <div className="background-color-controls">
                    <input
                      className="background-color-picker"
                      type="color"
                      value={settings.backgroundColor}
                      onChange={event => { const value = event.target.value.toLowerCase(); setHexDraft(value); patchSettings({ backgroundColor: value, bg: 'color' }); }}
                      aria-label={t.backgroundColor}
                    />
                    <input
                      className="field-input background-hex-input"
                      type="text"
                      inputMode="text"
                      spellCheck={false}
                      autoCapitalize="off"
                      maxLength={7}
                      pattern="^#[0-9a-fA-F]{6}$"
                      value={hexDraft}
                      onChange={event => {
                        const value = event.target.value.trim(); setHexDraft(value);
                        if (/^#[0-9a-fA-F]{6}$/.test(value)) patchSettings({ backgroundColor: value.toLowerCase(), bg: 'color' });
                      }}
                      onBlur={() => { if (!/^#[0-9a-fA-F]{6}$/.test(hexDraft)) setHexDraft(settings.backgroundColor); }}
                      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                      aria-label={t.hexColor}
                    />
                    <span className="hex-color-preview" style={{ background: settings.backgroundColor }} aria-hidden="true" />
                  </div>
                  <p className="field-help">Use a six-digit HEX value, for example #252B35.</p>
                </Field>}
                <Field label={t.font}><label className="upload-card compact-upload"><Type size={18} /><strong>{customFontName || t.uploadFont}</strong><input type="file" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" onChange={event => { const file = event.target.files?.[0]; if (file) onUploadFont(file); event.currentTarget.value = ''; }} /></label></Field>
              </>}

              {activeTool === 'export' && <>
                <Field label={t.exportFormat}><select className="field-input" value={exportSettings.format} onChange={event => patchExport({ format: event.target.value as ExportFormat })}>
                  {(['gif', 'webm', 'mp4', 'png', 'jpeg', 'webp'] as ExportFormat[]).map(format => <option key={format} value={format} disabled={!supported[format]}>{t[format]}{supported[format] ? '' : ` · ${t.unsupported}`}</option>)}
                </select></Field>
                <Field label={t.resolution}><select className="field-input" value={exportSettings.size} onChange={event => patchExport({ size: Number(event.target.value) })}>{sizeOptions.map(size => <option value={size} key={size}>{size}px</option>)}</select></Field>
                {['gif', 'webm', 'mp4'].includes(exportSettings.format) && <>
                  <Field label={t.frameRate}><select className="field-input" value={exportSettings.fps} onChange={event => patchExport({ fps: Number(event.target.value) })}>{fpsOptions.map(fps => <option key={fps} value={fps}>{fps} FPS</option>)}</select></Field>
                  <Field label={t.photoCount}><select className="field-input" value={exportSettings.count} onChange={event => patchExport({ count: event.target.value === 'all' ? 'all' : Number(event.target.value) as 3 | 5 })}><option value="all">{t.allPhotos}</option><option value={3}>3</option><option value={5}>5</option></select></Field>
                </>}
                {['webm', 'mp4'].includes(exportSettings.format) && <Field label={t.quality}><select className="field-input" value={exportSettings.videoQuality} onChange={event => patchExport({ videoQuality: event.target.value as ExportSettings['videoQuality'] })}><option value="standard">{t.standard}</option><option value="high">{t.high}</option><option value="ultra">{t.ultra}</option></select></Field>}
                {['jpeg', 'webp'].includes(exportSettings.format) && <RangeField label={t.stillQuality} value={exportSettings.stillQuality} min={50} max={100} suffix="%" onChange={value => patchExport({ stillQuality: value })} />}
                <div className="export-summary"><div><Clock3 size={15} /><span>{(duration / speed).toFixed(1)}s</span></div><div><FileImage size={15} /><span>{exportSettings.size} × {Math.round(exportSettings.size * Number(settings.ratio.split(':')[1]) / Number(settings.ratio.split(':')[0]))}</span></div><div><Zap size={15} /><span>{exportSettings.format.toUpperCase()}</span></div></div>
                {exporting ? <div className="export-progress-wrap"><div className="export-progress-label"><span>{t.rendering}</span><strong>{Math.round((exportProgress?.progress || 0) * 100)}%</strong></div><div className="export-progress"><i style={{ width: `${(exportProgress?.progress || 0) * 100}%` }} /></div><button className="button button-subtle full-width" onClick={onCancelExport}>{t.cancel}</button></div> : <button className="button button-dark full-width export-action" onClick={onExport}><Download size={17} />{t.createDownload}</button>}
                <div className="export-capability-note"><CircleHelp size={14} />Formats are checked against this browser before export.</div>
                <div className="output-preview-card"><div className="output-preview-title"><strong>{t.outputPreview}</strong>{exportResult && <a href={exportUrl} download={`motion-kit.${exportResult.extension}`}><ArrowDownToLine size={15} />{t.export}</a>}</div>
                  {exportResult && exportUrl ? <div className="output-preview-content">{exportResult.format === 'gif' ? <img src={exportUrl} alt="Rendered animation" /> : ['png', 'jpeg', 'webp'].includes(exportResult.format) ? <img src={exportUrl} alt="Rendered still" /> : <video src={exportUrl} controls playsInline />}</div> : <p>{t.noOutput}</p>}
                </div>
              </>}
            </div>
            <div className="inspector-bottom"><button className="text-button" onClick={onReset}><RotateCcw size={15} />{t.reset}</button><button className="button button-dark" onClick={closeTool}><Check size={16} />{t.done}</button></div>
          </motion.aside>}
        </AnimatePresence>
      </main>
      <AnimatePresence>{drawerOpen && <motion.button className="inspector-backdrop" aria-label="Close tools" onClick={closeTool} initial={{ opacity: 0 }} animate={{ opacity: .35 }} exit={{ opacity: 0 }} />}</AnimatePresence>
      <MotionCompare
        open={compareOpen}
        settings={settings}
        photos={photos}
        backgroundImage={backgroundImage}
        backgroundDark={backgroundDark}
        grainImage={grainImage}
        endHold={settings.endHold}
        t={t}
        onSelect={mode => { patchSettings({ animation: mode }); setCompareOpen(false); }}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="inspector-field"><span className="inspector-field-label">{label}</span>{children}</div>;
}

function RangeField({ label, value, min, max, step = 1, suffix = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (value: number) => void }) {
  return <div className="range-field"><div className="range-label"><span>{label}</span><strong>{value}{suffix}</strong></div><input type="range" min={min} max={max} step={step} value={value} onChange={event => onChange(Number(event.target.value))} /></div>;
}

function makeSplitOptions(value: string) {
  const text = value.replace(/\s+/g, ' ').trim().replace(/ـ/g, '');
  const rtl = /[\u0590-\u08FF]/.test(text);
  const parts = rtl ? Array.from(text) : (typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(item => item.segment) : Array.from(text));
  return parts.slice(1).map((_, index) => ({ value: String(index + 1), label: `${parts.slice(0, index + 1).join('')}  ·  ${parts.slice(index + 1).join('')}` }));
}
