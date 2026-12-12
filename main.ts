// The Fridge at 3 A.M. — the leftovers' secret meeting.
// One 1024x1024 PNG, drawn entirely in code: no downloaded images, no fonts,
// no network. Node stdlib only. Deterministic: two runs are byte-identical.
//
// The joke, readable in two seconds: inside a dark fridge at 3 a.m. (wall
// clock), the food is holding a meeting around a plate-table. The milk carton
// chairs it, spoon-gavel raised; the pizza, broccoli, cheese and carrot vote
// with raised hands; a pickle jar takes the minutes.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// ---------- canvas (2x supersampled, box-downsampled for clean edges) ----------
const W = 1024;
const H = 1024;
const S = 2;
const SW = W * S;
const SH = H * S;
const px = new Uint8Array(SW * SH * 3);

type Col = [number, number, number];
const INK: Col = [18, 24, 48]; // outline navy
const NIGHT: Col = [9, 13, 34]; // outside the fridge
const FRIDGE_TOP: Col = [196, 232, 238];
const FRIDGE_BOT: Col = [110, 178, 196];
const SHELF: Col = [232, 246, 248];
const GLOW: Col = [255, 224, 130];
const WHITE: Col = [250, 250, 246];
const MILK_BLUE: Col = [52, 110, 196];
const PIZZA: Col = [246, 176, 64];
const CRUST: Col = [214, 138, 66];
const PEPPERONI: Col = [196, 52, 44];
const BROCCOLI: Col = [46, 160, 74];
const BROCCOLI_D: Col = [30, 116, 54];
const STEM: Col = [150, 210, 130];
const CHEESE: Col = [252, 206, 74];
const CHEESE_D: Col = [226, 168, 44];
const CARROT: Col = [240, 110, 36];
const LEAF: Col = [58, 176, 84];
const PICKLE: Col = [96, 168, 72];
const JAR: Col = [206, 236, 224];
const RED: Col = [214, 58, 58];
const PINK: Col = [248, 168, 168];
const PAPER: Col = [252, 250, 238];
const WOOD: Col = [146, 96, 58];

function setPix(x: number, y: number, c: Col) {
  if (x < 0 || y < 0 || x >= SW || y >= SH) return;
  const i = (y * SW + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}
function blendPix(x: number, y: number, c: Col, a: number) {
  if (x < 0 || y < 0 || x >= SW || y >= SH) return;
  const i = (y * SW + x) * 3;
  px[i] = Math.round(px[i] * (1 - a) + c[0] * a);
  px[i + 1] = Math.round(px[i + 1] * (1 - a) + c[1] * a);
  px[i + 2] = Math.round(px[i + 2] * (1 - a) + c[2] * a);
}
function fillAll(c: Col) {
  for (let i = 0; i < SW * SH; i++) {
    px[i * 3] = c[0];
    px[i * 3 + 1] = c[1];
    px[i * 3 + 2] = c[2];
  }
}
// All shape coordinates below are in 1024-space; primitives scale by S.
function rect(x: number, y: number, w: number, h: number, c: Col) {
  const x0 = Math.max(0, Math.round(x * S));
  const y0 = Math.max(0, Math.round(y * S));
  const x1 = Math.min(SW, Math.round((x + w) * S));
  const y1 = Math.min(SH, Math.round((y + h) * S));
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) setPix(xx, yy, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: Col, ow = 0) {
  if (ow > 0) ellipse(cx, cy, rx + ow, ry + ow, INK, 0);
  const x0 = Math.floor((cx - rx) * S);
  const x1 = Math.ceil((cx + rx) * S);
  const y0 = Math.floor((cy - ry) * S);
  const y1 = Math.ceil((cy + ry) * S);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = (xx / S - cx) / rx;
      const dy = (yy / S - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPix(xx, yy, c);
    }
  }
}
function circle(cx: number, cy: number, r: number, c: Col, ow = 0) {
  ellipse(cx, cy, r, r, c, ow);
}
function rrect(x: number, y: number, w: number, h: number, r: number, c: Col, ow = 0) {
  if (ow > 0) rrect(x - ow, y - ow, w + 2 * ow, h + 2 * ow, r + ow, INK, 0);
  rect(x + r, y, w - 2 * r, h, c);
  rect(x, y + r, w, h - 2 * r, c);
  circle(x + r, y + r, r, c);
  circle(x + w - r, y + r, r, c);
  circle(x + r, y + h - r, r, c);
  circle(x + w - r, y + h - r, r, c);
}
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: Col) {
  const r = w / 2;
  const minX = Math.floor((Math.min(x1, x2) - r - 1) * S);
  const maxX = Math.ceil((Math.max(x1, x2) + r + 1) * S);
  const minY = Math.floor((Math.min(y1, y2) - r - 1) * S);
  const maxY = Math.ceil((Math.max(y1, y2) + r + 1) * S);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  for (let yy = minY; yy <= maxY; yy++) {
    for (let xx = minX; xx <= maxX; xx++) {
      const pxu = xx / S;
      const pyu = yy / S;
      let t = ((pxu - x1) * dx + (pyu - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const ex = x1 + t * dx - pxu;
      const ey = y1 + t * dy - pyu;
      if (ex * ex + ey * ey <= r * r) setPix(xx, yy, c);
    }
  }
}
type Pt = [number, number];
function poly(pts: Pt[], c: Col, ow = 0) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs) * S);
  const x1 = Math.ceil(Math.max(...xs) * S);
  const y0 = Math.floor(Math.min(...ys) * S);
  const y1 = Math.ceil(Math.max(...ys) * S);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const pxu = xx / S;
      const pyu = yy / S;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > pyu !== yj > pyu && pxu < ((xj - xi) * (pyu - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
      if (inside) setPix(xx, yy, c);
    }
  }
  if (ow > 0)
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      capsule(a[0], a[1], b[0], b[1], ow * 2, INK);
    }
}
function polyBlend(pts: Pt[], c: Col, a: number) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs) * S);
  const x1 = Math.ceil(Math.max(...xs) * S);
  const y0 = Math.floor(Math.min(...ys) * S);
  const y1 = Math.ceil(Math.max(...ys) * S);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const pxu = xx / S;
      const pyu = yy / S;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > pyu !== yj > pyu && pxu < ((xj - xi) * (pyu - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
      if (inside) blendPix(xx, yy, c, a);
    }
  }
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: Col) {
  const steps = 64;
  let prev: Pt | null = null;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const p: Pt = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    if (prev) capsule(prev[0], prev[1], p[0], p[1], w, c);
    prev = p;
  }
}
// A pair of eyes looking toward (lx, ly) offset, plus a mouth arc.
function face(cx: number, cy: number, gap: number, r: number, lx: number, ly: number, mouth: "smile" | "o" | "flat") {
  for (const sgn of [-1, 1]) {
    circle(cx + sgn * gap, cy, r, WHITE, 3);
    circle(cx + sgn * gap + lx, cy + ly, r * 0.45, INK);
    circle(cx + sgn * gap + lx + r * 0.16, cy + ly - r * 0.16, r * 0.15, WHITE);
  }
  if (mouth === "smile") arc(cx, cy + r * 0.9, r * 0.95, Math.PI * 0.15, Math.PI * 0.85, 6, INK);
  else if (mouth === "o") circle(cx, cy + r * 1.55, r * 0.42, INK);
  else capsule(cx - r * 0.7, cy + r * 1.6, cx + r * 0.7, cy + r * 1.6, 6, INK);
  ellipse(cx - gap - r * 1.15, cy + r * 1.25, r * 0.62, r * 0.36, PINK);
  ellipse(cx + gap + r * 1.15, cy + r * 1.25, r * 0.62, r * 0.36, PINK);
}
function arm(x1: number, y1: number, x2: number, y2: number) {
  capsule(x1, y1, x2, y2, 15, INK);
  circle(x2, y2, 15, WHITE, 4);
}

// ---------- the fridge ----------
function drawFridge() {
  fillAll(NIGHT);
  // a few stars / kitchen darkness around the open fridge
  const stars: Pt[] = [[40, 90], [980, 70], [30, 480], [990, 520], [60, 920], [965, 930], [500, 18]];
  for (const [x, y] of stars) circle(x, y, 4, [150, 170, 220]);
  // fridge shell + door seal
  rrect(64, 34, 896, 956, 42, [226, 240, 244], 7);
  rrect(96, 66, 832, 892, 30, FRIDGE_TOP, 6);
  // interior gradient, colder and darker toward the floor
  for (let y = 66; y < 958; y++) {
    const t = (y - 66) / 892;
    const c: Col = [
      Math.round(FRIDGE_TOP[0] + (FRIDGE_BOT[0] - FRIDGE_TOP[0]) * t),
      Math.round(FRIDGE_TOP[1] + (FRIDGE_BOT[1] - FRIDGE_TOP[1]) * t),
      Math.round(FRIDGE_TOP[2] + (FRIDGE_BOT[2] - FRIDGE_TOP[2]) * t),
    ];
    rect(102, y, 820, 1, c);
  }
  // cold mist wisps along the floor
  for (const [x, y, rx] of [[250, 918, 150], [560, 934, 190], [820, 916, 130]] as const)
    ellipse(x, y, rx, 22, [226, 244, 248]);
  // top shelf with sleeping jars and bottles
  rect(116, 292, 792, 16, SHELF);
  rect(116, 292, 792, 5, WHITE);
  capsule(116, 308, 908, 308, 5, INK);
  jar(196, 292, 62, 104, RED); // jam
  bottle(292, 292, 44, 128, [70, 150, 120]); // sauce
  eggBox(392, 292); // eggs asleep in their box
  jar(722, 292, 58, 96, [240, 170, 60]); // mustard
  bottle(788, 292, 42, 118, [120, 90, 180]); // dressing
  // wall clock: exactly 3:00
  circle(612, 196, 66, WHITE, 7);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    circle(612 + 50 * Math.sin(a), 196 - 50 * Math.cos(a), i % 3 === 0 ? 6 : 3.5, INK);
  }
  capsule(612, 196, 612, 152, 10, INK); // minute hand up
  capsule(612, 196, 652, 196, 12, RED); // hour hand on 3
  circle(612, 196, 9, INK);
  // crescent moon sticker beside the clock
  circle(512, 150, 30, GLOW, 4);
  circle(528, 140, 26, [188, 228, 236]);
  // fridge light + its cone over the meeting
  polyBlend([[452, 120], [572, 120], [860, 760], [164, 760]], GLOW, 0.16);
  rrect(452, 84, 120, 34, 16, GLOW, 5);
  circle(512, 101, 12, WHITE);
}
function jar(cx: number, baseY: number, w: number, h: number, c: Col) {
  rrect(cx - w / 2, baseY - h, w, h, 12, JAR, 5);
  rrect(cx - w / 2 + 7, baseY - h + 26, w - 14, h - 34, 9, c);
  rrect(cx - w / 2 - 3, baseY - h - 14, w + 6, 20, 7, INK);
  // closed sleeping eyes
  arc(cx - w * 0.2, baseY - h * 0.42, 7, Math.PI * 1.08, Math.PI * 1.92, 4, INK);
  arc(cx + w * 0.2, baseY - h * 0.42, 7, Math.PI * 1.08, Math.PI * 1.92, 4, INK);
}
function bottle(cx: number, baseY: number, w: number, h: number, c: Col) {
  rrect(cx - w / 2, baseY - h * 0.72, w, h * 0.72, 12, c, 5);
  poly(
    [[cx - w / 2, baseY - h * 0.7], [cx - 10, baseY - h], [cx + 10, baseY - h], [cx + w / 2, baseY - h * 0.7]],
    c,
    5,
  );
  rrect(cx - 12, baseY - h - 16, 24, 20, 5, RED, 4);
  arc(cx - 10, baseY - h * 0.38, 6, Math.PI * 1.08, Math.PI * 1.92, 4, INK);
  arc(cx + 10, baseY - h * 0.38, 6, Math.PI * 1.08, Math.PI * 1.92, 4, INK);
}
function eggBox(cx: number, baseY: number) {
  for (const dx of [-44, 0, 44]) ellipse(cx + dx, baseY - 58, 24, 30, WHITE, 5);
  rrect(cx - 82, baseY - 52, 164, 52, 10, [196, 168, 132], 5);
  for (const dx of [-44, 0, 44]) {
    arc(cx + dx - 9, baseY - 66, 5.5, Math.PI * 1.08, Math.PI * 1.92, 3.5, INK);
    arc(cx + dx + 9, baseY - 66, 5.5, Math.PI * 1.08, Math.PI * 1.92, 3.5, INK);
  }
}

// ---------- the meeting members ----------
function drawPizza(cx: number, topY: number) {
  // raised voting arm behind the slice
  arm(cx - 66, topY + 190, cx - 128, topY + 66);
  // triangular slice, point down
  poly([[cx - 92, topY + 40], [cx + 92, topY + 40], [cx, topY + 308]], PIZZA, 7);
  // crust along the top edge
  capsule(cx - 84, topY + 38, cx + 84, topY + 38, 54, INK);
  capsule(cx - 84, topY + 38, cx + 84, topY + 38, 42, CRUST);
  for (const [x, y] of [[cx - 52, topY + 116], [cx + 48, topY + 128], [cx - 6, topY + 196]] as const) {
    circle(x, y, 21, PEPPERONI, 4);
    circle(x - 6, y - 6, 5, [232, 120, 104]);
  }
  // dripping cheese at the tip
  ellipse(cx, topY + 300, 17, 30, PIZZA, 5);
  face(cx, topY + 150, 30, 17, 7, -2, "o"); // looking toward the chair
  // other arm on the table
  arm(cx + 58, topY + 216, cx + 118, topY + 292);
}
function drawBroccoli(cx: number, topY: number) {
  arm(cx - 62, topY + 220, cx - 112, topY + 38); // raised hand
  // trunk
  poly([[cx - 34, topY + 308], [cx - 20, topY + 196], [cx + 20, topY + 196], [cx + 34, topY + 308]], STEM, 6);
  // florets: overlapping dark-green puffs
  const puffs: [number, number, number][] = [
    [cx, topY + 92, 74], [cx - 66, topY + 132, 56], [cx + 66, topY + 132, 56],
    [cx - 40, topY + 62, 48], [cx + 42, topY + 60, 48], [cx, topY + 150, 58],
  ];
  for (const [x, y, r] of puffs) circle(x, y, r, BROCCOLI_D, 6);
  for (const [x, y, r] of puffs) circle(x - 8, y - 10, r * 0.72, BROCCOLI);
  face(cx - 16, topY + 122, 28, 16, 7, -2, "smile");
  arm(cx + 42, topY + 252, cx + 96, topY + 302);
}
function drawMilk(cx: number, topY: number) {
  // gavel arm raised high, spoon in hand
  arm(cx + 86, topY + 210, cx + 168, topY + 84);
  capsule(cx + 168, topY + 84, cx + 206, topY + 16, 13, WOOD);
  poly([[cx + 168, topY - 22], [cx + 238, topY + 6], [cx + 222, topY + 46], [cx + 152, topY + 18]], WOOD, 6);
  capsule(cx + 176, topY - 14, cx + 222, topY + 4, 7, [196, 142, 92]);
  // pointing arm toward the voters
  arm(cx - 86, topY + 240, cx - 158, topY + 312);
  // carton body
  rrect(cx - 92, topY + 96, 184, 264, 14, WHITE, 7);
  // gabled top
  poly([[cx - 92, topY + 104], [cx, topY + 6], [cx + 92, topY + 104]], MILK_BLUE, 7);
  capsule(cx, topY + 6, cx, topY + 104, 8, INK);
  // blue label band with a white cow spot
  rect(cx - 92, topY + 252, 184, 66, MILK_BLUE);
  capsule(cx - 92, topY + 252, cx + 92, topY + 252, 6, INK);
  capsule(cx - 92, topY + 318, cx + 92, topY + 318, 6, INK);
  ellipse(cx - 44, topY + 286, 26, 17, WHITE);
  ellipse(cx + 40, topY + 292, 20, 14, WHITE);
  // stern chair face, eyes sweeping the table
  face(cx, topY + 178, 34, 19, -6, 3, "flat");
  capsule(cx - 58, topY + 140, cx - 22, topY + 152, 9, INK); // brows
  capsule(cx + 58, topY + 140, cx + 22, topY + 152, 9, INK);
}
function drawCheese(cx: number, topY: number) {
  arm(cx + 70, topY + 214, cx + 132, topY + 96); // raised hand
  // wedge: tall back on the left, sloping to a point on the right
  poly(
    [[cx - 96, topY + 96], [cx + 104, topY + 236], [cx + 104, topY + 308], [cx - 96, topY + 308]],
    CHEESE,
    7,
  );
  poly([[cx - 96, topY + 96], [cx - 40, topY + 62], [cx + 104, topY + 236]], CHEESE_D, 6);
  // holes
  for (const [x, y, r] of [[cx - 52, topY + 238, 20], [cx + 30, topY + 272, 15], [cx - 66, topY + 168, 13]] as const) {
    circle(x, y, r, CHEESE_D, 4);
    arc(x, y, r - 4, Math.PI * 0.1, Math.PI * 0.7, 5, [246, 188, 60]);
  }
  face(cx - 18, topY + 196, 27, 16, -7, -2, "smile"); // looking at the chair
  arm(cx - 78, topY + 262, cx - 128, topY + 306);
}
function drawCarrot(cx: number, topY: number) {
  // leafy hair
  for (const [dx, tilt] of [[-38, -34], [0, 0], [38, 34]] as const) {
    capsule(cx + dx * 0.4, topY + 66, cx + dx + tilt, topY - 2, 15, LEAF);
    poly([[cx + dx + tilt - 16, topY + 6], [cx + dx + tilt, topY - 44], [cx + dx + tilt + 16, topY + 6]], LEAF, 4);
  }
  arm(cx + 56, topY + 190, cx + 126, topY + 78); // raised hand
  // tapered body
  poly([[cx - 66, topY + 62], [cx + 66, topY + 62], [cx + 8, topY + 316], [cx - 14, topY + 316]], CARROT, 7);
  ellipse(cx, topY + 62, 66, 20, [248, 138, 62], 6);
  for (const [y, w] of [[topY + 150, 44], [topY + 216, 32], [topY + 272, 20]] as const)
    capsule(cx - w, y, cx + w * 0.4, y + 8, 7, [206, 84, 28]);
  face(cx, topY + 122, 27, 16, -7, -2, "o");
  arm(cx - 52, topY + 206, cx - 104, topY + 288);
}

// ---------- the plate-table and the minutes ----------
function drawTable() {
  // table shadow, then the big serving plate they meet around
  ellipse(512, 806, 386, 104, [84, 150, 172]);
  ellipse(512, 782, 392, 108, WHITE, 7);
  ellipse(512, 778, 330, 84, [238, 246, 248], 4);
  // agenda papers in front of each seat
  for (const [x, y, tilt] of [[238, 762, -8], [392, 792, 5], [512, 806, 0], [640, 792, -5], [786, 762, 8]] as const) {
    poly(
      [[x - 46, y - 14 + tilt], [x + 38, y - 24 - tilt], [x + 46, y + 16 - tilt], [x - 38, y + 26 + tilt]],
      PAPER,
      4,
    );
    for (let i = 0; i < 3; i++)
      capsule(x - 30, y - 6 + i * 11, x + 22 - i * 9, y - 10 + i * 11 - tilt * 0.4, 4, [150, 166, 188]);
  }
  // tiny mugs of milk between the papers
  for (const x of [316, 706]) {
    rrect(x - 20, 742, 40, 34, 7, RED, 4);
    arc(x + 24, 759, 13, -Math.PI * 0.45, Math.PI * 0.45, 6, RED);
    ellipse(x, 744, 17, 6, WHITE);
  }
  // the pickle jar secretary, front centre, taking minutes
  const cx = 512;
  const baseY = 884;
  rrect(cx - 52, baseY - 118, 104, 118, 16, JAR, 6);
  for (const dx of [-26, 4, 30]) {
    capsule(cx + dx, baseY - 92, cx + dx - 6, baseY - 26, 26, PICKLE);
    circle(cx + dx - 4, baseY - 58, 4, [210, 240, 190]);
    circle(cx + dx + 2, baseY - 38, 4, [210, 240, 190]);
  }
  rrect(cx - 56, baseY - 138, 112, 26, 9, RED, 5); // lid worn as a hat
  face(cx, baseY - 66, 22, 13, 0, -4, "flat");
  // pencil arm scribbling on a notepad
  arm(cx + 48, baseY - 44, cx + 104, baseY - 16);
  capsule(cx + 104, baseY - 16, cx + 132, baseY - 52, 9, [246, 196, 64]);
  poly([[cx + 132, baseY - 52], [cx + 142, baseY - 66], [cx + 122, baseY - 60]], INK, 0);
  poly([[cx + 66, baseY - 8], [cx + 156, baseY - 8], [cx + 156, baseY + 30], [cx + 66, baseY + 30]], PAPER, 4);
  for (let i = 0; i < 2; i++)
    capsule(cx + 78, baseY + 4 + i * 13, cx + 140 - i * 18, baseY + 4 + i * 13, 4, [150, 166, 188]);
  arm(cx - 48, baseY - 44, cx - 96, baseY - 10);
  // crisper drawer under the table, slightly open, greens peeking out
  rrect(196, 902, 632, 44, 12, [214, 238, 242], 6);
  capsule(452, 924, 572, 924, 10, INK);
}
function drawScene() {
  drawFridge();
  // the row of members behind the table, milk chairing in the middle
  drawPizza(202, 386);
  drawBroccoli(382, 392);
  drawMilk(512, 338);
  drawCheese(686, 392);
  drawCarrot(830, 398);
  drawTable();
  // re-draw the light cone faintly over everyone so the bulb feels real
  polyBlend([[452, 120], [572, 120], [860, 760], [164, 760]], GLOW, 0.07);
}

// ---------- PNG encoding (own CRC32, zlib DEFLATE from stdlib) ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function encodePNG(): Uint8Array {
  // box-downsample the supersampled canvas to 1024x1024
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const rowStart = y * (1 + W * 3);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let dy = 0; dy < S; dy++)
          for (let dx = 0; dx < S; dx++)
            sum += px[((y * S + dy) * SW + (x * S + dx)) * 3 + ch];
        raw[rowStart + 1 + x * 3 + ch] = Math.round(sum / (S * S));
      }
    }
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, W);
  v.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function main() {
  drawScene();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "entry.png"), encodePNG());
}
main();
