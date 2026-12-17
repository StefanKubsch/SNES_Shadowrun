// The few web APIs the game worker (src/browser/game-worker.mjs) and its imports use,
// built on the standalone host's native functions (globalThis.__host, src/game.rs).
// It runs as a classic script before any module. The worker itself stays unchanged.
'use strict';
(() => {
  const host = globalThis.__host;

  // Worker globals: the worker assigns self.onmessage and calls self.postMessage; the
  // driver (js/main.mjs) receives what the worker posts through self.__onPost.
  globalThis.self = globalThis;
  globalThis.postMessage = (message) => globalThis.__onPost?.(message);

  const text = (values) =>
    values
      .map((value) => (value instanceof Error ? (value.stack ?? String(value)) : String(value)))
      .join(' ');
  globalThis.console = {
    log: (...values) => host.log(text(values)),
    info: (...values) => host.log(text(values)),
    warn: (...values) => host.log('warning: ' + text(values)),
    error: (...values) => host.log('error: ' + text(values)),
  };

  globalThis.performance = { now: () => host.now() };
  globalThis.crypto = {
    getRandomValues(array) {
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      for (let n = 0; n < bytes.length; n++) bytes[n] = host.randomByte();
      return array;
    },
  };

  // Timers: the host's loop calls __runTimers and waits until __nextTimer.
  let timers = [],
    lastId = 0;
  globalThis.setTimeout = (callback, delay = 0, ...args) => {
    const id = ++lastId;
    timers.push({ id, at: host.now() + Math.max(0, Number(delay) || 0), callback, args });
    return id;
  };
  globalThis.clearTimeout = (id) => {
    timers = timers.filter((timer) => timer.id !== id);
  };
  globalThis.__runTimers = () => {
    const now = host.now(),
      due = timers.filter((timer) => timer.at <= now).sort((a, b) => a.at - b.at || a.id - b.id);
    timers = timers.filter((timer) => timer.at > now);
    for (const timer of due) timer.callback(...timer.args);
  };
  // Milliseconds until the next timer, or -1 without timers.
  globalThis.__nextTimer = () =>
    timers.length ? Math.max(0, Math.min(...timers.map((timer) => timer.at)) - host.now()) : -1;

  // Atomics.wait on the page's shared words (js/main.mjs) waits in the host, which the
  // display thread wakes when it has shown a picture. After each wait the game's
  // __afterSharedWait serves requests that cannot wait for the worker to resume, such
  // as a recording export while the menu holds the pictures.
  const nativeWait = Atomics.wait;
  Atomics.wait = (array, index, value, timeout = Infinity) => {
    if (array.buffer !== globalThis.__sharedWords) return nativeWait(array, index, value, timeout);
    const result = host.waitShared(index, value, timeout);
    globalThis.__afterSharedWait?.();
    return result;
  };

  // URL: only path resolution of file URLs is used (the asset base and file names).
  class URL {
    constructor(relative, base) {
      relative = String(relative);
      if (/^[a-z]+:/i.test(relative) || base === undefined) {
        this.href = relative;
        return;
      }
      const baseHref = String(base),
        root = baseHref.match(/^[a-z]+:\/\/\/?[A-Za-z]:\/|^[a-z]+:\/\/\/?/i)?.[0] ?? '',
        parts = baseHref.slice(root.length).split('/');
      parts.pop();
      for (const part of relative.split('/')) {
        if (part === '..') parts.pop();
        else if (part !== '.') parts.push(part);
      }
      this.href = root + parts.join('/');
    }
    toString() {
      return this.href;
    }
  }
  globalThis.URL = URL;

  // fetch reads package files from disk (file URLs only).
  globalThis.fetch = async (url) => {
    const bytes = host.readFile(String(url instanceof URL ? url.href : url));
    return {
      ok: bytes !== undefined,
      status: bytes !== undefined ? 200 : 404,
      arrayBuffer: async () => bytes,
      json: async () => JSON.parse(host.utf8(new Uint8Array(bytes))),
      text: async () => host.utf8(new Uint8Array(bytes)),
    };
  };

  globalThis.TextDecoder = class TextDecoder {
    decode(bytes) {
      if (bytes === undefined) return '';
      return host.utf8(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes.buffer ?? bytes));
    }
  };

  // Base64 for the save file helpers (src/browser/save-file.mjs).
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  globalThis.btoa = (binary) => {
    let out = '';
    for (let n = 0; n < binary.length; n += 3) {
      const a = binary.charCodeAt(n),
        b = binary.charCodeAt(n + 1),
        c = binary.charCodeAt(n + 2),
        word = (a << 16) | ((b || 0) << 8) | (c || 0);
      out += ALPHABET[word >> 18] + ALPHABET[(word >> 12) & 63];
      out += n + 1 < binary.length ? ALPHABET[(word >> 6) & 63] : '=';
      out += n + 2 < binary.length ? ALPHABET[word & 63] : '=';
    }
    return out;
  };
  globalThis.atob = (base64) => {
    const clean = String(base64).replace(/[^A-Za-z0-9+/]/g, '');
    let out = '';
    for (let n = 0; n < clean.length; n += 4) {
      const word =
        (ALPHABET.indexOf(clean[n]) << 18) |
        (ALPHABET.indexOf(clean[n + 1]) << 12) |
        ((ALPHABET.indexOf(clean[n + 2]) & 63) << 6) |
        (ALPHABET.indexOf(clean[n + 3]) & 63);
      out += String.fromCharCode(word >> 16);
      if (n + 2 < clean.length) out += String.fromCharCode((word >> 8) & 255);
      if (n + 3 < clean.length) out += String.fromCharCode(word & 255);
    }
    return out;
  };
})();
