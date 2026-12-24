/**
 * The QR code of a link, the one size it needs: version 2 (25 x 25), error correction M, 26 bytes at most.
 * ISO/IEC 18004, with the mask fixed: any mask reads, the choice only evens out the pattern.
 */
const SIZE = 25;
const DATA = 28;
const ECC = 16;
const MASK = (row: number, col: number) => (row + col) % 2 === 0;
/** Level M with mask 0, already protected and masked as the standard says. */
const FORMAT = 0b101010000010010;

const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = x & 128 ? (x << 1) ^ 0x11d : x << 1;
}
const times = (a: number, b: number): number => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function correction(data: readonly number[]): number[] {
  let generator = [1];
  for (let i = 0; i < ECC; i++) generator = [...generator, 0].map((c, j) => c ^ times(generator[j - 1] ?? 0, EXP[i]!));
  const rest = [...data, ...new Array<number>(ECC).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i]!;
    generator.forEach((c, j) => (rest[i + j]! ^= times(c, lead)));
  }
  return rest.slice(data.length);
}

/** The dark modules of [text] (ASCII), row by row, without the quiet zone. */
export function qrCode(text: string): boolean[][] {
  if (text.length > DATA - 2) throw new RangeError('too long for this QR code');
  const bits = [0b0100, text.length].map((n, i) => n.toString(2).padStart(i ? 8 : 4, '0')).join('') + [...text].map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join('') + '0000';
  const data = (bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < DATA; i++) data.push(i % 2 ? 0x11 : 0xec);
  const stream = [...data, ...correction(data)].map((b) => b.toString(2).padStart(8, '0')).join('');

  const cells: (boolean | undefined)[][] = Array.from({ length: SIZE }, () => new Array<boolean | undefined>(SIZE).fill(undefined));
  const square = (row: number, col: number, reach: number, dark: (d: number) => boolean) => {
    for (let r = -reach; r <= reach; r++) for (let c = -reach; c <= reach; c++) if (cells[row + r] && col + c >= 0 && col + c < SIZE) cells[row + r]![col + c] = dark(Math.max(Math.abs(r), Math.abs(c)));
  };
  for (const [r, c] of [[3, 3], [3, SIZE - 4], [SIZE - 4, 3]] as const) square(r, c, 4, (d) => d !== 2 && d !== 4);
  square(SIZE - 7, SIZE - 7, 2, (d) => d !== 1);
  for (let i = 8; i < SIZE - 8; i++) cells[6]![i] = cells[i]![6] = i % 2 === 0;
  for (let i = 0; i < 15; i++) {
    const dark = ((FORMAT >> i) & 1) === 1;
    cells[i < 6 ? i : i < 8 ? i + 1 : SIZE - 15 + i]![8] = dark;
    cells[8]![i < 8 ? SIZE - 1 - i : i === 8 ? 7 : 14 - i] = dark;
  }
  cells[SIZE - 8]![8] = true;

  let at = 0;
  for (let right = SIZE - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < SIZE; i++) {
      const row = up ? SIZE - 1 - i : i;
      for (const col of [right, right - 1]) if (cells[row]![col] === undefined) cells[row]![col] = (stream[at++] === '1') !== MASK(row, col);
    }
  }
  return cells as boolean[][];
}
