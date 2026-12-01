import type { ExportSettings, Ratio } from '../types';

export interface ExportProfile {
  id: 'reels' | 'portrait' | 'square' | 'landscape';
  label: string;
  description: string;
  ratio: Ratio;
  size: 1080 | 1440;
  fps: 30;
}

export const EXPORT_PROFILES: ExportProfile[];
export function resolveExportProfile(
  profileId: ExportProfile['id'],
  current: Pick<ExportSettings, 'format' | 'videoQuality' | 'stillQuality'>,
): { ratio: Ratio; exportSettings: ExportSettings } | null;
