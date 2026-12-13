// Keep recipient decryption off the existing host's request loop.
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {createReadableRecordReader, readableRequestAllowed} from './readable-records.mjs';

if (!isMainThread && workerData?.readableRail === true) {
  const reader = createReadableRecordReader(workerData.options);
  parentPort.on('message', ({id, record}) => {
    try {parentPort.postMessage({id, value: reader.read(record)});}
    catch (error) {parentPort.postMessage({id, error: error.message});}
  });
}

export function createAsyncReadableReader(options) {
  let worker, counter = 0, active, resetting = false, closed = false;
  const pending = new Map();
  const aborted = () => Object.assign(Error('Readable request cancelled'), {name: 'AbortError'});
  function finish(id, error, value) {
    const item = pending.get(id);
    if (!item) return;
    pending.delete(id); clearTimeout(item.timer);
    item.signal?.removeEventListener('abort', item.abort);
    if (active === id) active = undefined;
    if (error) item.reject(error); else item.resolve(value);
  }
  function reset() {
    const previous = worker; worker = undefined; resetting = true;
    Promise.resolve(previous?.terminate()).catch(() => {}).finally(() => {resetting = false; pump();});
  }
  function cancel(id, error) {
    const wasActive = active === id;
    finish(id, error);
    if (wasActive) reset(); else pump();
  }
  function pump() {
    if (closed || resetting || active !== undefined || !pending.size) return;
    const [id, item] = pending.entries().next().value;
    active = id;
    if (!worker) {
      try {
        const current = new Worker(new URL(import.meta.url), {workerData: {readableRail: true, options}});
        worker = current;
        current.on('message', ({id, error, value}) => {
          if (worker !== current || active !== id) return;
          finish(id, error ? Error(error) : null, value); pump();
        });
        current.on('error', error => {if (worker === current) cancel(active, error);});
        current.on('exit', () => {if (worker === current) cancel(active, Error('Readable record worker exited'));});
      } catch (error) {finish(id, error); queueMicrotask(pump); return;}
    }
    // Start the deadline when work starts, so one queued request cannot expire its neighbours.
    item.timer = setTimeout(() => cancel(id, Error('Readable record request exceeded its time limit')), 120000);
    try {worker.postMessage({id, record: item.record});} catch (error) {cancel(id, error);}
  }
  return Object.freeze({
    read(record, {signal} = {}) {
      if (closed) return Promise.reject(Error('Readable record reader is closed'));
      if (signal?.aborted) return Promise.reject(aborted());
      if (pending.size >= 16) return Promise.reject(Error('Readable record queue is full; retry shortly'));
      const id = ++counter;
      return new Promise((resolve, reject) => {
        const abort = () => cancel(id, aborted());
        pending.set(id, {record, resolve, reject, signal, abort});
        signal?.addEventListener('abort', abort, {once: true}); pump();
      });
    },
    close() {
      closed = true;
      for (const id of pending.keys()) finish(id, Error('Readable record reader closed'));
      reset();
    },
  });
}

export async function readAdmittedRailMessage({request, port, sequence, index, reader, authenticate, operatorLanes = [], signal}) {
  if (!readableRequestAllowed(request, port)) throw Object.assign(Error('Origin rejected'), {status: 403});
  const lane = typeof authenticate === 'function' ? await authenticate(request) : null;
  if (typeof lane !== 'string' || !lane) throw Object.assign(Error('Existing application authentication required'), {status: 401});
  if (!operatorLanes.includes(lane)) throw Object.assign(Error('The operator view requires its configured application identity'), {status: 403});
  if (typeof sequence !== 'string' || !/^[1-9][0-9]*$/.test(sequence) || !Number.isSafeInteger(Number(sequence)))
    throw Object.assign(Error('A positive integer sequence is required'), {status: 400});
  const seq = Number(sequence);
  const record = typeof index.getAdmitted === 'function' ? index.getAdmitted(seq) :
    index.list({after: seq - 1, before: seq + 1, limit: 1}).records.find(value => value.seq === seq);
  if (!record) throw Object.assign(Error('Sequence is not admitted by this rail reader'), {status: 404});
  const value = await reader.read(record, {signal});
  if (value.seq !== record.seq || value.hash !== record.hash) throw Error('Readable result differs from the admitted record');
  return value;
}
