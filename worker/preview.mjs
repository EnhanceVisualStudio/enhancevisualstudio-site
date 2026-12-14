// Rebuild a PNG from bounded RGB pixels. No client filenames, metadata or file
// structures reach the mailbox. PNG integers and checksums are big endian.
function uint32(n) {
  return Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
}
function chunk(tag, bytes) {
  const body = new Uint8Array(4 + bytes.length);
  body.set(new TextEncoder().encode(tag));
  body.set(bytes, 4);
  let crc = -1;
  for (const byte of body) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return [uint32(bytes.length), body, uint32(~crc)];
}
export async function preview({width, height, pixels}, index) {
  if (![width,height].every(n => Number.isInteger(n) && n > 0 && n <= 480) ||
      typeof pixels !== "string" || pixels.length !== width * height * 4) throw Error();
  const rgb = atob(pixels);
  const stride = width * 3;
  if (rgb.length !== height * stride) throw Error();
  const scan = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < stride; x++) scan[y * (stride+1) + x + 1] = rgb.charCodeAt(y * stride + x);
  }
  const compressed = new Blob([scan]).stream().pipeThrough(new CompressionStream("deflate"));
  const png = new Blob([
    Uint8Array.of(137,80,78,71,13,10,26,10),
    ...chunk("IHDR", Uint8Array.of(...uint32(width), ...uint32(height), 8,2,0,0,0)),
    ...chunk("IDAT", new Uint8Array(await new Response(compressed).arrayBuffer())),
    ...chunk("IEND", new Uint8Array()),
  ]);
  return {filename: "reference-" + (index+1) + ".png", type:"image/png", disposition:"attachment", content: await png.arrayBuffer()};
}
