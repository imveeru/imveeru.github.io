// The same fiber field, in page coordinates, drives the screen and print passes.
const Paper=(()=>{
  const N=512;
  let tile,device;
  function random(seed){
    return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  }
  function fibers(){
    if(tile)return tile;
    const rng=random(19751),len=N*N,buf=new Uint8Array(len*4);
    const field=new Float32Array(len);
    for(let scale=4;scale<=128;scale*=2){
      const span=N/scale;
      const noise=Float32Array.from({length:span*span},()=>rng()-.5);
      for(let y=0;y<N;y++)for(let x=0;x<N;x++){
        const a=x/scale|0,b=y/scale|0,dx=x/scale-a,dy=y/scale-b;
        const c=(a+1)%span,e=(b+1)%span;
        field[y*N+x]+=((noise[b*span+a]*(1-dx)+noise[b*span+c]*dx)*(1-dy)+
          (noise[e*span+a]*(1-dx)+noise[e*span+c]*dx)*dy)*(scale<32?1:.57);
      }
    }
    // Fine twisted strands and tiny inclusions in the sheet.
    const hair=new Float32Array(len);
    for(let i=0;i<9400;i++){
      const x=rng()*N,y=rng()*N,t=rng()*6.283,d=2+19*rng()**3,v=rng()-.59,w=rng()-.5;
      const dx=Math.cos(t),dy=Math.sin(t);
      for(let j=0;j<d;j++){
        const k=w*j*j*.024;
        const ix=(x+j*dx+k*dy+N)&511,iy=(y+j*dy-k*dx+N)&511;
        hair[iy*N+ix]+=v*Math.sin(Math.PI*j/d);
      }
    }
    for(let i=0;i<len;i++){
      const clamp=v=>Math.max(0,Math.min(255,v));
      buf[i*4]=clamp(128+78*(rng()+rng()+rng()-1.5));
      buf[i*4+1]=clamp(128+69*field[i]);
      buf[i*4+2]=clamp(128+210*hair[i]-(rng()>.999?120:0));
      buf[i*4+3]=255;
    }
    return tile=buf;
  }
  const vertex='attribute vec2 p;varying vec2 uv;void main(){gl_Position=vec4(p,0.,1.);uv=vec2(.5+.5*p.x,.5-.5*p.y);}';
  const fragment=[
    'precision highp float; varying vec2 uv; uniform sampler2D ink, pulp;',
    'uniform vec2 size, offset;uniform vec3 base;uniform float grain, light;',
    'void main(){',
    'vec2 t=uv*size+offset;',
    'vec3 a=texture2D(pulp,t/189.).rgb-.502;',
    'vec3 b=texture2D(pulp,(t.yx+43.)/383.).rgb-.502;',
    'float tooth=a.r*.164+a.g*.082+a.b*.143+b.r*.053+b.g*.055+b.b*.058;',
    'vec2 delta=grain*vec2(a.g+b.r,a.r+b.g)*.62/size;',
    'vec4 stroke=texture2D(ink,uv+delta);',
    'float s=stroke.a;float wet=clamp(s*(1.-grain*(.041+.12*a.r+.057*b.g)),0.,1.);',
    'vec3 dye=stroke.rgb/max(s,.001);',
    'vec2 at=uv-vec2(.43,.38);',
    'float corner=max(0.,(uv.x+.84*uv.y-1.40)*2.3);',
    'float edge=exp(-uv.x*34.)*.094+exp(-(1.-uv.y)*65.)*.031;',
    'float lum=.057-.153*dot(at,at)-.07*uv.x-.11*corner*corner-edge;',
    'float bounce=.022*sin(uv.x*9.+uv.y*3.)+.008*sin(uv.y*15.+uv.x*3.);',
    'vec3 sheet=base*(1.+grain*tooth+light*(lum+bounce));',
    'gl_FragColor=vec4(mix(sheet,dye*sheet,wet),1.);}'
  ].join('\n');
  function setup(){
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl',{alpha:false,premultipliedAlpha:true,antialias:false,preserveDrawingBuffer:true});
    if(!gl)return null;
    const prog=gl.createProgram();
    for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(prog,sh);
    }
    gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const get=k=>gl.getUniformLocation(prog,k),attr=gl.getAttribLocation(prog,'p');
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
    for(const i of [1,0]){
      gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
      for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,i?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.uniform1i(get(i?'pulp':'ink'),i);
      if(i)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,N,N,0,gl.RGBA,gl.UNSIGNED_BYTE,fibers());
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    return (source,dest,p,g,l,base,ox,oy)=>{
      if(gl.isContextLost()||source.width>max||source.height>max)return false;
      if(canvas.width!==source.width||canvas.height!==source.height){canvas.width=source.width;canvas.height=source.height}
      if(gl.drawingBufferWidth!==source.width||gl.drawingBufferHeight!==source.height)return false;
      gl.viewport(0,0,source.width,source.height);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
      gl.uniform2f(get('size'),p.w,p.h);gl.uniform2f(get('offset'),ox,oy);
      gl.uniform3f(get('base'),...base.map(x=>x/255));
      gl.uniform1f(get('grain'),g);gl.uniform1f(get('light'),l);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())return false;
      dest.drawImage(canvas,0,0);
      return true;
    };
  }
  function cpu(source,dest,p,g,l,base,ox,oy){
    const {width:w,height:h}=source;
    const im=source.getContext('2d').getImageData(0,0,w,h),data=im.data,pat=fibers();
    const xp=Float32Array.from({length:w},(_,i)=>Math.exp(-34*i/w)*.094);
    const wave=Float32Array.from({length:1024},(_,i)=>Math.sin(i*6.2831853/1024));
    for(let y=0;y<h;y++){
      const v=y/h,ty=v*p.h+oy,a0=((ty*N/189)&511)*N,b0=((ty+43)*N/383)&511;
      const edge=.031*Math.exp(-(1-v)*65);
      for(let x=0;x<w;x++){
        const u=x/w,tx=u*p.w+ox,i=(y*w+x)*4;
        const a=(a0+((tx*N/189)&511))*4,b=((((tx+43)*N/383)&511)*N+b0)*4;
        const t=((pat[a]-128)*.113+(pat[a+1]-128)*.082+(pat[a+2]-128)*.12+
                 (pat[b]-128)*.043+(pat[b+1]-128)*.055+(pat[b+2]-128)*.058)/255;
        const corner=Math.max(0,(u+.84*v-1.4)*2.3);
        const lum=.057-.153*((u-.43)**2+(v-.38)**2)-.07*u-.11*corner*corner-xp[x]-edge+
          .022*wave[((u*9+v*3)*163)&1023]+.008*wave[((v*15+u*3)*163)&1023];
        const shade=1+g*t+l*lum,wet=data[i+3]/255*(1-g*(.041+.12*(pat[a]-128)/255));
        for(let k=0;k<3;k++)data[i+k]=base[k]*shade*(1-wet*(1-data[i+k]/255));
        data[i+3]=255;
      }
    }
    dest.putImageData(im,0,0);
  }
  function finish(source,dest,p,settings,index){
    const {tint,grain,light}=settings;
    const base=tint.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16));
    const args=[source,dest,p,grain/100,light/100,base,index*73,index*131];
    if(device===undefined){
      try{device=setup()}catch(e){device=null;console.warn('Using canvas paper',e)}
    }
    if(device){
      try{if(device(...args))return 'webgl'}catch(e){device=null}
    }
    cpu(...args);return 'canvas';
  }
  return {finish,random,fibers};
})();
