import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  INTERACTIVE_CARD_CLASS,
  INTERACTIVE_ITEM_CLASS,
  STATIC_INFO_CARD_CLASS,
  resolveSpecialtyIconName,
} from '../interactive-ui';

function collectFiles(rootDirs: string[]): string[] {
  const results: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        walk(fullPath);
      } else if (/\.(ts|tsx|js|cjs|mjs|sql|md|json|sh)$/.test(entry.name)) {
        results.push(fullPath);
      }
    }
  };
  for (const dir of rootDirs) walk(dir);
  return results;
}

test('interactive card classes expose pointer, hover elevation, active press, focus ring, and reduced-motion rules', () => {
  for (const cls of [INTERACTIVE_CARD_CLASS, INTERACTIVE_ITEM_CLASS]) {
    assert.match(cls, /\bcursor-pointer\b/);
    assert.match(cls, /\bhover:border-\[#441A8D\]/);
    assert.match(cls, /\bhover:shadow-/);
    assert.match(cls, /\bactive:scale-/);
    assert.match(cls, /\bfocus-visible:outline-/);
    assert.match(cls, /\bmotion-reduce:transition-none/);
  }

  assert.match(INTERACTIVE_CARD_CLASS, /motion-safe:hover:-translate-y-1/);
  assert.doesNotMatch(STATIC_INFO_CARD_CLASS, /\bcursor-pointer\b/);
  assert.doesNotMatch(STATIC_INFO_CARD_CLASS, /\bhover:/);
  assert.doesNotMatch(STATIC_INFO_CARD_CLASS, /\bactive:/);
});

test('all seeded and baseline specialty icon_key values resolve to distinct specialty icons', () => {
  const seedSql = fs.readFileSync(path.join(process.cwd(), 'supabase/seed.sql'), 'utf8');
  const publicDataTs = fs.readFileSync(path.join(process.cwd(), 'lib/public-data.ts'), 'utf8');

  const expectedPairs: Array<[string, string]> = [
    ['baby-care', 'baby'],
    ['baby', 'baby'],
    ['ear', 'ear'],
    ['stethoscope', 'stethoscope'],
    ['heart-pulse', 'heart-pulse'],
    ['heart-handshake', 'heart-handshake'],
    ['apple', 'apple'],
    ['flask', 'flask-conical'],
    ['flask-conical', 'flask-conical'],
  ];

  for (const [key, expected] of expectedPairs) {
    assert.equal(resolveSpecialtyIconName(key), expected);
  }

  for (const iconKey of ['baby-care', 'ear', 'stethoscope', 'heart-pulse', 'apple', 'flask']) {
    assert.ok(seedSql.includes(`'${iconKey}'`), `Expected seed.sql to reference icon_key ${iconKey}`);
    assert.ok(publicDataTs.includes(`'${iconKey}'`), `Expected lib/public-data.ts to reference icon_key ${iconKey}`);
  }
});

test('repository UI source, seed SQL, and scripts contain zero emojis or decorative Unicode symbol glyphs', () => {
  const cwd = process.cwd();
  const uiFiles = collectFiles(['app', 'components', 'lib', 'hooks', 'scripts'].map((d) => path.join(cwd, d)));
  uiFiles.push(path.join(cwd, 'supabase/seed.sql'));

  const emojiRe = /\p{Extended_Pictographic}/gu;
  const variationOrZwjRe = /[\uFE0F\u200D]/u;
  const decorativeSymbolRe = /[←→↑↓↔•✓✔✕✖✗★☆♦◆●◦▪▫]/u;

  for (const filePath of uiFiles) {
    // Allow regex literal inside this self-referential test file
    if (path.basename(filePath) === 'ui_accessibility_emoji.test.ts') continue;

    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(
      emojiRe.test(content),
      false,
      `Found Unicode pictographic emoji in ${path.relative(cwd, filePath)}`
    );
    assert.equal(
      variationOrZwjRe.test(content),
      false,
      `Found emoji variation selector or ZWJ in ${path.relative(cwd, filePath)}`
    );
    assert.equal(
      decorativeSymbolRe.test(content),
      false,
      `Found decorative symbol glyph in ${path.relative(cwd, filePath)}`
    );
  }

  const docsFiles = collectFiles([path.join(cwd, 'docs')]);
  for (const docPath of docsFiles) {
    const content = fs.readFileSync(docPath, 'utf8');
    assert.equal(
      emojiRe.test(content),
      false,
      `Found Unicode pictographic emoji in ${path.relative(cwd, docPath)}`
    );
  }
});
