// Place Value Blocks (Base-X) - p5.js proof of concept (merged + surface grid + place-value coloring)
// - Systematically packs unit cubes in base X: rods along +x, stack along +z to make plates, stack along -y to make cubes.
// - Collapses completed RODS into prisms, completed PLATES into prisms, completed CUBES into single cubes, recursively at all levels.
// - Draws "fake cube-of-cubes / plate-of-cubes" look with UNIT-SPACED surface grid lines on collapsed shapes (outside faces only).
// - Coloring is by PLACE EXPONENT: X^0 units, X^1 rods, X^2 plates, X^3 cubes, X^4+ higher orders.
// - Controls:
//   * Up/Down arrows (hold): +/- decimal number (accelerates)
//   * Left/Right arrows: +/- base
//   * Text inputs for both decimal number and base
// - Gap slider controls gapBetween[1] (between thousand-cubes)

let numInput, baseInput, infoP;
let N = 35;       // decimal number
let baseX = 3;    // base
const MIN_BASE = 2;
const MAX_BASE = 16;

let gapSlider;
let thousandGap = 0.5; // spacing between thousand-cubes

// Arrow key hold variables
let holdFrames = 0;
const INITIAL_REPEAT_DELAY = 12; // frames before repeat starts
const REPEAT_RATE = 3;           // frames between repeats once held

// Performance cap: caps represented UNIT cubes (not primitives)
// const MAX_CUBES_DRAWN = 12000;
const MAX_CUBES_DRAWN = 10000000;




// Scene sizing
const TARGET_SCENE_SIZE = 320;

// Styling (tweak to taste)
const OUTLINE_STROKE_ALPHA = 140;
const GRID_STROKE_ALPHA = 160;
const OUTLINE_STROKE_WEIGHT = 1.0;
const GRID_STROKE_WEIGHT = 0.8;


// --- Recursive layout cache (recomputed when base/maxIndex/gap changes) ---
let layoutCache = null;
let prevThousandGap = null;

// ----------------------- Place palette -----------------------


// ----------------------- Setup / UI -----------------------
function setup() {
  createCanvas(windowWidth, windowHeight, WEBGL);

  // Decimal input
  numInput = createInput(String(N), "number");
  numInput.position(12, 12);
  numInput.size(160);
  numInput.input(() => {
    const v = parseInt(numInput.value(), 10);
    if (Number.isFinite(v)) N = Math.max(0, v);
  });

  // Base input
  baseInput = createInput(String(baseX), "number");
  baseInput.position(12, 44);
  baseInput.size(160);
  baseInput.input(() => {
    const v = parseInt(baseInput.value(), 10);
    if (Number.isFinite(v)) {
      baseX = clamp(v, MIN_BASE, MAX_BASE);
      baseInput.value(String(baseX));
      layoutCache = null;
      // palette is based on exponent, not base, but maxExp shown changes with packing;
      // we rebuild lazily in draw() based on prims.
    }
  });

  // Gap slider for gapBetween[1]
  gapSlider = createSlider(0, 5, 0, 0.1);
  gapSlider.position(width / 2, 50);
  gapSlider.style("width", "160px");

  // Info
  infoP = createP("");
  infoP.position(12, 70);
  infoP.style("font-family", "monospace");
  infoP.style("font-size", "12px");
  infoP.style("color", "#111");
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

// ----------------------- Formatting -----------------------
function toBaseString(n, base) {
  if (n === 0) return "0";
  const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let s = "";
  let x = n;
  while (x > 0) {
    const r = x % base;
    s = digits[r] + s;
    x = Math.floor(x / base);
  }
  return s;
}

function groupDigits(str, groupSize = 3) {
  let out = "";
  let count = 0;
  for (let i = str.length - 1; i >= 0; i--) {
    out = str[i] + out;
    count++;
    if (count === groupSize && i !== 0) {
      out = "," + out;
      count = 0;
    }
  }
  return out;
}

function toBaseStringWithCommas(n, base) {
  return groupDigits(toBaseString(n, base), 3);
}

// ----------------------- Layout cache -----------------------
function ensureLayoutCache(base, maxIndex) {
  // invalidate cache if slider changed
  if (prevThousandGap === null || prevThousandGap !== thousandGap) {
    layoutCache = null;
    prevThousandGap = thousandGap;
  }

  if (layoutCache && layoutCache.base === base && layoutCache.maxIndex === maxIndex) return;

  const cap = [0];        // 1-indexed: unit-cubes contained in a level block
  const extent = [0];     // 1-indexed: spatial size (grid units) of a level block
  const gapBetween = [0]; // 1-indexed: gap between blocks of this level when packed above

  // Level 1 ("thousand cube") has base^3 unit cubes, extent base
  cap[1] = base * base * base;
  extent[1] = base;
  gapBetween[1] = thousandGap;

  // Compute levels until capacity exceeds maxIndex
  let L = 1;
  while (cap[L] <= maxIndex) {
    L++;
    cap[L] = cap[L - 1] * cap[1];

    // Your current scaling rule ties higher gaps to (base * gapBetween[1])^(3*(L-1))
    // If you ever want "pure" math gaps: gapBetween[L] = intPow(base, 3*(L-1));
    gapBetween[L] = intPow(base * gapBetween[1], 3 * (L - 1));

    // extent recursion: base blocks with (base-1) gaps of previous level
    extent[L] = base * extent[L - 1] + (base - 1) * gapBetween[L - 1];
  }

  layoutCache = { base, maxIndex, L, cap, extent, gapBetween };
}

function intPow(a, e) {
  let r = 1;
  for (let k = 0; k < e; k++) r *= a;
  return r;
}

// ----------------------- Primitives + Merging -----------------------
// Primitive: { cx,cy,cz, sx,sy,sz, placeExp, (optional) isMerged }
// All cx/cy/cz and sx/sy/sz are in GRID UNITS.

function buildPrimitives(totalN, base) {
  if (totalN <= 0) return [];

  ensureLayoutCache(base, totalN - 1);
  const { L, cap } = layoutCache;

  // Choose smallest level that can contain totalN
  let level = 1;
  while (level < L && cap[level] < totalN) level++;

  const prims = [];
  emitFilledAtLevel(prims, totalN, base, level, 0, 0, 0, cap);
  return prims;
}

// ox,oy,oz = "top-left-near" corner in grid units
// +x right, +z forward, and stacking DOWN in -y (so sizes extend downward).
function emitFilledAtLevel(prims, nUnits, base, level, ox, oy, oz, cap) {
  if (nUnits <= 0) return;

  // Access cache arrays
  const { extent, gapBetween } = layoutCache;

  // Full cube at this level -> one cube (placeExp = 3*level)
  if (nUnits === cap[level]) {
    const size = extent[level];
    const placeExp = 3 * level;
    prims.push(makeBoxPrimitive(ox, oy, oz, size, size, size, placeExp, true));
    return;
  }

  // Level 1: handle rods + plates + unit cubes
  if (level === 1) {
    emitUnitsWithRodAndPlateCollapse(prims, nUnits, base, ox, oy, oz);
    return;
  }

  // Place child blocks (level-1) in base×base×base (x then z then -y)
  const childLevel = level - 1;
  const childCap = cap[childLevel];
  const childExtent = extent[childLevel];
  const childGap = gapBetween[childLevel];
  const stride = childExtent + childGap;

  const itemsPerPlate = base * base;          // x*z blocks at fixed y-layer
  const plateCapUnits = itemsPerPlate * childCap;

  // 1) Full plates -> one prism each
  const fullPlates = Math.floor(nUnits / plateCapUnits);
  for (let py = 0; py < fullPlates; py++) {
    // A plate is base by base child blocks, thickness 1 child block in y
    const plateSizeX = base * childExtent + (base - 1) * childGap;
    const plateSizeZ = base * childExtent + (base - 1) * childGap;
    const plateSizeY = childExtent;

    const plateOriginX = ox;
    const plateOriginY = oy - py * stride;
    const plateOriginZ = oz;

    // This plate represents exponent: child contributes 3*(level-1), plate adds +2 => 3*(level-1)+2
    const placeExp = 3 * (level - 1) + 2;

    prims.push(makeBoxPrimitive(
      plateOriginX, plateOriginY, plateOriginZ,
      plateSizeX, plateSizeY, plateSizeZ,
      placeExp,
      true
    ));
  }

  let rem = nUnits - fullPlates * plateCapUnits;
  if (rem <= 0) return;

  // 2) Partial plate: fill full child items, then recurse into the next partial child
  // 2) Partial plate at y = fullPlates: collapse full RODS of child blocks first
  const plateY = fullPlates;
  const plateOX = ox;
  const plateOY = oy - plateY * stride;
  const plateOZ = oz;

  // How many FULL child blocks do we have in the remainder?
  const fullChildBlocks = Math.floor(rem / childCap);
  const remInChild = rem - fullChildBlocks * childCap;

  // Full rods = full rows of length `base` along +x, stacked along +z
  const fullRods = Math.floor(fullChildBlocks / base);
  const leftoverBlocks = fullChildBlocks - fullRods * base;

  // (A rod at this level is X^(3*(level-1)+1))
  const rodPlaceExp = 3 * (level - 1) + 1;

  // --- 2a) Emit full rods (each rod is base child-blocks along x) ---
  for (let rz = 0; rz < fullRods; rz++) {
    const rodOX = plateOX;
    const rodOY = plateOY;
    const rodOZ = plateOZ + rz * stride;

    const rodSizeX = base * childExtent + (base - 1) * childGap;
    const rodSizeY = childExtent;
    const rodSizeZ = childExtent;

    prims.push(makeBoxPrimitive(
      rodOX, rodOY, rodOZ,
      rodSizeX, rodSizeY, rodSizeZ,
      rodPlaceExp,
      true
    ));
  }

  // --- 2b) Emit leftover full child blocks in the next (partial) rod row ---
  const rowZ = fullRods; // next z-row after the full rods
  for (let x = 0; x < leftoverBlocks; x++) {
    const childOX = plateOX + x * stride;
    const childOY = plateOY;
    const childOZ = plateOZ + rowZ * stride;

    emitFilledAtLevel(prims, childCap, base, childLevel, childOX, childOY, childOZ, cap);
  }

  // --- 2c) Recurse into the partial child block (if any) ---
  if (remInChild > 0) {
    const x = leftoverBlocks;
    const childOX = plateOX + x * stride;
    const childOY = plateOY;
    const childOZ = plateOZ + rowZ * stride;

    emitFilledAtLevel(prims, remInChild, base, childLevel, childOX, childOY, childOZ, cap);
  }

  const nextItem = fullChildBlocks;
  const gx = nextItem % base;
  const gz = Math.floor(nextItem / base) % base;

  const childOX = plateOX + gx * stride;
  const childOY = plateOY;
  const childOZ = plateOZ + gz * stride;

  emitFilledAtLevel(prims, remInChild, base, childLevel, childOX, childOY, childOZ, cap);
}

// Level 1: units with ROD + PLATE collapse
function emitUnitsWithRodAndPlateCollapse(prims, nUnits, base, ox, oy, oz) {
  const unitsPerRod = base;        // X^1
  const unitsPerPlate = base * base; // X^2

  // --- 1) Full plates (X^2) ---
  const fullPlates = Math.floor(nUnits / unitsPerPlate);
  for (let py = 0; py < fullPlates; py++) {
    // plate prism: size base by base, thickness 1
    prims.push(makeBoxPrimitive(
      ox, oy - py, oz,
      base, 1, base,
      2,   // placeExp = 2 (X^2)
      true
    ));
  }

  let rem = nUnits - fullPlates * unitsPerPlate;
  if (rem <= 0) return;

  // --- 2) Partial plate at y = fullPlates ---
  const plateOY = oy - fullPlates;

  // Full rods (X^1) within that partial plate.
  // Fill order: rods along +x, then stack rods along +z within the plate.
  const fullRods = Math.floor(rem / unitsPerRod);
  const remUnits = rem - fullRods * unitsPerRod;

  for (let r = 0; r < fullRods; r++) {
    // Each rod occupies x:0..base-1 at fixed z=r
    prims.push(makeBoxPrimitive(
      ox, plateOY, oz + r,
      base, 1, 1,
      1,   // placeExp = 1 (X^1)
      true
    ));
  }

  if (remUnits <= 0) return;

  // Remaining units in the next rod row (z = fullRods)
  const z = fullRods;
  for (let t = 0; t < remUnits; t++) {
    const x = t;
    prims.push({
      cx: ox + x + 0.5,
      cy: plateOY - 0.5,
      cz: oz + z + 0.5,
      sx: 1,
      sy: 1,
      sz: 1,
      placeExp: 0, // units X^0
      isMerged: false
    });
  }
}

function makeBoxPrimitive(ox, oy, oz, sx, sy, sz, placeExp, isMerged) {
  const cx = ox + sx / 2;
  const cy = oy - sy / 2;
  const cz = oz + sz / 2;
  return { cx, cy, cz, sx, sy, sz, placeExp, isMerged };
}

function computePrimitiveBounds(prims) {
  if (!prims.length) return { cx: 0, cy: 0, cz: 0, dx: 1, dy: 1, dz: 1 };

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const p of prims) {
    const x0 = p.cx - p.sx / 2, x1 = p.cx + p.sx / 2;
    const y0 = p.cy - p.sy / 2, y1 = p.cy + p.sy / 2;
    const z0 = p.cz - p.sz / 2, z1 = p.cz + p.sz / 2;

    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (z0 < minZ) minZ = z0;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
    if (z1 > maxZ) maxZ = z1;
  }

  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    cz: (minZ + maxZ) / 2,
    dx: (maxX - minX),
    dy: (maxY - minY),
    dz: (maxZ - minZ)
  };
}

// function colorKeyHTML(maxExpToShow) {
//   // Build a compact legend like: [swatch] X^0 Units, [swatch] X^1 Rods, ...
//   // Uses placePalette[] which is already RGB arrays.
//   const labelFor = (e) => {
//     if (e === 0) return "Units";
//     if (e === 1) return "Rods";
//     if (e === 2) return "Plates";
//     if (e === 3) return "Cubes";
//     return `X^${e}`;
//   };

//   let html = `<div style="margin-top:6px;"><b>Color Key:</b> `;
//   for (let e = 0; e <= maxExpToShow; e++) {
//     const col = placePalette[e] || [200, 200, 200];
//     const swatch = `
//       <span style="
//         display:inline-block;
//         width:10px;height:10px;
//         margin:0 4px 0 10px;
//         background: rgb(${col[0]},${col[1]},${col[2]});
//         border:1px solid rgba(0,0,0,0.35);
//         vertical-align:middle;
//       "></span>`;
//     html += `${swatch}<span style="vertical-align:middle;">X^${e} ${labelFor(e)}</span>`;
//   }
//   html += `</div>`;
//   return html;
// }

function colorKeyHTML(maxExpToShow) {
  const labelFor = (e) => {
    if (e === 0) return "1";
    if (e === 1) return "10";
    if (e === 2) return "100";
    if (e === 3) return "1,000";
    if (e === 4) return "10,000";
    if (e === 5) return "100,000";
    if (e === 6) return "1,000,000";
    if (e === 7) return "10,000,000";
    if (e === 8) return "100,000,000";
    if (e === 9) return "1,000,000,000";
    return `X^${e}`;
  };

  let html = `
    <div style="margin-top:8px;">
      <b>Color Key:</b>
      <div style="margin-top:4px;">
  `;

  for (let e = 0; e <= maxExpToShow; e++) {
    // const col = placePalette[e] || [200, 200, 200];
    const col = colorForPlaceExp(e);
    html += `
      <div style="
        display:flex;
        align-items:center;
        margin:2px 0;
      ">
        <span style="
          display:inline-block;
          width:12px;
          height:12px;
          background: rgb(${col[0]},${col[1]},${col[2]});
          border:1px solid rgba(0,0,0,0.35);
          margin-right:6px;
        "></span>
        <!-- <span>X^${e} ${labelFor(e)}</span> -->
        <span>${labelFor(e)}</span>
      </div>
    `;
  }

  html += `
      </div>
    </div>
  `;

  return html;
}



// ----------------------- Surface grid drawing (batched) -----------------------
function drawSurfaceGridForBoxBatched(w, h, d, unitStep) {
  // Box centered at (0,0,0), outside faces only.
  // unitStep is in SCENE units (should be scaleUnit for "always unit spacing").
  const eps = 1e-6;

  const stepX = unitStep;
  const stepY = unitStep;
  const stepZ = unitStep;

  beginShape(LINES);

  // FRONT (+z) and BACK (-z)
  if (stepX > 0) {
    for (let x = -w / 2 + stepX; x < w / 2 - eps; x += stepX) {
      // front
      vertex(x, -h / 2, +d / 2);
      vertex(x, +h / 2, +d / 2);
      // back
      vertex(x, -h / 2, -d / 2);
      vertex(x, +h / 2, -d / 2);
    }
  }
  if (stepY > 0) {
    for (let y = -h / 2 + stepY; y < h / 2 - eps; y += stepY) {
      // front
      vertex(-w / 2, y, +d / 2);
      vertex(+w / 2, y, +d / 2);
      // back
      vertex(-w / 2, y, -d / 2);
      vertex(+w / 2, y, -d / 2);
    }
  }

  // RIGHT (+x) and LEFT (-x)
  if (stepZ > 0) {
    for (let z = -d / 2 + stepZ; z < d / 2 - eps; z += stepZ) {
      // right
      vertex(+w / 2, -h / 2, z);
      vertex(+w / 2, +h / 2, z);
      // left
      vertex(-w / 2, -h / 2, z);
      vertex(-w / 2, +h / 2, z);
    }
  }
  if (stepY > 0) {
    for (let y = -h / 2 + stepY; y < h / 2 - eps; y += stepY) {
      // right
      vertex(+w / 2, y, -d / 2);
      vertex(+w / 2, y, +d / 2);
      // left
      vertex(-w / 2, y, -d / 2);
      vertex(-w / 2, y, +d / 2);
    }
  }

  // TOP (+y) and BOTTOM (-y)
  if (stepX > 0) {
    for (let x = -w / 2 + stepX; x < w / 2 - eps; x += stepX) {
      // top
      vertex(x, +h / 2, -d / 2);
      vertex(x, +h / 2, +d / 2);
      // bottom
      vertex(x, -h / 2, -d / 2);
      vertex(x, -h / 2, +d / 2);
    }
  }
  if (stepZ > 0) {
    for (let z = -d / 2 + stepZ; z < d / 2 - eps; z += stepZ) {
      // top
      vertex(-w / 2, +h / 2, z);
      vertex(+w / 2, +h / 2, z);
      // bottom
      vertex(-w / 2, -h / 2, z);
      vertex(+w / 2, -h / 2, z);
    }
  }

  endShape();
}

function colorForPlaceExp(exp) {
  // 3 base hues: cube/rod/plate
  // exp%3: 0=cube-type, 1=rod-type, 2=plate-type
  const type = ((exp % 3) + 3) % 3;
  const level = Math.floor(exp / 3);

  // Hues in HSB (0..360):
  // yellow ~ 55, blue ~ 210, red ~ 0
  const hues = [55, 210, 0];

  // Darken as level increases:
  // brightness drops, and saturation nudges up slightly
  const b0 = 100;          // starting brightness
  const bStep = 10;       // brightness drop per level
  // const brightness = Math.max(35, b0 - level * bStep);
  const brightness = b0 - level * bStep

  const s0 = 100;
  const sStep = 5;
  // const saturation = Math.min(95, s0 + level * sStep);
  const saturation = s0 + level * sStep;

  // Convert to RGB array
  push();
  colorMode(HSB, 360, 100, 100);
  const c = color(hues[type], saturation, brightness);
  pop();
  colorMode(RGB, 255);

  return [red(c), green(c), blue(c)];
}


// ----------------------- Draw loop -----------------------
function draw() {
  background(248);
  orbitControl();

  // Lights
  // ambientLight(110);
  // directionalLight(255, 255, 255, -0.6, -0.8, -1.0);
  
  ambientLight(110);
  directionalLight(255, 255, 255, -300, 500, -300);

  // Update gap from slider (cache invalidated inside ensureLayoutCache)
  thousandGap = gapSlider.value();

  // HOLD to increment/decrement N
  let delta = 0;
  if (keyIsDown(UP_ARROW)) {
    holdFrames++;
    if (holdFrames === 1 || (holdFrames > INITIAL_REPEAT_DELAY && holdFrames % REPEAT_RATE === 0)) {
      delta = holdFrames > 90 ? 10 : holdFrames > 45 ? 5 : 1;
    }
  } else if (keyIsDown(DOWN_ARROW)) {
    holdFrames++;
    if (holdFrames === 1 || (holdFrames > INITIAL_REPEAT_DELAY && holdFrames % REPEAT_RATE === 0)) {
      delta = holdFrames > 90 ? -10 : holdFrames > 45 ? -5 : -1;
    }
  } else {
    holdFrames = 0;
  }

  if (delta !== 0) {
    N = Math.max(0, N + delta);
    numInput.value(String(N));
  }

  // Cap represented unit cubes for performance
  const unitsToRepresent = Math.min(N, MAX_CUBES_DRAWN);

  // Build merged primitives
  const prims = buildPrimitives(unitsToRepresent, baseX);

  // Determine palette size needed by max exponent present
  let maxExp = 0;
  for (const p of prims) maxExp = Math.max(maxExp, p.placeExp || 0);
  // ensurePlacePalette(maxExp);
  
  // const maxExpToShow = Math.min(maxExp, 9); // cap so the UI doesn't get huge
  const maxExpToShow = 9; // cap so the UI doesn't get huge
  // ensurePlacePalette(maxExpToShow);
  

  // Bounds for scaling/centering
  const b = computePrimitiveBounds(prims);
  const maxDim = Math.max(b.dx, b.dy, b.dz);
  let scaleUnit = maxDim > 0 ? (TARGET_SCENE_SIZE / maxDim) : 10;
  
  const rawScaleUnit = maxDim > 0 ? (TARGET_SCENE_SIZE / maxDim) : 10;

  // cap how big a single unit can get
  const MAX_SCALE_UNIT = 35;   // try 25–60
  const MIN_SCALE_UNIT = 2;    // optional, keeps huge numbers from becoming microscopic

  scaleUnit = constrain(rawScaleUnit, MIN_SCALE_UNIT, MAX_SCALE_UNIT);
  

  // Axes (faint)
  // push();
  // stroke(0, 30);
  // strokeWeight(1);
  // line(-TARGET_SCENE_SIZE * 0.6, 0, 0, TARGET_SCENE_SIZE * 0.6, 0, 0);
  // line(0, -TARGET_SCENE_SIZE * 0.6, 0, 0, TARGET_SCENE_SIZE * 0.6, 0);
  // line(0, 0, -TARGET_SCENE_SIZE * 0.6, 0, 0, TARGET_SCENE_SIZE * 0.6);
  // pop();

  // Draw shapes
  for (const p of prims) {
    // const col = placePalette[p.placeExp] || [200, 200, 200];
    
    const col = colorForPlaceExp(p.placeExp || 0);


    push();

    // Position
    const sx = (p.cx - b.cx) * scaleUnit;
    const sy = (p.cy - b.cy) * scaleUnit;
    const sz = (p.cz - b.cz) * scaleUnit;
    translate(sx, sy, sz);

    // Fill + outline
    ambientMaterial(col[0], col[1], col[2]);
    // stroke(0, OUTLINE_STROKE_ALPHA);
    // strokeWeight(OUTLINE_STROKE_WEIGHT);
    
    
//     stroke(0)
//     strokeWeight(3)
//     box(p.sx * scaleUnit, p.sy * scaleUnit, p.sz * scaleUnit);

//     // Surface unit grid (outside faces only) for merged shapes
//     if (p.isMerged) {
//       noFill(); // important to avoid z-fighting with grid lines
//       stroke(0, GRID_STROKE_ALPHA);
//       strokeWeight(GRID_STROKE_WEIGHT);

//       const w = p.sx * scaleUnit;
//       const h = p.sy * scaleUnit;
//       const d = p.sz * scaleUnit;

//       // Always unit spacing: 1 grid unit -> scaleUnit scene units
//       drawSurfaceGridForBoxBatched(w, h, d, scaleUnit);
//     }
    
    // Decrease stroke thickness as block count grows
    const strokeScale = constrain(
      1 / Math.sqrt(unitsToRepresent / 200 + 1),
      0.25,
      1
    );

        stroke(0);
    strokeWeight(3 * strokeScale);
    box(p.sx * scaleUnit, p.sy * scaleUnit, p.sz * scaleUnit);

    // Surface unit grid (outside faces only) for merged shapes
    if (p.isMerged) {
      noFill();
      stroke(0, GRID_STROKE_ALPHA);
      strokeWeight(GRID_STROKE_WEIGHT * strokeScale);

      const w = p.sx * scaleUnit;
      const h = p.sy * scaleUnit;
      const d = p.sz * scaleUnit;

      drawSurfaceGridForBoxBatched(w, h, d, scaleUnit);
    }

    pop();
  }

  // UI overlay
  const shownNote = (N > MAX_CUBES_DRAWN)
    ? ` (showing first ${MAX_CUBES_DRAWN.toLocaleString()} units)`
    : "";

  const baseStr = toBaseStringWithCommas(N, baseX);

  // infoP.html(
  //   `Decimal N: <b>${N.toLocaleString()}</b>${shownNote}<br/>` +
  //   `Base-${baseX}: <b>${baseStr}</b><br/>` +
  //   `Gap (thousand): <b>${thousandGap.toFixed(1)}</b><br/>` +
  //   `Controls: Up/Down = N (hold), Left/Right = base<br/>` +
  //   `Color: place value (X^0 units, X^1 rods, X^2 plates, X^3 cubes, ...)`
  // );
  infoP.html(
    `Decimal N: <b>${N.toLocaleString()}</b>${shownNote}<br/>` +
    `Base-${baseX}: <b>${baseStr}</b><br/>` +
    `Gap (thousand): <b>${thousandGap.toFixed(1)}</b><br/>` +
    `Controls: Up/Down = N (hold), Left/Right = base<br/>` +
    `Color: place value (X^0 units, X^1 rods, X^2 plates, X^3 cubes, ...)` +
    colorKeyHTML(maxExpToShow)
  );
}

// ----------------------- Keyboard -----------------------
function keyPressed() {
  if ([LEFT_ARROW, RIGHT_ARROW, UP_ARROW, DOWN_ARROW].includes(keyCode)) return false;
}

function keyReleased() {
  if (keyCode === RIGHT_ARROW) {
    baseX = clamp(baseX + 1, MIN_BASE, MAX_BASE);
    baseInput.value(String(baseX));
    layoutCache = null;
  } else if (keyCode === LEFT_ARROW) {
    baseX = clamp(baseX - 1, MIN_BASE, MAX_BASE);
    baseInput.value(String(baseX));
    layoutCache = null;
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
