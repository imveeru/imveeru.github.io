export const spaceGLSL = `
uniform highp sampler2D depthCurves;
uniform int useCurves,useView;
uniform mat3 viewInverse;
uniform vec3 viewScale;
uniform vec4 movement,lamp,lighting;
uniform vec3 lightTint;
uniform vec2 lightShape;
uniform float rimLight;
vec2 reprojection(vec2 screen){
 if(useView==0)return screen;
 vec3 r=viewInverse*vec3((screen-.5)*viewScale.xy/viewScale.z,1.);
 vec2 a=r.xy/(r.z*viewScale.xy);
 vec2 stepUV=movement.xy-a*movement.z;
 vec2 base=.5+a-stepUV*movement.w;
 if(abs(stepUV.x)+abs(stepUV.y)<1e-7)return base;
 float lo=0.,hi=1.;
 for(int i=0;i<=24;i++){
   float z=1.-float(i)/24.;
   if(textureLod(depth,base+stepUV*z,0.).r>=z){lo=z;break;}
   hi=z;
 }
 for(int i=0;i<7;i++){
   float z=(lo+hi)*.5;
   if(textureLod(depth,base+stepUV*z,0.).r>=z)lo=z;
   else hi=z;
 }
 return base+stepUV*lo;
}
vec4 depthRow(float d,int row){
 float x=d*255.;
 int k=int(x);
 return mix(texelFetch(depthCurves,ivec2(k,row),0),texelFetch(depthCurves,ivec2(min(k+1,255),row),0),fract(x));
}
// Suppress gradients across silhouettes and average across two baselines
// so quantized plateaus in the depth buffer don't turn into ridges.
float slopeAt(vec2 p,vec2 axis,float d){
 float a=d-distanceAt(p-axis), b=distanceAt(p+axis)-d;
 vec2 w=1.-smoothstep(vec2(.025),vec2(.095),abs(vec2(a,b)));
 return dot(w,vec2(a,b))/max(w.x+w.y,.01);
}
vec2 gradientAt(vec2 p,float d,float radius){
 vec2 r=vec2(radius)/aspect;
 return vec2(slopeAt(p,vec2(r.x,0),d),slopeAt(p,vec2(0,r.y),d))/radius;
}
vec3 illuminate(vec3 c,vec2 p,float d){
 float soft=lighting.x;
 vec2 grad=.45*gradientAt(p,d,.004+.007*soft)+.55*gradientAt(p,d,.013+.012*soft);
 vec3 normal=normalize(vec3(-.23*grad,1.));
 vec2 path=lamp.xy-p;
 vec3 toLight=vec3(path*aspect,lamp.z+.48*(1.-d));
 float dist2=dot(toLight,toLight);
 vec3 direction=normalize(toLight);
 float incidence=dot(normal,direction);
 float diffuse=clamp((incidence+.45*soft)/(1.+.45*soft),0.,1.);
 float attenuation=1./(1.+lighting.y*dist2*4.);
 // Feather a directional spot around the point picked on the photograph.
 float spread=max(.025,1.-lightShape.x);
 float spot=exp2(-dot(path*aspect,path*aspect)*3.5*lightShape.x/(spread*spread+.012));
 float blocked=0.;
 if(lighting.z>0.){
   // Sample across an area light. Blockers close to the receiving surface
   // cast sharper shadows than blockers close to the light.
   vec2 axis=vec2(-path.y,path.x)/max(.001,length(path));
   for(int r=-1;r<=1;r++){
     vec2 ray=path+axis*(.085*soft*float(r))/aspect;
     float occlusion=0.;
     for(int i=1;i<=14;i++){
       float t=float(i)/15.;
       vec2 q=p+t*ray;
       if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))break;
       float excess=.48*(textureLod(depth,q,0.).r-d)-toLight.z*t;
       occlusion=max(occlusion,smoothstep(.008,.02+soft*(.045+.23*t),excess));
     }
     blocked+=occlusion/3.;
   }
 }
 float visibility=1.-lighting.z*blocked;
 float rim=pow(max(0.,1.-normal.z),1.6)*max(0.,dot(normal.xy,direction.xy))*rimLight;
 vec3 halfVector=normalize(direction+vec3(0.,0.,1.));
 float spec=pow(max(0.,dot(normal,halfVector)),mix(100.,12.,soft))*lightShape.y*max(0.,incidence);
 vec3 direct=lamp.w*visibility*attenuation*spot*lightTint;
 vec3 gain=vec3(exp2(lighting.w*min(1.,lamp.w)))+direct*(diffuse*2.4+rim*6.);
 vec3 radiance=pow(c,vec3(2.2))*gain+direct*spec*.16;
 vec3 raised=pow(max(radiance,vec3(0.)),vec3(1./2.2));
 return raised/(1.+max(vec3(0.),raised-.72)*max(vec3(0.),1.-1./(gain+direct*spec)));
}
vec3 detailAt(vec3 c,vec2 p,float d,float strength){
 vec2 off=max(.0017/aspect,1./vec2(textureSize(photo,0)));
 vec3 sum=vec3(0.);
 float total=0.;
 for(int i=0;i<8;i++){
   float angle=float(i)*.78539816;
   vec2 q=p+vec2(cos(angle),sin(angle))*off;
   float weight=1.-smoothstep(.015,.07,abs(distanceAt(q)-d));
   sum+=weight*lens(q,distanceAt(q));total+=weight;
 }
 vec3 detail=clamp(c-sum/max(.001,total),vec3(-.12),vec3(.12));
 return total>.01?c+strength*detail:c;
}
`
