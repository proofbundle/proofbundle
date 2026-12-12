// Run the existing signed-request helper on transport events. This owns no
// listening socket, credentials, timestamp format, or periodic retry loop.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

export function attachAnchorHelper(transport, config, {onEvent = () => {}, initial = true} = {}) {
  if (!transport?.events || !path.isAbsolute(transport.root ?? '') ||
      !path.isAbsolute(config?.helper ?? '') || !/^[a-f0-9]{64}$/.test(config.sha256 ?? '') ||
      !/^[a-f0-9]{64}$/.test(transport.capability?.verifier_sha256 ?? '') ||
      !path.isAbsolute(config.ots_command ?? '') || !path.isAbsolute(config.tmpdir ?? ''))
    throw Error('Anchor helper requires the existing transport and a pinned helper');
  const timeout = config.timeout_ms ?? 240000, grace = config.kill_grace_ms ?? 5000;
  if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 900000 ||
      !Number.isSafeInteger(grace) || grace < 10 || grace > 30000)
    throw Error('Invalid anchor helper deadline');
  const root = fs.realpathSync(transport.root);
  const rootFd=fs.openSync(root,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);
  const rootStat=fs.fstatSync(rootFd);
  let temporary, executable;
  try {
    temporary=fs.realpathSync(config.tmpdir);executable=fs.realpathSync(config.ots_command);
    if(!fs.statSync(temporary).isDirectory()||!fs.statSync(executable).isFile())
      throw Error('Anchor helper requires admitted OTS and temporary paths');
  } catch(error) {fs.closeSync(rootFd);throw error;}
  const environment={HOME:os.homedir(),PATH:'/usr/bin:/bin',LANG:'C.UTF-8',
    TMPDIR:temporary,PB_OTS:executable,PB_VERIFIER_SHA256:transport.capability.verifier_sha256};
  let rootClosed=false;
  let active = null, pending = false, closed = false, scheduled = false, runs = 0;
  const idleWaiters = [];
  const emit = value => onEvent({event:'anchor-helper', ...value});
  const settleIdle = () => {
    if(closed&&!active&&!scheduled&&!rootClosed){fs.closeSync(rootFd);rootClosed=true;}
    if (!active && !pending && !scheduled) for (const resolve of idleWaiters.splice(0)) resolve();
  };
  const signalGroup = (child, signal) => {
    if (!child.pid) return;
    try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, signal); }
    catch (error) { if (error.code !== 'ESRCH') emit({state:'signal-error',message:error.message}); }
  };
  function schedule() {
    if (closed || active || scheduled || !pending) return;
    scheduled = true;
    queueMicrotask(() => {scheduled = false; start();});
  }
  function start() {
    if (closed || active || !pending) {if (closed) pending = false; settleIdle(); return;}
    pending = false;
    let source;
    try {
      const fd = fs.openSync(config.helper, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      try {
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size > 1024 * 1024)throw Error('Anchor helper must be a bounded regular file');
        source=fs.readFileSync(fd);
        if (createHash('sha256').update(source).digest('hex') !== config.sha256)
          throw Error('Anchor helper pin mismatch');
      } finally {fs.closeSync(fd);}
      const current=fs.statSync(transport.root);
      if (fs.realpathSync(transport.root) !== root || current.dev!==rootStat.dev || current.ino!==rootStat.ino)
        throw Error('Anchor storage identity changed');
    } catch (error) {emit({state:'refused',message:error.message}); settleIdle(); return;}
    // A separate process group lets host shutdown terminate the helper AND its
    // OTS child. The process remains referenced and its output stays attached.
    const child = spawn(process.execPath, ['--input-type=module','-','once',`/proc/${process.pid}/fd/${rootFd}`], {
      detached:process.platform !== 'win32', stdio:['pipe','pipe','pipe'],env:environment,
    });
    child.stdin.on('error',()=>{});child.stdin.end(source);
    active = child; runs++;
    let timer, killTimer, timedOut = false, done = false;
    child.stdout.on('data', bytes => process.stdout.write(bytes));
    child.stderr.on('data', bytes => process.stderr.write(bytes));
    const terminate = () => {
      signalGroup(child, 'SIGTERM');
      if (!killTimer) killTimer = setTimeout(() => signalGroup(child, 'SIGKILL'), grace);
    };
    child.anchorTerminate = terminate;
    const finish = (code, signal, error) => {
      if (done) return; done = true;
      clearTimeout(timer); clearTimeout(killTimer);
      // A failed helper must not leave an OTS grandchild running beside a later
      // invocation. Only that helper's dedicated group is addressed here.
      signalGroup(child, 'SIGKILL');
      active = null;
      emit({state:'exited',pid:child.pid ?? null,code,signal,timed_out:timedOut,
        ...(error ? {message:error.message} : {})});
      if (!closed) schedule(); else pending = false;
      settleIdle();
    };
    child.on('error', error => finish(null,null,error));
    child.on('close', (code,signal) => finish(code,signal));
    timer = setTimeout(() => {timedOut = true; emit({state:'deadline',pid:child.pid}); terminate();}, timeout);
    emit({state:'started',pid:child.pid ?? null,run:runs});
  }
  const request = () => {if (!closed) {pending = true; schedule();}};
  transport.events.on('anchor-request-available', request);
  if (initial) request();
  return {
    request,
    stats:() => ({active:!!active,pending,closed,runs}),
    idle:() => !active && !pending && !scheduled ? Promise.resolve() : new Promise(resolve => idleWaiters.push(resolve)),
    close() {closed = true; pending = false; transport.events.off('anchor-request-available',request);
      active?.anchorTerminate(); settleIdle();},
  };
}
