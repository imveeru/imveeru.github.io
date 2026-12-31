declare module 'heic-decode' {
  const decode: (x: {
    buffer: Uint8Array
  }) => Promise<{ data: Uint8ClampedArray; width: number; height: number }>
  export default decode
}
