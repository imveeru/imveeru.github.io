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
  page.lang='';
  page.textContent=original;
  mode.value=items[0].dataset.key;
  $('scale').value=100;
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
const sampleStyle=()=>Tratto.style('Everyday',502);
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
$('next').onclick=()=>draw(Tratto.style(mode.value,Tratto.choose()));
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
    candidate[id]=Number($(id).value);
    $(id).nextElementSibling.value=$(id).value;
    refresh();
  };
}
function configure(v){
  candidate={...v};
  requestAnimationFrame(fillSliders);
  $('seed').value=candidate.seed;
  for(const [id] of settings){
    $(id).value=candidate[id];$(id).nextElementSibling.value=$(id).value;
  }
  refresh();
}
$('adjust').addEventListener('click',()=>{
  $('fitNote').textContent='';
  const word=page.innerText.match(/[Ѐ-ԯऀ-ॿঀ-৿஀-௿ก-๛]+/u)?.[0];
  $('smallPreview').textContent=word||'Make it yours';
  configure(style);
});
$('custom').addEventListener('close',()=>{
  clearTimeout(previewTimer);
  $('photo').value='';$('prompt').value='';$('letter').value='';$('character').hidden=true;
  matchOpen(false);fileLabel();
});
$('seed').oninput=()=>{
  if(!$('seed').value.trim())return;
  const newStyle=Tratto.style(candidate.mode,$('seed').value);
  configure(newStyle);
};
$('tune').onsubmit=e=>{
  e.preventDefault();
  clearTimeout(previewTimer);
  $('custom').close();
  draw(candidate);
};
function matchOpen(open){
  $('match').setAttribute('aria-expanded',String(open));
  $('matchBody').hidden=!open;
}
$('match').onclick=()=>matchOpen($('matchBody').hidden);
function fileLabel(){
  const file=$('photo').files[0];
  $('character').hidden=!file;
  $('chooseFile').textContent=file?file.name:'Choose handwriting image';
  $('removeFile').hidden=!file;
  if(!file)$('letter').value='';
}
$('chooseFile').onclick=()=>$('photo').click();
$('removeFile').onclick=()=>{$('photo').value='';fileLabel()};
$('photo').onchange=fileLabel;
$('fit').onclick=async()=>{
  const file=$('photo').files[0], ch=$('letter').value.trim();
  $('fit').disabled=true;
  $('fitNote').textContent='Finding a style…';
  try{
    let fit;
    if(file){
      const bitmap=await createImageBitmap(file);
      const scale=Math.min(1,1100/bitmap.width,800/bitmap.height);
      const canvas=document.createElement('canvas');
      canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      fit=Sample.measure(canvas);
    }else fit=Sample.describe($('prompt').value);
    const matched=Tratto.style(fit.key==='print'?'Print':'Everyday',candidate.seed);
    for(const [id] of settings)matched[id]=fit.v[id]??matched[id];
    if(file&&ch){
      const simple=/^[a-zA-Z0-9]$/.test(ch);
      if(!simple&&(!Scripts.byCode.has(ch.codePointAt(0))||!/^[\p{Letter}\p{Number}]$/u.test(ch)))
        throw Error('Use one base letter or digit, or leave the label blank.');
      fitCharacter(matched,ch,fit);
    }
    if(!$('custom').open)return;
    configure(matched);
    $('fitNote').textContent='Preview updated. Apply to use this hand.';
    $('smallPreview').scrollIntoView({block:'nearest'});
  }catch(err){
    $('fitNote').textContent=err.message||'Try a clearer handwriting sample.';
  }finally{$('fit').disabled=false}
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
  page.lang=button?.lang||'';
  page.textContent=button?button.dataset.sample:original;
  if(button)reveal(button);
  else track.scrollLeft=0;
  setSize();
}
pills.forEach((button,i)=>button.onclick=()=>previewSample(i));
page.addEventListener('input',()=>{typing=true;markSample(-1)});
restoreText.onclick=()=>{
  if(savedText===null)return;
  page.lang='';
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
  markSample(-1);
  track.scrollLeft=0;
});
edges();

// Show six actual model samples. Choosing one applies the exact same seed
// and pen settings to the entire note and to the user's TTF download.
let proofLetter='க';
function resample(){
  const hands=$('hands');
  hands.replaceChildren();
  for(let j=0;j<6;j++){
    const v=Tratto.style('Everyday',Tratto.choose());
    const g=Tratto.make(v)(proofLetter.codePointAt(0),0);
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
for(const ch of '4aகकকกя'){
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
