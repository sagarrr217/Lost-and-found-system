import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './cdp.mjs';
import { startTestServer } from './harness.mjs';
import * as helpers from './helpers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TIER_MODULES = [
  { key: 'smoke', file: 'smoke.mjs', label: 'Smoke' },
  { key: '1', file: 'tier1-features.mjs', label: 'Tier 1 (Features)' },
  { key: '2', file: 'tier2-boundaries.mjs', label: 'Tier 2 (Boundaries & HIG)' },
  { key: '3', file: 'tier3-combinations.mjs', label: 'Tier 3 (Pairwise)' },
  { key: '4', file: 'tier4-scenarios.mjs', label: 'Tier 4 (Scenarios)' },
];

function parseCliArgs(argv) {
  let tier = 'all';
  let filter = '';
  let json = false;
  let browser = process.env.E2E_BROWSER || undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg.startsWith('--tier=')) {
      tier = arg.slice('--tier='.length).trim().toLowerCase();
    } else if (arg === '--tier' && argv[i + 1]) {
      tier = argv[++i].trim().toLowerCase();
    } else if (arg.startsWith('--filter=')) {
      filter = arg.slice('--filter='.length).trim();
    } else if (arg === '--filter' && argv[i + 1]) {
      filter = argv[++i].trim();
    } else if (arg.startsWith('--browser=')) {
      browser = arg.slice('--browser='.length).trim().toLowerCase();
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node tests/e2e/runner.mjs [--tier=1|2|3|4|smoke|all] [--filter=<pattern>] [--json] [--browser=chrome|edge]'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  const validTiers = new Set(['all', 'smoke', '1', '2', '3', '4']);
  if (!validTiers.has(tier)) {
    throw new Error(`Invalid --tier="${tier}". Expected one of: 1, 2, 3, 4, smoke, all`);
  }

  return { tier, filter, json, browser };
}

async function loadSelectedModules(tier) {
  if (tier !== 'all') {
    const entry = TIER_MODULES.find((m) => m.key === tier);
    const fullPath = path.join(__dirname, entry.file);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Requested tier "${tier}" module not found: ${fullPath}`);
    }
    const mod = await import(pathToFileURL(fullPath).href);
    return [{ ...entry, fullPath, tests: mod.tests || [] }];
  }

  const loaded = [];
  for (const entry of TIER_MODULES) {
    const fullPath = path.join(__dirname, entry.file);
    if (!fs.existsSync(fullPath)) continue;
    const mod = await import(pathToFileURL(fullPath).href);
    loaded.push({ ...entry, fullPath, tests: mod.tests || [] });
  }
  return loaded;
}

function summarizeBy(results, keyFn) {
  const map = new Map();
  for (const r of results) {
    const key = keyFn(r);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { total: 0, passed: 0, failed: 0, durationMs: 0 };
      map.set(key, bucket);
    }
    bucket.total += 1;
    if (r.passed) bucket.passed += 1;
    else bucket.failed += 1;
    bucket.durationMs += r.durationMs;
  }
  return Object.fromEntries(map.entries());
}

async function main() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[runner] ${err.message}`);
    process.exit(2);
  }

  const activeCleanups = new Set();
  let shuttingDown = false;

  const runCleanups = async () => {
    const tasks = [...activeCleanups].reverse();
    activeCleanups.clear();
    for (const fn of tasks) {
      try {
        await fn();
      } catch (err) {
        console.error('[runner] Cleanup error:', err?.message || err);
      }
    }
  };

  const handleSignal = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.error(`\n[runner] Received ${signal}, cleaning up active browsers/servers...`);
    await runCleanups();
    process.exit(130);
  };

  process.on('SIGINT', () => void handleSignal('SIGINT'));
  process.on('SIGTERM', () => void handleSignal('SIGTERM'));

  let modules;
  try {
    modules = await loadSelectedModules(args.tier);
  } catch (err) {
    console.error(`[runner] ${err.message}`);
    process.exit(1);
  }

  const filterLower = args.filter.toLowerCase();
  const selectedTests = [];
  for (const mod of modules) {
    for (const t of mod.tests) {
      if (filterLower) {
        const hay = `${t.id} ${t.tier} ${t.feature} ${t.name}`.toLowerCase();
        if (!hay.includes(filterLower)) continue;
      }
      selectedTests.push(t);
    }
  }

  if (selectedTests.length === 0) {
    const msg = `No E2E tests matched (tier=${args.tier}, filter=${args.filter || 'none'}).`;
    if (args.json) {
      console.log(JSON.stringify({ ok: false, error: msg, summary: { total: 0, passed: 0, failed: 0 }, results: [] }, null, 2));
    } else {
      console.error(`[runner] ${msg}`);
    }
    process.exit(1);
  }

  const suiteStart = Date.now();
  const results = [];
  let server = null;
  let browserSession = null;

  try {
    server = await startTestServer();
    activeCleanups.add(() => server.close());

    browserSession = await launchBrowser({ browser: args.browser });
    activeCleanups.add(() => browserSession.close());

    const trackedStartTestServer = async (opts) => {
      const s = await startTestServer(opts);
      activeCleanups.add(() => s.close());
      return s;
    };

    const trackedLaunchBrowser = async (opts) => {
      const b = await launchBrowser({ browser: args.browser, ...opts });
      activeCleanups.add(() => b.close());
      return b;
    };

    if (!args.json) {
      console.log(
        `Running ${selectedTests.length} E2E test(s) [tier=${args.tier}${args.filter ? `, filter=${args.filter}` : ''}] on ${server.baseUrl} (${path.basename(browserSession.browser.executablePath)})`
      );
    }

    for (const test of selectedTests) {
      const openedPages = new Set();
      const testStart = Date.now();
      let passed = false;
      let errorMsg = null;

      const ctx = {
        baseUrl: server.baseUrl,
        port: server.port,
        server,
        browser: browserSession.browser,
        newPage: async (pageOpts) => {
          const page = await browserSession.newPage(pageOpts);
          openedPages.add(page);
          return page;
        },
        resetDb: () => server.resetDb(),
        launchBrowser: trackedLaunchBrowser,
        startTestServer: trackedStartTestServer,
        registerCleanup: (fn) => activeCleanups.add(fn),
        helpers,
      };

      try {
        await test.run(ctx);
        passed = true;
      } catch (err) {
        passed = false;
        errorMsg = err?.stack || err?.message || String(err);
      } finally {
        await Promise.allSettled([...openedPages].map((p) => p.close()));
      }

      const durationMs = Date.now() - testStart;
      results.push({
        id: test.id,
        tier: String(test.tier),
        feature: test.feature,
        name: test.name,
        passed,
        durationMs,
        ...(errorMsg ? { error: errorMsg } : {}),
      });

      if (!args.json) {
        const badge = passed ? 'PASS' : 'FAIL';
        console.log(`  [${badge}] ${test.id} (${test.feature}) — ${test.name} (${durationMs}ms)`);
        if (!passed) {
          console.error(`         ${errorMsg}`);
        }
      }
    }
  } finally {
    await runCleanups();
  }

  const totalDurationMs = Date.now() - suiteStart;
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const byTier = summarizeBy(results, (r) => r.tier);
  const byFeature = summarizeBy(results, (r) => r.feature);

  const report = {
    ok: failedCount === 0 && results.length > 0,
    tier: args.tier,
    filter: args.filter || null,
    summary: {
      total: results.length,
      passed: passedCount,
      failed: failedCount,
      durationMs: totalDurationMs,
    },
    byTier,
    byFeature,
    results,
  };

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('\n--- Summary by Tier ---');
    for (const [k, s] of Object.entries(byTier)) {
      console.log(`  Tier ${k}: ${s.passed}/${s.total} passed (${s.durationMs}ms)`);
    }
    console.log('\n--- Summary by Feature ---');
    for (const [k, s] of Object.entries(byFeature)) {
      console.log(`  ${k}: ${s.passed}/${s.total} passed (${s.durationMs}ms)`);
    }
    console.log(
      `\nTotal: ${passedCount}/${results.length} passed, ${failedCount} failed (${totalDurationMs}ms)`
    );
  }

  process.exit(report.ok ? 0 : 1);
}

main().catch((err) => {
  console.error('[runner] Fatal error:', err?.stack || err?.message || err);
  process.exit(1);
});
