const Journal=(()=>{
  const inks=['#193d86','#22242b','#ac4038','#226450','#754c96'];
  const papers=['#fffefd','#fcf8ed','#f6e9cf','#edf4fa','#f7eeef'];
  const defaults={format:'A4',landscape:false,margin:20,size:21,line:1.55,tracking:0,
    ink:inks[0],pattern:'ruled',tint:papers[1],grain:66,light:53,hand:'Everyday',seed:null};
  const blank=(title='Untitled')=>({version:2,title,options:{...defaults},text:'',styles:[],sketches:[]});
  function sample(){
    const doc=blank('Sunday by the sea');
    const lines=['Sunday by the sea','','We caught the first train to the coast.',
      'By nine, we had the whole beach to','ourselves. Even the gulls slept in.','',
      'Little plans','      Coffee on the pier','      Collect sea glass','      Write to Amma','      Stay for sunset','','',
      'I want to remember the sound of the','water under the old wooden boards.','','Next time, bring the good camera.'];
    doc.text=lines.join('\n');doc.styles=Array(doc.text.length).fill(0);
    const format=(str,code)=>{const i=doc.text.indexOf(str);doc.styles.fill(code,i,i+str.length)};
    format(lines[0],4*35);format('Little plans',4*26);
    format('first train',1);format('the good camera',1);
    const a=doc.sketches[0]=[],rand=Paper.random(234973),blue=doc.options.ink;
    let group='title';
    function path(pts,w=1.16,color=blue){
      const p=[],phase=rand()*5;
      for(let i=1;i<pts.length;i++){
        const [x,y]=pts[i-1],[u,v]=pts[i],n=Math.max(2,Math.ceil(Math.hypot(x-u,y-v)/3));
        for(let j=0;j<n;j++){
          const f=j/n,s=p.length,wig=.19*Math.sin(phase+s*.77)+.18*(rand()-.5);
          p.push([(x+f*(u-x)+wig)/595.276,(y+f*(v-y)+wig+.2*Math.cos(s*.4))/841.89,
            .49+.15*Math.sin(phase+s*.46)+.09*rand()]);
        }
      }
      p.push([pts.at(-1)[0]/595.276,pts.at(-1)[1]/841.89,.19]);
      p[0][2]=.28;
      a.push({color,width:w,points:p,sample:group});
    }
    const stroke=(...args)=>path(...args);
    function curve(x,y,a,b,c,d,e,f,w=1.1){
      const p=[];
      for(let j=0;j<=24;j++){
        const t=j/24,q=1-t;
        p.push([x*q**3+3*a*q*q*t+3*c*q*t*t+e*t**3,y*q**3+3*b*q*q*t+3*d*q*t*t+f*t**3]);
      }
      stroke(p,w);
    }
    function arc(x,y,r,a=0,b=Math.PI*2,w=1.13){
      path(Array.from({length:36},(_,i)=>{
        const t=a+(b-a)*i/35;
        return [x+r*Math.cos(t)+.5*Math.sin(4*t),y+(r+.55)*Math.sin(t)];
      }),w);
    }
    // Real editor strokes. The eraser can remove any of these marks.
    curve(69,90,138,83,258,84,353,88,1.43);
    curve(84,94,132,89,184,88,222,89,1.05);
    // A quick sun in the margin.
    group='sun';
    arc(472,75,17.9,-.9,5.55,1.4);
    for(let i=0;i<13;i++){
      const t=i*6.283/13+.05*rand(),r=24+rand()*2,R=r+7+rand()*8;
      path([[472+r*Math.cos(t),75+r*Math.sin(t)],[472+R*Math.cos(t+.065),75+R*Math.sin(t+.065)]],1.32);
    }
    group='plans';
    curve(71,282,102,279,152,280,206,281,1.04);
    for(let i=0;i<4;i++){
      group='box'+i;
      const y=294+i*32.55,x=74+rand()*1.1;
      path([[x+1,y+1],[x+15,y],[x+14,y+14],[x,y+14],[x+.8,y-1]],1.06);
      if(i<2)path([[x+2,y+6],[x+7,y+12],[x+12,y+4],[x+21,y-5]],1.72);
    }
    // Sailboat study, with reflected rigging, wavelets and cross-hatching.
    group='boat';
    const ox=329,oy=226;
    const L=(p,w)=>path(p.map(([x,y])=>[ox+x,oy+y]),w);
    const C=(x,y,a,b,c,d,e,f,w)=>curve(ox+x,oy+y,ox+a,oy+b,ox+c,oy+d,ox+e,oy+f,w);
    const gull=(x,y,s)=>{
      C(x-13*s,y-4*s,x-9*s,y-7*s,x-3*s,y-5*s,x,y,1.22);
      C(x,y,x+3*s,y-7*s,x+8*s,y-8*s,x+14*s,y-9*s,1.22);
    };
    gull(46,55,1);gull(67,33,.73);gull(36,29,.6);
    L([[107,23],[108,63],[110,97],[110,144]],1.48);
    L([[106,26],[98,25],[86,28],[79,24],[88,31],[79,37],[90,36],[98,33],[107,34]],1.14);
    for(let j=0;j<5;j++)L([[92+3*j,28],[89+3*j,33]],.68);
    C(104,39,95,68,72,105,42,129,1.39);
    C(42,129,61,123,83,123,105,127,1.22);
    L([[104,39],[102,64],[104,91],[105,128]],1.36);
    C(100,53,96,81,75,111,54,124,.75);
    C(101,115,97,117,90,119,71,121,.77);
    for(let i=0;i<9;i++)L([[101-i*1.53,102+i*2.24],[103-i*.64,115+i*1.12]],.68);
    C(112,45,135,72,154,92,159,125,1.32);
    C(113,48,119,77,116,105,114,130,1.25);
    C(114,130,129,124,143,123,159,125,1.24);
    C(119,64,130,84,141,103,141,120,.75);
    for(let i=0;i<8;i++)L([[139+i*2,120-i*.2],[146+i*1.52,110+i*1.56]],.7);
    L([[112,42],[174,135]],.69);
    L([[105,44],[35,139]],.68);
    L([[31,137],[64,141],[99,142],[131,139],[182,133],[169,149],[156,157],[74,160],[51,156],[31,137]],1.51);
    C(37,142,69,152,143,147,175,139,.81);
    L([[62,140],[67,133],[91,134],[95,141]],1.12);
    L([[121,140],[125,134],[142,134],[149,138]],.91);
    for(let j=0;j<28;j++){
      const x=49+j*4.08,y=149-((x-97)**2)*.0012;
      L([[x+6,y],[x-1,y+7+rand()*3]],.56+rand()*.38);
    }
    for(const x of [69,85,104,123,140])arc(ox+x,oy+151,1.8,0,6.5,.73);
    C(4,156,18,151,32,160,58,157,.91);
    C(153,155,171,151,178,158,209,152,.96);
    for(let i=0;i<39;i++){
      const y=159+rand()**1.6*40,x=15+rand()*(157-(y-160)*1.2)+(y-159)*.54;
      const width=5+rand()*21;
      C(x,y,x+width*.24,y+rand()*3-1,x+width*.45,y-rand()*3,x+width,y-.32,.52+rand()*.58);
    }
    for(let j=0;j<10;j++){
      const y=161+j*2.7,x=106+rand()*5;
      L([[x-6,y],[x+4,y+.5],[x+9,y-.4]],.89);
    }
    // A small hand drawn heart at the end of the page.
    group='heart';
    curve(82,693,58,676,68,664,82,676,1.53);
    curve(82,676,96,657,108,674,82,693,1.53);
    return doc;
  }
  // Keep the example marks beside their paragraphs while trying page settings.
  // Custom pen strokes always stay attached to their physical sheet.
  const sampleLines=sample().text.split('\n');
  function arrange(doc,pages){
    const groups=doc.sketches[0]||[];
    if(!groups.some(s=>s.sample))return;
    const all=pages.flatMap(p=>p.lines);
    const marks=new Map();
    function set(name,l,x,y,originX,originY,sx=1,sy=sx){
      if(l&&sx>.08&&sy>.08)marks.set(name,{p:pages[l.page],x,y,originX,originY,sx,sy});
    }
    function anchor(i){
      const pos=doc.text.indexOf(sampleLines[i]);
      return pos<0?null:all.find(l=>l.start<=pos&&l.end>pos);
    }
    const t=anchor(0),h=anchor(6);
    if(t){
      const p=pages[t.page],space=p.max-t.width;
      set('title',t,t.x,t.y,69.7,78.55,Math.min(p.max,t.width*1.14)/284,Math.min(1,p.step/30));
      if(space>52){
        const k=Math.min(1,space/117,t.y/42,p.step/30);
        set('sun',t,t.x+t.width+space*.70,t.y-3,472,75,k);
      }
    }
    if(h){
      set('plans',h,h.x,h.y,69.7,274,Math.min(pages[h.page].max,h.width*1.15)/135,Math.min(1,pages[h.page].step/30));
      const rows=[7,8,9,10].map(anchor);
      rows.forEach((l,i)=>{
        if(!l)return;
        const k=Math.min((Layout.xAt(l,l.start+6)-l.x)/26,l.tall/21,pages[l.page].step/28,1.4);
        set('box'+i,l,l.x,l.y,69.7,306.4+i*32.55,k);
      });
      const p=pages[h.page],right=p.w-p.margin;
      const beside=p.lines.filter(l=>l.y>=h.y&&l.y<=h.y+p.step*5);
      const space=right-Math.max(...beside.map(l=>l.x+l.width))-14;
      const y=h.y-p.step*.78;
      const k=Math.min(1.1,space/209,(p.h-y-15)/181,p.step/32.55);
      if(k>.23)set('boat',h,right-209*k,y,329,249,k);
    }
    const last=anchor(16);
    if(last){
      const p=pages[last.page],y=last.y+Math.min(p.step*2.5,90);
      if(y<p.h-20)set('heart',last,last.x+12,y,82,680);
    }
    for(const p of pages)p.illustrations=[];
    for(const s of groups){
      if(!s.sample)continue;
      const m=marks.get(s.sample);
      if(!m)continue;
      const points=s.points.map(([x,y,f])=>[
        (m.x+(x*595.276-m.originX)*m.sx)/m.p.w,
        (m.y+(y*841.89-m.originY)*m.sy)/m.p.h,f
      ]);
      m.p.illustrations.push({...s,points,source:s,width:s.width*Math.min(1.1,Math.max(.52,m.sx))});
    }
  }
  return {blank,sample,inks,papers,arrange};
})();
