// Teleo Code v1. This is the optical form of the existing short-lived PIN,
// NOT an authentication token. The relay still checks expiry, rate limit,
// same network and host approval. Ordinary QR remains the full-token fallback.
export const TELEO_SYNC = 0xd12e9b47;
export const TELEO_MASKS = [0x6d5c913a, 0xa73920c5, 0x18d4eb72, 0xc5927e19, 0x3b0fa6d8];
export const TELEO_RADII = [70, 88, 106, 124, 142, 158];
export function teleoPacket(code: string): number {
  if (!/^\d{4}$/.test(code)) throw new Error("invalid PIN");
  const upper = 0x8000 | Number(code);
  let crc = 0xffff;
  for (const byte of [0x54, 0x31, upper >>> 8, upper & 255]) {
    crc ^= byte << 8;
    for (let j = 0; j < 8; j++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return ((upper << 16) | crc) >>> 0;
}
export function teleoCodeSVG(code: string): string {
  const packet = teleoPacket(code);
  const words = [TELEO_SYNC, ...TELEO_MASKS.map(mask => (packet ^ mask) >>> 0)];
  let art = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 340" width="1020" height="1020"><circle cx="170" cy="170" r="170" fill="white"/>';
  const point = (r: number, a: number) => [170 + r * Math.cos(a), 170 + r * Math.sin(a)].map(v => v.toFixed(3)).join(" ");
  for (let ring = 0; ring < words.length; ring++) {
    const word = words[ring];
    const r = TELEO_RADII[ring];
    const bit = (i: number) => (word >>> (31 - ((i + 32) % 32))) & 1;
    // Adjacent equal bits become a continuous arc; each run has rounded ends.
    // An angular gap is retained only at transitions, so every slot centre is readable.
    let first = 0;
    while (first < 32 && bit(first) === bit(first - 1)) first++;
    if (first === 32) first = 0;
    for (let i = 0; i < 32;) {
      const startIndex = first + i;
      const value = bit(startIndex);
      let count = 1;
      while (i + count < 32 && bit(startIndex + count) === value) count++;
      const unit = Math.PI / 16, gap = 0.055;
      const start = (startIndex - 0.5) * unit + gap;
      const end = (startIndex + count - 0.5) * unit - gap;
      art += '<path d="M ' + point(r, start) + ' A ' + r + ' ' + r + ' 0 ' + (end-start > Math.PI ? 1 : 0) + ' 1 ' + point(r,end) + '" stroke="' + (value ? "#111215" : "#a7a8ae") + '" stroke-width="8.2" stroke-linecap="round" fill="none"/>';
      i += count;
    }
  }
  return art + '<circle cx="170" cy="170" r="53" fill="#111215"/><text x="170" y="179" fill="white" font-family="Helvetica Neue,Arial,sans-serif" font-size="27" font-weight="700" text-anchor="middle" letter-spacing="-1.5">Teleo.</text></svg>';
}
export function makeTeleoCode(code: string): string {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(teleoCodeSVG(code));
}
