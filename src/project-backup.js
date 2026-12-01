const FORMAT = 'word-capsule-project';
export const MAX_PROJECT_BACKUP_BYTES = 100 * 1024 * 1024;

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function blobToDataURL(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || 'application/octet-stream'};base64,${bytesToBase64(bytes)}`;
}

function dataURLToBlob(value, expectedPrefix = '') {
  if (typeof value !== 'string' || !value.startsWith('data:') || !value.includes(';base64,')) {
    throw new Error('The project backup contains an invalid asset.');
  }
  const [header, payload] = value.split(',', 2);
  const mime = header.slice(5).split(';')[0];
  if (expectedPrefix && !mime.startsWith(expectedPrefix)) throw new Error('The project backup contains an invalid asset type.');
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

export async function createProjectBackupBlob(project) {
  const photos = await Promise.all((project.photos || []).map(async photo => ({
    id: photo.id || null,
    pos: photo.pos || [.5, .5],
    focus: photo.focus || null,
    zoom: photo.zoom || 1,
    dataUrl: photo.blob ? await blobToDataURL(photo.blob) : null,
  })));
  const background = project.background?.blob
    ? { name: project.background.name || '', dataUrl: await blobToDataURL(project.background.blob) }
    : null;
  const font = project.font?.buffer
    ? { name: project.font.name || '', dataUrl: await blobToDataURL(new Blob([project.font.buffer], { type: 'application/octet-stream' })) }
    : null;
  const payload = {
    format: FORMAT,
    version: 1,
    project: { ...project, language: 'en', photos, background, font },
  };
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

export async function readProjectBackupFile(file, options = {}) {
  const maxBytes = options.maxBytes || MAX_PROJECT_BACKUP_BYTES;
  if (!file || file.size > maxBytes) throw new Error('The project backup is too large.');
  const payload = JSON.parse(await file.text());
  if (payload?.format !== FORMAT || payload?.version !== 1 || !payload.project || typeof payload.project !== 'object') {
    throw new Error('This is not a supported Motion Kit project backup. Legacy Word & Capsule backups are supported too.');
  }
  const source = payload.project;
  if (!source.settings || typeof source.settings !== 'object' || Array.isArray(source.settings)) {
    throw new Error('The project backup is missing its settings.');
  }
  const photos = await Promise.all((Array.isArray(source.photos) ? source.photos : []).map(async photo => {
    if (!photo?.dataUrl) return null;
    return {
      blob: dataURLToBlob(photo.dataUrl, 'image/'),
      id: typeof photo.id === 'string' && photo.id.length <= 120 ? photo.id : undefined,
      pos: Array.isArray(photo.pos) && photo.pos.length === 2 ? photo.pos : [.5, .5],
      focus: Array.isArray(photo.focus) && photo.focus.length === 2 ? photo.focus : null,
      zoom: Number.isFinite(Number(photo.zoom)) ? Math.max(1, Math.min(3, Number(photo.zoom))) : 1,
    };
  }));
  const background = source.background?.dataUrl
    ? { blob: dataURLToBlob(source.background.dataUrl, 'image/'), name: String(source.background.name || '') }
    : null;
  const fontBlob = source.font?.dataUrl ? dataURLToBlob(source.font.dataUrl) : null;
  const title = String(source.title || options.fallbackTitle || 'Untitled project').slice(0, 90);
  return {
    ...source,
    language: 'en',
    id: options.newId,
    title: `${title} — ${options.importSuffix || 'import'}`,
    manualTitle: true,
    updatedAt: Date.now(),
    photos: photos.filter(Boolean),
    background,
    font: fontBlob ? { buffer: await fontBlob.arrayBuffer(), name: String(source.font.name || '') } : null,
    version: 2,
  };
}
