// BridgeSketch 3D · Vehicles, trains and cyclists: placement and animation.
import * as T from 'three';
import {
  addRoofAccessory,
  createContactShadow,
  createVehicleModel,
  vehicleDimensions,
  vehiclePaint,
  vehicleRandom,
  wheelClock,
} from './vehicles.mjs';
import { crossAt, frame, profile, totalLength, vehicleFits } from './geometry.mjs';

// 0.7.2: each vehicle remembers the bridge it runs on. A scene with two bridges animated every vehicle with the
// configuration of bridge A: the traffic of bridge B kept the grade (and length) of A.
const owner = new WeakMap();
// extra.path: { min, max, lift } keeps a rider on a sidewalk (u limits, height above the road); extra.speed in km/h.
// 0.9.1: extra.fitAt: station of the lane check when s lies on a road that continues the approach.
export function vehicle(parent, m, c, s, u, type, forward = true, road, extra = {}) {
  if (!c.showTraffic) return;
  if (type === 'car') type = 'sedan';
  let dimensions = vehicleDimensions(type);
  const path = extra.path ?? null,
    fits = d =>
      road
        ? Math.abs(u) + d.halfWidth <= road.width / 2 - 0.2
        : path
          ? u - d.halfWidth >= path.min - 1e-6 && u + d.halfWidth <= path.max + 1e-6
          : vehicleFits(c, extra.fitAt ?? s, u, d.halfLength, d.halfWidth);
  if (!fits(dimensions)) {
    if (path) return;
    type = c.trafficMode === 'cyclists' && !road ? 'cyclist' : 'sedan';
    dimensions = vehicleDimensions(type);
    if (!fits(dimensions)) return;
  }
  // Deterministic per-vehicle identity: curated paint (mostly white / black / grey / silver), small size variety,
  // occasional roof box or rack. All geometry and materials are shared between vehicles.
  const n = Math.floor(s * 3 + u * 7 + c.seed),
    group = createVehicleModel(type, vehiclePaint(n, type), m, vehicleRandom(n, 6));
  if (['sedan', 'suv', 'hatchback', 'pickup', 'van'].includes(type)) {
    const lateral = 0.99 + 0.025 * vehicleRandom(n, 2);
    group.scale.set(lateral, 0.965 + 0.065 * vehicleRandom(n, 3), lateral);
    addRoofAccessory(group, type, vehicleRandom(n, 4));
  }
  if (type !== 'train') group.add(createContactShadow(group.userData.length ?? dimensions.length, dimensions.width));
  const route = {
    s,
    u,
    type,
    forward,
    road: road ?? null,
    halfLength: dimensions.halfLength,
    halfWidth: dimensions.halfWidth,
    speed: extra.speed ?? (type === 'cyclist' ? 17 : c.trafficSpeed ?? 50),
    path,
  };
  group.userData.route = route;
  owner.set(group, c);
  positionVehicle(group, c);
  parent.userData.vehicles ??= [];
  parent.userData.vehicles.push({ ...route, road: !!road });
  let traffic = parent.children.find(o => o.name === 'Traffic');
  if (!traffic) {
    traffic = new T.Group();
    traffic.name = 'Traffic';
    parent.add(traffic);
  }
  traffic.add(group);
  return group;
}

// 0.9.1: one lane of the run [start, end] filled at `density` vehicles per km: about evenly spaced (±25 %), never closer
// than their half lengths + 4 m, across the wrap from the last vehicle back to the first too (equal speeds in a lane
// keep these gaps). kind(k) gives the type of the k-th vehicle, roll(n) a number in [0, 1).
export function laneFill(start, end, density, kind, roll, max = Infinity) {
  const out = [];
  if (!(density > 0) || !(end - start > 12)) return out;
  const gap = 1000 / density,
    half = type => vehicleDimensions(type === 'car' ? 'sedan' : type).halfLength;
  let s = start + Math.min(gap, end - start) * roll(0);
  for (let k = 0; out.length < max; k++) {
    const type = kind(k),
      h = half(type),
      prev = out.at(-1);
    if (prev) s = Math.max(s, prev.s + prev.h + h + 4);
    // the wrap: room behind the first vehicle once this one runs past the end of the run
    if (s + h > end || (out.length && out[0].s - start + (end - s) < out[0].h + h + 4)) break;
    out.push({ s, type, h });
    s += gap * (0.75 + 0.5 * roll(k + 1));
  }
  return out;
}
// 0.9.1: speeds in km/h: the chosen traffic speed on the right-hand lane, +5 km/h for each lane to its left in the
// same direction (rank 0 = right-hand lane).
export const rankSpeed = (c, rank) => (c.trafficSpeed ?? 50) + 5 * rank;

export function positionVehicle(group, c) {
  const { s, u, forward, road, halfLength, halfWidth, verticalOffset = 0 } = group.userData.route;
  // 0.6.9: imported road follows a polyline and the sampled terrain, including its local grade.
  if(road?.sample) {
    const p=road.sample(s,u),a=road.sample(s-.5,u),b=road.sample(s+.5,u),left=road.sample(s,u-.5),right=road.sample(s,u+.5),dir=forward?1:-1;
    group.position.set(p.x,p.y+.025+verticalOffset,p.z);group.rotation.order='YZX';
    group.rotation.set(-Math.atan(right.y-left.y)*dir,-Math.atan2(p.tz,p.tx)+(forward?0:Math.PI),Math.atan2(b.y-a.y,Math.hypot(b.x-a.x,b.z-a.z))*dir);
    group.visible=Math.abs(s)<=road.halfLength-halfLength;return;
  }
  // 0.7.1: past the end of an approach that continues along a drawn road (route.ext, see demLinks), the vehicle follows
  // that road: same lane offset u, the level and heading of the link.
  const ext = group.userData.route.ext;
  if (ext && !road) {
    const reach = c.approach + 18,
      L = totalLength(c),
      link = s < -reach ? ext.start : s > L + reach ? ext.end : null;
    if (link) {
      const at = q => link.sample(q < 0 ? -reach - q : q - L - reach, u),
        p = at(s),
        a = at(s - 0.5),
        b = at(s + 0.5),
        dir = forward ? 1 : -1;
      group.position.set(p.x, p.y + 0.025 + verticalOffset, p.z);
      group.rotation.order = 'YZX';
      group.rotation.set(group.userData.roll ?? 0, -Math.atan2(p.tz, p.tx) + (forward ? 0 : Math.PI), Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z) || 1) * dir);
      group.visible = (s < 0 ? -reach - s : s - L - reach) <= link.length - halfLength;
      return;
    }
  }
  // Bank the body onto the crossfall (about the 1.8 m axle track) so the wheels sit flush on the deck instead of
  // floating on the low side; trains and flat carriageways stay level. Constant for a vehicle, so computed once.
  if (group.userData.roll === undefined) {
    const slope = road
      ? group.userData.route.type === 'train'
        ? 0
        : -0.02 * Math.sign(u)
      : (crossAt(c, u + 0.9) - crossAt(c, u - 0.9)) / 1.8;
    group.userData.roll = -Math.atan(slope) * (forward ? 1 : -1);
  }
  const f = road
    ? { x: road.x + road.dx * s + road.nx * u, z: road.z + road.dz * s + road.nz * u, tx: road.dx, tz: road.dz }
    : frame(c, s, u);
  // Deck vehicles ride on the crossfall; crossing-road vehicles on the 2 % crown (not trains on their ballast).
  const path = group.userData.route.path,
    lift = road ? (group.userData.route.type === 'train' ? 0 : -0.02 * Math.abs(u)) : crossAt(c, u) + (path?.lift ?? 0);
  group.position.set(f.x, (road ? road.elevation : profile(c, s)) + lift + 0.025 + verticalOffset, f.z);
  group.rotation.order = 'YZX'; // yaw, then pitch (grade), then roll (crossfall) in the vehicle's own axes
  group.rotation.set(
    group.userData.roll,
    -Math.atan2(f.tz, f.tx) + (forward ? 0 : Math.PI),
    Math.atan(road ? 0 : (profile(c, s + 0.1) - profile(c, s - 0.1)) / 0.2) * (forward ? 1 : -1),
  );
  group.visible = road
    ? group.userData.route.type === 'train'
      ? Math.abs(s) <= road.halfLength + halfLength
      : Math.abs(s) <= road.halfLength - halfLength
    : path
      ? s >= -c.approach - 17 && s <= totalLength(c) + c.approach + 17
      : vehicleFits(c, s, u, halfLength, halfWidth) ||
        // 0.7.1: no blink where the approach hands over to its continuation
        (!!ext?.start && s < 0 && s >= -c.approach - 18) ||
        (!!ext?.end && s > totalLength(c) && s <= totalLength(c) + c.approach + 18);
}

export function animateTraffic(model, dt) {
  if (!model.config.movingTraffic || !model.config.showTraffic || !Number.isFinite(dt) || dt <= 0) return;
  wheelClock.value = (wheelClock.value + dt) % 3600; // 0.8.0: wheels roll only while the traffic moves
  for (const group of model.vehicles) {
    const c = owner.get(group) ?? model.config;
    // 0.6.6: a vehicle Sketchy bonked in free roam flies on its own for a few seconds.
    if (group.userData.bonked) continue;
    // 0.9.1: one wrap range per lane, whatever the vehicle length (laneFill spaces the vehicles over exactly this range);
    // a vehicle that overhangs the end of its road is hidden by positionVehicle. The range used to shrink by each
    // vehicle's half length: long and short vehicles of a lane wrapped with different periods and ran into each other.
    const r = group.userData.route,
      reach = r.road ? r.road.halfLength + (r.type === 'train' ? r.halfLength : 0) : c.approach + 17;
    const gap = r.offscreenGap ?? 0,
      // 0.7.1: deck traffic runs to the far end of the roads that continue the approaches
      more = (link, plain) => (!r.road && link ? c.approach + 18 + link.length : plain),
      start = r.road ? -reach - (r.forward ? 0 : gap) : -more(r.ext?.start, reach),
      end = r.road ? reach + (r.forward ? gap : 0) : totalLength(c) + more(r.ext?.end, reach),
      range = end - start;
    if (range <= 0) continue;
    // Equal speeds preserve spacing in each lane; traffic wraps at the scenery edge.
    const step = (dt * (r.speed ?? c.trafficSpeed ?? 50)) / 3.6;
    r.s = start + ((((r.s + (r.forward ? 1 : -1) * step - start) % range) + range) % range);
    positionVehicle(group, c);
    // Cyclists pedal and their wheels turn with the distance travelled.
    if (group.userData.pose) {
      r.travel = (r.travel ?? 0) + step;
      group.userData.pose(r.travel);
    }
  }
}
