import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '..');
const MAX_TRACKED_BYTES = 5 * 1024 * 1024; // 5 MB

const raw = execFileSync('git', ['ls-files', '-z'], { cwd: projectRoot });
const files = raw
  .toString('utf8')
  .split('\0')
  .filter((f) => f.length > 0 && existsSync(resolve(projectRoot, f)));

const entries = files.map((file) => ({
  file,
  bytes: statSync(resolve(projectRoot, file)).size,
}));

const totalBytes = entries.reduce((sum, entry) => sum + entry.bytes, 0);
const topFive = [...entries].sort((a, b) => b.bytes - a.bytes).slice(0, 5);

console.log(
  `[check-repo-size] Tracked files: ${String(entries.length)}, Total size: ${(totalBytes / 1024).toFixed(1)} KB (${String(totalBytes)} bytes)`,
);
console.log('[check-repo-size] Five largest tracked files:');
for (const entry of topFive) {
  console.log(`  - ${entry.file}: ${(entry.bytes / 1024).toFixed(1)} KB`);
}

if (totalBytes > MAX_TRACKED_BYTES) {
  console.error(
    `[check-repo-size] Tracked repository size (${String(totalBytes)} bytes) exceeds 5 MB limit (${String(MAX_TRACKED_BYTES)} bytes).`,
  );
  process.exit(1);
}
