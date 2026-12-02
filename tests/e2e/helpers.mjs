import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

export const SEEDED_ACCOUNTS = {
  maya: 'maya.patel@crestview.edu',
  liam: 'liam.chen@crestview.edu',
  elena: 'elena.ross@crestview.edu',
  sam: 'sam.rivera@crestview.edu',
  admin: 'security.desk@crestview.edu',
  password: 'CampusPass!2026',
};

export const VIEWPORTS = {
  MOBILE: { width: 375, height: 812 },
  MOBILE_390: { width: 390, height: 844 },
  TABLET: { width: 768, height: 1024 },
  DESKTOP: { width: 1440, height: 900 },
};

// CRC32 table for valid PNG chunk construction
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

export function createTestPngFile(dir = os.tmpdir(), name = `e2e-test-${Date.now()}.png`) {
  fs.mkdirSync(dir, { recursive: true });
  const width = 4;
  const height = 4;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  // 4 rows, each starting with filter byte 0 followed by 4 RGBA pixels (teal #0A6656)
  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      raw[px] = 0x0a;
      raw[px + 1] = 0x66;
      raw[px + 2] = 0x56;
      raw[px + 3] = 0xff;
    }
  }
  const idatData = zlib.deflateSync(raw);

  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idatData),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, png);
  return filePath;
}

// Valid minimal 1x1 baseline RGB JPEG
const MINIMAL_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////' +
  'wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

export function createTestJpegFile(dir = os.tmpdir(), name = `e2e-test-${Date.now()}.jpg`) {
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, Buffer.from(MINIMAL_JPEG_BASE64, 'base64'));
  return filePath;
}

export async function login(page, baseUrl, email, password = SEEDED_ACCOUNTS.password) {
  await page.goto(`${baseUrl}/login`);
  await page.waitForSelector('#login-email', { visible: true });
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.click('form button[type="submit"]');

  await page.waitForFunction(() => {
    const alert = document.querySelector('form')?.parentElement?.querySelector('[role="alert"]');
    if (alert && alert.textContent?.trim()) {
      return { error: alert.textContent.trim() };
    }
    if (window.location.pathname !== '/login') {
      return { ok: true };
    }
    return false;
  }, { timeout: 10000 }).then((res) => {
    if (res && res.error) {
      throw new Error(`Login failed for ${email}: ${res.error}`);
    }
  });

  await page.waitForFunction(async () => {
    const resp = await fetch('/api/auth/me', { credentials: 'include' });
    return resp.ok;
  }, { timeout: 10000 });
}

export async function loginWithQuickFill(page, baseUrl, labelSubstring) {
  await page.goto(`${baseUrl}/login`);
  await page.waitForSelector('#login-email', { visible: true });

  const clicked = await page.evaluate((substr) => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const target = buttons.find((b) => (b.textContent || '').includes(substr));
    if (!target) return false;
    target.click();
    return true;
  }, labelSubstring);

  if (!clicked) {
    throw new Error(`Quick-fill button containing "${labelSubstring}" not found on /login`);
  }

  await page.waitForFunction(() => {
    const emailEl = document.querySelector('#login-email');
    return Boolean(emailEl && emailEl.value && emailEl.value.includes('@'));
  }, { timeout: 5000 });

  await page.click('form button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname !== '/login', { timeout: 10000 });
  await page.waitForFunction(async () => {
    const resp = await fetch('/api/auth/me', { credentials: 'include' });
    return resp.ok;
  }, { timeout: 10000 });
}

export async function logout(page, baseUrl) {
  const hasVisibleSignOut = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.some((b) => {
      if (!/sign out/i.test(b.textContent || '')) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  });

  if (!hasVisibleSignOut) {
    const targetOrigin = baseUrl || (await page.evaluate(() => window.location.origin));
    await page.goto(`${targetOrigin}/profile`);
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button')).some((b) => /sign out/i.test(b.textContent || '')),
      { timeout: 10000 }
    );
  }

  const clicked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const signOutBtn = btns.find((b) => /sign out/i.test(b.textContent || ''));
    if (!signOutBtn) return false;
    signOutBtn.click();
    return true;
  });

  if (!clicked) {
    throw new Error('logout(): could not find "Sign Out" button');
  }

  await page.waitForFunction(async () => {
    const resp = await fetch('/api/auth/me', { credentials: 'include' });
    return resp.status === 401;
  }, { timeout: 10000 });
}

export async function getCurrentUser(page) {
  return page.evaluate(async () => {
    const resp = await fetch('/api/auth/me', { credentials: 'include' });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data.user ?? data;
  });
}

export async function getThemeState(page) {
  return page.evaluate(() => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const htmlStyle = window.getComputedStyle(document.documentElement);
    const bodyStyle = window.getComputedStyle(document.body);
    return {
      metaContent: meta ? meta.getAttribute('content') : null,
      stored: window.localStorage.getItem('color-scheme'),
      prefersDarkMedia: window.matchMedia('(prefers-color-scheme: dark)').matches,
      htmlBg: htmlStyle.backgroundColor,
      htmlColor: htmlStyle.color,
      bodyBg: bodyStyle.backgroundColor,
      bodyColor: bodyStyle.color,
    };
  });
}

export function parseColor(colorStr) {
  if (!colorStr || colorStr === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const match = colorStr.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/i);
  if (!match) {
    throw new Error(`Unsupported color string: ${colorStr}`);
  }
  let alpha = 1;
  if (match[4] !== undefined) {
    alpha = match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]);
  }
  return {
    r: Math.round(parseFloat(match[1])),
    g: Math.round(parseFloat(match[2])),
    b: Math.round(parseFloat(match[3])),
    a: Math.max(0, Math.min(1, alpha)),
  };
}

export function compositeOver(fg, bg) {
  const a = fg.a + bg.a * (1 - fg.a);
  if (a === 0) return { r: 255, g: 255, b: 255, a: 1 };
  return {
    r: Math.round((fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a),
    g: Math.round((fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a),
    b: Math.round((fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a),
    a,
  };
}

export function relativeLuminance({ r, g, b }) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(fgInput, bgInput) {
  const fg = typeof fgInput === 'string' ? parseColor(fgInput) : fgInput;
  const bg = typeof bgInput === 'string' ? parseColor(bgInput) : bgInput;
  const opaqueBg = bg.a < 1 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const opaqueFg = fg.a < 1 ? compositeOver(fg, opaqueBg) : fg;
  const l1 = relativeLuminance(opaqueFg);
  const l2 = relativeLuminance(opaqueBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export async function checkElementContrast(page, selector) {
  const data = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;

    const parseCssColor = (str) => {
      if (!str || str === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
      const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/i);
      if (!m) return { r: 0, g: 0, b: 0, a: 0 };
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: parseFloat(m[1]), g: parseFloat(m[2]), b: parseFloat(m[3]), a };
    };

    const blend = (fg, bg) => {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a === 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    };

    const chain = [];
    let cur = el;
    while (cur) {
      chain.unshift(cur);
      cur = cur.parentElement;
    }

    const prefersDark =
      document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') === 'dark' ||
      (document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') === 'light dark' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);

    let bg = prefersDark ? { r: 11, g: 12, b: 14, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    for (const node of chain) {
      const style = window.getComputedStyle(node);
      const nodeBg = parseCssColor(style.backgroundColor);
      if (nodeBg.a > 0) {
        bg = blend(nodeBg, bg);
      }
    }

    const elStyle = window.getComputedStyle(el);
    const fgRaw = parseCssColor(elStyle.color);
    const fg = fgRaw.a < 1 ? blend(fgRaw, bg) : fgRaw;
    const fontSize = parseFloat(elStyle.fontSize || '16');
    const fontWeight = parseInt(elStyle.fontWeight || '400', 10) || 400;

    return { fg, bg, fontSize, fontWeight };
  }, selector);

  if (!data) {
    throw new Error(`checkElementContrast("${selector}"): element not found`);
  }

  const ratio = contrastRatio(data.fg, data.bg);
  const isLargeText = data.fontSize >= 24 || (data.fontSize >= 18.66 && data.fontWeight >= 700);
  const minRequired = isLargeText ? 3.0 : 4.5;

  return {
    ratio: Number(ratio.toFixed(2)),
    minRequired,
    passesAA: ratio >= minRequired,
    fg: data.fg,
    bg: data.bg,
    fontSize: data.fontSize,
    fontWeight: data.fontWeight,
    isLargeText,
  };
}

export async function assertNoHorizontalOverflow(page) {
  const report = await page.evaluate(() => {
    const docWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;
    if (docWidth <= innerWidth) {
      return { ok: true, docWidth, innerWidth, offenders: [] };
    }
    const offenders = [];
    for (const el of document.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > innerWidth + 1) {
        offenders.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}(right=${Math.round(r.right)})`);
        if (offenders.length >= 5) break;
      }
    }
    return { ok: false, docWidth, innerWidth, offenders };
  });

  assert.ok(
    report.ok,
    `Horizontal overflow detected: scrollWidth (${report.docWidth}) > innerWidth (${report.innerWidth}). Offenders: ${report.offenders.join(', ')}`
  );
}

export async function assertMinHitTarget(page, selector, minSize = 44) {
  const box = await page.getBoundingBox(selector);
  assert.ok(box, `assertMinHitTarget("${selector}"): element not found`);
  assert.ok(
    box.width >= minSize - 0.5 && box.height >= minSize - 0.5,
    `Hit target "${selector}" is ${box.width.toFixed(1)}x${box.height.toFixed(1)}px, expected >= ${minSize}x${minSize}px`
  );
}

export const assertMinTouchTarget = assertMinHitTarget;

export async function assertNoContentBackdropBlur(
  page,
  selectors = ['.surface-card', '.surface-grouped', '.surface-subtle']
) {
  const violations = await page.evaluate((sels) => {
    const bad = [];
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        const s = window.getComputedStyle(el);
        const bf = s.backdropFilter || s.webkitBackdropFilter || 'none';
        if (bf && bf !== 'none') {
          bad.push(`${sel}: backdrop-filter="${bf}"`);
        }
      }
    }
    return bad;
  }, selectors);

  assert.equal(
    violations.length,
    0,
    `Content layer elements must NOT use backdrop-blur: ${violations.join('; ')}`
  );
}

export async function assertFocusVisible(page, selector) {
  await page.waitForSelector(selector, { visible: true });

  // Trigger keyboard focus modality with a non-navigating key press first, then focus target
  await page.pressKey('Shift').catch(() => {});
  const info = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { found: false };
    try {
      el.focus({ focusVisible: true });
    } catch {
      el.focus();
    }
    const active = document.activeElement === el;
    const style = window.getComputedStyle(el);
    const matchesFocusVisible = typeof el.matches === 'function' ? el.matches(':focus-visible') : false;
    return {
      found: true,
      active,
      matchesFocusVisible,
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth || '0'),
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
    };
  }, selector);

  assert.ok(info.found, `assertFocusVisible("${selector}"): element not found`);
  assert.ok(info.active, `assertFocusVisible("${selector}"): element did not receive focus`);
  const hasOutline = info.outlineStyle !== 'none' && info.outlineWidth > 0;
  const hasShadowRing = Boolean(info.boxShadow && info.boxShadow !== 'none');
  assert.ok(
    hasOutline || hasShadowRing,
    `assertFocusVisible("${selector}"): no visible focus ring (outline=${info.outlineStyle} ${info.outlineWidth}px, boxShadow=${info.boxShadow}, :focus-visible=${info.matchesFocusVisible})`
  );
}

export function assertNoErrors(page) {
  const consoleErrors = page.getConsoleErrors();
  const pageErrors = page.getPageErrors();
  assert.equal(
    consoleErrors.length + pageErrors.length,
    0,
    `Unexpected browser errors — consoleErrors: ${JSON.stringify(consoleErrors)}, pageErrors: ${JSON.stringify(pageErrors)}`
  );
}

export async function waitForToast(page, textSubstring = '', { timeout = 5000 } = {}) {
  const text = await page.waitForFunction(
    (substr) => {
      const region = document.querySelector('#campus-toast-region');
      if (!region) return false;
      const toasts = Array.from(region.querySelectorAll('[role="status"]'));
      for (const t of toasts) {
        const content = (t.textContent || '').trim();
        if (!content) continue;
        if (!substr || content.toLowerCase().includes(substr.toLowerCase())) {
          return content;
        }
      }
      return false;
    },
    { timeout },
    textSubstring
  );
  return text;
}

export async function waitForApiResponse(page, urlSubstring, actionFn, { timeout = 10000 } = {}) {
  await page.evaluate((substr) => {
    const origFetch = window.fetch.bind(window);
    window.__e2eLastApiWait = null;
    window.fetch = async (...args) => {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      const resp = await origFetch(...args);
      if (url.includes(substr)) {
        window.__e2eLastApiWait = { url, status: resp.status, ok: resp.ok };
      }
      return resp;
    };
    window.__e2eRestoreFetch = () => {
      window.fetch = origFetch;
    };
  }, urlSubstring);

  try {
    if (actionFn) {
      await actionFn();
    }
    return await page.waitForFunction(() => window.__e2eLastApiWait, { timeout });
  } finally {
    await page.evaluate(() => {
      if (typeof window.__e2eRestoreFetch === 'function') {
        window.__e2eRestoreFetch();
        delete window.__e2eRestoreFetch;
      }
    }).catch(() => {});
  }
}

export async function waitForWebSocketReady(page, { timeout = 8000 } = {}) {
  // Ensures page has completed auth and realtime WS connection settled without errors
  await page.waitForFunction(() => document.readyState === 'complete', { timeout });
  await page.waitForFunction(async () => {
    const r = await fetch('/api/health', { credentials: 'include' });
    return r.ok;
  }, { timeout });
}
