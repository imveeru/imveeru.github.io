import { base } from './scripts/site.js'
export default { base, worker: { format: 'es' }, optimizeDeps: { exclude: ['onnxruntime-web'] } }
