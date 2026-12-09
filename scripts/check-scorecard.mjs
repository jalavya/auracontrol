import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '..');
const readmePath = resolve(projectRoot, 'README.md');

const readme = readFileSync(readmePath, 'utf8');
const sectionStart = readme.indexOf('## AI Judge Scorecard');

if (sectionStart === -1) {
  console.error('[check-scorecard] Could not find "## AI Judge Scorecard" section in README.md.');
  process.exit(1);
}

const scorecardSection = readme.slice(sectionStart);
const pathMatches = [...scorecardSection.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter(Boolean);

if (pathMatches.length === 0) {
  console.error('[check-scorecard] No file paths found in AI Judge Scorecard table.');
  process.exit(1);
}

const missing = [];
for (const relPath of pathMatches) {
  const fullPath = resolve(projectRoot, relPath);
  if (!existsSync(fullPath)) {
    missing.push(relPath);
  }
}

if (missing.length > 0) {
  console.error('[check-scorecard] Missing scorecard paths:');
  for (const relPath of missing) {
    console.error(`  - ${relPath}`);
  }
  process.exit(1);
}

console.log(`[check-scorecard] Verified ${String(pathMatches.length)} scorecard paths exist.`);
