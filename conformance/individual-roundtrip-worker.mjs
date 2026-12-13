import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { runAlgorithmRoundtrip } from './individual-roundtrip.mjs';

/** Keep a handler responsive during synchronous primitive work, and terminate only this run on cancellation. */
export function runRoundtripInWorker({ signal, ...options } = {}) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: options });
    const onAbort = () => {
      void worker.terminate();
      reject(signal.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    worker.once('message', response => {
      if (response.error) {
        const error = new Error(response.error.message);
        error.name = response.error.name;
        reject(error);
      } else resolve(response.result);
    });
    worker.once('error', reject);
    worker.once('exit', code => {
      signal?.removeEventListener('abort', onAbort);
      if (code !== 0) reject(new Error('Round-trip worker exited with code ' + code));
    });
  });
}

if (!isMainThread) {
  try { parentPort.postMessage({ result: await runAlgorithmRoundtrip(workerData) }); }
  catch (error) { parentPort.postMessage({ error: { name: error.name, message: error.message } }); }
}
