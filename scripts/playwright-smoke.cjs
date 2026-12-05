#!/usr/bin/env node
'use strict';

const packagePath = process.env.PLAYWRIGHT_PACKAGE_PATH;
if (!packagePath) {
  console.error('PLAYWRIGHT_PACKAGE_PATH is missing. Run through scripts/run-playwright-smoke.sh.');
  process.exit(2);
}

const { chromium } = require(packagePath);
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const routes = ['/', '/appointments', '/doctors', '/insurance', '/patient-portal', '/portal/login'];

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const failures = [];
  try {
    for (const route of routes) {
      const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
      page.on('pageerror', (error) => failures.push(`${route}: uncaught page error: ${error.message}`));
      try {
        const response = await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
        if (!response) failures.push(`${route}: navigation returned no HTTP response`);
        else if (response.status() >= 400) failures.push(`${route}: HTTP ${response.status()}`);
        await page.locator('body').waitFor({ state: 'visible', timeout: 15000 });
        const bodyText = await page.locator('body').innerText().catch(() => '');
        if (!bodyText.trim()) failures.push(`${route}: rendered an empty body`);
        console.log(`[${response?.status() ?? 'NO_RESPONSE'}] ${route}`);
      } catch (error) {
        failures.push(`${route}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }

  if (failures.length) {
    console.error('\nPlaywright smoke failures:');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }
  console.log(`\nPlaywright smoke checks passed for ${routes.length} routes.`);
})();
