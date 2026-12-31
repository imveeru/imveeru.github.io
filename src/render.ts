import { lampTint, bent, curveTable, viewpoint, moved, type Space } from './space'
import { spaceGLSL } from './space-shader'
import { oklabGLSL } from './color'
import { Post } from './post'
import type { Skin } from './skin'
import type { Layer } from './stack'
import { camera, focalPlane, stocks, type Analysis, type Params, type Depth, type Recipe } from './grade'

import { clouds } from './clouds'
import { Lens, coc } from './lens'
import { program, texture } from './gl'
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform sampler2D skinMap;
uniform float protection;
uniform highp sampler2D depth;
uniform sampler2D photo,regions,cloud,backgroundLayer,foregroundLayer,sharpLayer;
uniform highp sampler3D lut;
uniform vec4 emulsion;
${coc}
uniform vec4 optics,light,color,film,textureFX,focus,matching;
uniform mat3 transforms[9];
uniform vec3 offsets[9];
uniform vec2 trail,aspect;
uniform float showMap,hasDepth;
float gray(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))))-.5;}
${oklabGLSL}
vec3 transfer(vec3 c,vec2 uv){
 vec3 a=lab(c),global=transforms[0]*a+offsets[0],local=vec3(0.);
 // Feather semantic boundaries across a few inference pixels.
 vec2 dx=1./vec2(textureSize(regions,0));
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
   int i=int(texture(regions,uv+dx*vec2(x,y)).r*255.+.5);
   local+=transforms[i]*a+offsets[i];
 }
 vec3 target=mix(global,local/9.,matching.z);
 return rgb(mix(a,target,vec3(matching.y,1.,1.)*matching.x));
}
float distanceAt(vec2 p){return texture(depth,p).r;}
vec3 lens(vec2 p,float d){
 vec3 center=texture(photo,p).rgb;
 if(hasDepth<.5||optics.x<=0.)return center;
 float sharp=1.-clamp(bandAt(radiusAt(d,focus.z,optics.x)),0.,1.);
 vec4 front=texture(foregroundLayer,p);
 vec4 back=textureLod(backgroundLayer,p,0.);
 if(front.a<.001 && sharp>.999)return center;
 if(d>focus.z)back+=textureLod(sharpLayer,p,0.);
 // Pull unoccluded colours from coarser valid neighbourhoods into
 // spaces revealed when an out-of-focus foreground silhouette spreads.
 for(int i=1;i<9;i++){
  if(back.a>.035||front.a>.999)break;
  vec4 wide=textureLod(backgroundLayer,p,float(i));
  if(d>focus.z)wide+=textureLod(sharpLayer,p,float(i));
  back+=wide*(1.-smoothstep(.0,.035,back.a));
 }
 vec3 linear=mix(center/12.92,pow((center+.055)/1.055,vec3(2.4)),step(.04045,center));
 vec3 bg=back.a>.001?back.rgb/back.a:linear;
 // A sharp, nearer subject always occludes the far layer.
 if(d<=focus.z)bg=mix(bg,linear,sharp);
 else bg=mix(bg,linear,sharp*(1.-smoothstep(.1,.75,front.a)));
 vec3 result=mix(bg,front.rgb/max(.00001,front.a),min(1.,front.a));
 return mix(result*12.92,1.055*pow(max(vec3(0),result),vec3(1./2.4))-.055,step(.0031308,result));
}
${spaceGLSL}
void main(){
 vec2 point=reprojection(uv);
 float d=distanceAt(point);
 if(showMap>.5){
   // Dither only the display conversion. The floating-point depth field stays clean.
   float lsb=noise(gl_FragCoord.xy)/255.;
   pixel=vec4(mix(vec3(d),vec3(1.,.46,.15),.86*(1.-smoothstep(.015,.045,abs(d-focus.z))))+lsb,1.);return;
 }
 vec4 tone=vec4(0.),finish=vec4(0.);
 if(useCurves==1){
   tone=depthRow(d,0);
   finish=depthRow(d,1);
 }
 vec3 c=lens(point,d);
 if(abs(finish.x)>.0001)c=detailAt(c,point,d,finish.x);
 if(optics.y>0.){
  for(int i=0;i<16;i++){vec2 q=point+trail*((float(i)+.5)/16.-.5);c+=lens(q,distanceAt(q));}
  c/=17.;
 }
 if(lamp.w>0.)c=illuminate(max(c,vec3(0.)),point,d);
 float keep=protection>0.?texture(skinMap,point).r*protection:0.;
 if(matching.x>0.)c=mix(transfer(c,point),c,keep);
 vec2 pos=gl_FragCoord.xy;
 c+=optics.z*vec3(noise(pos*1.03),noise(pos*2.24),noise(pos*3.1));
 // Relative exposure in approximately linear light, followed by soft highlight compression.
 float ev=light.x+tone.x*3.;
 c=max(vec3(0.),c)*exp2(ev/2.2);
 if(ev>0.)c=c/(1.+max(vec3(0),c-.74)*(.92*(1.-exp2(-ev))));
 float y=clamp(gray(c),0.,1.);
 c+=(light.z*smoothstep(.34,1.,y)+light.w*(1.-smoothstep(0.,.66,y)))*.34;
 c=(c-.45)*(1.+(light.y+tone.y)*.78)+.45;
 c+=vec3((color.x+tone.w)*.14+color.y*.035,-color.y*.10,-(color.x+tone.w)*.14+color.y*.035);
 float sat=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
 c=mix(vec3(gray(c)),c,max(0.,1.+color.z+tone.z)+color.w*(1.-min(sat*1.8,1.))*.8);
 if(textureFX.y>0.){
   float bloom=0.;
   for(int i=0;i<12;i++){
     float a=float(i)*2.39996;
     vec3 h=texture(photo,point+vec2(cos(a),sin(a))*.0012*(float(i)+1.)/aspect).rgb;
     bloom+=smoothstep(.68,1.,gray(h));
   }
   c+=vec3(.64,.14,.052)*textureFX.y*max(0.,bloom/12.-smoothstep(.68,1.,y));
 }
 if(film.w>0.||film.z>0.)c=mix(c,texture(lut,(clamp(c,0.,1.)*32.+.5)/33.).rgb,clamp(film.z+finish.y,0.,1.)*(1.-keep));
 c=mix(c,.17+.75*c,textureFX.z);
 c*=1.-textureFX.w*smoothstep(.15,.75,length(uv-.5))*.88;
 float grain=clamp(textureFX.x+finish.z,0.,1.);
 if(grain>0.){
  // Integrate density fluctuations in three emulsion layers. Derive
  // reproduction scale from the virtual frame, independent of window size.
  vec2 paper=uv*emulsion.xy;
  vec4 a=texture(cloud,paper);
  vec4 b=texture(cloud,mat2(.8,-.6,.6,.8)*paper*1.72+vec2(.37,.19));
  vec4 grains=((a-.502)+.57*(b-.502))*6.4;
  vec3 occupancy=clamp(c,.0,1.);
  vec3 variance=sqrt(occupancy*(1.-occupancy));
  vec3 fluctuation=.84*grains.aaa+.33*grains.rgb;
  c+=grain*emulsion.z*fluctuation*variance*.165;
 }
 pixel=vec4(c,1.);
}`

export class Renderer {
  canvas = document.createElement('canvas')
  gl = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: true })!
  program: WebGLProgram
  textures: WebGLTexture[] = []
  source?: HTMLImageElement
  depth?: Depth
  analysis?: Analysis
  skin?: Skin
  post: Post
  lens: Lens
  lastCurves?: Space['curves']
  currentStock = -1
  data?: Uint16Array
  async load() {
    const response = await fetch(import.meta.env.BASE_URL + 'films/stocks.bin')
    if (!response.ok) throw Error('Film profiles could not be loaded')
    this.data = new Uint16Array(await response.arrayBuffer())
    if (this.data.length !== (stocks.length - 1) * 33 ** 3 * 4) throw Error('Incomplete film profiles')
  }
  constructor() {
    const g = this.gl
    if (!g) throw Error('WebGL 2 is required. Enable hardware acceleration and reload.')
    this.lens = new Lens(g)
    this.post = new Post(g)
    const main = (this.program = program(g, fragment, true))
    g.useProgram(main)
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1)
    ;['photo', 'depth', 'regions'].forEach((name, i) => {
      g.uniform1i(g.getUniformLocation(main, name), i)
      g.activeTexture(g.TEXTURE0 + i)
      this.textures.push(g.createTexture()!)
      g.bindTexture(g.TEXTURE_2D, this.textures[i])
      for (const param of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T])
        g.texParameteri(g.TEXTURE_2D, param, g.CLAMP_TO_EDGE)
      for (const param of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
        g.texParameteri(g.TEXTURE_2D, param, i === 2 ? g.NEAREST : g.LINEAR)
      g.texImage2D(g.TEXTURE_2D, 0, g.R8, 1, 1, 0, g.RED, g.UNSIGNED_BYTE, new Uint8Array(1))
    })
    for (const [i, name] of ['lut', 'cloud', 'backgroundLayer', 'foregroundLayer'].entries())
      g.uniform1i(g.getUniformLocation(main, name), i + 3)
    g.activeTexture(g.TEXTURE3)
    g.bindTexture(g.TEXTURE_3D, g.createTexture())
    for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_3D, k, g.LINEAR)
    g.uniform1i(g.getUniformLocation(main, 'sharpLayer'), 11)
    g.uniform1i(g.getUniformLocation(main, 'skinMap'), 13)
    g.uniform1i(g.getUniformLocation(main, 'depthCurves'), 14)
    texture(g, 14)
    for (const key of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
      g.texParameteri(g.TEXTURE_2D, key, g.NEAREST)
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, 256, 2, 0, g.RGBA, g.FLOAT, null)
    texture(g, 13)
    g.texImage2D(g.TEXTURE_2D, 0, g.R8, 1, 1, 0, g.RED, g.UNSIGNED_BYTE, new Uint8Array(1))
    texture(g, 4)
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 512, 512, 0, g.RGBA, g.UNSIGNED_BYTE, clouds())
    for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.REPEAT)
    g.generateMipmap(g.TEXTURE_2D)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
  }
  render(
    image: HTMLImageElement | HTMLVideoElement,
    p: Params,
    w: number,
    h: number,
    d?: Depth,
    analysis?: Analysis,
    recipe?: Recipe,
    map = false,
    stack: Layer[] = [],
    showSelection?: Layer,
    skin?: Skin,
    highlight?: number,
  ) {
    const g = this.gl
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    g.viewport(0, 0, w, h)
    const video = image instanceof HTMLVideoElement
    const naturalW = video ? image.videoWidth : image.naturalWidth,
      naturalH = video ? image.videoHeight : image.naturalHeight
    if (video || this.source !== image) {
      g.activeTexture(g.TEXTURE0)
      const max = Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE))
      let source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement = image
      if (Math.max(naturalW, naturalH) > max) {
        source = document.createElement('canvas')
        const k = max / Math.max(naturalW, naturalH)
        source.width = Math.max(1, Math.round(naturalW * k))
        source.height = Math.max(1, Math.round(naturalH * k))
        source.getContext('2d')!.drawImage(image, 0, 0, source.width, source.height)
      }
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source)
      g.generateMipmap(g.TEXTURE_2D)
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
      this.source = video ? undefined : image
      this.lens.invalidate()
    }
    if (d && this.depth !== d) {
      g.activeTexture(g.TEXTURE1)
      const format = g.getExtension('OES_texture_float_linear') ? g.R32F : g.R16F
      g.texImage2D(g.TEXTURE_2D, 0, format, d.width, d.height, 0, g.RED, g.FLOAT, d.map)
      this.depth = d
      this.lens.invalidate()
    }
    if (analysis && this.analysis !== analysis) {
      g.activeTexture(g.TEXTURE2)
      g.texImage2D(
        g.TEXTURE_2D,
        0,
        g.R8,
        analysis.width,
        analysis.height,
        0,
        g.RED,
        g.UNSIGNED_BYTE,
        analysis.mask,
      )
      this.analysis = analysis
    }
    const set = (key: string, ...v: number[]) => g.uniform4fv(g.getUniformLocation(this.program, key), v)
    const loc = (s: string) => g.getUniformLocation(this.program, s)
    const cam = camera(p),
      a = (p.angle * Math.PI) / 180
    const r = cam.blur * Math.min(w, h)
    if (d && r > 0 && !map)
      this.lens.render(
        w,
        h,
        focalPlane(p, d),
        r,
        p.blades,
        Math.log2(Math.min(4096, Math.max(naturalW, naturalH)) / Math.max(w, h)),
        p.boost / 100,
      )
    g.useProgram(this.program)
    if (skin && skin !== this.skin) {
      g.activeTexture(g.TEXTURE13)
      g.texImage2D(g.TEXTURE_2D, 0, g.R8, skin.width, skin.height, 0, g.RED, g.UNSIGNED_BYTE, skin.map)
      this.skin = skin
    }
    g.uniform1f(loc('protection'), skin?.found ? p.skin / 100 : 0)
    const space = d ? p.space : undefined
    const curves = space?.curves
    const active = curves?.some(bent)
    g.uniform1i(loc('useCurves'), active ? 1 : 0)
    if (active && curves && curves !== this.lastCurves) {
      g.activeTexture(g.TEXTURE14)
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 256, 2, g.RGBA, g.FLOAT, curveTable(curves))
      this.lastCurves = curves
    }
    const view = space && moved(space.view) ? viewpoint(space.view, naturalW, naturalH) : undefined
    g.uniform1i(loc('useView'), view ? 1 : 0)
    if (view) {
      g.uniformMatrix3fv(loc('viewInverse'), false, new Float32Array(view.inverse))
      g.uniform3f(loc('viewScale'), ...view.extent, view.zoom)
      set('movement', ...view.shift, view.dolly, view.pivot)
    }
    const l = space?.lamp
    if (l?.power) {
      set('lamp', l.x / 100, l.y / 100, 0.05 + l.height * 0.009, l.power / 100)
      set('lighting', l.soft / 100, l.falloff / 100, l.shadow / 100, l.ambient / 50)
      g.uniform3f(loc('lightTint'), ...lampTint(l))
      g.uniform2f(loc('lightShape'), l.beam / 100, l.gloss / 100)
      g.uniform1f(loc('rimLight'), l.rim / 100)
    } else set('lamp', 0, 0, 0, 0)
    set('optics', r, cam.shake, cam.noise, 0)
    set('focus', p.focusX / 100, p.focusY / 100, d ? (highlight ?? focalPlane(p, d)) : 1, 0)
    set('light', cam.ev, p.contrast / 100, p.highlights / 100, p.shadows / 100)
    set('color', p.temperature / 100, p.tint / 100, p.saturation / 100, p.vibrance / 100)
    set(
      'textureFX',
      p.grain / 100,
      p.halation / (stocks[p.stock].antihalation === 'strong' ? 140 : 80),
      p.fade / 100,
      p.vignette / 100,
    )
    set('matching', recipe ? p.match / 100 : 0, p.tone / 100, p.regions / 100, 0)
    if (recipe) {
      g.uniformMatrix3fv(loc('transforms[0]'), false, recipe.matrix)
      g.uniform3fv(loc('offsets[0]'), recipe.bias)
    }
    if (!this.data) throw Error('Film data missing')
    const stock = Math.max(1, p.stock)
    if (this.currentStock !== stock) {
      g.activeTexture(g.TEXTURE3)
      g.texImage3D(
        g.TEXTURE_3D,
        0,
        g.RGBA16F,
        33,
        33,
        33,
        0,
        g.RGBA,
        g.HALF_FLOAT,
        this.data,
        (stock - 1) * 33 ** 3 * 4,
      )
      this.currentStock = stock
    }
    const iso = Math.max(50, stocks[p.stock].iso)
    const scale = 4000 / Math.max(w, h) / 512 / ((0.34 + p.grainSize / 64) * (iso / 400) ** 0.16)
    set('emulsion', w * scale, h * scale, (iso / 400) ** 0.22, 0)
    set('film', 0, 0, p.stock ? p.strength / 100 : 0, p.stock ? 1 : 0)
    g.uniform2f(loc('aspect'), w / Math.min(w, h), h / Math.min(w, h))
    g.uniform2f(
      loc('trail'),
      (Math.cos(a) * cam.shake * Math.min(w, h)) / w,
      (Math.sin(a) * cam.shake * Math.min(w, h)) / h,
    )
    g.uniform1f(loc('hasDepth'), d ? 1 : 0)
    g.uniform1f(loc('showMap'), map ? 1 : 0)
    g.drawArrays(g.TRIANGLES, 0, 3)
    this.post.run(this.canvas, stack, d, focalPlane(p, d), showSelection, view)
    return this.canvas
  }
}
