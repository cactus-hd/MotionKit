import type { PhotoFrameSettings, ProjectSettings } from './types';

export type EditorDocument = {
  settings: ProjectSettings;
  photoFrames: Record<string, PhotoFrameSettings>;
  photoOrder: string[];
};

export type EditorHistoryState = {
  present: EditorDocument;
  past: EditorDocument[];
  future: EditorDocument[];
  lastGroup: string;
  lastAt: number;
};

type UpdateFor<T> = T | ((previous: T) => T);
type EditorField = keyof EditorDocument;
export type EditorHistoryAction =
  | { type: 'update'; field: 'settings'; update: UpdateFor<ProjectSettings>; group?: string; now?: number }
  | { type: 'update'; field: 'photoFrames'; update: UpdateFor<Record<string, PhotoFrameSettings>>; group?: string; now?: number }
  | { type: 'update'; field: 'photoOrder'; update: UpdateFor<string[]>; group?: string; now?: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; document: EditorDocument };

export const HISTORY_LIMIT: number;
export const HISTORY_COALESCE_MS: number;
export function createEditorDocument(settings: ProjectSettings, photoFrames?: Record<string, PhotoFrameSettings>, photoOrder?: string[]): EditorDocument;
export function createHistoryState(document: EditorDocument): EditorHistoryState;
export function updateHistoryState<K extends EditorField>(state: EditorHistoryState, field: K, update: UpdateFor<EditorDocument[K]>, group?: string, now?: number): EditorHistoryState;
export function undoHistoryState(state: EditorHistoryState): EditorHistoryState;
export function redoHistoryState(state: EditorHistoryState): EditorHistoryState;
export function editorHistoryReducer(state: EditorHistoryState, action: EditorHistoryAction): EditorHistoryState;
export function moveItem<T>(items: T[], fromIndex: number, toIndex: number): T[];
export function normalizePhotoFrame(value: unknown, fallback?: Partial<PhotoFrameSettings>): PhotoFrameSettings;
