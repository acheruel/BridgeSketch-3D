// BridgeSketch 3D · 0.10.0: a second bridge on the site of the model on screen: another option (comparison) or the
// existing bridge (construction phases). It has no site of its own and shares every material and texture; the caller
// shows one or the other, never both. Nothing here runs outside of those two views.
import * as T from 'three';
import { BRIDGE_GROUND, buildBridge, disposeModel } from './scene.mjs';
import { intersectsRoad, roadFootprints, setActiveDem, setGroundOverride } from './terrain.mjs';
import { demKey, setGroundPartner } from './dem.mjs';
import { ROLES, aToTwin, mainRole, otherConfig, others, placementOf, twinPlacement, twinToA } from './twin.mjs';

// The bridges of a configuration: { role, c, p (placement in the frame of the main bridge, or null), dem, toLocal, toMain }.
export function groupOf(cfg, dem) {
  const all = [{ role: mainRole(cfg), c: cfg, p: null }, ...others(cfg).map(o => ({ role: o.role, c: otherConfig(cfg, o.role), p: placementOf(cfg, o.role) }))];
  for (const b of all) {
    b.toLocal = b.p ? (x, z) => aToTwin(b.p, x, z) : (x, z) => [x, z]; // main frame -> this bridge's frame
    b.toMain = b.p ? (x, z) => twinToA(b.p, x, z) : (x, z) => [x, z];
    b.dem = dem && b.p ? { ...dem, placement: twinPlacement(dem.placement, b.p) } : dem;
  }
  return all;
}
export function place(group, p) {
  if (!p) return;
  group.position.set(p.shift, 0, p.spacing);
  group.rotation.y = (-p.turn * Math.PI) / 180;
}
// Ground taken by the bridges of a configuration (frame of its main bridge): the site keeps its trees and grass off it.
export function groundZones(cfg) {
  const zones = groupOf(cfg, null).map(b => ({ zones: roadFootprints(b.c), to: b.toLocal }));
  return { key: JSON.stringify(zones.map(z => z.zones)), hit: (x, z, margin) => zones.some(q => intersectsRoad(q.zones, ...q.to(x, z), margin)) };
}

// Everything of a bridge that is not its site: [objects], hidden or shown together.
export function ownObjects(bridges) {
  const out = [];
  for (const { model } of bridges) {
    for (const [name, entry] of model.parts)
      for (const list of Object.values(entry.objects)) out.push(...list.filter(o => name !== 'site' || BRIDGE_GROUND.includes(o.name)));
    // the street lamps keep their place in the scene: a change in the number of lights recompiles every material
    if (model.lighting) out.push(...model.lighting.group.children.filter(o => !o.isLight));
  }
  return out;
}

// cfg: complete configuration, bridge A as the main one. materials; dem: the imported terrain with the placement of
// bridge A, or null; ground(x, z): height of the site in the frame of bridge A (procedural terrain); placement of
// bridge A in the scene; previous: guest built before (its unchanged parts are used again), key: what the ground is.
export function buildGuest(cfg, { materials, dem, ground, placement = null, previous = null, key = '', name = 'Guest' }) {
  const all = groupOf(cfg, dem),
    context = `${name}|${key}|${all.length > 1 ? JSON.stringify(all.map(b => [b.p, b.c])) : ''}`;
  if (dem) for (const b of all) setGroundPartner(b.c, all.filter(o => o !== b).map(o => ({ c: o.c, dem: o.dem, to: (x, z) => o.toLocal(...b.toMain(x, z)) })));
  else for (const b of all) setGroundOverride(b.c, (x, z) => ground(...b.toMain(x, z)));
  const root = new T.Group(),
    bridges = [];
  root.name = name;
  try {
    for (const b of all) {
      const old = previous?.bridges.find(o => o.role === b.role)?.model.parts,
        model = buildBridge(b.c, materials, { site: false, lights: true, fills: true, guest: true, dem: b.dem, variant: ROLES.indexOf(b.role), parts: { previous: old, context } });
      bridges.push({ role: b.role, model, dem: b.dem });
      for (const light of model.lighting?.group.children.filter(o => o.isLight) ?? []) light.removeFromParent();
      place(model.root, b.p);
      root.add(model.root);
    }
  } catch (e) {
    for (const b of bridges) disposeModel(b.model);
    throw e;
  } finally {
    setActiveDem(dem);
  }
  place(root, placement);
  root.updateMatrixWorld(true);
  return {
    root,
    bridges,
    finish: all[0].c, // its finishes are the ones on the shared materials (scene.mjs, applyFinishes)
    vehicles: bridges.flatMap(b => b.model.vehicles),
    objects: ownObjects(bridges),
    each: fn => bridges.forEach(b => fn(b.model)),
    dispose() {
      root.removeFromParent();
      for (const b of bridges) disposeModel(b.model);
    },
  };
}

// Volumes of concrete and structural steel (m³) of a bridge on the site. The meshes on screen are merged by material,
// with open surfaces among them (formliner): the bridge is built once more, member by member, only when it is asked for.
const measured = new Map();
export function volumes({ model, dem }, materials, ground = 0) {
  const { timeOfDay, timeFlow, ...rest } = model.config,
    key = JSON.stringify([rest, ground, dem && demKey(dem), model.root.position, model.root.rotation.y]);
  if (measured.has(key)) return measured.get(key);
  const out = { concrete: 0, steel: 0 },
    kind = new Map([[materials.concrete, 'concrete'], [materials.pierConcrete, 'concrete'], [materials.edge, 'concrete'], [materials.steel, 'steel'], [materials.steelFascia, 'steel']]),
    [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()],
    m = new T.Matrix4(),
    copy = buildBridge(model.config, materials, { site: false, guest: true, batch: false, dem, parts: {} });
  copy.root.updateMatrixWorld(true);
  for (const name of ['deck', 'girders', 'supports'])
    for (const o of Object.values(copy.parts.get(name).objects).flat()) o.traverse(mesh => {
      const to = mesh.isMesh && !/formliner/i.test(mesh.name) && kind.get(mesh.material);
      if (!to) return;
      const p = mesh.geometry.attributes.position,
        index = mesh.geometry.index,
        at = k => (index ? index.getX(k) : k);
      let v = 0; // closed meshes: signed tetrahedra
      for (let i = 0, n = index?.count ?? p.count; i < n; i += 3)
        v += a.fromBufferAttribute(p, at(i)).dot(b.fromBufferAttribute(p, at(i + 1)).cross(c.fromBufferAttribute(p, at(i + 2)))) / 6;
      let scale = 0;
      if (mesh.isInstancedMesh) for (let i = 0; i < mesh.count; i++) mesh.getMatrixAt(i, m), (scale += m.determinant());
      else scale = mesh.matrixWorld.determinant();
      out[to] += v * scale;
    });
  disposeModel(copy);
  if (measured.size > 40) measured.clear();
  measured.set(key, out);
  return out;
}
