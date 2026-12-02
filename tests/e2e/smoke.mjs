import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser } from './cdp.mjs';
import { startTestServer } from './harness.mjs';
import {
  SEEDED_ACCOUNTS,
  VIEWPORTS,
  assertMinHitTarget,
  assertNoErrors,
  assertNoHorizontalOverflow,
  checkElementContrast,
  createTestPngFile,
  getCurrentUser,
  getThemeState,
  login,
} from './helpers.mjs';

function isPidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function collectFilesRecursive(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursive(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

export const tests = [
  {
    id: 'SMOKE-01',
    tier: 'smoke',
    feature: 'F6',
    name: 'Ephemeral server startup (port != 3001), /api/health, and Home / render with zero errors',
    run: async (ctx) => {
      assert.ok(ctx.port > 0 && ctx.port !== 3001, `Expected ephemeral port != 3001, got ${ctx.port}`);

      const healthRes = await fetch(`${ctx.baseUrl}/api/health`);
      assert.equal(healthRes.status, 200, 'Expected /api/health HTTP 200');
      const healthBody = await healthRes.json();
      assert.equal(healthBody.status, 'ok', 'Expected /api/health status=ok');

      const page = await ctx.newPage();
      await page.goto(`${ctx.baseUrl}/`);
      await page.waitForSelector('h1', { visible: true });
      await page.waitForSelector('#home-search', { visible: true });

      const heading = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
      assert.ok(heading.includes('Campus Lost & Found'), `Unexpected Home h1: "${heading}"`);

      // Wait for seeded item cards to finish loading
      await page.waitForFunction(
        () => document.querySelectorAll('a[href^="/found/"], a[href^="/lost/"]').length > 0,
        { timeout: 10000 }
      );

      assertNoErrors(page);
    },
  },
  {
    id: 'SMOKE-02',
    tier: 'smoke',
    feature: 'F1',
    name: 'prefers-color-scheme dark emulation + header theme toggle updates meta, computed bg, and WCAG contrast',
    run: async (ctx) => {
      const page = await ctx.newPage({ colorScheme: 'dark' });
      await page.goto(`${ctx.baseUrl}/`);
      await page.waitForSelector('h1', { visible: true });
      await page.waitForSelector('button[aria-label^="Switch to "]', { visible: true });

      const before = await getThemeState(page);
      assert.equal(before.prefersDarkMedia, true, 'Expected prefers-color-scheme: dark media emulation to match');

      const beforeContrast = await checkElementContrast(page, 'h1');
      assert.ok(
        beforeContrast.passesAA,
        `Initial h1 contrast failed AA: ${beforeContrast.ratio}:1 (min ${beforeContrast.minRequired}:1)`
      );

      await page.click('button[aria-label^="Switch to "]');
      await page.waitForFunction(
        (prevMeta, prevBg) => {
          const meta = document.querySelector('meta[name="color-scheme"]')?.getAttribute('content');
          const bg = window.getComputedStyle(document.body).backgroundColor;
          return meta !== prevMeta || bg !== prevBg;
        },
        { timeout: 5000 },
        before.metaContent,
        before.bodyBg
      );

      const after = await getThemeState(page);
      assert.notEqual(after.metaContent, before.metaContent, 'Expected meta[name="color-scheme"] to change on toggle');
      assert.notEqual(after.bodyBg, before.bodyBg, 'Expected computed body backgroundColor to change on toggle');

      const afterContrast = await checkElementContrast(page, 'h1');
      assert.ok(
        afterContrast.passesAA,
        `Toggled theme h1 contrast failed AA: ${afterContrast.ratio}:1 (min ${afterContrast.minRequired}:1)`
      );

      // Toggle a second time to verify bidirectional switching
      await page.click('button[aria-label^="Switch to "]');
      await page.waitForFunction(
        (prevMeta) => document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') !== prevMeta,
        { timeout: 5000 },
        after.metaContent
      );

      assertNoErrors(page);
    },
  },
  {
    id: 'SMOKE-03',
    tier: 'smoke',
    feature: 'F8',
    name: 'Seeded UI login and authenticated /my-reports and /profile routes',
    run: async (ctx) => {
      const page = await ctx.newPage();
      await login(page, ctx.baseUrl, SEEDED_ACCOUNTS.maya, SEEDED_ACCOUNTS.password);

      const user = await getCurrentUser(page);
      assert.ok(user, 'Expected authenticated user from /api/auth/me');
      assert.equal(user.email, SEEDED_ACCOUNTS.maya);

      await page.goto(`${ctx.baseUrl}/my-reports`);
      await page.waitForSelector('h1', { visible: true });
      const myReportsPath = await page.evaluate(() => window.location.pathname);
      assert.equal(myReportsPath, '/my-reports', 'Expected authenticated access to /my-reports');

      await page.goto(`${ctx.baseUrl}/profile`);
      await page.waitForSelector('#prof-name', { visible: true });
      const profName = await page.evaluate(() => document.querySelector('#prof-name')?.value || '');
      assert.equal(profName, 'Maya Patel', 'Expected Maya Patel profile name');

      assertNoErrors(page);
    },
  },
  {
    id: 'SMOKE-04',
    tier: 'smoke',
    feature: 'F4',
    name: 'Multi-context isolation keeps concurrent browser contexts auth and theme state separate',
    run: async (ctx) => {
      const pageA = await ctx.newPage();
      const pageB = await ctx.newPage();

      await login(pageA, ctx.baseUrl, SEEDED_ACCOUNTS.maya, SEEDED_ACCOUNTS.password);
      await login(pageB, ctx.baseUrl, SEEDED_ACCOUNTS.liam, SEEDED_ACCOUNTS.password);

      const [userA, userB] = await Promise.all([getCurrentUser(pageA), getCurrentUser(pageB)]);
      assert.equal(userA?.email, SEEDED_ACCOUNTS.maya, 'Context A should remain Maya Patel');
      assert.equal(userB?.email, SEEDED_ACCOUNTS.liam, 'Context B should remain Liam Chen');

      // Mutate theme only in context A
      await pageA.waitForSelector('button[aria-label^="Switch to "]', { visible: true });
      const themeBBefore = await getThemeState(pageB);
      await pageA.click('button[aria-label^="Switch to "]');
      const themeBAfter = await getThemeState(pageB);
      assert.equal(themeBAfter.stored, themeBBefore.stored, 'Context B localStorage theme must stay isolated');

      assertNoErrors(pageA);
      assertNoErrors(pageB);
    },
  },
  {
    id: 'SMOKE-05',
    tier: 'smoke',
    feature: 'F2',
    name: 'Mobile viewport (375x812) has zero horizontal overflow, visible bottom nav, and >=44x44px hit targets',
    run: async (ctx) => {
      const page = await ctx.newPage({
        width: VIEWPORTS.MOBILE.width,
        height: VIEWPORTS.MOBILE.height,
        mobile: true,
      });

      await page.goto(`${ctx.baseUrl}/`);
      await page.waitForSelector('h1', { visible: true });
      await page.waitForSelector('nav[aria-label="Mobile bottom navigation"]', { visible: true });

      await assertNoHorizontalOverflow(page);

      const navSelector = 'nav[aria-label="Mobile bottom navigation"]';
      const linkCount = await page.evaluate(
        (sel) => document.querySelectorAll(`${sel} a`).length,
        navSelector
      );
      assert.equal(linkCount, 5, 'Expected 5 links in mobile bottom navigation');

      for (let i = 1; i <= linkCount; i++) {
        await assertMinHitTarget(page, `${navSelector} a:nth-of-type(${i})`, 44);
      }

      assertNoErrors(page);
    },
  },
  {
    id: 'SMOKE-06',
    tier: 'smoke',
    feature: 'F9',
    name: 'Real PNG upload via DOM.setFileInputFiles on /report-found and clean server/browser teardown',
    run: async () => {
      const imgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-lf-e2e-img-'));
      const pngPath = createTestPngFile(imgDir, 'smoke-item.png');

      const subServer = await startTestServer();
      const subBrowser = await launchBrowser();
      const subServerTmp = subServer.tmpDir;
      const subBrowserDir = subBrowser.browser.userDataDir;
      const subBrowserPid = subBrowser.browser.pid;

      try {
        const page = await subBrowser.newPage();
        await login(page, subServer.baseUrl, SEEDED_ACCOUNTS.maya, SEEDED_ACCOUNTS.password);
        await page.goto(`${subServer.baseUrl}/report-found`);
        await page.waitForSelector('#fnd-title', { visible: true });
        await page.waitForSelector('input[type="file"]');

        await page.uploadFiles('input[type="file"]', [pngPath]);

        // Wait for uploaded thumbnail image to render and finish decoding
        await page.waitForFunction(() => {
          const img = document.querySelector('img[alt^="Uploaded item"]');
          return Boolean(img && img.getAttribute('src')?.startsWith('/uploads/') && img.complete && img.naturalWidth > 0);
        }, { timeout: 10000 });

        const uploadLabel = await page.evaluate(() => document.body.innerText);
        assert.ok(uploadLabel.includes('1 / 5 uploaded'), 'Expected PhotoUploader counter to show "1 / 5 uploaded"');

        const uploadedFiles = collectFilesRecursive(subServer.uploadsDir);
        assert.ok(uploadedFiles.length >= 1, 'Expected uploaded PNG file to exist in isolated uploadsDir');

        assertNoErrors(page);
      } finally {
        await subBrowser.close();
        await subServer.close();
        fs.rmSync(imgDir, { recursive: true, force: true });
      }

      assert.equal(fs.existsSync(subServerTmp), false, `Expected server temp dir removed: ${subServerTmp}`);
      assert.equal(fs.existsSync(subBrowserDir), false, `Expected browser temp dir removed: ${subBrowserDir}`);
      assert.equal(isPidAlive(subBrowserPid), false, `Expected browser PID ${subBrowserPid} terminated`);
    },
  },
];
