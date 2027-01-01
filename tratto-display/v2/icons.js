const Icons=(()=>{
  const strokes={
    type:'M4 8V5h16v3M12 5v14M8.5 19h7',
    pencil:'m4 15-1 6 6-1L20 9c1.6-1.6 1.3-3.2-.2-4.7S16.6 2.5 15 4Zm9-9 5 5M4 15l5 5',
    erase:'m9 20-5.6-5.6a2 2 0 0 1 0-2.8l8.3-8.2a2 2 0 0 1 2.8 0l6 6a2 2 0 0 1 0 2.8L12.7 20H9Zm-2-12 8.8 8.8M10 20h11',
    down:'m6.5 9 5.5 5.5L17.5 9', up:'m6 15 6-6 6 6',check:'m4 12 5 5L20 6',
    undo:'M4 10h10a6 6 0 0 1 0 12h-3M9 5l-5 5 5 5',
    redo:'M20 10H10a6 6 0 0 0 0 12h3m2-17 5 5-5 5',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
    cloud:'M6 18a5 5 0 0 1-.5-10A7 7 0 0 1 19 9a4.7 4.7 0 0 1-.5 9M8.8 14.4l2 2.1 4.7-5',
    plus:'M5 12h14M12 5v14',minus:'M5 12h14',x:'m6 6 12 12M18 6 6 18',
    sliders:'M3 7h4m5 0h9M3 17h10m5 0h3M7 7a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0m6 10a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0',
    pages:'M9 3h10q1 0 1 1v12q0 1-1 1H9q-1 0-1-1V4q0-1 1-1ZM4 7v13q0 1 1 1h10',
    shuffle:'M3 6h2c5.5 0 7.5 12 12 12h4m-3.5-3.5L21 18l-3.5 3.5M3 18h2c1.8 0 3.3-1.3 4.6-3.1M14.6 8Q16 6 18 6h3m-3.5-3.5L21 6l-3.5 3.5',
    underline:'M6.5 4v7a5.5 5.5 0 0 0 11 0V4M5 21h14',
    strike:'M17 7Q16 4 12 4C6.6 4 5.8 9 10 10.2M4 12h16m-6.3 1.7C18.5 15 18 20 12 20q-4.7 0-5.6-3.3',
    portrait:'M6.5 3h11q1 0 1 1v16q0 1-1 1h-11q-1 0-1-1V4q0-1 1-1Z',
    landscape:'M4 5.5h16q1 0 1 1v11q0 1-1 1H4q-1 0-1-1v-11q0-1 1-1Z',
    trash:'M3 6h18M9 6V3h6v3M5.5 6l1 14q.2 1 1.5 1h8q1.3 0 1.5-1l1-14M10 10v7m4-7v7',
    break:'M5 8V4h14v4M5 16v4h14v-4M2 12h4m4 0h4m4 0h4',
    open:'M3 18V5h6l2 3h9v3M2 19l3-8h17l-3 8H2Z',
    file:'M6 3h8l5 5v13H5V3h1m7 0v6h6',
    save:'M3 3h14l4 4v14H3V3Zm5 0v6h8V3M7 21v-7h10v7',
    sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0'
  };
  function svg(k){
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+strokes[k]+'"/></svg>';
  }
  for(const el of document.querySelectorAll('[data-i]'))el.innerHTML=svg(el.dataset.i);
  return {svg};
})();
