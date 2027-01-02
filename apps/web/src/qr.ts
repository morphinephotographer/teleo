import QRCode from "qrcode";

/**
 * Round Teleo invitation: an ordinary ISO QR inside a circular, Apple-Pay-
 * inspired visual surround. No custom decoder, logos over data, or remote
 * QR service. The entire four-module square quiet zone remains untouched.
 */
export async function makeInvitationQR(url: string) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
  const size = modules.size;
  const margin = 4;
  const scale = 12;
  const quietSide = size + margin * 2;
  const half = quietSide / 2;
  const radius = Math.ceil(Math.SQRT2 * half + 3.5);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = radius * 2 * scale;
  const context = canvas.getContext("2d");
  if (!context) throw Error("QR canvas unavailable");
  context.scale(scale, scale);
  context.translate(radius, radius);

  // A high-contrast white circular field on either app theme.
  context.fillStyle = "#fff";
  context.beginPath();
  context.arc(0, 0, radius, 0, 2 * Math.PI);
  context.fill();

  // Discontinuous radial strokes suggest the reference, but are decoration,
  // not encoded bits. Clip *outside* the ISO-required quiet square.
  context.save();
  context.beginPath();
  context.rect(-radius, -radius, 2 * radius, 2 * radius);
  context.rect(-half, -half, quietSide, quietSide);
  context.clip("evenodd");
  context.lineCap = "round";
  const rings = [
    { r: half + 1.95, segments: 15, phase: 0.15, w: 1.08 },
    { r: half + 5.0, segments: 18, phase: 0.05, w: 1.14 },
    { r: radius - 2.0, segments: 24, phase: 0.12, w: 1.12 },
  ].filter((ring, index, list) => index === 0 || ring.r > list[index - 1].r + 1.8);
  for (const [index, ring] of rings.entries()) {
    context.lineWidth = ring.w;
    const step = (Math.PI * 2) / ring.segments;
    for (let segment = 0; segment < ring.segments; segment++) {
      const start = segment * step + ring.phase;
      const span = step * ([0.49, 0.72, 0.53, 0.81, 0.65][(segment * 3 + index) % 5]);
      // Skip a whole dash rather than chopping its rounded ends at the quiet square.
      const clear = Array.from({ length: 25 }, (_, i) => start + (span * i) / 24).every(
        (angle) => Math.max(Math.abs(Math.cos(angle) * ring.r), Math.abs(Math.sin(angle) * ring.r)) >= half + ring.w / 2 + 0.25,
      );
      if (!clear) continue;
      context.strokeStyle = ["#777", "#a5a5a5", "#555", "#929292"][(segment + index * 2) % 4];
      context.beginPath();
      context.arc(0, 0, ring.r, start, start + span);
      context.stroke();
    }
  }
  context.restore();

  // The square (including quiet area) is always solid white. Keep original
  // data, timing, alignment, format, version and finder patterns intact.
  context.fillStyle = "#fff";
  context.fillRect(-half, -half, quietSide, quietSide);
  context.save();
  context.translate(-size / 2, -size / 2);
  context.fillStyle = "#090909";
  const finders = [[0, 0], [size - 7, 0], [0, size - 7]];
  const inFinder = (row: number, col: number) =>
    finders.some(([x, y]) => col >= x && col < x + 7 && row >= y && row < y + 7);
  const rounded = (x: number, y: number, width: number, height: number, corner: number) => {
    if (typeof context.roundRect !== "function") {
      context.fillRect(x, y, width, height);
      return;
    }
    context.beginPath();
    context.roundRect(x, y, width, height, corner);
    context.fill();
  };
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!modules.get(row, col) || inFinder(row, col)) continue;
      if (modules.isReserved(row, col)) context.fillRect(col, row, 1, 1);
      else rounded(col, row, 1, 1, 0.24);
    }
  }
  for (const [x, y] of finders) {
    context.fillStyle = "#090909";
    rounded(x, y, 7, 7, 1.0);
    context.fillStyle = "#fff";
    rounded(x + 1, y + 1, 5, 5, 0.65);
    context.fillStyle = "#090909";
    rounded(x + 2, y + 2, 3, 3, 0.54);
  }
  context.restore();
  return canvas.toDataURL("image/png");
}
