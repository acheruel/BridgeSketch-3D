// BridgeSketch 3D · 0.10.0: the country around the site. The model used to stop on the cut edge of its slab; a coarse ring
// of ground now carries on from that edge, with the river, the crossing roads and the approach roads, distant woods and low
// hills, and fades into the sky. It is a backdrop, not a part of the model: no shadows, no export, left out of the plan and
// elevation views and of every measurement, and it costs six draw calls.
// horizonData() runs with the terrain (terrain.mjs) and is kept with it, so an edit that keeps the terrain keeps the ring.
import * as T from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { crossAt, frame, profile, roadLayout, totalLength } from './geometry.mjs';

const RINGS = [-2, 0, 4, 10, 20, 36, 60, 95, 150, 230, 340, 500, 740, 1080, 1550, 2200],
  FAR = RINGS.at(-1),
  REACH = 900; // roads and river carry on for this distance
const { clamp, smoothstep, lerp } = T.MathUtils,
  hash = (a, b) => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  },
  noise = (x, z) => {
    const i = Math.floor(x),
      j = Math.floor(z),
      f = x - i,
      g = z - j,
      u = f * f * (3 - 2 * f),
      v = g * g * (3 - 2 * g);
    return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
  };
const geometry = (attributes, index) => {
  const g = new T.BufferGeometry();
  for (const [name, [array, size]] of Object.entries(attributes)) g.setAttribute(name, new T.Float32BufferAttribute(array, size));
  if (index) g.setIndex(index);
  return g;
};

// corners: the site outline in order [[x, z] × 4]; ground(x, z): the height function of the site; crossings: river, road and
// railway of the procedural site (crossing() of terrain.mjs); bridges: [{ c, to }], every bridge of the site with the map from its own frame to this one; their roads carry on.
// surround: true when ground() is only known inside the site (imported terrain).
// 0.11.0: c.surroundings: 'none' (null: the model stops at the edge of its site), 'ground' (ground, river and roads only, the
// default) or 'landscape' (woods and hills too).
export function horizonData(c, { corners, ground, crossings = [], bridges = [], wiggle = () => 0, surround = false }) {
  if (c.surroundings === 'none') return null;
  const landscape = c.surroundings === 'landscape';
  const centre = corners.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]),
    edge = [];
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % 4],
      n = Math.max(2, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3));
    for (let k = 0; k < n; k++) edge.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]);
  });
  const inward = p => [lerp(p[0], centre[0], 0.002), lerp(p[1], centre[1], 0.002)],
    levels = edge.map(p => {
      const y = ground(...inward(p));
      return Number.isFinite(y) ? y : NaN;
    }),
    known = levels.filter(Number.isFinite).sort((a, b) => a - b),
    middle = known.length ? known[known.length >> 1] : 0;
  // Distance outside the outline, measured along the ray from the centre.
  const outside = (x, z) => {
    const dx = x - centre[0],
      dz = z - centre[1],
      r = Math.hypot(dx, dz) || 1;
    let t = Infinity;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i],
        [bx, bz] = corners[(i + 1) % 4],
        ex = bx - ax,
        ez = bz - az,
        den = (dx / r) * ez - (dz / r) * ex;
      if (Math.abs(den) < 1e-9) continue;
      const s = ((ax - centre[0]) * ez - (az - centre[1]) * ex) / den,
        k = ((ax - centre[0]) * (dz / r) - (az - centre[1]) * (dx / r)) / den;
      if (s > 0 && k >= -1e-6 && k <= 1 + 1e-6) t = Math.min(t, s);
    }
    return r - t;
  };
  // The approach roads leave the site straight on, and come down to the ground at 3 %.
  const exits = [];
  for (const { c: b, to = (x, z) => [x, z] } of bridges)
    for (const dir of [-1, 1]) {
      const at = s => {
          const f = frame(b, s);
          return to(f.x, f.z);
        },
        L = totalLength(b);
      let s = dir < 0 ? -b.approach : L + b.approach;
      for (let k = 0; k < 600 && outside(...at(s)) < -0.2; k++) s += dir * 1;
      const [x, z] = at(s),
        [x1, z1] = at(s + dir),
        l = Math.hypot(x1 - x, z1 - z) || 1,
        dx = (x1 - x) / l,
        dz = (z1 - z) / l,
        // u > 0 is the right of increasing stations (frame()): the same side for both ends of the bridge
        f = frame(b, s),
        [nx, nz] = to(f.x + f.nx, f.z + f.nz);
      exits.push({ c: b, x, z, dx, dz, nx: nx - x, nz: nz - z, y: profile(b, s) - 0.02 });
    }
  // 0 on the corridor of a road or river, 1 away from it: no hill nor wood there. Corridors close towards the hills.
  const open = (x, z, d, margin) => {
    let k = 1;
    for (const o of crossings) {
      const across = Math.abs((x - o.x) * o.nx + (z - o.z) * o.nz);
      k = Math.min(k, smoothstep(across, o.width / 2 + margin * 0.3, o.width / 2 + margin * 1.6));
    }
    for (const o of exits) {
      if ((x - o.x) * o.dx + (z - o.z) * o.dz < -5) continue;
      k = Math.min(k, smoothstep(Math.abs((x - o.x) * o.dz - (z - o.z) * o.dx), o.c.width / 2 + margin * 0.5, o.c.width / 2 + margin * 2));
    }
    return Math.max(k, smoothstep(d, REACH * 0.75, REACH * 1.2));
  };
  const hills = (x, z, d) => {
    if (!landscape) return 0;
    const n = 0.6 * noise(x / 620 + c.seed, z / 620) + 0.3 * noise(x / 260, z / 260 + c.seed) + 0.1 * noise(x / 90, z / 90);
    return smoothstep(d, 60, 1700) * (6 + 120 * smoothstep(n, 0.25, 0.85)) * lerp(0.25, 1, smoothstep(d, 200, 1100));
  };
  const height = (x, z, d, level) => {
    let y;
    if (surround) y = lerp(Number.isFinite(level) ? level : middle, middle, smoothstep(d, 0, 260));
    else {
      y = ground(x, z);
      if (!Number.isFinite(y)) y = level;
      // the wide-terrain option puts the ground at road level: it settles to the level of the edge
      if (Math.abs(y - level) > 12) y = level;
    }
    return y + hills(x, z, d) * open(x, z, d, 45);
  };

  // The ring is too coarse for the edge of the water, which it cut in steps: under the river it stays below the water, and
  // two ribbons of the same grass (see River) draw the banks.
  const rivers = crossings.filter(o => o.type === 'water'),
    BANK = d => 9 + d * 0.1,
    sunk = (x, z, d, y) => {
      for (const o of rivers) {
        const along = (x - o.x) * o.dx + (z - o.z) * o.dz,
          off = Math.abs((x - o.x) * o.nx + (z - o.z) * o.nz - wiggle(along, c)) - o.width / 2;
        if (off < BANK(d)) y = Math.min(y, o.elevation - 0.6);
      }
      return y;
    };
  // Ring of ground.
  const pos = [],
    index = [],
    n = edge.length;
  RINGS.forEach((d, j) =>
    edge.forEach((p, i) => {
      const dx = p[0] - centre[0],
        dz = p[1] - centre[1],
        r = Math.hypot(dx, dz),
        x = p[0] + (dx / r) * d,
        z = p[1] + (dz / r) * d;
      // starts under the site, so that no gap shows along the edge
      const y = d < 0 ? ground(x, z) - 0.35 : sunk(x, z, d, height(x, z, d, levels[i]) + (d === 0 ? 0.03 : 0));
      pos.push(x, Number.isFinite(y) ? y : (Number.isFinite(levels[i]) ? levels[i] : middle) - 0.35, z);
      if (j) {
        const a = (j - 1) * n + i,
          b = (j - 1) * n + ((i + 1) % n);
        index.push(a, b, a + n, b, b + n, a + n);
      }
    }),
  );
  const groundAt = (x, z) => height(x, z, Math.max(0, outside(x, z)), middle);

  // Roads and railways: strips of colour along the axis, fading out at the end. strips: [u0, u1, colour, lift].
  const paved = { pos: [], colour: [], index: [] },
    banks = { pos: [], index: [] },
    tone = Object.fromEntries(Object.entries({ asphalt: '#2c3134', white: '#c9c6b8', yellow: '#c39b45', gravel: '#8b8472', ballast: '#7f7a70', rail: '#4d4a47' }).map(([k, v]) => [k, new T.Color(v)]));
  const strip = (out, points, u0, u1, colour, at) => {
    points.forEach((p, k) => {
      const first = out.pos.length / 3;
      for (const u of [u0, u1]) {
        out.pos.push(...at(p, u));
        out.colour?.push(colour.r, colour.g, colour.b, 1 - smoothstep(p.d, REACH * 0.45, REACH));
      }
      if (k) out.index.push(first - 2, first, first - 1, first - 1, first, first + 1);
    });
  };
  const steps = [0, 6, 14, 26, 42, 64, 92, 130, 180, 240, 320, 420, 540, 700, REACH];
  for (const o of crossings) {
    if (o.type !== 'road' && o.type !== 'rail') continue;
    for (const dir of [-1, 1]) {
      const from = o.halfLength ?? 0,
        points = steps.map(s => {
          const t = dir * (from - 0.3 + s),
            x = o.x + o.dx * t,
            z = o.z + o.dz * t,
            d = Math.max(0, outside(x, z));
          return { x, z, d: s, y: Math.max(o.elevation, lerp(o.elevation, groundAt(x, z) + 0.15, smoothstep(d, 60, 300))) };
        }),
        w = o.width / 2,
        at = lift => (p, u) => [p.x + o.nx * u, p.y - 0.02 * Math.abs(u) + lift, p.z + o.nz * u];
      const list =
        o.type === 'road'
          ? [[-w - 1, -w, tone.gravel, -0.04], [-w, w, tone.asphalt, -0.02], [w, w + 1, tone.gravel, -0.04], [-w + 0.25, -w + 0.4, tone.white, 0.03], [w - 0.4, w - 0.25, tone.white, 0.03], [-0.08, 0.08, tone.yellow, 0.05]]
          : [[-w, w, tone.ballast, -0.05], [-0.77, -0.68, tone.rail, 0.2], [0.68, 0.77, tone.rail, 0.2]];
      for (const [a, b, col, lift] of list) strip(paved, points, a, b, col, at(lift));
    }
  }
  for (const o of exits) {
    const points = steps.map(s => {
      const x = o.x + o.dx * s,
        z = o.z + o.dz * s,
        g = groundAt(x, z);
      return { x, z, d: s, g, y: s ? Math.max(o.y - 0.03 * s, g + 0.35) : o.y };
    });
    const b = o.c;
    const w = b.width / 2,
      layout = roadLayout(b),
      at = lift => (p, u) => [p.x + o.nx * u, p.y + crossAt(b, u) * (1 - smoothstep(p.d, 0, 60)) + lift, p.z + o.nz * u],
      left = layout.laneCenters.length ? layout.laneCenters[0] - b.laneWidth / 2 : -w + 0.5,
      right = layout.laneCenters.length ? layout.laneCenters.at(-1) + b.laneWidth / 2 : w - 0.5;
    for (const [u0, u1, col, lift] of [
      [-w, w, tone.asphalt, -0.03],
      [left - 0.08, left + 0.08, tone.white, 0.03],
      [right - 0.08, right + 0.08, tone.white, 0.03],
      ...(b.laneCount > 1 && !b.laneDirections && b.medianType === 'none' ? [[(left + right) / 2 - 0.08, (left + right) / 2 + 0.08, tone.yellow, 0.03]] : []),
    ])
      strip(paved, points, u0, u1, col, at(lift));
    // 2H:1V sides down to the ground
    for (const side of [-1, 1]) {
      const foot = (p, u) => {
        if (u === 0) return [p.x + o.nx * side * w, p.y + crossAt(b, side * w) * (1 - smoothstep(p.d, 0, 60)) - 0.05, p.z + o.nz * side * w];
        const run = Math.max(1.5, 2 * (p.y - p.g) + 1);
        return [p.x + o.nx * side * (w + run), p.y - run / 2 - 0.2, p.z + o.nz * side * (w + run)];
      };
      strip(banks, points, side > 0 ? 0 : 1, side > 0 ? 1 : 0, null, foot);
    }
  }
  // Every face looks up, whichever way its strip was drawn.
  const up = g => {
    const p = g.attributes.position,
      ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) {
      const [a, b, d] = [ix[k], ix[k + 1], ix[k + 2]];
      if ((p.getZ(b) - p.getZ(a)) * (p.getX(d) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(d) - p.getZ(a)) < 0) [ix[k + 1], ix[k + 2]] = [d, b];
    }
    g.computeVertexNormals();
    return g;
  };
  // River.
  const water = { pos: [], uv: [], shore: [], depth: [], flow: [], index: [] };
  for (const o of crossings) {
    if (o.type !== 'water') continue;
    const across = [-1.15, -0.95, -0.8, 0, 0.8, 0.95, 1.15],
      edgeAt = dir => {
        for (let t = 0; ; t += 4) if (outside(o.x + o.dx * dir * t, o.z + o.dz * dir * t) > -(o.width / 2 + 10) || t > 5000) return t;
      };
    for (const dir of [-1, 1]) {
      const from = edgeAt(dir);
      for (let k = 0, t = from; t < from + FAR; k++, t += k < 40 ? 6 : k < 90 ? 14 : 40) {
        const along = dir * t,
          first = water.pos.length / 3;
        for (const s of across) {
          const u = s * (o.width / 2) + wiggle(along, c),
            x = o.x + o.dx * along + o.nx * u,
            z = o.z + o.dz * along + o.nz * u;
          // just under the river of the site, which it overlaps near the edge
          water.pos.push(x, o.elevation - 0.03, z);
          water.uv.push(along, u);
          water.shore.push(s);
          water.depth.push(clamp((1.02 - Math.abs(s)) * 6, 0, 0.65));
          water.flow.push(o.dx, o.dz);
        }
        if (k)
          for (let i = 0; i < across.length - 1; i++) {
            const a = first - across.length + i,
              b = first + i;
            water.index.push(a, a + 1, b, a + 1, b + 1, b);
          }
        // Banks: from under the water to the ground beyond the sunken part of the ring.
        for (const side of [-1, 1]) {
          const base = banks.pos.length / 3,
            far = BANK(Math.max(0, t - from));
          [-3, 0, 2.5, 6, far + 6, far * 1.7 + 14].forEach((out, i, all) => {
            const u = side * (o.width / 2 + out) + wiggle(along, c),
              x = o.x + o.dx * along + o.nx * u,
              z = o.z + o.dz * along + o.nz * u,
              y = groundAt(x, z);
            banks.pos.push(x, i === 0 ? o.elevation - 0.8 : i === 1 ? o.elevation - 0.1 : i === all.length - 1 ? y - 0.3 : Math.max(y, o.elevation + 0.15) + 0.06, z);
            if (k && i) {
              const last = base - 2 * all.length;
              banks.index.push(last + i - 1, last + i, base + i - 1, last + i, base + i, base + i - 1);
            }
          });
        }
      }
    }
  }
  // Woods: clumps where the noise is high, denser with distance; none near the roads and the river.
  const trees = [],
    total = landscape ? Math.round(1900 * clamp(c.forestDensity ?? 1, 0, 2)) : 0;
  for (let i = 0, k = 0; i < total * 9 && trees.length < total; i++) {
    const a = hash(i, c.seed + 0.7) * Math.PI * 2,
      r = 24 + 850 * hash(i + 0.31, c.seed + 3.1) ** 1.5,
      // start from the edge in that direction
      p = edge[Math.floor((a / (2 * Math.PI)) * edge.length) % edge.length],
      dx = p[0] - centre[0],
      dz = p[1] - centre[1],
      l = Math.hypot(dx, dz),
      x = p[0] + (dx / l) * r + (hash(i, 9.1) - 0.5) * 24,
      z = p[1] + (dz / l) * r + (hash(i, 4.3) - 0.5) * 24,
      d = outside(x, z);
    if (d < 20 || noise(x / 85 + 5, z / 85 + c.seed) < 0.58 - 0.1 * smoothstep(d, 100, 600) || open(x, z, d, 14) < 0.95) continue;
    trees.push({ x, z, y: groundAt(x, z), s: (2.1 + 1.5 * hash(k, 2.2)) * (1 + 1.3 * smoothstep(d, 100, 700)), h: hash(k, 5.5), t: hash(k++, 7.7) });
  }
  return {
    centre,
    radius: Math.max(...corners.map(p => Math.hypot(p[0] - centre[0], p[1] - centre[1]))),
    level: middle,
    season: c.terrainMode,
    imported: surround,
    trees,
    land: up(geometry({ position: [pos, 3], uv: [pos.flatMap((v, k) => (k % 3 === 0 ? [v / 4, pos[k + 2] / 4] : [])), 2] }, index)),
    paved: paved.pos.length ? up(geometry({ position: [paved.pos, 3], color: [paved.colour, 4] }, paved.index)) : null,
    banks: banks.pos.length ? up(geometry({ position: [banks.pos, 3], uv: [banks.pos.flatMap((v, k) => (k % 3 === 0 ? [v / 4, banks.pos[k + 2] / 4] : [])), 2] }, banks.index)) : null,
    water: water.pos.length
      ? up(geometry({ position: [water.pos, 3], normal: [water.pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3], uv: [water.uv, 2], shore: [water.shore, 1], waterDepth: [water.depth, 1], flowDirection: [water.flow, 2] }, water.index))
      : null,
  };
}

// The backdrop in the scene. set(terrain): `terrain` is the object of the model that carries userData.horizon, or hides.
export function createHorizon(scene, m) {
  const haze = { site: { value: new T.Vector4(0, 0, 0, 100) } },
    root = new T.Group();
  root.name = 'Horizon';
  root.visible = false;
  root.matrixAutoUpdate = false;
  scene.add(root);
  // Haze: transparent with the distance beyond the site, so the ground takes the colour of the sky behind it whatever the
  // hour and the weather.
  const hazed = (material, source) => {
    const before = source?.onBeforeCompile,
      key = 'bridgesketch-horizon-0100-' + (source ? source.uuid : material.type);
    material.transparent = true;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before?.call(source, shader, renderer);
      shader.uniforms.hazeSite = haze.site;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHazeWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvHazeWorld=(modelMatrix*q).xyz;}');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHazeWorld;uniform vec4 hazeSite;')
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
{
  float beyond=max(0.,distance(vHazeWorld,cameraPosition)-.85*distance(hazeSite.xyz,cameraPosition));
  float out_=max(0.,distance(vHazeWorld.xz,hazeSite.xz)-hazeSite.w);
  gl_FragColor.a*=exp(-pow(beyond/1150.,1.25))*(1.-smoothstep(1100.,2100.,out_));
}`,
        );
    };
    return material;
  };
  // Leaf masses from a 3D noise: light and dark tufts, and holes along the outline.
  function foliage(shader) {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
float leafHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float leafNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(leafHash(i),leafHash(i+vec3(1,0,0)),f.x),mix(leafHash(i+vec3(0,1,0)),leafHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(leafHash(i+vec3(0,0,1)),leafHash(i+vec3(1,0,1)),f.x),mix(leafHash(i+vec3(0,1,1)),leafHash(i+vec3(1,1,1)),f.x),f.y),f.z);}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float leaves=leafNoise(vHazeWorld*1.4)*.6+leafNoise(vHazeWorld*3.7)*.4;
if(leaves<.62-1.5*abs(dot(normalize(vNormal),normalize(vViewPosition))))discard;
diffuseColor.rgb*=.45+1.1*leaves;`,
      );
  }
  const share = source => {
    const copy = source.clone();
    copy.userData = {};
    copy.bumpMap = null; // the relief of the grass is not seen this far
    return hazed(copy, source);
  };
  // The river fades with the land around it; it stopped on a straight line. Same uniforms as the river of the site.
  const water = hazed(new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.06 }), m.water);
  const land = { grass: share(m.grass), snow: share(m.snow) },
    paved = hazed(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })),
    wood = hazed(new T.MeshLambertMaterial({ color: '#ffffff' }), { uuid: 'wood', onBeforeCompile: foliage });
  // Round crown of three lobes. Smooth normals, and the shader breaks the outline and the surface into foliage.
  const lobes = [[0, 1.15, 0, 1], [0.55, 0.75, 0.25, 0.72], [-0.5, 0.8, -0.3, 0.75]].flatMap(([x, y, z, s]) => {
      const g = new T.IcosahedronGeometry(1, s === 1 ? 1 : 0),
        p = g.attributes.position;
      g.deleteAttribute('uv');
      for (let i = 0; i < p.count; i++) g.attributes.normal.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i));
      return g.scale(s, s * 1.05, s).translate(x, y, z);
    }),
    crown = mergeGeometries(lobes);
  lobes.forEach(g => g.dispose());
  const cone = new T.ConeGeometry(0.6, 3, 7, 2, true).translate(0, 1.5, 0),
    dummy = new T.Object3D(),
    tint = new T.Color(),
    palettes = {
      grass: ['#33482a', '#3d5430', '#2c3f27', '#475c35', '#39502f'],
      fall: ['#7d3420', '#94602a', '#a8812f', '#5b5a30', '#6b2a20', '#48522d'],
      snow: ['#6d6a66', '#7b7773', '#5f5e5c'],
    };
  let current = null,
    parts = [];
  const add = (mesh, order) => {
    mesh.renderOrder = order;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    root.add(mesh);
    parts.push(mesh);
  };
  const plant = (list, shape, colours, order) => {
    if (!list.length) return;
    const mesh = new T.InstancedMesh(shape, wood, list.length);
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.4, t.z);
      dummy.rotation.y = t.h * 6.28;
      dummy.scale.set(t.s * (0.85 + 0.3 * t.t), t.s * (0.9 + 0.35 * t.h), t.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.set(colours[Math.floor(t.t * colours.length)]).multiplyScalar(0.8 + 0.4 * t.h));
    });
    add(mesh, order);
  };
  return {
    root,
    // River of the backdrop: left out of the mirrored pass, like the river of the site.
    get waters() {
      return parts.filter(o => o.material === water);
    },
    set(terrain) {
      water.roughness = m.water.roughness;
      const data = terrain?.userData.horizon ?? null;
      if (data) {
        terrain.updateWorldMatrix(true, false);
        root.matrix.copy(terrain.matrixWorld);
        root.matrixWorldNeedsUpdate = true;
        haze.site.value.set(data.centre[0], data.level, data.centre[1], data.radius);
        const v = new T.Vector3(data.centre[0], data.level, data.centre[1]).applyMatrix4(terrain.matrixWorld);
        haze.site.value.set(v.x, v.y, v.z, data.radius);
      }
      if (data === current) return;
      for (const mesh of parts) {
        mesh.removeFromParent();
        if (mesh.isInstancedMesh) mesh.dispose();
        else mesh.geometry.dispose();
      }
      parts = [];
      current = data;
      if (!data) return;
      const snow = data.season === 'snow',
        turf = snow ? land.snow : land.grass;
      add(new T.Mesh(data.land, turf), -30);
      if (data.banks) add(new T.Mesh(data.banks, turf), -29);
      if (data.paved) add(new T.Mesh(data.paved, paved), -28);
      if (data.water) add(new T.Mesh(data.water, water), -27);
      const colours = palettes[data.season] ?? palettes.grass,
        firs = data.trees.filter(t => t.t < (snow ? 0.6 : 0.24));
      plant(data.trees.filter(t => t.t >= (snow ? 0.6 : 0.24)), crown, colours, -27);
      plant(firs, cone, snow ? ['#56635a', '#6b776e', '#49554d'] : ['#2b3d2a', '#263627', '#30452e'], -27);
    },
    show(on) {
      root.visible = !!on && !!current;
    },
  };
}
