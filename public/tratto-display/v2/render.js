const Layout=(()=>{
  // All document dimensions are in points. The on-screen zoom never changes line breaks.
  const formats={A4:[210,297],A5:[148,210],A3:[297,420],Letter:[215.9,279.4],Legal:[215.9,355.6],B5:[176,250],Postcard:[105,148]};
  const pt=72/25.4;
  const mm=(key,wide)=>wide?[...formats[key]].reverse():formats[key];
  const ctx=document.createElement('canvas').getContext('2d');
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  const graphemes=s=>segmenter?Array.from(segmenter.segment(s),q=>q.index):Array.from(s,(_,i)=>i);
  const font=(c,n,f,tracking)=>{
    c.font=n+'px "'+f+'", Everyday, sans-serif';
    if('letterSpacing' in c)c.letterSpacing=tracking+'px';
    c.textBaseline='alphabetic';c.textAlign='left';c.direction='ltr';
  };
  const sizeOf=(code,base)=>((code>>2)&127)||base;
  const colorOf=(code,base)=>code>=512?'#'+(Math.floor(code/512)-1).toString(16).padStart(6,'0'):base;
  const setSize=(code,n)=>code-code%512+(code&3)+4*n;
  const setColor=(code,c)=>code%512+(parseInt(c.slice(1),16)+1)*512;
  function layout(d,face){
    const o=d.options,[w,h]=mm(o.format,o.landscape).map(q=>q*pt);
    const margin=Math.min(o.margin*pt,w*.27,h*.27),x=margin+Math.min(13,w*.028);
    const max=w-margin-x,step=o.size*o.line;
    const top=margin+Math.min(o.size*1.04,step*.85),bottom=h-margin;
    const pages=[],text=d.text,styles=d.styles;
    let page;
    function sheet(start){
      page={w,h,margin,x,top,step,max,start,end:start,lines:[],index:pages.length};
      pages.push(page);
    }
    function runs(start,end){
      const result=[];let i=start,width=0,tall=o.size;
      while(i<end){
        const code=styles[i]||0;
        let j=i+1;while(j<end&&(styles[j]||0)===code)j++;
        const value=text.slice(i,j).replace(/\t/g,'    '),n=sizeOf(code,o.size);
        font(ctx,n,face,o.tracking);
        const len=ctx.measureText(value).width;
        result.push({i,j,code,n,value,raw:text.slice(i,j),x:x+width,len,color:colorOf(code,o.ink)});
        width+=len;tall=Math.max(tall,n);i=j;
      }
      return {runs:result,width,tall};
    }
    function wrap(start,end){
      if(end===start)return end;
      // Grow a bounded search window to avoid measuring a whole book for every line.
      let last=start,hi=Math.min(end,start+80);
      while(runs(start,hi).width<=max){
        if(hi===end)return hi;
        last=hi;hi=Math.min(end,start+2*(hi-start));
      }
      while(last+1<hi){
        const m=(last+hi)>>1;
        if(runs(start,m).width<=max)last=m;else hi=m;
      }
      if(last>start){
        for(let j=last;j>start;j--)if(/[\t \u200b\-]/.test(text[j-1]))return j;
      }
      const stop=graphemes(text.slice(start,Math.min(end,hi+40)));
      return start+(stop.filter(n=>n<=last-start).pop()||stop[1]||end-start);
    }
    sheet(0);
    let start=0;
    const sep=/[\n\f]/g;
    while(start<=text.length){
      const next=sep.exec(text),limit=next?next.index:text.length;
      do{
        const end=wrap(start,limit),r=runs(start,end);
        let y=page.lines.length?page.lines.at(-1).y+step:top;
        if(page.lines.length&&r.tall>o.size*1.32)y+=step*Math.ceil((r.tall-o.size*1.32)/step);
        if(page.lines.length&&y+r.tall*.32>bottom){
          sheet(start);y=top;
        }
        if(!page.lines.length&&y<r.tall*1.05)y+=Math.ceil((r.tall*1.05-y)/step)*step;
        const line={...r,start,end,y,hard:end===limit,face,x,page:page.index,tracking:o.tracking};
        page.lines.push(line);page.end=end;start=end;
      }while(start<limit);
      if(!next)break;
      start=limit+1;
      if(next[0]==='\f')sheet(start);
    }
    const last=d.sketches.findLastIndex(a=>a?.length);
    while(pages.length<=last)sheet(text.length);
    Journal.arrange(d,pages);
    return pages;
  }
  function xAt(l,idx){
    if(idx<=l.start)return l.x;
    if(idx>=l.end)return l.x+l.width;
    const r=l.runs.find(r=>idx<=r.j);
    font(ctx,r.n,l.face,l.tracking);
    return r.x+ctx.measureText(r.raw.slice(0,idx-r.i).replace(/\t/g,'    ')).width;
  }
  function hit(l,x,text){
    if(x<=l.x)return l.start;
    if(x>=l.x+l.width)return l.end;
    if(!l.stops){
      l.stops=graphemes(text.slice(l.start,l.end)).map(i=>i+l.start);
      l.stops.push(l.end);
    }
    let a=0,b=l.stops.length-1;
    while(a+1<b){
      const k=(a+b)>>1;
      if(xAt(l,l.stops[k])<=x)a=k;else b=k;
    }
    return l.stops[x<(xAt(l,l.stops[a])+xAt(l,l.stops[b]))/2?a:b];
  }
  function closest(p,y){
    let best=p.lines[0];
    for(const l of p.lines)if(Math.abs(l.y-y)<Math.abs(best.y-y))best=l;
    return best;
  }
  function rules(c,p,o,pad){
    const {w,h,step,margin,top}=p;
    const start=top+o.size*.11;
    if(o.pattern==='plain')return;
    c.beginPath();
    if(o.pattern==='ruled'){
      for(let y=start;y<h+pad;y+=step){c.moveTo(-pad,y);c.lineTo(w+pad,y)}
      c.lineWidth=.62;c.strokeStyle='rgba(95,138,188,.40)';c.stroke();
      c.beginPath();c.moveTo(margin,-pad);c.lineTo(margin,h+pad);
      c.strokeStyle='rgba(205,110,107,.50)';c.lineWidth=.78;c.stroke();
    }else{
      const space=step/Math.max(1,Math.round(step/15));
      const extra=Math.ceil(pad/space)*space;
      for(let y=start%space-extra;y<h+pad;y+=space){
        if(o.pattern==='dots'){
          for(let x=p.x%space-extra;x<w+pad;x+=space){c.moveTo(x+.79,y);c.arc(x,y,.79,0,Math.PI*2)}
        }else{c.moveTo(-pad,y);c.lineTo(w+pad,y)}
      }
      if(o.pattern==='grid'){
        for(let x=p.x%space-extra;x<w+pad;x+=space){c.moveTo(x,-pad);c.lineTo(x,h+pad)}
        c.lineWidth=.52;c.strokeStyle='rgba(91,136,184,.36)';c.stroke();
      }else{c.fillStyle='rgba(77,105,146,.50)';c.fill()}
    }
  }
  function textLine(c,l){
    for(const r of l.runs){
      font(c,r.n,l.face,l.tracking);c.fillStyle=r.color;c.fillText(r.value,r.x,l.y);
      for(const bit of [1,2])if(r.code&bit){
        const y=l.y+(bit===1?.135:-.25)*r.n;
        c.beginPath();c.moveTo(r.x,y);
        c.bezierCurveTo(r.x+.26*r.len,y+.7,r.x+.72*r.len,y-1,r.x+r.len,y-.28);
        c.lineCap='round';c.lineWidth=Math.max(.68,r.n*.042);c.strokeStyle=r.color;c.stroke();
      }
    }
  }
  // A stroke contains normalized x/y, followed by pressure. Pen pressure
  // is sampled on input, never recomputed from the display resolution.
  function stroke(c,p,s){
    const q=s.points;
    if(!q.length)return;
    c.lineCap='round';c.lineJoin='round';c.fillStyle=c.strokeStyle=s.color;
    const pos=a=>[a[0]*p.w,a[1]*p.h];
    if(q.length===1){
      c.beginPath();c.arc(...pos(q[0]),s.width*.5,0,Math.PI*2);c.fill();return;
    }
    const midpoint=(a,b)=>[(a[0]+b[0])*p.w*.5,(a[1]+b[1])*p.h*.5];
    let prev=pos(q[0]);
    for(let i=0;i<q.length;i++){
      const end=i+1===q.length?pos(q[i]):midpoint(q[i],q[i+1]);
      const pressure=q[i][2]??.5;
      c.lineWidth=s.width*(.39+1.22*pressure);
      c.beginPath();c.moveTo(...prev);c.quadraticCurveTo(...pos(q[i]),...end);c.stroke();prev=end;
    }
  }
  const master=document.createElement('canvas');
  function drawings(p,d){
    // Contain the original drawing in the rotated sheet. A circle stays
    // circular and editing the orientation never changes the original points.
    const pen=(d.sketches[p.index]||[]).filter(s=>!s.sample).map(s=>{
      const ratio=(s.aspect||p.w/p.h)*p.h/p.w;
      if(Math.abs(ratio-1)<.0001)return s;
      const sx=Math.min(1,ratio),sy=Math.min(1,1/ratio);
      const points=s.points.map(([x,y,f])=>[.5+(x-.5)*sx,.5+(y-.5)*sy,f]);
      return {...s,points,source:s};
    });
    return p.illustrations?p.illustrations.concat(pen):pen;
  }
  function drawContent(c,p,d){
    for(const l of p.lines)textLine(c,l);
    for(const s of drawings(p,d))stroke(c,p,s);
  }
  // Reuse the paper while keys are repeating. The full ink/pulp shader
  // runs on idle, and always runs for images and PDF pages.
  const blank=document.createElement('canvas');
  let cacheKey='';
  function preview(canvas,p,d,res){
    const key=JSON.stringify([p.index,d.options,res]);
    if(cacheKey!==key){
      render(blank,{...p,lines:[],illustrations:[]},{options:d.options,sketches:[]},res);
      cacheKey=key;
    }
    if(canvas.width!==blank.width||canvas.height!==blank.height){
      canvas.width=blank.width;canvas.height=blank.height;
    }
    const c=canvas.getContext('2d',{alpha:false});
    c.save();c.drawImage(blank,0,0);
    c.scale(canvas.width/p.w,canvas.height/p.h);
    c.globalCompositeOperation='multiply';drawContent(c,p,d);c.restore();
  }
  // The camera needs ink coverage before the paper is lit. The flat
  // renderer keeps its original transparent plate for the paper shader.
  function plate(p,d,res,bleed=0,develop=null){
    const width=Math.round(p.w*res),height=Math.round(p.h*res);
    const w=width+2*bleed,h=height+2*bleed;
    if(Math.max(w,h)>9500||w*h>36000000)throw Error('Choose a lower resolution for this sheet.');
    if(master.width!==w)master.width=w;
    if(master.height!==h)master.height=h;
    const c=master.getContext('2d',{willReadFrequently:true});
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,w,h);
    c.setTransform(width/p.w,0,0,height/p.h,bleed,bleed);
    if(!develop){
      rules(c,p,d.options,0);drawContent(c,p,d);
    }else{
      // Extend only the guides into the area outside the original crop.
      c.save();c.beginPath();c.rect(0,0,p.w,p.h);c.clip();
      for(const l of p.lines)textLine(c,l);
      c.restore();
      develop(c,p,res,bleed);
      c.save();c.beginPath();c.rect(0,0,p.w,p.h);c.clip();
      for(const s of drawings(p,d))stroke(c,p,s);
      c.restore();
      c.save();c.globalCompositeOperation='destination-over';
      rules(c,p,d.options,bleed/res+1);
      c.setTransform(1,0,0,1,0,0);c.fillStyle='white';c.fillRect(0,0,w,h);
      c.restore();
    }
    return master;
  }
  function render(canvas,p,d,res){
    plate(p,d,res);
    canvas.width=master.width;canvas.height=master.height;
    return Paper.finish(master,canvas.getContext('2d',{alpha:false}),p,d.options,p.index);
  }
  return {layout,render,plate,preview,drawings,stroke,xAt,hit,closest,mm,formats,sizeOf,colorOf,setSize,setColor,graphemes};
})();
