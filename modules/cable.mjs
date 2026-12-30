// BridgeSketch 3D · 0.10.0: cable-stayed bridge. Pylons on two separate legs (portal or A) with one plane of
// stays along each deck edge, or a single mast through the median with one plane in the axis; harp, fan or semi-fan
// stays. Concept geometry only: proportions follow common practice (pylon height over main span, stay spacing).
import * as T from 'three';
import { bearingPositions, crossAt, frame, profile, pylonHeight, pylonSupports, roadLayout, stations, supportStation } from './geometry.mjs';
import { toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { box, profiledSupportWall, rect, supportBasis, supportPoint, sweep } from './sections.mjs';
import { loft } from './systems.mjs';

const TRAFFIC = 5.5; // height over the deck that inclined legs keep clear (m)

// Everything the pylon, the stays and the deck edge share.
export function stayLayout(c) {
  const H = pylonHeight(c),
    central = c.cablePlanes === 'central',
    half = c.width / 2,
    // Leg section: across the road, along the road.
    // 0.11.0: or the size that was chosen (a central mast stays within its median).
    across = central ? Math.min(c.pylonAcross || 2.2, c.medianWidth - 0.7) : c.pylonAcross || Math.max(1.4, Math.min(3.6, H / 22)),
    along = c.pylonAlong || (central ? Math.max(2.6, Math.min(5, H / 13)) : across * 1.45),
    a = c.pylonShape === 'a' && !central,
    // Legs of an A lean towards each other above the deck: wide enough there for the traffic envelope.
    foot = central ? 0 : (half + 0.95 + across / 2) / (a ? Math.max(0.6, 1 - TRAFFIC / H) : 1),
    top = central ? 0 : a ? across * 0.42 : foot * 0.84,
    // An A closes into one head over its top quarter, where the stays are anchored.
    neck = a ? 0.72 : 1,
    axis = central ? roadLayout(c).medianCentre : 0;
  return { H, central, half, across, along, a, foot, top, neck, axis, anchor: half + 0.35 };
}
// Offset of a leg's axis from the pylon axis at height y over the deck.
const legAt = (g, y) => {
  const t = Math.max(0, Math.min(1, y / (g.H * g.neck)));
  return g.foot + (g.top - g.foot) * t;
};

// Stays of pylon j: [{ s, y }], deck station and anchor height over the deck, on both sides of the pylon.
export function stays(c, j) {
  const g = stayLayout(c),
    ss = stations(c),
    at = pylonSupports(c),
    s0 = ss[j],
    list = [],
    high = g.H - 1.2;
  const reach = dir => {
      const other = ss[j + dir],
        length = Math.abs(other - s0);
      // Half of the span between two pylons, the whole span otherwise (the last stay is held by the pier or abutment).
      return at.includes(j + dir) ? length / 2 - c.cableSpacing / 2 : length - 1.2;
    },
    full = Math.max(reach(-1), reach(1)),
    n = Math.max(2, Math.round(full / c.cableSpacing)),
    near = Math.max(c.cableSpacing * 0.6, g.along + 1);
  for (const dir of [-1, 1]) {
    const far = reach(dir);
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        d = Math.max(Math.min(near, far * 0.5) * (1 - t) + far * t, 0.5),
        y =
          c.cablePattern === 'harp'
            ? high * (0.08 + 0.92 * t)
            : c.cablePattern === 'fan'
              ? high - Math.min(0.55, (0.1 * g.H) / n) * (n - k)
              : high * (0.6 + 0.4 * t);
      list.push({ s: s0 + dir * d, y });
    }
  }
  return list;
}

const tube = (parent, mat, p, q, r, name) => {
  const a = new T.Vector3(...p),
    b = new T.Vector3(...q),
    d = b.clone().sub(a),
    mesh = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 8, 1), mat);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = name;
  parent.add(mesh);
};

// Stays and their anchorages: part of the superstructure.
export function addStays(c, m, structure) {
  const g = stayLayout(c),
    L = stations(c).at(-1),
    concrete = ['psbox', 'slab'].includes(c.material);
  const deckY = (s, u) => {
    const at = supportStation(c, s, u);
    return profile(c, at) + crossAt(c, u);
  };
  if (!g.central)
    for (const side of [-1, 1]) {
      // Edge beam that takes the stays, just outside the deck.
      const [u0, u1] = side < 0 ? [-g.half - 0.7, -g.half] : [g.half, g.half + 0.7],
        beam = sweep(c, 0.05, L - 0.05, rect(u0, u1, 0.08, -c.asphalt - c.deck - (concrete ? 0.7 : 0.55)), concrete ? m.concrete : m.steel);
      beam.name = `Stay edge beam ${side < 0 ? 'left' : 'right'}`;
      structure.add(beam);
    }
  for (const j of pylonSupports(c)) {
    const s0 = stations(c)[j],
      deck = profile(c, s0);
    for (const { s, y } of stays(c, j))
      for (const side of g.central ? [0] : [-1, 1]) {
        const u = g.central ? g.axis : side * g.anchor,
          low = supportPoint(c, s, u, deckY(s, u) + (g.central ? 0.2 : 0.08)),
          inside = g.central ? g.axis : side * legAt(g, y),
          high = supportPoint(c, s0, inside, deck + y),
          d = high.map((v, k) => v - low[k]),
          l = Math.hypot(...d),
          sleeve = Math.min(2.4, l * 0.1);
        tube(structure, m.stay, low, high, g.central ? 0.13 : 0.1, 'Stay cable');
        tube(structure, m.railing, low, low.map((v, k) => v + (d[k] / l) * sleeve), g.central ? 0.21 : 0.17, 'Stay anchorage');
      }
  }
}

// Leg ring `a` (across) × `b` (along) round a point of the support line, at level y: chamfered rectangle, octagon or
// (0.11.0) ellipse of 28 sides.
function legRing(c, s, u, y, a, b, shape = 'rectangular') {
  const f = supportBasis(c, s, u),
    k = shape === 'octagonal' ? Math.min(a, b) * 0.293 : 0.16,
    x = a / 2,
    z = b / 2,
    points = shape === 'round' ? Array.from({ length: 28 }, (_, i) => [x * Math.cos((i * Math.PI) / 14), z * Math.sin((i * Math.PI) / 14)]) : null;
  return (points ?? [
    [-x + k, -z],
    [x - k, -z],
    [x, -z + k],
    [x, z - k],
    [x - k, z],
    [-x + k, z],
    [-x, z - k],
    [-x, -z + k],
  ]).map(([p, q]) => [f.x + f.ax * p - f.az * q, y, f.z + f.az * p + f.ax * q]);
}

// Pylon at support j: seatAt(u) is the level of the bearing seat (the top of the cross-beam under the deck). 0.11.0: the
// tower (from the seat up) and its pier (below, with the cross-beam under the deck) have their own material and section.
export function addPylon(c, m, structure, j, earth, seatAt) {
  const g = stayLayout(c),
    s = stations(c)[j],
    deck = profile(c, s),
    bearings = bearingPositions(c).map(Math.abs),
    beamDepth = Math.max(1.4, Math.min(3.2, c.width / 9)),
    beamWidth = Math.max(2.2, g.along * 0.8),
    towerMat = c.pylonMaterial === 'steel' ? m.steelTower : m.concrete,
    pierMat = c.pylonPierMaterial === 'steel' ? m.steelTower : m.concrete,
    towerShape = c.pylonSection,
    pierShape = c.pylonPierSection === 'same' ? towerShape : c.pylonPierSection;
  const add = (rings, name, mat) => {
    const mesh = loft(rings, mat, name);
    if (rings[0].length > 8) mesh.geometry = toCreasedNormals(mesh.geometry, 0.5);
    structure.add(mesh);
    return mesh;
  };
  const ring = (u, y, a, b, shape) => legRing(c, s, u, y, a, b, shape),
    // Bearing slab between a pier and a tower of another section or size, or a steel tower on concrete.
    base = (u, y, a, b, name) => add([ring(u, y - 0.6, a, b, 'rectangular'), ring(u, y, a, b, 'rectangular')], name, pierMat);
  if (g.central) {
    // Mast through the median, on a flared pier with a hammerhead under the box.
    const tip = Math.max(...bearings) + 0.9,
      seat = seatAt(0),
      pier = c.pylonPierAcross || Math.max(g.across * 1.5, Math.min(tip * 1.1, c.width * 0.28)),
      long = c.pylonPierAlong || g.along * 1.25;
    profiledSupportWall(structure, pierMat, c, s, -tip, tip, beamWidth + 0.6, u => seatAt(u) - beamDepth * (1 - 0.45 * Math.min(1, Math.max(0, (Math.abs(u) - pier / 2) / Math.max(0.1, tip - pier / 2)))), u => seatAt(u), [-pier / 2, pier / 2].filter(u => Math.abs(u) < tip)).name = 'Pylon cross-beam';
    add([ring(0, earth, pier, long, pierShape), ring(0, seat - beamDepth + 0.05, pier, long * (c.pylonPierAlong ? 1 : 0.88), pierShape)], 'Pylon pier', pierMat);
    add([ring(g.axis, seat - 0.4, g.across, g.along, towerShape), ring(g.axis, deck + g.H, g.across * 0.8, g.along * 0.62, towerShape)], 'Pylon mast', towerMat);
    const f = supportBasis(c, s, 0);
    box(structure, m.concrete, f.x, earth - 0.7, f.z, pier + 4, 2.6, long + 4, f.angle).name = 'Pylon footing';
    return;
  }
  const top = Math.min(seatAt(-g.foot), seatAt(g.foot)),
    // The pier widens by 22 % down to its footing, unless its size was chosen.
    pa = c.pylonPierAcross || g.across,
    pb = c.pylonPierAlong || g.along,
    ka = c.pylonPierAcross ? 1 : 1.22,
    kb = c.pylonPierAlong ? 1 : 1.22,
    step = pierShape !== towerShape || pierMat !== towerMat || pa !== g.across || pb !== g.along;
  for (const side of [-1, 1]) {
    const at = y => side * legAt(g, y - deck),
      k = g.a ? 0.86 : 0.78,
      head = deck + g.H * (g.a ? g.neck : 1);
    add([ring(at(earth), earth, pa * ka, pb * kb, pierShape), ring(at(top), top - (step ? 0.6 : 0), pa, pb, pierShape)], 'Pylon pier', pierMat);
    if (step) base(at(top), top, Math.max(pa, g.across) + 0.3, Math.max(pb, g.along) + 0.3, 'Pylon pier cap');
    // Straight up to the deck, then leaning and tapering to the top.
    add(
      [
        [top, 1],
        [deck, 1],
        [head, k],
      ].map(([y, q]) => ring(at(y), y, g.across * q, g.along * q, towerShape)),
      'Pylon leg',
      towerMat,
    );
    const f = supportBasis(c, s, side * g.foot);
    box(structure, m.concrete, f.x, earth - 0.7, f.z, pa * ka + 3, 2.6, pb * kb + 3, f.angle).name = 'Pylon footing';
  }
  // Cross-beam under the deck, between the legs: it carries the bearings.
  profiledSupportWall(structure, pierMat, c, s, -g.foot, g.foot, beamWidth, u => seatAt(u) - beamDepth, u => seatAt(u)).name = 'Pylon cross-beam';
  const strut = (y, depth) => {
    const p = supportPoint(c, s, -legAt(g, y), 0),
      q = supportPoint(c, s, legAt(g, y), 0),
      f = supportBasis(c, s, 0);
    box(structure, towerMat, f.x, deck + y, f.z, Math.hypot(q[0] - p[0], q[2] - p[2]) - g.across * 0.6, depth, g.along * 0.6, f.angle).name = 'Pylon cross-beam';
  };
  if (g.a) add([ring(0, deck + g.H * g.neck - 1.5, g.across * 1.75, g.along * 0.9, towerShape), ring(0, deck + g.H + 0.6, g.across * 1.2, g.along * 0.66, towerShape)], 'Pylon head', towerMat);
  else {
    const depth = Math.max(1.2, g.H / 26);
    strut(g.H - depth * 0.9, depth);
    // A second beam on tall pylons, well above the traffic and under the stay anchors.
    if (g.H > 34) strut(g.H * 0.55, depth);
  }
}
