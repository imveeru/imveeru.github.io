// PDF pages use the same flattened composition as the editor. Each media
// box is expressed in physical points, independent of raster resolution.
const Files=(()=>{
  const encode=s=>new TextEncoder().encode(s);
  function pdf(frames){
    const parts=[],offsets=[0];let length=0;
    const append=b=>{if(typeof b==='string')b=encode(b);parts.push(b);length+=b.size??b.length};
    function object(id,s,stream){
      offsets[id]=length;
      append(id+' 0 obj\n'+s);
      if(stream){append('\nstream\n');append(stream);append('\nendstream')}
      append('\nendobj\n');
    }
    append('%PDF-1.4\n%');append(new Uint8Array([213,207,216,246,10]));
    object(1,'<< /Type /Catalog /Pages 2 0 R >>');
    object(2,'<< /Type /Pages /Count '+frames.length+' /Kids ['+frames.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
    frames.forEach(({blob,w,h,width,height},i)=>{
      const id=3+i*3,W=w.toFixed(4),H=h.toFixed(4);
      object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /XObject << /PageImage '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
      object(id+1,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+blob.size+' >>',blob);
      const data=encode('q\n'+W+' 0 0 '+H+' 0 0 cm\n/PageImage Do\nQ');
      object(id+2,'<< /Length '+data.length+' >>',data);
    });
    const xref=length;append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
    for(const n of offsets.slice(1))append((''+n).padStart(10,'0')+' 00000 n \n');
    append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
    return new Blob(parts,{type:'application/pdf'});
  }
  // JPEG and PNG are already compressed. ZIP store mode avoids additional
  // compression and preserves the exact single-page image bytes.
  const table=Uint32Array.from({length:256},(_,n)=>{
    for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n;
  });
  function crc32(a){let v=-1;for(const x of a)v=table[(v^x)&255]^(v>>>8);return (v^-1)>>>0}
  async function zip(frames,type){
    const parts=[],index=[];let offset=0,total=0;
    for(const {blob,num} of frames){
      const buffer=new Uint8Array(await blob.arrayBuffer());
      const name=encode('Page-'+String(num).padStart(3,'0')+'.'+type);
      const head=new DataView(new ArrayBuffer(30));head.setUint32(0,0x04034b50,true);
      head.setUint16(4,20,true);head.setUint16(12,0x21,true);
      head.setUint32(14,crc32(buffer),true);
      head.setUint32(18,blob.size,true);head.setUint32(22,blob.size,true);head.setUint16(26,name.length,true);
      const record=new DataView(new ArrayBuffer(46));
      record.setUint32(0,0x02014b50,true);record.setUint16(4,20,true);
      new Uint8Array(record.buffer,6,26).set(new Uint8Array(head.buffer,4));
      record.setUint32(42,offset,true);
      index.push(record,name);parts.push(head,name,blob);
      offset+=30+blob.size+name.length;total+=46+name.length;
      if(offset>0xffffffff)throw Error('This archive exceeds 4 GB. Export fewer pages at once.');
    }
    const tail=new DataView(new ArrayBuffer(22));tail.setUint32(0,0x06054b50,true);
    tail.setUint16(8,frames.length,true);tail.setUint16(10,frames.length,true);
    tail.setUint32(12,total,true);tail.setUint32(16,offset,true);
    return new Blob([...parts,...index,tail],{type:'application/zip'});
  }
  function download(file,name){
    const a=document.createElement('a');a.href=URL.createObjectURL(file);
    a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  // Browsers normally mark canvas rasters as 96 dpi. Rewrite density
  // metadata so image editors see the same physical dimensions as the PDF.
  async function density(blob,type,dpi){
    if(type==='jpg'){
      const data=new Uint8Array(await blob.slice(0,20).arrayBuffer());
      if(String.fromCharCode(...data.slice(6,10))==='JFIF'){
        data[13]=1;data[14]=data[16]=dpi>>8;data[15]=data[17]=dpi&255;
        return new Blob([data,blob.slice(20)],{type:blob.type});
      }
      return blob;
    }
    const chunk=new DataView(new ArrayBuffer(21));
    chunk.setUint32(0,9);chunk.setUint32(4,0x70485973);
    chunk.setUint32(8,Math.round(dpi/.0254));chunk.setUint32(12,Math.round(dpi/.0254));
    chunk.setUint8(16,1);chunk.setUint32(17,crc32(new Uint8Array(chunk.buffer,4,13)));
    let pos=33;
    // Remove an existing pHYs chunk anywhere before IDAT.
    const start=new DataView(await blob.slice(0,65536).arrayBuffer());
    let skip=0;
    while(pos+8<start.byteLength){
      const id=start.getUint32(pos+4);
      if(id===0x49444154)break;
      if(id===0x70485973){skip=12+start.getUint32(pos);break}
      pos+=12+start.getUint32(pos);
    }
    return new Blob([blob.slice(0,33),chunk,blob.slice(33,pos),blob.slice(pos+skip)],{type:blob.type});
  }
  async function render(canvas,p,doc,res,shot=null,signal){
    if(shot===null)Layout.render(canvas,p,doc,res);
    else await Camera.render(canvas,p,doc,res,shot,signal);
  }
  async function build(doc,sheets,format,dpi,progress,signal,shot=null){
    const canvas=document.createElement('canvas'),frames=[];
    const type=format==='png'?'png':'jpg';
    for(const p of sheets){
      progress(frames.length+1,sheets.length);
      await new Promise(resolve=>setTimeout(resolve,18));
      if(signal.aborted)return;
      await render(canvas,p,doc,dpi/72,shot,signal);
      if(signal.aborted)return;
      const raw=await new Promise(resolve=>canvas.toBlob(resolve,type==='png'?'image/png':'image/jpeg',.96));
      if(!raw)throw Error('Not enough memory. Try a lower resolution.');
      const blob=await density(raw,type,dpi);
      frames.push({blob,w:p.w,h:p.h,num:p.index+1,width:canvas.width,height:canvas.height});
    }
    canvas.width=canvas.height=1;
    if(signal.aborted)return;
    if(format==='pdf')return pdf(frames);
    if(frames.length===1)return frames[0].blob;
    return zip(frames,type);
  }
  return {download,build,render};
})();
