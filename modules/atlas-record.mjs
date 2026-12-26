// BridgeSketch 3D · 0.10.0: the record of a structure sent by QuickerAtlas with its terrain (packet.bridge.structure).
// The MTMD record gives the type, overall length and width, lanes, skew angle, clearances and traffic; everything else
// needed to draw the bridge is estimated. Every value shown to the user says which of the two it is.
import { defaults, depths, isBuried, longestSpan, validate } from './geometry.mjs';

const number = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null),
  clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
  round = (v, d = 1) => Number(v.toFixed(d)),
  text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

// Sanitized record (packets and files come from outside), or null. Older packets only carry { id, name }.
export function cleanRecord(s, twin = true) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const out = { id: text(String(s.id ?? ''), 20), name: text(s.name, 60) };
  for (const [k, lo, hi] of [
    ['type', 1, 99], ['year', 1700, 2100], ['length', 1, 5000], ['width', 1, 100], ['roadway', 1, 100], ['lanes', 1, 12],
    ['skew', 0, 90], ['fill', 0, 30], ['clearance', 1, 80], ['djma', 2, 400000], ['trucks', 0, 100],
  ]) {
    const v = number(s[k], lo, hi);
    if (v !== null) out[k] = v;
  }
  for (const k of ['typeName', 'roadClass', 'route', 'crosses']) if (text(s[k], 90)) out[k] = text(s[k], 90);
  if (twin && s.twin && typeof s.twin === 'object') {
    const t = cleanRecord(s.twin, false),
      dx = number(s.twin.dx, -500, 500),
      dy = number(s.twin.dy, -500, 500);
    if (t && dx !== null && dy !== null) out.twin = { ...t, dx, dy };
  }
  return out;
}
export const hasRecord = r => !!r && (r.type !== undefined || r.length !== undefined);

// MTMD structure type -> system of BridgeSketch 3D. `span`: usual longest span of the type, for the equal spans proposed
// (a starting point: the atlas does not give the spans). `near`: the type itself is not modelled, this is the closest one.
const GIRDER = { structureSystem: 'girder' },
  frame = (material, extra) => ({ set: { structureSystem: 'frame', material }, ...extra }),
  arch = (archType, archMaterial, material, near) => ({ set: { structureSystem: 'arch', archType, archMaterial, material }, span: 60, near }),
  steelTruss = { set: { ...GIRDER, material: 'steel' }, span: 45, near: 'steel girders in place of the trusses' };
const SLAB = { set: { ...GIRDER, material: 'slab' }, span: 15 },
  VOIDED = { set: { ...GIRDER, material: 'slab' }, span: 22, near: 'solid slab in place of the voided slab' },
  BURIED = { set: { structureSystem: 'buried', material: 'slab' }, span: 14 },
  PIPE = { ...BURIED, near: 'buried frame in place of the culvert' },
  STRUT = { set: { structureSystem: 'strutted', material: 'slab' }, span: 20 };
export const TYPES = {
  11: BURIED, 12: BURIED, 13: BURIED, 14: PIPE, 15: PIPE, 16: PIPE, 17: PIPE, 18: PIPE, 19: PIPE, 20: PIPE, 21: PIPE,
  31: SLAB, 32: SLAB, 33: VOIDED, 34: VOIDED,
  35: frame('slab', { span: 25 }), 37: frame('slab', { span: 35 }), 47: frame('slab', { span: 25 }), 36: BURIED,
  38: STRUT, 39: STRUT, 50: STRUT, 51: { ...STRUT, near: 'concrete legs in place of steel legs' },
  41: { set: { ...GIRDER, material: 'tbeam' }, span: 18 },
  42: { set: { ...GIRDER, material: 'concrete' }, span: 38 },
  43: { set: { ...GIRDER, material: 'tbeam' }, span: 30 },
  44: { set: { ...GIRDER, material: 'steel' }, span: 45 },
  45: { set: { ...GIRDER, material: 'steel', deckType: 'timber' }, span: 28 },
  46: { set: { ...GIRDER, material: 'steel', deckType: 'timber' }, span: 12, near: 'steel girders in place of the timber girders' },
  52: { set: { ...GIRDER, material: 'steel' }, span: 20, near: 'steel girders without their concrete encasement' },
  56: { set: { ...GIRDER, material: 'psbox' }, span: 45 }, 57: { set: { ...GIRDER, material: 'psbox' }, span: 60 },
  58: { set: { ...GIRDER, material: 'box' }, span: 55 },
  61: steelTruss, 62: steelTruss, 63: steelTruss, 64: steelTruss, 65: steelTruss,
  67: { set: { ...GIRDER, material: 'steel', deckType: 'timber' }, span: 28, near: 'timber deck without the covered trusses' },
  71: arch('tied', 'concrete', 'slab'), 72: arch('tied', 'steel', 'steel'),
  73: arch('tied', 'concrete', 'slab', 'tied arch in place of the half-through arch'),
  74: arch('tied', 'steel', 'steel', 'tied arch in place of the half-through arch'),
  75: arch('deck', 'concrete', 'slab'), 76: arch('deck', 'steel', 'steel'),
  77: arch('deck', 'steel', 'steel', 'steel arch in place of the timber arch'),
  81: { set: { ...GIRDER, material: 'steel' }, span: 100, near: 'steel girders: suspension bridges are not modelled' },
  82: { set: { structureSystem: 'cable', material: 'steel' } },
};
const SYSTEM_LABEL = { girder: 'girder bridge', frame: 'rigid frame', buried: 'buried frame', strutted: 'strutted frame', arch: 'arch bridge', cable: 'cable-stayed bridge' },
  MATERIAL_LABEL = { concrete: 'precast concrete girders', tbeam: 'concrete T-beams', steel: 'steel plate girders', box: 'steel box girders', slab: 'concrete slab', psbox: 'prestressed box' },
  ROLLING = { Autoroute: 100, Nationale: 90, Régionale: 90, Collectrice: 80 };

function spansFor(system, length, usual) {
  const L = Math.max(3, length),
    split = shares => shares.map(s => round(L * s, 1));
  if (system === 'cable') return L < 250 ? split([0.6, 0.4]) : split([0.24, 0.52, 0.24]);
  if (system === 'strutted') return split([0.25, 0.5, 0.25]);
  const count = clamp(Math.ceil(L / usual - 0.15), 1, 8);
  return split(Array(count).fill(1 / count));
}
// Usual girder depth and count for the type, span and width.
function section(c) {
  const longest = Math.max(...c.spans.map(s => s.length)),
    m = c.material;
  if (m === 'slab') c.slabDepth = round(clamp(longest / (isBuried(c) ? 15 : c.structureSystem === 'girder' ? 22 : 20), 0.35, 2.2), 2);
  else if (m === 'concrete') c.depth = depths.find(d => d >= longest / 24) ?? depths.at(-1);
  else c.depth = round(clamp(longest / { tbeam: 14, steel: c.structureSystem === 'cable' ? 90 : 25, box: 25, psbox: 20 }[m], m === 'psbox' ? 1.4 : m === 'box' ? 1.2 : m === 'tbeam' ? 0.7 : 0.6, 4), 2);
  if (m === 'psbox') {
    if (c.width < 7) return Object.assign(c, { material: 'slab', slabDepth: 0.9 });
    c.psboxCount = clamp(Math.ceil(c.width / 22), 1, 4);
  } else if (m === 'box') {
    c.girders = c.width < 7 ? 1 : clamp(Math.round(c.width / 5.6), 2, 14);
    const pitch = c.width / c.girders;
    c.boxTopWidth = round(clamp(Math.max(pitch * 0.5, pitch - 1.9), 1.8 + (c.depth - 1.2) * 0.5, pitch - 0.8), 2);
    c.boxBottomWidth = round(clamp(c.boxTopWidth - (c.depth - 0.1) / 2 - 0.55, 0.3, 4), 2);
    c.overhang = round(pitch / 2, 2);
  } else if (m !== 'slab') {
    const pitch = m === 'steel' ? (c.deckType === 'timber' ? 1.8 : 2.8) : 2.4;
    c.overhang = round(clamp(c.width * 0.12, 0.65, 1.2), 2);
    c.girders = clamp(Math.round((c.width - 2 * c.overhang) / pitch) + 1, 2, 14);
  }
  return c;
}

// The bridge of a record. `length`: length of the axis drawn in QuickerAtlas, used when the record has none.
// Returns { config, rows }: a row = { key, label, value, source: 'atlas' | 'estimated', keys } (keys: the settings behind it).
export function bridgeFromRecord(record, { length = 30, oneWay = '' } = {}) {
  const r = record,
    rows = [],
    row = (key, label, value, source, keys = [key]) => rows.push({ key, label, value, source, keys }),
    type = TYPES[r.type] ?? { set: { ...GIRDER, material: 'concrete' }, span: 38, near: r.type ? 'girder bridge: this type is not modelled' : undefined },
    c = {
      ...structuredClone(defaults),
      name: r.name || 'Bridge on site', profile: 'constant', grade: 0, timeFlow: false, ...type.set,
    },
    system = c.structureSystem;
  c.width = round(clamp(r.width ?? (r.roadway ? r.roadway + 1 : 12), 4, 60), 2);
  const L = r.length ?? length;
  c.spans = spansFor(system, L, type.span ?? 40).map(l => ({ length: clamp(l, 3, longestSpan(c)), obstacle: 'land', width: 2, elevation: 0, angle: 90 }));
  section(c);
  const n = c.spans.length,
    modelled = c.spans.reduce((a, s) => a + s.length, 0),
    label = `${SYSTEM_LABEL[system]}, ${c.deckType === 'timber' ? 'steel girders and timber deck' : MATERIAL_LABEL[c.material]}`;
  row('system', 'Type', r.typeName ? `${r.typeName} (${r.type})` : 'not in the record', r.typeName ? 'atlas' : 'estimated', []);
  row('model', 'Drawn as', type.near ?? label, 'estimated', ['structureSystem', 'material', 'deckType']);
  row('length', 'Deck length', `${round(L)} m${Math.abs(modelled - L) > 1 ? ` · limited to ${round(modelled)} m` : ''}`, r.length ? 'atlas' : 'estimated', ['spans']);
  row('spans', 'Spans', n > 1 && c.spans[0].length !== c.spans[1].length ? c.spans.map(s => s.length).join(' + ') + ' m' : `${n} × ${c.spans[0].length} m`, 'estimated', ['spans']);
  row('width', 'Deck width', `${c.width} m`, r.width ? 'atlas' : 'estimated');

  // Lanes: the record's count, narrowed when the roadway is.
  const roadway = clamp(r.roadway ?? c.width - 1, 3, c.width - 0.9);
  c.laneCount = Math.round(clamp(r.lanes ?? Math.floor(roadway / 3.5), 1, Math.min(8, Math.max(1, Math.floor(roadway / 2.5)))));
  c.laneWidth = round(clamp(Math.min(3.7, Math.floor((roadway / c.laneCount) * 10) / 10), 2.5, 4.5), 1);
  if (oneWay) c.laneDirections = oneWay.repeat(c.laneCount);
  row('lanes', 'Traffic lanes', `${c.laneCount}${oneWay ? ' · one-way' : ''}`, r.lanes === c.laneCount ? 'atlas' : 'estimated', ['laneCount', 'laneDirections']);
  row('skew', 'Skew', r.skew === undefined ? 'square (not in the record)' : `${round(r.skew)}°${r.skew > 45 ? ' · limited to 45°' : ''} · side not in the atlas, change the sign to flip it`, r.skew === undefined ? 'estimated' : 'atlas');
  c.skew = system === 'cable' ? 0 : round(clamp(r.skew ?? 0, 0, 45));

  if (isBuried(c)) {
    c.fillDepth = round(clamp(r.fill ?? 1, 0.3, 12), 2);
    row('fill', 'Fill over the slab', `${c.fillDepth} m`, r.fill !== undefined && r.fill >= 0.3 ? 'atlas' : 'estimated', ['fillDepth']);
  }
  const depth = isBuried(c) ? c.fillDepth + c.slabDepth : c.material === 'slab' ? c.slabDepth : c.depth;
  row('depth', isBuried(c) || c.material === 'slab' ? 'Slab depth' : 'Girder depth', `${c.material === 'slab' ? c.slabDepth : c.depth} m`, 'estimated', ['depth', 'slabDepth']);
  // Height of the road over the obstacle: on an imported site it only sets the datum of the supports, the ground is real.
  c.elevation = round(clamp((r.clearance ?? (isBuried(c) ? 2.5 : 4)) + depth + 0.5, 2, system === 'cable' ? 80 : 30), 1);
  if (r.clearance) row('clearance', 'Clearance', `${r.clearance} m measured on site`, 'atlas', []);

  // Traffic: 9 % of the daily traffic in the peak hour, over all the lanes of the road (both bridges of a pair), at the
  // usual speed of the road class (3 vehicles per km at least, so that a quiet road is not drawn empty).
  c.trafficSpeed = ROLLING[r.roadClass] ?? 50;
  const lanes = c.laneCount + (r.twin?.lanes ?? r.pairLanes ?? 0);
  if (r.djma) {
    c.trafficDensity = clamp(Math.round((r.djma * 0.09) / lanes / c.trafficSpeed), 3, 40);
    row('djma', 'Daily traffic', `${r.djma.toLocaleString('en-CA')} vehicles`, 'atlas', []);
  }
  row('density', 'Peak-hour density', `${c.trafficDensity} vehicles per km and lane at ${c.trafficSpeed} km/h`, 'estimated', ['trafficDensity', 'trafficSpeed']);
  if (r.trucks !== undefined) {
    c.truckShare = Math.round(r.trucks);
    row('trucks', 'Trucks', `${c.truckShare} %`, 'atlas', ['truckShare']);
  }
  return { config: validate(c), rows };
}

// Placement of the twin beside the main bridge, from the position of the two records (dx, dy in the packet frame) and the
// axis of the main bridge. The decks never overlap: the positions of the atlas are good to a few metres only.
export function twinOffset(axis, twin, mainWidth, twinWidth) {
  const ex = axis[1][0] - axis[0][0],
    ey = axis[1][1] - axis[0][1],
    L = Math.hypot(ex, ey) || 1,
    ux = ex / L,
    uy = ey / L,
    along = twin.dx * ux + twin.dy * uy,
    right = twin.dx * uy - twin.dy * ux,
    least = (mainWidth + twinWidth) / 2 + 0.6;
  return { spacing: round((right < 0 ? -1 : 1) * Math.max(least, Math.abs(right)), 2), shift: round(clamp(along, -40, 40), 1), turn: 0 };
}

// The whole site of a record: the bridge and, with `twin`, its twin as bridge B, each one-way (right-hand traffic).
export function siteFromRecord(packet, { twin = true } = {}) {
  const axis = packet.bridge.axis,
    record = packet.bridge.structure,
    length = Math.hypot(axis[1][0] - axis[0][0], axis[1][1] - axis[0][1]),
    t = record.twin;
  if (!t) return bridgeFromRecord(record, { length });
  const side = twinOffset(axis, t, 0, 0).spacing > 0 ? 1 : -1, // 1: the twin is on the right
    main = bridgeFromRecord(record, { length, oneWay: side > 0 ? 'R' : 'F' });
  if (!twin) return main;
  const other = bridgeFromRecord({ ...t, pairLanes: record.lanes ?? main.config.laneCount }, { length, oneWay: side > 0 ? 'F' : 'R' }).config,
    place = twinOffset(axis, t, main.config.width, other.width);
  main.config = validate({ ...main.config, twin: { main: 'A', others: [{ role: 'B', bridge: other, ...place }] } });
  main.rows.push({ key: 'twin', label: 'Twin bridge', value: `${t.id} · ${other.width} m wide, ${Math.abs(place.spacing)} m to the ${side > 0 ? 'right' : 'left'} (between centre lines)`, source: 'atlas', keys: [] });
  return main;
}
