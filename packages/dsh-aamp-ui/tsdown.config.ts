import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: { client: './src/client/index.ts' },
  outDir: './lib',
  // dsh's Web module loader evaluates client plugins through its CJS
  // factory wrapper. A plain ESM artifact leaves bare `react` imports in the
  // browser and cannot be mounted by `window.__ModuleLoader__`.
  format: ['cjs'],
  platform: 'browser',
  target: 'es2022',
  dts: false,
  clean: true,
  external: [/^@deepseek-ai\//, /^react(?:\/|$)/],
  outputOptions: {
    entryFileNames: 'client.js',
    banner: 'window.__ModuleLoader__.load({ id: "@rockyft/dsh-aamp-ui", factory: (require) => {',
    footer: 'return module.exports; } });',
    intro: 'var module = { exports: {} }; var exports = module.exports;',
  },
})
