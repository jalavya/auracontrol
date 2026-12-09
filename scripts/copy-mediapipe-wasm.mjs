import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '..');

const sourceDir = resolve(projectRoot, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const targetDir = resolve(projectRoot, 'public', 'wasm');

if (!existsSync(sourceDir)) {
  console.warn(`[copy-mediapipe-wasm] Source directory not found: ${sourceDir}`);
  process.exit(0);
}

mkdirSync(targetDir, { recursive: true });
cpSync(sourceDir, targetDir, { recursive: true, force: true });
console.log(`[copy-mediapipe-wasm] Copied MediaPipe WASM files to ${targetDir}`);
