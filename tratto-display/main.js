'use strict';
const $ = id => document.getElementById(id);
const page=$('specimen'),original=page.textContent,mode=$('mode'),paper=page.parentElement;
const hand=document.body.classList.contains('hand');
let timeout,frame;
function notice(message){
  clearTimeout(timeout);
  $('status').textContent=message;
  timeout=setTimeout(()=> $('status').textContent='',3500);
}
// Measure the actual shaped text, including calendar and contextual glyphs.
// Use a hidden mirror so sizing never rewrites the selection or undo history.
const probe=document.createElement('div');
probe.className='specimen probe';
probe.setAttribute('aria-hidden','true');
document.body.append(probe);
function fitPage(){
  const mobile=innerWidth<=700;
  const cap=Math.max(90,Math.min(innerHeight*(mobile?.46:.49),innerHeight-(mobile?290:367)));
  const width=page.getBoundingClientRect().width*.98;
  const css=getComputedStyle(page);
  probe.style.setProperty('--size','24px');
  const spacing=/[अ-ॿঀ-৿஀-௿ก-๛]/u.test(page.textContent)?1.53:1.25;
  paper.style.setProperty('--spacing',spacing+'em');
  probe.style.lineHeight=String(spacing);
  probe.style.width=width+'px';
  probe.style.fontFamily=css.fontFamily;
  probe.style.fontFeatureSettings=css.fontFeatureSettings;
  const str=page.innerText;
  probe.textContent=str+(str.endsWith('\n')?'\u200b':'')||page.dataset.placeholder;
  const zoom=Number($('scale').value)/100;
  const max=Math.max(24,Math.min(hand?164:124,width*(hand?.19:.16),cap*.58));
  const lines=Math.min(hand?3:4,Math.max(1,str.split('\n').length));
  // Short notes keep their line breaks. Paragraphs fill the available space.
  const preferred=Math.max(2,lines);
  const height=Math.max(96,cap);
  const min=Math.min(22,Math.max(18,width*.022));
  function choose(limit){
    let lo=min,hi=max;
    for(let i=0;i<9;i++){
      const size=(lo+hi)/2;
      probe.style.fontSize=size+'px';
      const h=probe.getBoundingClientRect().height;
      if(h<=height+1 && h<=size*(hand?spacing:1.26)*limit+1 && probe.scrollWidth<=width+1)lo=size;
      else hi=size;
    }
    return lo;
  }
  let px=choose(preferred);
  if(px<Math.min(max*.7,hand?72:55) || str.length>85 || str.split('\n').length>preferred)px=choose(Infinity);
  px=Math.max(16,px*zoom);
  paper.style.setProperty('--size',Math.floor(px*2)/2+'px');
  // Some handwritten glyphs extend outside the CSS line box. Do not
  // clip the ink or show a scrollbar unless the text has more lines.
  probe.style.fontSize=Math.floor(px*2)/2+'px';
  const scroll=probe.getBoundingClientRect().height>cap+1;
  page.style.overflowY=scroll?'auto':'visible';
  page.style.maxHeight=scroll?cap+'px':'none';
  if(document.activeElement!==page)page.scrollTop=0;
}
function setSize(){cancelAnimationFrame(frame);frame=requestAnimationFrame(fitPage)}
window.addEventListener('resize',setSize);
document.fonts.ready.then(setSize);
document.fonts.addEventListener('loadingdone',setSize);
new MutationObserver(setSize).observe(page,{childList:true,characterData:true,subtree:true});
const menu=$('options'),items=[...menu.querySelectorAll('button')];
function showMode(){
  for(const item of items){
    const checked=item.dataset.key===mode.value;
    item.setAttribute('aria-checked',checked);
    if(checked)$('value').textContent=item.textContent;
  }
  mode.setAttribute('aria-label',menu.getAttribute('aria-label')+', '+$('value').textContent);
  setSize();
}
function toggleMenu(open,focus=false){
  menu.hidden=!open;
  mode.setAttribute('aria-expanded',open);
  if(open){
    const bounds=mode.getBoundingClientRect();
    menu.style.maxHeight=Math.max(110,bounds.top-20)+'px';
    items.find(item=>item.dataset.key===mode.value)?.focus({preventScroll:true});
  }else if(focus)mode.focus({preventScroll:true});
}
mode.onclick=()=>toggleMenu(menu.hidden);
mode.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();toggleMenu(true)}};
items.forEach(item=>item.onclick=()=>{
  mode.value=item.dataset.key;
  toggleMenu(false,true);
  mode.dispatchEvent(new Event('change'));
});
menu.onkeydown=e=>{
  let index=items.indexOf(document.activeElement);
  if(e.key==='Escape')return toggleMenu(false,true);
  if(e.key==='Tab')return toggleMenu(false,true);
  if(e.key==='ArrowDown')index++;
  else if(e.key==='ArrowUp')index--;
  else if(e.key==='Home')index=0;
  else if(e.key==='End')index=items.length-1;
  else return;
  e.preventDefault();items[(index+items.length)%items.length].focus();
};
document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!e.target.closest('.chooser'))toggleMenu(false)});
$('hint').onclick=edit;
function edit(){
  page.focus({preventScroll:true});
  window.getSelection().selectAllChildren(page);
}
page.addEventListener('input',()=>{
  if(page.innerHTML==='<br>')page.replaceChildren();
  setSize();
});
page.addEventListener('keydown',e=>{if(e.key==='Escape')page.blur()});
$('scale').oninput=setSize;
mode.addEventListener('change',showMode);
$('reset').addEventListener('click',()=>{

  mode.value=items[0].dataset.key;
  $('scale').value=100;
  page.style.removeProperty('--joins');
  page.style.removeProperty('--tabular');
  showMode();
});
document.querySelectorAll('[data-dialog]').forEach(btn=>{
  btn.addEventListener('click',()=>$(btn.dataset.dialog).showModal());
});
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.close').onclick=()=>d.close();
  d.addEventListener('click',e=>{if(e.target===d)d.close()});
});
showMode();
function fillSliders(){
  for(const el of document.querySelectorAll('input[type=range]')){
    el.style.setProperty('--fill',100*(el.value-el.min)/(el.max-el.min)+'%');
  }
}
for(const event of ['input','click','change'])document.addEventListener(event,()=>requestAnimationFrame(fillSliders));
fillSliders();

// The model decodes a complete TrueType font locally. Keep the same bytes for export.
const settings=[['slant','Slant',-18,23],['width','Width',74,128],['ink','Ink',-10,15],['pressure','Pressure',0,100],['drift','Variation',10,98]];
const sampleStyle=()=>Tratto.style('Everyday',96);
let style=sampleStyle(), current, preview, buffer, filename, candidate, previewTimer, ticket=0;
async function draw(options,small=false){
  const id=++ticket;
  const name='Tratto Display '+Writer.hash(JSON.stringify(options)).toString(36).toUpperCase();
  const faceName=small?'Proof '+name:name;
  if(!small) $('saveHand').disabled=true;
  try{
    const data=Tratto.font(options,name,false,true);
    const face=await new FontFace(faceName,data).load();
    if(id!==ticket) return;
    document.fonts.add(face);
    if(small){
      if(preview) document.fonts.delete(preview);
      preview=face;
      $('smallPreview').style.setProperty('--preview','"'+faceName+'"');
    }else{
      if(current) document.fonts.delete(current);
      current=face;buffer=data;filename=name.replace(/\s+/g,'')+'-Regular.ttf';
      style=options;
      mode.value=style.mode;showMode();
      $('samples').style.setProperty('--sampleHand',JSON.stringify(faceName));
      page.style.setProperty('--hand','"'+faceName+'"');
    }
  }catch(e){
    if(small) $('fitNote').textContent='Try another seed or a different sample.';
    else {mode.value=style.mode;showMode();notice('Could not generate a hand. Try a different seed.')}
  }finally{
    if(id===ticket)$('saveHand').disabled=!buffer;
  }
}
$('saveHand').onclick=()=>{
  if(!buffer)return;
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([buffer],{type:'font/ttf'}));
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),20000);
};
$('next').onclick=()=>{
  previous.unshift(style);previous.length=Math.min(4,previous.length);
  draw(fresh(mode.value,previous));
};
mode.addEventListener('change',()=>draw(Tratto.style(mode.value,style.seed)));
$('reset').addEventListener('click',()=>draw(sampleStyle()));
function refresh(){
  clearTimeout(previewTimer);
  previewTimer=setTimeout(()=>draw(candidate,true),90);
}
for(const [id,label,min,max] of settings){
  const row=document.createElement('label');
  row.innerHTML='<span>'+label+'</span><input type="range" id="'+id+'" min="'+min+'" max="'+max+'"><output></output>';
  document.querySelector('.rangeGroup').append(row);
  $(id).oninput=()=>{
    invalidate();
    candidate[id]=Number($(id).value);
    if(candidate.matched){$('seed').value=signature(candidate);$('copySeed').textContent='Copy seed'}
    $(id).nextElementSibling.value=$(id).value;
    refresh();
  };
}
function configure(v){
  candidate={...v};
  requestAnimationFrame(fillSliders);
  $('seed').value=candidate.matched?signature(candidate):candidate.seed;
  $('replay').hidden=!candidate.matched;
  $('copySeed').textContent='Copy seed';
  for(const [id] of settings){
    $(id).value=candidate[id];$(id).nextElementSibling.value=$(id).value;
  }
  refresh();
}
// Optional joins are a preview preference, independent of the writer
// seed. Application settings control the same OpenType feature on export.
const figureSwitch=$('figureSwitch');
const tabularOn=()=>figureSwitch.getAttribute('aria-checked')==='true';
function previewFigures(value){
  figureSwitch.setAttribute('aria-checked',String(value));
  $('smallPreview').style.setProperty('--tabular',value?'1':'0');
}
figureSwitch.onclick=()=>{
  previewFigures(!tabularOn());
  $('smallPreview').textContent=({ta:'௧௨௩௪௫௬௭௮௯௦',bn:'১২৩৪৫৬৭৮৯০',th:'๑๒๓๔๕๖๗๘๙๐',hi:'१२३४५६७८९०',mr:'१२३४५६७८९०',ne:'१२३४५६७८९०'})[locale]||'1234567890';
};
const joinSwitch=$('joinSwitch');
const joinsOn=()=>joinSwitch.getAttribute('aria-checked')==='true';
function previewJoins(value){
  joinSwitch.setAttribute('aria-checked',String(value));
  $('smallPreview').style.setProperty('--joins',value?'1':'0');
}
joinSwitch.onclick=()=>{invalidate();previewJoins(!joinsOn())};
$('adjust').addEventListener('click',()=>{
  previewFigures(page.style.getPropertyValue('--tabular')==='1');
  previewJoins(page.style.getPropertyValue('--joins')!=='0');
  $('fitNote').textContent='';
  const examples={en:'Coffee after five',ta:'ஸ்ரீரங்கம்',hi:'मेरी कक्षा',mr:'प्रिय मित्रा',
    ne:'प्रिय मित्र',bn:'প্রিয় বন্ধু',th:'ฤๅษีในป่า',ru:'У моста',uk:'Лист додому',bg:'Писмо от вкъщи'};
  $('smallPreview').textContent=examples[locale]||examples.en;
  configure(style);
});
$('custom').addEventListener('close',()=>{
  clearTimeout(previewTimer);
  $('photo').value='';$('prompt').value='';$('letter').value='';$('character').hidden=true;
  matchOpen(false);clearInk();padMode(false);
});
$('copySeed').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('seed').value);
    $('copySeed').textContent='Copied';
  }catch{
    $('seed').select();$('copySeed').textContent='Seed selected';
  }
};
$('seed').oninput=()=>{
  if(!$('seed').value.trim())return;
  invalidate();
  const newStyle=fromSeed(candidate.mode,$('seed').value.trim());
  configure(newStyle);
};
$('tune').onsubmit=e=>{
  e.preventDefault();
  clearTimeout(previewTimer);
  page.style.setProperty('--tabular',tabularOn()?'1':'0');
  page.style.setProperty('--joins',joinsOn()?'1':'0');
  setSize();
  $('custom').close();
  draw(candidate);
};
// Fitted hands keep the original random seed plus the fine adjustments.
// A short code in the existing Seed field can reproduce an image match.
const knobs=[...settings,['space','Spacing',30,140]];
function signature(v){
  if(!/^\d{1,10}$/.test(v.seed))return v.seed;
  const prefix=v.mode==='Print'?'P':'E';
  return 'T7'+prefix+'.'+(+v.seed).toString(36)+'.'+knobs.map(([key,,lo])=>
    (v[key]-lo).toString(36).padStart(2,'0')).join('');
}
function fromSeed(mode,value){
  const parts=/^T7([PE])\.([a-z0-9]{1,7})\.([a-z0-9]{12})$/i.exec(value);
  if(!parts)return Tratto.style(mode,value);
  const v=Tratto.style(parts[1].toUpperCase()==='P'?'Print':'Everyday',parseInt(parts[2],36));
  knobs.forEach(([key,,lo,hi],i)=>{
    v[key]=Writer.clamp(lo+parseInt(parts[3].slice(i*2,2*i+2),36),lo,hi);
  });
  v.matched=true;
  return v;
}
// Compare each candidate against recent hands so successive clicks explore
// visibly different regions of the learned profile, even on short notes.
const previous=[];
function fresh(mode,history){
  if(!history.length)return Tratto.style(mode,Tratto.choose());
  let score=-1,next;
  for(let j=0;j<9;j++){
    const v=Tratto.style(mode,Tratto.choose());
    const separation=Math.min(...history.map(other=>v.hand.reduce((s,x,i)=>
      s+(Math.tanh(x)-Math.tanh(other.hand[i]))**2,0)));
    if(separation>score){next=v;score=separation}
  }
  return next;
}
function matchOpen(open){
  $('match').setAttribute('aria-expanded',String(open));
  $('matchBody').hidden=!open;
}
$('match').onclick=()=>matchOpen($('matchBody').hidden);
const pad=$('pad'),pen=pad.getContext('2d');
let stroke=null,hasInk=false,matchId=0;
function invalidate(){
  matchId++;
  $('fitNote').textContent='';
  $('pair').hidden=true;
  $('fit').disabled=false;
}
function fileLabel(){
  const file=$('photo').files[0];
  const show=!!file||!$('padArea').hidden;
  $('character').hidden=$('labelHelp').hidden=!show;
  $('fileInfo').hidden=$('removeFile').hidden=!file;
  $('fileName').textContent=file?.name||'';
  if(!show)$('letter').value='';
  invalidate();
}
function padMode(open){
  if(open)$('photo').value='';
  $('drawSample').setAttribute('aria-expanded',String(open));
  $('padArea').hidden=!open;
  fileLabel();
}
function clearInk(){
  pen.clearRect(0,0,pad.width,pad.height);
  stroke=null;hasInk=false;invalidate();
}
$('clearPad').onclick=clearInk;
$('drawSample').onclick=()=>padMode($('padArea').hidden);
$('chooseFile').onclick=()=>$('photo').click();
$('removeFile').onclick=()=>{$('photo').value='';fileLabel()};
$('photo').onchange=()=>{if($('photo').files.length)padMode(false)};
$('letter').oninput=$('prompt').oninput=invalidate;
function write(e,start){
  const rect=pad.getBoundingClientRect();
  const x=(e.clientX-rect.left)*pad.width/rect.width,y=(e.clientY-rect.top)*pad.height/rect.height;
  const weight=e.pointerType==='pen'?5+21*e.pressure:13;
  pen.strokeStyle='#151922';pen.lineWidth=weight;pen.lineCap='round';
  pen.beginPath();pen.moveTo(start?x:stroke.x,start?y:stroke.y);pen.lineTo(x+.01,y);pen.stroke();
  stroke={id:e.pointerId,x,y};hasInk=true;
}
pad.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  invalidate();pad.setPointerCapture(e.pointerId);write(e,true);
};
pad.onpointermove=e=>{
  if(e.pointerId!==stroke?.id)return;
  const points=e.getCoalescedEvents?.();
  for(const p of points?.length?points:[e])write(p,false);
};
pad.onlostpointercapture=()=>{stroke=null};
function compareImage(bitmap,v,label){
  const a=$('inputInk').getContext('2d'),b=$('outputInk').getContext('2d');
  function center(ctx,w,h){
    ctx.resetTransform();ctx.clearRect(0,0,340,176);
    const s=Math.min(310/w,154/h);
    ctx.translate(170,88);ctx.scale(s,s);
    ctx.fillStyle='#173f94';
  }
  center(a,bitmap.width,bitmap.height);
  a.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);
  const draw=Tratto.make(v),gs=Ligatures.units(label,joinsOn()).map(unit=>draw(...unit));
  let x=0,l=Infinity,t=-Infinity,r=-Infinity,bot=Infinity;
  for(const g of gs){
    l=Math.min(l,x+g.box[0]);bot=Math.min(bot,g.box[1]);
    r=Math.max(r,x+g.box[2]);t=Math.max(t,g.box[3]);x+=g.advance;
  }
  center(b,r-l,t-bot);b.scale(1,-1);b.translate(-(r+l)/2,-(t+bot)/2);
  b.beginPath();for(const g of gs){traceGlyph(b,g);b.translate(g.advance,0)}
  b.fill();$('pair').hidden=false;
}
$('fit').onclick=async()=>{
  invalidate();
  const id=matchId,file=$('photo').files[0],ch=$('letter').value.trim().normalize('NFC');
  const drawing=!$('padArea').hidden;
  $('fit').disabled=true;
  $('fitNote').textContent='Finding a hand…';
  try{
    let fit;
    if(file||drawing){
      if(drawing&&!hasInk)throw Error('Draw a sample first.');
      const bitmap=file?await createImageBitmap(file):pad;
      if(id!==matchId){bitmap.close?.();return}
      const scale=Math.min(1,1100/bitmap.width,800/bitmap.height);
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,bitmap.width*scale);canvas.height=Math.max(1,bitmap.height*scale);
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
      fit=Sample.measure(canvas);
    }else fit=Sample.describe($('prompt').value);
    let matched,detail='Preview updated. Apply to use this hand.';
    if((file||drawing)&&ch){
      const result=await Matching.search(/^\d{1,10}$/.test(candidate.seed)?candidate:sampleStyle(),ch,fit,n=>{
        if(id!==matchId||!$('custom').open)throw Error('Cancelled');
        $('fitNote').textContent=n>1536?'Refining the closest hands…':'Comparing '+n.toLocaleString()+' hands…';
      },joinsOn());
      if(id!==matchId)return;
      matched={...result.v};
      compareImage(result.bitmap,matched,ch);
      detail='Preview updated. Compared 1,536 hands and refined the closest eight.';
    }else{
      matched=Matching.infer(fit,candidate.seed);
      if(file||drawing)detail='Preview updated from overall handwriting. Label the sample for a closer match.';
    }
    if(!$('custom').open||id!==matchId)return;
    matched.matched=true;
    configure(matched);
    $('fitNote').textContent=detail;
    if($('pair').hidden)$('smallPreview').scrollIntoView({block:'nearest'});
    else $('tune').querySelector('[type=submit]').scrollIntoView({block:'nearest'});
  }catch(err){
    if(id===matchId)$('fitNote').textContent=err.message||'Try a clearer handwriting sample.';
  }finally{if(id===matchId)$('fit').disabled=false}
};
draw(style);


// Preview a sample without replacing the user's draft or changing the style.
const track=$('samples'),restoreText=$('restore');
const pills=Array.from(track.querySelectorAll('[data-sample]'));
const prevPill=document.querySelector('.nudge.back');
const morePills=document.querySelector('.nudge.more');
let savedText=null,typing=false,selected=-1;
function markSample(index){
  selected=index;
  pills.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
}
function edges(){
  prevPill.hidden=track.scrollLeft<1;
  morePills.hidden=track.scrollLeft+track.clientWidth>=track.scrollWidth-1;
}
function slide(distance){
  track.scrollBy({left:distance,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
prevPill.onclick=()=>slide(-track.clientWidth*.76);
morePills.onclick=()=>slide(track.clientWidth*.76);
track.addEventListener('scroll',edges,{passive:true});
new ResizeObserver(edges).observe(track);
document.fonts.addEventListener('loadingdone',edges);
function reveal(button){
  const box=track.getBoundingClientRect(),pill=button.getBoundingClientRect();
  if(pill.left<box.left+34)slide(pill.left-box.left-38);
  else if(pill.right>box.right-34)slide(pill.right-box.right+38);
}
track.addEventListener('focusin',event=>reveal(event.target));
function previewSample(i){
  if(typing && savedText===null){
    savedText=page.innerText;
    restoreText.hidden=false;
  }
  typing=false;
  markSample(i);
  const button=pills[i];
  page.lang=locale;
  page.textContent=button?button.dataset.sample:original;
  if(button)reveal(button);
  else track.scrollLeft=0;
  setSize();
}
pills.forEach((button,i)=>button.onclick=()=>previewSample(i));
page.addEventListener('input',()=>{typing=true;markSample(-1)});
restoreText.onclick=()=>{
  if(savedText===null)return;
  page.lang=locale;
  page.textContent=savedText;
  savedText=null;
  restoreText.hidden=true;
  typing=true;
  markSample(-1);
  setSize();
  page.focus({preventScroll:true});
  const selection=window.getSelection();
  selection.selectAllChildren(page);
  selection.collapseToEnd();
};
$('reset').addEventListener('click',()=>{
  savedText=null;
  restoreText.hidden=true;
  typing=false;
  previewSample(locale==='en'?-1:pills.findIndex(button=>localeOf(button)===locale));
  track.scrollLeft=0;
});
// Keep a draft and sample selection per language for this tab only.
const language=$('language'),languages=$('languages');
const choices=Array.from(languages.querySelectorAll('button'));
const drafts=new Map();
const localeOf=button=>button.lang||'en';
let locale='';
function selectLanguage(code){
  if(locale===code)return;
  if(locale)drafts.set(locale,{text:page.innerText,savedText,typing,selected,left:track.scrollLeft});
  locale=code;
  const option=choices.find(btn=>btn.dataset.lang===code);
  $('languageName').textContent=option.getAttribute('aria-label');
  language.setAttribute('aria-label','Language, '+option.getAttribute('aria-label'));
  for(const button of choices)button.setAttribute('aria-checked',button===option);
  for(const pill of pills)pill.hidden=localeOf(pill)!==code;
  page.lang=probe.lang=$('smallPreview').lang=code;
  const draft=drafts.get(code);
  const i=code==='en'?-1:pills.findIndex(button=>localeOf(button)===code);
  savedText=draft?.savedText??null;
  typing=draft?.typing??false;
  restoreText.hidden=savedText===null;
  page.textContent=draft?.text??pills[i]?.dataset.sample??original;
  markSample(draft?.selected??i);
  track.scrollLeft=draft?.left??0;
  page.scrollTop=0;edges();setSize();
}
function languageMenu(open,focusTrigger=false){
  language.setAttribute('aria-expanded',open);
  languages.hidden=!open;
  if(open)choices.find(btn=>btn.dataset.lang===locale).focus({preventScroll:true});
  else if(focusTrigger)language.focus({preventScroll:true});
}
language.onclick=()=>languageMenu(languages.hidden);
language.onkeydown=e=>{
  if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();languageMenu(true)}
};
for(const button of choices)button.onclick=()=>{
  selectLanguage(button.dataset.lang);
  languageMenu(false,true);
};
languages.onkeydown=e=>{
  let index=choices.indexOf(document.activeElement);
  if(e.key==='Escape'||e.key==='Tab')return languageMenu(false,true);
  if(e.key==='ArrowDown')index++;
  else if(e.key==='ArrowUp')index--;
  else if(e.key==='Home')index=0;
  else if(e.key==='End')index=choices.length-1;
  else if(/^[a-z]$/i.test(e.key)){
    const match=choices.slice(index+1).concat(choices.slice(0,index+1)).find(b=>b.getAttribute('aria-label').toLowerCase().startsWith(e.key.toLowerCase()));
    if(!match)return;
    index=choices.indexOf(match);
  }else return;
  e.preventDefault();choices[(index+choices.length)%choices.length].focus();
};
document.addEventListener('pointerdown',e=>{if(!languages.hidden&&!e.target.closest('.language'))languageMenu(false)});
selectLanguage('en');


// Show six actual model samples. Choosing one applies the exact same seed
// and pen settings to the entire note and to the user's TTF download.
let proofLetter='4';
function resample(){
  const hands=$('hands');
  hands.replaceChildren();
  const history=[];
  for(let j=0;j<6;j++){
    const v=fresh('Everyday',history);history.push(v);
    const g=Tratto.make(v)(...Ligatures.units(proofLetter)[0]);
    const button=document.createElement('button');
    button.type='button';
    button.setAttribute('aria-label','Try hand '+(j+1));
    const canvas=document.createElement('canvas');
    canvas.width=170;canvas.height=197;
    const ctx=canvas.getContext('2d'),[l,b,r,t]=g.box;
    const scale=Math.min(142/(r-l),150/(t-b));
    ctx.translate(85,98);ctx.scale(scale,-scale);ctx.translate(-(l+r)/2,-(b+t)/2);
    ctx.beginPath();traceGlyph(ctx,g);ctx.fillStyle='#163c89';ctx.fill();
    button.appendChild(canvas);hands.appendChild(button);
    button.onclick=()=>{$('about').close();draw(v)};
  }
}
for(const ch of [...'4aகकকกя27@₹%½✓','ff','ffi','ஸ்ரீ','क्ष','ক্ষ','ฤๅ','ст']){
  const button=document.createElement('button');
  button.type='button';button.textContent=ch;
  button.setAttribute('aria-pressed',String(ch===proofLetter));
  button.onclick=()=>{
    proofLetter=ch;
    for(const other of $('letters').children)other.setAttribute('aria-pressed',String(other===button));
    resample();
  };
  $('letters').appendChild(button);
}
$('moreHands').onclick=resample;
document.querySelector('[data-dialog=about]').addEventListener('click',resample);
