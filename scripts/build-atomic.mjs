import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const output = process.argv[2] || 'atomic/webmarks-0.2.0.js';
const dist = mkdtempSync(join(tmpdir(), 'webmarks-atomic-'));

try {
  execFileSync(
    process.execPath,
    ['node_modules/ember-cli/bin/ember', 'build', '--environment=production', '--output-path', dist],
    { env: { ...process.env, WEBMARKS_ATOMIC: 'true', SW_DISABLED: 'true' }, stdio: 'inherit' },
  );

  const index = readFileSync(join(dist, 'index.html'), 'utf8');
  const config = index.match(/<meta name="webmarks\/config\/environment" content="([^"]+)"/)?.[1];
  if (!config) throw new Error('The Ember build did not include Webmarks configuration.');

  function dataUrl(file, type) {
    return `data:${type};base64,${readFileSync(file).toString('base64')}`;
  }
  const images = [
    ['/icon_x128.png', dataUrl('public/icon_x128.png', 'image/png')],
    ['/assets/undraw_bookmarks.svg', dataUrl('public/assets/undraw_bookmarks.svg', 'image/svg+xml')],
  ];
  const scripts = [...index.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)]
    .map(([, src]) => src)
    .filter(src => src.startsWith('/assets/'))
    .map(src => {
      let js = readFileSync(join(dist, src), 'utf8');
      for (const [path, uri] of images) js = js.replaceAll(path, uri);
      return js;
    });
  if (scripts.length < 2) throw new Error('The Ember build did not include its application scripts.');

  const css = ['vendor.css', 'webmarks.css']
    .map(name => readFileSync(join(dist, 'assets', name), 'utf8'))
    .join('\n')
    .replace(/url\(["']?(images\/[^)"']+\.png)["']?\)/g, (_, file) =>
      `url("${dataUrl(join('vendor/jquery-ui/images', basename(file)), 'image/png')}")`);

  const declarations = { WEBMARKS_CONFIG: config, WEBMARKS_STYLES: css, WEBMARKS_SCRIPTS: scripts };
  const globals = Object.entries(declarations).map(([name, value]) => `const ${name} = ${JSON.stringify(value)};\n`);
  const entry = readFileSync('drive/entry.mjs', 'utf8').replace(/^import .*\n/, '');
  const bookmarks = readFileSync('drive/bookmarks.mjs', 'utf8').replace(/^export /gm, '');
  const bundle = globals.join('') + bookmarks + entry;
  if (Buffer.byteLength(bundle) > 5 * 1024 * 1024) throw new Error('Webmarks exceeds the Atomic app module limit.');
  writeFileSync(output, bundle);
} finally {
  rmSync(dist, { recursive: true, force: true });
}
