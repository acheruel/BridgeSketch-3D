// BridgeSketch 3D · 0.10.0: construction in phases (2 to 4), half a bridge at a time, traffic on the other half.
//
// phasePlan() works out where the new bridge and the existing one are cut; phaseStep() what a step shows; openLanes()
// the traffic that remains. buildWorks() cuts both bridges once, along the alignment, into pieces that the steps only
// show or hide: nothing is built again when the user steps through the works.
import * as T from 'three';
import { alignmentInverse, laneForward, psboxLayout, roadLayout, spacing, totalLength } from './geometry.mjs';
import { phaseLimit } from './options.mjs';
import { applyFinishes, trafficRoll } from './scene.mjs';
import { rect, sweep } from './sections.mjs';
import { laneFill, vehicle } from './traffic.mjs';
import { mergeVehicle, setWheelSpeed, trafficKind } from './vehicles.mjs';

// Offsets are counted from the side built first: f = u when the left side comes first, f = -u otherwise.
// Longitudinal members of a bridge: [{ f, half }] sorted, half = half width that a cut keeps clear of. Null: a slab.
function members(c, sign) {
  const list =
    c.material === 'slab'
      ? []
      : c.material === 'psbox'
        ? (box => box.centres.map(u => ({ f: sign * u, half: box.top })))(psboxLayout(c))
        : Array.from({ length: c.girders }, (_, g) => ({
            f: sign * (-c.width / 2 + c.overhang + g * spacing(c)),
            half: { concrete: 0.6, tbeam: 0.3 }[c.material] ?? (c.material === 'box' ? c.boxTopWidth / 2 + 0.05 : 0.25),
          }));
  return list.length ? list.sort((a, b) => a.f - b.f) : null;
}

// { count, sign, joint, wanted, cuts: centres of the joints, keep: cut of the existing bridge after each demolition,
//   whole: the existing bridge cannot stand on a part of its width }, or null when the bridge cannot be phased.
export function phasePlan(c, existing) {
  const count = Math.min(c.phases?.count ?? 1, phaseLimit(c));
  if (count < 2) return null;
  const sign = c.phases.first === 'right' ? -1 : 1,
    half = c.width / 2,
    list = members(c, sign),
    least = c.material === 'box' || c.material === 'psbox' ? 1 : 2,
    cuts = [];
  let joint = c.phases.joint,
    from = 0;
  for (let i = 1; i < count; i++) {
    const ideal = -half + (c.width * i) / count;
    if (!list) {
      cuts.push(ideal);
      continue;
    }
    // k: number of members built once phase i is over
    let best = null;
    for (let k = from + least; k <= list.length - (count - i) * least; k++) {
      const a = list[k - 1].f + list[k - 1].half,
        b = list[k].f - list[k].half,
        at = (a + b) / 2;
      if (!best || Math.abs(at - ideal) < Math.abs(best.at - ideal)) best = { k, at, gap: b - a };
    }
    from = best.k;
    cuts.push(best.at);
    joint = Math.min(joint, Math.max(0.2, best.gap - 0.1));
  }
  const old = members(existing, sign),
    whole = phaseLimit({ ...existing, width: 100, girders: 100 }) < 2,
    // The existing bridge is cut just past the joint, clear of its own girders.
    keep = cuts.map(at => {
      let e = at + joint / 2;
      for (const g of old ?? []) if (Math.abs(e - g.f) < g.half + 0.05) e = g.f + g.half + 0.05;
      return whole || e > existing.width / 2 - 0.5 ? Infinity : e;
    });
  return { count, sign, joint, wanted: c.phases.joint, cuts, keep, whole };
}

// Steps: 0 = existing bridge; then demolition, girders and slab of each phase; the last one = new bridge.
export const lastStep = plan => 3 * plan.count + 1;
export function phaseStep(plan, step) {
  const last = lastStep(plan);
  if (step <= 0) return { phase: 0, title: 'Existing bridge' };
  if (step >= last) return { phase: plan.count, title: 'New bridge, joints closed' };
  const phase = Math.ceil(step / 3);
  return { phase, title: `Phase ${phase} of ${plan.count} · ${['demolition', 'supports and girders', 'deck slab'][(step - 1) % 3]}` };
}

// Lanes open during a phase (0 = existing bridge as it is): [{ on: 'existing' | 'new', lanes: [{ u, min, max, forward }] }].
const EDGE = 0.6; // temporary barrier and its clearance along an open edge
export function openLanes(c, existing, plan, phase) {
  const strips = [],
    clip = (cfg, on, from, to) => {
      const road = roadLayout(cfg),
        [a, b] = plan.sign > 0 ? [road.roadMin, road.roadMax] : [-road.roadMax, -road.roadMin],
        lo = Math.max(a, from),
        hi = Math.min(b, to),
        width = cfg.trafficMode === 'cyclists' ? 1.6 : 3,
        n = Math.floor((hi - lo) / width + 1e-6),
        lane = Math.min((hi - lo) / Math.max(1, n), Math.max(width, cfg.laneWidth ?? 3.5));
      if (n < 1) return;
      const start = (lo + hi - n * lane) / 2;
      strips.push({ on, lanes: Array.from({ length: n }, (_, i) => [start + i * lane, start + (i + 1) * lane].map(f => plan.sign * f).sort((p, q) => p - q)).map(([min, max]) => ({ min, max, u: (min + max) / 2 })) });
    };
  if (phase === 0) {
    const road = roadLayout(existing);
    return road.laneCenters.length
      ? [{ on: 'existing', lanes: road.laneCenters.map((u, i) => ({ u, min: u - existing.laneWidth / 2, max: u + existing.laneWidth / 2, forward: laneForward(existing, i) })) }]
      : [];
  }
  const edges = [-Infinity, ...plan.cuts, Infinity],
    j = plan.joint / 2;
  for (let k = 0; k < phase - 1; k++) clip(c, 'new', edges[k] + (k ? j + EDGE : 0), edges[k + 1] - j - EDGE);
  if (phase < plan.count && plan.keep[phase - 1] !== Infinity) clip(existing, 'existing', plan.keep[phase - 1] + EDGE, Infinity);
  // Two-way traffic keeps to the right on the lanes that remain, unless every lane goes the same way.
  const all = strips.flatMap(s => s.lanes).sort((a, b) => a.u - b.u),
    oneWay = [...(existing.laneDirections ?? '')].length === existing.laneCount && new Set(existing.laneDirections).size === 1;
  all.forEach((l, i) => (l.forward = oneWay ? existing.laneDirections[0] === 'F' : all.length === 1 || i >= Math.floor(all.length / 2)));
  return strips;
}
export function trafficText(strips) {
  const lanes = strips.flatMap(s => s.lanes),
    ahead = lanes.filter(l => l.forward).length,
    back = lanes.length - ahead;
  if (!lanes.length) return { text: 'No lane open: detour', closed: true };
  if (lanes.length === 1) return { text: '1 lane open, alternating traffic', closed: false };
  return { text: `${lanes.length} lanes open${back && ahead ? ` (${back} + ${ahead})` : ', one way'}`, closed: false };
}

/* ---- cutting the meshes ---- */
// Cuts a geometry (not indexed, coordinates of the bridge) at the ascending values `cuts` of f = sign × u. Returns one
// geometry (or null) per strip; closed solids are closed again at each cut. inverse: (x, z) -> { s, u }.
export function slice(geometry, sign, cuts, inverse, metres = 2) {
  const f = (x, z) => sign * inverse(x, z).u,
    names = Object.keys(geometry.attributes),
    attributes = names.map(n => geometry.attributes[n]),
    sizes = attributes.map(a => a.itemSize),
    offsets = sizes.map((_, i) => sizes.slice(0, i).reduce((n, v) => n + v, 0)),
    width = sizes.reduce((n, v) => n + v, 0),
    P = offsets[names.indexOf('position')],
    N = names.includes('normal') ? offsets[names.indexOf('normal')] : -1,
    UV = names.includes('uv') ? offsets[names.indexOf('uv')] : -1,
    p = geometry.attributes.position,
    count = p.count,
    F = new Float64Array(count),
    strip = new Uint8Array(count),
    whole = Array.from({ length: cuts.length + 1 }, () => []), // runs of vertices left as they are: start, end, start, end…
    extra = Array.from({ length: cuts.length + 1 }, () => []),
    segments = cuts.map(() => new Map());
  for (let i = 0; i < count; i++) {
    const v = (F[i] = f(p.getX(i), p.getZ(i)));
    let k = 0;
    while (k < cuts.length && v >= cuts[k]) k++;
    strip[i] = k;
  }
  const read = i => {
    const v = [];
    for (let a = 0; a < attributes.length; a++) for (let q = 0; q < sizes[a]; q++) v.push(attributes[a].array[i * sizes[a] + q]);
    return { v, f: F[i] };
  };
  // The point of an edge is worked out from the same end whatever the triangle: neighbours share it exactly.
  const before = (a, b) => a.v[P] - b.v[P] || a.v[P + 1] - b.v[P + 1] || a.v[P + 2] - b.v[P + 2];
  const cross = (a, b, at) => {
    if (before(a, b) > 0) [a, b] = [b, a];
    const t = Math.min(1, Math.max(0, (at - a.f) / (b.f - a.f)));
    return { v: a.v.map((x, i) => x + t * (b.v[i] - x)), f: at };
  };
  const key = q => `${Math.round(q.v[P] * 1e4)},${Math.round(q.v[P + 1] * 1e4)},${Math.round(q.v[P + 2] * 1e4)}`;
  const fan = (k, poly) => {
    for (let i = 1; i < poly.length - 1; i++) for (const q of [poly[0], poly[i], poly[i + 1]]) for (const x of q.v) extra[k].push(x);
  };
  for (let i = 0; i < count; i += 3) {
    const lo = Math.min(strip[i], strip[i + 1], strip[i + 2]),
      hi = Math.max(strip[i], strip[i + 1], strip[i + 2]);
    if (lo === hi) {
      const runs = whole[lo];
      if (runs.at(-1) === i) runs[runs.length - 1] = i + 3;
      else runs.push(i, i + 3);
      continue;
    }
    let poly = [read(i), read(i + 1), read(i + 2)];
    for (let k = lo; k < hi; k++) {
      const at = cuts[k],
        left = [],
        right = [];
      let out = null,
        back = null; // where the outline leaves the left part, and where it comes back
      for (let n = 0; n < poly.length; n++) {
        const a = poly[n],
          b = poly[(n + 1) % poly.length],
          inA = a.f < at,
          inB = b.f < at;
        (inA ? left : right).push(a);
        if (inA === inB) continue;
        const q = cross(a, b, at);
        left.push(q);
        right.push(q);
        if (inA) out = q;
        else back = q;
      }
      if (left.length > 2) fan(k, left);
      if (out && back) {
        const [from, to] = [key(back), key(out)]; // the cap of the left part runs the other way round
        if (from !== to) {
          if (!segments[k].has(from)) segments[k].set(from, []);
          segments[k].get(from).push({ from: back, to: out, next: to });
        }
      }
      poly = right;
      if (poly.length < 3) break;
    }
    if (poly.length > 2) fan(hi, poly);
  }
  segments.forEach((map, k) => {
    for (const [start, list] of map)
      while (list.length) {
        const loop = [];
        let at = start;
        for (;;) {
          const next = map.get(at)?.pop();
          if (!next) break;
          loop.push(next.from);
          at = next.next;
          if (at === start) break;
        }
        if (at !== start || loop.length < 3) continue; // an open surface (formliner): nothing to close
        const flat = loop.map(q => new T.Vector2(inverse(q.v[P], q.v[P + 2]).s, q.v[P + 1])),
          faces = T.ShapeUtils.triangulateShape(flat, []);
        for (const face of faces) {
          const [a, b, c] = face.map(n => flat[n]),
            // station × up points to +u: turn the face towards +f on the left part, -f on the right one
            up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0,
            toF = up === sign > 0;
          for (const [part, turned] of [[k, toF], [k + 1, !toF]]) {
            const order = turned ? face : [face[2], face[1], face[0]],
              pts = order.map(n => loop[n]),
              [A, B, C] = pts.map(q => new T.Vector3(q.v[P], q.v[P + 1], q.v[P + 2])),
              normal = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
            order.forEach((n, i) => {
              const v = [...pts[i].v];
              if (N >= 0) (v[N] = normal.x), (v[N + 1] = normal.y), (v[N + 2] = normal.z);
              if (UV >= 0) (v[UV] = flat[n].x / metres), (v[UV + 1] = flat[n].y / metres);
              for (const x of v) extra[part].push(x);
            });
          }
        }
      }
  });
  return whole.map((list, k) => {
    const cutVertices = extra[k].length / width,
      total = list.reduce((n, at, i) => (i % 2 ? n + at : n - at), 0) + cutVertices;
    if (!total) return null;
    const g = new T.BufferGeometry();
    attributes.forEach((a, n) => {
      const size = sizes[n],
        out = new a.array.constructor(total * size);
      let o = 0;
      for (let i = 0; i < list.length; i += 2) {
        out.set(a.array.subarray(list[i] * size, list[i + 1] * size), o);
        o += (list[i + 1] - list[i]) * size;
      }
      for (let i = 0; i < cutVertices; i++) for (let q = 0; q < size; q++) out[o++] = extra[k][i * width + offsets[n] + q];
      g.setAttribute(names[n], new T.BufferAttribute(out, size, a.normalized));
    });
    return g;
  });
}

/* ---- the works ---- */
// Own copy of a shared material (three.js would copy its uniforms by value).
function ownMaterial(source) {
  const mat = source.clone();
  mat.userData = { ...source.userData, ...(source.userData.weathered ? { weathered: { value: source.userData.weathered.value } } : {}), ...(source.userData.aged ? { aged: { value: source.userData.aged.value } } : {}) };
  mat.customProgramCacheKey = () => source.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile.call(mat, shader, renderer);
    if (mat.userData.weathered) shader.uniforms.weathered = mat.userData.weathered;
    if (mat.userData.aged) shader.uniforms.concreteAged = mat.userData.aged; // 0.11.0
  };
  return mat;
}
const KINDS = { girders: 'beams', supports: 'beams', deck: 'slab', approaches: 'slab', site: 'fills', fills: 'fills' };

// c, model: new bridge; existing, old: configuration and model of the existing one. Both stand at the origin.
export function buildWorks({ c, model, existing, old, materials }) {
  const plan = phasePlan(c, existing);
  if (!plan) return null;
  const root = new T.Group(),
    made = [], // geometries and materials of the works alone
    group = name => {
      const g = new T.Group();
      g.name = name;
      root.add(g);
      return g;
    },
    parts = (label, n) => Array.from({ length: n }, (_, k) => group(`${label} ${k + 1}`)),
    beams = parts('Girders of phase', plan.count),
    slabs = parts('Slab of phase', plan.count),
    fills = parts('Fills of phase', plan.count),
    before = parts('Existing bridge', plan.count),
    beforeBase = parts('Existing supports', plan.count),
    beforeFills = parts('Existing fills', plan.count),
    newEdges = parts('Barriers of phase', plan.count),
    oldEdges = parts('Barriers of the existing bridge', plan.count),
    traffic = parts('Works traffic', plan.count + 1),
    last = lastStep(plan);
  root.name = 'Construction phases';
  // The existing bridge keeps its own colours, darkened by age.
  const aged = { steel: ownMaterial(materials.steel), steelFascia: ownMaterial(materials.steelFascia), concrete: ownMaterial(materials.concrete), edge: ownMaterial(materials.edge) };
  applyFinishes(existing, aged);
  for (const mat of Object.values(aged)) mat.color.multiplyScalar(0.8), made.push(mat);
  const agedFor = new Map(Object.keys(aged).map(k => [materials[k], aged[k]]));

  // One mesh or set of instances -> its pieces. target(strip) gives the group of a strip, or null to drop it.
  const cut = (mesh, origin, inverse, cuts, target, material, deck) => {
    if (mesh.material.transparent && mesh.material.opacity < 0.05) return;
    const f = (x, z) => plan.sign * inverse(x, z).u,
      to = origin.clone().multiply(mesh.matrixWorld),
      add = (o, k) => {
        const parent = target(k);
        if (!parent) return;
        o.userData.deck = deck; // hidden by « Reveal structure »
        o.castShadow = mesh.castShadow;
        o.receiveShadow = mesh.receiveShadow;
        o.renderOrder = mesh.renderOrder;
        o.customDepthMaterial = mesh.customDepthMaterial;
        parent.add(o);
      };
    if (mesh.isInstancedMesh) {
      const m = new T.Matrix4(),
        lists = Array.from({ length: cuts.length + 1 }, () => []);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        m.premultiply(to);
        const v = f(m.elements[12], m.elements[14]);
        let k = 0;
        while (k < cuts.length && v >= cuts[k]) k++;
        lists[k].push([i, m.clone()]);
      }
      lists.forEach((list, k) => {
        if (!list.length || !target(k)) return;
        const o = new T.InstancedMesh(mesh.geometry, material, list.length);
        list.forEach(([i, matrix], n) => {
          o.setMatrixAt(n, matrix);
          if (mesh.instanceColor) o.setColorAt(n, new T.Color().fromBufferAttribute(mesh.instanceColor, i));
        });
        made.push(o);
        add(o, k);
      });
      return;
    }
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    if (!to.equals(new T.Matrix4())) geometry.applyMatrix4(to);
    slice(geometry, plan.sign, cuts, inverse, mesh.material.userData.textureMetres).forEach((g, k) => {
      if (!g) return;
      if (!target(k)) return g.dispose();
      made.push(g);
      add(new T.Mesh(g, material), k);
    });
  };
  // The bracing over the supports is built with them, but goes with the girders.
  const steel = new Set([materials.steel, materials.steelFascia, materials.dark]);
  const cutBridge = (cfg, bridge, cuts, target, material) => {
    bridge.root.updateWorldMatrix(true, true);
    const origin = bridge.root.matrixWorld.clone().invert(),
      inverse = alignmentInverse(cfg);
    for (const [name, entry] of bridge.parts) {
      if (!KINDS[name]) continue;
      for (const o of Object.values(entry.objects).flat()) {
        if (name === 'site' && o.name !== 'Approach fills') continue;
        o.traverse(mesh => mesh.isMesh && cut(mesh, origin, inverse, cuts, k => target(name === 'supports' && steel.has(mesh.material) ? 'girders' : name, k), material(mesh.material), name === 'deck'));
      }
    }
  };
  // New bridge: strip 2k is phase k, strip 2k + 1 the joint after it. The deck and girders of the joints come at the
  // end, with the whole bridge; supports and earthworks are continuous.
  const j = plan.joint / 2;
  cutBridge(c, model, plan.cuts.flatMap(at => [at - j, at + j]), (name, k) => (k % 2 && ['deck', 'girders'].includes(name) ? null : { fills, beams, slab: slabs }[KINDS[name]][k >> 1]), mat => mat);
  const keep = plan.keep.map(e => Math.min(e, 1e6));
  cutBridge(existing, old, keep, (name, k) => (KINDS[name] === 'fills' ? beforeFills : name === 'supports' ? beforeBase : before)[k], mat => agedFor.get(mat) ?? mat);

  // Temporary barriers along the open edges, with an orange band.
  const band = new T.MeshStandardMaterial({ color: '#e8742c', roughness: 0.7 });
  made.push(band);
  const barrier = (cfg, parent, at) => {
    const u = plan.sign * at,
      a = -cfg.approach,
      b = totalLength(cfg) + cfg.approach;
    if (Math.abs(at) > cfg.width / 2) return;
    for (const [section, mat] of [[[[u - 0.28, 0], [u - 0.28, 0.12], [u - 0.1, 0.8], [u + 0.1, 0.8], [u + 0.28, 0.12], [u + 0.28, 0]], materials.edge], [rect(u - 0.17, u + 0.17, 0.66, 0.5), band]]) {
      const o = sweep(cfg, a, b, section, mat);
      made.push(o.geometry);
      parent.add(o);
    }
  };
  plan.cuts.forEach((at, k) => {
    barrier(c, newEdges[k], at - j - 0.3);
    barrier(c, newEdges[k + 1], at + j + 0.3);
    if (plan.keep[k] !== Infinity) barrier(existing, oldEdges[k], plan.keep[k] + 0.3);
  });

  // Traffic of each phase, on the lanes that stay open.
  const open = Array.from({ length: plan.count + 1 }, (_, phase) => openLanes(c, existing, plan, phase)),
    vehicles = traffic.map((parent, phase) => {
      let lane = 0;
      for (const { on, lanes } of open[phase]) {
        const cfg = on === 'new' ? c : existing;
        for (const l of lanes) {
          const roll = trafficRoll(phase, cfg.seed, lane++),
            kind = k => (cfg.trafficMode === 'cyclists' ? 'cyclist' : trafficKind(Math.floor(roll(k * 3 + 101) * 2900), cfg.truckShare));
          for (const { s, type } of laneFill(-cfg.approach - 17, totalLength(cfg) + cfg.approach + 17, cfg.trafficMode === 'cyclists' ? (cfg.cyclistDensity * 10) / Math.max(1, lanes.length) : cfg.trafficDensity, kind, roll, 30))
            vehicle(parent, materials, cfg, s, l.u, type, l.forward, undefined, { path: { min: l.min, max: l.max, lift: 0 }, speed: type === 'cyclist' ? 17 : phase ? Math.min(50, cfg.trafficSpeed) : cfg.trafficSpeed });
        }
      }
      const list = [...(parent.children.find(o => o.name === 'Traffic')?.children ?? [])];
      for (const v of list) {
        if (v.userData.route.type !== 'cyclist') mergeVehicle(v);
        setWheelSpeed(v, v.userData.route.speed);
        v.traverse(o => (o.castShadow = false)); // moving vehicles: contact shadows only (app.mjs)
      }
      return list;
    });

  /* ---- steps ---- */
  const shown = step => {
      const on = new Set();
      for (let k = 0; k < plan.count; k++) {
        const s = 3 * k + 1; // demolition of phase k + 1
        if (step < s) on.add(before[k]);
        // the old supports hold the approach until the new ones take their place
        if (step <= s) on.add(beforeBase[k]), on.add(beforeFills[k]);
        else on.add(beams[k]), on.add(fills[k]);
        if (step > s + 1) on.add(slabs[k]), on.add(newEdges[k]);
        if (k < plan.count - 1 && step >= s && step < s + 3) on.add(oldEdges[k]);
      }
      on.add(traffic[step === 0 ? 0 : Math.ceil(step / 3)]);
      return on;
    },
    moving = new Map(); // group -> { from, to, t }
  let current = -1;
  const groups = [...root.children];
  return {
    root,
    plan,
    last,
    text: step => ({ ...phaseStep(plan, step), traffic: step >= last ? null : trafficText(open[step === 0 ? 0 : Math.ceil(step / 3)]) }),
    vehicles: step => (step >= last ? [] : vehicles[step === 0 ? 0 : Math.ceil(step / 3)]),
    // Shows a step. animate: what is new comes down into place, what is demolished is lifted away.
    show(step, animate) {
      const on = step >= last ? new Set() : shown(step);
      for (const g of groups) {
        const was = g.visible && current >= 0 && !(moving.get(g)?.to > 0),
          now = on.has(g),
          lifted = beams.includes(g) || slabs.includes(g) || before.includes(g) || beforeBase.includes(g);
        moving.delete(g);
        g.position.y = 0;
        g.visible = now;
        if (!animate || !lifted || was === now || step >= last || current >= last) continue;
        g.visible = true;
        moving.set(g, now ? { from: 7, to: 0, t: 0 } : { from: 0, to: 9, t: 0 });
        g.position.y = now ? 7 : 0;
      }
      current = step;
    },
    // One step of the movement; false once everything is in place.
    move(dt) {
      for (const [g, m] of moving) {
        m.t = Math.min(1, m.t + dt / 0.6);
        const e = m.to ? m.t * m.t : 1 - (1 - m.t) ** 3;
        g.position.y = m.from + (m.to - m.from) * e;
        if (m.t < 1) continue;
        if (m.to) (g.visible = false), (g.position.y = 0);
        moving.delete(g);
      }
      return moving.size > 0;
    },
    setReveal(hide) {
      for (const g of [...slabs, ...before]) for (const o of g.children) if (o.userData.deck) o.visible = !hide;
      for (const g of [...newEdges, ...oldEdges, ...traffic]) for (const o of g.children) o.visible = !hide;
    },
    setGround(on) {
      for (const g of [...fills, ...beforeFills]) for (const o of g.children) o.visible = on;
    },
    dispose() {
      root.removeFromParent();
      for (const list of vehicles) for (const v of list) v.traverse(o => o.isMesh && !o.userData.sharedGeometry && o.geometry.dispose());
      for (const o of made) o.dispose();
    },
  };
}
