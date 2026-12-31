import { develop, encodePNG } from './develop.js'

self.onmessage = async ({data: {file, options}}) => {
  try {
    const pixels = await develop(await file.arrayBuffer(), options)
    const image = await encodePNG(pixels)
    self.postMessage({image})
  } catch (err) {
    const message = err?.code === -2
      ? 'This camera model or RAW compression is not supported by the local LibRaw build.'
      : 'RAW development failed. ' + (err?.message || 'Check the file and available device memory.')
    self.postMessage({error: message})
  }
}
