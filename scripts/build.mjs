import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const rootDir = path.resolve(import.meta.dirname, '..');
const uiOutDir = path.join(rootDir, 'entry', 'ui');
const distDir = path.join(rootDir, 'dist');
const distUiDir = path.join(distDir, 'entry', 'ui');

async function copyStaticAssets() {
  await mkdir(uiOutDir, { recursive: true });
  await copyFile(
    path.join(rootDir, 'src', 'ui', 'index.html'),
    path.join(uiOutDir, 'index.html'),
  );
}

async function stageDistPackage() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distUiDir, { recursive: true });
  await Promise.all([
    copyFile(path.join(rootDir, 'serpent-plugin.json'), path.join(distDir, 'serpent-plugin.json')),
    copyFile(path.join(rootDir, 'LICENSE'), path.join(distDir, 'LICENSE')),
    copyFile(path.join(rootDir, 'README.md'), path.join(distDir, 'README.md')),
    copyFile(path.join(rootDir, 'entry', 'main.js'), path.join(distDir, 'entry', 'main.js')),
    copyFile(path.join(uiOutDir, 'index.html'), path.join(distUiDir, 'index.html')),
    copyFile(path.join(uiOutDir, 'app.js'), path.join(distUiDir, 'app.js')),
    copyFile(path.join(uiOutDir, 'app.css'), path.join(distUiDir, 'app.css')),
  ]);
}

const mainConfig = {
  entryPoints: [path.join(rootDir, 'src', 'main', 'index.ts')],
  outfile: path.join(rootDir, 'entry', 'main.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: false,
  minify: false,
  logLevel: 'info',
};

const uiConfig = {
  entryPoints: [path.join(rootDir, 'src', 'ui', 'main.tsx')],
  outfile: path.join(uiOutDir, 'app.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  jsx: 'automatic',
  define: watch ? undefined : { 'process.env.NODE_ENV': '"production"' },
  sourcemap: false,
  minify: false,
  loader: {
    '.css': 'css',
  },
  logLevel: 'info',
};

await copyStaticAssets();

if (watch) {
  const [mainCtx, uiCtx] = await Promise.all([
    esbuild.context(mainConfig),
    esbuild.context(uiConfig),
  ]);
  await Promise.all([mainCtx.watch(), uiCtx.watch()]);
  console.log('[SerpentBoard] Watching for changes...');
} else {
  await Promise.all([
    esbuild.build(mainConfig),
    esbuild.build(uiConfig),
  ]);
  await stageDistPackage();
}
