const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://127.0.0.1:8107',
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'stub', testMatch: 'stub.spec.cjs', use: { baseURL: 'http://127.0.0.1:8200', serviceWorkers: 'block' } },
    { name: 'real rs.js and Atomic', testIgnore: 'stub.spec.cjs' },
  ],
  webServer: [
    {
      // RS_STUB replaces rs.js with rs-stub/, see ember-cli-build.js.
      command: 'npm start -- --host 127.0.0.1 --port 8200 --live-reload=false',
      cwd: '..',
      env: { RS_STUB: '1' },
      url: 'http://127.0.0.1:8200',
      timeout: 120_000,
    },
    {
      command: 'npm start -- --host 127.0.0.1 --port 8107',
      cwd: '..',
      url: 'http://127.0.0.1:8107',
      timeout: 120_000,
    },
    {
      command: 'node storage-server.cjs',
      url: 'http://127.0.0.1:8112',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    },
  ],
});
