import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceDir = join(root, 'src');
const outputDir = join(root, 'dist');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
// A returning player must not mix an old cached replay module with a new release.
const revision = '?v=' + encodeURIComponent(version);
const stage = await mkdtemp(join(root, '.build-'));
const dependencies = new Set();
let modules = 0;

// The transformer formats static import and re-export declarations on a line.
// Inspect their module paths and literal dynamic imports. Skip ordinary literals
// and comments so text displayed by the game never becomes a file dependency.
const declaration = /^(?:import\s+(?:[^"'\n;]*?\sfrom\s+)?|export\s+(?:\*[^"'\n;]*|\{[^}\n]*\})\s+from\s+)/;
const dynamic = /\bimport\s*\(\s*/;
const specifier = /(?<quote>["'])(?<path>\.{1,2}\/[^"'\n]+)\.ts\k<quote>/;
const literal = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//;
const modulePaths = new RegExp(`(?<keyword>${declaration.source}|${dynamic.source})${specifier.source}|${literal.source}`, 'gm');

async function emitDirectory(relative = '') {
  const destination = join(stage, 'src', relative);
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(join(sourceDir, relative), { withFileTypes: true })) {
    const path = join(relative, entry.name);
    if (entry.isDirectory()) {
      await emitDirectory(path);
      continue;
    }
    if (entry.name.endsWith('.css')) {
      await cp(join(sourceDir, path), join(stage, 'src', path));
      continue;
    }
    if (!entry.name.endsWith('.ts') || entry.name.endsWith('.d.ts')) continue;
    const source = await readFile(join(sourceDir, path), 'utf8');
    const target = join(stage, 'src', path.replace(/\.ts$/, '.js'));
    const js = stripTypeScriptTypes(source, { mode: 'transform' })
      .replace(modulePaths, (original, ...args) => {
        const { keyword, quote, path } = args.at(-1);
        if (!keyword) return original;
        const rewritten = path + '.js';
        dependencies.add(resolve(dirname(target), rewritten));
        return keyword + quote + rewritten + revision + quote;
      });
    await writeFile(target, js);
    modules++;
  }
}

try {
  await cp(join(root, 'public'), stage, { recursive: true });
  const index = await readFile(join(root, 'index.html'), 'utf8');
  const html = index.replace(/((?:src|href)="\.\/src\/[^"?]+\.(?:js|css))"/g, '$1' + revision + '"');
  await writeFile(join(stage, 'index.html'), html);
  for (const [, path] of index.matchAll(/(?:src|href)=["'](\.\/[^"'?#]+)["']/g)) {
    dependencies.add(resolve(stage, path));
  }
  await emitDirectory();
  for (const dependency of dependencies) {
    await stat(dependency);
  }
  await rm(outputDir, { recursive: true, force: true });
  await rename(stage, outputDir);
  console.log(`Built ${modules} browser modules and local assets in dist/.`);
} finally {
  await rm(stage, { recursive: true, force: true });
}
