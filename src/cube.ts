export type Cube = { size: number; values: number[]; lo: number[]; hi: number[]; name: string }
export function parseCube(text: string, name: string): Cube {
  const file: Cube = { size: 0, values: [], lo: [0, 0, 0], hi: [1, 1, 1], name }
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split('#')[0].trim().split(/\s+/)
    if (!cells[0] || cells[0] === 'TITLE') continue
    if (cells[0] === 'LUT_3D_SIZE') {
      file.size = Number(cells[1])
      if (!Number.isInteger(file.size) || file.size < 2 || file.size > 128)
        throw Error('Choose a 3D LUT from 2 to 128 samples per axis.')
    } else if (cells[0] === 'DOMAIN_MIN' || cells[0] === 'DOMAIN_MAX') {
      const nums = cells.slice(1).map(Number)
      if (nums.length !== 3 || !nums.every(Number.isFinite)) throw Error('Malformed LUT domain')
      if (cells[0] === 'DOMAIN_MIN') file.lo = nums
      else file.hi = nums
    } else {
      const nums = cells.map(Number)
      if (nums.length !== 3 || !nums.every(Number.isFinite)) throw Error('Choose a valid 3D .cube LUT.')
      file.values.push(...nums)
    }
  }
  if (!file.size || file.values.length !== 3 * file.size ** 3 || file.lo.some((v, k) => v >= file.hi[k]))
    throw Error('Incomplete LUT or invalid input domain.')
  return file
}
