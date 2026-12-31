import createModule from './lib/wlibraw.js'
import {createBindings} from './lib/api.js'
import {WLibRawFile} from './lib/file.js'

export async function develop(buffer, {whiteBalance='camera', exposure=0, highlight=2, autoBright=true}={}) {
  if (!buffer.byteLength) throw Error('The RAW file is empty.')
  const options = {
    outputBps: 16, outputColor: 1, gamma: [2.4, 12.92],
    useCameraWb: whiteBalance === 'camera', useAutoWb: whiteBalance === 'auto',
    noAutoBright: !autoBright, brightness: 2 ** Math.max(-8, Math.min(8, exposure)),
    highlightMode: Math.max(0, Math.min(9, Math.round(highlight))),
  }
  const bytes = new Uint8Array(buffer)
  if (bytes[0] === 70 && bytes[1] === 79 && bytes[2] === 86 && bytes[3] === 98) {
    return developX3F(bytes, options)
  }
  const module = await createModule()
  const file = WLibRawFile.open(module, createBindings(module), bytes)
  try {
    const image = file.decode(options)
    try {
      return image.toPixels()
    } finally { image.free() }
  } finally { file.close() }
}

// Sigma's FOVb files need a build with the optional X3F decoder enabled.
// Use LibRaw's C ABI directly. Input bytes are kept alive until libraw_close.
async function developX3F(bytes, options) {
  const {default: create} = await import('./foveon/libraw.mjs')
  const lib = await create()
  const raw = lib._libraw_init(0), input = lib._malloc(bytes.length), error = lib._malloc(4)
  function check(code) {
    if(code) throw Object.assign(Error('LibRaw could not process the X3F file (' + code + ').'), {code})
  }
  let output
  try {
    if (!raw || !input || !error) throw Error('Not enough memory for this RAW file.')
    lib.HEAPU8.set(bytes, input)
    check(lib._libraw_open_buffer(raw, input, bytes.length))
    lib._libraw_set_output_bps(raw, 16)
    lib._libraw_set_output_color(raw, 1)
    lib._libraw_set_gamma(raw, 0, 1/2.4)
    lib._libraw_set_gamma(raw, 1, 12.92)
    lib._libraw_set_use_camera_wb(raw, Number(options.useCameraWb))
    lib._libraw_set_no_auto_bright(raw, Number(options.noAutoBright))
    lib._libraw_set_bright(raw, options.brightness)
    lib._libraw_set_highlight(raw, options.highlightMode)
    check(lib._libraw_unpack(raw))
    check(lib._libraw_dcraw_process(raw))
    output = lib._libraw_dcraw_make_mem_image(raw, error)
    if (!output) check(new DataView(lib.HEAPU8.buffer).getInt32(error,true) || -1)
    // Header fields follow libraw_processed_image_t in libraw_types.h.
    const info = new DataView(lib.HEAPU8.buffer, output, 16)
    const height = info.getUint16(4,true), width = info.getUint16(6,true)
    const colors = info.getUint16(8,true), bits = info.getUint16(10,true)
    const length = info.getUint32(12,true)
    if (length !== width*height*colors*2 || bits !== 16) throw Error('Invalid X3F output.')
    const data = new Uint16Array(lib.HEAPU8.buffer,output+16,length/2).slice()
    return {width,height,colors,bits,data}
  } finally {
    if(output) lib._libraw_dcraw_clear_mem(output)
    if(raw) lib._libraw_close(raw)
    if(input) lib._free(input)
    if(error) lib._free(error)
  }
}

const crcTable = Uint32Array.from({length:256}, (_,n) => {
  for (let b=0;b<8;b++) n=(n&1 ? 0xedb88320 : 0) ^ (n>>>1)
  return n
})

function chunk(type, data = new Uint8Array(0)) {
  const header = new Uint8Array(8), trailer = new Uint8Array(4)
  new DataView(header.buffer).setUint32(0, data.length)
  let crc = 0xffffffff
  for(let j=0;j<4;j++) {
    const v=header[4+j]=type.charCodeAt(j)
    crc=crcTable[(crc ^ v)&255] ^ (crc>>>8)
  }
  for(let j=0;j<data.length;j++) crc=crcTable[(crc ^ data[j])&255] ^ (crc>>>8)
  new DataView(trailer.buffer).setUint32(0,crc^0xffffffff)
  return [header,data,trailer]
}

// Preserve all 16 developed bits until the browser loads the image. Stream
// rows in bounded batches rather than allocating a second full-size frame.
export async function encodePNG({data,width,height,colors,bits}) {
  if (bits!==16 || ![1,3].includes(colors) || data.length!==width*height*colors) {
    throw Error('Invalid RAW decoder output.')
  }
  const stride = width * colors
  const header = new Uint8Array(13)
  const size = new DataView(header.buffer)
  size.setUint32(0,width)
  size.setUint32(4,height)
  header[8]=bits
  header[9]=colors===1 ? 0 : 2
  const parts = [Uint8Array.of(137,80,78,71,13,10,26,10),
    ...chunk('IHDR',header), ...chunk('sRGB',Uint8Array.of(0))]
  let start=0
  const rows=new ReadableStream({
    pull(controller) {
      const count=Math.min(32,height-start)
      const buf=new Uint8Array(count*(1+stride*2))
      let offset=0
      for(let y=start;y<start+count;y++) {
        buf[offset++]=1 // Sub filter subtracts each left neighbour's bytes.
        for(let i=y*stride;i<(y+1)*stride;i++) {
          const v=data[i],left=i-y*stride>=colors?data[i-colors]:0
          buf[offset++]=(v>>>8)-(left>>>8)
          buf[offset++]=v-left
        }
      }
      controller.enqueue(buf)
      start+=count
      if(start===height) controller.close()
    }
  })
  const compressed=rows.pipeThrough(new CompressionStream('deflate')).getReader()
  while(true) {
    const {done,value}=await compressed.read()
    if(done) break
    parts.push(...chunk('IDAT',value))
  }
  return new Blob([...parts,...chunk('IEND')], {type:'image/png'})
}
