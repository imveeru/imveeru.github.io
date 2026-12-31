export const vertex = `#version 300 es
out vec2 uv;
void main(){
 vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(p*2.-1.,0.,1.);uv=vec2(p.x,1.-p.y);
}`
export function program(g: WebGL2RenderingContext, fragment: string, flip = false) {
  const p = g.createProgram()!
  for (const [type, source] of [
    [g.VERTEX_SHADER, flip ? vertex : vertex.replace('vec2(p.x,1.-p.y)', 'p')],
    [g.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = g.createShader(type)!
    g.shaderSource(s, source)
    g.compileShader(s)
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(s)!)
    g.attachShader(p, s)
    g.deleteShader(s)
  }
  g.linkProgram(p)
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p)!)
  return p
}
export function texture(g: WebGL2RenderingContext, unit: number) {
  const tex = g.createTexture()!
  g.activeTexture(g.TEXTURE0 + unit)
  g.bindTexture(g.TEXTURE_2D, tex)
  for (const param of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T])
    g.texParameteri(g.TEXTURE_2D, param, g.CLAMP_TO_EDGE)
  for (const param of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
    g.texParameteri(g.TEXTURE_2D, param, g.LINEAR)
  return tex
}
