// BridgeSketch 3D · 0.10.0: rebuild only what changed. buildBridge() is split into parts (deck, girders, supports,
// approaches, site, traffic…). While a part is built, the configuration records which settings it reads; the part is
// used again, meshes and all, as long as none of those settings (nor the terrain it stands on) has changed. The list
// of settings is therefore always exact: nothing to maintain when a parameter is added.
import * as T from 'three';

// A copy of the configuration whose settings are getters: each read sets a flag of `reads`. The getters are shared by
// all copies (one per setting), so that hot loops keep their speed.
const VALUES = Symbol('values'),
  keys = [],
  getters = new Map();
let reads = null; // Uint8Array, one flag per setting; null: not recording
function getter(key) {
  if (!getters.has(key)) {
    const i = keys.push(key) - 1;
    getters.set(key, {
      enumerable: true,
      get() {
        if (reads !== null) reads[i] = 1;
        return this[VALUES][key];
      },
    });
  }
  return getters.get(key);
}
// The innermost functions of geometry.mjs (called a million times per build) ask for all their settings at once: c.$line
// notes the whole group and gives the plain configuration. A plain configuration has no $line and is used as it is.
const LINE = c => ['spans', 'curved', 'radius', 'direction', 'skew', ...(c.curved ? ['approach'] : [])],
  groups = {
    $line: LINE,
    $profile: () => ['spans', 'profile', 'elevation', 'grade', 'rise'],
    $cross: () => ['crossfall', 'crownOffset', 'crossSlope'],
    $haunch: c => [...LINE(c), 'variableDepth', 'pierDepth', 'taper', 'structureSystem'],
  };
const indexOf = key => (getter(key), keys.indexOf(key));
const flags = () => new Uint8Array(1024);
function track(c) {
  const copy = Object.defineProperty({}, VALUES, { value: c });
  for (const key of Object.keys(c)) Object.defineProperty(copy, key, getter(key));
  for (const [name, list] of Object.entries(groups)) {
    const indices = list(c).map(indexOf);
    Object.defineProperty(copy, name, {
      get() {
        if (reads !== null) for (let i = 0; i < indices.length; i++) reads[indices[i]] = 1;
        return c;
      },
    });
  }
  return copy;
}
const readKeys = list => keys.filter((_, i) => list[i]);
// Lists may carry named values too (the approach surfaces do).
const plain = v => JSON.stringify(Array.isArray(v) ? { ...v } : v);
const NAMES = ['deck', 'structure', 'haunches', 'setting'];

// previous: the Map of the last build (null: build everything). context: a string for whatever a part depends on
// besides the configuration (terrain, quality tier, the other bridges).
export function createParts(c, previous, context, finish) {
  const config = track(c),
    texts = new Map(),
    text = key => {
      if (!texts.has(key)) texts.set(key, key[0] === '@' ? plain(derived[key.slice(1)]) : JSON.stringify(c[key]));
      return texts.get(key);
    },
    entries = new Map(),
    derived = {};
  let base = null,
    reused = 0;
  // Settings read before the first part shape every part.
  reads = flags();
  return {
    config,
    entries,
    // Values worked out once for the whole bridge: a part that reads one depends on its result, not on every setting it
    // comes from (another railing of the same width leaves the girders alone).
    derive(makers) {
      const out = {};
      for (const [name, make] of Object.entries(makers)) {
        const outer = reads;
        reads = null;
        const value = (derived[name] = make());
        reads = outer;
        getter('@' + name);
        const i = keys.indexOf('@' + name);
        Object.defineProperty(out, name, {
          get() {
            if (reads !== null) reads[i] = 1;
            return value;
          },
        });
      }
      return out;
    },
    get reused() {
      return reused;
    },
    // Runs fn(layers) or returns the value of the last identical run. extra: more context for this part only.
    run(name, fn, extra = '') {
      base ??= readKeys(reads);
      const signature = context + '|' + extra,
        old = previous?.get(name);
      if (old && old.signature === signature && [...base, ...old.reads].every(key => old.values[key] === text(key))) {
        entries.set(name, old);
        reused++;
        return old.value;
      }
      const layers = Object.fromEntries(NAMES.map(n => [n, new T.Group()])),
        outer = reads;
      reads = flags();
      let value;
      try {
        value = fn(layers);
        finish(layers);
        const used = [...new Set([...base, ...readKeys(reads)])];
        entries.set(name, { signature, reads: used, values: Object.fromEntries(used.map(key => [key, text(key)])), groups: layers, value });
      } finally {
        reads = outer;
      }
      return value;
    },
    stop() {
      reads = null;
    },
    // Moves the meshes of every part to the new model. Called once nothing can fail any more: until then the parts used
    // again still stand in the model on screen.
    attach(target) {
      for (const entry of entries.values()) {
        entry.objects ??= Object.fromEntries(NAMES.map(n => [n, [...entry.groups[n].children]]));
        for (const n of NAMES) {
          if (entry.objects[n].length) target[n].add(...entry.objects[n]);
          const { vehicles, ...data } = entry.groups[n].userData;
          Object.assign(target[n].userData, data);
          if (vehicles) (target[n].userData.vehicles ??= []).push(...vehicles);
        }
      }
    },
  };
}
