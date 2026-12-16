// An empty page in headless Edge, served with the repository files, so CRT
// measurements and snapshots run without the game, audio, workers or a second CRT.
// Hardware acceleration is requested; callers record the actual backend.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findEdge } from './browser-frame.mjs';
import { browserServer, ISOLATION_HEADERS } from './serve-browser.mjs';
import { removeDirQuietly } from './temp-dir.mjs';

const START_MS = 30_000,
  COMMAND_MS = 150_000,
  POLL_MS = 50,
  HTTP_OK = 200,
  DEFAULT_WINDOW = [1600, 1200];

// run({ evaluate, logDir, version, gpu }) runs while the page is open.
// evaluate(fn, ...args) calls fn(...args) in the page and returns its value;
// fn must be self-contained. The log directory keeps browser.log and whatever
// run writes there; the Edge profile is always removed. With keepLog false the
// whole directory is removed after a successful run.
export async function withIsolatedPage(
  { prefix, title, windowSize = DEFAULT_WINDOW, keepLog = true },
  run,
) {
  const executable = findEdge();
  assert.ok(executable, 'Microsoft Edge is required');
  const logDir = await mkdtemp(join(tmpdir(), prefix));
  const server = browserServer();
  const serveFile = server.listeners('request')[0];
  server.removeAllListeners('request');
  server.on('request', (request, response) => {
    if (request.url !== '/') return serveFile(request, response);
    response.writeHead(HTTP_OK, { 'Content-Type': 'text/html', ...ISOLATION_HEADERS });
    response.end(`<!doctype html><title>${title}</title>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--force-device-scale-factor=1',
      '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      `--user-data-dir=${join(logDir, 'profile')}`,
      `--window-size=${windowSize.join(',')}`,
      'about:blank',
    ],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let browserLog = '';
  child.stderr.on('data', (chunk) => (browserLog += chunk));
  child.on('error', (error) => (browserLog += error.stack));
  let connection,
    succeeded = false;
  try {
    const portFile = join(logDir, 'profile', 'DevToolsActivePort');
    const deadline = Date.now() + START_MS;
    let endpoint;
    while (Date.now() < deadline) {
      try {
        const [port, path] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/);
        endpoint = `ws://127.0.0.1:${Number(port)}${path}`;
        break;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    }
    assert.ok(endpoint, `Edge debugging endpoint missing; logs: ${logDir}`);
    connection = await connect(endpoint, logDir);
    const version = await connection.call('Browser.getVersion');
    const { gpu } = await connection.call('SystemInfo.getInfo');
    const { targetId } = await connection.call('Target.createTarget', {
      url: `http://127.0.0.1:${server.address().port}/`,
    });
    const { sessionId } = await connection.call('Target.attachToTarget', {
      targetId,
      flatten: true,
    });
    const evaluate = async (fn, ...args) => {
      const reply = await connection.call(
        'Runtime.evaluate',
        {
          expression: `(${fn.toString()})(...${JSON.stringify(args)})`,
          awaitPromise: true,
          returnByValue: true,
        },
        sessionId,
      );
      assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
      return reply.result.value;
    };
    let ready = false;
    while (Date.now() < deadline) {
      if (await evaluate(() => location.origin !== 'null' && document.readyState === 'complete')) {
        ready = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    assert.ok(ready, `${title} page did not load`);
    const result = await run({ evaluate, logDir, version, gpu });
    succeeded = true;
    return result;
  } finally {
    if (connection) {
      try {
        await connection.call('Browser.close');
      } catch {
        // Edge can close the socket before acknowledging Browser.close.
      }
      connection.close();
    }
    child.kill();
    child.stderr.destroy();
    child.unref();
    server.closeAllConnections();
    server.close();
    if (succeeded && !keepLog) await removeDirQuietly(logDir);
    else {
      await writeFile(join(logDir, 'browser.log'), browserLog);
      await removeDirQuietly(join(logDir, 'profile'));
    }
  }
}

async function connect(endpoint, logDir) {
  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const pending = new Map();
  let sequence = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  });
  socket.addEventListener('close', () => {
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(Error('Edge debugging connection closed'));
    }
    pending.clear();
  });
  return {
    call(method, params = {}, sessionId) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(Error(`Edge command timed out: ${method}; logs: ${logDir}`));
        }, COMMAND_MS);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      });
    },
    close: () => socket.close(),
  };
}
