export function clampTimelineTime(time: number, duration: number): number;
export function timelineContentWidth(duration: number, pixelsPerSecond: number, minimum?: number, padding?: number): number;
export function timelineTimeFromClientX(clientX: number, viewportLeft: number, scrollLeft: number, pixelsPerSecond: number, duration: number): number;
export function timelineProgress(time: number, duration: number): number;

export function clampTimelineZoom(value: number): number;
export function snapTimelineTime(time: number, fps?: number): number;
