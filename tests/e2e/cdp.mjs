import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_DEFAULT_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

const EDGE_DEFAULT_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const KEY_DEFS = {
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ' ': { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 },
  Shift: { key: 'Shift', code: 'ShiftLeft', keyCode: 16 },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resolveBrowserExecutable(options = {}) {
  if (options.executablePath) {
    if (!fs.existsSync(options.executablePath)) {
      throw new Error(`Browser executable not found at options.executablePath: ${options.executablePath}`);
    }
    return options.executablePath;
  }

  if (options.browser === 'edge') {
    const edgeCandidates = [process.env.EDGE_PATH, ...EDGE_DEFAULT_PATHS].filter(Boolean);
    for (const candidate of edgeCandidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
    throw new Error(`Microsoft Edge executable not found. Checked: ${edgeCandidates.join(', ')}`);
  }

  if (options.browser === 'chrome') {
    const chromeCandidates = [process.env.CHROME_PATH, ...CHROME_DEFAULT_PATHS].filter(Boolean);
    for (const candidate of chromeCandidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
    throw new Error(`Google Chrome executable not found. Checked: ${chromeCandidates.join(', ')}`);
  }

  const autoCandidates = [
    process.env.CHROME_PATH,
    ...CHROME_DEFAULT_PATHS,
    process.env.EDGE_PATH,
    ...EDGE_DEFAULT_PATHS,
  ].filter(Boolean);

  for (const candidate of autoCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  throw new Error(
    `No Chromium browser executable found. Set CHROME_PATH or install Chrome/Edge. Checked: ${autoCandidates.join(', ')}`
  );
}

async function waitForDevToolsWsUrl(child, userDataDir, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let stderrBuf = '';
  let resolvedUrl = null;
  let exitedEarly = null;

  const onStderr = (chunk) => {
    stderrBuf += chunk.toString('utf8');
    const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s\r\n]+)/);
    if (match) {
      resolvedUrl = match[1].trim();
    }
  };

  const onExit = (code, signal) => {
    exitedEarly = { code, signal };
  };

  child.stderr?.on('data', onStderr);
  child.once('exit', onExit);

  try {
    const activePortPath = path.join(userDataDir, 'DevToolsActivePort');
    while (Date.now() < deadline) {
      if (resolvedUrl) return resolvedUrl;

      if (fs.existsSync(activePortPath)) {
        try {
          const raw = fs.readFileSync(activePortPath, 'utf8').trim();
          const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (lines.length >= 2 && /^\d+$/.test(lines[0])) {
            return `ws://127.0.0.1:${lines[0]}${lines[1]}`;
          }
        } catch {
          // File may still be flushing; retry next tick
        }
      }

      if (exitedEarly && !resolvedUrl) {
        throw new Error(
          `Browser exited before DevTools became ready (code=${exitedEarly.code}, signal=${exitedEarly.signal}). Stderr: ${stderrBuf}`
        );
      }

      await sleep(40);
    }

    throw new Error(`Timed out after ${timeoutMs}ms waiting for DevTools WebSocket URL. Stderr: ${stderrBuf}`);
  } finally {
    child.stderr?.off('data', onStderr);
    child.off('exit', onExit);
  }
}

function buildMediaFeatures(media = {}) {
  const features = [];
  if (media.colorScheme !== undefined && media.colorScheme !== null) {
    features.push({ name: 'prefers-color-scheme', value: String(media.colorScheme) });
  }
  if (media.reducedMotion !== undefined && media.reducedMotion !== null) {
    const val = media.reducedMotion === true ? 'reduce' : media.reducedMotion === false ? 'no-preference' : String(media.reducedMotion);
    features.push({ name: 'prefers-reduced-motion', value: val });
  }
  if (media.reducedTransparency !== undefined && media.reducedTransparency !== null) {
    const val =
      media.reducedTransparency === true
        ? 'reduce'
        : media.reducedTransparency === false
          ? 'no-preference'
          : String(media.reducedTransparency);
    features.push({ name: 'prefers-reduced-transparency', value: val });
  }
  const contrastInput = media.contrast ?? media.highContrast;
  if (contrastInput !== undefined && contrastInput !== null) {
    const val = contrastInput === true ? 'more' : contrastInput === false ? 'no-preference' : String(contrastInput);
    features.push({ name: 'prefers-contrast', value: val });
  }
  if (media.forcedColors !== undefined && media.forcedColors !== null) {
    features.push({ name: 'forced-colors', value: String(media.forcedColors) });
  }
  return features;
}

function formatRemoteObject(arg) {
  if (!arg) return '';
  if ('value' in arg) {
    return typeof arg.value === 'string' ? arg.value : JSON.stringify(arg.value);
  }
  if (arg.description) return arg.description;
  return `[${arg.type || 'object'}]`;
}

function isProcessAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function rmDirWithRetry(dirPath, attempts = 15, delayMs = 120) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
      if (!fs.existsSync(dirPath)) return;
    } catch (err) {
      lastErr = err;
    }
    await sleep(delayMs);
  }
  if (fs.existsSync(dirPath) && lastErr) {
    throw lastErr;
  }
}

export async function launchBrowser(options = {}) {
  const executablePath = resolveBrowserExecutable(options);
  const defaultWidth = options.width ?? 1440;
  const defaultHeight = options.height ?? 900;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-lf-cdp-'));

  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-extensions',
    `--window-size=${defaultWidth},${defaultHeight}`,
    'about:blank',
  ];

  const child = spawn(executablePath, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  let wsUrl;
  let ws;
  try {
    wsUrl = await waitForDevToolsWsUrl(child, userDataDir);
    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        ws.removeEventListener('error', onError);
        resolve();
      };
      const onError = (ev) => {
        ws.removeEventListener('open', onOpen);
        reject(new Error(`CDP WebSocket connection error: ${ev?.message || 'unknown'}`));
      };
      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onError, { once: true });
    });
  } catch (err) {
    try {
      ws?.close();
    } catch {}
    if (process.platform === 'win32' && child.pid) {
      try {
        execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {}
    } else {
      try {
        child.kill('SIGKILL');
      } catch {}
    }
    await rmDirWithRetry(userDataDir).catch(() => {});
    throw err;
  }

  let nextId = 1;
  const pending = new Map();
  const sessionListeners = new Map();
  const activePages = new Set();
  let closed = false;

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8'));
    } catch {
      return;
    }

    if (msg.id !== undefined) {
      const entry = pending.get(msg.id);
      if (entry) {
        pending.delete(msg.id);
        if (msg.error) {
          entry.reject(new Error(`CDP error (${entry.method}): ${msg.error.message} [${msg.error.code}]`));
        } else {
          entry.resolve(msg.result ?? {});
        }
      }
      return;
    }

    if (msg.method && msg.sessionId) {
      const listeners = sessionListeners.get(msg.sessionId);
      if (listeners) {
        for (const fn of [...listeners]) {
          try {
            fn(msg.method, msg.params ?? {});
          } catch {
            // Ignore listener errors
          }
        }
      }
    }
  });

  ws.addEventListener('close', () => {
    for (const [, entry] of pending) {
      entry.reject(new Error(`CDP WebSocket closed before ${entry.method} completed`));
    }
    pending.clear();
  });

  function send(method, params = {}, sessionId = null, timeoutMs = 20000) {
    if (closed || ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`Cannot send CDP command "${method}": connection is closed`));
    }
    const id = nextId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error(`CDP command "${method}" timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      pending.set(id, {
        method,
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      ws.send(JSON.stringify(payload));
    });
  }

  function addSessionListener(sessionId, fn) {
    let set = sessionListeners.get(sessionId);
    if (!set) {
      set = new Set();
      sessionListeners.set(sessionId, set);
    }
    set.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0) sessionListeners.delete(sessionId);
    };
  }

  async function newPage(pageOptions = {}) {
    if (closed) {
      throw new Error('Cannot create new page: browser is closed');
    }

    const width = pageOptions.width ?? defaultWidth;
    const height = pageOptions.height ?? defaultHeight;
    const mobile = pageOptions.mobile ?? width < 640;
    const deviceScaleFactor = pageOptions.deviceScaleFactor ?? (mobile ? 2 : 1);

    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', {
      url: 'about:blank',
      browserContextId,
    });
    const { sessionId } = await send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });

    const pageSend = (method, params = {}, timeoutMs = 20000) => send(method, params, sessionId, timeoutMs);

    const consoleErrors = [];
    const pageErrors = [];
    const loadWaiters = new Set();
    const domContentWaiters = new Set();
    let pageClosed = false;

    const removeListener = addSessionListener(sessionId, (method, params) => {
      if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
        const text = (params.args || []).map(formatRemoteObject).filter(Boolean).join(' ') || 'console.error()';
        consoleErrors.push(text);
      } else if (method === 'Runtime.exceptionThrown') {
        const details = params.exceptionDetails || {};
        const msg = details.exception?.description || details.text || 'Uncaught page exception';
        pageErrors.push(msg);
      } else if (method === 'Page.loadEventFired') {
        for (const resolve of loadWaiters) resolve();
        loadWaiters.clear();
      } else if (method === 'Page.domContentEventFired') {
        for (const resolve of domContentWaiters) resolve();
        domContentWaiters.clear();
      }
    });

    await pageSend('Page.enable');
    await pageSend('Runtime.enable');
    await pageSend('DOM.enable');
    await pageSend('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile: Boolean(mobile),
    });

    const initialMedia = {
      colorScheme: pageOptions.colorScheme ?? options.colorScheme,
      reducedMotion: pageOptions.reducedMotion ?? options.reducedMotion,
      reducedTransparency: pageOptions.reducedTransparency ?? options.reducedTransparency,
      contrast: pageOptions.contrast ?? options.contrast,
      highContrast: pageOptions.highContrast ?? options.highContrast,
      forcedColors: pageOptions.forcedColors ?? options.forcedColors,
    };
    const initialFeatures = buildMediaFeatures(initialMedia);
    if (initialFeatures.length > 0) {
      await pageSend('Emulation.setEmulatedMedia', { features: initialFeatures });
    }

    async function evaluate(fnOrExpr, ...args) {
      let expression;
      if (typeof fnOrExpr === 'function') {
        const serializedArgs = args.map((a) => (a === undefined ? 'undefined' : JSON.stringify(a))).join(', ');
        expression = `(${fnOrExpr.toString()})(${serializedArgs})`;
      } else {
        expression = String(fnOrExpr);
      }

      const res = await pageSend('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });

      if (res.exceptionDetails) {
        const msg =
          res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          'Page evaluation threw an exception';
        throw new Error(`evaluate failed: ${msg}`);
      }
      return res.result?.value;
    }

    async function goto(url, opts = {}) {
      const waitUntil = opts.waitUntil ?? 'load';
      const timeout = opts.timeout ?? 15000;
      const waiters = waitUntil === 'domcontentloaded' ? domContentWaiters : loadWaiters;

      let resolveEvent;
      const eventPromise = new Promise((resolve) => {
        resolveEvent = resolve;
      });
      waiters.add(resolveEvent);

      try {
        const nav = await pageSend('Page.navigate', { url }, timeout);
        if (nav.errorText) {
          throw new Error(`Navigation to ${url} failed: ${nav.errorText}`);
        }
        await Promise.race([
          eventPromise,
          sleep(timeout).then(() => {
            throw new Error(`Timed out after ${timeout}ms waiting for ${waitUntil} on ${url}`);
          }),
        ]);
      } finally {
        waiters.delete(resolveEvent);
      }

      // Let React/SPA initial microtasks flush
      await evaluate(() => document.readyState).catch(() => {});
    }

    async function waitForSelector(selector, opts = {}) {
      const timeout = opts.timeout ?? 10000;
      const visible = Boolean(opts.visible);
      const deadline = Date.now() + timeout;

      while (Date.now() < deadline) {
        const matched = await evaluate(
          (sel, checkVisible) => {
            const el = document.querySelector(sel);
            if (!el) return false;
            if (!checkVisible) return true;
            const rect = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              parseFloat(style.opacity || '1') > 0
            );
          },
          selector,
          visible
        );
        if (matched) return true;
        await sleep(50);
      }

      const currentUrl = await evaluate(() => window.location.href).catch(() => 'unknown');
      throw new Error(
        `waitForSelector("${selector}"${visible ? ', visible: true' : ''}) timed out after ${timeout}ms at ${currentUrl}`
      );
    }

    async function waitForFunction(fnOrExpr, opts = {}, ...args) {
      const hasOptsObj =
        opts !== null &&
        typeof opts === 'object' &&
        !Array.isArray(opts) &&
        ('timeout' in opts || 'interval' in opts || Object.keys(opts).length === 0);
      const timeout = hasOptsObj ? (opts.timeout ?? 10000) : 10000;
      const interval = hasOptsObj ? (opts.interval ?? 50) : 50;
      const evalArgs = hasOptsObj ? args : [opts, ...args];

      const deadline = Date.now() + timeout;
      let lastErr = null;
      while (Date.now() < deadline) {
        try {
          const val = await evaluate(fnOrExpr, ...evalArgs);
          if (val) return val;
          lastErr = null;
        } catch (err) {
          lastErr = err;
        }
        await sleep(interval);
      }

      const currentUrl = await evaluate(() => window.location.href).catch(() => 'unknown');
      const errSuffix = lastErr ? ` (last error: ${lastErr.message})` : '';
      throw new Error(`waitForFunction timed out after ${timeout}ms at ${currentUrl}${errSuffix}`);
    }

    async function getBoundingBox(selector) {
      return evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          x: r.left,
          y: r.top,
          width: r.width,
          height: r.height,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          left: r.left,
        };
      }, selector);
    }

    async function click(selector) {
      await waitForSelector(selector, { visible: true, timeout: 10000 });
      const box = await evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      }, selector);

      if (!box || box.width <= 0 || box.height <= 0) {
        throw new Error(`Cannot click "${selector}": element has zero bounding box (${JSON.stringify(box)})`);
      }

      const x = Math.round(box.left + box.width / 2);
      const y = Math.round(box.top + box.height / 2);

      await pageSend('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await pageSend('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
      await pageSend('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
    }

    async function fill(selector, value) {
      await waitForSelector(selector, { timeout: 10000 });
      const strVal = String(value ?? '');
      const result = await evaluate(
        (sel, val) => {
          const el = document.querySelector(sel);
          if (!el) return { ok: false, reason: 'Element not found' };
          el.focus();
          let proto = HTMLInputElement.prototype;
          if (el instanceof HTMLTextAreaElement) {
            proto = HTMLTextAreaElement.prototype;
          } else if (el instanceof HTMLSelectElement) {
            proto = HTMLSelectElement.prototype;
          }
          const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
          if (descriptor && descriptor.set) {
            descriptor.set.call(el, val);
          } else {
            el.value = val;
          }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true };
        },
        selector,
        strVal
      );

      if (!result?.ok) {
        throw new Error(`fill("${selector}") failed: ${result?.reason || 'unknown error'}`);
      }
    }

    async function selectOption(selector, value) {
      await waitForSelector(selector, { timeout: 10000 });
      const strVal = String(value ?? '');
      const result = await evaluate(
        (sel, val) => {
          const el = document.querySelector(sel);
          if (!(el instanceof HTMLSelectElement)) {
            return { ok: false, reason: 'Target is not a <select> element' };
          }
          const hasOpt = Array.from(el.options).some((o) => o.value === val);
          if (!hasOpt) {
            return {
              ok: false,
              reason: `Option "${val}" not found. Available: ${Array.from(el.options)
                .map((o) => o.value)
                .join(', ')}`,
            };
          }
          el.focus();
          const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
          if (descriptor && descriptor.set) {
            descriptor.set.call(el, val);
          } else {
            el.value = val;
          }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true };
        },
        selector,
        strVal
      );

      if (!result?.ok) {
        throw new Error(`selectOption("${selector}", "${strVal}") failed: ${result?.reason || 'unknown error'}`);
      }
    }

    async function uploadFiles(selector, filePaths) {
      await waitForSelector(selector, { timeout: 10000 });
      const list = Array.isArray(filePaths) ? filePaths : [filePaths];
      const resolved = list.map((p) => {
        const abs = path.resolve(p);
        if (!fs.existsSync(abs)) {
          throw new Error(`uploadFiles("${selector}"): file does not exist: ${abs}`);
        }
        return abs;
      });

      const evalRes = await pageSend('Runtime.evaluate', {
        expression: `document.querySelector(${JSON.stringify(selector)})`,
        returnByValue: false,
      });

      const objectId = evalRes?.result?.objectId;
      if (!objectId) {
        throw new Error(`uploadFiles("${selector}"): element not found`);
      }

      try {
        await pageSend('DOM.getDocument', { depth: 0 });
        const { nodeId } = await pageSend('DOM.requestNode', { objectId });
        if (!nodeId) {
          throw new Error(`uploadFiles("${selector}"): DOM.requestNode returned empty nodeId`);
        }
        await pageSend('DOM.setFileInputFiles', { nodeId, files: resolved });
      } finally {
        await pageSend('Runtime.releaseObject', { objectId }).catch(() => {});
      }
    }

    async function pressKey(key) {
      const def = KEY_DEFS[key];
      if (def) {
        await pageSend('Input.dispatchKeyEvent', {
          type: def.text ? 'keyDown' : 'rawKeyDown',
          key: def.key,
          code: def.code,
          windowsVirtualKeyCode: def.keyCode,
          nativeVirtualKeyCode: def.keyCode,
          ...(def.text ? { text: def.text, unmodifiedText: def.text } : {}),
        });
        await pageSend('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: def.key,
          code: def.code,
          windowsVirtualKeyCode: def.keyCode,
          nativeVirtualKeyCode: def.keyCode,
        });
        return;
      }

      if (typeof key === 'string' && key.length === 1) {
        const codePoint = key.toUpperCase().charCodeAt(0);
        await pageSend('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key,
          text: key,
          unmodifiedText: key,
          windowsVirtualKeyCode: codePoint,
          nativeVirtualKeyCode: codePoint,
        });
        await pageSend('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key,
          windowsVirtualKeyCode: codePoint,
          nativeVirtualKeyCode: codePoint,
        });
        return;
      }

      throw new Error(`pressKey: unsupported key "${key}"`);
    }

    async function setViewport(newWidth, newHeight, opts = {}) {
      const isMobile = opts.mobile ?? newWidth < 640;
      const dsf = opts.deviceScaleFactor ?? (isMobile ? 2 : 1);
      await pageSend('Emulation.setDeviceMetricsOverride', {
        width: newWidth,
        height: newHeight,
        deviceScaleFactor: dsf,
        mobile: Boolean(isMobile),
      });
    }

    async function setEmulatedMedia(media = {}) {
      const features = buildMediaFeatures(media);
      await pageSend('Emulation.setEmulatedMedia', { features });
    }

    async function close() {
      if (pageClosed) return;
      pageClosed = true;
      activePages.delete(page);
      removeListener();
      if (!closed && ws.readyState === WebSocket.OPEN) {
        await send('Target.closeTarget', { targetId }).catch(() => {});
        await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
      }
    }

    const page = {
      targetId,
      sessionId,
      browserContextId,
      goto,
      evaluate,
      waitForSelector,
      waitForFunction,
      click,
      fill,
      selectOption,
      uploadFiles,
      pressKey,
      setViewport,
      setEmulatedMedia,
      getBoundingBox,
      getConsoleErrors: () => [...consoleErrors],
      getPageErrors: () => [...pageErrors],
      clearErrors: () => {
        consoleErrors.length = 0;
        pageErrors.length = 0;
      },
      close,
    };

    activePages.add(page);
    return page;
  }

  async function close() {
    if (closed) return;

    await Promise.allSettled([...activePages].map((p) => p.close()));

    if (ws.readyState === WebSocket.OPEN) {
      await Promise.race([
        send('Browser.close').catch(() => {}),
        sleep(2000),
      ]);
    }

    closed = true;

    try {
      ws.close();
    } catch {}

    for (const [, entry] of pending) {
      entry.reject(new Error(`Browser closed before ${entry.method} completed`));
    }
    pending.clear();

    // Wait briefly for browser process to exit gracefully
    const exitDeadline = Date.now() + 1500;
    while (isProcessAlive(child.pid) && Date.now() < exitDeadline) {
      await sleep(50);
    }

    if (isProcessAlive(child.pid)) {
      if (process.platform === 'win32') {
        try {
          execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        } catch {}
      } else {
        try {
          child.kill('SIGKILL');
        } catch {}
      }
    }

    await rmDirWithRetry(userDataDir);
  }

  const browser = {
    wsUrl,
    pid: child.pid,
    userDataDir,
    executablePath,
    newPage,
    close,
  };

  return {
    browser,
    newPage,
    close,
  };
}
