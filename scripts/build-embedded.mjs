import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import webpack from 'webpack';

const project = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? join(project, 'tmp/embedded/webmarks-0.2.0.js'));
const dist = await mkdtemp(join(tmpdir(), 'webmarks-ember-'));
const read = (file, encoding = 'utf8') => readFileSync(join(dist, file), encoding);
const asset = (file, type) => `data:${type};base64,${read(file, null).toString('base64')}`;

try {
  execFileSync(process.execPath, [join(project, 'node_modules/ember-cli/bin/ember'), 'build', '--environment=production', '--output-path=' + dist], {
    cwd: project,
    env: { ...process.env, WEBMARKS_EMBEDDED: 'true', SW_DISABLED: 'true', EMBER_CLI_DISABLE_ANALYTICS: 'true' },
    stdio: 'inherit',
  });
  const html = read('index.html');
  const config = html.match(/<meta name="webmarks\/config\/environment" content="([^"]+)"/)?.[1];
  if (!config) throw new Error('Ember did not produce the Webmarks configuration.');
  function readAppAssets(pattern) {
    const matches = [...html.matchAll(pattern)];
    if (matches.length < 2) throw new Error('Expected the Webmarks and Ember vendor assets.');
    return matches.map(([, file]) => read(file));
  }
  const scripts = readAppAssets(/<script[^>]+src="\/?(assets\/[\w.-]+\.js)"/g);
  const styles = readAppAssets(/<link[^>]+href="\/?(assets\/(?:vendor|webmarks)[\w.-]*\.css)"/g)
    .join('\n').replace(/url\(images\/(ui-icons_[\w.-]+\.png)\)/g, (_, file) => {
      const image = readFileSync(join(project, 'vendor/jquery-ui/images', file));
      return `url(data:image/png;base64,${image.toString('base64')})`;
    });
  const assets = {
    'icon_x128.png': asset('icon_x128.png', 'image/png'),
    'assets/undraw_bookmarks.svg': asset('assets/undraw_bookmarks.svg', 'image/svg+xml'),
  };
  const compiler = webpack({
    mode: 'production',
    entry: join(project, 'atomic/embed.mjs'),
    output: {
      path: dirname(output),
      filename: basename(output),
      library: { type: 'module' },
    },
    experiments: { outputModule: true },
    optimization: { minimize: false },
    plugins: [new webpack.DefinePlugin({ WEBMARKS_ASSETS: JSON.stringify({ assets, config, scripts, styles }) })],
  });
  await new Promise((resolve, reject) => {
    compiler.run((error, stats) => {
      compiler.close(closeError => {
        if (error || closeError) reject(error ?? closeError);
        else if (stats.hasErrors()) reject(new Error(stats.toString('errors-only')));
        else resolve();
      });
    });
  });
  const notices = (await readdir(join(dist, 'assets'))).filter(file => file.endsWith('.LICENSE.txt')).sort();
  await writeFile(output + '.LICENSE.txt', notices.map(file => file + '\n\n' + read(join('assets', file))).join('\n\n'));
} finally {
  await rm(dist, { recursive: true, force: true });
}
