/** 1200×630 PNG. Drawn in the Worker without a Node canvas. */

const WIDTH = 1200;
const HEIGHT = 630;

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc);
  return out;
}

function rect(pixels: Uint8Array, x: number, y: number, w: number, h: number, color: [number, number, number]) {
  for (let yy = y; yy < y + h && yy < HEIGHT; yy++) {
    if (yy < 0) continue;
    for (let xx = x; xx < x + w && xx < WIDTH; xx++) {
      if (xx < 0) continue;
      const i = (yy * WIDTH + xx) * 3;
      pixels[i] = color[0];
      pixels[i + 1] = color[1];
      pixels[i + 2] = color[2];
    }
  }
}

export async function renderCardPng(label: string): Promise<Uint8Array> {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 3);
  pixels.fill(0);
  rect(pixels, 0, 0, WIDTH, 8, [255, 176, 32]);
  rect(pixels, 80, 220, 280, 28, [231, 233, 234]);
  rect(pixels, 80, 270, Math.min(900, 40 + Math.min(label.length, 80) * 8), 18, [113, 118, 123]);
  const raw = new Uint8Array((WIDTH * 3 + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    const row = y * (WIDTH * 3 + 1);
    raw[row] = 0;
    raw.set(pixels.subarray(y * WIDTH * 3, (y + 1) * WIDTH * 3), row + 1);
  }
  const compressed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, WIDTH);
  view.setUint32(4, HEIGHT);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [signature, chunk("IHDR", ihdr), chunk("IDAT", compressed), chunk("IEND", new Uint8Array())];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}
