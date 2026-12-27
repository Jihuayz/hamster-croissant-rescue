// Hamster vs. croissant: the wordless rescue.
//
// One wordless comedy picture, drawn pixel by pixel in code: a tiny
// determined hamster leaning back with both paws on a rope, dragging
// a croissant bigger than itself across a cozy kitchen counter. No
// speech, no captions, no lettering anywhere — the gag is the size
// difference, the skid marks, the sweat drops and the crumb trail.
//
// Deterministic, standard library only, no network, no image model.
// The raster helpers below (rotated ellipses, thick strokes, filled
// polygons, alpha blending) paint a 1024x1024 RGB canvas, which is
// then encoded as a PNG with node:zlib. Same code, same picture,
// byte for byte, on every run.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 3);

type RGB = [number, number, number];

function blend(x: number, y: number, [r, g, b]: RGB, alpha = 1): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = Math.round(px[i] * (1 - alpha) + r * alpha);
  px[i + 1] = Math.round(px[i + 1] * (1 - alpha) + g * alpha);
  px[i + 2] = Math.round(px[i + 2] * (1 - alpha) + b * alpha);
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB, alpha = 1): void {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) blend(x, y, c, alpha);
}

/** Vertical gradient band, top colour to bottom colour. */
function gradient(y0: number, y1: number, top: RGB, bottom: RGB): void {
  for (let y = y0; y < y1; y++) {
    const t = (y - y0) / Math.max(1, y1 - y0);
    const c: RGB = [
      Math.round(top[0] + (bottom[0] - top[0]) * t),
      Math.round(top[1] + (bottom[1] - top[1]) * t),
      Math.round(top[2] + (bottom[2] - top[2]) * t),
    ];
    fillRect(0, y, W, y + 1, c);
  }
}

/** Filled ellipse, optionally rotated (radians). */
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0, alpha = 1): void {
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  const ext = Math.ceil(Math.max(rx, ry)) + 2;
  for (let y = Math.floor(cy - ext); y <= cy + ext; y++) {
    for (let x = Math.floor(cx - ext); x <= cx + ext; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * cos - dy * sin) / rx;
      const v = (dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) blend(x, y, c, alpha);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, alpha = 1): void {
  ellipse(cx, cy, r, r, c, 0, alpha);
}

/** Thick round-capped stroke between two points. */
function stroke(x0: number, y0: number, x1: number, y1: number, width: number, c: RGB, alpha = 1): void {
  const minX = Math.floor(Math.min(x0, x1) - width);
  const maxX = Math.ceil(Math.max(x0, x1) + width);
  const minY = Math.floor(Math.min(y0, y1) - width);
  const maxY = Math.ceil(Math.max(y0, y1) + width);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len2));
      const ex = x - (x0 + t * dx);
      const ey = y - (y0 + t * dy);
      if (ex * ex + ey * ey <= (width / 2) * (width / 2)) blend(x, y, c, alpha);
    }
  }
}

/** Stroke along a quadratic bezier, sampled into short segments. */
function curve(
  x0: number, y0: number, cx: number, cy: number, x1: number, y1: number,
  width: number, c: RGB, alpha = 1,
): void {
  let prevX = x0;
  let prevY = y0;
  for (let i = 1; i <= 40; i++) {
    const t = i / 40;
    const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
    const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
    stroke(prevX, prevY, x, y, width, c, alpha);
    prevX = x;
    prevY = y;
  }
}

/** Filled polygon (even-odd), points as [x, y] pairs. */
function polygon(points: [number, number][], c: RGB, alpha = 1): void {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) blend(x, y, c, alpha);
    }
  }
}

// Palette: warm morning kitchen.
const WALL_TOP: RGB = [252, 236, 205];
const WALL_LOW: RGB = [243, 214, 170];
const WOOD: RGB = [176, 116, 66];
const WOOD_DARK: RGB = [140, 86, 46];
const CABINET: RGB = [122, 158, 140];
const CABINET_DARK: RGB = [96, 130, 113];
const CROISSANT: RGB = [222, 152, 62];
const CROISSANT_LIGHT: RGB = [244, 190, 96];
const CROISSANT_DARK: RGB = [176, 104, 38];
const FUR: RGB = [238, 176, 110];
const FUR_LIGHT: RGB = [252, 226, 188];
const FUR_DARK: RGB = [196, 128, 72];
const INK: RGB = [74, 48, 32];

// --- Room -------------------------------------------------------------
gradient(0, 700, WALL_TOP, WALL_LOW);

// Window, top left, with morning light and a plant on the sill.
fillRect(70, 60, 400, 430, [255, 248, 230]);
fillRect(90, 80, 380, 410, [190, 224, 238]);
circle(150, 150, 42, [255, 214, 110]);
ellipse(290, 150, 70, 26, [255, 255, 255], 0, 0.9);
ellipse(200, 300, 90, 30, [255, 255, 255], 0, 0.75);
fillRect(225, 80, 245, 410, [255, 248, 230]);
fillRect(90, 235, 380, 255, [255, 248, 230]);
fillRect(60, 425, 410, 450, [214, 170, 120]);
polygon([[300, 425], [360, 425], [348, 375], [312, 375]], [196, 96, 64]);
for (const [lx, ly, rot] of [[315, 345, -0.7], [335, 330, 0], [355, 348, 0.7], [325, 318, -0.3], [348, 320, 0.35]] as const) {
  ellipse(lx, ly, 13, 34, [92, 158, 92], rot);
}
// Light shaft across the counter.
polygon([[110, 450], [390, 450], [700, 820], [300, 820]], [255, 240, 190], 0.22);

// Cabinets, top right, with jars on an open shelf.
fillRect(560, 60, 980, 330, CABINET);
fillRect(580, 80, 750, 310, CABINET_DARK);
fillRect(770, 80, 960, 310, CABINET_DARK);
circle(735, 200, 10, [240, 214, 150]);
circle(785, 200, 10, [240, 214, 150]);
fillRect(540, 430, 990, 452, WOOD_DARK);
for (const [jx, jc] of [[600, [214, 90, 80]], [675, [240, 180, 84]], [750, [150, 190, 130]]] as [number, RGB][]) {
  fillRect(jx, 360, jx + 54, 430, [250, 244, 228]);
  fillRect(jx + 4, 382, jx + 50, 426, jc);
  fillRect(jx - 3, 348, jx + 57, 364, WOOD_DARK);
}
// Hanging pan and ladle.
stroke(880, 452, 880, 505, 8, INK);
circle(880, 565, 58, [90, 92, 100]);
circle(880, 565, 44, [120, 124, 134]);
stroke(955, 452, 955, 520, 7, INK);
ellipse(955, 545, 20, 30, [170, 174, 182]);

// --- Counter ----------------------------------------------------------
gradient(700, 900, [198, 138, 82], WOOD);
for (let i = 0; i < 7; i++) {
  const y = 722 + i * 26;
  stroke(0, y, W, y + ((i * 37) % 13) - 6, 3, WOOD_DARK, 0.35);
}
fillRect(0, 895, W, H, [122, 74, 42]);
fillRect(0, 895, W, 912, [150, 96, 56]);

// A plate the croissant is escaping from, tilted at the drag angle.
ellipse(735, 800, 250, 52, [250, 246, 238]);
ellipse(735, 794, 205, 40, [232, 226, 214]);
ellipse(735, 792, 150, 28, [250, 246, 238]);

// Soft shadows under the actors.
ellipse(640, 822, 300, 34, [90, 52, 28], 0, 0.28);
ellipse(285, 838, 130, 24, [90, 52, 28], 0, 0.3);

// --- The giant croissant ---------------------------------------------
// Segmented crescent: fat middle, tapering horns, dragged nose-down
// toward the hamster. Each segment is a rotated ellipse; darker
// ridges between segments sell the laminated layers.
const segments: [number, number, number, number, number][] = [
  // cx, cy, rx, ry, rotation
  [455, 690, 62, 48, 0.85],
  [520, 640, 92, 76, 0.65],
  [610, 595, 118, 102, 0.4],
  [715, 575, 128, 112, 0.1],
  [820, 600, 108, 92, -0.25],
  [905, 655, 78, 62, -0.55],
  [960, 725, 48, 36, -0.85],
];
for (const [cx, cy, rx, ry, rot] of segments) {
  ellipse(cx, cy + 10, rx, ry, CROISSANT_DARK, rot);
  ellipse(cx, cy, rx, ry, CROISSANT, rot);
  ellipse(cx - rx * 0.22, cy - ry * 0.34, rx * 0.58, ry * 0.42, CROISSANT_LIGHT, rot, 0.85);
}
// Layer ridges across each segment.
for (const [cx, cy, rx, ry, rot] of segments.slice(1, 6)) {
  const dx = Math.sin(rot) * ry * 0.92;
  const dy = Math.cos(rot) * ry * 0.92;
  curve(cx - dx, cy - dy, cx + rx * 0.3, cy, cx + dx, cy + dy, 9, CROISSANT_DARK, 0.55);
  curve(cx - dx * 0.55, cy - dy * 0.55, cx + rx * 0.42, cy, cx + dx * 0.55, cy + dy * 0.55, 6, CROISSANT_LIGHT, 0.7);
}
// Toasted speckles, fixed pseudo-random pattern (seeded, deterministic).
let seed = 20261227;
const rand = (): number => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
for (let i = 0; i < 90; i++) {
  const [cx, cy, rx, ry] = segments[1 + Math.floor(rand() * 5)];
  const a = rand() * Math.PI * 2;
  const d = Math.sqrt(rand()) * 0.75;
  circle(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, 3 + rand() * 5, CROISSANT_DARK, 0.35);
}
// Crumb trail behind the drag path.
for (let i = 0; i < 46; i++) {
  const t = rand();
  const x = 500 + t * 480;
  const y = 812 - t * 60 + (rand() - 0.5) * 44;
  circle(x, y, 2.5 + rand() * 5.5, i % 3 ? CROISSANT : CROISSANT_DARK, 0.9);
}

// --- Rope -------------------------------------------------------------
// From the hamster's paws to a loop around the croissant's near horn.
curve(352, 712, 420, 668, 468, 682, 10, [150, 104, 62]);
curve(352, 728, 425, 700, 472, 700, 10, [128, 86, 50]);
curve(452, 648, 505, 690, 462, 738, 9, [150, 104, 62]);
// Rope fibres straining at the knot.
for (const [fx, fy] of [[448, 664], [458, 724], [438, 694]] as const) {
  stroke(fx, fy, fx - 18, fy - 10, 4, [150, 104, 62], 0.8);
}

// --- The hamster ------------------------------------------------------
// Leaning back at full strain: body tilted away from the croissant,
// feet planted, cheeks puffed, one determined eye.
const lean = -0.42;
// Tail and far foot first (behind the body).
circle(196, 790, 20, FUR_LIGHT);
ellipse(232, 832, 42, 16, FUR_DARK, 0.15);
// Body and belly.
ellipse(282, 742, 86, 102, FUR, lean);
ellipse(268, 766, 56, 74, FUR_LIGHT, lean);
// Back stripe.
ellipse(322, 706, 34, 78, FUR_DARK, lean, 0.55);
// Head, cheeks puffed with effort.
circle(262, 622, 72, FUR);
ellipse(216, 652, 38, 32, FUR_LIGHT);
ellipse(306, 650, 36, 30, FUR_LIGHT);
ellipse(262, 668, 34, 26, FUR_LIGHT);
// Ears: one up, one flattened back by effort.
circle(212, 562, 27, FUR);
circle(212, 562, 15, [246, 178, 168]);
ellipse(318, 572, 30, 18, FUR, 0.7);
ellipse(318, 572, 17, 10, [246, 178, 168], 0.7);
// Muzzle, nose, gritted tooth.
ellipse(300, 656, 26, 19, [255, 240, 222]);
circle(322, 648, 9, [222, 110, 120]);
fillRect(298, 668, 314, 682, [255, 255, 255]);
stroke(298, 668, 314, 668, 3, INK, 0.6);
// Determined eye under an angled brow; the far eye squeezed shut.
circle(282, 622, 11, INK);
circle(286, 618, 4, [255, 255, 255]);
stroke(262, 600, 300, 610, 9, INK);
curve(228, 624, 240, 634, 254, 624, 7, INK);
// Whiskers swept back.
for (const dy of [-8, 2, 12]) curve(318, 652 + dy, 362, 646 + dy, 398, 634 + dy, 3, INK, 0.55);
// Arms hauling the rope, paws wrapped around it.
stroke(318, 700, 356, 714, 26, FUR);
stroke(312, 736, 354, 730, 26, FUR_DARK);
circle(356, 715, 17, FUR_LIGHT);
circle(356, 731, 16, FUR_LIGHT);
// Near foot planted, toes gripping; skid marks behind both feet.
ellipse(306, 840, 46, 17, FUR_DARK, -0.1);
for (const tx of [282, 304, 326]) circle(tx, 852, 8, FUR_DARK);
for (let i = 0; i < 4; i++) {
  stroke(150 + i * 8, 848 + i * 7, 252 + i * 10, 846 + i * 7, 5, [90, 52, 28], 0.4);
}
// Sweat drops flying off the effort.
for (const [sx, sy, s] of [[196, 540, 13], [160, 585, 10], [228, 512, 9], [338, 540, 10]] as const) {
  polygon([[sx, sy - s * 1.7], [sx - s, sy + s * 0.6], [sx + s, sy + s * 0.6]], [120, 196, 232]);
  circle(sx, sy + s * 0.55, s * 0.92, [120, 196, 232]);
  circle(sx - s * 0.3, sy + s * 0.3, s * 0.3, [220, 244, 255]);
}
// Dust puffs at the feet and motion lines off the croissant.
for (const [dx, dy, dr] of [[168, 822, 26], [206, 838, 20], [140, 842, 17]] as const) {
  circle(dx, dy, dr, [238, 220, 196], 0.75);
}
for (const [mx, my, len] of [[930, 520, 70], [965, 575, 58], [900, 468, 52]] as const) {
  stroke(mx, my, mx + len, my - 14, 8, [196, 150, 104], 0.65);
}
// A jam jar watching from the sidelines, lid off, spoon in.
fillRect(72, 742, 150, 838, [250, 244, 228], 0.92);
fillRect(78, 768, 144, 832, [198, 52, 74]);
ellipse(111, 768, 33, 10, [222, 84, 104]);
stroke(132, 762, 172, 700, 9, [170, 174, 182]);
ellipse(178, 692, 15, 21, [196, 200, 208], 0.6);
// The jar lid, knocked flat on the counter beside it.
ellipse(188, 862, 34, 11, [214, 170, 120]);
ellipse(188, 859, 24, 7, [240, 214, 170]);

// --- PNG encoding -----------------------------------------------------
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
const ihdr = new Uint8Array(13);
{
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, W);
  view.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
}
const raw = new Uint8Array(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0; // filter: none
  raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', new Uint8Array(0)),
]);

if (W > 1024 || H > 1024) throw new Error(`image is ${W}x${H}, over the 1024x1024 gate`);
if (png.length > 1_048_576) throw new Error(`PNG is ${png.length} bytes, over the 1 MiB gate`);

const outDir = process.env.OUTPUT_DIR ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`wrote entry.png (${W}x${H}, ${png.length} bytes)`);
