// Finds restrooms on every floor-plan PDF and writes their outlines to
// src/data/restrooms.generated.ts.
//
//   npm run find:restrooms              write the data file
//   npm run find:restrooms -- --review  also save review PNGs (outlines drawn
//                                        on each plan) to client/.restroom-review/
//
// How it works, per PDF:
//   1. Render the page exactly like scripts/render-floorplans.mjs (same scale
//      and crop), so coordinates match the bundled PNGs.
//   2. Read the PDF's text and keep restroom labels (MEN, WOMEN, UNISEX, ...).
//   3. Erase all text, then flood-fill outward from each label until walls are
//      hit. The filled area's outline becomes the restroom polygon. If the fill
//      leaks through an open doorway, walls are thickened a little to close the
//      gap and it tries again; as a last resort a box around the label is used.
//
// Fix wrong results in src/data/points-of-interest.ts (MANUAL_POIS /
// HIDDEN_POI_IDS) rather than editing the generated file.

import { readdir, mkdir, readFile, writeFile } from "node:fs/promises";
import { createCanvas, DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

globalThis.DOMMatrix ??= DOMMatrix;
globalThis.ImageData ??= ImageData;
globalThis.Path2D ??= Path2D;

const clientDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDirectory = resolve(
  clientDirectory,
  "../calvin-map/Building & Campus Plans/Academic & Auxiliary Buildings",
);
const outputFile = resolve(clientDirectory, "src/data/restrooms.generated.ts");
const manifestFile = resolve(clientDirectory, "src/data/floorplan-manifest.ts");
const reviewDirectory = resolve(clientDirectory, ".restroom-review");
const writeReview = process.argv.includes("--review");

// Must match scripts/render-floorplans.mjs.
const scale = Number(process.env.FLOORPLAN_SCALE ?? 2);
const FOOTER_START = 0.875;
const CONTENT_THRESHOLD = 248;

// A pixel darker than this counts as a wall when flood filling.
const WALL_THRESHOLD = 200;
// Wall thickening tried in order when a fill leaks into a hallway.
const CLOSE_RADII = [0, 3, 6, 9, 12];
// Largest restroom side, in multiples of the label's text height.
const MAX_ROOM_TO_TEXT = Number(process.env.MAX_ROOM_TO_TEXT ?? 22);

// Restroom labels, matched against a whole text item (case-insensitive).
// Listed most specific first: labels are traced in this order, and a later
// label that falls inside an already-traced room is skipped.
const LABELS = [
  { pattern: /^MEN('?S)?( RR| R\.R\.)?$/i, gender: "men", name: "Men" },
  { pattern: /^WOMEN('?S)?( RR| R\.R\.)?$/i, gender: "women", name: "Women" },
  { pattern: /^(UNISEX|ALL[- ]GENDER)$/i, gender: "all-gender", name: "All-gender" },
  { pattern: /^FAMILY( RR| ?\/)?$/i, gender: "all-gender", name: "Family", strict: true },
  { pattern: /^(BF )?(TOILET|RESTROOM|REST ROOM|R\.? ?R\.?|LAV|LAVATORY)$/i, gender: "all-gender", name: "Restroom", generic: true },
  { pattern: /^(1\/2 )?BATH$/i, gender: "all-gender", name: "Bathroom" },
];

// A label next to one of these words is a different kind of room
// ("MEN'S D.R." dressing room, "WOMEN'S LOCKER ROOM", "FAMILY / DINING", ...).
const NOT_A_RESTROOM = /LOCKER|SHOWER|TEAM|D\.\s*R\.|DRESSING|DINING|LIVING/i;
// Gender words that can sit next to a generic label ("RR" + "MEN", "W" + "RR").
const NEARBY_GENDER = [
  { pattern: /^(M|MEN|MEN'S|MENS)$/i, gender: "men", name: "Men" },
  { pattern: /^(W|WOM\.?|WOMEN|WOMEN'S|WOMENS)$/i, gender: "women", name: "Women" },
];

// Gap between two text boxes (0 if they touch or overlap).
function boxGap(a, b) {
  const dx = Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
  const dy = Math.max(0, a.y1 - b.y2, b.y1 - a.y2);
  return Math.hypot(dx, dy);
}

// ---------------------------------------------------------------------------
// Same crop as render-floorplans.mjs
// ---------------------------------------------------------------------------

function findMapBounds(pixels, width, height) {
  const pageMargin = Math.round(Math.min(width, height) * 0.025);
  const padding = Math.round(Math.min(width, height) * 0.02);
  const footerStart = Math.floor(height * FOOTER_START);
  let left = width;
  let top = footerStart;
  let right = 0;
  let bottom = pageMargin;

  for (let y = pageMargin; y < footerStart; y++) {
    for (let x = pageMargin; x < width - pageMargin; x++) {
      const index = (y * width + x) * 4;
      if (Math.min(pixels[index], pixels[index + 1], pixels[index + 2]) < CONTENT_THRESHOLD) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < left || bottom < top) return null;

  const cropLeft = Math.max(0, left - padding);
  const cropTop = Math.max(0, top - padding);
  const cropRight = Math.min(width, right + padding + 1);
  const cropBottom = Math.min(footerStart, bottom + padding + 1);
  return { left: cropLeft, top: cropTop, width: cropRight - cropLeft, height: cropBottom - cropTop };
}

function getPlanDetails(fileName) {
  const levelMatch = fileName.match(/^(.*)\s+level\s+(.+)\.pdf$/i);
  if (levelMatch) return { building: levelMatch[1], floor: `Level ${levelMatch[2]}` };
  const special = fileName.match(/^(.*)\s+(sub-basement|storage loft|overall map)\.pdf$/i);
  if (special) {
    return {
      building: special[1],
      floor: special[2].replace(/\b\w/g, (letter) => letter.toUpperCase()),
    };
  }
  return { building: fileName.replace(/\.pdf$/i, ""), floor: "Main Floor" };
}

// ---------------------------------------------------------------------------
// Text positions (in cropped-PNG pixels)
// ---------------------------------------------------------------------------

function textBox(item, viewport, crop) {
  const m = pdfjs.Util.transform(viewport.transform, item.transform);
  const fontSize = Math.hypot(item.transform[0], item.transform[1]) || 1;
  // Unit vectors (canvas pixels per PDF unit) along and "up" the text.
  const ax = m[0] / fontSize, ay = m[1] / fontSize;
  const ux = m[2] / fontSize, uy = m[3] / fontSize;
  const w = item.width, h = item.height || fontSize;
  const corners = [
    [m[4], m[5]],
    [m[4] + ax * w, m[5] + ay * w],
    [m[4] + ux * h, m[5] + uy * h],
    [m[4] + ax * w + ux * h, m[5] + ay * w + uy * h],
  ].map(([x, y]) => [x - crop.left, y - crop.top]);
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const box = {
    x1: Math.min(...xs), y1: Math.min(...ys),
    x2: Math.max(...xs), y2: Math.max(...ys),
  };
  return { ...box, cx: (box.x1 + box.x2) / 2, cy: (box.y1 + box.y2) / 2, size: h * scale };
}

// ---------------------------------------------------------------------------
// Flood fill
// ---------------------------------------------------------------------------

function wallMask(pixels, width, height) {
  const walls = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    if (Math.min(pixels[p], pixels[p + 1], pixels[p + 2]) < WALL_THRESHOLD) walls[i] = 1;
  }
  return walls;
}

// Grows (value=1) cells of a mask by r pixels (square neighbourhood, separable).
function dilate(mask, width, height, r) {
  if (r === 0) return mask;
  const tmp = new Uint8Array(mask.length);
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    let run = -1;
    for (let x = 0; x < width; x++) if (mask[y * width + x]) run = x; else if (run >= 0 && x - run <= r) tmp[y * width + x] = 1;
    run = -1;
    for (let x = width - 1; x >= 0; x--) if (mask[y * width + x]) { tmp[y * width + x] = 1; run = x; } else if (run >= 0 && run - x <= r) tmp[y * width + x] = 1;
  }
  for (let x = 0; x < width; x++) {
    let run = -1;
    for (let y = 0; y < height; y++) if (tmp[y * width + x]) run = y; else if (run >= 0 && y - run <= r) out[y * width + x] = 1;
    run = -1;
    for (let y = height - 1; y >= 0; y--) if (tmp[y * width + x]) { out[y * width + x] = 1; run = y; } else if (run >= 0 && run - y <= r) out[y * width + x] = 1;
  }
  return out;
}

// Fills open cells reachable from (sx, sy). Gives up once maxArea is passed.
function floodFill(blocked, width, height, sx, sy, maxArea) {
  const start = sy * width + sx;
  if (sx < 0 || sy < 0 || sx >= width || sy >= height || blocked[start]) return null;
  const seen = new Uint8Array(width * height);
  const stack = [start];
  const cells = [];
  seen[start] = 1;
  while (stack.length) {
    const i = stack.pop();
    cells.push(i);
    if (cells.length > maxArea) return { leaked: true, cells };
    const x = i % width;
    const y = (i - x) / width;
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return { leaked: true, cells };
    for (const n of [i - 1, i + 1, i - width, i + width]) {
      if (!seen[n] && !blocked[n]) { seen[n] = 1; stack.push(n); }
    }
  }
  return { leaked: false, cells };
}

// Open cell closest to (cx, cy), searched in growing squares.
function nearestOpen(blocked, width, height, cx, cy, maxR) {
  const x0 = Math.round(cx), y0 = Math.round(cy);
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = x0 + dx, y = y0 + dy;
        if (x > 0 && y > 0 && x < width - 1 && y < height - 1 && !blocked[y * width + x]) return [x, y];
      }
    }
  }
  return null;
}

function convexHull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// Drops hull points that barely change the shape, to keep the data small.
function simplify(poly, tolerance = 1.5) {
  if (poly.length <= 4) return poly;
  let changed = true;
  let out = poly;
  while (changed && out.length > 4) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
      const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      const base = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      if (area2 / base < tolerance) { out = out.filter((_, j) => j !== i); changed = true; break; }
    }
  }
  return out;
}

// Outer boundary of a set of pixels, as a polygon on pixel corners.
function contourOf(cells, width) {
  const set = new Set(cells);
  const has = (x, y) => x >= 0 && x < width && set.has(y * width + x);
  // Directed boundary edges, clockwise around the region (y grows downward).
  const next = new Map();
  const add = (x1, y1, x2, y2) => {
    const k = x1 + "," + y1;
    if (!next.has(k)) next.set(k, []);
    next.get(k).push([x2, y2]);
  };
  let start = null;
  for (const i of cells) {
    const x = i % width, y = (i - x) / width;
    if (!has(x, y - 1)) { add(x, y, x + 1, y); if (!start || y < start[1] || (y === start[1] && x < start[0])) start = [x, y]; }
    if (!has(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!has(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!has(x - 1, y)) add(x, y + 1, x, y);
  }
  const path = [start];
  let prev = start, cur = next.get(start[0] + "," + start[1])[0];
  const limit = cells.length * 4 + 8;
  while ((cur[0] !== start[0] || cur[1] !== start[1]) && path.length < limit) {
    path.push(cur);
    const options = next.get(cur[0] + "," + cur[1]);
    let pick = options[0];
    if (options.length > 1) {
      // At a pinch point, turn right (stay on the outer boundary).
      const dx = cur[0] - prev[0], dy = cur[1] - prev[1];
      pick = options.find(([nx, ny]) => (nx - cur[0]) === -dy && (ny - cur[1]) === dx) ?? options[0];
    }
    prev = cur;
    cur = pick;
  }
  return path;
}

// Douglas-Peucker on a closed ring.
function simplifyRing(points, tolerance) {
  const dp = (pts) => {
    if (pts.length < 3) return pts;
    const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let worst = 0, index = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > worst) { worst = d; index = i; }
    }
    if (worst <= tolerance) return [pts[0], pts[pts.length - 1]];
    return dp(pts.slice(0, index + 1)).slice(0, -1).concat(dp(pts.slice(index)));
  };
  // Split the ring at its farthest point from the start so both halves are open paths.
  let far = 0, farD = -1;
  points.forEach((p, i) => { const d = Math.hypot(p[0] - points[0][0], p[1] - points[0][1]); if (d > farD) { farD = d; far = i; } });
  const a = dp(points.slice(0, far + 1));
  const b = dp(points.slice(far).concat([points[0]]));
  return a.slice(0, -1).concat(b.slice(0, -1));
}

function polygonArea(poly) {
  let area = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) area += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(area / 2);
}

function outlineOf(cells, width) {
  return simplifyRing(contourOf(cells, width), 1.5);
}

function convexOutlineOf(cells, width) {
  // Hull of the boundary cells' outer corners.
  const set = new Set(cells);
  const pts = [];
  for (const i of cells) {
    if (set.has(i - 1) && set.has(i + 1) && set.has(i - width) && set.has(i + width)) continue;
    const x = i % width, y = (i - x) / width;
    pts.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
  }
  return simplify(convexHull(pts)).map(([x, y]) => [Math.round(x), Math.round(y)]);
}

// Grows a region by up to r pixels without crossing walls.
function regrow(cells, walls, width, height, r) {
  const depth = new Int16Array(width * height).fill(-1);
  let frontier = [];
  for (const i of cells) { depth[i] = 0; frontier.push(i); }
  const out = [...cells];
  for (let d = 1; d <= r; d++) {
    const nextFrontier = [];
    for (const i of frontier) {
      const x = i % width;
      for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (n < 0 || n >= width * height || depth[n] !== -1 || walls[n]) continue;
        depth[n] = d;
        nextFrontier.push(n);
        out.push(n);
      }
    }
    frontier = nextFrontier;
  }
  return out;
}

function traceRoom(walls, width, height, label) {
  // A restroom is never a huge share of the sheet, and its size is roughly
  // tied to the drawing scale, which the label's font size reflects.
  const maxArea = Math.min(width * height * 0.015, (label.size * MAX_ROOM_TO_TEXT) ** 2);
  const maxSide = Math.max(width, height) * 0.22;
  for (const r of CLOSE_RADII) {
    const blocked = dilate(walls, width, height, r);
    const seed = nearestOpen(blocked, width, height, label.cx, label.cy, Math.max(12, label.size * 1.5));
    if (!seed) continue;
    const fill = floodFill(blocked, width, height, seed[0], seed[1], maxArea);
    if (!fill || fill.leaked) continue;
    // Grow the region back by r so thickened walls don't shrink the room.
    const cells = r > 0 ? regrow(fill.cells, walls, width, height, r) : fill.cells;
    if (cells.length < label.size * label.size * 2) continue; // only the inside of a letter
    const outline = outlineOf(cells, width);
    const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
    if (Math.max(...xs) - Math.min(...xs) > maxSide || Math.max(...ys) - Math.min(...ys) > maxSide) continue;
    return { outline, method: r === 0 ? "fill" : `fill+close${r}` };
  }
  // Fallback: a box around the label.
  const pad = Math.max(10, label.size * 1.2);
  return {
    outline: [
      [label.x1 - pad, label.y1 - pad], [label.x2 + pad, label.y1 - pad],
      [label.x2 + pad, label.y2 + pad], [label.x1 - pad, label.y2 + pad],
    ].map(([x, y]) => [Math.round(Math.max(0, Math.min(width, x))), Math.round(Math.max(0, Math.min(height, y)))]),
    method: "box",
  };
}

function pointInPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function slug(text) {
  return text.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const manifestText = await readFile(manifestFile, "utf8");
const manifestSizes = new Map();
for (const m of manifestText.matchAll(/building: ("[^"]*"),\s*label: ("[^"]*"),\s*width: (\d+),\s*height: (\d+)/g)) {
  manifestSizes.set(`${JSON.parse(m[1])}|${JSON.parse(m[2])}`, { width: +m[3], height: +m[4] });
}

const sourceFiles = (await readdir(sourceDirectory))
  .filter((name) => name.toLowerCase().endsWith(".pdf"))
  .sort((a, b) => a.localeCompare(b));

if (writeReview) await mkdir(reviewDirectory, { recursive: true });

const results = [];
const summary = { floors: 0, withRestrooms: 0, restrooms: 0, byMethod: {} };

for (const sourceFile of sourceFiles) {
  const { building, floor } = getPlanDetails(sourceFile);
  const expected = manifestSizes.get(`${building}|${floor}`);
  if (!expected) continue;
  summary.floors++;

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(await readFile(join(sourceDirectory, sourceFile))),
    useSystemFonts: true,
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);
  const textItems = (await page.getTextContent()).items.filter((i) => i.str && i.str.trim());
  const labelItems = textItems
    .map((item) => ({ item, kind: LABELS.find((l) => l.pattern.test(item.str.trim())) }))
    .filter((entry) => entry.kind)
    .sort((a, b) => LABELS.indexOf(a.kind) - LABELS.indexOf(b.kind));
  if (labelItems.length === 0 && !writeReview) {
    await loadingTask.destroy();
    continue;
  }

  const viewport = page.getViewport({ scale });
  const sheet = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const sheetContext = sheet.getContext("2d");
  sheetContext.fillStyle = "#FFFFFF";
  sheetContext.fillRect(0, 0, sheet.width, sheet.height);
  await page.render({ canvasContext: sheetContext, viewport, canvas: sheet }).promise;
  const crop = findMapBounds(
    sheetContext.getImageData(0, 0, sheet.width, sheet.height).data,
    sheet.width,
    sheet.height,
  );
  if (!crop || crop.width !== expected.width || crop.height !== expected.height) {
    console.warn(`! ${sourceFile}: crop ${crop?.width}x${crop?.height} does not match manifest ${expected.width}x${expected.height}; skipped`);
    await loadingTask.destroy();
    continue;
  }

  const map = createCanvas(crop.width, crop.height);
  const ctx = map.getContext("2d");
  ctx.drawImage(sheet, crop.left, crop.top, crop.width, crop.height, 0, 0, crop.width, crop.height);

  // Erase every piece of text so letters don't act as walls.
  const boxes = textItems.map((item) => textBox(item, viewport, crop));
  const clean = createCanvas(crop.width, crop.height);
  const cleanCtx = clean.getContext("2d");
  cleanCtx.drawImage(map, 0, 0);
  cleanCtx.fillStyle = "#FFFFFF";
  for (const b of boxes) cleanCtx.fillRect(b.x1 - 1, b.y1 - 1, b.x2 - b.x1 + 2, b.y2 - b.y1 + 2);
  const walls = wallMask(cleanCtx.getImageData(0, 0, crop.width, crop.height).data, crop.width, crop.height);

  const numbers = textItems
    .map((item, index) => ({ str: item.str.trim(), box: boxes[index] }))
    .filter((t) => /^[A-Z]?\d{2,4}[A-Z]?$/i.test(t.str));

  const floorRooms = [];
  for (const { item, kind: baseKind } of labelItems) {
    let kind = baseKind;
    const label = textBox(item, viewport, crop);
    const neighbours = textItems
      .map((other, index) => ({ str: other.str.trim(), box: boxes[index], other }))
      .filter((n) => n.other !== item && boxGap(n.box, label) < label.size * 1.2);
    if (neighbours.some((n) => NOT_A_RESTROOM.test(n.str))) continue;
    if (kind.generic) {
      const gender = NEARBY_GENDER.find((g) => neighbours.some((n) => g.pattern.test(n.str)));
      if (gender) kind = { ...kind, gender: gender.gender, name: gender.name };
    }
    // Two labels in one room (e.g. "FAMILY /" + "RR"): keep the first.
    if (floorRooms.some((room) => pointInPolygon([label.cx, label.cy], room.outline))) continue;
    const traced = traceRoom(walls, crop.width, crop.height, label);
    if (traced.method === "box") {
      // "FAMILY" alone in a big room is a family/living room.
      if (kind.strict) continue;
      // Labels outside the drawing (title blocks, legends) have no walls nearby.
      let wallCount = 0;
      const reach = Math.round(label.size * 4);
      for (let y = Math.max(0, Math.round(label.cy) - reach); y < Math.min(crop.height, Math.round(label.cy) + reach); y++) {
        for (let x = Math.max(0, Math.round(label.cx) - reach); x < Math.min(crop.width, Math.round(label.cx) + reach); x++) {
          wallCount += walls[y * crop.width + x];
        }
      }
      if (wallCount < reach * 4) continue;
    }
    // Room number: the closest number just below or beside the label.
    const number = numbers
      .map((n) => ({ ...n, d: Math.hypot(n.box.cx - label.cx, n.box.cy - label.cy) }))
      .filter((n) => n.d < label.size * 4 && (traced.method === "box" || pointInPolygon([n.box.cx, n.box.cy], traced.outline)))
      .sort((a, b) => a.d - b.d)[0];
    const name = number ? `${kind.name} ${number.str}` : kind.name;
    floorRooms.push({ ...traced, name, gender: kind.gender, label });
    if (process.env.DEBUG_SIZES) {
      console.log(`  size ${building} | ${floor} | ${name} | ratio ${(Math.sqrt(polygonArea(traced.outline)) / label.size).toFixed(1)} | text ${label.size.toFixed(1)}`);
    }
    summary.byMethod[traced.method] = (summary.byMethod[traced.method] ?? 0) + 1;
  }

  const used = new Map();
  for (const room of floorRooms) {
    let id = `${slug(building)}-${slug(floor)}-${slug(room.name)}`;
    const n = (used.get(id) ?? 0) + 1;
    used.set(id, n);
    if (n > 1) id += `-${n}`;
    results.push({ id, building, floor, label: room.name, gender: room.gender, outline: room.outline, method: room.method });
  }
  if (floorRooms.length) summary.withRestrooms++;
  summary.restrooms += floorRooms.length;
  console.log(`${sourceFile.padEnd(52)} ${floorRooms.map((r) => `${r.name} [${r.method}]`).join(", ") || "-"}`);

  if (writeReview) {
    const colors = { men: "47,125,225", women: "214,51,138", "all-gender": "138,79,216" };
    for (const room of floorRooms) {
      ctx.beginPath();
      room.outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = `rgba(${colors[room.gender]},0.35)`;
      ctx.fill();
      ctx.lineWidth = room.method === "box" ? 2 : 3;
      ctx.setLineDash(room.method === "box" ? [6, 4] : []);
      ctx.strokeStyle = room.method === "box" ? "rgb(230,120,0)" : `rgb(${colors[room.gender]})`;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    await writeFile(join(reviewDirectory, sourceFile.replace(/\.pdf$/i, ".png")), map.toBuffer("image/png"));
  }
  await loadingTask.destroy();
}

const body = results
  .map(({ id, building, floor, label, gender, outline, method }) => `  {
    id: ${JSON.stringify(id)},
    building: ${JSON.stringify(building)},
    floor: ${JSON.stringify(floor)},
    type: "restroom",
    label: ${JSON.stringify(label)},
    gender: ${JSON.stringify(gender)},
    // ${method}
    outline: [${outline.map(([x, y]) => `[${x}, ${y}]`).join(", ")}],
  },`)
  .join("\n");

await writeFile(
  outputFile,
  `// Generated by scripts/find-restrooms.mjs; rerun it instead of editing this file.
// Fix individual entries with MANUAL_POIS / HIDDEN_POI_IDS in points-of-interest.ts.
// Outlines are in source-PNG pixels. The comment on each entry says how it was
// found: "fill" (traced room walls), "fill+closeN" (walls thickened by N px to
// close a doorway first) or "box" (no walls found; box around the label).
import type { FloorPoi } from "./points-of-interest";

export const GENERATED_RESTROOMS: readonly FloorPoi[] = [
${body}
];
`,
);

console.log(
  `\n${summary.restrooms} restrooms on ${summary.withRestrooms} of ${summary.floors} floors`,
  summary.byMethod,
);
console.log(`Wrote ${outputFile}`);
if (writeReview) console.log(`Review images in ${reviewDirectory}`);
