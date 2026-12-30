// BridgeSketch 3D · 0.10.0: options of a project (up to four), on the same site and with the same camera.
//
// config.options = null | { active, others }
//   active  number of the option being edited: the main configuration, with its twin bridges, is that option;
//   others  the other options: { id, bridge, twin } — every bridge parameter of bridge A, and the group of bridges that
//           goes with it (twin.mjs). The scene settings (terrain, time, weather, quality) are common to all the options.
// An option is only data until it is shown: nothing of the other options is built outside the comparison.
//
// config.phases = null | { count, joint, first, existing }: construction in 2 to 4 phases of the bridge (phases.mjs).
//   joint     gap left open between two phases (m); first: side built first ('left' or 'right');
//   existing  number of the option that stands for the existing bridge, 0 = a bridge like the new one.
import { psboxLayout, validate } from './geometry.mjs';
import { SCENE_KEYS, bridgeKeys, bridgeOf, pairFromA } from './twin.mjs';

export const MAX_OPTIONS = 4;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sceneOf = c => Object.fromEntries(SCENE_KEYS.filter(k => k !== 'twin' && k !== 'options' && Object.hasOwn(c, k)).map(k => [k, c[k]]));
const freeId = used => Array.from({ length: MAX_OPTIONS }, (_, i) => i + 1).find(i => !used.includes(i));

// Sanitized options, or null. Throws a readable error naming the option when one is not buildable.
export function cleanOptions(o, c) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.others)) return null;
  const active = Number.isInteger(o.active) && o.active >= 1 && o.active <= MAX_OPTIONS ? o.active : 1,
    used = [active],
    list = [];
  for (const q of o.others.slice(0, MAX_OPTIONS - 1)) {
    if (!q?.bridge || typeof q.bridge !== 'object') continue;
    const id = Number.isInteger(q.id) && q.id >= 1 && q.id <= MAX_OPTIONS && !used.includes(q.id) ? q.id : freeId(used);
    let full;
    try {
      full = validate({ ...q.bridge, ...sceneOf(c), twin: q.twin ?? null, options: null });
    } catch (e) {
      throw Error(`Option ${id}: ${e.message}`);
    }
    used.push(id);
    list.push({ id, bridge: bridgeOf(full), twin: full.twin });
  }
  return list.length ? { active, others: list.sort((a, b) => a.id - b.id) } : null;
}

export const activeOption = c => c.options?.active ?? 1;
export const optionIds = c => [activeOption(c), ...(c.options?.others ?? []).map(o => o.id)].sort((a, b) => a - b);
// Complete configuration of an option (bridge A as the main one), or null.
export function optionConfig(c, id) {
  if (id === activeOption(c)) return pairFromA({ ...c, options: null });
  const o = c.options?.others.find(q => q.id === id);
  return o ? validate({ ...o.bridge, ...sceneOf(c), twin: o.twin, options: null }) : null;
}
export const optionName = (c, id) => (id === activeOption(c) ? pairFromA({ ...c, options: null }).name : c.options?.others.find(q => q.id === id)?.bridge.name) || `Option ${id}`;
const entryOf = c => {
  const a = pairFromA({ ...c, options: null });
  return { id: activeOption(c), bridge: bridgeOf(a), twin: a.twin };
};

// A new option, copy of the one being edited, which becomes the one being edited. Null when full.
export function addOption(c) {
  const ids = optionIds(c),
    id = freeId(ids);
  if (!id) return null;
  return validate({ ...c, name: '', options: { active: id, others: [...(c.options?.others ?? []), entryOf(c)] } });
}
export function switchOption(c, id) {
  const next = id === activeOption(c) ? null : optionConfig(c, id);
  return next ? validate({ ...next, options: { active: id, others: [...c.options.others.filter(o => o.id !== id), entryOf(c)] } }) : c;
}
// Removes an option; the one being edited gives way to the first of the others. The last one stays.
export function removeOption(c, id) {
  if (optionIds(c).length < 2 || !optionIds(c).includes(id)) return c;
  const from = id === activeOption(c) ? switchOption(c, c.options.others[0].id) : c,
    forget = b => (b.phases?.existing === id ? { ...b, phases: { ...b.phases, existing: 0 } } : b),
    rest = from.options.others.filter(o => o.id !== id).map(o => ({ ...o, bridge: forget(o.bridge) }));
  return validate({ ...forget(from), options: rest.length ? { active: activeOption(from), others: rest } : null });
}
// The configuration of a shared link: the option being edited only, with the existing bridge its phases refer to.
export function linkConfig(c) {
  const keep = (c.options?.others ?? []).filter(o => o.id === c.phases?.existing);
  return { ...c, options: keep.length ? { ...c.options, others: keep.map(o => ({ ...o, bridge: { ...o.bridge, phases: null } })) } : null };
}

// Settings that have no effect on either of two bridges, left out of the comparison.
const ONLY = {
  buried: ['fillDepth'], cable: ['cablePlanes', 'cablePattern', 'pylonShape', 'cableSpacing', 'pylonRatio', 'cableColor',
    'pylonMaterial', 'pylonSection', 'pylonAcross', 'pylonAlong', 'pylonPierMaterial', 'pylonPierSection', 'pylonPierAcross', 'pylonPierAlong'], strutted: ['strutAngle'],
  arch: ['archType', 'archMaterial', 'archSpan', 'archRise'], truss: ['trussType', 'trussPattern', 'trussPanel', 'trussHeight', 'trussBraceSpacing'],
};
const uses = (c, key) => {
  for (const [system, keys] of Object.entries(ONLY)) if (keys.includes(key)) return c.structureSystem === system;
  if (key === 'slabDepth') return c.material === 'slab';
  if (['depth', 'girders', 'overhang'].includes(key)) return c.material !== 'slab';
  if (key === 'steelColor' && c.structureSystem === 'cable' && [c.pylonMaterial, c.pylonPierMaterial].includes('steel')) return true;
  if (key === 'timberFinish') return c.deckType === 'timber';
  if (['steelColor', 'fasciaColor', 'web', 'frameSpacing'].includes(key)) return c.material === 'steel' || c.material === 'box';
  if (['boxTopWidth', 'boxBottomWidth'].includes(key)) return c.material === 'box';
  if (key === 'psboxCount') return c.material === 'psbox';
  if (['pierDepth', 'taper'].includes(key)) return c.variableDepth;
  if (['radius', 'direction'].includes(key)) return c.curved;
  if (key === 'rise') return c.profile === 'crest';
  if (key === 'grade') return c.profile === 'constant';
  if (key.startsWith('hammerhead')) return c.spans.length > 1 && c.pierType === 'hammerhead';
  if (['wallThickness', 'wallEnds'].includes(key)) return c.spans.length > 1 && c.pierType === 'wall';
  return true;
};
export function differences(a, b) {
  return bridgeKeys().filter(k => !['name', 'spans', 'phases'].includes(k) && !same(a[k], b[k]) && (uses(a, k) || uses(b, k)));
}

/* ---- construction phases ---- */
export const NO_PHASES = { cable: 'A cable-stayed bridge', truss: 'A truss bridge', arch: 'An arch bridge' };
// Most phases a bridge can be built in: a lane and its barriers in each part, two girders at least (one box).
export function phaseLimit(c) {
  if (NO_PHASES[c.structureSystem]) return 1;
  const units = c.material === 'slab' ? 4 : c.material === 'psbox' ? psboxLayout(c).count : c.material === 'box' ? c.girders : Math.floor(c.girders / 2);
  return Math.max(1, Math.min(4, Math.floor(c.width / 4), units));
}
export function cleanPhases(p) {
  if (!p || typeof p !== 'object' || ![2, 3, 4].includes(p.count)) return null;
  const joint = Number(p.joint);
  return {
    count: p.count,
    joint: Number.isFinite(joint) ? Math.min(2.5, Math.max(0.2, joint)) : 1,
    first: p.first === 'right' ? 'right' : 'left',
    existing: Number.isInteger(p.existing) && p.existing >= 1 && p.existing <= MAX_OPTIONS ? p.existing : 0,
  };
}
// The existing bridge of the phases of a configuration (bridge being edited).
export function existingBridge(c) {
  const id = c.phases?.existing,
    o = id && id !== activeOption(c) ? optionConfig(c, id) : null;
  return validate({ ...(o ?? c), twin: null, options: null, phases: null });
}
export const defaultPhases = () => ({ count: 2, joint: 1, first: 'left', existing: 0 });
