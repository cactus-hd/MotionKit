import type { PhotoAsset } from '../types';

export const DEFAULT_PHOTO_SET: Array<{ src: string; pos: [number, number]; focus?: [number, number] }> = [
  { src: '/img/samples/1.jpg', pos: [0.5, 0.5], focus: [0.275, 0.5] },
  { src: '/img/samples/2.jpg', pos: [0.5, 0.4] },
  { src: '/img/samples/3.jpg', pos: [0.5, 0.45] },
  { src: '/img/samples/4.jpg', pos: [0.5, 0.5] },
];

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${src}`));
    image.decoding = 'async';
    image.src = src;
  });
}

export async function loadDefaultPhotos(): Promise<PhotoAsset[]> {
  const entries = DEFAULT_PHOTO_SET;
  const assets = await Promise.all(entries.map(async (entry, index) => {
    const img = await loadImage(entry.src);
    return {
      id: `sample-${index + 1}`,
      img,
      src: entry.src,
      name: `Sample ${index + 1}`,
      pos: entry.pos,
      focus: entry.focus || null,
      isDefault: true,
    } satisfies PhotoAsset;
  }));
  return assets;
}

export async function loadBlobPhoto(blob: Blob, name: string, position: [number, number] = [0.5, 0.5], focus: [number, number] | null = null, zoom = 1, id?: string): Promise<PhotoAsset> {
  const src = URL.createObjectURL(blob);
  try {
    const img = await loadImage(src);
    return { id: id || crypto.randomUUID(), img, src, name, blob, pos: position, focus, zoom: Number.isFinite(zoom) ? Math.max(1, Math.min(3, zoom)) : 1, isDefault: false };
  } catch (error) {
    URL.revokeObjectURL(src);
    throw error;
  }
}

export function revokePhotoAssets(photos: PhotoAsset[]) {
  photos.forEach(photo => {
    if (!photo.isDefault && photo.src.startsWith('blob:')) URL.revokeObjectURL(photo.src);
  });
}

export async function imageLooksDark(image: HTMLImageElement): Promise<boolean> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(image, 0, 0, 24, 24);
  const pixels = ctx.getImageData(0, 0, 24, 24).data;
  let luminance = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    luminance += 0.2126 * pixels[index]! + 0.7152 * pixels[index + 1]! + 0.0722 * pixels[index + 2]!;
  }
  return luminance / (pixels.length / 4) < 120;
}
