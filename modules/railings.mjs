// BridgeSketch 3D · Bridge railings on curbs or sidewalks and roadside W-beam guardrails.
import * as T from 'three';
import { crossAt, frame, isTimber, profile, supportStation } from './geometry.mjs';
import { timberCurb, timberRailing } from './timber.mjs';
import { box, chamferSection, rect, sweep } from './sections.mjs';

// Post stations on a fixed grid (every `spacing` m from `origin`), so posts keep their spacing across span joints
// and on the approaches; end posts are added only where the railing run really stops.
export function postStations(a, b, spacing, run = {}) {
  const origin = run.origin ?? a,
    posts = [];
  for (let q = origin + Math.ceil((a - origin) / spacing - 1e-6) * spacing; q <= b + 1e-6; q += spacing) posts.push(q);
  if (run.capStart ?? true) {
    while (posts.length && posts[0] - a < 0.4) posts.shift();
    posts.unshift(a);
  }
  if (run.capEnd ?? true) {
    while (posts.length && b - posts.at(-1) < 0.4) posts.pop();
    posts.push(b);
  }
  return posts;
}

// Rectangular member from a to b whose width axis follows the road tangent (t): posts that lean across the deck.
function strut(parent, mat, a, b, t, w, d) {
  const start = new T.Vector3(...a),
    y = new T.Vector3(...b).sub(start),
    length = y.length();
  y.normalize();
  const x = new T.Vector3(t[0], 0, t[1]).addScaledVector(y, -(t[0] * y.x + t[1] * y.z)).normalize(),
    z = new T.Vector3().crossVectors(x, y);
  const mesh = new T.Mesh(new T.BoxGeometry(w, length, d), mat);
  mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
  mesh.position.copy(start).addScaledVector(y, length / 2);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
// 0.6.8: every railing member carries a name (« Railing rail », « Wheel curb »…): the IFC export classifies by name
// and groups the parts of one railing run.
const named = (parent, mesh, name) => {
  mesh.name = name;
  parent.add(mesh);
  return mesh;
};
// Clockwise octagon (u, y) for round tubes.
const tube = (u, y, r) => Array.from({ length: 8 }, (_, k) => [u + r * Math.cos((-k * Math.PI) / 4), y + r * Math.sin((-k * Math.PI) / 4)]);
import { CURB_HEIGHT, RAIL_311A, barrierHeight, barrierTopCentre, wheelCurb } from './deck-profiles.mjs';

export const guardrailSection = [
  [-0.04, 0.53],
  [0.035, 0.57],
  [0.05, 0.62],
  [-0.025, 0.68],
  [0.05, 0.74],
  [0.035, 0.8],
  [-0.04, 0.84],
  [-0.044, 0.836],
  [0.03, 0.797],
  [0.044, 0.741],
  [-0.031, 0.68],
  [0.044, 0.619],
  [0.03, 0.573],
  [-0.044, 0.534],
];

export // Steel railings stand on a concrete wheel curb at the deck edge. On a raised
// sidewalk the posts are anchored in the sidewalk itself: no wheel curb.
// baseOffset: sidewalk top above the road surface when the railing stands on a sidewalk, otherwise null.
function bridgeRailing(parent, m, c, a, b, edge, side, type, baseOffset = null, surface = profile, run = {}) {
  const onSidewalk = baseOffset !== null,
    curbTop = onSidewalk ? 0 : CURB_HEIGHT - c.asphalt,
    u = edge - side * (onSidewalk ? 0.12 : 0.18),
    height = type === '210A' ? 0.87 : 1.4,
    curb = wheelCurb(edge, side, c.asphalt);
  baseOffset ??= 0;
  // 0.10.0: timber railing, and timber curbs under every railing of a timber deck.
  // 0.11.0: off the bridge (run.approach) the curb is concrete again.
  if (type === 'timber' || (isTimber(c) && !run.approach)) {
    const deckTop = onSidewalk ? baseOffset : !isTimber(c) ? -c.asphalt : 0;
    if (!onSidewalk) timberCurb(parent, m, c, a, b, type === 'timber' ? edge - side * 0.25 : edge - side * 0.08, side, deckTop);
    if (type === 'timber') return timberRailing(parent, m, c, a, b, edge, side, postStations(a, b, 2, run), deckTop);
  } else if (!onSidewalk) named(parent, sweep(c, a, b, chamferSection(curb), m.edge, (_, q) => surface(c, q)), 'Wheel curb');
  if (type === 'SDC') {
    architecturalRailing(parent, m, c, a, b, edge, side, baseOffset + curbTop, run);
    return;
  }
  const rail = (y, w = 0.14, h = 0.12) => {
    const top = curbTop + y + h / 2,
      bottom = curbTop + y - h / 2,
      t = 0.006;
    for (const section of [
      rect(u - w / 2, u + w / 2, top, top - t),
      rect(u - w / 2, u + w / 2, bottom + t, bottom),
      rect(u - w / 2, u - w / 2 + t, top - t, bottom + t),
      rect(u + w / 2 - t, u + w / 2, top - t, bottom + t),
    ])
      named(parent, sweep(c, a, b, section, m.railing, (_, q) => profile(c, q) + baseOffset), 'Railing rail');
  };
  if (type === '20C') {
    rail(0.08, 0.08, 0.05);
    rail(1.38, 0.08, 0.05);
  } else {
    for (const y of [0.18, 0.51, 0.81]) rail(Math.min(y, height - 0.06));
    if (type === '210C') rail(1.38, 0.05, 0.05);
  }
  // Posts at 3000 mm on a grid shared by every span and approach segment.
  for (const q of postStations(a, b, 3, run)) {
    const s = supportStation(c, q, u),
      p = frame(c, s, u),
      y = profile(c, s) + crossAt(c, u) + baseOffset + curbTop,
      angle = -Math.atan2(p.tz, p.tx);
    box(parent, m.railing, p.x, y + height / 2, p.z, 0.09, height, 0.09, angle).name = 'Railing post';
    box(parent, m.dark, p.x, y + 0.02, p.z, 0.15, 0.035, 0.15, angle).name = 'Railing base plate';
  }
  if (type === '20C')
    for (let q = a + 0.1; q < b - 0.05; q += 0.1) {
      const s = supportStation(c, q, u),
        p = frame(c, s, u),
        angle = -Math.atan2(p.tz, p.tx);
      box(parent, m.railing, p.x, profile(c, s) + crossAt(c, u) + baseOffset + curbTop + 0.73, p.z, 0.018, 1.31, 0.018, angle).name = 'Railing picket';
    }
}

// [depth towards traffic, height, normal depth, normal height] over the 312 x 83 mm profile, rounded corrugations.
const W_PROFILE = (() => {
  const n = 18,
    depth = t => {
      const w = 0.5 - 0.5 * Math.cos(4 * Math.PI * t);
      return 0.083 * (0.5 * w + 0.5 * w * w * (3 - 2 * w));
    };
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      slope = (depth(t + 1e-4) - depth(t - 1e-4)) / (2e-4 * 0.312),
      l = Math.hypot(1, slope);
    return [depth(t), 0.529 + 0.312 * t, 1 / l, -slope / l];
  });
})();
// Merged triangles with explicit normals; every triangle is wound to face its normal.
function partBuilder() {
  const pos = [], nor = [], uv = [], index = [];
  const face = (vs, flip) => {
    const k = pos.length / 3, [p, q, r] = vs.map(v => v.p), n = flip ? vs[0].n.map(x => -x) : vs[0].n,
      e = q.map((x, i) => x - p[i]), f = r.map((x, i) => x - p[i]),
      facing = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2];
    for (const v of vs) {
      // back of the sheet: 4 mm behind, opposite normal
      pos.push(...(flip ? v.p.map((x, i) => x - v.n[i] * 0.004) : v.p));
      nor.push(...(flip ? v.n.map(x => -x) : v.n));
      uv.push(...v.uv);
    }
    for (let i = 2; i < vs.length; i++) index.push(k, ...(facing < 0 ? [k + i, k + i - 1] : [k + i - 1, k + i]));
  };
  return {
    quad(a, b, c, d, both) {
      face([a, b, c, d]);
      if (both) face([a, b, c, d], true);
    },
    box(f, s0, s1, y0, y1, v0, v1) {
      const lo = [s0, y0, v0], hi = [s1, y1, v1];
      for (let ax = 0; ax < 3; ax++)
        for (const end of [0, 1]) {
          if (ax === 1 && !end) continue; // underside, buried or unseen
          const i = (ax + 1) % 3, j = (ax + 2) % 3, n = [0, 0, 0];
          n[ax] = end ? 1 : -1;
          face([[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => {
            const c = [];
            c[ax] = (end ? hi : lo)[ax];
            c[i] = (x ? hi : lo)[i];
            c[j] = (y ? hi : lo)[j];
            return { p: f.at(...c), n: f.dir(...n), uv: [c[i] / 0.3, c[j] / 0.3] };
          }));
        }
    },
    bolt(f, s, y, v, r, h) {
      const at = (k, q, w) => [s + q * Math.cos((k * Math.PI) / 3), y + q * Math.sin((k * Math.PI) / 3), w];
      const vert = (c, n) => ({ p: f.at(...c), n: f.dir(...n), uv: [0, 0] });
      face(Array.from({ length: 6 }, (_, k) => vert(at(k, r * 0.7, v - h), [0, 0, -1])));
      for (let k = 0; k < 6; k++) {
        const g = ((k + 0.5) * Math.PI) / 3, n = [Math.cos(g) * 0.85, Math.sin(g) * 0.85, -0.53];
        face([vert(at(k, r, v), n), vert(at(k + 1, r, v), n), vert(at(k + 1, r * 0.7, v - h), n), vert(at(k, r * 0.7, v - h), n)]);
      }
    },
    geometry() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.setIndex(index);
      return g;
    },
  };
}

export function roadsideGuardrail(parent, m, c, a, b, u, road, free = [true, true]) {
  const local = road
    ? {
        ...c,
        curved: false,
        skew: 0,
        variableDepth: false,
        profile: 'constant',
        elevation: road.elevation,
        grade: 0,
        crossfall: 'crown',
        crownOffset: 0,
        spans: [{ length: 0 }],
      }
    : c;
  const side = Math.sign(u),
    path = (q, v = 0) => {
      const station = road ? q : supportStation(c, q, u),
        p = frame(local, station, u + v);
      return { x: p.x, y: profile(local, station) + crossAt(local, u + v), z: p.z, angle: -Math.atan2(p.tz, p.tx) };
    };
  // 0.13.0: true W-beam: 312 x 83 mm sheet, W150 posts, composite blockouts, lap joints. One merged mesh per material/part.
  const group = new T.Group(),
    rail = partBuilder(),
    posts = partBuilder(),
    blocks = partBuilder(),
    bolts = partBuilder();
  // Local axes at a station: along the road, up, outward (away from traffic).
  const place = q => {
    const o = path(q),
      e = path(q, side),
      l = Math.hypot(e.x - o.x, e.z - o.z),
      ox = (e.x - o.x) / l,
      oz = (e.z - o.z) / l;
    return { o, ox, oz, at: (s, y, v) => [o.x + oz * s + ox * v, o.y + y, o.z - ox * s + oz * v], dir: (s, y, v) => [oz * s + ox * v, y, -ox * s + oz * v] };
  };
  const BACK = 0.03, NOSE = 0.1, count = Math.max(1, Math.ceil((b - a) / 1.9));
  // Ring of the sheet: phi turns the profile round the bullnose of the terminals (0 = straight run).
  const ring = (f, s, phi, dir, lift, len) =>
    W_PROFILE.map(([d, y, nd, ny]) => {
      const depth = d + lift, out = [Math.sin(phi) * dir, -Math.cos(phi)];
      return {
        p: f.at(s + NOSE * Math.sin(phi) * dir + out[0] * depth, y, BACK + NOSE * (1 - Math.cos(phi)) + out[1] * depth),
        n: f.dir(out[0] * nd, ny, out[1] * nd),
        uv: [len / 0.3, y / 0.3],
      };
    });
  const sheet = (rings, both = true) => {
    for (let j = 1; j < rings.length; j++)
      for (let k = 1; k < W_PROFILE.length; k++) rail.quad(rings[j - 1][k - 1], rings[j][k - 1], rings[j][k], rings[j - 1][k], both);
  };
  const inset = Math.min(0.5, (b - a) / 4), // keeps the bullnose clear of the model-edge cut
    a1 = free[0] ? a + inset : a, b1 = free[1] ? b - inset : b, // `free`: ends that carry a terminal, not joined to another run
    qs = Array.from({ length: count + 1 }, (_, j) => a1 + ((b1 - a1) * j) / count),
    places = qs.map(place), rings = places.map((f, j) => ring(f, 0, 0, 1, 0, qs[j]));
  // `along` of a place may run against q: the sign of the end terminals comes from the neighbour.
  const sign = Math.sign((places[1].o.x - places[0].o.x) * places[0].oz - (places[1].o.z - places[0].o.z) * places[0].ox) || 1;
  sheet(rings);
  for (const [f, q, dir] of [[places[0], qs[0], -sign], [places[count], qs[count], sign]].filter((_, i) => free[i]))
    sheet(Array.from({ length: 7 }, (_, i) => ring(f, 0, (i * Math.PI) / 6, dir, 0, q + i * 0.05)));
  const MID = 0.685;
  places.forEach((f, j) => {
    for (const [w, v0, v1] of [[0.1, 0.18, 0.188], [0.007, 0.188, 0.322], [0.1, 0.322, 0.33]]) posts.box(f, -w / 2, w / 2, -0.9, 0.87, v0, v1);
    blocks.box(f, -0.075, 0.075, 0.51, 0.87, BACK, 0.18);
    const bolt = (s, y, v) => bolts.bolt(f, s, y, v, 0.017, 0.011);
    bolt(0, MID, BACK - 0.005);
    // Lap joint at every second post: a second sheet thickness over 320 mm and eight splice bolts.
    if (j % 2 === 0 && j && j < count) {
      sheet([ring(f, -0.16, 0, 1, 0.005, qs[j] - 0.16), ring(f, 0.16, 0, 1, 0.005, qs[j] + 0.16)], false);
      const n = W_PROFILE.length;
      for (const s of [-0.108, 0.108]) for (const k of [2, 6, n - 7, n - 3]) bolt(s, W_PROFILE[k][1], BACK - W_PROFILE[k][0] - 0.004);
    }
  });
  for (const [part, mat, name] of [[rail, m.guardrail, 'W-beam rail'], [posts, m.guardrail, 'W-beam post'], [blocks, m.dark, 'W-beam block'], [bolts, m.railing, 'W-beam bolt']]) {
    const mesh = new T.Mesh(part.geometry(), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    named(group, mesh, name);
  }
  if (road) {
    group.position.set(road.x, 0, road.z);
    group.rotation.y = road.yaw;
  }
  group.updateMatrixWorld(true);
  for (const mesh of [...group.children]) {
    mesh.applyMatrix4(group.matrix);
    parent.add(mesh);
  }
}

// Type 311A (« 311 A+B »): a steel tube rail on short posts anchored in the top of a Type 311 concrete barrier.
export function barrierRail(parent, m, c, a, b, edge, side, base, run = {}) {
  const r = RAIL_311A,
    u = edge - side * barrierTopCentre('311A'),
    top = base + barrierHeight('311A'),
    railTop = top + r.rise,
    t = 0.008;
  for (const section of [
    rect(u - r.width / 2, u + r.width / 2, railTop, railTop - t),
    rect(u - r.width / 2, u + r.width / 2, railTop - r.depth + t, railTop - r.depth),
    rect(u - r.width / 2, u - r.width / 2 + t, railTop - t, railTop - r.depth + t),
    rect(u + r.width / 2 - t, u + r.width / 2, railTop - t, railTop - r.depth + t),
  ])
    named(parent, sweep(c, a, b, section, m.railing), 'Barrier rail');
  for (const q of postStations(a + 0.3, b - 0.3, r.spacing, run)) {
    const s = supportStation(c, q, u),
      p = frame(c, s, u),
      y = profile(c, s) + crossAt(c, u),
      angle = -Math.atan2(p.tz, p.tx),
      postHeight = r.rise - r.depth;
    box(parent, m.railing, p.x, y + top + postHeight / 2, p.z, r.post, postHeight, 0.1, angle).name = 'Barrier rail post';
    box(parent, m.dark, p.x, y + top + 0.012, p.z, 0.3, 0.025, 0.24, angle).name = 'Barrier rail base plate';
  }
}

// Architectural railing « Samuel-De Champlain » (SDC): 2.4 m high, leaning outwards (12°), flat-bar posts at
// 3 m, a 200 mm round top rail, a 100 mm handrail at 1.1 m and a bottom rail, fine vertical balusters between
// them; white-grey paint. base: level of the anchor (curb or sidewalk top) above the road surface.
export const SDC = { height: 2.4, lean: Math.tan((12 * Math.PI) / 180), spacing: 3, balusters: 17, handrail: 1.1 };
export function architecturalRailing(parent, m, c, a, b, edge, side, base, run = {}) {
  const u0 = edge - side * 0.2,
    at = h => u0 + side * h * SDC.lean,
    mat = m.sdc ?? m.railing,
    surface = (_, q) => profile(c, q) + base;
  for (const [h, r] of [
    [SDC.height - 0.1, 0.1],
    [SDC.handrail, 0.05],
    [0.14, 0.04],
  ])
    named(parent, sweep(c, a, b, tube(at(h), h, r), mat, surface, undefined, u0), 'Railing rail');
  // Handrail on the inner face for cyclists and pedestrians.
  named(parent, sweep(c, a, b, tube(at(SDC.handrail) - side * 0.09, SDC.handrail, 0.03), mat, surface, undefined, u0), 'Railing rail');
  const point = (q, h) => {
    const uu = at(h),
      s = supportStation(c, q, uu),
      f = frame(c, s, uu);
    return [f.x, profile(c, s) + crossAt(c, u0) + base + h, f.z];
  };
  const posts = postStations(a, b, SDC.spacing, run);
  for (const q of posts) {
    const f = frame(c, supportStation(c, q, u0), u0);
    strut(parent, mat, point(q, 0), point(q, SDC.height - 0.1), [f.tx, f.tz], 0.035, 0.2).name = 'Railing post';
    box(parent, m.dark, ...point(q, 0.015), 0.28, 0.03, 0.28, -Math.atan2(f.tz, f.tx)).name = 'Railing base plate';
  }
  // Include the neighbouring grid posts when this mesh covers only part of a bay (span joints).
  const origin = run.origin ?? a;
  if (!(run.capStart ?? true)) posts.unshift(origin + Math.floor((a - origin) / SDC.spacing) * SDC.spacing);
  if (!(run.capEnd ?? true)) posts.push(origin + Math.ceil((b - origin) / SDC.spacing) * SDC.spacing);
  for (let i = 1; i < posts.length; i++)
    for (let j = 1; j <= SDC.balusters; j++) {
      const q = posts[i - 1] + (posts[i] - posts[i - 1]) * j / (SDC.balusters + 1);
      if (q < a || q >= b || posts[i] - posts[i - 1] < 1e-6) continue;
      const f = frame(c, supportStation(c, q, u0), u0),
        bar = strut(parent, mat, point(q, 0.14), point(q, SDC.height - 0.18), [f.tx, f.tz], 0.012, 0.012);
      bar.name = 'SDC baluster';
    }
}
