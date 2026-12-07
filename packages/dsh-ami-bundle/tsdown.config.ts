import { defineConfig } from 'tsdown'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const bundleDir = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  entry: {
    index: resolve(bundleDir, '../dsh-aamp-adapter/src/index.ts'),
  },
  outDir: resolve(bundleDir, 'lib'),
  format: ['esm'],
  platform: 'node',
  target: 'es2022',
  fixedExtension: false,
  dts: false,
  clean: true,
  external: [/^@deepseek-ai\//],
  noExternal: ['aamp-sdk', 'imapflow', 'mailparser', 'nodemailer', 'ws', 'zod'],
})
