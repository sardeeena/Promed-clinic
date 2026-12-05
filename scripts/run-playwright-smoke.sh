#!/usr/bin/env bash
set -euo pipefail

PLAYWRIGHT_VERSION="1.57.0"
if [[ "${CI:-}" == "true" ]]; then
  npx --yes --package="playwright@${PLAYWRIGHT_VERSION}" -c 'playwright install --with-deps chromium'
else
  npx --yes --package="playwright@${PLAYWRIGHT_VERSION}" -c 'playwright install chromium'
fi

npx --yes --package="playwright@${PLAYWRIGHT_VERSION}" -c 'PLAYWRIGHT_PACKAGE_PATH="$(dirname "$(dirname "$(command -v playwright)")")/playwright" node scripts/playwright-smoke.cjs'
