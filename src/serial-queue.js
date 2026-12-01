/**
 * Run asynchronous writes in arrival order. A failed write does not poison
 * the queue: subsequent writes still run after the failure settles.
 */
export function enqueueSerial(queueRef, task) {
  if (!queueRef || !queueRef.current || typeof queueRef.current.then !== 'function') {
    throw new TypeError('A promise queue ref is required.');
  }
  if (typeof task !== 'function') throw new TypeError('The queued task must be a function.');
  const running = Promise.resolve(queueRef.current).catch(() => undefined).then(task);
  queueRef.current = running.catch(() => undefined);
  return running;
}
