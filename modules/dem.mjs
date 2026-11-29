// BridgeSketch 3D · 0.6.8: terrain from an imported DTM (bs3d-terrain packet, see terrain-packet.mjs). This module turns
// { packet, placement } into (a) a ground-height function in the scene frame, with the bridge corridor carved out of the
// DTM so the approach fills, road cuts and abutments sit on it, and (b) the meshes: a multi-resolution height field,
// water surfaces from the water zones, road ribbons and forest placement. terrain.mjs wires them into addEnvironment.
import * as T from 'three';
import { crossAt, frame, girderDepth, girderTop, profile, slopedWings, stations, supportStation, totalLength } from './geometry.mjs';
import { packetToScene, sceneToPacket } from './terrain-packet.mjs';
import { ROAD_RAISE, approachLink, linkBlend, roadIndex, roadLanes, roadPath, roadProfile, underpassLevels } from './road-path.mjs';

const RAD = Math.PI / 180,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ---------------------------------------------------------------------------------------------- */
/* Per-packet data (cached): grid without holes, water rasters                                      */
/* ---------------------------------------------------------------------------------------------- */

const prepared = new WeakMap();
let nextId = 1;

// NaN cells take the mean of their valid neighbours, pass after pass; what is left after 80 passes takes the grid mean.
function fillHoles(z, cols, rows) {
  let missing = [];
  for (let i = 0; i < z.length; i++) if (!Number.isFinite(z[i])) missing.push(i);
  if (!missing.length) return z;
  const out = Float32Array.from(z);
  for (const i of missing) out[i] = NaN;
  for (let pass = 0; pass < 80 && missing.length; pass++) {
    const fill = [],
      rest = [];
    for (const i of missing) {
      const c = i % cols,
        r = (i - c) / cols;
      let sum = 0,
        n = 0;
      if (c > 0 && out[i - 1] === out[i - 1]) (sum += out[i - 1]), n++;
      if (c < cols - 1 && out[i + 1] === out[i + 1]) (sum += out[i + 1]), n++;
      if (r > 0 && out[i - cols] === out[i - cols]) (sum += out[i - cols]), n++;
      if (r < rows - 1 && out[i + cols] === out[i + cols]) (sum += out[i + cols]), n++;
      if (n) fill.push(i, sum / n);
      else rest.push(i);
    }
    for (let k = 0; k < fill.length; k += 2) out[fill[k]] = fill[k + 1];
    missing = rest;
  }
  if (missing.length) {
    let sum = 0,
      n = 0;
    for (let i = 0; i < out.length; i++) if (out[i] === out[i]) (sum += out[i]), n++;
    for (const i of missing) out[i] = n ? sum / n : 0;
  }
  return out;
}

export function prepare(packet) {
  let p = prepared.get(packet);
  if (p) return p;
  const filled = fillHoles(packet.mnt, packet.grid.cols, packet.grid.rows);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < filled.length; i++) {
    if (filled[i] < lo) lo = filled[i];
    if (filled[i] > hi) hi = filled[i];
  }
  p = { filled, lo, hi, water: new Map(), id: nextId++ };
  prepared.set(packet, p);
  return p;
}

export function demKey(dem) {
  const pl = dem.placement;
  return `${prepare(dem.packet).id}|${pl.cx.toFixed(3)},${pl.cy.toFixed(3)},${pl.azimuth.toFixed(4)},${pl.zOffset.toFixed(3)}`;
}

/* ---------------------------------------------------------------------------------------------- */
/* Water zones: raster of signed distance to the shore (+ inside) and water level                   */
/* ---------------------------------------------------------------------------------------------- */

function insidePolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j],
      b = poly[i];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

// Distance (in cells) from every cell to the nearest cell flagged in `seed` (chamfer 1 / √2).
function chamfer(seed, nx, ny) {
  const d = new Float32Array(nx * ny).fill(1e9),
    R2 = Math.SQRT2;
  for (let i = 0; i < d.length; i++) if (seed[i]) d[i] = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let v = d[k];
      if (i > 0) v = Math.min(v, d[k - 1] + 1);
      if (j > 0) {
        v = Math.min(v, d[k - nx] + 1);
        if (i > 0) v = Math.min(v, d[k - nx - 1] + R2);
        if (i < nx - 1) v = Math.min(v, d[k - nx + 1] + R2);
      }
      d[k] = v;
    }
  for (let j = ny - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      let v = d[k];
      if (i < nx - 1) v = Math.min(v, d[k + 1] + 1);
      if (j < ny - 1) {
        v = Math.min(v, d[k + nx] + 1);
        if (i < nx - 1) v = Math.min(v, d[k + nx + 1] + R2);
        if (i > 0) v = Math.min(v, d[k + nx - 1] + R2);
      }
      d[k] = v;
    }
  return d;
}

// 0.7.2: smooth shore of a water zone. Two rounds of corner cutting (Chaikin) round the angles of the traced or drawn
// outline. Each cut takes a quarter of the edge but never more than `reach` metres (then half of it): a river drawn
// with four points keeps its length and width, only its corners are rounded (by 4 m or so).
export function smoothOutline(polygon, rounds = 2, reach = 3) {
  let pts = polygon;
  for (let n = 0; n < rounds && pts.length >= 3; n++) {
    const next = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length],
        t = Math.min(0.25, reach / 2 ** n / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1));
      next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t]);
    }
    pts = next;
  }
  return pts;
}

function waterRaster(packet, zone) {
  const P = prepare(packet);
  let r = P.water.get(zone);
  if (r) return r;
  const g = packet.grid,
    wc = Math.max(2, g.cell),
    outline = smoothOutline(zone.polygon),
    xs = outline.map(p => p[0]),
    ys = outline.map(p => p[1]),
    margin = 10,
    bx0 = Math.min(...xs) - margin,
    by0 = Math.min(...ys) - margin,
    nx = Math.max(2, Math.ceil((Math.max(...xs) + margin - bx0) / wc)),
    ny = Math.max(2, Math.ceil((Math.max(...ys) + margin - by0) / wc));
  // Scanline fill of the polygon (cell centres).
  const mask = new Uint8Array(nx * ny),
    rowsX = Array.from({ length: ny }, () => []);
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[j],
      b = outline[i];
    if (a[1] === b[1]) continue;
    const lo = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - by0) / wc - 0.5)),
      hi = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1]) - by0) / wc - 0.5));
    for (let row = lo; row <= hi; row++) {
      const y = by0 + (row + 0.5) * wc;
      if (a[1] > y !== b[1] > y) rowsX[row].push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
  }
  for (let row = 0; row < ny; row++) {
    const list = rowsX[row].sort((p, q) => p - q);
    for (let k = 0; k + 1 < list.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((list[k] - bx0) / wc - 0.5)),
        i1 = Math.min(nx - 1, Math.floor((list[k + 1] - bx0) / wc - 0.5));
      for (let i = i0; i <= i1; i++) mask[row * nx + i] = 1;
    }
  }
  const outside = mask.map(v => 1 - v),
    dIn = chamfer(outside, nx, ny),
    dOut = chamfer(mask, nx, ny),
    sd = new Float32Array(nx * ny);
  let maxSd = 1,
    inCells = 0;
  // 0.7.2: within 4 cells of the shore the distance is the exact distance to the outline. The chamfer distance of the
  // cell mask alone moved in whole cells: the shore (where the carved bank meets the water) was a 2 m staircase.
  const B = 4 * wc,
    bucket = new Map(),
    reach = 4 * wc + 1;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[j],
      b = outline[i];
    for (let u = Math.floor((Math.min(a[0], b[0]) - reach) / B); u <= Math.floor((Math.max(a[0], b[0]) + reach) / B); u++)
      for (let v = Math.floor((Math.min(a[1], b[1]) - reach) / B); v <= Math.floor((Math.max(a[1], b[1]) + reach) / B); v++) {
        const key = u * 65536 + v;
        if (!bucket.has(key)) bucket.set(key, []);
        bucket.get(key).push(a[0], a[1], b[0], b[1]);
      }
  }
  const exact = (px, py) => {
    const e = bucket.get(Math.floor(px / B) * 65536 + Math.floor(py / B));
    let best = Infinity;
    for (let k = 0; e && k < e.length; k += 4) {
      const dx = e[k + 2] - e[k],
        dy = e[k + 3] - e[k + 1],
        t = clamp(((px - e[k]) * dx + (py - e[k + 1]) * dy) / (dx * dx + dy * dy || 1), 0, 1),
        d = Math.hypot(px - e[k] - t * dx, py - e[k + 1] - t * dy);
      if (d < best) best = d;
    }
    return best;
  };
  for (let i = 0; i < sd.length; i++) {
    sd[i] = mask[i] ? (dIn[i] - 0.5) * wc : -(dOut[i] - 0.5) * wc;
    if (Math.abs(sd[i]) < 4 * wc) {
      const d = exact(bx0 + ((i % nx) + 0.5) * wc, by0 + (Math.floor(i / nx) + 0.5) * wc);
      if (d < Infinity) sd[i] = mask[i] ? d : -d;
    }
    if (mask[i]) {
      inCells++;
      if (sd[i] > maxSd) maxSd = sd[i];
    }
  }
  // Level. Lake: flat, at the 3rd percentile of the DTM inside (the water is lower than the banks). River: the lowest DTM
  // within 12 m, blurred, which follows the slope of the channel.
  const at = (px, py) => {
    const c = Math.round((px - g.x0) / g.cell),
      row = Math.round((g.y0 - py) / g.cell);
    return c >= 0 && row >= 0 && c < g.cols && row < g.rows ? packet.mnt[row * g.cols + c] : NaN;
  };
  const samples = [];
  for (let k = 0; k < sd.length; k += 1) {
    if (!mask[k]) continue;
    const i = k % nx,
      row = (k - i) / nx,
      v = at(bx0 + (i + 0.5) * wc, by0 + (row + 0.5) * wc);
    if (Number.isFinite(v)) samples.push(v);
  }
  samples.sort((p, q) => p - q);
  const manualLevel = Number.isFinite(zone.level);
  const flat = manualLevel ? zone.level : samples.length ? samples[Math.floor(samples.length * 0.03)] : P.lo;
  const lev = new Float32Array(nx * ny).fill(flat);
  if (zone.type === 'river' && samples.length && !manualLevel) {
    const R = Math.max(1, Math.ceil(12 / g.cell));
    for (let k = 0; k < lev.length; k++) {
      if (sd[k] < -9) continue;
      const i = k % nx,
        row = (k - i) / nx,
        c0 = Math.round((bx0 + (i + 0.5) * wc - g.x0) / g.cell),
        r0 = Math.round((g.y0 - (by0 + (row + 0.5) * wc)) / g.cell);
      let low = Infinity;
      for (let r = Math.max(0, r0 - R); r <= Math.min(g.rows - 1, r0 + R); r++)
        for (let c = Math.max(0, c0 - R); c <= Math.min(g.cols - 1, c0 + R); c++) {
          const v = packet.mnt[r * g.cols + c];
          if (v < low) low = v;
        }
      if (low < Infinity) lev[k] = low;
    }
    for (let pass = 0; pass < 3; pass++) {
      const copy = Float32Array.from(lev);
      for (let row = 1; row < ny - 1; row++)
        for (let i = 1; i < nx - 1; i++) {
          const k = row * nx + i;
          if (sd[k] < -9) continue;
          lev[k] = (copy[k] * 2 + copy[k - 1] + copy[k + 1] + copy[k - nx] + copy[k + nx]) / 6;
        }
    }
  }
  // Principal axis of the polygon (packet frame) and flow direction: towards the lower end of the level.
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length,
    my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxx = 0,
    sxy = 0,
    syy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let ax = Math.cos(ang),
    ay = Math.sin(ang);
  if (zone.type === 'river') {
    // Slope of the level along the axis (least squares over the inside cells).
    let st = 0,
      sl = 0,
      stt = 0,
      stl = 0,
      n = 0;
    for (let k = 0; k < lev.length; k += 3) {
      if (!mask[k]) continue;
      const i = k % nx,
        row = (k - i) / nx,
        t = (bx0 + (i + 0.5) * wc - mx) * ax + (by0 + (row + 0.5) * wc - my) * ay;
      st += t;
      sl += lev[k];
      stt += t * t;
      stl += t * lev[k];
      n++;
    }
    const slope = n > 2 ? (n * stl - st * sl) / Math.max(1e-9, n * stt - st * st) : 0;
    if (slope > 0) (ax = -ax), (ay = -ay);
  }
  r = { zone, wc, bx0, by0, bx1: bx0 + nx * wc, by1: by0 + ny * wc, nx, ny, mask, sd, lev, maxSd, flat, axis: [ax, ay], centre: [mx, my], inCells };
  P.water.set(zone, r);
  return r;
}

const bilinear = (r, arr, px, py) => {
  const fx = clamp((px - r.bx0) / r.wc - 0.5, 0, r.nx - 1.001),
    fy = clamp((py - r.by0) / r.wc - 0.5, 0, r.ny - 1.001),
    i = Math.floor(fx),
    j = Math.floor(fy),
    tx = fx - i,
    ty = fy - j,
    k = j * r.nx + i;
  return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - ty) + (arr[k + r.nx] * (1 - tx) + arr[k + r.nx + 1] * tx) * ty;
};

/* ---------------------------------------------------------------------------------------------- */
/* Site: raw ground in the scene frame (DTM + water beds)                                           */
/* ---------------------------------------------------------------------------------------------- */

const siteCache = new WeakMap();

export function demSite(dem) {
  // Fast path (called per occupancy test): same placement numbers as the cached site.
  let site = siteCache.get(dem);
  const q = dem.placement;
  if (site && site.cx === q.cx && site.cy === q.cy && site.az === q.azimuth && site.zo === q.zOffset) return site;
  const key = demKey(dem);
  if (site?.key === key) return site;
  const { packet, placement: pl } = dem,
    g = packet.grid,
    P = prepare(packet),
    zf = P.filled,
    a = pl.azimuth * RAD,
    dE = Math.sin(a),
    dN = Math.cos(a),
    waters = packet.zones.filter(z => z.type === 'river' || z.type === 'water').map(z => waterRaster(packet, z)),
    forests = packet.zones.filter(z => z.type === 'forest'),
    grasses = packet.zones.filter(z => z.type === 'grass'),
    roads = packet.zones.filter(z => z.type === 'road');
  // Packet-frame height (m), no offset: bilinear on the hole-free grid, clamped at the edge, then water beds.
  const heightAt = (px, py, bare = false) => {
    const fx = clamp((px - g.x0) / g.cell, 0, g.cols - 1.0001),
      fy = clamp((g.y0 - py) / g.cell, 0, g.rows - 1.0001),
      c = Math.floor(fx),
      r = Math.floor(fy),
      tx = fx - c,
      ty = fy - r,
      i = r * g.cols + c;
    let h = (zf[i] * (1 - tx) + zf[i + 1] * tx) * (1 - ty) + (zf[i + g.cols] * (1 - tx) + zf[i + g.cols + 1] * tx) * ty;
    if (bare) return h;
    for (const w of waters) {
      if (px < w.bx0 || px > w.bx1 || py < w.by0 || py > w.by1) continue;
      const sd = bilinear(w, w.sd, px, py);
      if (sd < -8) continue;
      const lev = bilinear(w, w.lev, px, py),
        // 0.7.2: one straight 1:1 bank from the dry side to 1 m inside the shore, then the gentle bed. The slope used to
        // break right at the shore, 0.1 m under the water: the ground mesh cut the water line in scallops, cell by cell.
        limit = sd > 1 ? lev - 1.1 - Math.min(0.3, 0.3 * (sd - 1)) : lev - 0.1 - sd;
      if (limit < h) h = limit;
    }
    return h;
  };
  const raw = (x, z) => heightAt(pl.cx + x * dE + z * dN, pl.cy + x * dN - z * dE) + pl.zOffset;
  const inside = (x, z, margin = 0) => {
    const px = pl.cx + x * dE + z * dN,
      py = pl.cy + x * dN - z * dE;
    return px >= g.x0 + margin && px <= g.x0 + (g.cols - 1) * g.cell - margin && py <= g.y0 - margin && py >= g.y0 - (g.rows - 1) * g.cell + margin;
  };
  const bbox = poly => {
    const xs = poly.map(p => p[0]),
      ys = poly.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const forestBoxes = forests.map(z => ({ zone: z, box: bbox(z.polygon) })),
    grassBoxes = grasses.map(z => ({ zone: z, box: bbox(z.polygon) }));
  // 0.7.1: each road has its own smoothed profile (packet frame); the ground is benched under it (makeGround).
  const baseAt = (px, py) => heightAt(px, py, true),
    roadStrips = roads.map(zone => ({ ...roadProfile(zone.line, baseAt), half: zone.width / 2, zone })),
    roadIdx = roadIndex(roadStrips);
  site = {
    baseAt,
    roadStrips,
    roadIdx,
    // Ground height (scene frame, h in scene metres) with the road benches cut in.
    bench: roadIdx.empty ? null : (x, z, h) => roadIdx.bench(pl.cx + x * dE + z * dN, pl.cy + x * dN - z * dE, h - pl.zOffset) + pl.zOffset,
    grassBoxes,
    // 0.7.1: density of the grass zone under a point (1 outside any zone).
    grassDensity(x, z) {
      if (!grassBoxes.length) return 1;
      const px = pl.cx + x * dE + z * dN,
        py = pl.cy + x * dN - z * dE;
      for (const { zone, box } of grassBoxes)
        if (px >= box[0] && px <= box[2] && py >= box[1] && py <= box[3] && insidePolygon(zone.polygon, px, py)) return zone.density ?? 1;
      return 1;
    },
    key,
    packet,
    pl,
    raw,
    heightAt,
    inside,
    waters,
    forests: forestBoxes,
    grasses,
    inGrass(x,z) {
      const [px,py]=sceneToPacket(pl,x,z);
      return grasses.some(zone=>insidePolygon(zone.polygon,px,py));
    },
    roads,
    lo: P.lo + pl.zOffset,
    hi: P.hi + pl.zOffset,
    // Scene-frame helpers.
    toScene: (px, py) => packetToScene(pl, px, py),
    toPacket: (x, z) => sceneToPacket(pl, x, z),
    // Water depth sample: signed distance to the nearest water shore (+ inside), or -Infinity.
    shore(x, z) {
      const px = pl.cx + x * dE + z * dN,
        py = pl.cy + x * dN - z * dE;
      let best = -Infinity;
      for (const w of waters) {
        if (px < w.bx0 || px > w.bx1 || py < w.by0 || py > w.by1) continue;
        const sd = bilinear(w, w.sd, px, py);
        if (sd > best) best = sd;
      }
      return best;
    },
    inForest(x, z) {
      const px = pl.cx + x * dE + z * dN,
        py = pl.cy + x * dN - z * dE;
      for (const { zone, box } of forestBoxes)
        if (px >= box[0] && px <= box[2] && py >= box[1] && py <= box[3] && insidePolygon(zone.polygon, px, py)) return true;
      return false;
    },
  };
  Object.assign(site, { cx: pl.cx, cy: pl.cy, az: pl.azimuth, zo: pl.zOffset });
  siteCache.set(dem, site);
  return site;
}

/* ---------------------------------------------------------------------------------------------- */
/* Ground with the corridor carved                                                                  */
/* ---------------------------------------------------------------------------------------------- */

// 0.6.9: only approaches cut the DTM. Preserve measured ground between the abutments;
// a conflicting bridge profile must be raised, never accommodated by inventing a valley.
const groundCache = new WeakMap(),
  partners = new WeakMap();
// 0.6.9: twin bridges. Each bridge's ground also carries the approach cuts of the other one, so the terrain built by
// bridge A, B's footings and both sets of fills agree. partner = { c, dem, to: (x, z) -> [x, z] in the partner frame }.
// 0.8.0: up to three partners (four bridges): a list, or one partner, or null.
export function setGroundPartner(c, partner) {
  const list = (Array.isArray(partner) ? partner : partner ? [partner] : []).filter(Boolean);
  if (list.length) partners.set(c, list);
  else partners.delete(c);
}
export function demGround(c, dem) {
  // One sampler per (config object, terrain): terrainSampler(c) is asked for many times while a scene is built.
  const list = partners.get(c) ?? [],
    key = demKey(dem) + list.map(p => '|' + demKey(p.dem)).join(''),
    hit = groundCache.get(c);
  if (hit?.key === key) return hit.ground;
  const own = makeGround(c, dem),
    others = list.map(p => ({ to: p.to, ground: makeGround(p.c, p.dem) })),
    ground = others.length
      ? (x, z) => {
          let a = own(x, z);
          for (const o of others) {
            const [px, pz] = o.to(x, z),
              b = o.ground(px, pz);
            if (b < a) a = b;
          }
          return a;
        }
      : own;
  groundCache.set(c, { key, ground });
  return ground;
}
// 0.9.0: bridge coordinates (station s along the alignment, u to the right) of a scene point, as makeGround uses them.
function bridgeCoords(c) {
  const L = totalLength(c),
    A = frame(c, 0),
    B = frame(c, L),
    D = c.direction,
    R = c.radius;
  return (x, z) => {
    if (!c.curved) return { s: x + L / 2, u: z };
    const before = (x - A.x) * A.tx + (z - A.z) * A.tz,
      after = (x - B.x) * B.tx + (z - B.z) * B.tz,
      s = before < 0 ? before : after > 0 ? L + after : Math.atan2(x, R - D * z) * R + L / 2,
      t = (clamp(s, 0, L) - L / 2) / R;
    return { s, u: (x - R * Math.sin(t)) * -D * Math.sin(t) + (z - D * R * (1 - Math.cos(t))) * Math.cos(t) };
  };
}
// Underside of the deck at station s (lowest across the width), for clearances.
const UNDERPASS_CLEARANCE = 4.5;
function soffitLevel(c, s) {
  const ss = stations(c),
    i = clamp(ss.findIndex((v, k) => k > 0 && s <= v) - 1, 0, c.spans.length - 1),
    half = c.width / 2;
  return Math.min(...[-half, 0, half].map(u => girderTop(c, i, s, u) + crossAt(c, u) - girderDepth(c, s, u))) - (c.material === 'slab' || c.material === 'psbox' ? 0 : c.deck);
}
// 0.9.0: the opening under the deck. Where the measured ground reaches the deck (an existing embankment or old
// structure in the DTM), each line parallel to the supports is cut to a straight grade between the feet of the
// embankment on both sides of the deck (underpassLevels), so a road can pass under with UNDERPASS_CLEARANCE. Returns
// (s, u) -> height change (<= 0), or null when the measured ground stays clear of the deck.
function underTrough(c, raw, support) {
  const L = totalLength(c),
    half = c.width / 2,
    STEP_T = 1,
    STEP_U = 1,
    REACH = 60,
    RAMP = 1.8,
    HIDE = 1.5,
    smooth01 = k => k * k * (3 - 2 * k),
    us = [];
  for (let u = -(half + REACH); u <= half + REACH + 1e-6; u += STEP_U) us.push(u);
  const faces = u => [support(0, u) + 0.9, support(1, u) - 0.9],
    rows = Math.max(2, Math.ceil(L / STEP_T) + 1),
    at = (t, u) => {
      const [a, b] = faces(u),
        s = a + (b - a) * t,
        f = frame(c, s, u);
      return { s, h: raw(f.x, f.z) };
    };
  // Conflict test on a coarse grid under the deck: measured ground less than 1 m under the soffit.
  let conflict = false;
  for (let r = 0; r <= 8 && !conflict; r++)
    for (let k = 0; k <= 8 && !conflict; k++) {
      const u = -half + (c.width * k) / 8,
        p = at(r / 8, u);
      if (p.h > soffitLevel(c, p.s) - 1) conflict = true;
    }
  if (!conflict) return null;
  const table = [];
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1),
      line = us.map(u => at(t, u)),
      lev = line.map(p => p.h),
      top = soffitLevel(c, line[Math.floor(us.length / 2)].s) - UNDERPASS_CLEARANCE,
      cut = underpassLevels(
        lev,
        us,
        us.map(u => Math.abs(u) <= half),
        us.map(() => top),
        { reach: REACH, grade: 0.25 },
      );
    table.push(Float32Array.from(cut, (v, k) => v - lev[k]));
  }
  const n = us.length;
  return (s, u) => {
    const fu = (u - us[0]) / STEP_U;
    if (fu < 0 || fu > n - 1) return 0;
    const [a, b] = faces(u);
    // The cut reaches full depth at the abutment faces through a ramp hidden behind them (a vertical step there was cut
    // into teeth by the 1 m terrain grid along a skewed face).
    // Full depth to HIDE metres behind each face, so no terrain triangle (1 m grid) straddles the visible face.
    if (s <= a - HIDE - RAMP || s >= b + HIDE + RAMP) return 0;
    const fade = s < a - HIDE ? smooth01((s - a + HIDE + RAMP) / RAMP) : s > b + HIDE ? smooth01((b + HIDE + RAMP - s) / RAMP) : 1;
    s = clamp(s, a, b);
    const ft = ((s - a) / (b - a)) * (rows - 1),
      r = Math.min(rows - 2, Math.floor(ft)),
      k = Math.min(n - 2, Math.floor(fu)),
      tt = ft - r,
      tu = fu - k,
      row = (q, j) => table[q][j];
    return fade * ((row(r, k) * (1 - tu) + row(r, k + 1) * tu) * (1 - tt) + (row(r + 1, k) * (1 - tu) + row(r + 1, k + 1) * tu) * tt);
  };
}
// 0.9.0: the site roads as this bridge sees them: a road that passes under the deck keeps UNDERPASS_CLEARANCE, on a
// straight grade between the feet of the embankment it used to climb over. Cached per config object and terrain.
const roadsCache = new WeakMap();
export function siteRoads(c, dem) {
  const site = demSite(dem),
    hit = roadsCache.get(c);
  if (hit?.key === site.key) return hit;
  const { pl } = site,
    L = totalLength(c),
    half = c.width / 2,
    coords = bridgeCoords(c),
    strips = site.roadStrips.map(strip => {
      const scene = strip.pts.map(([px, py]) => packetToScene(pl, px, py)),
        bc = scene.map(([x, z]) => coords(x, z)),
        under = bc.map(({ s, u }) => Math.abs(u) <= half + strip.half && s > supportStation(c, 0, u) + 0.9 && s < supportStation(c, L, u) - 0.9);
      if (!under.some(Boolean)) return strip;
      const ceiling = bc.map(({ s }) => soffitLevel(c, clamp(s, 0, L)) - UNDERPASS_CLEARANCE - pl.zOffset),
        lev = underpassLevels(strip.lev, strip.dist, under, ceiling, { reach: 60, grade: 0.15 });
      return { ...strip, lev };
    }),
    idx = roadIndex(strips),
    dE = Math.sin(pl.azimuth * RAD),
    dN = Math.cos(pl.azimuth * RAD),
    result = {
      key: site.key,
      strips,
      bench: idx.empty ? null : (x, z, h) => idx.bench(pl.cx + x * dE + z * dN, pl.cy + x * dN - z * dE, h - pl.zOffset) + pl.zOffset,
    };
  roadsCache.set(c, result);
  return result;
}
function makeGround(c, dem) {
  const site = demSite(dem),
    raw = site.raw,
    L = totalLength(c),
    half = c.width / 2,
    reach = c.approach + 18,
    LAT = 120;
  // Hot path (about 150 000 calls per rebuild): the alignment frames are computed here without allocation, and the support
  // lines (skew, curve) come from a table over u, linear in between.
  const A = frame(c, 0),
    B = frame(c, L),
    D = c.direction,
    R = c.radius,
    U0 = -(half + LAT),
    STEP = 0.5,
    table = [0, L].map(end => Array.from({ length: Math.ceil((2 * (half + LAT)) / STEP) + 2 }, (_, i) => supportStation(c, end, U0 + i * STEP))),
    support = (k, u) => {
      const f = (u - U0) / STEP,
        i = Math.min(table[k].length - 2, Math.max(0, Math.floor(f))),
        t = f - i;
      return table[k][i] + (table[k][i + 1] - table[k][i]) * t;
    };
  // 0.7.1: road benches (site roads, then the continuation of this bridge's approaches), except under the deck where
  // the measured ground stays as it is. 0.9.0: the site roads of this bridge (a road under the deck keeps its clearance).
  const bench = siteRoads(c, dem).bench,
    trough = underTrough(c, raw, support),
    wings = slopedWings(c),
    links = site.roadStrips.length ? demLinks(c, dem) : null,
    linkBench = links?.any ? links.bench : null;
  return (x, z) => {
    let h = raw(x, z);
    let s, u;
    if (!c.curved) {
      s = x + L / 2;
      u = z;
    } else {
      const before = (x - A.x) * A.tx + (z - A.z) * A.tz,
        after = (x - B.x) * B.tx + (z - B.z) * B.tz;
      s = before < 0 ? before : after > 0 ? L + after : Math.atan2(x, R - D * z) * R + L / 2;
      const t = (clamp(s, 0, L) - L / 2) / R,
        fx = R * Math.sin(t),
        fz = D * R * (1 - Math.cos(t));
      // Normal (-tz, tx) with t = (cos, d sin): n = (-d sin, cos).
      u = (x - fx) * -D * Math.sin(t) + (z - fz) * Math.cos(t);
    }
    const au = Math.abs(u);
    // 0.9.0: the opening under the deck (between the abutment faces) is cleared of the measured embankment.
    if (trough) h += trough(s, u);
    if ((bench || linkBench) && !(s > -1 && s < L + 1 && au < half + 4)) {
      if (bench) h = bench(x, z, h);
      if (linkBench) h = linkBench(x, z, h);
    } else if (bench) {
      // 0.8.0: under the deck, a site road well below the deck (a road passing under the bridge) keeps its bench.
      const b = bench(x, z, h);
      if (b < profile(c, clamp(s, 0, L)) - 3) h = b;
    }
    if (au > half + LAT) return h;
    const sup0 = support(0, u),
      supL = support(1, u),
      cu = clamp(u, -half, half),
      lateral = Math.max(0, au - (half + 0.5)),
      top = st => profile(c, st) - 0.32 + crossAt(c, cu);
    const f0 = sup0 + 0.9,
      f1 = supL - 0.9;
    let cap;
    if (s <= f0) {
      const sa = Math.max(s, sup0 - reach);
      cap = top(sa) + 0.5 * (sa - s) + lateral;
    } else if (s >= f1) {
      const sb = Math.min(s, supL + reach);
      cap = top(sb) + 0.5 * (s - sb) + lateral;
    } else {
      return h;
    }
    // 0.9.0: behind wingwalls in the abutment plane, a wider measured embankment is graded down to the wall top (2H:1V
    // away from the deck edge), rising back to the measured ground at 1V:2H behind the wall.
    if (wings && au > half - 0.5) {
      const back = s <= f0 ? f0 - s : s - f1;
      if (back < 16) {
        const line = top(clamp(s, 0, L)) + 0.45 - (au - (half - 0.5)) / 2,
          // Only as far out as the wall goes: where its sloped top is still above the opening's ground in front.
          sf = s <= f0 ? f0 + 0.5 : f1 - 0.5,
          p = frame(c, sf, u),
          front = raw(p.x, p.z) + (trough ? trough(sf, u) : 0);
        if (line > front - 0.3) {
          const wall = line + 0.5 * Math.max(0, back - 0.45);
          if (wall < cap) cap = wall;
        }
      }
    }
    return h < cap ? h : cap;
  };
}

// Lowest ground level in the model area, for bounds that depend on how deep the terrain goes.
export const demFloor = dem => demSite(dem).lo;

// Level of the footing bottom under a support: 0.3 m under the lowest carved ground over `us` across the deck.
export function demEarth(c, dem, station, abutment) {
  const ground = demGround(c, dem),
    half = c.width / 2;
  let low = Infinity;
  // Abutments: just in front of the face (0.9 m from the support line, towards the span); piers: on the support line.
  const offsets = abutment ? [1.1, 1.8] : [0];
  for (const off of offsets)
    for (let n = 0; n <= 8; n++) {
      const u = -half + (c.width * n) / 8,
        toward = station <= 0 ? 1 : -1,
        p = frame(c, supportStation(c, station, u) + toward * off, u),
        v = ground(p.x, p.z);
      if (v < low) low = v;
    }
  return low - 0.3;
}

/* ---------------------------------------------------------------------------------------------- */
/* Terrain mesh                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

const TILE = 64,
  MAX_TRIANGLES = 400000;

// Multi-resolution height field over the whole packet: tiles of 64 cells at 1, 2 or 4 m steps by distance to the
// bridge axis; borders next to a coarser tile follow its edge so the mesh has no cracks.
export function buildTerrainGeometry(c, dem, ground, { maxTriangles = MAX_TRIANGLES } = {}) {
  const site = demSite(dem),
    { packet, pl } = site,
    g = packet.grid,
    nxC = g.cols - 1,
    nyC = g.rows - 1,
    tilesX = Math.ceil(nxC / TILE),
    tilesY = Math.ceil(nyC / TILE),
    L = totalLength(c);
  // Alignment polyline (packet frame) to rate the tiles by distance.
  const line = [],
    reach = c.approach + 40,
    n = Math.max(8, Math.ceil((L + 2 * reach) / 6));
  for (let i = 0; i <= n; i++) {
    const p = frame(c, -reach + ((L + 2 * reach) * i) / n);
    line.push(sceneToPacket(pl, p.x, p.z));
  }
  const kFor = (metres, cell) => Math.max(1, Math.round(metres / cell));
  // Is a shore within the tile (or 3 m of it)? Signed shore distance sampled on a 5 x 5 lattice of the tile.
  const shoreCache = new Map(),
    shoreTile = (i0, i1, j0, j1) => {
      const key = i0 * 65536 + j0;
      if (shoreCache.has(key)) return shoreCache.get(key);
      const step = (Math.max(i1 - i0, j1 - j0) * g.cell) / 4;
      let near = false;
      for (const w of site.waters) {
        const xa = g.x0 + i0 * g.cell,
          xb = g.x0 + i1 * g.cell,
          yb = g.y0 - j0 * g.cell,
          ya = g.y0 - j1 * g.cell;
        if (xb < w.bx0 || xa > w.bx1 || yb < w.by0 || ya > w.by1) continue;
        for (let a = 0; a <= 4 && !near; a++)
          for (let b = 0; b <= 4 && !near; b++) {
            const px = xa + ((xb - xa) * a) / 4,
              py = ya + ((yb - ya) * b) / 4;
            if (px < w.bx0 || px > w.bx1 || py < w.by0 || py > w.by1) continue;
            near = Math.abs(bilinear(w, w.sd, px, py)) < step + 3;
          }
        if (near) break;
      }
      shoreCache.set(key, near);
      return near;
    };
  const plan = scale => {
    const tiles = [];
    let count = 0;
    for (let ty = 0; ty < tilesY; ty++) {
      const row = [];
      for (let tx = 0; tx < tilesX; tx++) {
        const i0 = tx * TILE,
          i1 = Math.min(nxC, i0 + TILE),
          j0 = ty * TILE,
          j1 = Math.min(nyC, j0 + TILE),
          cx = g.x0 + ((i0 + i1) / 2) * g.cell,
          cy = g.y0 - ((j0 + j1) / 2) * g.cell,
          halfDiag = (Math.hypot(i1 - i0, j1 - j0) / 2) * g.cell;
        let d = Infinity;
        for (const p of line) d = Math.min(d, Math.hypot(p[0] - cx, p[1] - cy));
        d -= halfDiag;
        // 0.7.2: tiles crossed by a shore keep the finest mesh wherever they are: on 2 or 4 m cells the water line
        // followed the cells (staircase) far from the bridge.
        const k = d < 60 * scale || shoreTile(i0, i1, j0, j1) ? kFor(1, g.cell) : d < 160 * scale ? kFor(2, g.cell) : kFor(4, g.cell);
        const t = { tx, ty, i0, i1, j0, j1, k };
        row.push(t);
        count += (Math.ceil((i1 - i0) / k) * Math.ceil((j1 - j0) / k)) * 2;
      }
      tiles.push(row);
    }
    return { tiles, count };
  };
  let scale = 1,
    p = plan(scale);
  for (let tries = 0; p.count > maxTriangles && tries < 10; tries++) p = plan((scale *= 0.7));
  const tiles = p.tiles;
  // Height cache over the full grid: shared by the vertices, the stitching and the normals.
  const H = new Float32Array(g.cols * g.rows).fill(NaN);
  const Hc = (i, j) => {
    const k = j * g.cols + i;
    let v = H[k];
    if (v !== v) {
      const [x, z] = packetToScene(pl, g.x0 + i * g.cell, g.y0 - j * g.cell);
      v = H[k] = ground(x, z);
    }
    return v;
  };
  const nodes = (a0, a1, k) => {
    const list = [];
    for (let a = a0; a < a1; a += k) list.push(a);
    list.push(a1);
    return list;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  // Height of node (i, j) of a tile, following the edge of a coarser neighbour.
  const nodeHeight = (t, i, j) => {
    const stitch = (nb, vertical) => {
      const kn = nb.k;
      if (kn <= t.k) return null;
      const a0 = vertical ? t.j0 : t.i0,
        a1 = vertical ? t.j1 : t.i1,
        a = vertical ? j : i,
        lo = a0 + Math.floor((a - a0) / kn) * kn,
        hi = Math.min(lo + kn, a1);
      if (a === lo) return null;
      const h = vertical ? [Hc(i, lo), Hc(i, hi)] : [Hc(lo, j), Hc(hi, j)];
      return lerp(h[0], h[1], (a - lo) / (hi - lo));
    };
    let v = null;
    if (i === t.i0 && t.tx > 0) v = stitch(tiles[t.ty][t.tx - 1], true);
    else if (i === t.i1 && t.tx < tilesX - 1) v = stitch(tiles[t.ty][t.tx + 1], true);
    if (v === null && j === t.j0 && t.ty > 0) v = stitch(tiles[t.ty - 1][t.tx], false);
    else if (v === null && j === t.j1 && t.ty < tilesY - 1) v = stitch(tiles[t.ty + 1][t.tx], false);
    return v === null ? Hc(i, j) : v;
  };
  const a = pl.azimuth * RAD,
    dE = Math.sin(a),
    dN = Math.cos(a);
  const position = [],
    normal = [],
    uv = [],
    index = [],
    border = { north: [], east: [], south: [], west: [] };
  let vertex = 0,
    triangles = 0,
    minY = Infinity;
  const imageU = px => (px - (g.x0 - g.cell / 2)) / (g.cols * g.cell),
    imageV = py => 1 - (g.y0 + g.cell / 2 - py) / (g.rows * g.cell);
  for (const row of tiles)
    for (const t of row) {
      const is = nodes(t.i0, t.i1, t.k),
        js = nodes(t.j0, t.j1, t.k),
        first = vertex;
      for (const j of js)
        for (const i of is) {
          const px = g.x0 + i * g.cell,
            py = g.y0 - j * g.cell,
            [x, z] = packetToScene(pl, px, py),
            y = nodeHeight(t, i, j),
            k = t.k;
          // Normal from the height field: central differences over the tile's own step.
          const ia = Math.max(0, i - k),
            ib = Math.min(g.cols - 1, i + k),
            ja = Math.max(0, j - k),
            jb = Math.min(g.rows - 1, j + k),
            gx = (Hc(ib, j) - Hc(ia, j)) / ((ib - ia) * g.cell),
            gy = -(Hc(i, jb) - Hc(i, ja)) / ((jb - ja) * g.cell),
            nl = Math.hypot(gx, gy, 1);
          position.push(x, y, z);
          // Packet-frame normal (-gx, -gy, 1) -> scene frame.
          normal.push((-gx * dE - gy * dN) / nl, 1 / nl, (-gx * dN + gy * dE) / nl);
          uv.push(imageU(px), imageV(py));
          if (y < minY) minY = y;
        }
      const w = is.length;
      for (let jj = 0; jj < js.length - 1; jj++)
        for (let ii = 0; ii < w - 1; ii++) {
          const v0 = first + jj * w + ii,
            v1 = v0 + 1,
            v2 = v0 + w,
            v3 = v2 + 1;
          // Scene-frame winding: (i, j) -> (i, j+1) -> (i+1, j) faces up (see terrain-packet frames).
          if ((ii + jj) % 2 === 0) index.push(v0, v2, v1, v1, v2, v3);
          else index.push(v0, v2, v3, v0, v3, v1);
          triangles += 2;
        }
      vertex += is.length * js.length;
      const at = (list, ia, ja) => list.push({ i: ia, j: ja, y: 0 });
      if (t.ty === 0) for (const i of is) at(border.north, i, 0);
      if (t.ty === tilesY - 1) for (const i of is) at(border.south, i, t.j1);
      if (t.tx === 0) for (const j of js) at(border.west, 0, j);
      if (t.tx === tilesX - 1) for (const j of js) at(border.east, t.i1, j);
      t.owned = true;
    }
  // Border polylines in scene space (outer edge heights are exact: no coarser neighbour there).
  const ring = list =>
    list.map(({ i, j }) => {
      const [x, z] = packetToScene(pl, g.x0 + i * g.cell, g.y0 - j * g.cell);
      return [x, Hc(i, j), z];
    });
  // North edge west -> east, east edge north -> south, south edge east -> west, west edge south -> north: a loop.
  const sides = [ring(border.north), ring(border.east), ring(border.south).reverse(), ring(border.west).reverse()];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(vertex > 65535 ? new T.Uint32BufferAttribute(index, 1) : new T.Uint16BufferAttribute(index, 1));
  const corners = [
    [0, 0],
    [nxC, 0],
    [nxC, nyC],
    [0, nyC],
  ].map(([i, j]) => packetToScene(pl, g.x0 + i * g.cell, g.y0 - j * g.cell));
  return { geometry, sides, triangles, minY, corners, scale };
}

// Soil strip along the terrain edge down to `base`, closed loop in the plan order of `sides`.
export function buildSkirt(sides, base, centre) {
  const position = [],
    depth = [],
    index = [];
  let k = 0;
  for (const side of sides) {
    const start = k;
    for (const [x, y, z] of side) {
      position.push(x, y, z, x, base, z);
      depth.push(0, Math.max(0, y - base));
      k += 2;
    }
    for (let i = start; i < k - 2; i += 2) {
      const mx = (position[i * 3] + position[i * 3 + 6]) / 2 - centre[0],
        mz = (position[i * 3 + 2] + position[i * 3 + 8]) / 2 - centre[1],
        // Segment direction -> outward normal test against the radial direction.
        dx = position[i * 3 + 6] - position[i * 3],
        dz = position[i * 3 + 8] - position[i * 3 + 2],
        // Triangle (top0, bottom0, top1): normal = (b - a) x (c - a) = (0,-h,0) x (dx,.,dz) -> (-h*dz, 0, h*dx)
        outward = -dz * mx + dx * mz;
      if (outward >= 0) index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
      else index.push(i, i + 2, i + 1, i + 2, i + 3, i + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('soilDepth', new T.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/* ---------------------------------------------------------------------------------------------- */
/* Water                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

// One mesh per water zone, at the zone's level raster (flat for lakes, following the channel for rivers).
export function buildWater(c, dem, ground, material, parent) {
  const site = demSite(dem),
    { pl } = site,
    a = pl.azimuth * RAD,
    dE = Math.sin(a),
    dN = Math.cos(a),
    meshes = [];
  for (const w of site.waters) {
    const take = new Int32Array(w.nx * w.ny).fill(-1),
      position = [],
      uv = [],
      shore = [],
      flow = [],
      depth = [],
      index = [];
    // Flow direction in the scene frame (a vector rotates like a point about the origin).
    const fx = w.axis[0] * dE + w.axis[1] * dN,
      fz = w.axis[0] * dN - w.axis[1] * dE,
      river = w.zone.type === 'river';
    for (let j = 0; j < w.ny; j++)
      for (let i = 0; i < w.nx; i++) {
        const k = j * w.nx + i;
        // 0.7.2: every cell that can share a quad with a wet cell is kept (1.5 cells: more than a cell diagonal; a fixed
        // 1.5 m left notches along the shore), and the dry ones are pulled back onto the shore line, 0.15 m under the
        // bank: the edge of the water follows the smooth outline instead of the cells.
        if (w.sd[k] < -1.5 * w.wc) continue;
        let px = w.bx0 + (i + 0.5) * w.wc,
          py = w.by0 + (j + 0.5) * w.wc;
        if (w.sd[k] < -0.15) {
          const gx = w.sd[j * w.nx + Math.min(w.nx - 1, i + 1)] - w.sd[j * w.nx + Math.max(0, i - 1)],
            gy = w.sd[Math.min(w.ny - 1, j + 1) * w.nx + i] - w.sd[Math.max(0, j - 1) * w.nx + i],
            n = Math.hypot(gx, gy);
          if (n > 1e-6) {
            px += (gx / n) * (-w.sd[k] - 0.15);
            py += (gy / n) * (-w.sd[k] - 0.15);
          }
        }
        const [x, z] = packetToScene(pl, px, py),
          y = w.lev[k] + pl.zOffset;
        take[k] = position.length / 3;
        position.push(x, y, z);
        const along = x * fx + z * fz,
          across = -x * fz + z * fx;
        uv.push(river ? along : x, river ? across : z);
        shore.push(clamp(1 - Math.max(0, w.sd[k]) / Math.max(4, w.maxSd), 0, 1) * (river ? 1 : 0.4));
        flow.push(fx, fz);
        depth.push(Math.max(0, y - ground(x, z)));
      }
    for (let j = 0; j < w.ny - 1; j++)
      for (let i = 0; i < w.nx - 1; i++) {
        const k = j * w.nx + i,
          q = [take[k], take[k + 1], take[k + w.nx], take[k + w.nx + 1]];
        if (q.some(v => v < 0) || !(w.sd[k] > 0 || w.sd[k + 1] > 0 || w.sd[k + w.nx] > 0 || w.sd[k + w.nx + 1] > 0)) continue;
        // 0.6.9: this raster advances north, unlike the DTM rows. Reverse its winding.
        // 0.7.2: vertices pulled onto the shore can fold a triangle over: each one is turned to face up, flat ones dropped.
        for (const [a, b, d] of [[q[0], q[1], q[2]], [q[1], q[3], q[2]]]) {
          const up =
            (position[b * 3 + 2] - position[a * 3 + 2]) * (position[d * 3] - position[a * 3]) -
            (position[b * 3] - position[a * 3]) * (position[d * 3 + 2] - position[a * 3 + 2]);
          if (Math.abs(up) > 1e-6) index.push(a, up > 0 ? b : d, up > 0 ? d : b);
        }
      }
    if (!index.length) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute('shore', new T.Float32BufferAttribute(shore, 1));
    geo.setAttribute('waterDepth', new T.Float32BufferAttribute(depth, 1));
    geo.setAttribute('flowDirection', new T.Float32BufferAttribute(flow, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, material);
    mesh.name = 'Imported water';
    mesh.receiveShadow = true;
    const [cx, cz] = packetToScene(pl, w.centre[0], w.centre[1]);
    mesh.userData.level = w.flat + pl.zOffset;
    mesh.userData.axis = { x: cx, z: cz, dx: fx, dz: fz, half: Math.max(8, w.maxSd * 2 + 4) };
    parent.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}

/* ---------------------------------------------------------------------------------------------- */
/* Roads                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

// 0.7.1: roads have priority over the imported ground. A road is a flat ribbon on its own smoothed profile (road-path.mjs);
// the ground is benched under it in makeGround, and shoulders run from the pavement edge to the ground where the road
// stands above it. Left out where the bridge footprint or water is. mats = { road, shoulder, guardrail }.
const stripGeometry = (rings, uvScale = 6, keepWinding = false) => {
  const position = [],
    uv = [],
    index = [],
    w = rings[0].length;
  for (const ring of rings)
    for (const [x, y, z] of ring) {
      position.push(x, y, z);
      uv.push(x / uvScale, z / uvScale);
    }
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j,
        b = a + 1,
        d = a + w,
        e = d + 1;
      index.push(a, b, d, b, e, d);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  if (keepWinding) return geo;
  // Keep the faces up whatever the heading of the line.
  const n = geo.attributes.normal;
  let up = 0;
  for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) {
    const flipped = [];
    for (let i = 0; i < index.length; i += 3) flipped.push(index[i], index[i + 2], index[i + 1]);
    geo.setIndex(flipped);
    geo.computeVertexNormals();
  }
  return geo;
};
// Shoulder: from the pavement edge down to the ground, at 2H:1V where the road stands above it (1.5 to 14 m out).
const shoulderRing = (ground, x, y, z, nx, nz) => {
  const drop = y - ground(x + nx * 1.5, z + nz * 1.5),
    out = clamp(2 * drop, 1.5, 14),
    ox = x + nx * out,
    oz = z + nz * out;
  return [
    [x, y - 0.012, z],
    [ox, Math.min(y - 0.05, ground(ox, oz) - 0.04), oz],
  ];
};
// Three small materials shared by every road of every rebuild (never disposed).
const shared = {};
const markingMaterial = yellow =>
  (shared[yellow ? 'yellow' : 'white'] ??= new T.MeshStandardMaterial({
    color: yellow ? '#e8b93c' : '#fff5d9',
    roughness: 1,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  }));
// Flat marking strips along a path: lines = [{ u, dashed, yellow }], sample(d, u) -> { x, y, z }, d from d0 to d1.
function markingMeshes(parent, sample, d0, d1, lines, name) {
  for (const yellow of [false, true]) {
    const vertices = [];
    for (const line of lines.filter(l => !!l.yellow === yellow))
      for (let s = d0; s < d1 - 0.05; s += 1.5) {
        if (line.dashed && Math.floor((s - d0) / 3) % 3 !== 0) continue;
        const end = Math.min(d1, s + 1.5),
          a = sample(s, line.u - 0.06),
          b = sample(s, line.u + 0.06),
          d = sample(end, line.u - 0.06),
          e = sample(end, line.u + 0.06);
        for (const p of [a, d, b, b, d, e]) vertices.push(p.x, p.y + 0.02, p.z);
      }
    if (!vertices.length) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, markingMaterial(yellow));
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.userData.noBatch = true;
    parent.add(mesh);
  }
}
// W-beam guardrail (GSR) along a path at lateral offset u: rail swept on the path, a post every 1.9 m.
const W_BEAM = [
  [-0.04, 0.53], [0.035, 0.57], [0.05, 0.62], [-0.025, 0.68], [0.05, 0.74], [0.035, 0.8], [-0.04, 0.84],
  [-0.044, 0.836], [0.03, 0.797], [0.044, 0.741], [-0.031, 0.68], [0.044, 0.619], [0.03, 0.573], [-0.044, 0.534],
];
function guardrailMeshes(parent, material, sample, d0, d1, u, name) {
  const side = Math.sign(u) || 1,
    n = Math.max(1, Math.ceil((d1 - d0) / 1.9)),
    samples = [];
  for (let k = 0; k <= n; k++) {
    const d = d0 + ((d1 - d0) * k) / n,
      p = sample(d, u),
      q = sample(d, u + side);
    samples.push({ x: p.x, y: p.y, z: p.z, nx: q.x - p.x, nz: q.z - p.z, tx: p.tx, tz: p.tz });
  }
  const railMat = (shared.rail ??= Object.assign(material.clone(), { side: T.DoubleSide }));
  // closed profile, drawn double-sided: the « faces up » flip of stripGeometry is not wanted here
  const rings = samples.map(p => [...W_BEAM, W_BEAM[0]].map(([du, dy]) => [p.x + p.nx * du, p.y + dy, p.z + p.nz * du])),
    rail = new T.Mesh(stripGeometry(rings, 1, true), railMat);
  rail.name = name;
  rail.castShadow = true;
  rail.userData.noBatch = true;
  parent.add(rail);
  const posts = new T.InstancedMesh(new T.BoxGeometry(0.1, 0.92, 0.13), railMat, samples.length),
    dummy = new T.Object3D();
  samples.forEach((p, i) => {
    dummy.position.set(p.x + p.nx * 0.14, p.y + 0.38, p.z + p.nz * 0.14);
    dummy.rotation.set(0, -Math.atan2(p.tz, p.tx), 0);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  });
  posts.name = name + ' posts';
  posts.castShadow = true;
  posts.userData.noBatch = true;
  parent.add(posts);
}

export function buildRoads(c, dem, ground, mats, parent, skip) {
  const site = demSite(dem),
    { pl } = site,
    zo = pl.zOffset,
    meshes = [];
  for (const strip of siteRoads(c, dem).strips) {
    const road = strip.zone,
      half = road.width / 2,
      pts = strip.pts.map(([px, py]) => packetToScene(pl, px, py));
    let run = []; // [x, z, level, nx, nz]
    const flush = () => {
      if (run.length >= 2) {
        const rings = run.map(([x, z, y, nx, nz]) => [
            [x + nx * half, y, z + nz * half],
            [x - nx * half, y, z - nz * half],
          ]),
          mesh = new T.Mesh(stripGeometry(rings), mats.road);
        mesh.name = 'Imported road';
        mesh.receiveShadow = true;
        mesh.userData.noBatch = true;
        // 0.6.9: keep each visible road segment as a traffic path; no car crosses a clipped gap.
        const route = roadPath(run.map(p => [p[0], p[1]]), road.width, ground, run.map(p => p[2])),
          lanes = roadLanes(road),
          sample = (d, u) => route.sample(d - route.halfLength, u);
        mesh.userData.route = route;
        mesh.userData.lanes = lanes;
        mesh.userData.oneway = road.oneway ?? 0;
        mesh.userData.traffic = road.traffic !== false;
        for (const side of [1, -1]) {
          const ring = run.map(([x, z, y, nx, nz]) => shoulderRing(ground, x + nx * half * side, y, z + nz * half * side, nx * side, nz * side)),
            shoulder = new T.Mesh(stripGeometry(ring, mats.shoulder.userData.textureMetres ?? 4), mats.shoulder);
          shoulder.name = 'Imported road shoulder';
          shoulder.receiveShadow = true;
          shoulder.userData.noBatch = true;
          parent.add(shoulder);
        }
        if (road.width >= 5) {
          const lines = [{ u: -half + 0.3 }, { u: half - 0.3 }];
          for (let lane = 1; lane < lanes; lane++)
            lines.push({ u: -half + (road.width * lane) / lanes, dashed: true, yellow: !road.oneway && lanes % 2 === 0 && lane === lanes / 2 });
          markingMeshes(parent, sample, 0, route.length, lines, 'Imported road markings');
        }
        // roadPath's lateral axis is (-tz, tx): in the scene frame (x east-ish, z to the right) the LEFT of the drawing
        // direction is u < 0.
        for (const [which, u] of [
          ['left', -half + 0.15],
          ['right', half - 0.15],
        ])
          if ((road.barriers === 'both' || road.barriers === which) && route.length > 6)
            guardrailMeshes(parent, mats.guardrail, sample, 0, route.length, u, 'Imported road guardrail');
        parent.add(mesh);
        meshes.push(mesh);
      }
      run = [];
    };
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i],
        [ax, az] = pts[Math.max(0, i - 1)],
        [bx, bz] = pts[Math.min(pts.length - 1, i + 1)],
        len = Math.hypot(bx - ax, bz - az) || 1;
      if (skip(x, z, strip.lev[i] + zo) || site.shore(x, z) > -2 || !site.inside(x, z, 1)) flush();
      else run.push([x, z, strip.lev[i] + zo, -(bz - az) / len, (bx - ax) / len]);
    }
    flush();
  }
  return meshes;
}

/* ---------------------------------------------------------------------------------------------- */
/* 0.7.1: bridge approaches continued along a drawn road                                            */
/* ---------------------------------------------------------------------------------------------- */

const linkCache = new WeakMap();
// links = { start, end, any, bench(x, z, h), footprints() }: for each bridge end, the drawn road that passes the end of
// the approach and runs along the bridge (a zone with `link: false` is never used). A link is a path in the scene frame:
// { pts, lev, dist, length, half, dir, sE, sample(d, u) } with d metres past the approach end and u in the bridge frame.
export function demLinks(c, dem) {
  const key = demKey(dem),
    hit = linkCache.get(c);
  if (hit?.key === key) return hit.links;
  const site = demSite(dem),
    { pl } = site,
    L = totalLength(c),
    half = c.width / 2,
    reach = c.approach + 18,
    drop = Math.max(0, -Math.min(crossAt(c, -half), crossAt(c, half), 0)),
    out = { start: null, end: null };
  for (const [name, sE, dir] of [
    ['start', -reach, -1],
    ['end', L + reach, 1],
  ]) {
    const f = frame(c, sE),
      end = { x: f.x, z: f.z, tx: f.tx * dir, tz: f.tz * dir },
      p0 = profile(c, sE),
      grade = (profile(c, sE + dir) - p0) * 1; // rise per metre going away from the bridge
    let best = null;
    for (const strip of site.roadStrips) {
      if (strip.zone.link === false) continue;
      const line = strip.zone.line.map(([px, py]) => packetToScene(pl, px, py)),
        link = approachLink(end, line);
      if (link && (!best || link.blend < best.link.blend)) best = { link, strip };
    }
    if (!best) continue;
    const { link } = best;
    // stop at the edge of the block or at water
    let count = link.pts.length;
    for (let i = 0; i < link.pts.length; i++)
      if (!site.inside(link.pts[i][0], link.pts[i][1], 1) || site.shore(link.pts[i][0], link.pts[i][1]) > -2) {
        count = i;
        break;
      }
    if (count < 6) continue;
    const pts = link.pts.slice(0, count),
      dist = link.dist.slice(0, count),
      length = dist.at(-1),
      roadLev = pts.map((_, i) => {
        const [qx, qz] = link.roadPts[i],
          [px, py] = sceneToPacket(pl, qx, qz),
          near = site.roadIdx.nearest(px, py);
        return (near ? near.lev : site.baseAt(px, py) + ROAD_RAISE) + pl.zOffset;
      }),
      vertical = Math.min(length, Math.max(link.blend, clamp(Math.abs(p0 - roadLev[0]) / 0.05, 30, 90))),
      lev = pts.map((_, i) => {
        const d = dist[i],
          line = p0 + grade * Math.min(d, vertical);
        return line + (roadLev[i] - line) * linkBlend(d / vertical);
      }),
      path = roadPath(pts, c.width, null, lev);
    out[name] = {
      pts,
      lev,
      dist,
      length,
      half,
      dir,
      sE,
      zone: best.strip.zone,
      // d metres past the approach end, u across in the bridge frame; the tangent points towards increasing stations.
      sample(d, u = 0) {
        const p = path.sample(d - path.halfLength, u * dir);
        return { x: p.x, y: p.y + crossAt(c, u), z: p.z, tx: p.tx * dir, tz: p.tz * dir };
      },
    };
  }
  const list = [out.start, out.end].filter(Boolean),
    index = roadIndex(list.map(l => ({ pts: l.pts, lev: l.lev.map(v => v - drop), half: l.half })));
  const links = {
    ...out,
    any: list.length > 0,
    bench: (x, z, h) => index.bench(x, z, h),
    // Quads along the links (scene frame), in the shape roadFootprints() uses: scenery and site roads keep off them.
    footprints() {
      const polygons = [];
      for (const l of list)
        for (let i = 0; i < l.pts.length - 1; i++) {
          const p = [
            l.sample(l.dist[i], -l.half - 0.5),
            l.sample(l.dist[i], l.half + 0.5),
            l.sample(l.dist[i + 1], l.half + 0.5),
            l.sample(l.dist[i + 1], -l.half - 0.5),
          ].map(q => ({ x: q.x, z: q.z }));
          polygons.push({ p, minX: Math.min(...p.map(v => v.x)), maxX: Math.max(...p.map(v => v.x)), minZ: Math.min(...p.map(v => v.z)), maxZ: Math.max(...p.map(v => v.z)) });
        }
      return polygons;
    },
  };
  linkCache.set(c, { key, links });
  return links;
}

// Meshes of the links of one bridge: pavement with the bridge crossfall, shoulders, the lane markings of the approach.
// layout = roadLayout(c); mats = { road, shoulder }.
export function buildLinks(c, dem, ground, mats, parent, layout, medianTrees = []) {
  const links = demLinks(c, dem),
    half = c.width / 2,
    us = [...new Set([-half, -half / 2, c.crownOffset ?? 0, half / 2, half])].sort((a, b) => a - b),
    skew = Math.abs(Math.tan((c.skew || 0) * RAD)) * half + 1;
  for (const link of [links.start, links.end]) {
    if (!link) continue;
    // The pavement starts a little inside the approach (its end is skewed with the supports): no wedge left open.
    const at = (d, u) => {
        if (d >= 0) return link.sample(d, u);
        const s = link.sE + link.dir * d,
          f = frame(c, s, u);
        return { x: f.x, y: profile(c, s) + crossAt(c, u), z: f.z, tx: f.tx, tz: f.tz };
      },
      rings = [-skew, ...link.dist].map(d =>
        us.map(u => {
          const p = at(d, u);
          return [p.x, p.y + 0.004, p.z];
        }),
      ),
      mesh = new T.Mesh(stripGeometry(rings), mats.road);
    mesh.name = 'Approach road extension';
    mesh.receiveShadow = true;
    mesh.userData.noBatch = true;
    parent.add(mesh);
    for (const side of [-1, 1]) {
      const ring = link.dist.map(d => {
          const p = link.sample(d, side * half),
            q = link.sample(d, side * (half + 1));
          return shoulderRing(ground, p.x, p.y, p.z, q.x - p.x, q.z - p.z);
        }),
        shoulder = new T.Mesh(stripGeometry(ring, mats.shoulder.userData.textureMetres ?? 4), mats.shoulder);
      shoulder.name = 'Approach road extension shoulder';
      shoulder.receiveShadow = true;
      shoulder.userData.noBatch = true;
      parent.add(shoulder);
    }
    if (layout.laneCenters.length) {
      const dividers = new Set(layout.dividers.map(d => Number(d.u.toFixed(6)))),
        lines = layout.laneEdges.filter(u => !dividers.has(Number(u.toFixed(6)))).map(u => ({ u }));
      for (const d of layout.dividers) {
        if (d.opposing && c.centreLine === 'double') lines.push({ u: d.u - 0.1, yellow: true }, { u: d.u + 0.1, yellow: true });
        else lines.push({ u: d.u, dashed: true, yellow: d.opposing });
      }
      markingMeshes(parent, (d, u) => link.sample(d, u), 0, link.length, lines, 'Approach road extension markings');
    }
    // 0.9.0: the centre median continues along the extension (island or barrier; grass and trees on a grass median).
    if (layout.medianWidth && c.medianApproach && mats.curb) {
      const lo = layout.medianMin,
        hi = layout.medianMax,
        barrier = c.medianType === 'barrier',
        profileOf = barrier
          ? [[-0.3, 0], [-0.3, 0.12], [-0.16, 0.42], [-0.12, 1.1], [0.12, 1.1], [0.16, 0.42], [0.3, 0.12], [0.3, 0]].map(([u, y]) => [u + layout.medianCentre, y])
          : [[lo, 0], [lo, 0.2], [hi, 0.2], [hi, 0]],
        rings = link.dist.map(d =>
          profileOf.map(([u, y]) => {
            const p = link.sample(d, u);
            return [p.x, p.y + y + 0.004, p.z];
          }),
        ),
        island = new T.Mesh(stripGeometry(rings, 1, true), mats.curb);
      island.name = 'Approach road extension median';
      island.castShadow = island.receiveShadow = true;
      island.userData.noBatch = true;
      parent.add(island);
      if (c.medianType === 'grass') {
        const top = link.dist.map(d =>
            [lo + 0.15, hi - 0.15].map(u => {
              const p = link.sample(d, u);
              return [p.x, p.y + 0.209, p.z];
            }),
          ),
          grass = new T.Mesh(stripGeometry(top, 4), mats.turf);
        grass.name = 'Approach road extension median grass';
        grass.receiveShadow = true;
        grass.userData.noBatch = true;
        parent.add(grass);
        const step = c.medianTreeSpacing;
        if (step > 0)
          for (let d = step / 2; d < link.length - 2; d += step) {
            const p = link.sample(d, layout.medianCentre);
            medianTrees.push({ x: p.x, z: p.z, y: p.y + 0.2 });
          }
      }
    }
  }
  return links;
}

/* ---------------------------------------------------------------------------------------------- */
/* Forest                                                                                           */
/* ---------------------------------------------------------------------------------------------- */

const area = poly => {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(s) / 2;
};

// Tree positions inside the forest zones, thinning with the distance from the bridge; sizes follow the canopy height
// (surface model minus ground) when the packet carries one.
export function scatterForest(c, dem, ground, rng, { budget, occupied, near = 200 }) {
  const site = demSite(dem),
    { packet, pl } = site,
    trees = [],
    cells = new Map();
  if (!site.forests.length) return trees;
  // 0.7.1: each zone has a density (1 = default): it weighs the share of the trees, their spacing and how far from the
  // bridge the wood stays thick. The budget follows the mean density (large dense zones no longer look sparse).
  const areas = site.forests.map(f => area(f.zone.polygon)),
    weights = site.forests.map((f, i) => areas[i] * (f.zone.density ?? 1)),
    total = weights.reduce((a, b) => a + b, 0),
    plain = areas.reduce((a, b) => a + b, 0);
  if (!total) return trees;
  budget = Math.round(budget * clamp(total / plain, 0.4, 2.5));
  const gap = 4.2;
  const taken = (x, z, min) => {
    const i = Math.floor(x / gap),
      k = Math.floor(z / gap);
    for (let a = i - 2; a <= i + 2; a++)
      for (let b = k - 2; b <= k + 2; b++) for (const t of cells.get(a * 8192 + b) ?? []) if (Math.hypot(t.x - x, t.z - z) < min) return true;
    return false;
  };
  for (let n = 0; n < budget * 60 && trees.length < budget; n++) {
    let pick = rng() * total,
      f = 0;
    while (f < weights.length - 1 && pick > weights[f]) pick -= weights[f++];
    const { zone, box } = site.forests[f],
      px = box[0] + rng() * (box[2] - box[0]),
      py = box[1] + rng() * (box[3] - box[1]);
    if (!insidePolygon(zone.polygon, px, py)) continue;
    const [x, z] = packetToScene(pl, px, py);
    const density = zone.density ?? 1;
    if (rng() > Math.exp(-Math.hypot(x, z) / (near * Math.sqrt(density))) || !site.inside(x, z, 2)) continue;
    if (site.shore(x, z) > -3 || taken(x, z, clamp(gap / Math.sqrt(density), 2.6, 8.4)) || occupied(x, z, 3)) continue;
    let scale = 1.1 + rng() * 1.5;
    if (packet.mns) {
      const i = Math.round((px - packet.grid.x0) / packet.grid.cell),
        j = Math.round((packet.grid.y0 - py) / packet.grid.cell),
        k = j * packet.grid.cols + i,
        canopy = packet.mns[k] - packet.mnt[k];
      if (Number.isFinite(canopy) && canopy > 2) scale = clamp(canopy / 7.5, 0.8, 3.2);
    }
    const t = { x, z, y: ground(x, z), scale, rotation: rng() * Math.PI, wood: 1 };
    trees.push(t);
    const key = Math.floor(x / gap) * 8192 + Math.floor(z / gap);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(t);
  }
  return trees;
}

// Distance from (x, z) to the nearest imported road centre line, or Infinity (scene frame).
export function roadDistance(dem, x, z) {
  const site = demSite(dem);
  if (!site.roads.length) return Infinity;
  // 16 m hash of the segments (each registered in every cell its widened bounding box touches).
  if (!site.roadIndex) {
    const index = new Map();
    for (const road of site.roads) {
      const reach = road.width / 2 + 4;
      for (let i = 0; i < road.line.length - 1; i++) {
        const [ax, ay] = road.line[i],
          [bx, by] = road.line[i + 1],
          seg = { ax, ay, dx: bx - ax, dy: by - ay, reach: road.width / 2 };
        for (let cx = Math.floor((Math.min(ax, bx) - reach) / 16); cx <= Math.floor((Math.max(ax, bx) + reach) / 16); cx++)
          for (let cy = Math.floor((Math.min(ay, by) - reach) / 16); cy <= Math.floor((Math.max(ay, by) + reach) / 16); cy++) {
            const key = cx * 65536 + cy;
            if (!index.has(key)) index.set(key, []);
            index.get(key).push(seg);
          }
      }
    }
    site.roadIndex = index;
  }
  const [px, py] = sceneToPacket(site.pl, x, z);
  let best = Infinity;
  for (const { ax, ay, dx, dy, reach } of site.roadIndex.get(Math.floor(px / 16) * 65536 + Math.floor(py / 16)) ?? []) {
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1),
      d = Math.hypot(px - ax - t * dx, py - ay - t * dy) - reach;
    if (d < best) best = d;
  }
  return best;
}

/* ---------------------------------------------------------------------------------------------- */
/* 0.8.1: 3D buildings (OpenFreeMap footprints sent by QuickerAtlas v0.7.8)                         */
/* ---------------------------------------------------------------------------------------------- */

const ringArea = r => {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) s += r[i][0] * r[(i + 1) % n][1] - r[(i + 1) % n][0] * r[i][1];
  return s / 2;
};
const edgeDistance = (ring, x, y) => {
  let best = Infinity;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [ax, ay] = ring[i],
      dx = ring[(i + 1) % n][0] - ax,
      dy = ring[(i + 1) % n][1] - ay,
      t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
};

// Is the scene point (x, z) inside a building footprint, or within `margin` m of its walls? 20 m hash of the boxes.
export function inBuilding(dem, x, z, margin = 0) {
  const site = demSite(dem),
    list = site.packet.buildings;
  if (!list?.length) return false;
  if (!site.buildingIndex) {
    const index = new Map();
    list.forEach(b => {
      const xs = b.polygon.map(p => p[0]),
        ys = b.polygon.map(p => p[1]),
        e = { b, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
      for (let cx = Math.floor((e.box[0] - 8) / 20); cx <= Math.floor((e.box[2] + 8) / 20); cx++)
        for (let cy = Math.floor((e.box[1] - 8) / 20); cy <= Math.floor((e.box[3] + 8) / 20); cy++) {
          const key = cx * 65536 + cy;
          if (!index.has(key)) index.set(key, []);
          index.get(key).push(e);
        }
    });
    site.buildingIndex = index;
  }
  const [px, py] = sceneToPacket(site.pl, x, z),
    m = Math.min(margin, 8);
  for (const { b, box } of site.buildingIndex.get(Math.floor(px / 20) * 65536 + Math.floor(py / 20)) ?? []) {
    if (px < box[0] - m || px > box[2] + m || py < box[1] - m || py > box[3] + m) continue;
    if (insidePolygon(b.polygon, px, py) && !(b.holes ?? []).some(h => insidePolygon(h, px, py))) return true;
    if (m > 0 && edgeDistance(b.polygon, px, py) < m) return true;
  }
  return false;
}

// White extruded blocks: flat roof at the mean ground height + height, walls down to the lowest ground under the
// footprint (0.5 m into it, so a slope never shows a gap). The ground is the measured DTM without the water beds: a
// building on a bank stops at the water line instead of hanging a wall down to the river bed (seen through the water).
// `skip(x, z)` drops a building with a corner or its centre on the modelled bridge (deck, fills). Returns a non-indexed
// geometry with flat normals.
export function buildBuildings(dem, skip = () => false) {
  const site = demSite(dem),
    list = site.packet.buildings ?? [],
    pos = [],
    nor = [],
    v2 = ring => ring.map(([px, py]) => new T.Vector2(px, py));
  let kept = 0;
  const tri = (a, b, c, n) => {
    // winding from the wanted normal (the packet → scene transform may mirror)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2],
      cross = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] < 0) [b, c] = [c, b];
    pos.push(...a, ...b, ...c);
    nor.push(...n, ...n, ...n);
  };
  for (const b of list) {
    const outer = ringArea(b.polygon) < 0 ? [...b.polygon].reverse() : b.polygon,
      holes = (b.holes ?? []).map(h => (ringArea(h) > 0 ? [...h].reverse() : h)),
      scene = outer.map(([px, py]) => site.toScene(px, py)),
      c = outer.reduce((s, p) => [s[0] + p[0] / outer.length, s[1] + p[1] / outer.length], [0, 0]),
      sc = site.toScene(...c);
    if (skip(...sc) || scene.some(p => skip(...p))) continue;
    const gs = [...outer, c].map(([px, py]) => site.baseAt(px, py) + site.pl.zOffset).filter(Number.isFinite);
    if (!gs.length) continue;
    const mean = gs.reduce((a, v) => a + v, 0) / gs.length,
      top = mean + b.height,
      bottom = b.minHeight ? mean + b.minHeight : Math.min(...gs) - 0.5;
    if (top < bottom + 1) continue;
    kept++;
    // roof: the footprint triangulated with its courtyards
    const flat = [...outer, ...holes.flat()].map(([px, py]) => site.toScene(px, py));
    for (const [i, j, k] of T.ShapeUtils.triangulateShape(v2(outer), holes.map(v2)))
      tri([flat[i][0], top, flat[i][1]], [flat[j][0], top, flat[j][1]], [flat[k][0], top, flat[k][1]], [0, 1, 0]);
    if (b.minHeight)
      for (const [i, j, k] of T.ShapeUtils.triangulateShape(v2(outer), holes.map(v2)))
        tri([flat[i][0], bottom, flat[i][1]], [flat[j][0], bottom, flat[j][1]], [flat[k][0], bottom, flat[k][1]], [0, -1, 0]);
    // walls: outer ring counter-clockwise and holes clockwise, so the outside of the solid is always right of an edge
    for (const ring of [outer, ...holes])
      for (let i = 0, n = ring.length; i < n; i++) {
        const [ax, ay] = ring[i],
          [bx, by] = ring[(i + 1) % n],
          len = Math.hypot(bx - ax, by - ay);
        if (len < 0.05) continue;
        const A = site.toScene(ax, ay),
          Bp = site.toScene(bx, by),
          O = site.toScene((ax + bx) / 2 + (by - ay) / len, (ay + by) / 2 - (bx - ax) / len),
          mx = (A[0] + Bp[0]) / 2,
          mz = (A[1] + Bp[1]) / 2,
          nl = Math.hypot(O[0] - mx, O[1] - mz) || 1,
          nn = [(O[0] - mx) / nl, 0, (O[1] - mz) / nl];
        tri([A[0], bottom, A[1]], [Bp[0], bottom, Bp[1]], [Bp[0], top, Bp[1]], nn);
        tri([A[0], bottom, A[1]], [Bp[0], top, Bp[1]], [A[0], top, A[1]], nn);
      }
  }
  if (!pos.length) return null;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  geometry.computeBoundingSphere();
  geometry.userData.buildings = kept;
  return geometry;
}
