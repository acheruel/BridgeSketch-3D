// BridgeSketch 3D · 0.10.0: buried frame (portique sous remblai). A solid slab cast with its walls, under the fill of the
// road: the 2H:1V side slopes run over it and stop at a headwall along each edge of the slab; wingwalls in line with the
// end walls hold them back. The fill itself comes from approachSurfaces().
import { ABUTMENT_SEAT, buriedHalf, frame, girderDepth, HEADWALL, profile, supportStation, totalLength } from './geometry.mjs';
import { rect, slopedWall, supportBasis, supportPoint, sweep, WING_THICKNESS } from './sections.mjs';

export function addBuriedSlab(c, m, structure) {
  const w = buriedHalf(c),
    L = totalLength(c),
    a = -ABUTMENT_SEAT / 2,
    b = L + ABUTMENT_SEAT / 2,
    top = (_, s) => profile(c, s) - c.fillDepth,
    slab = sweep(c, a, b, rect(-w, w, 0, -c.slabDepth), m.concrete, (_, s, v, u) => top(c, s) + (v < -c.slabDepth / 2 ? c.slabDepth - girderDepth(c, s, u) : 0), undefined, false);
  slab.name = 'Solid slab span 1';
  structure.add(slab);
  for (const side of [-1, 1]) {
    const wall = sweep(c, a, b, side < 0 ? rect(-w, -w + 0.3, HEADWALL, -0.02) : rect(w - 0.3, w, HEADWALL, -0.02), m.concrete, top, undefined, false);
    wall.name = `Headwall ${side < 0 ? 'left' : 'right'}`;
    structure.add(wall);
  }
}

// Wingwalls of the abutment at station s: from the edge of the slab outwards, 0.15 m above the slope they hold.
export function addBuriedWings(c, m, structure, s, earth, ground) {
  const w = buriedHalf(c),
    direction = s === 0 ? -1 : 1;
  for (const side of [-1, 1]) {
    const root = supportPoint(c, s - direction * (ABUTMENT_SEAT / 2 - WING_THICKNESS / 2), side * w, 0),
      f = supportBasis(c, s, side * w),
      v = [side * f.ax, side * f.az],
      line = frame(c, supportStation(c, s, side * w), side * w),
      lateral = Math.abs(v[0] * line.nx + v[1] * line.nz),
      crest = profile(c, supportStation(c, s, side * w)) - c.fillDepth + HEADWALL,
      top = t => crest - (t * lateral) / 2;
    let length = 1;
    for (let n = 0; n < 8; n++) length = Math.max(1, Math.min(60, (2 * Math.max(0, crest - ground(root[0] + v[0] * length, root[2] + v[1] * length))) / Math.max(0.2, lateral)));
    slopedWall(structure, m.concrete, root, v, length, WING_THICKNESS, earth, top).name = `Wingwall ${s === 0 ? 'start' : 'end'} ${side < 0 ? 'left' : 'right'}`;
  }
}
