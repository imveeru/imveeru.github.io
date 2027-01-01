'use strict';
const $=id=>document.getElementById(id),on=(id,fn)=>$(id).addEventListener('click',fn);
const qa=(s,root=document)=>[...root.querySelectorAll(s)];
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const pressed=(el,b)=>el.setAttribute('aria-pressed',String(!!b));
const ico=Icons.svg;
const edit=$('editor'),desk=$('scroll'),stack=$('stack'),pop=$('popover'),dialog=$('sheet');
const storage='tratto.studio.2';
let doc=Journal.sample(),face='Everyday',tool='type',penColor=doc.options.ink,penWidth=1.5;
let pages=[],lines=[],views=[],active=0,ready=false,zoom='auto',scale=1,thumbnailDirty=true;
let pointer=null,affinity=null,desiredX=null,typing=null;
let past=[],future=[],before=null,lastGroup=null,saving,toastTimer,redraw=0,renderQueue=0;
let fontNumber=0,currentFace=null,loadedKey='',fontWorker=null;
let unsafeSave=false,exportController=null;
const mobile=()=>matchMedia('(max-width:940px)').matches;
function toast(msg){
  clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,2850);
}
function project(data){
  if(data?.version!==2||typeof data.title!=='string'||typeof data.text!=='string'||!Array.isArray(data.styles)||
    !Array.isArray(data.sketches)||data.styles.length!==data.text.length||data.text.length>500000)throw Error('Choose a Tratto v2 document.');
  const o=data.options;
  const color=s=>/^#[a-f0-9]{6}$/i.test(s);
  const ok=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
  if(!o||!Object.hasOwn(Layout.formats,o.format)||!['Everyday','Print'].includes(o.hand)||
     !['plain','ruled','grid','dots'].includes(o.pattern)||typeof o.landscape!=='boolean'||
     !color(o.ink)||!color(o.tint)||!ok(o.size,8,60)||!ok(o.line,1.1,2.4)||!ok(o.tracking,-.5,4)||
     !ok(o.margin,8,32)||!ok(o.grain,0,100)||!ok(o.light,0,100)||
     (o.seed!==null&&(!Number.isInteger(o.seed)||!ok(o.seed,0,4294967295))))throw Error('Invalid page settings.');
  if(!data.styles.every(c=>Number.isInteger(c)&&ok(c,0,8589935103)&&Layout.sizeOf(c,8)<=60&&Layout.sizeOf(c,8)>=8))
    throw Error('Invalid text styles.');
  for(const pg of data.sketches){
    if(!Array.isArray(pg))throw Error('Invalid drawing page.');
    for(const s of pg){
      if(!color(s.color)||!ok(s.width,.1,12)||!Array.isArray(s.points)||s.source!==undefined||
        (s.aspect!==undefined&&!ok(s.aspect,.3,3))||
        !s.points.every(q=>Array.isArray(q)&&ok(q[0],0,1)&&ok(q[1],0,1)&&ok(q[2],0,1)))throw Error('Invalid pen strokes.');
    }
  }
  return data;
}
try{const saved=localStorage.getItem(storage);if(saved)doc=project(JSON.parse(saved))}catch(e){}
function save(){
  clearTimeout(saving);
  try{
    localStorage.setItem(storage,JSON.stringify(doc));unsafeSave=false;
    $('status').title='Saved on this device';$('status').innerHTML=ico('cloud');
  }catch(e){
    if(!unsafeSave)toast('Local storage unavailable. Save a project from the document menu.');
    unsafeSave=true;$('status').title='Use Save project to keep changes';$('status').textContent='!';
  }
  $('status').setAttribute('aria-label',$('status').title);
}
addEventListener('pagehide',()=>{if(ready)save()});
function selection(){
  const a=edit.selectionStart,b=edit.selectionEnd,back=edit.selectionDirection==='backward';
  return {a,b,focus:back?a:b,anchor:back?b:a};
}
function snapshot(sel=selection()){
  // Every edit replaces the changed arrays. Unchanged strokes stay shared.
  return {doc:{...doc,options:{...doc.options}},sel,penColor};
}
function record(group='',sel){
  const t=performance.now();
  if(!group||lastGroup?.name!==group||t-lastGroup.time>780){
    past.push(snapshot(sel));if(past.length>80)past.shift();
  }
  lastGroup=group?{name:group,time:t}:null;future=[];syncHistory();
}
function syncHistory(){
  $('undo').disabled=!past.length;$('redo').disabled=!future.length;
}
function restore(from,to){
  if(!from.length)return;
  to.push(snapshot());const state=from.pop();
  doc=state.doc;penColor=state.penColor;lastGroup=null;typing=null;
  edit.value=doc.text;setSelection(state.sel.anchor,state.sel.focus);
  syncHistory();changed(true);loadHand();
}
function changed(follow=false){
  clearTimeout(saving);saving=setTimeout(save,430);
  sync();requestLayout(follow);
}
function replaceDocument(next){
  record();doc=next;penColor=doc.options.ink;typing=null;active=0;
  edit.value=doc.text;setSelection(0);if(!mobile())focusText();zoom='auto';desk.scrollTop=desk.scrollLeft=0;
  mode('type');showTab(false);changed();loadHand();hideSide();
}
function makeWorker(){
  // The downloadable editor inlines the identical v11 decoder in a data block.
  const inline=$('modelSource');
  const source=inline?inline.textContent:'importScripts('+JSON.stringify(new URL('../decoder.js',document.baseURI).href)+');';
  const handler='\nself.onmessage=({data:d})=>{const f=Tratto.font(Tratto.style(d.hand,d.seed),"Tratto Page "+d.seed,false,true);postMessage(f)}';
  const url=URL.createObjectURL(new Blob([source,handler],{type:'text/javascript'}));
  const worker=new Worker(url);URL.revokeObjectURL(url);return worker;
}
async function loadHand(){
  const {hand,seed}=doc.options,key=hand+':'+seed,ticket=++fontNumber;
  fontWorker?.terminate();fontWorker=null;
  const wait=seed!==null&&key!==loadedKey;
  $('shuffle').classList.toggle('busy',wait);$('shuffle').disabled=wait;$('export').disabled=wait;
  if(key===loadedKey)return;
  try{
    let next=null;
    if(seed!==null){
      const bytes=await new Promise((resolve,reject)=>{
        const worker=fontWorker=makeWorker();
        worker.onmessage=e=>resolve(e.data);
        worker.onerror=e=>{e.preventDefault();reject(Error('Cannot load the handwriting model.'))};
        worker.postMessage({hand,seed});
      });
      if(ticket!==fontNumber)return;
      next=await new FontFace('Personal'+ticket,bytes).load();
      document.fonts.add(next);
    }else await document.fonts.load('24px '+hand);
    if(ticket!==fontNumber)return;
    if(currentFace)document.fonts.delete(currentFace);
    currentFace=next;face=next?.family||hand;loadedKey=key;
  }catch(e){
    if(ticket!==fontNumber)return;
    doc.options.seed=null;face=hand;loadedKey=hand+':null';
    toast('Could not load this hand. Using '+hand+'.');
  }finally{
    if(ticket===fontNumber){
      fontWorker?.terminate();fontWorker=null;
      $('shuffle').classList.remove('busy');$('shuffle').disabled=false;$('export').disabled=false;
      $('handName').style.fontFamily=face;sync();
      if(ready)requestLayout();
    }
  }
}
function zoomFactor(){
  if(typeof zoom==='number')return zoom/75;
  const p=pages[0],pad=innerWidth<=780?32:innerWidth<=1120?110:150;
  const wide=(desk.clientWidth-pad)/p.w;
  if(zoom==='fit')return Math.max(.18,Math.min(wide,(desk.clientHeight-92)/p.h));
  return Math.max(.18,zoom==='wide'?wide:Math.min(wide,1.21));
}
let autoFollow=false;
function requestLayout(follow=false){
  autoFollow=autoFollow||follow;
  if(redraw||!ready)return;
  redraw=requestAnimationFrame(()=>{
    redraw=0;reflow();if(autoFollow)ensureCaret();autoFollow=false;
  });
}
function makeView(){
  const el=document.createElement('div');el.className='page';
  el.innerHTML='<canvas class="surface"></canvas><canvas class="overlay"></canvas><span class="cursor" hidden></span>';
  const [canvas,overlay,caret]=el.children;
  overlay.width=overlay.height=canvas.width=canvas.height=1;
  el.addEventListener('pointerdown',beginPointer);
  el.addEventListener('pointermove',movePointer);
  el.addEventListener('pointerup',endPointer);
  el.addEventListener('pointercancel',endPointer);
  el.addEventListener('lostpointercapture',endPointer);
  el.addEventListener('contextmenu',e=>e.preventDefault());
  return {el,canvas,overlay,caret};
}
const addSheet=document.createElement('button');addSheet.className='addSheet';addSheet.innerHTML=ico('plus')+'Add page';
addSheet.onclick=addPage;
function reflow(){
  pages=Layout.layout(doc,face);lines=pages.flatMap(p=>p.lines);
  active=clamp(active,0,pages.length-1);scale=zoomFactor();
  $('zoom').textContent=Math.round(scale*75)+'%';
  document.documentElement.style.setProperty('--sheetW',Math.round(pages[0].w*scale)+'px');
  while(views.length>pages.length)views.pop().el.remove();
  if(!addSheet.parentElement)stack.append(addSheet);
  for(const p of pages){
    let v=views[p.index];
    if(!v){
      v=views[p.index]=makeView();
      stack.insertBefore(v.el,addSheet);
    }
    v.el.dataset.page=p.index;v.el.setAttribute('aria-label','Sheet '+(p.index+1));
    v.el.style.width=p.w*scale+'px';v.el.style.height=p.h*scale+'px';
    v.el.style.background=doc.options.tint;
    const res=Math.min(3.45,Math.max(1.35,scale*Math.max(1.6,devicePixelRatio)));
    v.res=res;
    v.next=JSON.stringify([doc.options,face,p.index,res,p.illustrations?.length,p.lines.map(l=>[l.y,l.runs.map(r=>[r.value,r.code])])]);
    if(v.key!==v.next||v.art!==doc.sketches[p.index]){v.dirty=true;thumbnailDirty=true}

  }
  updatePageInfo();paint();selectionPaint();
  if(!$('pages').hidden&&!settling)renderThumbs();
}
let settling=0;
function editingText(){
  clearTimeout(settling);
  settling=setTimeout(()=>{
    settling=0;
    for(const v of views)if(v.preview)v.dirty=true;
    laterPaint();
    if(!$('pages').hidden)renderThumbs();
  },210);
}
function paint(){
  const box=desk.getBoundingClientRect();
  let painted=0;
  for(const p of pages){
    const v=views[p.index],b=v.el.getBoundingClientRect();
    if(b.bottom<box.top-120||b.top>box.bottom+120){
      if((b.bottom<box.top-1600||b.top>box.bottom+1600)&&v.canvas.width>1){
        v.canvas.width=v.canvas.height=1;v.overlay.width=v.overlay.height=1;v.dirty=true;
      }
      continue;
    }
    if(v.dirty){
      if(painted>=2){laterPaint();break}
      v.preview=!!settling;
      if(v.preview)Layout.preview(v.canvas,p,doc,v.res);
      else v.el.dataset.shader=Layout.render(v.canvas,p,doc,v.res);
      v.key=v.next;v.art=doc.sketches[p.index];v.dirty=false;painted++;
    }
    const w=Math.ceil(p.w*scale*1.5),h=Math.ceil(p.h*scale*1.5);
    if(v.overlay.width!==w||v.overlay.height!==h){v.overlay.width=w;v.overlay.height=h}
  }
}
function laterPaint(){
  if(!renderQueue)renderQueue=requestAnimationFrame(()=>{renderQueue=0;paint();selectionPaint()});
}
function updatePageInfo(){
  $('num').textContent=pages.length;
  $('pageCount').textContent=(active+1)+' / '+pages.length;
  for(const b of qa('.preview',$('thumbs')))b.setAttribute('aria-current',String(+b.dataset.idx===active));
}
function renderThumbs(){
  if(!thumbnailDirty)return;
  thumbnailDirty=false;
  const root=$('thumbs');root.replaceChildren();
  for(const p of pages){
    const i=p.index,box=document.createElement('div');box.className='thumb';
    box.innerHTML='<button class="preview" data-idx="'+i+'" aria-current="'+(i===active)+'"><canvas></canvas>Page '+(i+1)+'</button><button class="remove iconBtn" title="Delete this page" aria-label="Delete page '+(i+1)+'">'+ico('trash')+'</button>';
    root.append(box);
    const cv=box.querySelector('canvas');cv.width=220;cv.height=Math.round(220*p.h/p.w);
    if(views[i].dirty)Layout.render(cv,p,doc,220/p.w);
    else cv.getContext('2d').drawImage(views[i].canvas,0,0,cv.width,cv.height);
    box.firstChild.onclick=()=>goPage(i);box.lastChild.onclick=()=>deletePage(i);
  }
}
function makeWritable(index){
  // Text may have reflowed away from a sheet that still has a drawing.
  if(pages[index].lines.length)return;
  const n=index-lines.at(-1).page;
  record();changeRange(doc.text.length,doc.text.length,'\f'.repeat(n),0,false);
  edit.value=doc.text;setSelection(doc.text.length);changed();reflow();
}
function goPage(n){
  active=clamp(n,0,pages.length-1);updatePageInfo();hideSide();
  desk.scrollTop=Math.max(0,views[active].el.offsetTop-28);
  if(tool==='type')makeWritable(active);
  setSelection(pages[active].start);paint();selectionPaint();
}
desk.addEventListener('scroll',()=>{
  if(!ready||!pages.length)return;
  const mid=desk.scrollTop+desk.clientHeight*.45;
  let best=0;
  views.forEach((v,i)=>{if(v.el.offsetTop<=mid)best=i});
  if(best!==active){active=best;updatePageInfo()}
  laterPaint();
},{passive:true});
let resizeTimer;
new ResizeObserver(()=>{
  clearTimeout(resizeTimer);
  resizeTimer=setTimeout(()=>{if(!mobile())hideSide();requestLayout()},50);
}).observe(desk);
function zoomTo(value){
  if(!ready)return;
  const first=views[active].el;
  const y=(desk.scrollTop-first.offsetTop)/scale;
  const x=(desk.scrollLeft+desk.clientWidth/2-first.offsetLeft)/scale;
  zoom=value;reflow();desk.scrollTop=first.offsetTop+y*scale;
  desk.scrollLeft=first.offsetLeft+x*scale-desk.clientWidth/2;
}
function changeZoom(delta){
  zoomTo(clamp(Math.round((scale*75+delta)/5)*5,25,230));
}
function setSelection(anchor,focus=anchor,line=null){
  edit.setSelectionRange(Math.min(anchor,focus),Math.max(anchor,focus),focus<anchor?'backward':'forward');
  affinity=line;desiredX=null;typing=null;syncSelection();
}
function currentLine(i=selection().focus){
  if(affinity!=null){
    const l=lines.find(l=>l.start===affinity&&i>=l.start&&i<=l.end);
    if(l)return l;
  }
  return lines.find(l=>i<=l.end&&(l.hard||i<l.end))||lines.at(-1);
}
function focusText(){edit.focus({preventScroll:true})}
function ensureCaret(){
  if(!ready||!lines.length)return;
  const l=currentLine(),b=views[l.page].el.getBoundingClientRect(),box=desk.getBoundingClientRect();
  const x=b.left+Layout.xAt(l,selection().focus)*scale,y=b.top+l.y*scale;
  const safeBottom=Math.min(box.bottom,window.visualViewport?.height||innerHeight)-65;
  if(y>safeBottom)desk.scrollTop+=y-safeBottom+18;
  if(y-l.tall*scale<box.top+12)desk.scrollTop+=y-l.tall*scale-box.top-30;
  if(x<box.left+12)desk.scrollLeft+=x-box.left-33;
  else if(x>box.right-18)desk.scrollLeft+=x-box.right+38;
}
function selectionPaint(){
  if(!ready||!pages.length)return;
  const sel=selection(),cur=currentLine(sel.focus);
  const show=document.activeElement===edit&&tool==='type'&&sel.a===sel.b;
  for(const p of pages){
    const v=views[p.index];
    v.caret.hidden=!(show&&cur?.page===p.index);
    if(v.overlay.width<=1)continue;
    const c=v.overlay.getContext('2d');
    c.setTransform(v.overlay.width/p.w,0,0,v.overlay.height/p.h,0,0);
    c.clearRect(0,0,p.w,p.h);
    if(tool==='type'&&sel.a!==sel.b){
      c.fillStyle='rgba(53,121,224,.23)';
      for(const l of p.lines){
        if(sel.b<=l.start||sel.a>l.end)continue;
        const left=Layout.xAt(l,sel.a),right=Layout.xAt(l,sel.b);
        c.fillRect(left,l.y-l.tall*.88,Math.max(0,right-left)+(sel.b>l.end&&l.hard?7:0),l.tall*1.18);
      }
    }
    if(!v.caret.hidden){
      const n=Layout.sizeOf(currentCode(),doc.options.size),x=Layout.xAt(cur,sel.focus);
      Object.assign(v.caret.style,{left:x*scale+'px',top:(cur.y-n*.82)*scale+'px',height:n*scale*1.03+'px'});
      const b=v.el.getBoundingClientRect();
      edit.style.left=clamp(b.left+x*scale,1,innerWidth-3)+'px';
      edit.style.top=clamp(b.top+cur.y*scale,1,innerHeight-3)+'px';
    }
    if(pointer?.stroke&&pointer.index===p.index)Layout.stroke(c,p,pointer.stroke);
  }
}
function currentCode(){
  const {a,b}=selection();
  if(a===b&&typing?.pos===a)return typing.code;
  const idx=a===b&&a&&doc.text[a-1]!=='\n'&&doc.text[a-1]!=='\f'?a-1:a;
  return doc.styles[idx]||0;
}
function syncSelection(){
  const sel=selection(),code=currentCode();
  for(const [id,bit] of [['under',1],['strike',2]]){
    const enabled=sel.a===sel.b?code&bit:doc.styles.slice(sel.a,sel.b).every(c=>c&bit);
    pressed($(id),enabled);
  }
  if(document.activeElement!==$('size'))$('size').value=sel.a!==sel.b?Layout.sizeOf(code,doc.options.size):doc.options.size;
  const color=tool!=='type'?penColor:sel.a===sel.b?doc.options.ink:Layout.colorOf(code,doc.options.ink);
  for(const b of qa('#colors button'))pressed(b,b.dataset.ink===color);
  $('pickInk').style.color=Journal.inks.includes(color)?'':color;
}
function changeRange(a,b,value,code,clearExample=true){
  const full=a===0&&b===doc.text.length&&b>0;
  if(full&&clearExample)doc.sketches=doc.sketches.map(group=>group.filter(s=>!s.sample));
  doc.text=doc.text.slice(0,a)+value+doc.text.slice(b);
  doc.styles=doc.styles.slice(0,a).concat(Array(value.length).fill(full?0:code),doc.styles.slice(b));
}
function insertBreak(){
  if(!ready)return;
  const {a,b}=selection();record();
  const l=currentLine(a);
  const art=doc.sketches.slice();
  while(art.length<=l.page)art.push([]);
  art.splice(l.page+1,0,[]);doc.sketches=art;
  changeRange(a,b,'\f',0,false);edit.value=doc.text;setSelection(a+1);
  hideSide();mode('type');focusText();changed(true);
}
function addPage(){
  if(!ready)return;
  record();const n=pages.length;
  const tail=Math.max(1,n-lines.at(-1).page);
  changeRange(doc.text.length,doc.text.length,'\f'.repeat(tail),0,false);
  edit.value=doc.text;setSelection(doc.text.length);
  hideSide();mode('type');changed();reflow();goPage(n);focusText();
}
function deletePage(i){
  confirmBox('Delete page '+(i+1)+'?','Text and pen strokes on this page will be removed. You can undo this change.','Delete page',()=>{
    record();
    const p=pages[i],after=pages[i+1];
    let start=p.start,end=after?after.start:doc.text.length;
    if(!after&&p.lines.length&&start>0&&/[\n\f]/.test(doc.text[start-1]))start--;
    changeRange(start,end,'',0,false);
    doc.sketches=doc.sketches.filter((_,j)=>i!==j);
    edit.value=doc.text;setSelection(Math.min(start,doc.text.length));changed();reflow();goPage(Math.min(i,pages.length-1));
  });
}
function setStyle(fn){
  const {a,b}=selection();if(a===b)return;
  record();const arr=doc.styles.slice();
  for(let i=a;i<b;i++)arr[i]=fn(arr[i]);doc.styles=arr;changed();
}
function decorate(bit){
  mode('type');const {a,b}=selection();
  if(a===b){typing={pos:a,code:currentCode()+(currentCode()&bit?-bit:bit)};syncSelection()}
  else{
    const isOn=doc.styles.slice(a,b).every(n=>n&bit);
    setStyle(code=>isOn?code-bit:(code&bit?code:code+bit));
  }
  if(!mobile())focusText();selectionPaint();
}
function pointSize(value){
  const size=clamp(Math.round(Number(value)||doc.options.size),8,60);
  const {a,b}=selection();
  if(a!==b)setStyle(code=>Layout.setSize(code,size));
  else{
    record('point-size');
    const diff=size-doc.options.size;
    // Preserve the size difference between headings and ordinary notes.
    doc.styles=doc.styles.map(c=>Layout.sizeOf(c,0)?Layout.setSize(c,clamp(Layout.sizeOf(c,0)+diff,8,60)):c);
    doc.options.size=size;changed();
  }
  $('size').value=size;
}
edit.addEventListener('beforeinput',e=>{
  if(e.inputType==='historyUndo'||e.inputType==='historyRedo'){
    e.preventDefault();if(e.inputType==='historyUndo')restore(past,future);else restore(future,past);return;
  }
  before={...selection(),code:currentCode(),type:e.inputType};
});
edit.addEventListener('input',e=>{
  editingText();
  const old=doc.text,value=edit.value;let a=0,b=old.length,j=value.length;
  if(before&&old.slice(0,before.a)===value.slice(0,before.a)&&value.endsWith(old.slice(before.b))&&j-before.a>=b-before.b){
    a=before.a;j-=b-before.b;b=before.b;
  }else{
    while(a<Math.min(old.length,value.length)&&old[a]===value[a])a++;
    while(b>a&&j>a&&old[b-1]===value[j-1]){b--;j--}
  }
  const insert=value.slice(a,j);
  const code=before?.code??(doc.styles[Math.max(0,a-1)]||0);
  record(e.inputType==='insertText'?'type':e.inputType?.startsWith('delete')?'delete':'',before||{anchor:a,focus:b});
  changeRange(a,b,insert,code);
  if(edit.value!==doc.text)edit.value=doc.text;
  affinity=null;desiredX=null;before=null;
  typing=typing?{pos:edit.selectionStart,code}:null;
  changed(true);
});
function selectionChanged(){
  if(!ready||document.activeElement!==edit)return;
  if(typing&&typing.pos!==edit.selectionStart)typing=null;
  syncSelection();selectionPaint();
}
edit.addEventListener('focus',selectionChanged);
edit.addEventListener('blur',()=>selectionPaint());
edit.addEventListener('select',selectionChanged);
document.addEventListener('selectionchange',selectionChanged);
edit.addEventListener('keyup',e=>{if(!e.isComposing){selectionChanged();ensureCaret()}});
edit.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Tab'&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
    e.preventDefault();const {a,b}=selection();
    record();changeRange(a,b,'    ',currentCode());edit.value=doc.text;setSelection(a+4);changed(true);return;
  }
  const key=e.key,sel=selection(),l=currentLine(sel.focus);
  if((e.ctrlKey||e.metaKey)&&key==='Enter'){e.preventDefault();insertBreak();return}
  if(!l||e.ctrlKey||e.metaKey||e.altKey)return;
  if(['ArrowDown','ArrowUp','End','Home','PageDown','PageUp'].includes(key)){
    e.preventDefault();
    let next=l,index,x=desiredX??Layout.xAt(l,sel.focus);
    if(key==='Home'||key==='End')index=key==='Home'?l.start:l.end;
    else{
      const n=key.startsWith('Page')?Math.max(1,Math.floor(desk.clientHeight/(scale*pages[0].step))-1):1;
      next=lines[clamp(lines.indexOf(l)+(key.endsWith('Down')?n:-n),0,lines.length-1)];
      index=Layout.hit(next,x,doc.text);
    }
    setSelection(e.shiftKey?sel.anchor:index,index,next.start);
    if(key!=='Home'&&key!=='End')desiredX=x;
    ensureCaret();selectionPaint();
  }else{affinity=null;desiredX=null}
});

function mode(next){
  tool=next;document.body.dataset.tool=tool;
  for(const b of qa('[data-tool]',$('tools')))pressed(b,b.dataset.tool===tool);
  $('penBar').hidden=tool!=='draw';
  if(tool!=='type')edit.blur();
  syncSelection();selectionPaint();
}
let tap={at:0,count:0};
function position(e,i){
  const b=views[i].el.getBoundingClientRect(),p=pages[i];
  return [clamp((e.clientX-b.left)/b.width,0,1)*p.w,clamp((e.clientY-b.top)/b.height,0,1)*p.h];
}
function beginPointer(e){
  if(pointer||e.button!==0||!ready)return;
  const index=+e.currentTarget.dataset.page,p=pages[index];
  e.currentTarget.setPointerCapture(e.pointerId);
  if(e.pointerType!=='touch'||tool!=='type')e.preventDefault();
  const [x,y]=position(e,index);
  pointer={id:e.pointerId,index,tool,x,y};
  if(tool==='type'){
    lastGroup=null;
    makeWritable(index);
    const line=Layout.closest(pages[index],y+doc.options.size*.28);
    const pos=Layout.hit(line,x,doc.text);
    const near=Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<5;
    tap={at:e.timeStamp,count:near&&e.timeStamp-tap.at<420?tap.count%3+1:1,x:e.clientX,y:e.clientY};
    let a=e.shiftKey?selection().anchor:pos,b=pos;
    if(tap.count===2&&!e.shiftKey){
      while(a>line.start&&!/\s/.test(doc.text[a-1]))a--;
      while(b<line.end&&!/\s/.test(doc.text[b]))b++;
    }
    if(tap.count===3&&!e.shiftKey){a=line.start;b=line.end}
    pointer.anchor=a;setSelection(a,b,line.start);focusText();selectionPaint();
  }else{
    if(tool==='draw')pointer.stroke={width:penWidth,color:penColor,aspect:p.w/p.h,points:[]};
    trace(e);selectionPaint();
  }
}
function erase(p,x,y){
  const group=Layout.drawings(p,doc);
  if(!group.length)return;
  const hit=group.filter(s=>{
    let u,v;
    for(const q of s.points){
      const a=q[0]*p.w,b=q[1]*p.h;
      u??=a;v??=b;
      const dx=a-u,dy=b-v;
      const k=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1),0,1);
      if(Math.hypot(x-u-k*dx,y-v-k*dy)<s.width*.6+7/scale)return true;
      u=a;v=b;
    }
    return false;
  });
  if(!hit.length)return;
  const removed=new Set(hit.map(s=>s.source||s));
  if(!pointer.erased){record();pointer.erased=true}
  doc.sketches=doc.sketches.map(a=>a.filter(s=>!removed.has(s)));
  if(p.illustrations)p.illustrations=p.illustrations.filter(s=>!removed.has(s.source));
  changed();
}
function trace(e){
  const {index,stroke}=pointer,p=pages[index],[x,y]=position(e,index);
  const dist=Math.hypot(x-pointer.x,y-pointer.y);
  if(stroke){
    if(dist<.25&&stroke.points.length)return;
    const pressure=e.pointerType==='pen'&&e.pressure?e.pressure:.53-.09*Math.min(dist/12,1);
    stroke.points.push([x/p.w,y/p.h,pressure]);
  }else{
    const n=Math.max(1,Math.ceil(dist*scale/5));
    for(let i=1;i<=n;i++)erase(p,pointer.x+(x-pointer.x)*i/n,pointer.y+(y-pointer.y)*i/n);
  }
  pointer.x=x;pointer.y=y;
}
function movePointer(e){
  if(pointer?.id!==e.pointerId)return;
  if(pointer.tool==='type'){
    if(e.pointerType==='touch')return;
    const box=desk.getBoundingClientRect();
    if(e.clientY<box.top+8)desk.scrollTop-=20;
    if(e.clientY>box.bottom-8)desk.scrollTop+=20;
    let i=pointer.index;
    while(i>0&&views[i].el.getBoundingClientRect().top>e.clientY)i--;
    while(i<pages.length-1&&views[i].el.getBoundingClientRect().bottom<e.clientY)i++;
    const [x,y]=position(e,i),l=Layout.closest(pages[i],y+doc.options.size*.28);
    if(l)setSelection(pointer.anchor,Layout.hit(l,x,doc.text),l.start);
  }else{
    const batch=e.getCoalescedEvents?.();
    for(const q of batch?.length?batch:[e])trace(q);
  }
  selectionPaint();
}
function endPointer(e){
  if(pointer?.id!==e.pointerId)return;
  const {index,stroke}=pointer;
  if(pointer.tool!=='type'&&e.type==='pointerup')trace(e);
  pointer=null;
  if(stroke?.points.length){
    record();const art=doc.sketches.slice();
    while(art.length<=index)art.push([]);
    art[index]=art[index].concat(stroke);doc.sketches=art;changed();
  }else selectionPaint();
}
function hideSide(){
  $('inspector').classList.remove('open');$('veil').hidden=true;
}
function showTab(list){
  $('styleTab').setAttribute('aria-selected',String(!list));$('pageTab').setAttribute('aria-selected',String(list));
  $('settings').hidden=list;$('pages').hidden=!list;
  if(mobile()){$('inspector').classList.add('open');$('veil').hidden=false}
  if(list){
    renderThumbs();const current=$('thumbs').querySelector('[aria-current=true]');
    if(current)current.scrollIntoView({block:'nearest'});
  }
}
function option(k,value,group=''){
  if(doc.options[k]===value)return;
  record(group);doc.options[k]=value;changed();
}
function hand(base,seed){
  record();doc.options.hand=base;doc.options.seed=seed;changed();loadHand();
}
function ink(c){
  if(tool!=='type'){penColor=c;mode('draw');return}
  const {a,b}=selection();
  if(a!==b)setStyle(code=>Layout.setColor(code,c));
  else{option('ink',c);penColor=c}
}
function colorButton(root,c,label,fn){
  const b=document.createElement('button');b.className='dot';b.style.setProperty('--c',c);b.dataset.ink=c;
  b.setAttribute('aria-label',label);b.title=label;b.onclick=()=>fn(c);root.append(b);
}
Journal.inks.forEach((c,i)=>colorButton($('colors'),c,['Blue','Black','Red','Green','Violet'][i]+' ink',ink));
Journal.papers.forEach((c,i)=>colorButton($('tints'),c,['White','Ivory','Wheat','Sky','Rose'][i]+' paper',v=>option('tint',v)));
for(const name of ['Plain','Ruled','Grid','Dots']){
  const b=document.createElement('button');b.dataset.pattern=name.toLowerCase();
  b.innerHTML='<span></span>'+name;b.onclick=()=>option('pattern',b.dataset.pattern);$('patterns').append(b);
}
const units={line:'',tracking:' pt',margin:' mm',grain:'%',light:'%',penWidth:' pt'};
function range(k,n){
  const b=$(k);b.value=n;b.style.setProperty('--pct',100*(n-b.min)/(b.max-b.min)+'%');
  $(k==='penWidth'?'penLabel':k+'Label').textContent=n+units[k];
}
function sync(){
  const o=doc.options;
  $('title').textContent=doc.title;
  $('handName').textContent=o.hand+(o.seed===null?'':' variation');
  $('hand').title=o.seed===null?o.hand:'Seed '+o.seed;
  $('sizeName').innerHTML=o.format+' <small>'+Layout.mm(o.format,o.landscape).join(' × ')+'</small>';
  pressed($('portrait'),!o.landscape);pressed($('landscape'),o.landscape);
  for(const k in units)range(k,k==='penWidth'?penWidth:o[k]);
  for(const b of qa('#patterns button'))pressed(b,b.dataset.pattern===o.pattern);
  $('patterns').style.setProperty('--paper',o.tint);
  for(const b of qa('#tints button'))pressed(b,b.dataset.ink===o.tint);
  syncSelection();syncHistory();
}
for(const k in units)$(k).oninput=e=>{
  if(k==='penWidth'){penWidth=+e.target.value;range(k,penWidth)}
  else option(k,+e.target.value,k);
};
for(const b of qa('#tools button'))b.onclick=()=>{mode(b.dataset.tool);if(tool==='type')focusText()};
on('undo',()=>restore(past,future));on('redo',()=>restore(future,past));
on('styleTab',()=>showTab(false));on('pageTab',()=>showTab(true));
on('openStyle',()=>showTab(false));on('pageCount',()=>showTab(true));
on('veil',hideSide);on('closeStyle',hideSide);
on('portrait',()=>option('landscape',false));on('landscape',()=>option('landscape',true));
on('add',addPage);on('addPanel',addPage);on('pageBreak',insertBreak);
on('under',()=>decorate(1));on('strike',()=>decorate(2));
on('larger',()=>pointSize(+$('size').value+1));on('smaller',()=>pointSize(+$('size').value-1));
$('size').onfocus=()=>$('size').select();
$('size').onchange=e=>pointSize(e.target.value);
$('size').onkeydown=e=>{
  if(e.key==='Enter')e.target.blur();
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();pointSize(+e.target.value+(e.key==='ArrowUp'?1:-1))}
};
on('shuffle',()=>hand(doc.options.hand,crypto.getRandomValues(new Uint32Array(1))[0]));
on('out',()=>changeZoom(-10));on('in',()=>changeZoom(10));
let opener;
function closeMenu(){pop.hidden=true;opener=null}
function menu(button,items){
  if(button===opener){closeMenu();return}
  opener=button;pop.replaceChildren();pop.hidden=false;
  for(const item of items){
    if(!item){pop.append(document.createElement('hr'));continue}
    if(item instanceof HTMLElement){pop.append(item);continue}
    const [label,fn,icon,tail,check]=item;
    const b=document.createElement('button');b.className='option';
    if(icon)b.innerHTML=ico(icon);
    b.append(label);
    const t=document.createElement('span');t.className='tail';t.textContent=tail||'';
    if(check)t.innerHTML+=ico('check');
    b.append(t);b.onclick=()=>{closeMenu();fn()};pop.append(b);
  }
  const r=button.getBoundingClientRect();
  pop.style.maxHeight=innerHeight-24+'px';pop.style.left='0';pop.style.top='0';
  const w=pop.offsetWidth,h=pop.offsetHeight;
  pop.style.left=clamp(r.left,10,innerWidth-w-10)+'px';
  pop.style.top=clamp(r.bottom+h+12>innerHeight?r.top-h-7:r.bottom+7,10,innerHeight-h-10)+'px';
  if(button.matches(':focus-visible'))pop.querySelector('button')?.focus();
}
document.addEventListener('pointerdown',e=>{if(!pop.contains(e.target)&&!opener?.contains(e.target))closeMenu()});
addEventListener('resize',closeMenu);
on('sizeBtn',()=>menu($('sizeBtn'),Object.keys(Layout.formats).map(s=>[
  s,()=>option('format',s),null,Layout.mm(s,doc.options.landscape).join(' × ')+' mm',s===doc.options.format
])));
on('hand',()=>menu($('hand'),['Everyday','Print'].map(s=>[
  s,()=>hand(s,null),null,null,s===doc.options.hand&&doc.options.seed===null
]).concat([null,['Generate variation',()=>$('shuffle').click(),'shuffle']])));
on('zoom',()=>menu($('zoom'),[['Fit page','fit'],['Fit width','wide'],['Automatic','auto'],['75%',75],['100%',100],['150%',150],['200%',200]].map(([s,z])=>[s,()=>zoomTo(z),null,null,zoom===z])));
on('pickInk',()=>{
  const root=document.createElement('div');root.className='tintList';
  for(const c of ['#494e59','#657993','#134bcb','#0a7792','#793843','#d93341','#da6631','#b88417','#1c8478','#537d23','#7f43c0','#ba3776']){
    colorButton(root,c,c,v=>{ink(v);closeMenu()});
  }
  menu($('pickInk'),[root]);
});
function modal(title,html){
  closeMenu();
  $('dialogBody').innerHTML='<div class="dialogTop"><h2 id="modalTitle"></h2><button id="dismiss" aria-label="Close">'+ico('x')+'</button></div>'+html;
  $('modalTitle').textContent=title;
  dialog.setAttribute('aria-labelledby','modalTitle');
  on('dismiss',()=>dialog.close());dialog.showModal();
}
dialog.addEventListener('close',()=>{exportController?.abort();exportController=null});
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
function confirmBox(title,message,label,fn){
  modal(title,'<p id="message"></p><button class="primary" id="confirm"></button>');
  $('message').textContent=message;$('confirm').textContent=label;
  on('confirm',()=>{dialog.close();fn()});
}
function rename(){
  modal('Rename document','<input aria-label="Document name" type="text" maxlength="80" id="name"><button class="primary" id="rename">Rename</button>');
  const field=$('name');field.value=doc.title;field.select();
  on('rename',()=>{record();doc.title=field.value.trim()||'Untitled';changed();dialog.close()});
  field.onkeydown=e=>{if(e.key==='Enter')$('rename').click()};
}
function filename(){return doc.title.replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,80).trim()||'Untitled'}
function saveProject(){
  Files.download(new Blob([JSON.stringify(doc)],{type:'application/json'}),filename()+'.tratto');
}
$('projectFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    if(f.size>25*1024*1024)throw Error('Please choose a project under 25 MB.');
    replaceDocument(project(JSON.parse(await f.text())));
  }catch(err){toast(err instanceof SyntaxError?'Choose a valid Tratto document.':err.message)}
  e.target.value='';
};
on('fileBtn',()=>menu($('fileBtn'),[
  ['New blank document',()=>replaceDocument(Journal.blank()),'plus'],
  ['Rename',rename,'pencil'],null,
  ['Open project',()=>$('projectFile').click(),'open'],
  ['Save project',saveProject,'save','.tratto'],null,
  ['Load example',()=>replaceDocument(Journal.sample()),'sun'],
  ['About this editor',()=>{
    modal('Tratto Display','<p>Type a note or sketch on the page. Shuffle your handwriting for a new take. Press Ctrl or ⌘ and Enter to insert a page break.</p><p>Your latest document stays in this browser when storage is available. Choose Save project to keep a separate editable copy.</p><button class="field" id="credits">Font and model credits '+ico('download')+'</button>');
    on('credits',()=>{
      if($('notices'))Files.download(new Blob([$('notices').textContent],{type:'text/plain'}),'notices.txt');
      else window.open('../notices.txt','_blank','noopener');
    });
  },'file']
]));
let lastFormat='PDF',lastDpi=216,phonePhoto=false;
function exportBox(){
  if(!ready||$('export').disabled)return;
  if(redraw)reflow();
  const current=active;
  const randomShot=()=>crypto.getRandomValues(new Uint32Array(1))[0];
  let single=false,shot=randomShot(),lookingAt=current,version=0;
  modal('Export document',
    '<div id="exportLayout">'+
      '<div class="proof">'+
        '<div class="proofImage"><canvas id="proofPage" role="img"></canvas></div>'+
        '<div class="proofControls"><button id="prevProof" aria-label="Preview previous page">'+ico('down')+'</button>'+
        '<span id="proofNumber"></span><button id="nextProof" aria-label="Preview next page">'+ico('down')+'</button></div>'+
      '</div>'+
      '<div class="exportOptions">'+
        '<div id="appearance"></div><div id="formats"></div><div id="scope"></div><div id="resolution"></div>'+
        '<p id="details" aria-live="polite"></p><button class="primary" id="download"></button>'+
      '</div>'+
    '</div>');
  const proof=$('proofPage');
  proof.getContext('2d',{alpha:false,willReadFrequently:true});
  async function showProof(){
    const ticket=++version,p=pages[lookingAt];
    const label=(phonePhoto?'Phone camera':'Clean page')+', page '+(lookingAt+1);
    proof.setAttribute('aria-label',label);
    $('proofNumber').textContent='Page '+(lookingAt+1)+(pages.length>1?' of '+pages.length:'');
    $('prevProof').hidden=$('nextProof').hidden=single||pages.length<2;
    $('prevProof').disabled=lookingAt===0;
    $('nextProof').disabled=lookingAt===pages.length-1;
    $('retake').hidden=!phonePhoto;
    $('download').disabled=true;
    // Paint the selected controls before rendering. Use physical page
    // proportions so a change of DPI never moves the camera.
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if(ticket!==version||!proof.isConnected||!dialog.open)return;
    try{
      await Files.render(proof,p,doc,900/Math.max(p.w,p.h),phonePhoto?shot:null);
      if(ticket===version&&proof.isConnected)$('download').disabled=false;
    }catch(err){
      if(ticket===version&&proof.isConnected)$('details').textContent='Preview could not be drawn. Try Clean page.';
    }
  }
  on('prevProof',()=>{lookingAt--;showProof()});
  on('nextProof',()=>{lookingAt++;showProof()});
  function choices(id,label,items,initial,set){
    const root=$(id);
    root.innerHTML='<label>'+label+'</label><div class="choices" role="group" aria-label="'+label+'"></div>';
    items.forEach((value,i)=>{
      const b=document.createElement('button');b.textContent=value;pressed(b,i===initial);
      b.onclick=()=>{for(const next of qa('button',root))pressed(next,b===next);set(i);explain()};
      root.lastChild.append(b);
    });
  }
  const formats=['PDF','JPG','PNG'],dpies=[144,216,300];
  choices('appearance','Appearance',['Clean page','Phone camera'],Number(phonePhoto),i=>{
    phonePhoto=!!i;showProof();
  });
  const retake=document.createElement('button');
  retake.id='retake';retake.hidden=true;retake.innerHTML=ico('shuffle')+'Retake';
  retake.title='Try a new camera angle and lighting for this export';
  retake.onclick=()=>{shot=randomShot();showProof()};
  $('appearance').append(retake);
  choices('formats','Format',formats,formats.indexOf(lastFormat),i=>lastFormat=formats[i]);
  if(pages.length>1)choices('scope','Pages',['All '+pages.length+' pages','Page '+(current+1)],0,i=>{
    single=i===1;if(single)lookingAt=current;
    showProof();
  });
  else $('scope').hidden=true;
  choices('resolution','Resolution',dpies.map(n=>n+' dpi'),dpies.indexOf(lastDpi),i=>lastDpi=dpies[i]);
  function archive(){return !single&&pages.length>1&&lastFormat!=='PDF'}
  function explain(){
    const p=pages[current],px=[p.w,p.h].map(n=>Math.round(n*lastDpi/72));
    $('details').textContent=doc.options.format+' · '+px.join(' × ')+' px'+(archive()?'. One '+lastFormat+' per page, in a ZIP file.':lastFormat==='PDF'?'. The PDF preserves the paper and ink as page images.':'');
    $('download').innerHTML=ico('download')+'Download '+(archive()?'ZIP':lastFormat);
  }
  explain();showProof();
  on('download',async()=>{
    const run=exportController=new AbortController();
    for(const b of qa('#dialogBody button:not(#dismiss)'))b.disabled=true;
    const sheets=single?[pages[current]]:pages;
    const ext=lastFormat.toLowerCase(),name=filename()+(phonePhoto?' - camera':'')+(single?' - '+(current+1):'')+'.'+(archive()?'zip':ext);
    try{
      const blob=await Files.build(doc,sheets,ext,lastDpi,(i,n)=>{$('download').textContent='Rendering page '+i+' of '+n+'…'},run.signal,phonePhoto?shot:null);
      if(!blob||run.signal.aborted)return;
      Files.download(blob,name);dialog.close();
    }catch(err){
      if(run.signal.aborted)return;
      $('details').textContent=err.message||'Try exporting at a lower resolution.';
      for(const b of qa('#dialogBody button'))b.disabled=false;
      showProof();$('download').textContent='Try again';
    }
  });
}
on('export',exportBox);
document.addEventListener('keydown',e=>{
  if(e.isComposing||!ready||dialog.open)return;
  if(e.key==='Escape'){
    if(opener){opener.focus();closeMenu()}
    else if($('inspector').classList.contains('open'))hideSide();
    else mode('type');
    return;
  }
  if(e.target.tagName==='INPUT'&&e.target.type!=='range')return;
  const mod=e.metaKey||e.ctrlKey,k=e.key.toLowerCase();
  if(mod&&['u','s','y','z','b','i','e'].includes(k)||mod&&e.shiftKey&&k==='x'){
    e.preventDefault();
    if(k==='z'&&!e.shiftKey)restore(past,future);
    if(k==='y'||k==='z'&&e.shiftKey)restore(future,past);
    if(k==='s')saveProject();
    if(k==='u'||k==='x')decorate(k==='u'?1:2);
    if(k==='e')exportBox();
    return;
  }
  if(mod&&k==='enter'&&e.target!==edit&&tool==='type'){
    e.preventDefault();insertBreak();return;
  }
  if(tool==='type'&&pop.hidden&&e.target!==edit&&!e.altKey&&
    (mod&&['a','c','v','x'].includes(k)||!mod&&e.key.length===1&&e.key!==' ')){
    focusText();
    if(mod&&k==='a'){e.preventDefault();setSelection(0,doc.text.length);selectionPaint()}
  }
});
async function start(){
  edit.value=doc.text;edit.setSelectionRange(0,0);
  penColor=doc.options.ink;sync();
  await loadHand();
  ready=true;$('loading').hidden=true;mode('type');reflow();
}
start();
