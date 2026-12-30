// BridgeSketch 3D · Realistic vehicles (0.12.0): CC0 meshes reworked in Blender (models/VEHICLE_CREDITS.md). One mesh and
// one material per body; the paint colour is applied in the shader through a mask kept in the alpha of the colour map.
// Loaded in the background: until then, or if a file is missing, vehicles.mjs keeps the procedural models.
import * as T from 'three';

// Seconds of moving traffic, advanced by animateTraffic (traffic.mjs).
export const wheelClock = { value: 0 };
const base = new URL('../models/vehicles/', import.meta.url);
const kit = {}; // body name → { geometry, size, map, orm, normalMap, glow }
export const vehicleBodies = kit;
export const hasBody = (...names) => names.every(n => kit[n]);

// vehicles.bin, per body: int16×3 positions (1/4000 m), int8×3 normals + wheel index, uint16×2 UVs, uint16 indices.
export function installVehicles(manifest, bin, textures = {}) {
  for (const [name, m] of Object.entries(manifest)) {
    const n = m.vertices;
    let at = m.offset;
    const p = new Int16Array(bin, at, n * 3);
    at += Math.ceil((n * 6) / 4) * 4;
    const nw = new Int8Array(bin, at, n * 4);
    at += n * 4;
    const uv = new Uint16Array(bin, at, n * 2);
    at += n * 4;
    const index = new Uint16Array(bin, at, m.indices),
      position = new Float32Array(n * 3),
      normal = new Float32Array(n * 3),
      wheel = new Float32Array(n * 3); // axle (x, y), 1 / tyre radius (0 = not a wheel)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        position[i * 3 + j] = p[i * 3 + j] / 4000;
        normal[i * 3 + j] = nw[i * 4 + j] / 127;
      }
      const w = m.wheels[nw[i * 4 + 3] - 1];
      if (w) wheel.set([w[0], w[1], 1 / w[2]], i * 3);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2, true));
    geometry.setAttribute('wheel', new T.BufferAttribute(wheel, 3));
    geometry.setIndex(new T.BufferAttribute(index, 1));
    kit[name] = { geometry, size: m.size, map: null, orm: null, normalMap: null, glow: null, ...textures[name] };
  }
}

let loading = null;
// Resolves to true once the vehicles are ready, false when they cannot be loaded.
export function loadVehicles() {
  return (loading ??= (async () => {
    const get = async file => {
      const r = await fetch(new URL(file, base));
      if (!r.ok) throw Error(`${file}: ${r.status}`);
      return r;
    };
    const [manifest, bin] = await Promise.all([get('vehicles.json').then(r => r.json()), get('vehicles.bin').then(r => r.arrayBuffer())]),
      loader = new T.TextureLoader(),
      texture = async (file, srgb = false) => {
        const t = await loader.loadAsync(new URL(`${file}.webp`, base).href);
        if (srgb) t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
      },
      textures = {};
    await Promise.all(
      Object.keys(manifest).map(async k => {
        const [map, orm, normalMap, glow] = await Promise.all([texture(`${k}_color`, true), texture(`${k}_orm`), texture(`${k}_normal`), texture(`${k}_glow`, true)]);
        textures[k] = { map, orm, normalMap, glow };
      }),
    );
    installVehicles(manifest, bin, textures);
    return true;
  })().catch(error => {
    console.warn('Realistic vehicles unavailable, procedural models used:', error);
    return false;
  }));
}

const materials = new Map();
let glowLevel = 0.35;
// One material per body, colour and speed: they all share one shader program, only the uniforms differ.
function material(name, paint, kmh) {
  const key = `${name} ${paint.color.getHexString()} ${kmh}`;
  if (materials.has(key)) return materials.get(key);
  const t = kit[name],
    m = new T.MeshPhysicalMaterial({
      map: t.map,
      roughnessMap: t.orm,
      metalnessMap: t.orm,
      clearcoatMap: t.orm, // red channel = paint mask
      normalMap: t.normalMap,
      emissiveMap: t.glow,
      emissive: '#ffffff',
      emissiveIntensity: glowLevel,
      roughness: 1,
      metalness: 1,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
    });
  m.name = `Vehicle ${name}`;
  const uniforms = { bodyPaint: { value: paint.color }, wheelClock, wheelSpeed: { value: kmh / 3.6 } };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 wheel;uniform float wheelClock,wheelSpeed;\n' +
          'mat2 wheelTurn(){float a=-wheelClock*wheelSpeed*wheel.z;float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}',
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif(wheel.z>0.)objectNormal.xy=wheelTurn()*objectNormal.xy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif(wheel.z>0.)transformed.xy=wheel.xy+wheelTurn()*(transformed.xy-wheel.xy);');
    // Painted texels: grey shading (0.604 = plain, linear) × body colour. Alpha .5 = no paint, 1 = paint.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 bodyPaint;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {float k=smoothstep(.15,.85,texture2D(map,vMapUv).a*2.-1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,bodyPaint*min(1.35,dot(diffuseColor.rgb,vec3(.333))/.604),k);diffuseColor.a=opacity;}`,
      );
  };
  m.customProgramCacheKey = () => 'bridgesketch-vehicle-0120';
  materials.set(key, m);
  sources.set(m, { name, paint });
  return m;
}
const sources = new WeakMap();
// GLB export: the shader paint baked into an ordinary colour texture (one per body and colour), null for other materials.
export function exportMaterial(m, cache) {
  const source = sources.get(m);
  if (!source?.name) return null;
  const { name, paint } = source,
    key = `${name} ${paint.color.getHexString()}`;
  if (cache.has(key)) return cache.get(key);
  const N = 512,
    canvas = document.createElement('canvas'),
    context = canvas.getContext('2d', { willReadFrequently: true }),
    { map, orm, normalMap } = kit[name],
    body = paint.color.toArray(),
    linear = Array.from({ length: 256 }, (_, i) => new T.Color().setRGB(i / 255, 0, 0, T.SRGBColorSpace).r),
    encode = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
  canvas.width = canvas.height = N;
  context.drawImage(map.image, 0, 0, N, N);
  const image = context.getImageData(0, 0, N, N),
    d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = T.MathUtils.smoothstep((d[i + 3] / 255) * 2 - 1, 0.15, 0.85),
      rgb = [linear[d[i]], linear[d[i + 1]], linear[d[i + 2]]],
      shade = Math.min(1.35, (rgb[0] + rgb[1] + rgb[2]) / 3 / 0.604);
    for (let j = 0; j < 3; j++) d[i + j] = encode(rgb[j] + (body[j] * shade - rgb[j]) * k);
    d[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const out = new T.MeshStandardMaterial({ map: texture, roughnessMap: orm, metalnessMap: orm, normalMap, roughness: 1, metalness: 1 });
  out.name = m.name;
  cache.set(key, out);
  return out;
}

export function bodyMesh(name, paint, x = 0) {
  const mesh = new T.Mesh(kit[name].geometry, material(name, paint, 30));
  mesh.position.x = x;
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData = { sharedGeometry: true, noBatch: true };
  // Not in userData: the paint material does not belong in an exported file.
  bodies.set(mesh, { name, paint });
  return mesh;
}
const bodies = new WeakMap();
export const isBody = mesh => bodies.has(mesh);
export function setBodySpeed(mesh, kmh) {
  const { name, paint } = bodies.get(mesh);
  mesh.material = material(name, paint, Math.round(kmh));
}
// Head and tail lamps: a faint glow by day, bright after dusk.
export function setBodyLights(level) {
  glowLevel = 0.35 + 3 * level;
  for (const m of materials.values()) m.emissiveIntensity = glowLevel;
}
