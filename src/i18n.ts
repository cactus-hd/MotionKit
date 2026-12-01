import type { Language } from './types';

const en = {
  appName: 'Motion Kit', home: 'Home', templates: 'Templates', projects: 'Projects', settings: 'Settings',
  newProject: 'New animation', openProject: 'Open project', startFromScratch: 'Start from a blank canvas', browseTemplates: 'Browse motion recipes',
  quickStyles: 'Start with a motion style', explore: 'Explore motion recipes', recentProjects: 'Recent projects', viewAll: 'View all',
  noProjects: 'No projects yet', noProjectsHint: 'Your saved animations will appear here. Start with a word, a photo and a motion style.',
  projectCount: (n: number) => `${n} ${n === 1 ? 'project' : 'projects'}`, updated: 'Updated', untitled: 'Untitled animation',
  rename: 'Rename', duplicate: 'Duplicate', backup: 'Export project file', delete: 'Delete', confirmDelete: 'Delete this project? This cannot be undone.',
  import: 'Import project', projectImported: 'Project imported.', projectSaved: 'All changes saved', saving: 'Saving…',
  templatesIntro: 'A few considered starting points. Every setting remains editable.', settingsIntro: 'A few details about your workspace and local project storage.',
  loadingProjects: 'Loading projects…', localStorageTitle: 'Your projects stay on this device',
  localStorageBody: 'Projects and uploaded assets are stored locally in this browser. Export a project file to move it to another device.',
  back: 'Back', done: 'Done', export: 'Export', shareProject: 'Export project file', play: 'Play', pause: 'Pause', replay: 'Replay', loop: 'Loop', once: 'Play once',
  timeline: 'Timeline', photoTrack: 'Photo sequence', motionTrack: 'Motion', tools: 'Tools', text: 'Typography', motion: 'Motion', photos: 'Photos', canvas: 'Canvas', timing: 'Timing', exportStudio: 'Export',
  textLabel: 'Word or phrase', textPlaceholder: 'Type something…', splitAt: 'Reveal position', automatic: 'Auto', weight: 'Font weight', kashida: 'Letter joining',
  animationStyle: 'Animation style', motionCurve: 'Motion curve', energy: 'Energy', detail: 'Detail', angle: 'Angle',
  native: 'Native', smooth: 'Smooth', easeOut: 'Ease out', easeInOut: 'Ease in-out', snap: 'Snap', spring: 'Spring',
  photoSource: 'Photo source', samplePhotos: 'Samples', yourPhotos: 'Your photos', addPhotos: 'Add photos', noCustomPhotos: 'Add a few images to build a sequence.', removePhoto: 'Remove photo',
  aspectRatio: 'Aspect ratio', background: 'Background', backgroundGrain: 'Soft grain', backgroundPhoto: 'Photo colours', backgroundWhite: 'Paper', backgroundBlack: 'Ink', backgroundCustom: 'Custom image', backgroundColor: 'Custom colour', uploadBackground: 'Upload background', hexColor: 'HEX colour',
  font: 'Custom font', uploadFont: 'Upload font', fontLoaded: 'Custom font loaded', speed: 'Playback speed', playback: 'Playback', duration: 'Duration', seconds: 'sec',
  endHold: 'Hold after reveal', endHoldHint: 'Keep the final image and separated word on screen before the video ends.', totalRuntime: 'Total runtime', noHold: 'No hold', playbackRate: 'Playback rate', timingIntro: 'Control how long the final reveal stays visible and how quickly the sequence plays.',
  exportFormat: 'File format', gif: 'Animated GIF', webm: 'WebM video', mp4: 'MP4 video', png: 'PNG image', jpeg: 'JPEG image', webp: 'WebP image',
  resolution: 'Output width', frameRate: 'Frame rate', photoCount: 'Photo count', allPhotos: 'All photos', quality: 'Quality', standard: 'Standard', high: 'High', ultra: 'Ultra', stillQuality: 'Image quality',
  createDownload: 'Render & download', rendering: 'Rendering', cancel: 'Cancel', exportReady: 'Export ready', unsupported: 'This format is not supported by this browser.',
  outputPreview: 'Output preview', noOutput: 'Your rendered file will appear here.', reset: 'Reset settings', resetConfirm: 'Reset this animation to its defaults?', projectName: 'Project name', search: 'Search projects',
  importFailed: 'Could not import this project file.', loadFailed: 'Could not load saved projects.', exportFailed: 'Export failed. Try a lower resolution or another format.',
  motionNames: { capsule: 'Capsule', portal: 'Portal', wave: 'Wave', shutter: 'Shutter', iris: 'Iris', diamond: 'Diamond', diagonal: 'Diagonal', blinds: 'Blinds', cross: 'Cross', ripple: 'Ripple', orbit: 'Orbit', scan: 'Scan' },
  recipeNames: { editorial: 'Editorial', orbit: 'Orbit study', signal: 'Signal', cut: 'Diagonal cut', wave: 'Soft wave', precision: 'Precision' },
  recipeDescriptions: {
    editorial: 'A quiet, typographic reveal for a clean layout.', orbit: 'Photo-led movement with a little orbital detail.', signal: 'A sharp scan with a dark, focused canvas.',
    cut: 'A confident diagonal entrance for vertical formats.', wave: 'A softer reveal with flowing edges and photo colour.', precision: 'A measured geometric reveal with restrained detail.'
  }
};


export const messages = { en } as const;
export type LocaleStrings = typeof en;
export function getMessages(_language: Language = 'en'): LocaleStrings {
  return messages.en;
}
