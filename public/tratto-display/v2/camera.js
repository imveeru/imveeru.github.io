// Export-only, paper filling the frame. A shot is stable across preview,
// individual images and PDF, even when their raster resolutions differ.
const Camera=(()=>{
  const cells=240,channels=6,row=(cells+1)*channels;
  const lerp=(a,b,t)=>a+(b-a)*t;
  const sat=n=>Math.min(1,Math.max(0,n));
  function smooth(x){x=sat(x);return x*x*(3-2*x)}
  function seedFor(shot,index){
    let n=shot^Math.imul(index+1,0x9e3779b1);
    n=Math.imul(n^(n>>>16),0x7feb352d);
    return (n^(n>>>15))>>>0;
  }
  // If ink comes close to the frame, leave room for the pen width. Include
  // the whole text column to allow for the slant and overshoot of glyphs.
  function bounds(p,d){
    const pad=p.margin*.46;
    let left=pad,right=p.w-pad,top=pad,bottom=p.h-pad;
    for(const l of p.lines){
      top=Math.min(top,l.y-1.18*l.tall);
      bottom=Math.max(bottom,l.y+.45*l.tall);
    }
    for(const s of Layout.drawings(p,d)){
      for(const [x,y] of s.points){
        left=Math.min(left,x*p.w-s.width);
        right=Math.max(right,x*p.w+s.width);
        top=Math.min(top,y*p.h-s.width);
        bottom=Math.max(bottom,y*p.h+s.width);
      }
    }
    return [Math.max(0,left)/p.w,Math.max(0,p.w-right)/p.w,
      Math.max(0,top)/p.h,Math.max(0,p.h-bottom)/p.h];
  }
  // Smooth, repeatable variation in physical coordinates. Use different
  // seeds for the material and the camera so retakes keep the same writing.
  function noiseField(seed){
    const rng=Paper.random(seed);
    const v=Float32Array.from({length:256*256},()=>rng()*2-1);
    return (x,y)=>{
      const i=Math.floor(x),j=Math.floor(y),a=(j&255)<<8,b=((j+1)&255)<<8;
      const u=i&255,r=(i+1)&255,t=smooth(x-i);
      return lerp(lerp(v[a+u],v[a+r],t),lerp(v[b+u],v[b+r],t),smooth(y-j));
    };
  }
  // Shape complete runs first to retain native ligatures and combining
  // marks. Vary the pen's path along each baseline without re-spacing type.
  function write(c,p,res,pad,seed,grain){
    const field=noiseField(seed^0xbdf58f),width=c.canvas.width-2*pad;
    const height=c.canvas.height-2*pad;
    const lines=p.lines.filter(l=>l.width>0);
    if(!lines.length)return;
    const top=Math.max(0,Math.floor((lines[0].y-lines[0].tall*1.6)*res));
    const bottom=Math.min(height,Math.ceil((lines.at(-1).y+lines.at(-1).tall*.7)*res));
    const src=c.getImageData(pad,pad+top,width,bottom-top).data;
    const band=c.createImageData(width,Math.min(bottom-top,96));
    const dst=band.data,step=width*4,motion=new Float32Array(width),force=motion.slice();
    const n=Paper.fibers(),lean=motion.slice(),size=motion.slice();
    let line=-1,scale=1;
    for(let y=top;y<bottom;y++){
      const t=y/res;
      if(line===-1||line+1<lines.length&&t>lines[line].y+.41*lines[line].tall){
        const l=lines[++line],em=l.tall;
        scale=Math.min(1,em/16);
        for(let x=0;x<width;x++){
          const a=x/(res*em);
          const sway=field(a*.36,l.start+.2),bounce=field(a*1.74,l.start+7.4);
          const offset=(sway*.056+bounce*.030)*Math.min(em,28);
          motion[x]=offset*res;
          force[x]=field(a*2.8,l.start+23.9)*.105+field(a*.65,l.start+7.4)*.082;
          lean[x]=field(a*.9,l.start+61.3)*.051;
          size[x]=field(a*1.3,l.start+11.4)*.049;
        }
      }
      const row=(y-top)%band.height;
      const sy=(y-top),paperRow=((t*3.8)&511)<<9;
      const flow=field(t*.37,39.1);
      const baseLine=lines[line].y,em=lines[line].tall;
      const last=line?lines[line-1]:null;
      // Ease off the pen movement in the gap between neighbouring lines.
      const fadeIn=last?smooth((t-last.y-.41*last.tall)/(.23*em)):1;
      const fadeOut=line===lines.length-1?1:smooth((baseLine+.41*em-t)/(.22*em));
      // Distant empty lines must never pull a previous descender back
      // into view, including after a change in point size.
      const weight=fadeIn*fadeOut*smooth((t-baseLine+1.5*em)/(.32*em));
      const fromBase=(t-baseLine)*res;
      let k=row*step;
      for(let x=0;x<width;x++,k+=4){
        const a=sy-weight*(motion[x]+fromBase*size[x]);
        const u=x+fromBase*lean[x]*weight;
        const iy=Math.floor(a),ix=Math.floor(u),fy=a-iy,fx=u-ix;
        if(ix<0||ix+1>=width||iy<0||iy+1>=bottom-top){dst[k+3]=0;continue}
        const b=(iy*width+ix)*4;
        const tl=src[b+3],tr=src[b+7],bl=src[b+step+3],br=src[b+step+7];
        if(!(tl|tr|bl|br)){dst[k+3]=0;continue}
        const ul=tl*(1-fy)*(1-fx),ur=tr*(1-fy)*fx,dl=bl*fy*(1-fx),dr=br*fy*fx;
        const alpha=ul+ur+dl+dr;
        if(!alpha){dst[k+3]=0;continue}
        const q=(paperRow+((x*3.8/res)&511))*4;
        const pulp=(n[q]-128)*.001+(n[q+1]-128)*.0012+(n[q+2]-128)*.0018;
        const tooth=pulp*(.32+grain);
        const pressure=force[x]+flow*.047+tooth;
        // Denser, darker ink under pressure. Light upstrokes skip a few
        // high fibers. Keep enough contrast even for very small lettering.
        const deposit=scale*Math.min(.35,Math.max(-.04,.053+pressure));
        for(let i=0;i<3;i++){
          const base=(src[b+i]*ul+src[b+4+i]*ur+src[b+step+i]*dl+src[b+step+4+i]*dr)/alpha;
          dst[k+i]=base*(.81+pressure*.62);
        }
        dst[k+3]=alpha*(1-deposit)+alpha*(1-alpha/255)*(.27-1.7*pressure);
      }
      if(row===band.height-1||y===bottom-1)
        c.putImageData(band,pad,pad+y-row,0,0,width,row+1);
    }
  }
  // Sheet height in points. A shallow curl, a few long pressure ridges
  // and smaller ripples share a single surface with the writing and guides.
  function relief(p,seed,texture){
    const rng=Paper.random(seed^0xed8d3),field=noiseField(seed);
    const span=Math.min(p.w,p.h),curl=.057+rng()*.048,phase=rng()*6.28;
    const wrinkles=[];
    for(let i=0;i<13;i++){
      const t=rng()*Math.PI*2;
      const x=i<5?(rng()<.5?.02:.98):rng(),y=rng();
      const wide=(i<5?.012:.008)+rng()*.016;
      wrinkles.push({x,y,s:Math.sin(t),c:Math.cos(t),wide,
        long:wide*(4+7*rng()),h:(rng()<.5?-1:1)*wide*(.031+.057*rng())});
    }
    const heights=new Float32Array((cells+1)**2);
    for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
      const u=i/cells,v=j/cells,x=u*p.w/span,y=v*p.h/span;
      const curlWidth=curl*(1+.22*Math.sin(phase+v*4));
      let z=.016*Math.exp(-u/curlWidth)*(.82+.18*Math.cos(v*5+phase));
      z+=.0035*field(x*2.45,y*1.7)+.00145*field(x*4+8.1,y*3.7);
      let fine=.00053*field(x*9,y*8)+.00019*field(x*20,y*22)+.000065*field(x*45,y*41);
      for(const r of wrinkles){
        const a=(u-r.x)*p.w/span,b=(v-r.y)*p.h/span;
        const along=(a*r.c+b*r.s)/r.long;
        if(Math.abs(along)>2.5)continue;
        const across=(b*r.c-a*r.s)/r.wide+.28*along*along;
        if(Math.abs(across)<2.5)fine+=r.h*Math.exp(-across*across-along*along);
      }
      heights[j*(cells+1)+i]=(z+fine*texture)*span;
    }
    return heights;
  }
  function field(p,d,seed,paper){
    const rng=Paper.random(seed),signed=()=>rng()*2-1;
    const angle=(.007+rng()*.014)*(rng()<.5?-1:1);
    const cs=Math.cos(angle),sn=Math.sin(angle),pitch=.032+rng()*.038,yaw=signed()*.04;
    const longest=Math.max(p.w,p.h),sx=p.w/longest,sy=p.h/longest;
    const dx=signed()*.006,dy=signed()*.006,lens=.015+rng()*.018;
    const warmth=.004+signed()*.016,exposure=.983+.014*signed();
    const side=rng()<.65?1:-1,tilt=.19+rng()*.36,reach=.57+.19*rng();
    const key=.32+.82*d.options.light/100,texture=d.options.grain/100;
    const heights=relief(p,paper,texture*1.4),stride=cells+1;
    const grid=new Float32Array(row*stride);
    const edges=[0,0,0,0];
    const focusX=.49+signed()*.16,focusY=.42+signed()*.16;
    const shadow=.078+rng()*.072,soft=.19+rng()*.18;
    let k=0;
    for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
      const u=i/cells,v=j/cells,x=(u-.5)*sx,y=(v-.5)*sy,r2=x*x+y*y;
      const idx=j*stride+i,h=heights[idx]/longest;
      const gx=(heights[idx+(i<cells?1:0)]-heights[idx-(i?1:0)])*cells/p.w/(i&&i<cells?2:1);
      const gy=(heights[idx+(j<cells?stride:0)]-heights[idx-(j?stride:0)])*cells/p.h/(j&&j<cells?2:1);
      // Back-project each sensor point through a mildly distorted lens.
      const z=(1-lens*r2-1.21*h)/(1+pitch*y+yaw*x);
      const px=.5+dx+(cs*x-sn*y)*z/sx;
      const py=.5+dy+(sn*x+cs*y)*z/sy;
      if(!i)edges[0]=Math.max(edges[0],px);
      if(i===cells)edges[1]=Math.max(edges[1],1-px);
      if(!j)edges[2]=Math.max(edges[2],py);
      if(j===cells)edges[3]=Math.max(edges[3],1-py);
      const across=side===1?u:1-u;
      const incidence=across*.81+v*tilt;
      const shade=smooth((incidence-reach+.08)/(.25+soft));
      const glow=Math.exp(-((across-.21)**2*4.6+(v-.29)**2*3.7));
      const shadowEdge=1.09-v-.18*(across-.5)+.91*(across-.58)**2;
      const occlusion=shadow*smooth(1-shadowEdge/(soft+.33));
      // A large diffuse light and cooler fill illuminate the local normal.
      const facing=(1+.98*gx*side+.55*gy)/Math.sqrt(1+gx*gx+gy*gy)-1;
      const bounce=.052*glow-.085*incidence-.136*shade-occlusion;
      const light=exposure+key*(bounce+facing*(.78-.32*shade))-.151*r2;
      const focus=((u-focusX)*sx)**2+((v-focusY)*sy)**2;
      grid[k++]=px;grid[k++]=py;grid[k++]=light;
      grid[k++]=warmth+.014*glow-key*(.034*shade+.22*occlusion);
      grid[k++]=.48+Math.min(.66,1.13*focus+Math.abs(h)*6);
      grid[k++]=side*(.94-.23*shade);
    }
    const ink=bounds(p,d);
    const fit=Math.max(1,...edges.map((t,i)=>(.504-ink[i])/(.5-t)));
    let bleed=0;
    for(let i=0;i<grid.length;i+=channels){
      const u=grid[i]=.5+(grid[i]-.5)*fit,v=grid[i+1]=.5+(grid[i+1]-.5)*fit;
      bleed=Math.max(bleed,-u*p.w,(u-1)*p.w,-v*p.h,(v-1)*p.h);
    }
    return {grid,bleed};
  }
  function sensor(src,sw,x,y,c){
    const ix=x|0,iy=y|0,fx=x-ix,fy=y-iy;
    const i=(iy*sw+ix)*4+c,j=i+sw*4;
    return lerp(lerp(src[i],src[i+4],fx),lerp(src[j],src[j+4],fx),fy);
  }
  // A small tilted point-spread function. Focus falls off with distance
  // from the point of focus. The red and blue planes diverge fractionally.
  function focus(src,sw,x,y,c,r){
    const centre=sensor(src,sw,x,y,c);
    const a=sensor(src,sw,x+r,y+.39*r,c)+sensor(src,sw,x-r,y-.39*r,c);
    const b=sensor(src,sw,x-.34*r,y+.83*r,c)+sensor(src,sw,x+.34*r,y-.83*r,c);
    return centre*.40+a*.16+b*.14;
  }
  async function render(canvas,p,doc,res,shot,signal){
    const seed=seedFor(shot,p.index),paper=seedFor(doc.options.seed??44761,p.index);
    const map=field(p,doc,seed,paper);
    const rate=Math.max(res,Math.min(2.4,1500/Math.max(p.w,p.h)));
    const bleed=Math.ceil(map.bleed*rate)+6;
    const texture=doc.options.grain/100;
    const plate=Layout.plate(p,doc,rate,bleed,(c,page,s,pad)=>write(c,page,s,pad,paper,texture));
    const sw=plate.width,sh=plate.height;
    const src=plate.getContext('2d').getImageData(0,0,sw,sh).data;
    const packed=new Uint32Array(src.buffer);
    const w=canvas.width=Math.round(p.w*res),h=canvas.height=Math.round(p.h*res);
    const ctx=canvas.getContext('2d',{alpha:false});
    const strip=Math.max(16,Math.floor(220000/w)),out=ctx.createImageData(w,Math.min(h,strip));
    const pixels=out.data,g=map.grid,line=new Float32Array(row);
    const base=doc.options.tint.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16)/255);
    const fiber=Paper.fibers(),ox=paper&511,oy=(paper>>9)&511;
    const sigma=Math.min(1.2,rate/3.1),detail=Math.min(1,res/3.3);
    const noiseRow=new Float32Array(w);
    let noise=seed||7289;
    for(let y0=0;y0<h;y0+=strip){
      if(signal?.aborted)return;
      const end=Math.min(h,y0+strip);
      let pos=0;
      for(let y=y0;y<end;y++){
        const ry=(y+.5)*cells/h,gy=ry|0;
        for(let t=0;t<row;t++)line[t]=lerp(g[gy*row+t],g[(gy+1)*row+t],ry-gy);
        let prior=0;
        for(let x=0;x<w;x++){
          const rx=(x+.5)*cells/w,gx=rx|0,f=rx-gx,m=gx*channels,n=m+channels;
          const u=lerp(line[m],line[n],f),v=lerp(line[m+1],line[n+1],f);
          const balance=lerp(line[m+3],line[n+3],f);
          const radius=sigma*lerp(line[m+4],line[n+4],f)+.33*(rate/res-1);
          const incidence=lerp(line[m+5],line[n+5],f);
          // Two fiber scales fixed to the sheet. Grazing light gives the
          // same raised strand a fine highlight and shadow on opposite sides.
          const px=u*p.w,py=v*p.h;
          const fa=((ox+px*3.69+py*.52)&511)+(((oy+py*3.69-px*.52)&511)<<9);
          const fb=((oy+py*1.21-px*.33)&511)+(((ox+px*1.21+py*.33)&511)<<9);
          const a=fa*4,b=fb*4;
          const rough=(fiber[a+1]-128)*.058+(fiber[b+1]-128)*.042;
          const tooth=(fiber[a]-128)*.074+(fiber[a+2]-128)*.092+(fiber[b+2]-128)*.04;
          const normal=(fiber[((fa+1)&262143)*4+1]-fiber[((fa-1)&262143)*4+1])*.09;
          const pulp=texture*(rough+(.54+.46*detail)*tooth+incidence*normal);
          const ev=lerp(line[m+2],line[n+2],f)+pulp/255;
          const xx=bleed+u*(sw-2*bleed)-.5+texture*sigma*(fiber[a]-128)*.0025;
          const yy=bleed+v*(sh-2*bleed)-.5+texture*sigma*(fiber[a+1]-128)*.0028;
          const at=Math.round(yy)*sw+Math.round(xx);
          const edge=(packed[at]&packed[at-1]&packed[at+1]&packed[at-sw]&packed[at+sw]&
            packed[at-1-sw]&packed[at+1-sw]&packed[at-1+sw]&packed[at+1+sw])!==-1;
          noise^=noise<<13;noise^=noise>>>17;noise^=noise<<5;
          const sample=((noise&255)+((noise>>>8)&255)-255)*.016;
          const grain=(sample+.45*prior+.36*noiseRow[x])*(1.32-.54*ev);
          noiseRow[x]=sample;prior=sample;
          // Pressure leaves a shallow depression. Light catches the
          // edge facing the window, especially along heavier marks.
          const depth=edge?((src[(at+1)*4+1]-src[(at-1)*4+1])*incidence+
            (src[(at+sw)*4+1]-src[(at-sw)*4+1])*.44)*.038*sigma:0;
          for(let c=0;c<3;c++){
            const shift=(c-1)*.29*sigma;
            const dye=edge?focus(src,sw,xx+(u-.5)*shift,yy+(v-.5)*shift,c,radius):255;
            const channel=c===0?1+balance:c===1?1:1-balance;
            const chroma=c===1?0:(((noise>>>(c===0?16:24))&255)-128)*.009;
            const light=3.5+.984*dye*base[c]*ev*channel+depth;
            // Roll off highlights to retain the texture in the light.
            const white=light>242?242+13*(light-242)/(light-229):light;
            pixels[pos++]=white+grain+chroma;
          }
          pixels[pos++]=255;
        }
      }
      ctx.putImageData(out,0,y0,0,0,w,end-y0);
      if(end<h&&w*h>1000000)await new Promise(r=>setTimeout(r,0));
    }
  }
  return {render};
})();
