import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, ChevronDown, Copy, FileImage,
  Compass, FolderOpen, Grid2X2, Home, MoreHorizontal, Plus, Search, Settings,
  Trash2, Type, Clapperboard, Clock3, Film,
} from 'lucide-react';
import type { ProjectSummary } from '../types';
import type { VideoProjectSummary } from '../video/model';
import type { LocaleStrings } from '../i18n';
import { ANIMATION_MODES } from '../data/presets';
import { GlassSurface } from './GlassSurface';

export interface RecipeCard { id: string; animation: string; ratio: string; bg: string; }

interface Props {
  t: LocaleStrings;
  projects: ProjectSummary[];
  loading: boolean;
  error: string;
  activePage: 'home' | 'templates' | 'projects' | 'settings';
  onNavigate: (page: 'home' | 'templates' | 'projects' | 'settings') => void;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onRecipe: (recipe: RecipeCard) => void;
  onImport: (file: File) => void;
  onRename: (id: string) => void;
  onDuplicate: (id: string) => void;
  onBackup: (id: string) => void;
  onDelete: (id: string) => void;
  videoProjects: VideoProjectSummary[];
  videoProjectsError: string;
  onCreateVideo: () => void;
  onOpenVideo: (id: string) => void;
}

const recipeIds = ['editorial', 'orbit', 'signal', 'cut', 'wave', 'precision'];
const recipeVisuals: Record<string, { photo: string; word: string; animation: string }> = {
  editorial: { photo: '/img/samples/1.jpg', word: 'STILL', animation: 'capsule' },
  orbit: { photo: '/img/samples/2.jpg', word: 'MOVE', animation: 'orbit' },
  signal: { photo: '/img/samples/4.jpg', word: 'SIGNAL', animation: 'scan' },
  cut: { photo: '/img/samples/3.jpg', word: 'SHIFT', animation: 'diagonal' },
  wave: { photo: '/img/samples/3.jpg', word: 'FLOW', animation: 'wave' },
  precision: { photo: '/img/samples/4.jpg', word: 'FORM', animation: 'diamond' },
};

function BrandLogo({ className = '' }: { className?: string }) {
  return <img className={`brand-logo-image ${className}`.trim()} src="/logo.png" alt="" aria-hidden="true" draggable={false} />;
}

function BottomNav({ page, t, onNavigate, onCreate }: Pick<Props, 't' | 'onNavigate' | 'onCreate'> & { page: Props['activePage'] }) {
  const items = [
    { id: 'home' as const, label: t.home, icon: Home },
    { id: 'templates' as const, label: t.templates, icon: Compass },
    { id: 'projects' as const, label: t.projects, icon: Grid2X2 },
    { id: 'settings' as const, label: t.settings, icon: Settings },
  ];

  return (
    <div className="bottom-nav-dock" role="group" aria-label="Motion Kit navigation">
      <GlassSurface className="bottom-nav-glass" radius={999}>
        <nav className="bottom-nav" aria-label="Main navigation">
          {items.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={page === id ? 'active' : ''}
              aria-label={label}
              aria-current={page === id ? 'page' : undefined}
              title={label}
              onClick={() => {
                if (id === 'projects' && page === 'projects') document.getElementById('recent-projects')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                else if (id === 'home' && page === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
                else onNavigate(id);
              }}
            >
              <Icon size={23} strokeWidth={2.15} aria-hidden="true" />
              <span className="sr-only">{label}</span>
            </button>
          ))}
        </nav>
      </GlassSurface>
      <motion.button
        type="button"
        className="bottom-nav-create"
        onClick={onCreate}
        whileTap={{ scale: 0.94 }}
        aria-label={t.newProject}
        title={t.newProject}
      >
        <Plus size={30} strokeWidth={2.1} aria-hidden="true" />
      </motion.button>
    </div>
  );
}

function AppHeader({ t, onImport, onNavigate }: Pick<Props, 't' | 'onImport' | 'onNavigate'>) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <header className="app-header">
      <button className="brand-lockup brand-lockup-button" type="button" onClick={() => onNavigate('home')}>
        <BrandLogo />
        <span dir="ltr">Motion Kit</span>
      </button>
      <div className="header-actions">
        <GlassSurface className="header-import-glass" radius={999}>
          <button className="icon-button import-button" title={t.import} onClick={() => fileRef.current?.click()}><FolderOpen size={18} /><span>{t.import}</span></button>
        </GlassSurface>
        <input ref={fileRef} type="file" accept=".wcap,.json,application/json" hidden onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) onImport(file);
          event.currentTarget.value = '';
        }} />
      </div>
    </header>
  );
}

function RecipeTile({ id, t, onClick, compact = false }: { id: string; t: LocaleStrings; onClick: () => void; compact?: boolean }) {
  const visual = recipeVisuals[id] || recipeVisuals.editorial;
  const name = t.recipeNames[id as keyof typeof t.recipeNames] || id;
  const description = t.recipeDescriptions[id as keyof typeof t.recipeDescriptions] || '';
  return (
    <motion.button
      className={`recipe-tile ${compact ? 'recipe-tile-compact' : ''}`}
      type="button"
      onClick={onClick}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.985 }}
      layout
    >
      <div className="recipe-art" style={{ backgroundImage: `url(${visual.photo})` }}>
        <div className="recipe-art-shade" />
        <div className={`recipe-word recipe-word-${visual.animation}`} dir="ltr">
          <span>{visual.word.slice(0, Math.ceil(visual.word.length / 2))}</span>
          <i />
          <span>{visual.word.slice(Math.ceil(visual.word.length / 2))}</span>
        </div>
        
        <span className="recipe-format">{visual.animation}</span>
      </div>
      <div className="recipe-info">
        <div><strong>{name}</strong>{!compact && <p>{description}</p>}</div>
      </div>
    </motion.button>
  );
}

function ProjectRow({ project, t, onOpen, onRename, onDuplicate, onBackup, onDelete }: {
  project: ProjectSummary; t: LocaleStrings; onOpen: () => void;
  onRename: () => void; onDuplicate: () => void; onBackup: () => void; onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <motion.article className="project-row" layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <button className="project-open" onClick={onOpen}>
        <div className="project-thumb">
          {project.thumbnail ? <img src={project.thumbnail} alt="" /> : <div className="project-thumb-fallback"><BrandLogo className="project-brand-logo" /></div>}
        </div>
        <div className="project-info">
          <strong dir="auto">{project.title || t.untitled}</strong>
          <span>{t.updated} · {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(project.updatedAt || Date.now())}</span>
          <small>{project.settings?.animation ? t.motionNames[project.settings.animation as keyof typeof t.motionNames] : t.motionNames.capsule} · {project.settings?.ratio || '1:1'}</small>
        </div>
        <ArrowUpRight className="project-open-arrow" size={18} />
      </button>
      <div className="project-menu-wrap">
        <button className="project-more" aria-label="Project options" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><MoreHorizontal size={20} /></button>
        <AnimatePresence>
          {menuOpen && <>
            <button className="menu-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
            <motion.div className="project-menu" initial={{ opacity: 0, scale: .96, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .96 }}>
              <button onClick={() => { setMenuOpen(false); onRename(); }}><Type size={15} />{t.rename}</button>
              <button onClick={() => { setMenuOpen(false); onDuplicate(); }}><Copy size={15} />{t.duplicate}</button>
              <button onClick={() => { setMenuOpen(false); onBackup(); }}><ArrowDownToLine size={15} />{t.backup}</button>
              <button className="danger-menu" onClick={() => { setMenuOpen(false); onDelete(); }}><Trash2 size={15} />{t.delete}</button>
            </motion.div>
          </>}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}

export function HomePage(props: Props) {
  const { t, projects, loading, error, activePage, onNavigate, onCreate, onOpen, onRecipe, onImport, onRename, onDuplicate, onBackup, onDelete, videoProjects, videoProjectsError, onCreateVideo, onOpenVideo } = props;
  const [query, setQuery] = useState('');
  const [allProjects, setAllProjects] = useState(false);
  useEffect(() => {
    if (activePage === 'projects') {
      const frame = window.requestAnimationFrame(() => document.getElementById('recent-projects')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return () => window.cancelAnimationFrame(frame);
    }
    if (activePage === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activePage]);
  const visibleProjects = projects.filter(project => project.title.toLowerCase().includes(query.toLowerCase())).slice(0, allProjects ? undefined : 5);
  return (
    <div className="app-shell" dir="ltr">
      <AppHeader t={t} onImport={onImport} onNavigate={onNavigate} />
      <main className="home-main">
        <section className="home-intro">
          <div><h1>Make words move.</h1><p>A word. A sequence of images. One considered reveal.</p></div>
        </section>

        <section className="video-studio-launch" aria-labelledby="video-studio-home-title">
          <div className="video-studio-launch-art" aria-hidden="true"><span /><span /><span /></div>
          <div className="video-studio-launch-copy">
            <span className="video-studio-eyebrow"><Clapperboard size={13} /> VIDEO STUDIO</span>
            <h2 id="video-studio-home-title">A full edit starts here.</h2>
            <p>Cut clips, shape the frame, add music and titles, then render locally with FFmpeg.</p>
            <button type="button" className="video-studio-launch-button" onClick={onCreateVideo}><Plus size={17} /> Open Video Studio <ArrowUpRight size={16} /></button>
          </div>
          <div className="video-studio-launch-meta"><span>Multi-track</span><i /> <span>Color & filters</span><i /> <span>MP4 export</span></div>
        </section>

        <section className="start-grid" aria-label="Start a project">
          <GlassSurface className="start-glass start-glass-primary" radius={22}>
            <motion.button className="start-card start-primary" onClick={onCreate} whileHover={{ y: -3 }} whileTap={{ scale: .99 }}>
              <span className="start-top"><span className="start-icon"><Plus size={22} /></span></span>
              <span className="start-title">{t.newProject}</span>
              <span className="start-bottom"><small>{t.startFromScratch}</small><ArrowUpRight size={22} /></span>
            </motion.button>
          </GlassSurface>
          <GlassSurface className="start-glass start-glass-secondary" radius={22}>
            <motion.button className="start-card start-secondary" onClick={() => onNavigate('templates')} whileHover={{ y: -3 }} whileTap={{ scale: .99 }}>
              <span className="start-top"><span className="start-icon"><Grid2X2 size={20} /></span></span>
              <span className="start-title">{t.templates}</span>
              <span className="start-bottom"><small>{t.browseTemplates}</small><ArrowUpRight size={22} /></span>
            </motion.button>
          </GlassSurface>
        </section>

        {(videoProjects.length > 0 || videoProjectsError) && <section className="video-projects-section">
          <div className="section-heading"><h2>Recent video projects</h2><span className="project-count">{videoProjects.length}</span></div>
          {videoProjectsError ? <div className="projects-state projects-error">{videoProjectsError}</div> : <div className="video-project-grid">
            {videoProjects.slice(0, 3).map(item => <button type="button" key={item.id} className="video-project-card" onClick={() => onOpenVideo(item.id)}>
              <div className="video-project-thumb">{item.thumbnail ? <img src={item.thumbnail} alt="" /> : <Film size={25} />}<span><Play size={12} fill="currentColor" /></span></div>
              <div className="video-project-copy"><strong dir="auto">{item.title}</strong><small><Clock3 size={11} /> {Math.floor(item.duration / 60)}:{String(Math.floor(item.duration % 60)).padStart(2, '0')} · {item.clipCount} clips</small></div>
              <ArrowUpRight size={16} />
            </button>)}
          </div>}
        </section>}

        <section className="quick-section">
          <div className="section-heading"><h2>{t.quickStyles}</h2></div>
          <div className="quick-modes">
            {ANIMATION_MODES.slice(0, 4).map(mode => (
              <button key={mode} className={`quick-mode quick-${mode}`} onClick={() => onRecipe({ id: 'quick', animation: mode, ratio: '1:1', bg: 'grain' })}>
                <span className="quick-glyph"><i /></span><span>{t.motionNames[mode]}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="recipes-section">
          <div className="section-heading"><h2>{t.explore}</h2><button className="text-link" onClick={() => onNavigate('templates')}>{t.viewAll}<ArrowRight size={16} /></button></div>
          <div className="recipe-grid home-recipe-grid">
            {recipeIds.slice(0, 4).map(id => <RecipeTile key={id} id={id} t={t} onClick={() => onRecipe(RECIPES_BY_ID[id]!)} />)}
          </div>
        </section>

        <section className="projects-section" id="recent-projects">
          <div className="section-heading"><h2>{t.recentProjects}</h2><span className="project-count">{t.projectCount(projects.length)}</span></div>
          <div className="project-search"><Search size={17} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={t.search} /></div>
          {loading ? <div className="projects-state"><span className="loading-dot" />{t.loadingProjects}</div> : error ? <div className="projects-state projects-error">{error}</div> : visibleProjects.length ? (
            <div className="project-list">
              {visibleProjects.map(project => <ProjectRow key={project.id} project={project} t={t} onOpen={() => onOpen(project.id)} onRename={() => onRename(project.id)} onDuplicate={() => onDuplicate(project.id)} onBackup={() => onBackup(project.id)} onDelete={() => onDelete(project.id)} />)}
              {projects.length > 5 && <button className="view-all-projects" onClick={() => setAllProjects(value => !value)}>{allProjects ? t.viewAll : `${t.viewAll} · ${projects.length - 5} more`}<ChevronDown size={16} className={allProjects ? 'rotate' : ''} /></button>}
            </div>
          ) : (
            <div className="empty-projects"><div className="empty-glyph"><FileImage size={26} /></div><strong>{t.noProjects}</strong><p>{t.noProjectsHint}</p><button className="button button-outline" onClick={onCreate}><Plus size={17} />{t.newProject}</button></div>
          )}
        </section>
      </main>
      <BottomNav page={activePage} t={t} onNavigate={onNavigate} onCreate={onCreate} />
    </div>
  );
}

export function TemplatesPage(props: Props) {
  const { t, activePage, onNavigate, onImport, onRecipe, onCreate } = props;
  return (
    <div className="app-shell" dir="ltr">
      <AppHeader t={t} onImport={onImport} onNavigate={onNavigate} />
      <main className="home-main templates-main">
        <div className="page-heading"><h1>{t.templates}</h1><p>{t.templatesIntro}</p></div>
        <div className="recipe-grid templates-grid">
          {recipeIds.map(id => <RecipeTile key={id} id={id} t={t} onClick={() => onRecipe(RECIPES_BY_ID[id]!)} />)}
        </div>
      </main>
      <BottomNav page={activePage} t={t} onNavigate={onNavigate} onCreate={onCreate} />
    </div>
  );
}

export function SettingsPage(props: Props) {
  const { t, activePage, onNavigate, onImport, onCreate } = props;
  return (
    <div className="app-shell" dir="ltr">
      <AppHeader t={t} onImport={onImport} onNavigate={onNavigate} />
      <main className="home-main settings-main">
        <div className="page-heading"><h1>{t.settings}</h1><p>{t.settingsIntro}</p></div>
        <GlassSurface className="settings-glass" radius={18}>
          <section className="settings-card settings-info-card settings-panel">
            <div className="settings-card-icon"><FileImage size={19} /></div>
            <div className="settings-card-copy"><strong>{t.localStorageTitle}</strong><p>{t.localStorageBody}</p></div>
          </section>
        </GlassSurface>
        <GlassSurface className="settings-glass" radius={18}>
          <section className="settings-card settings-info-card settings-panel">
            <div className="settings-card-icon"><Type size={19} /></div>
            <div className="settings-card-copy"><strong>Arabic-script font fallback</strong><p>Vazirmatn remains available for projects that contain right-to-left text.</p></div>
          </section>
        </GlassSurface>
        <div className="settings-version"><BrandLogo /><span>Motion Kit</span><code>0.8.0</code></div>
      </main>
      <BottomNav page={activePage} t={t} onNavigate={onNavigate} onCreate={onCreate} />
    </div>
  );
}

const RECIPES_BY_ID: Record<string, RecipeCard> = {
  editorial: { id: 'editorial', animation: 'capsule', ratio: '4:5', bg: 'grain' },
  orbit: { id: 'orbit', animation: 'orbit', ratio: '1:1', bg: 'photo' },
  signal: { id: 'signal', animation: 'scan', ratio: '16:9', bg: 'black' },
  cut: { id: 'cut', animation: 'diagonal', ratio: '9:16', bg: 'white' },
  wave: { id: 'wave', animation: 'wave', ratio: '4:5', bg: 'photo' },
  precision: { id: 'precision', animation: 'diamond', ratio: '1:1', bg: 'grain' },
};
