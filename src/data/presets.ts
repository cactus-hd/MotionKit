import type { AnimationKind, BackgroundMode, CurveKind, ProjectSettings, Ratio } from '../types';

export interface Recipe {
  id: string;
  animation: AnimationKind;
  ratio: Ratio;
  bg: BackgroundMode;
  motion: ProjectSettings['motion'];
}

export const RECIPES: Recipe[] = [
  { id: 'editorial', animation: 'capsule', ratio: '4:5', bg: 'grain', motion: { curve: 'native', energy: 42, detail: 24, angle: 8 } },
  { id: 'orbit', animation: 'orbit', ratio: '1:1', bg: 'photo', motion: { curve: 'smooth', energy: 66, detail: 72, angle: 18 } },
  { id: 'signal', animation: 'scan', ratio: '16:9', bg: 'black', motion: { curve: 'snap', energy: 88, detail: 82, angle: 0 } },
  { id: 'cut', animation: 'diagonal', ratio: '9:16', bg: 'white', motion: { curve: 'easeOut', energy: 78, detail: 56, angle: 28 } },
  { id: 'wave', animation: 'wave', ratio: '4:5', bg: 'photo', motion: { curve: 'smooth', energy: 36, detail: 48, angle: 0 } },
  { id: 'precision', animation: 'diamond', ratio: '1:1', bg: 'grain', motion: { curve: 'easeInOut', energy: 50, detail: 68, angle: 0 } },
];

export const QUICK_MODES: AnimationKind[] = ['capsule', 'portal', 'wave', 'shutter'];

export const DEFAULT_SETTINGS: ProjectSettings = {
  text: 'MOTION', splitAt: 'auto', weight: 900, kashida: 2, ratio: '1:1',
  textColor: 'auto', wordColors: {}, italic: false, textEffect: 'none', textEffectAmount: 4,
  textAlignX: 'center', textAlignY: 'center',
  bg: 'grain', backgroundColor: '#252b35', endHold: 3, animation: 'capsule', family: '"Ravi", "Vazirmatn", sans-serif',
  motion: { curve: 'native', energy: 55, detail: 45, angle: 18 },
};

export const DEFAULT_EXPORT = {
  format: 'gif' as const, videoQuality: 'high' as const, stillQuality: 92,
  size: 1080, fps: 50, count: 'all' as const,
};

export const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const CURVE_OPTIONS: CurveKind[] = ['native', 'smooth', 'easeOut', 'easeInOut', 'snap', 'spring'];
export const ANIMATION_MODES: AnimationKind[] = ['capsule', 'portal', 'wave', 'shutter', 'iris', 'diamond', 'diagonal', 'blinds', 'cross', 'ripple', 'orbit', 'scan'];
export const RATIO_OPTIONS: Ratio[] = ['1:1', '4:5', '9:16', '16:9'];
