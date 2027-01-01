/* On-device image analysis, style descriptions and inverse rendering. */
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
    const v={...presets[key],space:key==='loose'?85:76};
    const preferences={};
    if(has(/round|soft|friendly|bubbl/))preferences[3]=.81;
    if(has(/angular|sharp|pointed/))preferences[3]=-.8;
    if(has(/long tails?|loop|flourish/)){preferences[4]=.84;preferences[7]=.74}
    if(has(/straight stems?|no loops?|no tail/))preferences[4]=-.82;
    if(has(/double[ ]?storey|double[ ]?story|closed 4/))preferences[5]=.87;
    if(has(/single[ ]?storey|single[ ]?story|open 4/))preferences[5]=-.7;
    if(has(/left|backward/))v.slant=-9;
    else if(has(/upright|vertical|straight|no slant/))v.slant=0;
    else if(has(/right|slant|tilt|lean|italic/))v.slant=/(slight|subtle|gentle)/.test(s)?7:17;
    if(has(/narrow|condensed|slim|tall|compact/))v.width=86;
    else if(has(/wide letters|broad|wide(?!\s*(?:spac|gaps))|squat/))v.width=115;
    if(has(/thin|pencil|light|fine|delicate/))v.ink=-6;
    else if(has(/heavy|bold|thick|dark|marker|chunky/))v.ink=12;
    if(has(/tight|close|compact|cramped/))v.space=42;
    else if(has(/airy|spaced|spacious|wide (?:gaps|spacing)|open|spread/))v.space=117;
    if(has(/mess|bounc|energetic|wild|scribbl|uneven|expressive|rough/))v.drift=88;
    else if(has(/neat|steady|consistent|careful|even|precise|minimal|tidy/))v.drift=21;
    const angle=s.match(/(\d{1,2})\s*(degrees?|°)/);
    if(angle){v.slant=clamp(+angle[1]*(s.includes('left')?-1:1),-14,23);count++;}
    if(has(/even pressure|monoline|even strokes/))v.pressure=0;
    else if(has(/variable pressure|expressive|taper|pressure|brush/))v.pressure=94;
    if(!count)throw Error('Try describing the slant, pen weight, spacing or style. For example, “round, light, slightly right”.');
    return {key,v,preferences};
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
    // Normalize light ink on dark paper before segmentation.
    if(sum<luma.length*111){
      for(let i=0;i<luma.length;i++)luma[i]=255-luma[i];
      bins.reverse();sum=255*luma.length-sum;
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
    // Eliminate isolated camera specks before measuring the crop. Keep
    // dots and separate crossbars even when the main nib is very broad.
    const stack=new Int32Array(pixels),seen=new Uint8Array(w*h);
    for(let i=0;i<bits.length;i++)if(bits[i]&&!seen[i]){
      seen[i]=1;stack[0]=i;
      let n=1;
      for(let j=0;j<n;j++){
        const k=stack[j];
        for(const p of [k+1,k-1,k+w,k-w,k+w+1,k+w-1,k-w+1,k-w-1]){
          if(bits[p]&&!seen[p]){seen[p]=1;stack[n++]=p}
        }
      }
      if(n<Math.max(4,pixels*.0016))for(let j=0;j<n;j++){
        const p=stack[j];bits[p]=0;rows[Math.floor(p/w)]--;pixels--;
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
      space:clamp(Math.round(67+(median(spaces)/H-.085)*240),40,124),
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

// Compare the actual pen output, with one isotropic scale for each sample.
// Symmetric distance to the other ink catches missing strokes and excess
// ink. Soft overlap distinguishes different nib pressures at equal distance.
const Matching=(()=>{
  const {min,max,abs,round,log}=Math,{clamp}=Writer;
  function measureInk(data,w,h){
    const map=new Float32Array(w*h);
    let sum=0;
    for(let i=0;i<data.length;i++){
      sum+=data[i];map[i]=data[i]>.26?0:6;
    }
    // Two sweeps of an eight-neighbour chamfer transform.
    for(let j=0;j<2;j++){
      if(j)map.reverse();
      for(let i=w+1;i<map.length-1;i++){
        map[i]=min(map[i],1+min(map[i-1],map[i-w]),1.414+min(map[i-w-1],map[i-w+1]));
      }
    }
    map.reverse();
    return {data,map,sum};
  }
  function distance(a,b){
    let overlap=0,A=0,B=0;
    for(let i=0;i<a.data.length;i++){
      const x=a.data[i],y=b.data[i];
      overlap+=min(x,y);
      A+=x*b.map[i];B+=y*a.map[i];
    }
    return 1-2*overlap/max(1,a.sum+b.sum)+.28*(A/max(a.sum,1)+B/max(b.sum,1));
  }
  function crop(im){
    let l=im.w,t=im.h,r=0,b=0;
    for(let i=0;i<im.bits.length;i++)if(im.bits[i]){
      const x=i%im.w,y=i/im.w|0;
      l=min(l,x);t=min(t,y);r=max(r,x+1);b=max(b,y+1);
    }
    return {l,t,r,b};
  }
  function reference(im){
    const {l,t,r,b}=crop(im);
    if(r-l<3||b-t<3)throw Error('Use a larger sample with clear strokes.');
    const ratio=(r-l)/(b-t),w=round(clamp(ratio,1,4)*40),h=40;
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const bitmap=document.createElement('canvas');
    bitmap.width=r-l;bitmap.height=b-t;
    const out=bitmap.getContext('2d'),pixels=out.createImageData(r-l,b-t);
    for(let y=t;y<b;y++)for(let x=l;x<r;x++){
      pixels.data[4*((y-t)*(r-l)+x-l)+3]=im.bits[y*im.w+x]*255;
    }
    out.putImageData(pixels,0,0);
    const read=()=>{
      const img=ctx.getImageData(0,0,w,h).data,alpha=new Float32Array(w*h);
      for(let i=0;i<alpha.length;i++)alpha[i]=img[4*i+3]/255;
      return measureInk(alpha,w,h);
    };
    const scale=min((w-6)/(r-l),(h-6)/(b-t));
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,(w-(r-l)*scale)*.5,(h-(b-t)*scale)*.5,(r-l)*scale,(b-t)*scale);
    const target=read();
    function score(style,letters){
      const draw=Tratto.make(style);
      let x=0,left=Infinity,bottom=Infinity,right=-Infinity,top=-Infinity;
      const shapes=[];
      for(const unit of letters){
        const g=draw(...unit);
        left=min(left,x+g.box[0]);bottom=min(bottom,g.box[1]);
        right=max(right,x+g.box[2]);top=max(top,g.box[3]);
        shapes.push([x,g]);x+=g.advance;
      }
      const W=right-left,H=top-bottom;
      const s=min((w-6)/W,(h-6)/H);
      ctx.resetTransform();ctx.clearRect(0,0,w,h);
      ctx.setTransform(s,0,0,-s,(w-s*(left+right))/2,(h+s*(top+bottom))/2);
      ctx.beginPath();
      for(const [dx,g] of shapes){
        ctx.translate(dx,0);traceGlyph(ctx,g);ctx.translate(-dx,0);
      }
      ctx.fill();
      return distance(target,read())+.63*abs(log(ratio*H/W));
    }
    return {score,bitmap,hash:Writer.hash(target.data.map(x=>round(x*32)).join(','))};
  }
  // Match the whole writer, including habits and learned pen coordinates.
  // Keep the seed intact through the second pass so the result is replayable.
  const coverage=new Set(skeleton.plan.map(([u])=>u).filter(u=>u>0));
  async function search(base,label,im,progress=()=>{},enabled=true){
    const text=label.normalize('NFC'),letters=Ligatures.units(text,enabled);
    if(!letters.length||[...text].length>8||letters.some(([u])=>{
      if(u<0||skeleton.joins[u])return false;
      const c=String.fromCodePoint(u);
      return !(coverage.has(u)||Scripts.byCode.has(u))||!/[\p{L}\p{N}\p{P}\p{S}]/u.test(c);
    }))throw Error('Try a letter, digit, symbol or ligature. Use up to eight supported characters without spaces.');
    const ref=reference(im),random=Writer.rng(ref.hash);
    const best=[],seen=new Set();
    let tested=0;
    function test(v){
      const score=ref.score(v,letters);tested++;
      if(best.length===8&&score>=best.at(-1).score)return;
      best.push({v,score});best.sort((a,b)=>a.score-b.score);
      if(best.length>8)best.pop();
    }
    test(base);
    const before=best[0].score;
    const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
    let tick=performance.now();
    for(let j=0;j<1536;j++){
      let seed;
      do{seed=round((random()+1)*2147483647)}while(seen.has(seed));
      seen.add(seed);
      const v=Tratto.style(j%4?'Everyday':'Print',seed);
      test(v);
      if(performance.now()-tick>35){
        progress(j+1);await pause();tick=performance.now();
      }
    }
    // Refine aspect, ink density and pressure without changing pen lifts.
    for(const step of [1,.5,.25]){
      for(const {v} of best.slice()){
        for(const [key,delta,lo,hi] of [['slant',7,-18,23],['width',14,74,128],['ink',6,-10,15],['pressure',30,0,100],['drift',20,10,98]]){
          for(const sign of [-1,1])test({...v,[key]:clamp(round(v[key]+sign*step*delta),lo,hi)});
        }
      }
      progress(tested);await pause();
    }
    return {...best[0],before,tested,bitmap:ref.bitmap};
  }
  // A sentence with no transcription provides style statistics, not
  // letter correspondences. Find a compatible hand before fine tuning.
  function infer(fit,seed){
    const random=Writer.rng(Writer.hash(seed+JSON.stringify(fit))),m=fit.v;
    let best=Infinity,style;
    for(let j=0;j<384;j++){
      const v=Tratto.style(fit.key==='print'?'Print':'Everyday',round((random()+1)*2147483647));
      let score=0;
      for(const [key,d] of [['slant',13],['width',19],['ink',10],['pressure',48],['space',43],['drift',45]]){
        if(m[key]!=null)score+=((v[key]-m[key])/d)**2;
      }
      for(const [key,x] of Object.entries(fit.preferences||{}))score+=4*(Math.tanh(v.hand[key])-x)**2;
      if(score<best){best=score;style=v}
    }
    for(const key of ['slant','width','ink','pressure','space','drift'])if(m[key]!=null)style[key]=m[key];
    return style;
  }
  return {reference,search,infer};
})();
