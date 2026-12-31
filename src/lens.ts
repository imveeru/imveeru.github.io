import { program, texture } from './gl'

// Signed CoC, in output pixels. A continuous tent partition distributes
// one point's energy between adjacent radii, including the focal plane.
export const coc = `
float radiusAt(float z,float plane,float maxR){
 float dist=abs(z-plane);
 return maxR*min(1.,dist*1.45)*smoothstep(.008,.072,dist);
}
float bandAt(float r){return log2(1.+r);}
`
const layer = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform highp sampler2D photo,depth;
uniform vec4 weights;
uniform vec2 texel;
uniform float boost;
${coc}
vec4 emitColor(vec2 u){
 float z=textureLod(depth,u,0.).r;
 float b=bandAt(radiusAt(z,weights.x,weights.y));
 float w=max(0.,1.-abs(sign(z-weights.x)*b-weights.z));
 // A prefiltered RGB mip crosses depth discontinuities. Use native colour
 // whenever the footprint spans more than one plane.
 vec2 stepUV=texel*.65;
 float delta=max(max(abs(z-textureLod(depth,u+stepUV,0.).r),abs(z-textureLod(depth,u-stepUV,0.).r)),
                 max(abs(z-textureLod(depth,u+stepUV*vec2(1.,-1.),0.).r),abs(z-textureLod(depth,u-stepUV*vec2(1.,-1.),0.).r)));
 if(w==0.&&delta<=.065)return vec4(0.);
 float lod=weights.w*(1.-smoothstep(.012,.065,delta));
 vec2 sensor=vec2(textureSize(photo,0));
 vec2 nativeUV=(floor(u*sensor)+.5)/sensor;
 if(delta>.065){
  u=nativeUV;
  z=textureLod(depth,u,0.).r;
  b=bandAt(radiusAt(z,weights.x,weights.y));
  w=max(0.,1.-abs(sign(z-weights.x)*b-weights.z));
 }
 vec3 col=textureLod(photo,u,lod).rgb;
 vec3 linear=mix(col/12.92,pow((col+.055)/1.055,vec3(2.4)),step(.04045,col));
 float spec=smoothstep(.54,.98,dot(linear,vec3(.25,.65,.1)));
 return vec4(linear*(1.+boost*spec*3.*step(.5,abs(weights.z))),1.)*w;
}
void main(){
 // Integrate coverage separately from colour to avoid sampling across a silhouette.
 vec2 d=texel*.25;
 result=.25*(emitColor(uv-d)+emitColor(uv+d)+emitColor(uv+vec2(d.x,-d.y))+emitColor(uv+vec2(-d.x,d.y)));
}`
const blur = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D planeImage;
uniform vec2 disk;
uniform float blades;
void main(){
 vec4 energy=vec4(0.);
 const int N=40;
 for(int i=0;i<N;i++){
  float a=2.39996323*float(i),r=sqrt((float(i)+.5)/float(N));
  float sector=6.2831853/blades;
  float stop=cos(.5*sector)/cos(mod(a,sector)-.5*sector);
  vec2 offset=vec2(cos(a),sin(a))*disk*r*stop;
  energy+=texture(planeImage,uv+offset);
 }
 result=energy/float(N);
}`
export class Lens {
  private g: WebGL2RenderingContext
  private extract: WebGLProgram
  private scatter: WebGLProgram
  private buffer: WebGLFramebuffer
  private key = ''
  private half: boolean
  private textures: WebGLTexture[]
  private sizes = Array(4).fill('')
  constructor(g: WebGL2RenderingContext) {
    this.g = g
    this.extract = program(g, layer)
    this.scatter = program(g, blur)
    this.buffer = g.createFramebuffer()!
    this.half = !!g.getExtension('EXT_color_buffer_float') || !!g.getExtension('EXT_color_buffer_half_float')
    this.textures = [5, 6, 7, 11].map((i) => texture(g, i))
  }
  private target(i: number, w: number, h: number) {
    const g = this.g,
      t = this.textures[i],
      size = w + 'x' + h
    g.activeTexture(g.TEXTURE0 + (i === 3 ? 11 : 5 + i))
    if (this.sizes[i] !== size) {
      this.sizes[i] = size
      g.texImage2D(
        g.TEXTURE_2D,
        0,
        this.half ? g.RGBA16F : g.RGBA8,
        w,
        h,
        0,
        g.RGBA,
        this.half ? g.HALF_FLOAT : g.UNSIGNED_BYTE,
        null,
      )
    }
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0)
    g.viewport(0, 0, w, h)
  }
  invalidate() {
    this.key = ''
  }
  render(w: number, h: number, focus: number, r: number, blades: number, maxDepth: number, boost: number) {
    const key = [w, h, focus, r, blades, boost].join()
    if (this.key === key) return
    const g = this.g,
      l = this.extract,
      b = this.scatter
    g.bindFramebuffer(g.FRAMEBUFFER, this.buffer)
    const W = Math.ceil(w / 2),
      H = Math.ceil(h / 2)
    g.clearColor(0, 0, 0, 0)
    g.blendFunc(g.ONE, g.ONE)
    g.useProgram(l)
    g.uniform1f(g.getUniformLocation(l, 'boost'), boost)
    g.uniform1i(g.getUniformLocation(l, 'photo'), 0)
    g.uniform1i(g.getUniformLocation(l, 'depth'), 1)
    g.useProgram(b)
    g.uniform1i(g.getUniformLocation(b, 'planeImage'), 7)
    g.uniform1f(g.getUniformLocation(b, 'blades'), blades)
    // Keep the sharp band separate: filtering it with the far field would
    // leak the sharp subject into blurred pixels along its silhouette.
    this.target(3, W, H)
    g.useProgram(l)
    g.uniform4f(g.getUniformLocation(l, 'weights'), focus, r, 0, Math.max(0, maxDepth))
    g.uniform2f(g.getUniformLocation(l, 'texel'), 1 / W, 1 / H)
    g.drawArrays(g.TRIANGLES, 0, 3)
    g.generateMipmap(g.TEXTURE_2D)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
    for (const side of [0, 1]) {
      this.target(side, W, H)
      g.clear(g.COLOR_BUFFER_BIT)
      const span = side ? 1 - focus : focus
      const count = Math.ceil(Math.log2(1 + r * Math.min(1, span * 1.45)))
      for (let band = 1; band <= count; band++) {
        const radius = 2 ** band - 1,
          scale = Math.max(2, Math.min(16, radius / 4))
        const sw = Math.ceil(w / scale),
          sh = Math.ceil(h / scale)
        this.target(2, sw, sh)
        g.useProgram(l)
        g.uniform4f(
          g.getUniformLocation(l, 'weights'),
          focus,
          r,
          band * (side ? 1 : -1),
          Math.max(0, Math.log2(scale) - 1 + maxDepth),
        )
        g.uniform2f(g.getUniformLocation(l, 'texel'), 1 / sw, 1 / sh)
        g.drawArrays(g.TRIANGLES, 0, 3)
        this.target(side, W, H)
        g.useProgram(b)
        g.uniform2f(g.getUniformLocation(b, 'disk'), radius / w, radius / h)
        g.enable(g.BLEND)
        g.drawArrays(g.TRIANGLES, 0, 3)
        g.disable(g.BLEND)
      }
      if (!side) {
        g.generateMipmap(g.TEXTURE_2D)
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
      }
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null)
    g.viewport(0, 0, w, h)
    this.key = key
  }
}
