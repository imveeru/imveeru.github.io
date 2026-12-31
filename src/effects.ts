import { oklabGLSL, sampleLimit } from './color.ts'
// Each operation is compiled on demand. The same source and normalized coordinates
// drive the interactive preview and exported image.
const mapGLSL = `
${oklabGLSL}
uniform vec3 centroids[9],shifts[9];
uniform int clusters;
vec3 toHsl(vec3 c){
 float hi=max(c.r,max(c.g,c.b)),lo=min(c.r,min(c.g,c.b)),d=hi-lo,l=.5*(hi+lo);
 if(d<.000001)return vec3(0.,0.,l);
 float h=hi==c.r?(c.g-c.b)/d:hi==c.g?(c.b-c.r)/d+2.:(c.r-c.g)/d+4.;
 return vec3(fract(h/6.),d/max(.000001,1.-abs(2.*l-1.)),l);
}
vec3 fromHsl(vec3 h){
 vec3 tri=clamp(abs(fract(h.x+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.);
 return h.z+(tri-.5)*h.y*(1.-abs(2.*h.z-1.));
}
`
const selectionGLSL = `
${oklabGLSL}
uniform vec4 examples[${sampleLimit}];
uniform int sampleCount;
#define COLOR_SELECTION
uniform bool showSelection;
// Inverse-distance 3-NN in OKLab. Taper votes at the fourth distance
// so switches between near-tied neighbors don't draw contour lines.
float membership(vec3 value){
 vec4 dist=vec4(100.);
 vec4 vote=vec4(0.);
 float nearest=100.;
 for(int i=0;i<${sampleLimit};i++){
   if(i>=sampleCount)break;
   vec3 delta=value-examples[i].xyz;
   delta.x*=C;
   float d=dot(delta,delta);
   float label=examples[i].w;
   if(label>.5)nearest=min(nearest,d);
   for(int k=0;k<4;k++){
     if(d<dist[k]){
       float tmp=dist[k];dist[k]=d;d=tmp;
       tmp=vote[k];vote[k]=label;label=tmp;
     }
   }
 }
 float radius=.008+.24*A;
 float falloff=1.-smoothstep(radius*(1.-B),radius,sqrt(nearest));
 vec3 w=max(vec3(0.),1.-dist.xyz/max(1.e-9,dist.w));
 w=w*w/(dist.xyz+1.e-9);
 float sum=dot(w,vec3(1.));
 float confidence=sum>0.?dot(w,vote.xyz)/sum:vote.x;
 return falloff*smoothstep(.06,.94,confidence);
}
`
const common = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform highp sampler2D src,overlay;
uniform sampler2D mask,cloud;
uniform vec2 center,size;
uniform highp sampler3D custom;
uniform vec3 lower,upper;
uniform float grid,ninth;
vec3 tintWheel(float h,float c,float l){
 vec3 hue=cos(h*100.*.01745329+vec3(0.,-2.0944,2.0944));
 return hue*c*.25+l*.32;
}
uniform vec4 first,second,box,xf,eyes,mouth,region,nose;
uniform int mode;
uniform float amount,masking;
#define A first.x
#define B first.y
#define C first.z
#define D first.w
#define E second.x
#define F second.y
#define G second.z
const float pi=3.14159265;
vec4 tex(vec2 q,float level){return textureLod(src,vec2(q.x,1.-q.y),level);}
vec3 get(vec2 p){return tex(p,0.).rgb;}
float y(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 sat(vec3 c,float s){return mix(vec3(y(c)),c,1.+s);}
vec3 warm(vec3 c,float v){return c+vec3(.17,.01,-.18)*v;}
mat2 rot(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
float rnd(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float area(vec2 p,vec2 q,vec2 span){return 1.-smoothstep(.35,1.,length((p-q)/span));}
vec3 soft(float radius){
 float lod=log2(max(1.,radius*min(size.x,size.y)*.55));
 vec3 sum=vec3(0);
 for(int i=0;i<8;i++){float a=float(i)*2.399963;sum+=tex(uv+radius*vec2(cos(a),sin(a))*min(size.x,size.y)/size*.55,lod).rgb;}
 return sum*.125;
}
float grain(){
 vec2 q=uv*min(size,vec2(4096.))/512.;
 return (texture(cloud,q).a+.55*texture(cloud,rot(.94)*q*1.75).g-.778);
}
`
const applyStart = `vec3 apply(vec3 c,vec2 pos,float dist,float lum,vec2 aspect){`
const end = `
}
void main(){
 vec2 aspect=size/min(size.x,size.y);
 vec2 pos=(uv-center)*aspect;
 vec4 inputColor=tex(uv,0.);
 vec3 outColor=apply(inputColor.rgb,pos,length(pos),y(inputColor.rgb),aspect);
 float m=masking==0.?1.:texture(mask,uv).a;
 if(masking<0.)m=1.-m;
 #ifdef COLOR_SELECTION
 if(showSelection){pixel=vec4(outColor*m,1.);return;}
 #endif
 pixel=vec4(mix(inputColor.rgb,outColor,m*amount),1.);
}`
const geom = `
 vec2 p=uv-.5;
 vec2 v=(rot(xf.x)*(p*box.zw*vec2(xf.w,1.)))/vec2(xf.w,1.)*xf.yz;
 vec2 q=box.xy+v/PROJECTION;
 if(any(lessThan(q,vec2(0)))||any(greaterThan(q,vec2(1)))){
  if(mode==0){
   vec2 mirror=1.-abs(mod(q,2.)-1.);
   float d=length((q-clamp(q,0.,1.))*size);
   vec2 perp=abs(q.x-.5)>abs(q.y-.5)?vec2(0.,1.):vec2(1.,0.);
   float best=1e5;vec2 match=mirror;
   vec3 ref=tex(clamp(q,.0,1.),3.).rgb;
   for(int i=-6;i<=6;i++){
    vec2 t=mirror+perp*float(i)*min(d,120.)*.22/size;
    vec3 delta=ref-tex(t,3.).rgb;
    float score=dot(delta,delta)+.001*float(i*i);
    if(score<best){best=score;match=t;}
   }
   return mix(get(mirror),get(match),smoothstep(3.,22.,d)*.75);
  }
  return vec3(FILLCOLOR);
 }
 return get(q);`
const effects: Record<string, string> = {
  'Tune image': `
 float neighborhood=y(soft(.04));
 c+=A*.4+D*(.5-neighborhood)*.52+E*smoothstep(.35,1.,lum)*.35+F*(1.-smoothstep(0.,.65,lum))*.35;
 return warm(sat((c-.5)*(1.+B)+.5,C),G);`,
  Details: `return c+A*(c-soft(.009))*.92+B*(c-soft(.00185))*1.75;`,
  Curves: `
 vec3 v=vec3(texture(overlay,vec2((c.r*255.+.5)/256.,.1)).r,texture(overlay,vec2((c.g*255.+.5)/256.,.1)).r,texture(overlay,vec2((c.b*255.+.5)/256.,.1)).r);
 v=vec3(texture(overlay,vec2((v.r*255.+.5)/256.,.3)).r,texture(overlay,vec2((v.g*255.+.5)/256.,.5)).r,texture(overlay,vec2((v.b*255.+.5)/256.,.7)).r);
 // Interpolate luma explicitly. Fixed-point texture filtering can round the
 // fractional luma to a byte even when the curve is neutral.
 float z=clamp(y(v),0.,1.)*255.;
 int k=int(z);
 float luminance=mix(texelFetch(overlay,ivec2(k,4),0).r,texelFetch(overlay,ivec2(min(k+1,255),4),0).r,fract(z));
 return v+(luminance-y(v));`,
  'White balance': `return c*exp2(vec3(A*.6+B*.15,-B*.6,-A*.6+B*.15));`,
  'Color map': `
 if(clusters==0)return c;
 vec3 value=lab(c),shift=vec3(0.);
 float sum=0.,nearest=100.;
 float ds[9];
 for(int i=0;i<9;i++){
   if(i>=clusters)break;
   vec3 diff=(value-centroids[i])*vec3(.65,1.,1.);
   ds[i]=dot(diff,diff);
   nearest=min(nearest,ds[i]);
 }
 for(int i=0;i<9;i++){
   if(i>=clusters)break;
   float w=exp(-350.*(ds[i]-nearest)) / (.0001+ds[i]);
   shift+=w*shifts[i];sum+=w;
 }
 shift/=sum;
 if(dot(shift,shift)<1e-12)return c;
 vec3 h=toHsl(c)+shift;
 h.yz=clamp(h.yz,0.,1.);
 return fromHsl(h);`,
  'Color select': `
 vec3 value=lab(c);
 float selection=membership(value);
 if(showSelection)return vec3(selection);
 if(selection<=0. || (D==0. && E==0. && F==0.))return c;
 vec2 ab=rot(-D*100.*pi/180.)*value.yz*(1.+E);
 vec3 target=vec3(clamp(value.x+F*.32,0.,1.),ab);
 return mix(c,clamp(rgb(target),0.,1.),selection);`,
  'Color mixer': `
 float choices[8]=float[](0.,30.,60.,120.,180.,235.,280.,330.);
 vec3 axis=normalize(vec3(1.));
 vec3 u=normalize(vec3(2.,-1.,-1.));
 float hue=atan(dot(c,cross(axis,u)),dot(c,u)+.000001);
 float delta=acos(clamp(cos(hue-radians(choices[mode])),-1.,1.));
 float w=(1.-smoothstep(.03,D*1.4+.1,delta))*smoothstep(.01,.08,length(c-vec3(lum)));
 vec3 shifted=c*cos(A)+cross(axis,c)*sin(A)+axis*dot(axis,c)*(1.-cos(A));
 return mix(c,sat(shifted,B)+C*.38,w);`,
  Crop: geom,
  Expand: geom,
  Rotate: geom,
  Perspective: geom,
  Selective: `
 vec3 key=tex(center,1.).rgb;
 float influence=(1.-smoothstep(A*.5,A,dist))*(1.-smoothstep(.015,B*1.15+.03,length(key-c)));
 vec3 adjusted=sat((c-.45)*(1.+D)+.45+C*.42,E)+F*(c-soft(.01));
 return mix(c,adjusted,influence);`,
  Brush: `
 if(mode==0)return c+A*.38*(1.-abs(lum-.5));
 if(mode==1)return c*exp2(A*1.5);
 if(mode==2)return warm(c,A);
 return sat(c,A);`,
  Healing: `
 if(texture(mask,uv).a<.001)return c;
 // Find a patchColor outside the painted area. Score candidates on a ring
 // around the damage, preserving the local illumination at the seam.
 vec3 border=vec3(0.);float weight=0.;vec2 offset=vec2(0.);float rad=0.;
 for(int j=0;j<16;j++){
  float a=float(j)*.3926991;
  vec2 dir=vec2(cos(a),sin(a))/aspect;
  float r=.001;
  for(int i=0;i<19;i++){
   if(textureLod(mask,uv+dir*r,0.).a<.03)break;
   r*=1.48;
  }
  if(r>.95)continue;
  float w=1./(r*r+.000001);
  border+=get(uv+dir*r)*w;weight+=w;
  if(j==0||rad==0.||r<rad){offset=dir*r;rad=r;}
 }
 if(weight==0.)return c;
 border/=weight;
 vec3 result=vec3(0.);float total=0.;
 for(int j=0;j<16;j++){
  float a=float(j)*.3926991;
  vec2 q=uv+vec2(cos(a),sin(a))*rad*1.65/aspect;
  if(textureLod(mask,q,0.).a>.01)continue;
  vec3 patchColor=tex(q,2.).rgb;
  float w=exp(-32.*dot(patchColor-border,patchColor-border));
  result+=w*(get(q)-patchColor);total+=w;
 }
 return border+result/max(total,.001)*1.5;`,
  'HDR scape': `
 vec3 base=soft(mode==2?.008:.04);
 float gain=mode==1?.55:mode==3?1.55:1.;
 return sat(c+(c-base)*A*gain+(.48-y(base))*.44*A+B*.35,C+A*.17);`,
  'Glamour glow': `vec3 b=soft(.019);return warm(sat(mix(c,1.-(1.-c)*(1.-b),A*.85),B),C);`,
  'Tonal contrast': `
 float w=mix(mix(C,B,smoothstep(0.,.52,lum)),A,smoothstep(.52,1.,lum));
 return c+(c-soft(.012))*w*(1.-D*(1.-smoothstep(0.,.35,lum)))*(1.-E*smoothstep(.65,1.,lum))*1.7;`,
  Drama: `return sat(c+(c-soft(.045))*A*1.5+(mode==1?-.24:mode==2?.24:0.)*A,B);`,
  Vintage: `
 vec3 tint[6]=vec3[](vec3(.12,.04,-.12),vec3(.02,.07,-.1),vec3(.11,-.04,.02),vec3(.13,.05,-.09),vec3(-.09,.02,.08),vec3(.1));
 vec3 s=mix(c,soft(.01),E);
 return (sat(s+A*.35,B)+tint[mode]*C+(1.-s)*C*.10)*(1.-D*smoothstep(.18,.85,dist));`,
  'Grainy film': `
 vec3 styled=mode==3?vec3(lum):warm((c-.5)*1.1+.5,mode==1?.6:mode==2?-.6:0.);
 return mix(c,styled,B)+grain()*A*.54;`,
  Retrolux: `
 vec2 q=uv+G;
 float scratches=step(.996,rnd(vec2(floor(q.x*2200.),G)))*sin(q.y*8.)*.53;
 float leak=exp(-9.*abs(q.x-sin(G*14.)*.5-.5-G));
 return sat((c-.5)*(1.+C)+.5+A*.4,B)+D*vec3(.08,.025,-.06)+E*scratches+F*leak*vec3(.96,.19,.03);`,
  Grunge: `
 float v=textureLod(cloud,uv*2.+A,3.).g+textureLod(cloud,uv*7.-A,1.).b-1.;
 vec3 stain=vec3(sin(A),cos(A*4.),sin(A*8.))*.14;
 return sat((c-.5)*(1.+C)+.5+B*.4,E)+D*(v*2.8+stain-dist*.43);`,
  'Black & white': `
 vec3 filters[6]=vec3[](vec3(.2126,.7152,.0722),vec3(.75,.2,.05),vec3(.55,.4,.05),vec3(.43,.53,.04),vec3(.1,.83,.07),vec3(.08,.22,.7));
 return vec3((dot(filters[mode],c)-.5)*(1.+B)+.5+A*.38+C*grain()*.58);`,
  Noir: `return vec3(mix(lum,smoothstep(.16,.85,lum),D)+B*.22*(1.-lum)+A*.35+grain()*C*.65-dist*dist*D*.58);`,
  Portrait: `
 float face=area(uv,region.xy,region.zw);
 float eye=max(area(uv,eyes.xy,region.zw*vec2(.28,.13)),area(uv,eyes.zw,region.zw*vec2(.28,.13)));
 float lips=area(uv,(mouth.xy+mouth.zw)*.5,region.zw*vec2(.43,.17));
 vec3 smoothed=soft(.006);
 float skin=face*(1.-eye)*(1.-lips)*(1.-smoothstep(.05,.24,length(c-smoothed)));
 return warm(mix(c,smoothed,B*skin),D*skin)+A*face*.18+eye*C*(c-soft(.004)+.18);`,
  'Head pose': `
 vec2 v=(uv-region.xy)/region.zw;
 float wt=1.-smoothstep(.45,1.25,length(v));
 vec2 q=region.xy+(rot(C*wt*.25)*v-vec2(A*.24,B*.16)*wt)*region.zw;
 vec2 eye=length(q-eyes.xy)<length(q-eyes.zw)?eyes.xy:eyes.zw;
 q-=(q-eye)*D*.45*area(q,eye,region.zw*vec2(.2,.12));
 vec2 lip=length(q-mouth.xy)<length(q-mouth.zw)?mouth.xy:mouth.zw;
 q.y+=E*region.w*.085*area(q,lip,region.zw*vec2(.36,.25));
 q+=(q-nose.xy)*F*.25*wt*(1.-min(1.,length(v)));
 return get(q);`,
  'Lens blur': `
 vec2 p=rot(E*100.*pi/180.)*pos;
 float r=mode==0?length(p/vec2(1.,D)):abs(p.y);
 float f=smoothstep(B,B+.55*C,r);
 return mix(c,soft(.045*A*f),f*min(A*12.,1.))*(1.-F*.68*smoothstep(.18,.75,dist));`,
  Vignette: `return c*exp2(mix(B,A,smoothstep(C*.3,C*.95+.06,dist))*1.8);`,
  'Double exposure': `
 vec4 tex=texture(overlay,uv);
 vec3 d=tex.rgb;
 vec3 t=mode==1?max(c,d):mode==2?min(c,d):mode==3?c+d:mode==4?c-d:mode==5?mix(2.*c*d,1.-2.*(1.-c)*(1.-d),step(.5,c)):mode==6?1.-(1.-c)*(1.-d):mode==7?c*d:d;
 return mix(c,t,A*tex.a);`,
  Text: `vec4 o=texture(overlay,uv);return mix(c,o.rgb,o.a*C);`,
  Frames: `vec4 o=texture(overlay,uv);return mix(c,o.rgb,o.a);`,
  Bloom: `vec3 b=soft(.055*C); return c+warm(b,D)*smoothstep(.65*B,B+.05,y(b))*A*(1.-c);`,
  'Color grade': `
 float low=1.-smoothstep(.12,.55,lum),high=smoothstep(.42,.9,lum);
 return c+tintWheel(A,B,C)*low+tintWheel(D,E,F)*(1.-low-high)+tintWheel(G,second.w,ninth)*high;`,
  LUT: `
 if(grid<2.)return c;
 vec3 q=clamp((c-lower)/(upper-lower),0.,1.);
 return texture(custom,(q*(grid-1.)+.5)/grid).rgb;`,
  'Motion blur': `
 vec2 dir=rot(-B*100.*pi/180.)*vec2(.17*A,0.)/aspect;
 vec3 sum=vec3(0.);
 for(int i=0;i<49;i++)sum+=tex(uv+dir*(float(i)/48.-.5),max(0.,log2(length(dir*size)/49.+.001))).rgb;
 return sum/49.;`,
  Halation: `
 vec3 glow=vec3(0.);
 for(int i=0;i<32;i++){
  float a=2.39996*float(i);
  vec3 s=tex(uv+vec2(cos(a),sin(a))*C*.027*sqrt(float(i+1)/32.)/aspect,max(0.,log2(min(size.x,size.y)*C*.006))).rgb;
  glow+=s*smoothstep(B*.87,B+.04,y(s));
 }
 return c+glow/32.*vec3(1.,1.-D,.2*(1.-D))*A*(1.-smoothstep(B*.87,B+.04,lum));`,
  Dehaze: `float t=.84*A*(1.-max(0.,lum-.55));return (c-t*vec3(.36,.39,.42))/(1.-t*.82);`,
}
export function shader(name: string) {
  const body = effects[name]
  if (!body) throw Error('Unknown effect ' + name)
  return (
    common +
    (name === 'Color select' ? selectionGLSL : name === 'Color map' ? mapGLSL : '') +
    applyStart +
    body
      .replace('PROJECTION', name === 'Perspective' ? '(1.+.8*(p.x*B+p.y*A))' : '1.')
      .replace('FILLCOLOR', name === 'Expand' ? 'mode==1?1.:0.' : 'mode==1?0.:1.') +
    end
  )
}
