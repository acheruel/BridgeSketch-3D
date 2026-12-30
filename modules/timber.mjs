// BridgeSketch 3D · 0.10.0: sawn timber. Planks of a steel-timber deck (platelage de madriers), timber curbs
// and timber railings. Every piece is a real board with its own
// place in the timber atlas (8 boards of 250 mm × 4 m) and its own tint; pieces are merged into one mesh per member.
import * as T from 'three';
import { crossAt, frame, plankDepth, profile, stations, supportStation } from './geometry.mjs';

const ROWS = 8;
// Repeatable pseudo-random numbers from a board's position: the same deck at every rebuild.
const hash = (a, b = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + 0.37) * 43758.5453;
  return v - Math.floor(v);
};

// Collects boards; mesh(name) hands them over as one mesh.
export function boards(mat) {
  const position = [],
    normal = [],
    uv = [],
    color = [];
  const face = (a, b, c, d, inside, uvs, tint) => {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(...n) || 1,
      out = n[0] * (a[0] - inside[0]) + n[1] * (a[1] - inside[1]) + n[2] * (a[2] - inside[2]) >= 0;
    n = n.map(v => (out ? v : -v) / l);
    const p = [a, b, c, d];
    for (const k of out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      position.push(...p[k]);
      normal.push(...n);
      uv.push(...uvs[k]);
      color.push(...tint);
    }
  };
  return {
    // p, q: the four corners of both ends, in the same order; long faces run from p to q.
    add(p, q, seed) {
      const inside = [0, 1, 2].map(k => (p[0][k] + p[1][k] + p[2][k] + p[3][k] + q[0][k] + q[1][k] + q[2][k] + q[3][k]) / 8),
        length = Math.hypot(q[0][0] - p[0][0], q[0][1] - p[0][1], q[0][2] - p[0][2]),
        x0 = hash(seed, 3),
        x1 = x0 + length / 4,
        row = Math.floor(hash(seed, 7) * ROWS),
        shade = 0.8 + 0.3 * hash(seed, 11),
        warm = (hash(seed, 13) - 0.5) * 0.08,
        tint = [shade * (1 + warm), shade, shade * (1 - warm)];
      for (let k = 0; k < 4; k++) {
        const l = (k + 1) % 4,
          size = Math.hypot(p[l][0] - p[k][0], p[l][1] - p[k][1], p[l][2] - p[k][2]),
          v0 = (((row + k * 3) % ROWS) + 0.02) / ROWS,
          v1 = v0 + (Math.min(1, size / 0.25) * 0.96) / ROWS;
        face(p[k], p[l], q[l], q[k], inside, [[x0, v0], [x0, v1], [x1, v1], [x1, v0]], tint);
      }
      // End grain: darker, on a short piece of the atlas.
      const end = tint.map(v => v * 0.62),
        v0 = (row + 0.1) / ROWS,
        v1 = (row + 0.9) / ROWS;
      for (const r of [p, q]) face(r[0], r[1], r[2], r[3], inside, [[x0, v0], [x0 + 0.02, v0], [x0 + 0.02, v1], [x0, v1]], end);
    },
    mesh(name) {
      if (!position.length) return null;
      const g = new T.BufferGeometry();
      for (const [key, list, size] of [
        ['position', position, 3],
        ['normal', normal, 3],
        ['uv', uv, 2],
        ['color', color, 3],
      ])
        g.setAttribute(key, new T.Float32BufferAttribute(list, size));
      const mesh = new T.Mesh(g, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = name;
      return mesh;
    },
  };
}

// Corners of a section [u0, u1] × [y0, y1] at a station; y from the road surface.
const ring = (c, station, u0, u1, y0, y1) =>
  [
    [u0, y0],
    [u1, y0],
    [u1, y1],
    [u0, y1],
  ].map(([u, y]) => {
    const s = supportStation(c, station, u),
      f = frame(c, s, u);
    return [f.x, profile(c, s) + crossAt(c, u) + (typeof y === 'function' ? y(s, u) : y), f.z];
  });

// Boards laid along the bridge from a to b, about `length` long, end to end with a 5 mm joint.
function along(set, c, a, b, length, section, seed, offset = 0) {
  const cuts = [a];
  for (let s = a + length * (offset || 1); s < b - 0.5; s += length) cuts.push(s);
  cuts.push(b);
  for (let k = 0; k < cuts.length - 1; k++)
    set.add(ring(c, cuts[k] + 0.0025, ...section), ring(c, cuts[k + 1] - 0.0025, ...section), seed + k * 1.618);
}

// Deck of one span: transverse planks laid straight on the girders. 0.11.0: every plank is parallel to the others and
// square to the road, whatever the skew of the supports: the first and the last ones are sawn along the end lines. No more
// running strips along the road, no more nailing strips on the girders. A truss keeps joists across its floor beams.
export function addTimberDeck(c, m, deck, haunches, i, truss) {
  const half = c.width / 2,
    ss = stations(c),
    L = ss.at(-1),
    thick = plankDepth(c),
    pitch = thick > 0.12 ? 0.25 : 0.2,
    planks = boards(m.timber),
    // Stations of the end lines of the deck at u: they move with u on skewed supports.
    from = u => supportStation(c, 0, u),
    to = u => supportStation(c, L, u),
    first = Math.min(from(-half), from(half)),
    last = Math.max(to(-half), to(half)),
    n = Math.max(1, Math.round((last - first) / pitch)),
    step = (last - first) / n,
    // Planks of 6 m at most: two or three pieces across a wide deck, joints staggered over the girders.
    pieces = Math.max(1, Math.ceil(c.width / 6.1));
  // Part of [u0, u1] where station s lies on the deck: [near, far], or null. Both end lines are monotonic in u.
  const on = (s, u0, u1) => {
    let range = [u0, u1];
    for (const inside of [u => s - from(u), u => to(u) - s]) {
      const [a, b] = range,
        [fa, fb] = [inside(a), inside(b)];
      if (fa >= -1e-6 && fb >= -1e-6) continue;
      if (fa < 0 && fb < 0) return null;
      let [low, high] = fa < 0 ? [a, b] : [b, a]; // low is off the deck
      for (let k = 0; k < 24; k++) {
        const mid = (low + high) / 2;
        if (inside(mid) < 0) low = mid;
        else high = mid;
      }
      range = fa < 0 ? [high, b] : [a, high];
    }
    return range;
  };
  for (let k = 0; k < n; k++) {
    const middle = first + (k + 0.5) * step;
    // The planks run over the joints of the girders; each one is counted with the span it lies in.
    if ((middle < ss[i] && i > 0) || (middle >= ss[i + 1] && i < c.spans.length - 1)) continue;
    const s0 = first + k * step + 0.004,
      s1 = first + (k + 1) * step - 0.004,
      seed = k + 1009,
      lift = (hash(seed, 5) - 0.5) * 0.006,
      cuts = [-half];
    for (let j = 1; j < pieces; j++) cuts.push(-half + (c.width * j) / pieces + (k % 2 ? 0.6 : -0.6));
    cuts.push(half);
    for (let j = 0; j < pieces; j++) {
      const u0 = cuts[j] + (j ? 0.003 : (hash(seed, 17) - 0.5) * 0.03),
        u1 = cuts[j + 1] - (j < pieces - 1 ? 0.003 : (hash(seed, 19) - 0.5) * 0.03),
        a = on(s0, u0, u1),
        b = on(s1, u0, u1);
      if (!a && !b) continue;
      // A plank cut to a point: its missing side shrinks to where the end line meets the end of the plank.
      const tip = (s, other) => {
          const u = Math.abs(other[0] - u0) < 1e-6 ? u0 : u1;
          return [Math.max(from(u), Math.min(to(u), s)), u];
        },
        near = a ? [[s0, a[0]], [s0, a[1]]] : [tip(s0, b), tip(s0, b)],
        far = b ? [[s1, b[0]], [s1, b[1]]] : [tip(s1, a), tip(s1, a)],
        end = e =>
          [
            [near[e], -thick],
            [far[e], -thick],
            [far[e], lift],
            [near[e], lift],
          ].map(([[s, u], y]) => {
            const f = frame(c, s, u);
            return [f.x, profile(c, s) + crossAt(c, u) + y, f.z];
          });
      planks.add(end(0), end(1), seed + j * 0.31);
    }
  }
  const mesh = planks.mesh(`Timber deck planks span ${i + 1}`);
  if (mesh) deck.add(mesh);
  if (!truss) return;
  const joists = boards(m.timber),
    count = Math.max(3, Math.round(c.width / 0.6));
  for (let k = 0; k < count; k++) {
    const u = -half + 0.12 + ((c.width - 0.24) * k) / (count - 1);
    along(joists, c, ss[i], ss[i + 1], 4, [u - 0.06, u + 0.06, -c.asphalt - c.deck, -thick], i * 53 + u * 7);
  }
  haunches.add(joists.mesh(`Timber joists span ${i + 1}`));
}

// Timber curb: a 200 × 220 mm beam on 100 mm blocks (water runs out under it), `u` = its outer face.
export function timberCurb(parent, m, c, a, b, u, side, deckTop) {
  const beams = boards(m.timber),
    v = side > 0 ? [u - 0.2, u] : [u, u + 0.2],
    blocks = Math.max(1, Math.round((b - a) / 1.6));
  along(beams, c, a, b, 4.8, [...v, deckTop + 0.1, deckTop + 0.32], a + side * 3 + 0.7);
  for (let k = 0; k < blocks; k++) {
    const s = a + ((b - a) * (k + 0.5)) / blocks,
      w = Math.min(0.22, (b - a) / 2 - 0.02);
    if (w > 0.03) beams.add(ring(c, s - w, ...v, deckTop, deckTop + 0.1), ring(c, s + w, ...v, deckTop, deckTop + 0.1), k + a);
  }
  const mesh = beams.mesh('Wheel curb');
  if (mesh) parent.add(mesh);
}

// Timber railing, 1.1 m high: 180 mm posts every 2 m, two 50 × 240 mm rails on the road side and a cap board.
export function timberRailing(parent, m, c, a, b, edge, side, posts, deckTop) {
  const set = boards(m.timber),
    // Across the deck, from the outer edge inwards.
    span = (near, far) => (side > 0 ? [edge - far, edge - near] : [edge + near, edge + far]);
  const post = span(0.02, 0.2),
    rail = span(0.2, 0.25),
    cap = span(-0.01, 0.27);
  for (const q of posts) {
    const s0 = Math.max(a, Math.min(b - 0.18, q - 0.09)),
      foot = ring(c, s0, ...post, deckTop, 1.06),
      head = ring(c, s0 + 0.18, ...post, deckTop, 1.06);
    // The grain of a post is vertical: its ends are the foot and the head.
    set.add([foot[0], foot[1], head[1], head[0]], [foot[3], foot[2], head[2], head[3]], q * 0.77 + side);
  }
  along(set, c, a, b, 4, [...rail, 0.36, 0.6], a + side + 0.2, 0.5);
  along(set, c, a, b, 4, [...rail, 0.76, 1], a + side + 5.2);
  along(set, c, a, b, 4, [...cap, 1.06, 1.11], a + side + 9.2, 0.7);
  parent.add(set.mesh('Railing rail'));
}
