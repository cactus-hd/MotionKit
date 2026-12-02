import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { HomePage, SettingsPage, TemplatesPage } from './components/HomePage';
import type { RecipeCard } from './components/HomePage';
import { EditorPage } from './components/EditorPage';
import { VideoStudioPage } from './components/VideoStudioPage';
import { VideoProjectStore } from './video/store';
import type { VideoProjectSummary } from './video/model';
import { DEFAULT_EXPORT, DEFAULT_SETTINGS, RECIPES } from './data/presets';
import { loadBlobPhoto, loadDefaultPhotos, loadImage, imageLooksDark, revokePhotoAssets } from './engine/assets';
import { clampEndHold, drawFrame, normalizeHexColor, PRE } from './engine/renderer.js';
import { normalizeTextCustomization } from './engine/text-style.js';
import { downloadExport, renderExport } from './engine/exporter';
import { ProjectStore, createProjectId } from './project-store.js';
import { createProjectBackupBlob, readProjectBackupFile } from './project-backup.js';
import { enqueueSerial } from './serial-queue.js';
import { createEditorDocument, createHistoryState, editorHistoryReducer, moveItem, normalizePhotoFrame } from './editor-history.js';
import { getMessages } from './i18n';
import type { ExportProgress, ExportResult } from './engine/exporter';
import type { ExportSettings, Language, PhotoAsset, PhotoFrameSettings, ProjectRecord, ProjectSettings, ProjectSummary } from './types';
import './styles.css';

 type Page = 'home' | 'templates' | 'projects' | 'settings' | 'editor' | 'video-studio';

const safeId = () => globalThis.crypto?.randomUUID?.() || `project-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const wordFor = (_language: Language) => 'MOTION';
const isAnimation = (value: unknown): value is ProjectSettings['animation'] => ['capsule', 'portal', 'wave', 'shutter', 'iris', 'diamond', 'diagonal', 'blinds', 'cross', 'ripple', 'orbit', 'scan'].includes(String(value));

function createThumbnail(settings: ProjectSettings, photos: PhotoAsset[], backgroundImage: HTMLImageElement | null, backgroundDark: boolean, grainImage: HTMLImageElement | null) {
  if (!photos.length || !grainImage) return '';
  const [ratioW, ratioH] = settings.ratio.split(':').map(Number);
  const width = 560;
  const height = Math.round(width * Number(ratioH) / Number(ratioW));
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return '';
  drawFrame(context, width, height, PRE + 1.25, { settings, photos, backgroundImage, backgroundDark, grainImage });
  try { return canvas.toDataURL('image/jpeg', 0.78); } catch { return ''; }
}

function makeExportSettings(value: Record<string, unknown> | undefined): ExportSettings {
  const raw = value || {};
  const format = ['gif', 'webm', 'mp4', 'png', 'jpeg', 'webp'].includes(String(raw.format)) ? raw.format as ExportSettings['format'] : 'gif';
  const size = Number(raw.size ?? raw.gifSize ?? 1080);
  const fps = Number(raw.fps ?? raw.gifFps ?? 50);
  const countRaw = raw.count ?? raw.gifCount ?? 'all';
  return {
    ...DEFAULT_EXPORT,
    format,
    size: [480, 720, 1080, 1440, 2160].includes(size) ? size : 1080,
    fps: [25, 30, 50].includes(fps) ? fps : 50,
    count: countRaw === 3 || countRaw === '3' ? 3 : countRaw === 5 || countRaw === '5' ? 5 : 'all',
    videoQuality: ['standard', 'high', 'ultra'].includes(String(raw.videoQuality)) ? raw.videoQuality as ExportSettings['videoQuality'] : 'high',
    stillQuality: Math.max(50, Math.min(100, Number(raw.stillQuality ?? 92))),
  };
}

function App() {
  const language: Language = 'en';
  const t = getMessages('en');
  const [page, setPage] = useState<Page>('home');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState('');
  const [videoProjectId, setVideoProjectId] = useState<string | null>(null);
  const [videoProjects, setVideoProjects] = useState<VideoProjectSummary[]>([]);
  const [videoProjectsError, setVideoProjectsError] = useState('');
  const [editorHistory, dispatchEditorHistory] = useReducer(
    editorHistoryReducer,
    undefined,
    () => createHistoryState(createEditorDocument({ ...DEFAULT_SETTINGS, text: wordFor(language) })),
  );
  const { settings, photoFrames, photoOrder } = editorHistory.present;
  const setSettings = useCallback((update: ProjectSettings | ((previous: ProjectSettings) => ProjectSettings)) => {
    dispatchEditorHistory({ type: 'update', field: 'settings', update, group: 'settings' });
  }, []);
  const setPhotoFrames = useCallback((update: Record<string, PhotoFrameSettings> | ((previous: Record<string, PhotoFrameSettings>) => Record<string, PhotoFrameSettings>), group = 'photo-frames') => {
    dispatchEditorHistory({ type: 'update', field: 'photoFrames', update, group });
  }, []);
  const setPhotoOrder = useCallback((update: string[] | ((previous: string[]) => string[])) => {
    dispatchEditorHistory({ type: 'update', field: 'photoOrder', update, group: 'photo-order' });
  }, []);
  const resetEditorDocument = useCallback((document: ReturnType<typeof createEditorDocument>) => {
    dispatchEditorHistory({ type: 'reset', document });
  }, []);
  const undoEditor = useCallback(() => dispatchEditorHistory({ type: 'undo' }), []);
  const redoEditor = useCallback(() => dispatchEditorHistory({ type: 'redo' }), []);
  const canUndo = editorHistory.past.length > 0;
  const canRedo = editorHistory.future.length > 0;
  const [exportSettings, setExportSettings] = useState<ExportSettings>({ ...DEFAULT_EXPORT });
  const [defaultPhotos, setDefaultPhotos] = useState<PhotoAsset[]>([]);
  const [customPhotos, setCustomPhotos] = useState<PhotoAsset[]>([]);
  const [useMine, setUseMine] = useState(false);
  const [grainImage, setGrainImage] = useState<HTMLImageElement | null>(null);
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [backgroundBlob, setBackgroundBlob] = useState<Blob | null>(null);
  const [backgroundName, setBackgroundName] = useState('');
  const [backgroundDark, setBackgroundDark] = useState(false);
  
  const [customFontName, setCustomFontName] = useState('');
  const [customFontBuffer, setCustomFontBuffer] = useState<ArrayBuffer | null>(null);
  const [customFontFace, setCustomFontFace] = useState<FontFace | null>(null);
  const [speed, setSpeed] = useState(1);
  const [looping, setLooping] = useState(true);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState(wordFor(language));
  const [manualTitle, setManualTitle] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [seekToken, setSeekToken] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const backgroundUrlRef = useRef('');
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const customPhotosRef = useRef<PhotoAsset[]>(customPhotos);
  const activePhotos = useMemo(() => {
    const source = useMine && customPhotos.length ? customPhotos : defaultPhotos;
    const order = new Map(photoOrder.map((id, index) => [id, index]));
    return source
      .slice()
      .sort((a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER))
      .map(photo => {
        const frame = photoFrames[photo.id];
        if (!frame) return photo;
        return { ...photo, pos: frame.pos || photo.pos, zoom: frame.zoom ?? photo.zoom ?? 1, focus: Object.prototype.hasOwnProperty.call(frame, 'focus') ? frame.focus : photo.focus };
      });
  }, [useMine, customPhotos, defaultPhotos, photoFrames, photoOrder]);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true); setProjectsError('');
    try {
      const saved = await ProjectStore.list() as ProjectRecord[];
      const summaries = saved.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map(project => ({
        id: project.id, title: project.title || t.untitled,
        language: 'en' as const,
        updatedAt: project.updatedAt || Date.now(), thumbnail: project.thumbnail,
        settings: project.settings,
      }));
      setProjects(summaries);
    } catch (error) {
      setProjectsError(error instanceof Error ? error.message : t.loadFailed);
    } finally { setProjectsLoading(false); }
  }, [t.loadFailed, t.untitled]);

  useEffect(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    try { localStorage.removeItem('wcap-language'); } catch { /* storage is optional */ }
  }, []);

  useEffect(() => {
    let alive = true;
    void loadImage('/img/grain.jpg').then(image => { if (alive) setGrainImage(image); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    void loadDefaultPhotos().then(assets => {
      if (!alive) { revokePhotoAssets(assets); return; }
      setDefaultPhotos(assets);
    }).catch(error => setToast({ message: error instanceof Error ? error.message : 'Sample images could not be loaded.', error: true }));
    return () => { alive = false; };
  }, []);

  useEffect(() => { void refreshProjects(); }, [refreshProjects]);

  const refreshVideoProjects = useCallback(async () => {
    try { setVideoProjects(await VideoProjectStore.list()); setVideoProjectsError(''); }
    catch (error) { setVideoProjectsError(error instanceof Error ? error.message : 'Video projects could not be loaded.'); }
  }, []);

  useEffect(() => { void refreshVideoProjects(); }, [refreshVideoProjects]);

  const handleVideoSaved = useCallback((summary: VideoProjectSummary) => {
    setVideoProjects(current => [summary, ...current.filter(item => item.id !== summary.id)]
      .sort((a, b) => b.updatedAt - a.updatedAt));
  }, []);

  useEffect(() => {
    if (page !== 'editor' || !projectId || !grainImage || !activePhotos.length) return;
    const timer = window.setTimeout(() => { void saveCurrentProject(); }, 550);
    return () => window.clearTimeout(timer);
  // Save after any project state change. The callback reads the current React state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, projectId, language, settings, photoFrames, photoOrder, exportSettings, defaultPhotos, customPhotos, useMine, backgroundBlob, backgroundName, customFontBuffer, customFontName, speed, looping, projectName, manualTitle, grainImage, backgroundImage, backgroundDark]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => { customPhotosRef.current = customPhotos; }, [customPhotos]);

  // Keep the user's uploaded-photo array in the same order as history so a
  // source switch or Undo followed by Save cannot silently reorder their assets.
  useEffect(() => {
    if (!photoOrder.length || customPhotos.length < 2) return;
    const order = new Map(photoOrder.map((id, index) => [id, index]));
    const ordered = customPhotos.slice().sort((a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    if (ordered.every((photo, index) => photo.id === customPhotos[index]?.id)) return;
    setCustomPhotos(ordered);
  }, [photoOrder, customPhotos]);

  useEffect(() => () => {
    revokePhotoAssets(customPhotosRef.current);
    if (backgroundUrlRef.current) URL.revokeObjectURL(backgroundUrlRef.current);
  }, []);

  useEffect(() => () => {
    if (customFontFace) document.fonts.delete(customFontFace);
  }, [customFontFace]);

  useEffect(() => {
    if (!manualTitle) setProjectName((settings.text || t.untitled).slice(0, 90));
  }, [settings.text, manualTitle, t.untitled]);

  const saveCurrentProject = async (refreshList = false) => {
    if (!projectId) return;
    try {
      setSaveStatus(t.saving);
      // Keep uploaded assets with the project even when the current preview is switched to sample photos.
      const customPhotoRecords = customPhotos.filter(photo => !photo.isDefault && photo.blob).map(photo => ({ id: photo.id, blob: photo.blob!, pos: photo.pos, focus: photo.focus || null, zoom: photo.zoom || 1 }));
      const record: ProjectRecord = {
        id: projectId,
        title: (projectName || settings.text || t.untitled).slice(0, 90),
        language, manualTitle, settings,
        photos: customPhotoRecords,
        photoFrames, photoOrder: activePhotos.map(photo => photo.id),
        useMine,
        speed, looping,
        export: exportSettings,
        background: backgroundBlob ? { blob: backgroundBlob, name: backgroundName } : null,
        font: customFontBuffer ? { buffer: customFontBuffer, name: customFontName } : null,
        thumbnail: createThumbnail(settings, activePhotos, backgroundImage, backgroundDark, grainImage),
        updatedAt: Date.now(), version: 9,
      };
      await enqueueSerial(saveQueueRef, () => ProjectStore.put(record));
      setSaveStatus(t.projectSaved);
      if (refreshList) await refreshProjects();
    } catch (error) {
      setSaveStatus(error instanceof Error ? error.message : 'Save failed');
    }
  };

  const clearCustomAssets = () => {
    revokePhotoAssets(customPhotos); setCustomPhotos([]); setUseMine(false);
    if (backgroundUrlRef.current) URL.revokeObjectURL(backgroundUrlRef.current);
    backgroundUrlRef.current = ''; setBackgroundImage(null); setBackgroundBlob(null); setBackgroundName(''); setBackgroundDark(false);
    if (customFontFace) document.fonts.delete(customFontFace);
    setCustomFontFace(null); setCustomFontBuffer(null); setCustomFontName('');
  };

  const resetCurrentProject = () => {
    if (!window.confirm(t.resetConfirm)) return;
    clearCustomAssets();
    resetEditorDocument(createEditorDocument({ ...DEFAULT_SETTINGS, text: wordFor(language), family: DEFAULT_SETTINGS.family, motion: { ...DEFAULT_SETTINGS.motion } }, {}, []));
    setExportSettings({ ...DEFAULT_EXPORT }); setSpeed(1); setLooping(true); setCurrentTime(0); setSeekToken(value => value + 1); setPlaying(true); setExportResult(null);
    setProjectName(wordFor(language)); setManualTitle(false);
  };

  const createProject = async (recipe?: RecipeCard) => {
    if (!defaultPhotos.length) {
      try { const assets = await loadDefaultPhotos(); setDefaultPhotos(assets); }
      catch (error) { setToast({ message: error instanceof Error ? error.message : t.loadFailed, error: true }); return; }
    }
    clearCustomAssets();
    const nextSettings: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      text: wordFor(language), family: DEFAULT_SETTINGS.family, motion: { ...DEFAULT_SETTINGS.motion },
    };
    if (recipe) {
      nextSettings.animation = isAnimation(recipe.animation) ? recipe.animation : 'capsule';
      nextSettings.ratio = recipe.ratio as ProjectSettings['ratio'];
      nextSettings.bg = recipe.bg as ProjectSettings['bg'];
      const details = RECIPES.find(item => item.id === recipe.id);
      if (details) nextSettings.motion = { ...details.motion };
    }
    resetEditorDocument(createEditorDocument(nextSettings, {}, [])); setExportSettings({ ...DEFAULT_EXPORT }); setSpeed(1); setLooping(true);
    setProjectId(createProjectId()); setProjectName(nextSettings.text); setManualTitle(false);
    setCurrentTime(0); setSeekToken(value => value + 1); setPlaying(true); setExportResult(null); setSaveStatus(t.saving);
    setPage('editor');
  };

  const openProject = async (id: string) => {
    try {
      const record = await ProjectStore.get(id) as ProjectRecord | undefined;
      if (!record) { await refreshProjects(); return; }
      clearCustomAssets();
      // Legacy project text and uploaded fonts are preserved; the studio UI is English-only.
      const savedSettings = { ...DEFAULT_SETTINGS, ...(record.settings || {}), motion: { ...DEFAULT_SETTINGS.motion, ...(record.settings?.motion || {}) } } as ProjectSettings;
      Object.assign(savedSettings, normalizeTextCustomization(savedSettings));
      if (!isAnimation(savedSettings.animation)) savedSettings.animation = 'capsule';
      savedSettings.family = DEFAULT_SETTINGS.family;
      if (record.font?.buffer) {
        const face = new FontFace('UserFont', record.font.buffer, { weight: '900' });
        await face.load(); document.fonts.add(face);
        setCustomFontFace(face); setCustomFontBuffer(record.font.buffer); setCustomFontName(record.font.name || 'Custom font');
        savedSettings.family = '"UserFont", "Vazirmatn", sans-serif';
      }
      savedSettings.backgroundColor = normalizeHexColor(savedSettings.backgroundColor, DEFAULT_SETTINGS.backgroundColor);
      savedSettings.endHold = clampEndHold(savedSettings.endHold);
      const restoredFrames = Object.fromEntries(Object.entries(record.photoFrames || {}).slice(0, 100).map(([id, frame]) => [id.slice(0, 120), normalizePhotoFrame(frame)]));
      const restoredOrder = Array.isArray(record.photoOrder) ? record.photoOrder.filter((id): id is string => typeof id === 'string' && id.length <= 120).slice(0, 100) : [];
      resetEditorDocument(createEditorDocument(savedSettings, restoredFrames, restoredOrder));
      setExportSettings(makeExportSettings(record.export as unknown as Record<string, unknown>));
      const savedSpeed = Number(record.speed);
      setSpeed(Number.isFinite(savedSpeed) ? Math.max(0.25, Math.min(2.5, savedSpeed)) : 1);
      setLooping(record.looping !== false);
      setProjectId(record.id); setProjectName(record.title || savedSettings.text || t.untitled); setManualTitle(!!record.manualTitle);
      setCurrentTime(0); setSeekToken(value => value + 1); setPlaying(true); setExportResult(null);

      if (record.background?.blob) {
        const objectUrl = URL.createObjectURL(record.background.blob);
        backgroundUrlRef.current = objectUrl;
        const image = await loadImage(objectUrl);
        setBackgroundImage(image); setBackgroundDark(await imageLooksDark(image));
        setBackgroundBlob(record.background.blob); setBackgroundName(record.background.name || 'Background');
      }
      const loaded = await Promise.all((record.photos || []).map(photo => loadBlobPhoto(photo.blob, 'Uploaded image', photo.pos || [0.5, 0.5], photo.focus || null, photo.zoom || 1, photo.id)));
      setCustomPhotos(loaded); setUseMine(!!record.useMine);
      setPage('editor');
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : 'Could not open this project.', error: true });
    }
  };

  const finishEditing = async () => {
    setPlaying(false);
    await saveCurrentProject(true);
    setProjectId(null); setPage('home');
    await refreshProjects();
  };

  const chooseRecipe = (recipe: RecipeCard) => { void createProject(recipe); };

  const uploadPhotos = async (files: File[]) => {
    const valid = files.filter(file => file.type.startsWith('image/'));
    if (!valid.length) return;
    try {
      const added = await Promise.all(valid.map(file => loadBlobPhoto(file, file.name)));
      setCustomPhotos(previous => [...previous, ...added]); setUseMine(true); setToast({ message: `${added.length} image${added.length === 1 ? '' : 's'} added.` });
    } catch (error) { setToast({ message: error instanceof Error ? error.message : 'Could not load image.', error: true }); }
  };

  const removePhoto = (id: string) => {
    setPhotoFrames(previous => { const next = { ...previous }; delete next[id]; return next; }, `photo:${id}`);
    setPhotoOrder(previous => previous.filter(photoId => photoId !== id));
    setCustomPhotos(previous => {
      const target = previous.find(photo => photo.id === id);
      if (target?.src.startsWith('blob:')) URL.revokeObjectURL(target.src);
      return previous.filter(photo => photo.id !== id);
    });
  };

  const updatePhotoFrame = (id: string, patch: Partial<PhotoFrameSettings>) => {
    const photo = activePhotos.find(item => item.id === id);
    if (!photo) return;
    setPhotoFrames(previous => {
      const current = previous[id] || { pos: photo.pos, zoom: photo.zoom || 1, focus: photo.focus || null };
      const next = normalizePhotoFrame({ ...current, ...patch }, photo);
      return { ...previous, [id]: next };
    }, `photo:${id}`);
  };

  const reorderPhotos = (fromIndex: number, toIndex: number) => {
    const currentIds = activePhotos.map(photo => photo.id);
    const nextIds = moveItem(currentIds, fromIndex, toIndex);
    if (nextIds.every((id, index) => id === currentIds[index])) return;
    setPhotoOrder(nextIds);
    if (useMine && customPhotos.length) {
      const customById = new Map(customPhotos.map(photo => [photo.id, photo]));
      setCustomPhotos(nextIds.map(id => customById.get(id)).filter((photo): photo is PhotoAsset => !!photo));
    }
  };

  const uploadBackground = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    try {
      if (backgroundUrlRef.current) URL.revokeObjectURL(backgroundUrlRef.current);
      const objectUrl = URL.createObjectURL(file); backgroundUrlRef.current = objectUrl;
      const image = await loadImage(objectUrl);
      setBackgroundImage(image); setBackgroundBlob(file); setBackgroundName(file.name); setBackgroundDark(await imageLooksDark(image));
      setSettings(previous => ({ ...previous, bg: 'custom' }));
    } catch (error) { setToast({ message: error instanceof Error ? error.message : 'Could not load background.', error: true }); }
  };

  const uploadFont = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const face = new FontFace('UserFont', buffer, { weight: '900' });
      await face.load();
      if (customFontFace) document.fonts.delete(customFontFace);
      document.fonts.add(face); setCustomFontFace(face); setCustomFontBuffer(buffer); setCustomFontName(file.name);
      setSettings(previous => ({ ...previous, family: '"UserFont", "Vazirmatn", sans-serif' }));
      setToast({ message: t.fontLoaded });
    } catch { setToast({ message: 'Could not load this font file.', error: true }); }
  };

  const importProject = async (file: File) => {
    try {
      const imported = await readProjectBackupFile(file, { newId: safeId(), importSuffix: 'imported', fallbackTitle: t.untitled }) as ProjectRecord;
      imported.language = 'en';
      imported.version = 9;
      await ProjectStore.put(imported);
      await refreshProjects();
      await openProject(imported.id);
      setToast({ message: t.projectImported });
    } catch (error) { setToast({ message: error instanceof Error ? error.message : t.importFailed, error: true }); }
  };

  const renameProject = async (id: string) => {
    const current = await ProjectStore.get(id) as ProjectRecord | undefined;
    if (!current) return;
    const next = window.prompt(t.projectName, current.title);
    if (!next?.trim()) return;
    await ProjectStore.put({ ...current, title: next.trim().slice(0, 90), manualTitle: true, updatedAt: Date.now() });
    await refreshProjects();
    if (projectId === id) { setProjectName(next.trim()); setManualTitle(true); }
  };

  const duplicateProject = async (id: string) => {
    const current = await ProjectStore.get(id) as ProjectRecord | undefined;
    if (!current) return;
    const duplicate = { ...current, id: safeId(), title: `${current.title || t.untitled} copy`, manualTitle: true, updatedAt: Date.now(), version: 9 };
    await ProjectStore.put(duplicate); await refreshProjects();
  };

  const backupProject = async (id: string) => {
    try {
      const record = await ProjectStore.get(id) as ProjectRecord | undefined;
      if (!record) return;
      const blob = await createProjectBackupBlob(record);
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `${(record.title || 'motion-kit').replace(/[^a-z0-9-_]+/gi, '-')}.wcap`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (error) { setToast({ message: error instanceof Error ? error.message : 'Could not export project file.', error: true }); }
  };

  const deleteProject = async (id: string) => {
    if (!window.confirm(t.confirmDelete)) return;
    await ProjectStore.remove(id); if (projectId === id) { setProjectId(null); setPage('home'); }
    await refreshProjects();
  };

  const exportAnimation = async () => {
    if (!activePhotos.length || exporting) return;
    const controller = new AbortController(); abortRef.current = controller;
    setExporting(true); setExportProgress({ progress: 0, phase: 'rendering' }); setExportResult(null);
    try {
      const result = await renderExport({
        settings, photos: activePhotos,
        render: { backgroundImage, backgroundDark, grainImage: grainImage || undefined },
        exportSettings, speed, currentTime,
        signal: controller.signal,
        onProgress: setExportProgress,
      });
      setExportResult(result);
      downloadExport(result, settings.text, settings.ratio);
      setToast({ message: `${result.format.toUpperCase()} · ${result.width} × ${result.height} · ${(result.blob.size / 1048576).toFixed(1)} MB` });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setToast({ message: error instanceof Error ? error.message : t.exportFailed, error: true });
    } finally { setExporting(false); abortRef.current = null; }
  };

  const handleSeek = (time: number) => { setCurrentTime(time); setSeekToken(value => value + 1); };

  const pageProps = {
    t, projects, loading: projectsLoading, error: projectsError,
    activePage: page === 'editor' || page === 'video-studio' ? 'home' as const : page,
    onNavigate: (next: 'home' | 'templates' | 'projects' | 'settings') => setPage(next),
    onCreate: () => void createProject(), onOpen: (id: string) => void openProject(id),
    onRecipe: chooseRecipe, onImport: (file: File) => void importProject(file),
    onRename: (id: string) => void renameProject(id), onDuplicate: (id: string) => void duplicateProject(id),
    onBackup: (id: string) => void backupProject(id), onDelete: (id: string) => void deleteProject(id),
    videoProjects, videoProjectsError,
    onCreateVideo: () => { setVideoProjectId(null); setPage('video-studio'); },
    onOpenVideo: (id: string) => { setVideoProjectId(id); setPage('video-studio'); },
  };

  return (
    <>
      <AnimatePresence mode="wait">
        {page === 'video-studio' ? (
          <motion.div key="video-studio" className="page-transition" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <VideoStudioPage projectId={videoProjectId} onExit={() => { setPage('home'); void refreshVideoProjects(); }} onSaved={handleVideoSaved} />
          </motion.div>
        ) : page === 'editor' ? (
          <motion.div key="editor" className="page-transition" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <EditorPage
              t={t} settings={settings} setSettings={setSettings}
              exportSettings={exportSettings} setExportSettings={setExportSettings}
              activePhotos={activePhotos} customPhotos={customPhotos} useMine={useMine} setUseMine={setUseMine}
              onUploadPhotos={uploadPhotos} onRemovePhoto={removePhoto} onUpdatePhotoFrame={updatePhotoFrame} onReorderPhotos={reorderPhotos}
              backgroundImage={backgroundImage} backgroundDark={backgroundDark} grainImage={grainImage}
              onUploadBackground={uploadBackground} customFontName={customFontName} onUploadFont={uploadFont}
              speed={speed} setSpeed={setSpeed} looping={looping} setLooping={setLooping}
              projectName={projectName} setProjectName={value => { setProjectName(value); setManualTitle(true); }}
              onDone={() => void finishEditing()} onBackup={() => { if (projectId) void backupProject(projectId); }} onReset={resetCurrentProject}
              onUndo={undoEditor} onRedo={redoEditor} canUndo={canUndo} canRedo={canRedo} onSave={() => void saveCurrentProject(true)}
              currentTime={currentTime} onTime={setCurrentTime} seekToken={seekToken} onSeek={handleSeek}
              playing={playing} setPlaying={setPlaying} onExport={() => void exportAnimation()}
              onCancelExport={() => abortRef.current?.abort()} exportProgress={exportProgress}
              exporting={exporting} exportResult={exportResult} saveStatus={saveStatus}
            />
          </motion.div>
        ) : page === 'templates' ? (
          <motion.div key="templates" className="page-transition" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><TemplatesPage {...pageProps} /></motion.div>
        ) : page === 'settings' ? (
          <motion.div key="settings" className="page-transition" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><SettingsPage {...pageProps} /></motion.div>
        ) : (
          <motion.div key="home" className="page-transition" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><HomePage {...pageProps} /></motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{toast && <motion.div className={`toast-message ${toast.error ? 'is-error' : ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}><span>{toast.error ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}</span>{toast.message}<button onClick={() => setToast(null)} aria-label="Dismiss">×</button></motion.div>}</AnimatePresence>
    </>
  );
}

export default App;
