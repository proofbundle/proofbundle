// Bounded publication worker. The canonical capability, its signing boundary and
// the host configuration stay in this thread; the parent passes only paths and a
// payload. A protocol failure is reported as a message so the parent can keep the
// retained claim and refuse to replay; the worker never retries by itself.
import { parentPort, workerData } from 'node:worker_threads';
import { createCanonicalEnvelopeCapability } from './canonical-envelope.mjs';

function fail(error) {
  parentPort.postMessage({
    ok: false,
    error: {
      name: error?.name ?? 'Error',
      message: error?.message ?? String(error),
      diagnostic: error?.diagnostic ?? null,
    },
  });
}

try {
  const job = workerData;
  if (!job || typeof job !== 'object' || Array.isArray(job)) throw Error('Publication worker job required');
  if (!job.config || typeof job.config !== 'object' || Array.isArray(job.config)) {
    throw Error('Publication worker config required');
  }
  if (typeof job.recipient !== 'string' || !job.recipient) throw Error('Publication recipient required');
  if (!Number.isSafeInteger(job.child_timeout_ms)) throw Error('Publication child budget required');
  const payload = Buffer.from(job.payload_b64u ?? '', 'base64url');
  if (payload.length === 0 || payload.toString('base64url') !== job.payload_b64u) {
    throw Error('Publication payload must be canonical base64url');
  }
  const capability = createCanonicalEnvelopeCapability(job.config);
  const receipt = capability.publish(job.recipient, payload, {
    subject: job.subject,
    reply_to: job.reply_to,
    operation_id: job.operation_id,
    timeout_ms: job.child_timeout_ms,
  });
  parentPort.postMessage({ ok: true, receipt });
} catch (error) {
  fail(error);
}
