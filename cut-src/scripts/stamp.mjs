// Writes build-stamp.json after `vite build`: a hash of every build input in
// cut-src/ and of every file in ../cut/. scripts/cut-page.test.mjs recomputes
// both, so CI fails when cut-src/ changes without a rebuild or cut/ is edited
// by hand. (Vercel serves the committed cut/ and runs no npm install.)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const OUT = fileURLToPath(new URL('../../cut', import.meta.url));
export const INPUTS = ['index.html', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'public', 'src'];

function walk(dir) {
  return readdirSync(dir).sort().flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function hashTree(root, entries) {
  const hash = createHash('sha256');
  const files = entries.flatMap((e) => { const p = join(root, e); return statSync(p).isDirectory() ? walk(p) : [p]; });
  for (const f of files.sort()) {
    hash.update(relative(root, f).split('\\').join('/'));
    hash.update('\0');
    hash.update(readFileSync(f).toString('utf8').replace(/\r\n/g, '\n'));
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function computeStamp(srcDir = SRC, outDir = OUT) {
  return { source: hashTree(srcDir, INPUTS), output: hashTree(outDir, readdirSync(outDir)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(join(SRC, 'build-stamp.json'), JSON.stringify(computeStamp(), null, 2) + '\n');
  console.log('build-stamp.json written');
}
