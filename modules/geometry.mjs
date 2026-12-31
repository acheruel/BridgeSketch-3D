import { concreteTypes, edgeWidth } from './deck-profiles.mjs';
import { cleanTwin } from './twin.mjs';
import { cleanOptions, cleanPhases, linkConfig } from './options.mjs';

export const defaults = {
  version: 1,
  name: '',
  width: 12,
  overhang: 1.2,
  girders: 5,
  material: 'concrete',
  depth: 1.4,
  web: 0.014,
  deck: 0.225,
  slabDepth: 0.8,
  asphalt: 0.065,
  haunch: 0.05,
  barrier: 1.1,
  continuous: true,
  variableDepth: false,
  pierDepth: 2.4,
  taper: 30,
  steelColor: 'brown',
  // 0.6.7: maximum spacing of the intermediate steel cross-frames in each span (m).
  frameSpacing: 8,
  fasciaColor: 'same',
  barrierType: 'concrete',
  leftRailing: '201',
  rightRailing: '201',
  sidewalkRailing: 'none',
  approachBarrier: 'guardrail',
  lighting: 'none',
  lightSpacing: 30,
  lightColor: 'white',
  lightSides: 'both',
  abutmentType: 'return',
  wingAngle: 30,
  laneCount: 2,
  // 0.7.2: direction of each lane from left to right, 'F' = increasing station, 'R' = the other way; '' = automatic
  // (left half against, right half with: right-hand traffic).
  laneDirections: '',
  sidewalkSide: 'none',
  sidewalkWidth: 3,
  showTraffic: true,
  boxTopWidth: 2.4,
  boxBottomWidth: 1.7,
  laneWidth: 3.5,
  movingTraffic: true,
  trafficMode: 'vehicles',
  // 0.9.1: traffic speed on the right-hand lane (km/h; +5 km/h per lane to its left) and density (vehicles per km and lane).
  trafficSpeed: 50,
  trafficDensity: 15,
  // 0.10.0: share of trucks and road trains in the traffic (%); 31 = the mix of the earlier versions.
  truckShare: 31,
  // 0.13.0: people per 100 m of sidewalk or footbridge.
  pedestrianDensity: 4,
  cyclistDensity: 1.5,
  waterStyle: 'glossy',
  skyMode: 'clouds',
  // 0.6.7: Medium (balanced) by default for every example; the atmospheric haze option is gone.
  renderQuality: 'balanced',
  fog: false,
  weather: 'clear',
  bentWidth: 1.9,
  bentThickness: 1,
  bentEndThickness: 1,
  bentTaperStart: 0,
  pierType: 'bent',
  columns: 2,
  columnShape: 'round',
  columnDiameter: 1.3,
  columnThickness: 1,
  columnSpread: 0,
  hammerheadWidth: 2.4,
  hammerheadThickness: 1.0,
  wallThickness: 0.8,
  wallEnds: 'round',
  hammerheadShape: 'rectangular',
  hammerheadCapDepth: 1.6,
  hammerheadCapEndDepth: 0.8,
  portalBatter: 0.8,
  portalBeam: false,
  vCap: true,
  hammerheadFlare: 1.5,
  bloom: true,
  birds: false,
  vAngle: 20,
  vArmThickness: 1,
  skew: 0,
  curved: false,
  radius: 250,
  direction: 1,
  elevation: 7,
  profile: 'crest',
  rise: 0.45,
  grade: 0,
  approach: 22,
  frontSlope: false,
  frontSlopeDrop: 0,
  frontSlopeMaterial: 'grass',
  approachConeMaterial: 'grass',
  approachWalls: 'none',
  environment: 'rural',
  terrainMode: 'grass',
  terrainShape: 'natural',
  sceneWidth: 140,
  // 0.7.2: density of the woods on the default terrain (1 = as before).
  forestDensity: 1,
  // 0.11.0: what stands beyond the edge of the site: 'none' (the model stops there), 'ground' (the ground, the river and
  // the roads carry on) or 'landscape' (with woods and hills).
  surroundings: 'ground',
  // 0.8.0: grass tufts on the ground (off reads better over an aerial image).
  groundGrass: true,
  // 0.8.0: morning mist: 'none', 'valley' (low ground of the site) or 'water' (over the water).
  mist: 'none',
  background: 'blue',
  timeOfDay: 18,
  timeFlow: true,
  seed: 17,
  // 0.6.9: bridge B on the same imported site (see twin.mjs); null = one bridge.
  twin: null,
  // 0.10.0: other options of the project, and construction in phases of this bridge (see options.mjs); null = none.
  options: null,
  phases: null,
  trainStyle: 'mixed',
  medianType: 'none',
  medianWidth: 1.2,
  // 0.9.0: the median continues along the approach roads; a grass median carries trees every treeSpacing metres
  // (0 = none) and can be paved over the structure (medianOnBridge 'paved'): no grass and no trees on the deck.
  medianApproach: true,
  medianOnBridge: 'grass',
  medianTreeSpacing: 5,
  // 0.9.0: rigid frame gussets (goussets) at the slab / wall corners: none, straight or parabolic, length along the
  // span from the support face and height under the slab soffit.
  gussetShape: 'none',
  gussetLength: 1.5,
  gussetHeight: 0.5,
  // Structural system (0.5.5): simply supported / continuous girders, rigid frame (portique), strutted frame
  // (béquilles) or arch (deck arch with spandrel columns, or tied through arch above the deck).
  structureSystem: 'girder',
  strutAngle: 30,
  archType: 'deck',
  archMaterial: 'concrete',
  archSpan: -1,
  archRise: 0.18,
  psboxCount: 1,
  // 0.10.0: deck of a steel bridge: concrete slab, or timber planks (acier-bois).
  deckType: 'concrete',
  // 0.11.0: tone of the sawn timber: weathered and dark, or freshly sawn.
  timberFinish: 'dark',
  // 0.10.0: buried frame (structureSystem 'buried', portique sous remblai): fill between the road surface and the slab.
  fillDepth: 1.5,
  // 0.10.0: cable-stayed bridge (structureSystem 'cable'): two edge planes or one central plane, stay pattern, pylon shape
  // (edge planes only), spacing of the stays on the deck and pylon height above the deck over the main span.
  cablePlanes: 'edges',
  cablePattern: 'semifan',
  pylonShape: 'portal',
  cableSpacing: 10,
  pylonRatio: 0.24,
  // 0.11.0: material and section of the towers (above the deck) and of the piers that carry them; a size of 0 follows the
  // height of the tower. pylonPierSection 'same' = the shape of the tower. cableColor: 'white', a steel finish or a hex.
  pylonMaterial: 'concrete',
  pylonSection: 'rectangular',
  pylonAcross: 0,
  pylonAlong: 0,
  pylonPierMaterial: 'concrete',
  pylonPierSection: 'same',
  pylonPierAcross: 0,
  pylonPierAlong: 0,
  cableColor: 'white',
  // 0.6.0: deck crossfall — crown (2 % each way from the crown line) or a uniform 2 / 3 / 4 % slope falling to
  // the left or right; crownOffset moves the crown (profile grade) line across the deck, 0 = deck centreline.
  crossfall: 'crown',
  crossSlope: 2,
  crownOffset: 0,
  // Line between opposing directions: dashed yellow or a solid double yellow line.
  centreLine: 'dashed',
  // Concrete surface: cool grey, warm pale grey or dark (0.11.0: weathered, with formwork joints and water streaks).
  concreteFinish: 'light',
  // Concrete girder screens (cache-poutres) at the abutments, flush under the deck edge.
  girderScreens: true,
  // 0.6.6: abutment faces smooth, or with an architectural formliner (vertical ribs of varied widths, 40 mm).
  abutmentFinish: 'smooth',
  // 0.6.7: stylised gradient sky by default (the atmosphere model left a grey band near the horizon).
  skyModel: 'stylised',
  // 0.6.6: steel truss footbridge (structureSystem 'truss'): pony or through, Warren / Pratt / Howe web, panel
  // (post spacing), chord height between axes and the spacing of the floor beams and top struts.
  trussType: 'through',
  trussPattern: 'warren',
  trussPanel: 4,
  trussHeight: 4.2,
  trussBraceSpacing: 4,
  spans: [25, 25, 25].map(length => ({ length, obstacle: 'water', width: 22, elevation: 0, angle: 90 })),
};
export const depths = [1, 1.2, 1.4, 1.6, 1.8];
// 0.10.0: shortest and longest span (m).
export const SPAN_MIN = 3,
  SPAN_MAX = 150,
  CABLE_SPAN_MAX = 500;
export const longestSpan = c => (c.structureSystem === 'cable' ? CABLE_SPAN_MAX : SPAN_MAX);
export const highestDeck = c => (c.structureSystem === 'cable' ? 80 : 30);
// Steel truss footbridges (0.6.6): the deck rests on 400 mm floor beams that frame into the bottom chords (structure
// depth 500 mm below the haunch line).
// 0.6.8: the trusses stand OUTSIDE the deck. c.width is the deck from curb to curb, exactly the width of the approach
// roads, so the wheel curbs continue straight from the approaches onto the bridge; each chord's inner face is 20 mm
// beyond the curb (TRUSS_GAP) and the floor beams run out to it.
export const TRUSS_GAP = 0.02;
export const TRUSS_DEPTH = 0.5;
export const isTruss = c => c.structureSystem === 'truss';
// 0.10.0: new systems and decks.
export const isBuried = c => c.structureSystem === 'buried';
export const isFrame = c => c.structureSystem === 'frame' || isBuried(c);
export const isCable = c => c.structureSystem === 'cable';
export const isTimber = c => c.deckType === 'timber';
// Buried frame: the 2H:1V side slopes of the road run on over the slab and stop at a headwall 0.4 m above it, at its edge.
export const HEADWALL = 0.4;
export const CENTRAL_MEDIAN = 3; // median that the pylon of a central stay plane goes through (m)
export const buriedHalf = c => c.width / 2 - 0.55 + 2 * Math.max(0, c.fillDepth - 0.17 - HEADWALL) + 0.3;
// Cable-stayed bridge: one pylon between two spans, two at the ends of the longest inner span otherwise.
export function pylonSupports(c) {
  if (!isCable(c)) return [];
  if (c.spans.length < 3) return [1];
  let main = 1;
  for (let i = 2; i < c.spans.length - 1; i++) if (c.spans[i].length > c.spans[main].length) main = i;
  return [main, main + 1];
}
// Height of the pylon above the deck: a single pylon is sized like one half of a bridge twice its longer span.
export function pylonHeight(c) {
  const at = pylonSupports(c),
    main = at.length > 1 ? c.spans[at[0]].length : 1.8 * Math.max(c.spans[0].length, c.spans[1]?.length ?? 0);
  return Math.max(8, c.pylonRatio * main);
}
// 0.9.0: wingwalls flared 60° or more stand near the abutment plane, with a top sloping 2H:1V like the fill.
export const slopedWings = c => c.abutmentType === 'wing' && c.wingAngle >= 60 && c.approachWalls !== 'mse';
export const trussChord = c => (c.trussHeight > 2.6 ? 0.36 : 0.3);
// |u| of each truss line (bottom chord axis).
export const trussAxis = c => c.width / 2 + TRUSS_GAP + trussChord(c) / 2;
// Bearing under each truss line: pad 550 mm along the road, a little wider than the chord across it; the concrete
// plinth under the pad is 240 mm larger across (and 800 mm long).
export const trussBearing = c => {
  const across = Math.max(0.48, trussChord(c) + 0.14);
  return { along: 0.55, across, plinthAlong: 0.8, plinthAcross: across + 0.24 };
};
// Half-width of the pier caps and abutment seats: truss line + half the plinth + 200 mm edge margin.
export const trussSupportHalf = c => trussAxis(c) + trussBearing(c).plinthAcross / 2 + 0.2;
// Cast-in-place and prestressed concrete superstructures: solid slab and box girder (« psbox »).
export const isConcreteDeck = c => c.material === 'slab' || c.material === 'psbox';
// Prestressed box girder layout: 1–4 single-cell boxes side by side under one deck slab (a single box gets two
// cells above 16 m of deck). Outer web faces at the top slab, 1:4.5 web batter, 450 mm webs; the bottom slab
// narrows where the box deepens at supports. `top` / `bottom` are half-widths about each box centre.
export function psboxLayout(c, depth = c.depth) {
  const half = c.width / 2,
    count = Math.max(1, Math.min(4, c.psboxCount ?? 1)),
    pitch = c.width / count,
    top =
      count === 1
        ? Math.max(1.3, Math.min(half - 1.1, 0.29 * c.width))
        : Math.max(1.1, Math.min(pitch / 2 - 0.55, 0.33 * pitch)),
    deepest = c.variableDepth ? Math.max(c.pierDepth, c.depth) : c.depth,
    batter = Math.min(0.22, (top - 0.95) / Math.max(0.5, deepest - c.deck)),
    bottom = top - batter * (depth - c.deck),
    centres = Array.from({ length: count }, (_, i) => -half + pitch * (i + 0.5));
  return { half, top, bottom, batter, web: 0.45, cells: count === 1 && c.width > 16 ? 2 : 1, slab: 0.25, count, pitch, centres };
}
// Bearing positions across the deck (u): under every girder, or under the webs of each concrete box.
export function bearingPositions(c) {
  if (c.material === 'psbox') {
    const box = psboxLayout(c, c.variableDepth ? c.pierDepth : c.depth),
      d = Math.max(0.5, box.bottom - 0.45);
    return box.centres.flatMap(u => (box.cells > 1 ? [u - d, u, u + d] : [u - d, u + d]));
  }
  // 0.6.8: one bearing under each truss line, outside the deck.
  if (c.structureSystem === 'truss') return [-trussAxis(c), trussAxis(c)];
  return Array.from({ length: c.girders }, (_, g) => -c.width / 2 + c.overhang + g * spacing(c));
}
// Supports without bearings: every support of a rigid frame, the leg joints of a strutted frame.
export function monolithicSupport(c, j) {
  const last = c.spans.length;
  if (isFrame(c)) return true;
  return c.structureSystem === 'strutted' && (j === 1 || j === last - 1) && j > 0 && j < last;
}
// Arch span: the chosen span, or the longest one.
export function archSpanIndex(c) {
  if (c.archSpan >= 0 && c.archSpan < c.spans.length) return c.archSpan;
  return c.spans.reduce((best, s, i) => (s.length > c.spans[best].length ? i : best), 0);
}
// Railway ballast raises the top of the sleepers 0.5 m above the crossing elevation.
export const RAIL_BED = 0.5;
export const totalLength = c => c.spans.reduce((n, s) => n + s.length, 0);
export const spacing = c => (c.girders === 1 ? 0 : (c.width - 2 * c.overhang) / (c.girders - 1));
// Box webs keep 1H:4V at the typical depth; top flanges stay parallel to the
// alignment and haunch webs become steeper where the box deepens at supports.
export const boxWebOffset = c => (c.depth - 0.1) / 4;
export const boxTopFromBottom = (c, bottom = c.boxBottomWidth) =>
  Number((bottom + 2 * boxWebOffset(c) + 0.5).toFixed(3));
export function fitBoxLayout(c) {
  const deepest = c.depth,
    minTop = 0.3 + (deepest - 0.1) / 2 + 0.5;
  if (c.girders === 1) {
    const edge = Math.max(0.35, Math.min(0.6, (c.width - minTop) / 2)),
      boxTopWidth = Number(Math.min(15, c.width - 2 * edge).toFixed(3));
    if (boxTopWidth < minTop - 0.001) throw Error('This deck is too narrow for one full-width steel box.');
    return {
      ...c,
      boxTopWidth,
      boxBottomWidth: Number((boxTopWidth - (deepest - 0.1) / 2 - 0.5).toFixed(3)),
      overhang: c.width / 2,
    };
  }
  let edge = Math.max(0.35, Math.min(1.2, (c.width - (c.girders - 1) - c.girders * minTop) / 2));
  const gap = Math.max(0.2, Math.min(1, (c.width - 2 * edge - c.girders * minTop) / (c.girders - 1)));
  const boxTopWidth = Number(((c.width - 2 * edge - (c.girders - 1) * gap) / c.girders).toFixed(3));
  if (boxTopWidth < minTop - 0.001 || boxTopWidth > 15)
    throw Error('This deck width cannot fit the boxes and their full-width bottom-flange web connections.');
  edge = (c.width - c.girders * boxTopWidth - (c.girders - 1) * gap) / 2;
  return {
    ...c,
    boxTopWidth,
    boxBottomWidth: Number((boxTopWidth - (deepest - 0.1) / 2 - 0.5).toFixed(3)),
    overhang: Number((edge + boxTopWidth / 2).toFixed(3)),
  };
}
// The bottom flange drives the layout: top flanges, edge cantilevers and gaps follow.
export function fitBoxLayoutFromBottom(c) {
  const n = c.girders,
    bottom = Number(c.boxBottomWidth.toFixed(3)),
    top = boxTopFromBottom(c, bottom),
    room = c.width - n * top;
  const maxBottom =
    n === 1
      ? c.width - 0.7 - 2 * boxWebOffset(c) - 0.5
      : (c.width - 0.7 - 0.2 * (n - 1)) / n - 2 * boxWebOffset(c) - 0.5;
  if (bottom < 0.3) throw Error('Box bottom flange: enter at least 0.30 m.');
  if (top > 15 || room < 0.7 + (n > 1 ? 0.2 * (n - 1) : 0) - 1e-6)
    throw Error(
      `Box bottom flange is too wide for ${n} ${n === 1 ? 'box' : 'boxes'} on this deck; use at most ${Math.max(0.3, maxBottom).toFixed(2)} m, fewer boxes or a wider deck.`,
    );
  if (n === 1) return { ...c, boxBottomWidth: bottom, boxTopWidth: top, overhang: c.width / 2 };
  let gap = Math.min(2, Math.max(0.2, room / (n + 1))),
    edge = (room - (n - 1) * gap) / 2;
  if (edge > 2) {
    gap = Math.min(2, (room - 4) / (n - 1));
    edge = (room - (n - 1) * gap) / 2;
  }
  if (edge > 2.01)
    throw Error(
      `Box bottom flange is too narrow to fill this deck; use at least ${((c.width - 4 - 2 * (n - 1)) / n - 2 * boxWebOffset(c) - 0.5).toFixed(2)} m or add boxes.`,
    );
  return { ...c, boxBottomWidth: bottom, boxTopWidth: top, overhang: Number((edge + top / 2).toFixed(3)) };
}
export const stations = c => c.spans.reduce((a, s) => [...a, a.at(-1) + s.length], [0]);
export const roadLayout = c => {
  const left = c.sidewalkSide === 'left' || c.sidewalkSide === 'both',
    right = c.sidewalkSide === 'right' || c.sidewalkSide === 'both';
  // Type 201 is 410 mm wide, Type 301 435 mm; steel railings stand on 450 mm curbs or sidewalks.
  // 0.6.8: trusses stand outside the deck, so the curbs sit at the deck edge like on every other bridge.
  const leftBarrierWidth = edgeWidth(c.leftRailing),
    rightBarrierWidth = edgeWidth(c.rightRailing);
  const barrierWidth = Math.max(leftBarrierWidth, rightBarrierWidth),
    innerBarrier = c.sidewalkRailing === 'none' ? 0 : edgeWidth(c.sidewalkRailing);
  const roadMin = -c.width / 2 + leftBarrierWidth + (left ? c.sidewalkWidth + innerBarrier : 0),
    roadMax = c.width / 2 - rightBarrierWidth - (right ? c.sidewalkWidth + innerBarrier : 0);
  const medianWidth = c.medianType === 'barrier' ? 0.6 : ['sidewalk', 'grass'].includes(c.medianType) ? c.medianWidth : 0,
    medianCentre = (roadMin + roadMax) / 2,
    medianMin = medianCentre - medianWidth / 2,
    medianMax = medianCentre + medianWidth / 2;
  const laneWidth = c.laneWidth,
    split = Math.floor(c.laneCount / 2),
    shoulders = (roadMax - roadMin - medianWidth - c.laneCount * laneWidth) / 2;
  const leftShoulder = medianWidth ? medianMin - roadMin - split * laneWidth : shoulders,
    rightShoulder = medianWidth ? roadMax - medianMax - (c.laneCount - split) * laneWidth : shoulders;
  const laneStart = roadMin + leftShoulder,
    laneCenters = Array.from({ length: c.laneCount }, (_, i) =>
      medianWidth && i >= split
        ? medianMax + laneWidth / 2 + (i - split) * laneWidth
        : laneStart + laneWidth / 2 + i * laneWidth,
    );
  const laneEdges = [
    ...new Set(laneCenters.flatMap(u => [u - laneWidth / 2, u + laneWidth / 2]).map(u => Number(u.toFixed(8)))),
  ].sort((a, b) => a - b);
  const dividers = laneCenters
    .slice(1)
    .flatMap((u, i) =>
      medianWidth && i + 1 === split ? [] : [{ u: (u + laneCenters[i]) / 2, opposing: laneForward(c, i) !== laneForward(c, i + 1) }],
    );
  return {
    left,
    right,
    barrierWidth,
    leftBarrierWidth,
    rightBarrierWidth,
    innerBarrier,
    roadMin,
    roadMax,
    shoulders,
    leftShoulder,
    rightShoulder,
    laneStart,
    laneCenters,
    laneEdges,
    dividers,
    medianWidth,
    medianCentre,
    medianMin,
    medianMax,
  };
};
// +u is the driver's right when travelling in the increasing-station direction.
// 0.7.2: c.laneDirections, when it names every lane, sets each direction (two lanes the same way are possible).
export const laneForward = (c, index) =>
  c.laneDirections?.length === c.laneCount && c.laneCount > 0
    ? c.laneDirections[index] === 'F'
    : c.laneCount === 1 || index >= Math.floor(c.laneCount / 2);
// Display RGB sampled from the requested AMS-STD-595 catalogue; these are screen approximations.
export const steelFinishes = {
  brown: '#5F4F4A',
  green: '#005F45',
  gray: '#9B9F9B',
  gray16515: '#C7C9C7',
  blue15056: '#253273',
  blue15065: '#005686',
  red: '#AD2328',
  weathered: '#8B6047',
  blue: '#005686',
};
export const pylonSections = ['rectangular', 'octagonal', 'round'];
// 0.11.0: a timber deck lies on the girders: 150 mm planks under traffic, 100 mm on a footbridge.
export const plankDepth = c => (c.trafficMode === 'cyclists' || !c.laneCount ? 0.1 : 0.15);
export const terrainBase = c => Math.min(-1.5, ...c.spans.map(s => s.elevation - 1.5));
export const approachDrop = (c, s, base = terrainBase(c)) => Math.max(0.5, profile(c, s) - base - 0.17);
export const approachToeOffset = (c, s, base = terrainBase(c)) => 2 * approachDrop(c, s, base);
const rad = d => (d * Math.PI) / 180;
// Vertical offset of the deck surface at u (m across) relative to the profile grade line: crown with 2 % on
// each side of the crown line, or a uniform crossfall. Everything built on the deck follows it.
export function crossAt(c, u) {
  c = c.$cross ?? c;
  const d = u - (c.crownOffset ?? 0);
  if (c.crossfall === 'crown') return -0.02 * Math.abs(d);
  if (c.crossfall === 'right') return (-(c.crossSlope ?? 2) / 100) * d;
  if (c.crossfall === 'left') return ((c.crossSlope ?? 2) / 100) * d;
  return 0;
}
// A polygon needs vertices on the centre line to retain both slopes when its faces are triangulated.
export function crossfallSection(c, points, splitEdges) {
  if (c.crossfall !== 'crown') return points;
  const centre = c.crownOffset ?? 0;
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length];
    if (splitEdges ? !splitEdges.has(i) : (p[0] - centre) * (q[0] - centre) >= 0) return [p];
    const t = q[0] === p[0] ? 0 : Math.max(0, Math.min(1, (centre - p[0]) / (q[0] - p[0])));
    return [p, [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]];
  });
}
// Lowest deck offset across the width (conservative clearance).
export const lowestCross = c => Math.min(crossAt(c, -c.width / 2), crossAt(c, c.width / 2), crossAt(c, 0));
// Obstacles under a span: water, road, railway or open ground (terrain vague, no crossing).
export const obstacleTypes = ['water', 'road', 'rail', 'land'];
export function validate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Choose a BridgeSketch 3D JSON configuration.');
  if (raw.version !== undefined && raw.version !== 1) throw Error('This configuration version is not supported.');
  const c = {
    ...defaults,
    ...Object.fromEntries(
      Object.keys(defaults)
        .filter(k => Object.hasOwn(raw, k))
        .map(k => [k, raw[k]]),
    ),
  };
  c.steelColor =
    { blue: 'blue15065', bluegreen: 'blue15065', blue15090: 'blue15065', greengray: 'gray' }[c.steelColor] ??
    c.steelColor;
  if (typeof c.name !== 'string') c.name = '';
  c.name = c.name
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 60);
  if (!Object.hasOwn(raw, 'leftRailing')) c.leftRailing = c.barrierType === 'steel' ? '210A' : '201';
  if (!Object.hasOwn(raw, 'rightRailing')) c.rightRailing = c.barrierType === 'steel' ? '210A' : '201';
  // 0.13.0: before, the traffic density (per km and lane) also set the cyclists of a footbridge.
  if (c.trafficMode === 'cyclists' && !Object.hasOwn(raw, 'cyclistDensity') && Number.isFinite(c.trafficDensity) && Number.isFinite(c.laneCount))
    c.cyclistDensity = Math.min(15, Math.round(c.trafficDensity * Math.max(1, c.laneCount)) / 10);
  // Earlier files: generic concrete barrier → Type 201 at the edge, Type 301 in front of a sidewalk.
  if (c.leftRailing === 'concrete') c.leftRailing = '201';
  if (c.rightRailing === 'concrete') c.rightRailing = '201';
  if (c.sidewalkRailing === 'concrete') c.sidewalkRailing = '301';
  // Fascia (edge) girder finish: 'same' as the interior girders, a catalogue finish or a hex colour.
  if (typeof c.fasciaColor === 'string' && /^#[0-9a-f]{6}$/i.test(c.fasciaColor)) c.fasciaColor = c.fasciaColor.toUpperCase();
  if (!(c.fasciaColor === 'same' || Object.hasOwn(steelFinishes, c.fasciaColor) || /^#[0-9A-F]{6}$/.test(c.fasciaColor)))
    throw Error('Select a fascia girder finish.');
  if (typeof c.steelColor === 'string' && /^#[0-9a-f]{6}$/i.test(c.steelColor))
    c.steelColor = c.steelColor.toUpperCase();
  if (!Object.hasOwn(raw, 'boxBottomWidth')) c.boxBottomWidth = c.boxTopWidth - c.depth / 2;
  Object.assign(c, { asphalt: 0.065, web: 0.014, barrier: 1.1 });
  // Structural slab thickness under the asphalt: 200, 225 (default) or 250 mm.
  c.deck = Number(c.deck);
  if (![0.2, 0.225, 0.25].includes(c.deck)) throw Error('Slab thickness: select 200, 225 or 250 mm.');
  // 0.6.7: haze removed; old links and files may still carry fog: true.
  c.fog = false;
  // 0.7.2: the Glow option is gone, bloom is always on (the quality tier sets its strength; Low has none).
  c.bloom = true;
  if (typeof c.timeFlow !== 'boolean') throw Error('Invalid time flow option.');
  if (!['clear', 'rain', 'snow', 'leaves'].includes(c.weather)) throw Error('Select the weather: clear, rain, snow or falling leaves.');
  if (!['none', 'valley', 'water'].includes(c.mist)) c.mist = 'none';
  if (!['none', 'ground', 'landscape'].includes(c.surroundings)) c.surroundings = 'ground';
  if (
    !['vehicles', 'cyclists'].includes(c.trafficMode) ||
    !['natural', 'glossy'].includes(c.waterStyle) ||
    !['clear', 'clouds'].includes(c.skyMode)
  )
    throw Error('Select traffic, water and sky styles.');
  if (!['auto', 'performance', 'balanced', 'high'].includes(c.renderQuality)) throw Error('Select a render quality.');
  if (!['crown', 'left', 'right', 'flat'].includes(c.crossfall)) throw Error('Select a crown or a uniform crossfall.');
  c.crossSlope = Number(c.crossSlope);
  if (![2, 3, 4].includes(c.crossSlope)) throw Error('Uniform crossfall: select 2, 3 or 4 %.');
  if (typeof c.crownOffset !== 'number' || !Number.isFinite(c.crownOffset) || Math.abs(c.crownOffset) > c.width / 2)
    throw Error('Center line: enter an offset within the deck width.');
  if (!['dashed', 'double'].includes(c.centreLine)) throw Error('Select a dashed or double yellow centre line.');
  c.concreteFinish = { rough: 'light', formwork: 'light', weathered: 'warm' }[c.concreteFinish] ?? c.concreteFinish;
  if (!['light', 'warm', 'dark'].includes(c.concreteFinish)) throw Error('Select a concrete finish.');
  if (typeof c.girderScreens !== 'boolean') throw Error('Invalid girder screen option.');
  if (!['smooth', 'formliner'].includes(c.abutmentFinish)) throw Error('Select a smooth or formliner abutment finish.');
  if (!['atmosphere', 'stylised', 'physical'].includes(c.skyModel)) throw Error('Select a sky model.');
  const cycling = c.trafficMode === 'cyclists';
  const limits = {
    // 0.9.0: decks up to 60 m wide (boulevards with a wide median).
    width: [cycling ? 3 : 4, 60],
    overhang: [cycling ? 0.3 : 0.65, 15],
    girders: [1, 14],
    depth: [0.4, 5],
    slabDepth: [0.3, 2.5],
    pierDepth: [0.4, 8],
    taper: [10, 45],
    columnDiameter: [0.35, 3],
    columnThickness: [0.35, 3],
    columnSpread: [0, 60],
    frontSlopeDrop: [0, 15],
    lightSpacing: [2, 80],
    hammerheadWidth: [1, 8],
    hammerheadThickness: [0.35, 2],
    wallThickness: [0.25, 2],
    hammerheadCapDepth: [0.5, 4],
    hammerheadCapEndDepth: [0.3, 4],
    portalBatter: [-3, 3],
    hammerheadFlare: [0.3, 6],
    vAngle: [5, 40],
    vArmThickness: [0.4, 2.5],
    web: [0.008, 0.08],
    deck: [0.15, 0.6],
    asphalt: [0.025, 0.2],
    haunch: [0.02, 0.12],
    barrier: [0.8, 1.5],
    wingAngle: [0, 90],
    gussetLength: [0.3, 6],
    gussetHeight: [0.1, 2],
    medianTreeSpacing: [0, 30],
    trafficSpeed: [10, 120],
    trafficDensity: [0, 40],
    truckShare: [0, 100],
    pedestrianDensity: [0, 40],
    cyclistDensity: [0, 15],
    laneCount: [0, 8],
    sidewalkWidth: [0.5, 6],
    boxTopWidth: [0.8, 15],
    boxBottomWidth: [0.3, 15],
    sceneWidth: [90, 600],
    forestDensity: [0.25, 3],
    timeOfDay: [0, 24],
    skew: [-45, 45],
    radius: [30, 5000],
    elevation: [1.5, highestDeck(c)], // 0.10.0: from 1.5 m (small bridges)
    rise: [0, 3],
    grade: [-6, 6],
    approach: [5, 200],
    seed: [0, 99999],
    frameSpacing: [2, 25],
    fillDepth: [0.3, 12],
    cableSpacing: [4, 25],
    pylonRatio: [0.12, 0.5],
  };
  Object.assign(limits, {
    laneWidth: [cycling ? 1.5 : 2.5, 4.5],
    bentWidth: [0.5, 5],
    bentThickness: [0.35, 3],
    bentEndThickness: [0.35, 3],
    bentTaperStart: [0, c.width / 2 - 0.15],
  });
  for (const [k, [lo, hi]] of Object.entries(limits))
    if (typeof c[k] !== 'number' || !Number.isFinite(c[k]) || c[k] < lo || c[k] > hi)
      throw Error(`${k}: enter a number from ${lo} to ${hi}.`);
  if (c.bentTaperStart >= c.width / 2 - 0.15 && c.bentEndThickness !== c.bentThickness)
    throw Error('Cap taper start must be inside the transverse cap tip.');
  if (typeof c.movingTraffic !== 'boolean') throw Error('Invalid moving traffic option.');
  if (!['none', 'mse'].includes(c.approachWalls)) throw Error('Select approach retaining walls.');
  if (
    typeof c.frontSlope !== 'boolean' ||
    !['grass', 'stone', 'concrete'].includes(c.frontSlopeMaterial) ||
    !['grass', 'stone'].includes(c.approachConeMaterial)
  )
    throw Error('Invalid abutment slope finish.');
  if (
    !['201', '301', '311', '311A', '210A', '210C', '20C', 'SDC', 'timber'].includes(c.leftRailing) ||
    !['201', '301', '311', '311A', '210A', '210C', '20C', 'SDC', 'timber'].includes(c.rightRailing) ||
    !['none', '301', '210A', '210C', '20C'].includes(c.sidewalkRailing)
  )
    throw Error('Invalid railing selection.');
  if (c.trafficMode === 'vehicles' && (c.leftRailing === 'SDC' || c.rightRailing === 'SDC'))
    throw Error('Samuel-De Champlain railings are available for cyclist and pedestrian bridges only.');
  // Approach barriers: none, the bridge railings continued, or a W-beam guardrail (road bridges only).
  if (!['none', 'extend', 'guardrail'].includes(c.approachBarrier)) throw Error('Select an approach barrier.');
  // Night lighting: street lights (30 m by default) or LEDs in a 20C handrail (3 m), white or warm.
  if (
    !['none', 'poles', 'handrail'].includes(c.lighting) ||
    !['white', 'warm'].includes(c.lightColor) ||
    !['both', 'left', 'right', 'median'].includes(c.lightSides)
  )
    throw Error('Select a lighting type and colour.');
  // 0.9.0: double-arm poles in the median; without a median they go back to both edges.
  if (c.lightSides === 'median' && (c.medianType === 'none' || c.lighting !== 'poles')) c.lightSides = 'both';
  if (c.lighting === 'handrail' && ![c.leftRailing, c.rightRailing].some(type => ['20C', 'SDC'].includes(type)))
    throw Error('Handrail lighting needs a 20C or Samuel-De Champlain railing on at least one side.');
  if (c.trafficMode === 'cyclists' && c.approachBarrier === 'guardrail') c.approachBarrier = 'extend';
  if (!Number.isInteger(c.girders) || !Number.isInteger(c.seed) || !Number.isInteger(c.laneCount))
    throw Error('Girder count, lane count and scenery seed must be whole numbers.');
  if (typeof c.curved !== 'boolean' || ![1, -1].includes(c.direction)) throw Error('Invalid horizontal alignment.');
  if (
    typeof c.continuous !== 'boolean' ||
    !(Object.hasOwn(steelFinishes, c.steelColor) || /^#[0-9A-F]{6}$/.test(c.steelColor)) ||
    !['concrete', 'tbeam', 'steel', 'box', 'slab', 'psbox'].includes(c.material) ||
    !['concrete', 'steel'].includes(c.barrierType) ||
    !['return', 'wing'].includes(c.abutmentType) ||
    !['none', 'left', 'right', 'both'].includes(c.sidewalkSide) ||
    !['bent', 'wall', 'hammerhead', 'portal', 'vshape'].includes(c.pierType) ||
    !['round', 'pointed', 'square'].includes(c.wallEnds) ||
    !['rectangular', 'oblong', 'flared'].includes(c.hammerheadShape) ||
    typeof c.vCap !== 'boolean' ||
    typeof c.bloom !== 'boolean' ||
    typeof c.birds !== 'boolean' ||
    typeof c.groundGrass !== 'boolean' ||
    typeof c.portalBeam !== 'boolean' ||
    !Number.isInteger(c.columns) ||
    c.columns < 1 ||
    c.columns > 6
  )
    throw Error('Invalid material, barrier, wall, sidewalk or pier configuration.');
  if (!['girder', 'frame', 'buried', 'strutted', 'arch', 'truss', 'cable'].includes(c.structureSystem)) throw Error('Select a structural system.');
  if (c.structureSystem === 'truss') {
    if (c.trafficMode !== 'cyclists')
      throw Error('Steel trusses are offered for footbridges: set the deck traffic to cyclists and pedestrians.');
    if (!['pony', 'through'].includes(c.trussType) || !['warren', 'pratt', 'howe'].includes(c.trussPattern))
      throw Error('Truss: select pony or through, and a Warren, Pratt or Howe web.');
    for (const [k, lo, hi, label] of [
      ['trussPanel', 2, 8, 'Post spacing'],
      ['trussHeight', 1.2, 6, 'Truss height'],
      ['trussBraceSpacing', 1.5, 12, 'Cross-beam spacing'],
    ])
      if (typeof c[k] !== 'number' || !Number.isFinite(c[k]) || c[k] < lo || c[k] > hi)
        throw Error(`${label}: enter ${lo} to ${hi} m.`);
    // 0.6.7: pony and through trusses take any height in range; the designer decides on the bracing.
    if (c.width < 3 || c.width > 10) throw Error('Truss footbridge: deck width 3 to 10 m.');
    // Deck at the bottom chords: two steel trusses on four bearings per support, no girders, no sidewalks.
    Object.assign(c, {
      material: 'steel',
      girders: 2,
      overhang: 0.3, // unused by trusses (bearings: trussAxis); 0.3 m is the footbridge minimum of the field
      depth: TRUSS_DEPTH,
      variableDepth: false,
      sidewalkSide: 'none',
      sidewalkRailing: 'none',
      medianType: 'none',
    });
  }
  if (
    !['deck', 'tied'].includes(c.archType) ||
    !['concrete', 'steel'].includes(c.archMaterial) ||
    !Number.isInteger(c.archSpan) ||
    typeof c.archRise !== 'number' ||
    !(c.archRise >= 0.1 && c.archRise <= 0.35) ||
    typeof c.strutAngle !== 'number' ||
    !(c.strutAngle >= 15 && c.strutAngle <= 45)
  )
    throw Error('Arch: deck or tied, concrete or steel, rise 0.10–0.35 of the span; strut angle 15–45°.');
  // Frames are monolithic concrete: a box girder unless a solid slab was chosen; always continuous.
  if (c.structureSystem === 'frame' || c.structureSystem === 'strutted') {
    if (!isConcreteDeck(c)) c.material = 'psbox';
    c.continuous = true;
  }
  // 0.10.0: buried frame: a solid slab under the fill, walls on every support, wingwalls in line with the end walls.
  if (isBuried(c)) {
    Object.assign(c, {
      material: 'slab',
      continuous: true,
      variableDepth: false,
      abutmentType: 'wing',
      wingAngle: 90,
      approachWalls: 'none',
      frontSlope: false,
      sidewalkSide: 'none',
      sidewalkRailing: 'none',
      medianType: 'none',
      pierType: 'wall',
      gussetShape: ['none', 'straight', 'parabolic'].includes(c.gussetShape) ? c.gussetShape : 'none',
    });
    if (c.approachBarrier === 'extend') c.approachBarrier = c.trafficMode === 'cyclists' ? 'none' : 'guardrail';
    if (c.lighting === 'handrail') c.lighting = 'none';
  }
  if (
    !['edges', 'central'].includes(c.cablePlanes) ||
    !['semifan', 'fan', 'harp'].includes(c.cablePattern) ||
    !['portal', 'a'].includes(c.pylonShape)
  )
    throw Error('Cable-stayed bridge: select the stay planes, the stay pattern and the pylon shape.');
  // 0.11.0: towers in concrete or steel, their sections, the colour of the stays.
  if (![c.pylonMaterial, c.pylonPierMaterial].every(v => ['concrete', 'steel'].includes(v)))
    throw Error('Select concrete or steel for the towers and their piers.');
  if (!pylonSections.includes(c.pylonSection) || !['same', ...pylonSections].includes(c.pylonPierSection))
    throw Error('Select a rectangular, octagonal or round section for the towers and their piers.');
  for (const [k, name] of [['pylonAcross', 'Tower width'], ['pylonAlong', 'Tower length'], ['pylonPierAcross', 'Pier width'], ['pylonPierAlong', 'Pier length']])
    if (typeof c[k] !== 'number' || !Number.isFinite(c[k]) || (c[k] !== 0 && (c[k] < 0.8 || c[k] > 20)))
      throw Error(`${name}: enter 0.8 to 20 m, or 0 for an automatic size.`);
  if (typeof c.cableColor === 'string' && /^#[0-9a-f]{6}$/i.test(c.cableColor)) c.cableColor = c.cableColor.toUpperCase();
  if (!(c.cableColor === 'white' || Object.hasOwn(steelFinishes, c.cableColor) || /^#[0-9A-F]{6}$/.test(c.cableColor)))
    throw Error('Select a colour for the stays.');
  if (isCable(c)) {
    if (!Array.isArray(c.spans) || c.spans.length < 2) throw Error('A cable-stayed bridge needs at least two spans.');
    if (c.curved) throw Error('A cable-stayed bridge is straight: turn off the horizontal curve.');
    c.continuous = true;
    c.variableDepth = false;
    if (c.material === 'concrete' || c.material === 'tbeam') c.material = 'steel';
    if (c.trafficMode === 'cyclists') c.cablePlanes = 'edges';
    if (c.cablePlanes === 'central') {
      // One plane in the axis: a box resists torsion, and the pylon goes through the median.
      if (!['box', 'psbox'].includes(c.material)) {
        c.material = 'psbox';
        c.depth = Math.max(c.depth, 2.4);
      }
      if (c.medianType === 'none' || c.medianType === 'barrier') c.medianType = 'sidewalk';
      c.medianWidth = Math.max(c.medianWidth, CENTRAL_MEDIAN);
    }
  }
  // 0.10.0: timber decks go with steel girders and trusses. Planks are flat from edge to edge, with a timber or steel
  // railing on a timber curb, and no concrete sidewalk or median.
  if (!['dark', 'light'].includes(c.timberFinish)) c.timberFinish = 'dark';
  if (!['concrete', 'timber'].includes(c.deckType)) throw Error('Select a concrete or a timber deck.');
  if (isTimber(c) && (c.material !== 'steel' || isCable(c))) c.deckType = 'concrete';
  if (isTimber(c)) {
    if (c.crossfall === 'crown') c.crossfall = 'flat';
    c.sidewalkSide = c.sidewalkRailing = c.medianType = 'none';
    for (const k of ['leftRailing', 'rightRailing']) if (concreteTypes.includes(c[k])) c[k] = 'timber';
  }
  if (c.structureSystem === 'strutted' && c.spans.length < 3)
    throw Error('A strutted frame needs at least three spans: side span, main span between the legs, side span.');
  if (c.material === 'psbox') c.continuous = true;
  if (!['mixed', 'diesel', 'bullet', 'city'].includes(c.trainStyle)) throw Error('Select a train style.');
  if (!['natural', 'profile'].includes(c.terrainShape)) throw Error('Select a natural or profile-following terrain.');
  if (!['grass', 'fall', 'snow'].includes(c.terrainMode)) throw Error('Select summer grass, autumn or snow terrain.');
  // 0.6.6: the urban setting (lawn and Kenney buildings) is shelved; its code stays in terrain.mjs. Earlier files
  // and links open as rural.
  if (c.environment === 'urban') c.environment = 'rural';
  if (
    !['rural', 'none'].includes(c.environment) ||
    !['crest', 'constant'].includes(c.profile) ||
    typeof c.showTraffic !== 'boolean'
  )
    throw Error('Invalid environment, profile or traffic option.');
  // All entry points (controls, files, links and agent tools) enforce the same rule.
  if (c.curved && c.material === 'concrete') c.material = 'steel';
  if (typeof c.variableDepth !== 'boolean') throw Error('Invalid variable-depth option.');
  // Precast NEBT girders have a constant depth.
  if (c.material === 'concrete') c.variableDepth = false;
  if (!['round', 'square', 'rectangular'].includes(c.columnShape))
    throw Error('Select round, square or rectangular columns.');
  // Outer column spacing (centre to centre); 0 keeps the automatic 64 % of the deck width.
  if (c.columnSpread > 0 && c.columns > 1) {
    if (c.columnSpread > c.width) throw Error('Outer column spacing cannot exceed the deck width.');
    if (c.columnSpread / (c.columns - 1) < c.columnDiameter + 0.3)
      throw Error('Columns overlap: increase the outer column spacing or reduce the column size.');
  }
  if (!['blue', 'white'].includes(c.background)) throw Error('Select a blue or white background.');
  c.background = 'blue';
  if (
    !['none', 'barrier', 'sidewalk', 'grass'].includes(c.medianType) ||
    typeof c.medianWidth !== 'number' ||
    !Number.isFinite(c.medianWidth) ||
    c.medianWidth < 0.6 ||
    c.medianWidth > 12 ||
    typeof c.medianApproach !== 'boolean' ||
    !['grass', 'paved'].includes(c.medianOnBridge)
  )
    throw Error('Select a median type and an island width from 0.6 to 12 m.');
  if (c.medianType === 'grass' && c.medianWidth < 1.5) throw Error('A grass median needs an island at least 1.5 m wide.');
  if (!['none', 'straight', 'parabolic'].includes(c.gussetShape)) throw Error('Select no gusset, a straight or a parabolic gusset.');
  if (c.medianType !== 'none' && c.laneCount < 2) throw Error('A centre median needs at least two lanes.');
  if (c.material === 'psbox' && c.depth < 1.2) throw Error('Box girder depth: at least 1.2 m.');
  if (c.material === 'psbox' && c.width < 7) throw Error('A concrete box girder needs a deck at least 7 m wide.');
  if (c.variableDepth && c.pierDepth < (c.material === 'slab' ? c.slabDepth : c.depth))
    throw Error('Depth at piers must be at least the typical girder depth.');
  if (c.material === 'box') {
    if (c.boxBottomWidth > c.boxTopWidth) throw Error('Box bottom flange must not be wider than the top flange.');
    if (c.boxBottomWidth + (c.depth - 0.1) / 2 + 0.5 > c.boxTopWidth + 0.001)
      throw Error('Box top flange must cover webs rising from both bottom-flange edges; reduce bottom width or depth.');
  }
  if (c.material === 'concrete' && !depths.includes(c.depth)) throw Error('Select a standard NEBT depth.');
  if (!Array.isArray(c.spans) || c.spans.length < 1 || c.spans.length > 8) throw Error('Use 1 to 8 spans.');
  c.spans = c.spans.map((s, i) => {
    if (!s || typeof s !== 'object') throw Error(`Span ${i + 1} is invalid.`);
    const v = { length: s.length, obstacle: s.obstacle, width: s.width, elevation: s.elevation, angle: s.angle };
    for (const [k, [lo, hi]] of Object.entries({
      length: [SPAN_MIN, longestSpan(c)],
      width: [2, isCable(c) ? CABLE_SPAN_MAX : 60], // 0.10.0: a wide river under a cable-stayed span
      elevation: [-5, 15],
      angle: [35, 145],
    }))
      if (typeof v[k] !== 'number' || !Number.isFinite(v[k]) || v[k] < lo || v[k] > hi)
        throw Error(`Span ${i + 1} ${k}: enter ${lo} to ${hi}.`);
    if (!obstacleTypes.includes(v.obstacle)) throw Error(`Span ${i + 1}: select road, railway, water or open ground.`);
    return v;
  });
  // Box girder: bearings under the webs (two, or three with a centre web), set from the section at the supports.
  if (c.material === 'psbox') {
    if (!Number.isInteger(c.psboxCount) || c.psboxCount < 1 || c.psboxCount > 4)
      throw Error('Concrete box girders: 1 to 4 boxes.');
    if (c.width / c.psboxCount < 4.2)
      throw Error(`Each concrete box needs at least 4.2 m of deck: use at most ${Math.max(1, Math.floor(c.width / 4.2))} boxes or widen the deck.`);
    const bearings = bearingPositions(c);
    c.girders = bearings.length;
    c.overhang = Number((c.width / 2 + bearings[0]).toFixed(3));
  }
  if (c.girders === 1 && c.material !== 'box') throw Error('One girder is available for steel box bridges only.');
  if (
    !isConcreteDeck(c) &&
    c.girders > 1 &&
    spacing(c) < (c.material === 'concrete' ? 1.3 : c.material === 'tbeam' ? 1 : c.material === 'box' ? c.boxTopWidth + 0.2 : 0.65)
  )
    throw Error('Girders overlap: increase deck width, reduce overhang or use fewer girders.');
  if (!Object.hasOwn(raw, 'laneCount'))
    c.laneCount = Math.max(1, Math.min(2, Math.floor((c.width - 2 * roadLayout(c).barrierWidth) / c.laneWidth)));
  // 0.7.2: lane directions that no longer match the lane count go back to automatic.
  if (typeof c.laneDirections !== 'string' || c.laneDirections.length !== c.laneCount || /[^FR]/.test(c.laneDirections))
    c.laneDirections = '';
  if (c.material === 'box') {
    const gap = spacing(c) - c.boxTopWidth,
      edge = c.girders === 1 ? (c.width - c.boxTopWidth) / 2 : c.overhang - c.boxTopWidth / 2;
    if (edge < 0.35 || edge > 2.01)
      throw Error('Box edge cantilever must be 0.35 to 2.0 m; adjust box width or overhang.');
    if (c.girders > 1 && gap > 2.01) throw Error('Box girders are too far apart; increase box width or edge overhang.');
  }
  if (Math.min(roadLayout(c).leftShoulder, roadLayout(c).rightShoulder) < -0.0001)
    throw Error('Lanes, median and sidewalks exceed the deck width; reduce them or widen the deck.');
  if (c.curved && c.radius - c.width / 2 < 12)
    throw Error(`Increase the curve radius to at least ${Math.ceil(c.width / 2 + 12)} m for this deck width.`);
  if (c.curved && totalLength(c) / c.radius > 2.2)
    throw Error('Increase the curve radius: total turning angle must stay below 126 degrees.');
  // 0.9.1: no more limit on width × tan(skew) against the span (it came from the girders and blocked a 40 m wide
  // rigid frame at -18° over 15 m); the support lines stay parallel, so every span keeps its length at any offset.
  for (let i = 1; i < c.spans.length; i++)
    if (
      c.spans[i].obstacle === 'water' &&
      c.spans[i - 1].obstacle === 'water' &&
      c.spans[i].elevation !== c.spans[i - 1].elevation
    )
      throw Error('Adjacent water spans must have the same water elevation.');
  for (let i = 1; i < c.spans.length; i++)
    if (
      c.spans[i].obstacle === 'water' &&
      c.spans[i - 1].obstacle === 'water' &&
      c.spans[i].angle !== c.spans[i - 1].angle
    )
      throw Error('Adjacent water spans must have the same river direction.');
  for (let i = 0; i < c.spans.length; i++) {
    const s = c.spans[i];
    if ((s.obstacle === 'road' || s.obstacle === 'rail') && s.width / Math.sin(rad(s.angle)) > s.length - Math.min(3, 0.3 * s.length))
      throw Error(`Span ${i + 1}: the crossing is too wide for this span and angle.`);
  }
  for (let i = 0; i < c.spans.length; i++)
    if (clearance(c, i) < 0.3)
      throw Error(`Span ${i + 1}: raise the bridge or lower the obstacle; it intersects the structure.`);
  // Limit end slopes for a readable concept model, without suggesting design compliance.
  if (c.profile === 'crest' && (4 * c.rise) / totalLength(c) > 0.12)
    throw Error('Reduce crest rise for this bridge length.');
  c.phases = cleanPhases(c.phases);
  c.twin = cleanTwin(c.twin, c);
  c.options = cleanOptions(c.options, c);
  return c;
}
// 0.9.1: a horizontal curve runs over the whole road, bridge and approaches (the approaches used to leave on tangents).
// The arc is centred on the bridge and stops at ±ARC_TURN rad from its middle (or at the bridge ends when the bridge
// alone turns more), then the road goes on along tangents: a small radius never winds the road onto itself.
const ARC_TURN = 1.1;
export const arcHalf = c => {
  const L = totalLength(c);
  return Math.max(L / 2, Math.min(L / 2 + c.approach + 18, ARC_TURN * c.radius));
};
export function frame(c, s, u = 0) {
  c = c.$line ?? c; // 0.10.0: see parts.mjs
  const L = totalLength(c);
  if (c.curved && Math.abs(s - L / 2) > arcHalf(c)) {
    const end = L / 2 + Math.sign(s - L / 2) * arcHalf(c),
      f = frame(c, end, u);
    return { ...f, x: f.x + (s - end) * f.tx, z: f.z + (s - end) * f.tz };
  }
  const t = c.curved ? (s - totalLength(c) / 2) / c.radius : 0,
    d = c.direction;
  const tx = Math.cos(t),
    tz = d * Math.sin(t),
    nx = -tz,
    nz = tx;
  return {
    x: (c.curved ? c.radius * Math.sin(t) : s - totalLength(c) / 2) + nx * u,
    z: (c.curved ? d * c.radius * (1 - Math.cos(t)) : 0) + nz * u,
    tx,
    tz,
    nx,
    nz,
  };
}
export function alignmentStation(c, x, z) {
  return alignmentInverse(c)(x, z).s;
}
// 0.9.1: (x, z) -> { s, u }: station and offset (to the right) of a scene point, the inverse of frame() over the arc
// and its tangents. Built once per configuration for hot loops (no frame() call per point).
const inverses = new WeakMap();
export function alignmentInverse(c) {
  // cached per configuration object (a rebuild gets a new one): hot callers call alignmentStation per point
  let inv = inverses.get(c);
  if (!inv || inv.key !== `${c.curved} ${c.radius} ${c.direction} ${c.approach} ${totalLength(c)}`)
    inverses.set(c, (inv = { key: `${c.curved} ${c.radius} ${c.direction} ${c.approach} ${totalLength(c)}`, fn: makeInverse(c) }));
  return inv.fn;
}
function makeInverse(c) {
  const L = totalLength(c);
  if (!c.curved) return (x, z) => ({ s: x + L / 2, u: z });
  const h = arcHalf(c),
    R = c.radius,
    D = c.direction,
    a = frame(c, L / 2 - h),
    b = frame(c, L / 2 + h);
  return (x, z) => {
    const before = (x - a.x) * a.tx + (z - a.z) * a.tz,
      after = (x - b.x) * b.tx + (z - b.z) * b.tz,
      s = before < 0 ? L / 2 - h + before : after > 0 ? L / 2 + h + after : Math.atan2(x, R - D * z) * R + L / 2,
      t = (Math.min(Math.max(s, L / 2 - h), L / 2 + h) - L / 2) / R;
    // frame at the clamped station: point (R sin t, D R (1 - cos t)), normal (-D sin t, cos t)
    return { s, u: (x - R * Math.sin(t)) * -D * Math.sin(t) + (z - D * R * (1 - Math.cos(t))) * Math.cos(t) };
  };
}
export function profile(c, s) {
  c = c.$profile ?? c;
  const L = totalLength(c);
  if (c.profile === 'constant') return c.elevation + (s * c.grade) / 100;
  // Tangent extensions keep the short approaches continuous at both ends.
  if (s < 0) return c.elevation + (4 * c.rise * s) / L;
  if (s > L) return c.elevation - (4 * c.rise * (s - L)) / L;
  return c.elevation + (4 * c.rise * s * (L - s)) / (L * L);
}
// 0.10.0: the solutions are kept per configuration: every vertex of a girder asks again for the same few support lines.
const solved = new WeakMap();
export function supportStation(c, station, u) {
  c = c.$line ?? c;
  const k = Math.tan(rad(c.skew));
  if (!c.curved) return station + u * k;
  const L = totalLength(c);
  let memo = solved.get(c);
  if (!memo || memo.L !== L || memo.R !== c.radius || memo.D !== c.direction || memo.A !== c.approach || memo.S !== c.skew)
    solved.set(c, (memo = { L, R: c.radius, D: c.direction, A: c.approach, S: c.skew, lines: new Map() }));
  let line = memo.lines.get(u);
  if (!line) memo.lines.set(u, (line = new Map()));
  let s = line.get(station);
  if (s === undefined) line.set(station, (s = solveStation(c, station, u, k)));
  return s;
}
function solveStation(c, station, u, k) {
  const f = frame(c, station),
    residual = s => {
      const p = frame(c, s, u);
      return (p.x - f.x) * (f.tx - k * f.nx) + (p.z - f.z) * (f.tz - k * f.nz);
    };
  let s = station + u * k;
  for (let j = 0; j < 6; j++) {
    const r = residual(s);
    if (Math.abs(r) < 1e-10) break;
    const derivative = (residual(s + 0.001) - residual(s - 0.001)) / 0.002;
    s -= r / derivative;
  }
  return s;
}
export function girderTop(c, i, s, u = 0) {
  if (isBuried(c)) return profile(c, s) - c.fillDepth;
  if (isConcreteDeck(c)) return profile(c, s) - c.asphalt;
  if (c.material === 'tbeam') return profile(c, s) - c.asphalt - c.deck; // cast with the slab: no haunch
  // The conceptual beams follow the longitudinal profile. Level NEBT / I-girder flanges need a small
  // crossfall allowance so every point of the concrete haunch remains between 20 and 120 mm.
  const halfFlange = c.material === 'concrete' ? 0.6 : c.material === 'steel' ? 0.25 : 0,
    offsets = [-halfFlange, 0, halfFlange].map(v => crossAt(c, u + v) - crossAt(c, u));
  // 0.11.0: the planks rest on the flange itself (no nailing strip any more), a few millimetres lower on a cross slope.
  if (isTimber(c)) return profile(c, s) - plankDepth(c) - Math.max(...offsets.map(v => -v));
  const haunch = Math.max(0.02 - Math.min(...offsets), Math.min(0.12 - Math.max(...offsets), c.haunch));
  return profile(c, s) - c.asphalt - c.deck - haunch;
}
export function clearance(c, i) {
  const ss = stations(c),
    a = ss[i],
    b = ss[i + 1];
  const edgeStations = [a, b].flatMap(s => [-c.width / 2, c.width / 2].map(u => supportStation(c, s, u)));
  const depth = (c.variableDepth ? c.pierDepth : c.material === 'slab' ? c.slabDepth : c.depth) + (hasGussets(c) ? c.gussetHeight : 0);
  // Railways: clearance above the 0.5 m ballast bed (sleeper level), not the surrounding ground.
  const obstacleTop = c.spans[i].elevation + (c.spans[i].obstacle === 'rail' ? RAIL_BED : 0);
  return Math.min(...edgeStations.map(s => girderTop(c, i, s))) + (isBuried(c) ? 0 : lowestCross(c)) - depth - 0.2 - obstacleTop;
}
// Smooth bottom-flange haunches, measured from each girder's skewed pier intersection. 0.9.0: a rigid frame also
// deepens at its abutments, and its gussets are added under the slab at the wall faces.
export function girderDepth(c, s, u = 0) {
  const typical = c.material === 'slab' ? c.slabDepth : c.depth;
  return (c.variableDepth ? haunchedDepth(c, s, u, typical) : typical) + gussetDepth(c, s, u);
}
function haunchedDepth(c, s, u, typical) {
  c = c.$haunch ?? c;
  const bearingZone = 0.7; // Bearings are 0.5 m from supports; 0.3–0.7 m spans 400 mm above each pad.
  if (c.spans.length === 1) {
    const L = totalLength(c),
      reach = (L * c.taper) / 100,
      near = Math.min(s, L - s),
      t = Math.max(0, (near - bearingZone) / Math.max(0.001, reach - bearingZone));
    return typical + (c.pierDepth - typical) * (t < 1 ? (1 - t) ** 2 : 0);
  }
  // Each half-haunch is tangent to the shallow soffit at its outer end,
  // with maximum depth at the actual skewed pier intersection.
  const ss = stations(c),
    frame = isFrame(c);
  let factor = 0;
  for (let j = frame ? 0 : 1; j < (frame ? ss.length : ss.length - 1); j++) {
    const pier = supportStation(c, ss[j], u),
      next = ss[j + (s <= pier ? -1 : 1)];
    // Past the end of a frame (over the abutment wall): full depth.
    if (next === undefined) {
      factor = 1;
      continue;
    }
    const reach = (Math.abs(supportStation(c, next, u) - pier) * c.taper) / 100;
    const t = Math.max(0, (Math.abs(s - pier) - bearingZone) / Math.max(0.001, reach - bearingZone));
    factor = Math.max(factor, t < 1 ? (1 - t) ** 2 : 0);
  }
  return typical + (c.pierDepth - typical) * factor;
}
// 0.9.0: gussets of a solid-slab rigid frame, at the abutment walls (1.8 m seat) and at wall piers (column piers have
// none: a full-width gusset would hang in the air between the columns).
export const ABUTMENT_SEAT = 1.8;
export const hasGussets = c => isFrame(c) && c.material === 'slab' && c.gussetShape !== 'none';
const gussetPier = c => ['wall', 'hammerhead'].includes(c.pierType);
export function gussetDepth(c, s, u = 0) {
  if (!hasGussets(c)) return 0;
  const ss = stations(c),
    last = ss.length - 1,
    H = c.gussetHeight,
    Lg = c.gussetLength;
  let extra = 0;
  ss.forEach((station, j) => {
    const end = j === 0 || j === last;
    if (!end && !gussetPier(c)) return;
    const at = supportStation(c, station, u),
      half = end ? ABUTMENT_SEAT / 2 : c.wallThickness / 2,
      // Distance from the wall face, on the span side; over (or behind) the wall it is negative.
      d = (end ? (j === 0 ? s - at : at - s) : Math.abs(s - at)) - half;
    if (d >= Lg) return;
    const t = Math.max(0, d) / Lg;
    extra = Math.max(extra, H * (c.gussetShape === 'parabolic' ? (1 - t) ** 2 : 1 - t));
  });
  return extra;
}
// Stations (centre line) where the soffit of a frame breaks: wall faces and gusset ends, for the sweeps.
export function gussetBreaks(c) {
  if (!hasGussets(c)) return [];
  const ss = stations(c),
    last = ss.length - 1;
  return ss.flatMap((station, j) => {
    const end = j === 0 || j === last;
    if (!end && !gussetPier(c)) return [];
    const half = end ? ABUTMENT_SEAT / 2 : c.wallThickness / 2,
      sides = j === 0 ? [1] : j === last ? [-1] : [-1, 1];
    return sides.flatMap(k => [station + k * half, station + k * (half + c.gussetLength)]);
  });
}
export function setClearance(c, i, value) {
  if (!Number.isFinite(value) || value < 0.3 || value > 85) throw Error('Clearance: enter 0.3 to 85 m.');
  const elevation = c.spans[i].elevation + clearance(c, i) - value;
  let a = i,
    b = i;
  if (c.spans[i].obstacle === 'water') {
    while (a > 0 && c.spans[a - 1].obstacle === 'water') a--;
    while (b < c.spans.length - 1 && c.spans[b + 1].obstacle === 'water') b++;
  }
  for (let j = a; j <= b; j++) c.spans[j].elevation = elevation;
  return c;
}
export function waterGroups(c) {
  const groups = [],
    ss = stations(c);
  c.spans.forEach((s, i) => {
    if (s.obstacle !== 'water') return;
    const last = groups.at(-1);
    if (last && last.endIndex === i - 1) {
      last.end = ss[i + 1];
      last.endIndex = i;
    } else
      groups.push({
        start: ss[i],
        end: ss[i + 1],
        startIndex: i,
        endIndex: i,
        elevation: s.elevation,
        angle: s.angle,
        width: s.width,
      });
  });
  return groups;
}
export function encodeConfig(c, camera) {
  return encodeURIComponent(JSON.stringify({ config: linkConfig(c), camera }));
}
export function decodeConfig(hash) {
  if (hash.length > 24000) throw Error('The shared configuration is too large.');
  const data = JSON.parse(decodeURIComponent(hash.replace(/^#/, '')));
  return { config: validate(data.config ?? data), camera: data.camera };
}

export function vehicleFits(c, s, u, halfLength, halfWidth) {
  const f = frame(c, s, u),
    layout = roadLayout(c),
    L = totalLength(c);
  if (!layout.laneCenters.length) return false;
  const lane = layout.laneCenters.reduce((a, b) => (Math.abs(a - u) < Math.abs(b - u) ? a : b)),
    laneMin = lane - c.laneWidth / 2,
    laneMax = lane + c.laneWidth / 2;
  for (const dx of [-halfLength, 0, halfLength]) {
    const extents = [];
    for (const du of [-halfWidth, halfWidth]) {
      const x = f.x + dx * f.tx + du * f.nx,
        z = f.z + dx * f.tz + du * f.nz;
      const q = alignmentStation(c, x, z);
      const centre = frame(c, q),
        across = (x - centre.x) * centre.nx + (z - centre.z) * centre.nz;
      if (
        across < Math.max(layout.roadMin + 0.08, laneMin + 0.04) ||
        across > Math.min(layout.roadMax - 0.08, laneMax - 0.04)
      )
        return false;
      extents.push(across);
      const start = supportStation(c, 0, across) - c.approach - 18,
        end = supportStation(c, L, across) + c.approach + 18;
      if (q < start || q > end) return false;
    }
    if (
      layout.medianWidth &&
      Math.min(...extents) < layout.medianMax + 0.08 &&
      Math.max(...extents) > layout.medianMin - 0.08
    )
      return false;
  }
  return true;
}
