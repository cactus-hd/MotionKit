export type Language = 'en';
export type Ratio = '1:1' | '4:5' | '9:16' | '16:9';
export type BackgroundMode = 'grain' | 'photo' | 'white' | 'black' | 'custom' | 'color';
export type AnimationKind = 'capsule' | 'portal' | 'wave' | 'shutter' | 'iris' | 'diamond' | 'diagonal' | 'blinds' | 'cross' | 'ripple' | 'orbit' | 'scan';
export type CurveKind = 'native' | 'smooth' | 'easeOut' | 'easeInOut' | 'snap' | 'spring';
export type ExportFormat = 'gif' | 'webm' | 'mp4' | 'png' | 'jpeg' | 'webp';
export type ToolTab = 'text' | 'motion' | 'photos' | 'canvas' | 'timing' | 'export';
export type TextEffect = 'none' | 'blur' | 'glow' | 'shadow' | 'outline';
export type TextHorizontalAlign = 'left' | 'center' | 'right';
export type TextVerticalAlign = 'top' | 'center' | 'bottom';

export interface MotionSettings { curve: CurveKind; energy: number; detail: number; angle: number; }
export interface ProjectSettings {
  text: string; splitAt: string; weight: number; kashida: number; ratio: Ratio;
  textColor: 'auto' | string; wordColors: Record<string, string>; italic: boolean;
  textEffect: TextEffect; textEffectAmount: number;
  textAlignX: TextHorizontalAlign; textAlignY: TextVerticalAlign;
  bg: BackgroundMode; backgroundColor: string; endHold: number; animation: AnimationKind; family: string; motion: MotionSettings;
}
export interface ExportProgress { progress: number; phase: 'rendering' | 'encoding' | 'finalizing'; }

export interface ExportSettings {
  format: ExportFormat; videoQuality: 'standard' | 'high' | 'ultra';
  stillQuality: number; size: number; fps: number; count: 'all' | 3 | 5;
}
export interface PhotoAsset {
  id: string; img: HTMLImageElement; src: string; name: string; blob?: Blob;
  pos: [number, number]; focus?: [number, number] | null; zoom?: number; isDefault?: boolean;
}
export interface PhotoFrameSettings { pos: [number, number]; zoom: number; focus?: [number, number] | null; }
export interface PersistedPhoto { id?: string; blob: Blob; pos: [number, number]; focus?: [number, number] | null; zoom?: number; }
export interface ProjectRecord {
  id: string; title: string; language: Language; manualTitle: boolean; settings: ProjectSettings;
  photos: PersistedPhoto[]; useMine: boolean; speed: number; looping: boolean; export: ExportSettings;
  photoFrames?: Record<string, PhotoFrameSettings>; photoOrder?: string[];
  background?: { blob: Blob; name: string } | null; font?: { buffer: ArrayBuffer; name: string } | null;
  thumbnail?: string; updatedAt: number; version: number;
}
export interface ProjectSummary {
  id: string; title: string; language?: Language; updatedAt: number;
  thumbnail?: string; settings?: Partial<ProjectSettings>;
}
export interface RenderOptions {
  settings: ProjectSettings; photos: PhotoAsset[]; backgroundImage?: HTMLImageElement | null;
  backgroundDark?: boolean; grainImage?: HTMLImageElement; backgroundSpin?: number;
}
