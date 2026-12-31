import { spaceGLSL } from '../src/space-shader.ts'
import { labFromBytes, oklabGLSL } from '../src/color.ts'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { tools } from '../src/stack.ts'
import { shader } from '../src/effects.ts'
import { vertex } from '../src/gl.ts'
const lens = readFileSync('src/lens.ts', 'utf8'),
  render = readFileSync('src/render.ts', 'utf8')
function get(text, name) {
  const start = text.search(new RegExp('const ' + name + '\\s*='))
  if (start === -1) throw Error('Shader missing ' + name)
  return text.slice(start).split('`')[1]
}
const coc = get(lens, 'coc')
const fragments = {
  layer: get(lens, 'layer').replace('${coc}', coc),
  blur: get(lens, 'blur'),
  main: get(render, 'fragment')
    .replace('${coc}', coc)
    .replace('${oklabGLSL}', oklabGLSL)
    .replace('${spaceGLSL}', spaceGLSL),
}
for (const k of Object.keys(tools)) fragments[k] = shader(k)
const colors = [
  [200, 70, 60],
  [210, 115, 65],
  [30, 90, 210],
  [140, 65, 60],
]
const examples = colors.map((rgb, i) => [...labFromBytes(...rgb), i % 2 === 0 ? 1 : 0])
const result = spawnSync('python3', ['scripts/test_lens.py'], {
  input: JSON.stringify({ vertex, fragments, colors, examples }),
  stdio: ['pipe', 'inherit', 'inherit'],
})
process.exitCode = result.status ?? 1
