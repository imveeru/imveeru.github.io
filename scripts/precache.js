import { copyFileSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

import { base } from './site.js'

// GPU kernels and optional model weights are fetched on demand only.
const gpuModule = 'ort-wasm-simd-threaded.jsep.mjs'
copyFileSync('node_modules/onnxruntime-web/dist/' + gpuModule, 'dist/vision/' + gpuModule)
const worker = readFileSync('scripts/offline.js', 'utf8')
const hash = createHash('sha256').update(worker)
const assets = [base]
for (const file of readdirSync('dist', { recursive: true }).sort()) {
  if (file === 'sw.js' || !statSync('dist/' + file).isFile()) continue
  hash.update(file).update(readFileSync('dist/' + file))
  if (
    !file.startsWith('vision/') &&
    file !== 'iris-lab-demo.mp4' &&
    !file.startsWith('assets/ort-wasm-simd-threaded.jsep-') &&
    file !== 'index.html'
  )
    assets.push(base + file)
}
const version = 'iris-lab-' + hash.digest('hex').slice(0, 16)
writeFileSync(
  'dist/sw.js',
  `const version = '${version}'\nconst assets = ${JSON.stringify(assets)}\n${worker}`,
)
