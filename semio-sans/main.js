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
// Generated from native/relative_dates.py. This is only a line-break
// preference. All recognition, date arithmetic and icons stay in the font.
const phrases=/\b(?:(?:one|1) (?:week|day) (?:(?:later|ago)|from (?:today|now))|(?:seventeen|eighteen|fourteen|nineteen|thirteen|fifteen|sixteen|eleven|twelve|twenty|eight|seven|five|nine|six|ten|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|5|6|7|8|9) days (?:(?:later|ago)|from (?:today|now))|(?:three|four|two|2|3|4) (?:weeks|days) (?:(?:later|ago)|from (?:today|now))|a (?:day (?:(?:later|ago)|from (?:today|now))|fortnight ago|week (?:(?:later|ago)|before (?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)|from (?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|today|thur|tues|fri|mon|now|sat|sun|thu|tue|wed)))|(?:before|after|until|from|past|for|by|on) (?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)|beginning of (?:last|next|this) month|(?:previous|upcoming|coming) (?:wednesday|saturday|thursday|tuesday|weekend|friday|monday|sunday|thurs|thur|tues|week|fri|mon|sat|sun|thu|tue|wed)|day (?:after tomorrow|before yesterday)|(?:start|end) of (?:last|next|this|the) (?:month|week)|(?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed) (?:after next|before last|(?:last|next) week|week)|in (?:(?:one|1) (?:week|day)|(?:seventeen|eighteen|fourteen|nineteen|thirteen|fifteen|sixteen|eleven|twelve|twenty|eight|seven|five|nine|six|ten|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|5|6|7|8|9) days|(?:three|four|two|2|3|4) (?:weeks|days)|a (?:couple of (?:weeks|days)|(?:fortnight|week|day)))|last (?:(?:wednesday|saturday|thursday|tuesday|weekend|friday|monday|sunday|month|night|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)|week(?: (?:(?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)|on (?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)))?)|month end|next (?:(?:wednesday|saturday|thursday|tuesday|weekend|friday|monday|sunday|month|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)|week(?: (?:(?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)|on (?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)))?)|same time next week|the coming (?:wednesday|saturday|thursday|tuesday|weekend|friday|monday|sunday|thurs|thur|tues|week|fri|mon|sat|sun|thu|tue|wed)|this (?:(?:afternoon|wednesday|saturday|thursday|evening|morning|tuesday|weekend|friday|monday|sunday|month|thurs|thur|tues|week|fri|mon|sat|sun|thu|tue|wed)|(?:coming|past) (?:wednesday|saturday|thursday|tuesday|weekend|friday|monday|sunday|thurs|thur|tues|week|fri|mon|sat|sun|thu|tue|wed)|time (?:(?:last|next) week|tomorrow)|upcoming (?:wednesday|saturday|thursday|tuesday|friday|monday|sunday|thurs|thur|tues|fri|mon|sat|sun|thu|tue|wed)))\b/gi;
function keepPhrasesTogether(str,px,min){
  if(mode.value==='off'||str.length>1800||!str.includes(' '))return px;
  const runs=[];
  // Check the editor itself. Browser line breaking can reshape a
  // contextual sequence differently inside editable text.
  const nodes=document.createTreeWalker(page,NodeFilter.SHOW_TEXT);
  for(let node=nodes.nextNode();node;node=nodes.nextNode()){
    for(const hit of node.data.matchAll(phrases)){
      const range=document.createRange();
      range.setStart(node,hit.index);
      range.setEnd(node,hit.index+hit[0].length);
      runs.push(range);
    }
  }
  if(!runs.length)return px;
  let best=px,loss=Infinity;
  for(let trial=px;trial>=Math.max(min,px*.57);trial*=.94){
    const size=Math.floor(trial*2)/2;
    paper.style.setProperty('--size',size+'px');
    let breaks=0;
    for(const range of runs){
      const rects=range.getClientRects();
      if(rects.length>1 && Math.abs(rects[0].top-rects[rects.length-1].top)>size*.6)breaks++;
    }
    if(breaks<loss){best=size;loss=breaks}
    if(!breaks)break;
  }
  return best;
}
function fitPage(){
  const mobile=innerWidth<=700;
  const cap=Math.max(90,Math.min(innerHeight*(mobile?.46:.49),innerHeight-(mobile?290:367)));
  const width=page.getBoundingClientRect().width*.98;
  const css=getComputedStyle(page);
  probe.style.setProperty('--size','24px');
  probe.style.lineHeight='1.26';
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
      if(h<=height+1 && h<=size*(hand?1.25:1.26)*limit+1 && probe.scrollWidth<=width+1)lo=size;
      else hi=size;
    }
    return lo;
  }
  let px=choose(preferred);
  if(px<Math.min(max*.7,hand?72:55) || str.length>85 || str.split('\n').length>preferred)px=choose(Infinity);
  if(zoom===1)px=keepPhrasesTogether(str,px,min);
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
    if(checked){
      $('value').textContent=item.getAttribute('aria-label');
      mode.title=item.dataset.tip;
    }
  }
  mode.setAttribute('aria-label',menu.getAttribute('aria-label')+', '+$('value').textContent);
  setSize();
}
function toggleMenu(open,focus=false){
  menu.hidden=!open;
  mode.setAttribute('aria-expanded',open);
  if(open){
    const bounds=mode.getBoundingClientRect();
    menu.style.maxHeight=Math.max(110,bounds.top-28)+'px';
    menu.style.left=Math.min(0,innerWidth-12-bounds.left-menu.offsetWidth)+'px';
    const current=items.find(item=>item.dataset.key===mode.value);
    current?.focus({preventScroll:true});
    menu.scrollTop=Math.max(0,current.offsetTop-menu.clientHeight/2);
    if(menu.scrollTop<100)menu.scrollTop=0;
  }else if(focus)mode.focus({preventScroll:true});
}
mode.onclick=()=>toggleMenu(menu.hidden);
mode.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();toggleMenu(true)}};
items.forEach(item=>item.onclick=()=>{
  mode.value=item.dataset.key;
  toggleMenu(false,true);
  mode.dispatchEvent(new Event('change'));
  notice(item.dataset.tip);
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
  page.textContent=original;
  mode.value=items[0].dataset.key;
  $('scale').value=100;
  notice('');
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

// The text stays untouched. OpenType handles recognition and drawing.
// Only feature selection lives in the demo. Installed fonts use the
// same named OpenType sets. Text and selection are never rewritten.
const features={
  sparse:'ss01',mild:'ss02',medium:'ss03',spicy:'ss04',recipe:'ss05',
  minimal:'ss06',expressive:'ss07',professional:'ss08',monochrome:'ss09',
  data:'ss10',accessibility:'ss11',emoji:'ss12',regional:'ss13'
};
function styleOptions(key,options){
  if(key==='off')return '"calt" 0';
  return features[key]?[...options,'"'+features[key]+'" 1'].join(', '):options.join(', ');
}
let timer;
function updateDate(){
  const t=new Date(), y=t.getFullYear(), m=t.getMonth(), d=t.getDate();
  const leap=Number(new Date(y,1,29).getMonth()===1);
  const options=['"calt" 1','"cv01" '+(m+1),'"cv02" '+d,'"cv03" '+leap,'"cv04" '+((t.getDay()+6)%7+1)];
  $('samples').style.fontFeatureSettings=options.join(', ');
  for(const item of items){
    item.querySelector('.styleSample').style.fontFeatureSettings=styleOptions(item.dataset.key,options);
  }
  page.style.fontFeatureSettings=styleOptions(mode.value,options);
  clearTimeout(timer);
  timer=setTimeout(updateDate,Math.max(250,Math.min(60000,new Date(y,m,d+1)-Date.now()+40)));
}
$('reset').addEventListener('click',updateDate);
mode.addEventListener('change',updateDate);
$('copy').onclick=async()=>{
  try {await navigator.clipboard.writeText(page.innerText);notice('Plain text copied')}
  catch {edit();notice('Use your keyboard to copy the selected text.')}
};
window.addEventListener('focus',updateDate);
document.addEventListener('visibilitychange',updateDate);
updateDate();
document.fonts.load('40px Semio').catch(()=>notice('The web font failed to load. Reload to try again.'));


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
  page.textContent=button?button.dataset.sample:original;
  if(button)reveal(button);
  else track.scrollLeft=0;
  setSize();
}
pills.forEach((button,i)=>button.onclick=()=>previewSample(i));
page.addEventListener('input',()=>{typing=true;markSample(-1)});
restoreText.onclick=()=>{
  if(savedText===null)return;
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
$('next').onclick=()=>previewSample(selected===pills.length-1?-1:selected+1);

// The film stays unloaded until a viewer presses Watch film.
function setupFilm(){
  const dialog=$('film'), screen=dialog.querySelector('.screen');
  const video=screen.querySelector('video'), seek=$('filmTime');
  const sound=$('soundFilm'), full=$('fullFilm'), play=$('playFilm');
  const cc=$('captions'), error=screen.querySelector('.filmError');
  let idle;
  function revealControls(){
    screen.classList.remove('idle');
    clearTimeout(idle);
    if(!video.paused)idle=setTimeout(()=>screen.classList.add('idle'),1800);
  }
  function updatePlayer(){
    play.setAttribute('aria-label',video.paused?(video.ended?'Replay':'Play'):'Pause');
    screen.classList.toggle('playing',!video.paused);
    revealControls();
  }
  function startFilm(){
    if(video.ended)video.currentTime=0;
    video.play().catch(e=>{
      if(e.name==='NotSupportedError')error.hidden=false;
      updatePlayer();
    });
  }
  function togglePlayback(){
    if(video.paused)startFilm();
    else video.pause();
  }
  document.querySelector('.watch').addEventListener('click',()=>{
    // Pick a cut on open. Rotating mid-film should never interrupt playback.
    const portrait=matchMedia('(orientation: portrait)').matches;
    const src=portrait?video.dataset.tall:video.dataset.wide;
    dialog.classList.toggle('portraitCut',portrait);
    video.width=portrait?1080:1920;
    video.height=portrait?1920:1080;
    error.href=src;
    error.hidden=true;
    if(video.getAttribute('src')!==src||video.error)video.src=src;
    startFilm();
  });
  dialog.addEventListener('close',()=>{
    video.pause();
    if(video.readyState)video.currentTime=0;
    if(document.fullscreenElement===screen)document.exitFullscreen();
  });
  screen.addEventListener('pointermove',revealControls);
  screen.addEventListener('pointerdown',revealControls);
  screen.addEventListener('focusin',revealControls);
  dialog.addEventListener('keydown',event=>{
    revealControls();
    if(event.target.closest('button,input'))return;
    if(event.key===' '||event.key==='Enter'){
      event.preventDefault();
      togglePlayback();
    }else if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();
      video.currentTime=Math.max(0,video.currentTime+(event.key==='ArrowLeft'?-5:5));
    }
  });
  play.onclick=video.onclick=togglePlayback;
  video.onpause=video.onplay=video.onended=updatePlayer;
  video.onerror=()=>{error.hidden=false};
  video.ontimeupdate=()=>{
    const t=video.currentTime;
    seek.value=t;
    seek.style.setProperty('--fill',100*t/seek.max+'%');
    screen.querySelector('.time').textContent='0:'+String(Math.floor(t)).padStart(2,'0');
    seek.setAttribute('aria-valuetext',Math.floor(t)+' seconds');
  };
  seek.oninput=()=>{video.currentTime=Number(seek.value)};
  sound.onclick=()=>{video.muted=!video.muted};
  video.onvolumechange=()=>{
    sound.setAttribute('aria-label',video.muted?'Unmute':'Mute');
    screen.classList.toggle('muted',video.muted);
  };
  cc.onclick=()=>{
    const captions=video.textTracks[0];
    const enable=captions.mode!=='showing';
    captions.mode=enable?'showing':'disabled';
    cc.setAttribute('aria-pressed',String(enable));
    screen.classList.toggle('captions',enable);
  };
  full.hidden=!document.fullscreenEnabled&&!video.webkitEnterFullscreen;
  full.onclick=async()=>{
    try{
      if(document.fullscreenElement===screen)await document.exitFullscreen();
      else if(document.fullscreenEnabled)await screen.requestFullscreen();
      else video.webkitEnterFullscreen();
    }catch{revealControls()}
  };
  screen.onfullscreenchange=()=>full.setAttribute('aria-label',
    document.fullscreenElement===screen?'Exit full screen':'Full screen');
}
setupFilm();
