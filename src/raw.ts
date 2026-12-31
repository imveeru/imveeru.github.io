// LibRaw identifies files by their contents. These suffixes make camera formats
// visible in native file pickers even where the OS has no matching MIME type.
export const rawExtensions = [
  '3fr',
  'ari',
  'arq',
  'arw',
  'bay',
  'bmq',
  'cap',
  'cine',
  'cr2',
  'cr3',
  'crw',
  'cs1',
  'dc2',
  'dcr',
  'dcs',
  'dng',
  'drf',
  'erf',
  'fff',
  'gpr',
  'ia',
  'iiq',
  'k25',
  'kc2',
  'kdc',
  'mdc',
  'mef',
  'mos',
  'mrw',
  'nef',
  'nrw',
  'obm',
  'orf',
  'ori',
  'pef',
  'ptx',
  'pxn',
  'qtk',
  'r3d',
  'raf',
  'raw',
  'rdc',
  'rw2',
  'rwl',
  'rwz',
  'sr2',
  'srf',
  'srw',
  'sti',
  'x3f',
]

export function isRaw(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return (
    rawExtensions.includes(extension) ||
    /^image\/(?:x-)?(?:adobe-dng|dng|raw|(?:[a-z0-9]+-)+(?:raw|cr[23w]|nef|raf|orf|arw|rw2|pef|srw|x3f))$/i.test(
      file.type,
    )
  )
}

export type RawOptions = {
  whiteBalance?: 'camera' | 'auto' | 'daylight'
  exposure?: number
  highlight?: number
  autoBright?: boolean
}

/** A dedicated worker releases its WASM heap after every decode. */
export function decodeRaw(file: File, options: RawOptions = {}): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(import.meta.env.BASE_URL + 'raw/worker.js', { type: 'module' })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.image instanceof Blob) resolve(data.image)
      else reject(new Error(data.error || 'RAW processing failed.'))
    }
    worker.onerror = worker.onmessageerror = () => {
      worker.terminate()
      reject(new Error('Cannot start the local RAW decoder. Check WebAssembly support and available memory.'))
    }
    // The worker reads the File directly. Only a file handle crosses the thread boundary.
    worker.postMessage({ file, options })
  })
}
