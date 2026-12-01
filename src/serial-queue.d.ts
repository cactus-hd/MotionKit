export interface PromiseQueueRef { current: Promise<unknown>; }
export function enqueueSerial<T>(queueRef: PromiseQueueRef, task: () => T | Promise<T>): Promise<T>;
