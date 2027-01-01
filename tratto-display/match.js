/* Local, rule-based style matching. */
const Sample=(()=>{
  const {clamp,presets}=Writer;
  function describe(text) {
    const s=text.toLowerCase().replace(/[-,]/g,' ');
    let count=0;
    const has=(re)=>{if(re.test(s)){count++;return true;}return false;};
    let key=
      has(/round|bubbl|soft|playful|friendly|cheerful/)?'round':
      has(/loose|sketch|quirk|mess|quick|scribbl|scrawl/)?'loose':
      has(/neat|school|print|small|compact|tidy|precise|simple|block/)?'print':'round';
    const v={...presets[key]};
    if(has(/left|backward/))v.slant=-9;
    else if(has(/upright|vertical|straight|no slant/))v.slant=0;
    else if(has(/right|slant|tilt|lean|italic/))v.slant=/(slight|subtle|gentle)/.test(s)?7:17;
    if(has(/narrow|condensed|slim|tall|compact/))v.width=86;
    else if(has(/wide letters|broad|wide(?!\s*(?:spac|gaps))|squat/))v.width=115;
    if(has(/thin|pencil|light|fine|delicate/))v.ink=-6;
    else if(has(/heavy|bold|thick|dark|marker|chunky/))v.ink=12;
    if(has(/tight|close|compact|cramped/))v.space=-9;
    else if(has(/airy|spaced|spacious|wide (?:gaps|spacing)|open|spread/))v.space=50;
    if(has(/mess|bounc|energetic|wild|scribbl|uneven|expressive|rough/))v.drift=88;
    else if(has(/neat|steady|consistent|careful|even|precise|minimal|tidy/))v.drift=21;
    const angle=s.match(/(\d{1,2})\s*(degrees?|°)/);
    if(angle){v.slant=clamp(+angle[1]*(s.includes('left')?-1:1),-14,23);count++;}
    if(has(/even pressure|monoline|even strokes/))v.pressure=0;
    else if(has(/variable pressure|expressive|taper|pressure|brush/))v.pressure=94;
    if(!count)throw Error('Try describing the slant, pen weight, spacing or style. For example, “round, light, slightly right”.');
    return {key,v};
  }
  const median=a=>a.length?[...a].sort((x,y)=>x-y)[a.length>>1]:0;
  function intervals(hist,n,threshold=0) {
    const list=[];
    for(let i=0;i<hist.length;i++)if(hist[i]>threshold){
      const prev=list.at(-1);
      if(!prev||i-prev[1]>n)list.push([i,i+1]);
      else prev[1]=i+1;
    }
    return list;
  }
  function measure(canvas) {
    const w=canvas.width,h=canvas.height;
    const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data;
    const luma=new Uint8Array(w*h),bins=new Uint32Array(256);
    let sum=0;
    for(let i=0;i<luma.length;i++){
      const b=(rgba[i*4]*3+rgba[i*4+1]*6+rgba[i*4+2])/10|0;
      luma[i]=b;bins[b]++;sum+=b;
    }
    // Otsu threshold with protection against light paper texture.
    let count=0,part=0,best=0,t=128;
    for(let i=0;i<255;i++){
      count+=bins[i];part+=bins[i]*i;
      const rest=w*h-count;
      if(!count||!rest)continue;
      const score=count*rest*(part/count-(sum-part)/rest)**2;
      if(score>best){best=score;t=i;}
    }
    if(!best)throw Error('No writing found. Try darker ink on plain, light paper.');
    const bits=new Uint8Array(w*h),rows=new Int32Array(h);
    let pixels=0;
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(luma[i]<=t&&luma[i]<223&&[i-1,i+1,i-w,i+w].filter(n=>luma[n]<=t).length>=2){
        bits[i]=1;rows[y]++;pixels++;
      }
    }
    if(pixels<60||pixels>w*h*.51)throw Error('Use a closely cropped sample in dark ink on a light background.');
    let lines=intervals(rows,Math.max(2,h*.014),Math.round(w*.001)).filter(([a,b])=>b-a>4);
    const typical=median(lines.map(([a,b])=>b-a));
    lines=intervals(rows,Math.max(2,typical*.22),Math.round(w*.001)).filter(([a,b])=>b-a>=Math.max(7,typical*.35));
    if(!lines.length)throw Error('Try a larger image with clearly separated lines.');
    const H=median(lines.map(([a,b])=>b-a));
    const sample=lines.slice(0,5),points=[];
    const strokes=[],widths=[],spaces=[],heights=[];
    for(const [a,b] of sample){
      const hist=new Uint32Array(w);
      for(let y=a;y<b;y++){
        let start=-1;
        for(let x=0;x<w;x++) {
          if(bits[y*w+x]){
            if(start<0)start=x;
            points.push([x,y-a]);hist[x]++;
          }else if(start>=0){
            if(x-start<H*.33)strokes.push(x-start);
            start=-1;
          }
        }
      }
      let last=0;
      for(const [l,r] of intervals(hist,1)){
        if(last&&l-last<H*.7)spaces.push(l-last);
        last=r;
        if(r-l<H*1.5&&r-l>H*.09){
          let hi=b,lo=a;
          for(let y=a;y<b;y++)for(let x=l;x<r;x++)if(bits[y*w+x]){hi=Math.min(hi,y);lo=Math.max(lo,y);}
          heights.push(lo-hi+1);widths.push((r-l)/(lo-hi+1));
        }
      }
    }
    let slant=0,peak=0;
    for(let i=-14;i<=23;i++){
      const s=Math.tan(i*Math.PI/180),hist=new Uint32Array(w+2*h);
      let score=0;
      for(const [x,y] of points)score+=hist[Math.round(x+y*s)+h]++;
      score*=1-Math.abs(i)*.0006;
      if(score>peak){peak=score;slant=i;}
    }
    const ratio=median(widths)||.8;
    const relInk=median(strokes)/H;
    const key=ratio<.66?'print':ratio>.94?'loose':'round';
    const variation=median(heights.map(z=>Math.abs(z-H)))/H;
    const sorted=strokes.slice().sort((a,b)=>a-b);
    const spread=(sorted[Math.floor(sorted.length*.8)]-sorted[Math.floor(sorted.length*.2)])/(median(strokes)||1);
    const v={slant,pressure:clamp(Math.round(20+spread*54)||50,0,100),ink:clamp(Math.round((relInk-.105)*93),-7,15),
      width:clamp(Math.round(100+(ratio-.78)*34),82,120),
      space:clamp(Math.round((median(spaces)/H-.085)*210),-12,55),
      drift:clamp(Math.round(32+variation*105),24,84)};
    return {w,h,bits,lines,key,v};
  }
  return {measure,describe};
})();

function traceGlyph(ctx,g){
    for(const path of g.paths){
      // Resolve implicit TrueType midpoints, including closed off-curve loops.
      const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
      const first=path[0],last=path.at(-1);
      const start=first[2]?first:last[2]?last:mid(last,first);
      ctx.moveTo(start[0],start[1]);
      for(let i=0;i<path.length;i++){
        const a=path[i],b=path[(i+1)%path.length];
        if(a[2])ctx.lineTo(a[0],a[1]);
        else{
          const end=b[2]?b:mid(a,b);
          ctx.quadraticCurveTo(a[0],a[1],end[0],end[1]);
        }
      }
      ctx.closePath();
    }
}

function fitCharacter(v,ch,im){
  let l=im.w,t=im.h,r=0,b=0;
  for(let i=0;i<im.bits.length;i++)if(im.bits[i]){
    let x=i%im.w,y=i/im.w|0;l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
  }
  const target=new Float32Array(256),mask=document.createElement('canvas');
  mask.width=mask.height=16;
  const ctx=mask.getContext('2d',{willReadFrequently:true});
  for(let i=0;i<im.bits.length;i++)if(im.bits[i]){
    let x=i%im.w,y=i/im.w|0;
    const k=Math.floor((x-l)*16/(r-l+1))+16*Math.floor((y-t)*16/(b-t+1));
    target[k]=Math.min(1,target[k]+256/((r-l+1)*(b-t+1)));
  }
  const random=Writer.rng(Writer.hash(v.seed+ch));
  let best=Infinity,found;
  for(let j=0;j<999;j++){
    const z=Tratto.initialNoise(random,.26);
    const g=Tratto.make({...v,z})(ch.charCodeAt(0),0),[x,y,x1,y1]=g.box;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,16,16);
    ctx.scale(16/(x1-x),-16/(y1-y));ctx.translate(-x,-y1);ctx.beginPath();
    traceGlyph(ctx,g);
    ctx.fill();let d=ctx.getImageData(0,0,16,16).data,s=0;
    for(let i=0;i<256;i++)s+=(target[i]-d[4*i+3]/255)**2;
    if(s<best){best=s;found=z}
  }
  v.z=found;
}
