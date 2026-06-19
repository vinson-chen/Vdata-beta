import * as esbuild from 'esbuild'
import { readFileSync, writeFileSync } from 'fs'

// 构建 ESM 版本
await esbuild.build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.esm.js',
  format: 'esm',
  bundle: true,
  sourcemap: true,
  platform: 'browser',
  target: ['es2020'],
})

// 构建 CommonJS 版本
await esbuild.build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  format: 'cjs',
  bundle: true,
  sourcemap: true,
  platform: 'browser',
  target: ['es2020'],
})

// 构建 UMD 版本（用于 script 标签引入）
await esbuild.build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.umd.js',
  format: 'iife',
  bundle: true,
  sourcemap: true,
  platform: 'browser',
  target: ['es2020'],
  globalName: 'VdataTracker',
})

console.log('SDK 构建完成!')
console.log('- dist/index.js (CommonJS)')
console.log('- dist/index.esm.js (ESM)')
console.log('- dist/index.umd.js (UMD)')
console.log('- dist/index.d.ts (Types)')