// BridgeSketch 3D · Pedestrians and cyclists (0.13.0): MakeHuman characters (CC0) and bicycles modelled in Blender
// (models/PEOPLE_CREDITS.md). One mesh and one material per person. The gait is a texture of bone matrices read in the
// vertex shader, and its phase is the distance along the heading: steps, pedals and wheels follow the ground, cost
// nothing on the CPU and stop with the traffic.
import * as T from 'three';

const base = new URL('../models/people/', import.meta.url);
const kit = {}; // walker1… / rider1… → { geometry, map, bones, manifest }
const kinds = prefix => Object.keys(kit).filter(k => k.startsWith(prefix));
export const hasPeople = () => kinds('walker').length > 0 && kinds('rider').length > 0;

// people.bin, per person: int16×3 positions (1/8000 m), int8×3 normals + roughness, uint16×2 UVs, uint8×4 joints
// (250 / 251 = rear / front wheel), uint8×4 weights, uint16 indices, float32 frames × bones × 3×4 matrices.
export function installPeople(manifest, bin, textures = {}) {
  for (const [name, m] of Object.entries(manifest)) {
    const n = m.vertices;
    let at = m.offset;
    const take = (Type, count) => {
      const a = new Type(bin, at, count);
      at += Math.ceil(a.byteLength / 4) * 4;
      return a;
    };
    const p = take(Int16Array, n * 3),
      nr = take(Int8Array, n * 4),
      uv = take(Uint16Array, n * 2),
      joints = take(Uint8Array, n * 4),
      weights = take(Uint8Array, n * 4),
      index = take(Uint16Array, m.indices),
      frames = take(Float32Array, m.frames * m.bones * 12);
    const geometry = new T.BufferGeometry(),
      normal = new Float32Array(n * 3),
      finish = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) normal[i * 3 + j] = nr[i * 4 + j] / 127;
      finish[i] = nr[i * 4 + 3] / 127;
    }
    geometry.setAttribute('position', new T.BufferAttribute(Float32Array.from(p, v => v / 8000), 3));
    geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2, true));
    geometry.setAttribute('finish', new T.BufferAttribute(finish, 1));
    geometry.setAttribute('joints', new T.BufferAttribute(joints, 4));
    geometry.setAttribute('weights', new T.BufferAttribute(weights, 4, true));
    geometry.setIndex(new T.BufferAttribute(index, 1));
    geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.35); // the stored pose is not the drawn one
    geometry.boundingBox = new T.Box3(new T.Vector3(-1, 0, -0.45), new T.Vector3(1, 1.95, 0.45));
    // Half floats filter linearly everywhere in WebGL 2: the driver blends two frames of the cycle.
    const bones = new T.DataTexture(Uint16Array.from(frames, T.DataUtils.toHalfFloat), m.bones * 3, m.frames, T.RGBAFormat, T.HalfFloatType);
    bones.magFilter = bones.minFilter = T.LinearFilter;
    bones.wrapT = T.RepeatWrapping;
    bones.needsUpdate = true;
    kit[name] = { geometry, map: textures[name] ?? null, bones, frames, manifest: m, shift: Object.keys(manifest).indexOf(name) * 0.37 };
  }
}

let loading = null;
// Resolves to true once the people are ready, false when they cannot be loaded (cyclists: procedural; no pedestrians).
export function loadPeople() {
  return (loading ??= (async () => {
    const get = async file => {
      const r = await fetch(new URL(file, base));
      if (!r.ok) throw Error(`${file}: ${r.status}`);
      return r;
    };
    const [manifest, bin] = await Promise.all([get('people.json').then(r => r.json()), get('people.bin').then(r => r.arrayBuffer())]),
      loader = new T.TextureLoader(),
      textures = {};
    await Promise.all(
      Object.keys(manifest).map(async k => {
        const t = (textures[k] = await loader.loadAsync(new URL(`${k}.webp`, base).href));
        t.colorSpace = T.SRGBColorSpace;
        t.flipY = false;
        t.premultiplyAlpha = false;
        t.anisotropy = 4;
      }),
    );
    installPeople(manifest, bin, textures);
    return true;
  })().catch(error => {
    console.warn('People unavailable:', error);
    return false;
  }));
}

const HEAD = `#include <common>
attribute vec4 joints,weights;attribute float finish;uniform sampler2D bones;uniform vec4 gait;uniform vec3 axles[2];varying float vFinish;
mat4 poseMatrix(){
  vec3 f=normalize(modelMatrix[0].xyz);float d=dot(modelMatrix[3].xyz,f);mat4 m=mat4(0.);
  if(joints.x>249.){vec3 w=joints.x>250.5?axles[1]:axles[0];float a=-d/w.z,c=cos(a),s=sin(a);
    m=mat4(c,s,0.,0.,-s,c,0.,0.,0.,0.,1.,0.,w.x-c*w.x+s*w.y,w.y-s*w.x-c*w.y,0.,1.);
  }else{float v=d/gait.x+gait.y+.5/gait.z,e=1./gait.w;
  for(int i=0;i<4;i++){float k=weights[i];if(k>0.){float x=(joints[i]*3.+.5)*e;
    m+=k*transpose(mat4(texture2D(bones,vec2(x,v)),texture2D(bones,vec2(x+e,v)),texture2D(bones,vec2(x+2.*e,v)),vec4(0.,0.,0.,1.)));}}}
  return m;}`;
function patch(shader, name) {
  const { bones, manifest: m, shift } = kit[name];
  shader.uniforms.bones = { value: bones };
  shader.uniforms.gait = { value: new T.Vector4(m.cycle, shift, m.frames, m.bones * 3) };
  shader.uniforms.axles = { value: (m.wheels ?? [[0, 0, 1], [0, 0, 1]]).map(w => new T.Vector3(...w)) };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', HEAD)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal=mat3(poseMatrix())*objectNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=(poseMatrix()*vec4(position,1.)).xyz;vFinish=finish;');
}

const materials = new Map(),
  sources = new WeakMap(),
  depths = new Map();
// Alpha of the colour map: 0 = cut out (hair), .5 = as drawn, 1 = grey shading (0.604 = plain, linear) × clothes colour.
function material(name, hex) {
  const key = `${name} ${hex}`;
  if (materials.has(key)) return materials.get(key);
  const m = new T.MeshStandardMaterial({ map: kit[name].map, roughness: 1, metalness: 0, side: T.DoubleSide }),
    colour = new T.Color(hex);
  m.name = `Person ${name}`;
  m.onBeforeCompile = shader => {
    patch(shader, name);
    shader.uniforms.clothes = { value: colour };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 clothes;varying float vFinish;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {float a=diffuseColor.a;if(a<.25)discard;
        diffuseColor.rgb=mix(diffuseColor.rgb,clothes*min(1.35,dot(diffuseColor.rgb,vec3(.333))/.604),smoothstep(.6,.9,a));diffuseColor.a=opacity;}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vFinish;');
  };
  m.customProgramCacheKey = () => 'bridgesketch-people-0130';
  materials.set(key, m);
  sources.set(m, { name, colour });
  return m;
}
function depth(name) {
  if (!depths.has(name)) {
    const m = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
    m.onBeforeCompile = shader => patch(shader, name);
    m.userData.shared = true;
    m.customProgramCacheKey = () => 'bridgesketch-people-depth-0130';
    depths.set(name, m);
  }
  return depths.get(name);
}

// A pedestrian ('walker') or a cyclist ('rider'); roll(salt) in [0, 1) picks the person and the clothes. Null until loaded.
export function createPerson(prefix, roll) {
  const names = kinds(prefix);
  if (!names.length) return null;
  const name = names[Math.floor(roll(21) * names.length)],
    paints = kit[name].manifest.paint ?? ['#9a9a9a'],
    mesh = new T.Mesh(kit[name].geometry, material(name, paints[Math.floor(roll(22) * paints.length)])),
    group = new T.Group();
  mesh.customDepthMaterial = depth(name);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData = { sharedGeometry: true, noBatch: true };
  group.add(mesh);
  group.name = prefix === 'walker' ? 'Pedestrian' : 'Cyclist';
  return group;
}

// GLB export: the pose of the moment written in the geometry, the clothes in an ordinary texture. True when `mesh` is a person.
export function exportPerson(mesh, cache) {
  const source = sources.get(mesh.material);
  if (!source) return false;
  const { name, colour } = source,
    { frames, manifest: m, map, shift } = kit[name],
    e = mesh.matrixWorld.elements,
    len = Math.hypot(e[0], e[1], e[2]) || 1,
    d = (e[12] * e[0] + e[13] * e[1] + e[14] * e[2]) / len,
    frame = ((Math.round((d / m.cycle + shift) * m.frames) % m.frames) + m.frames) % m.frames,
    pose = `${name} ${frame}`,
    known = cache.get(pose),
    g = known ?? mesh.geometry.clone(),
    { position, normal, joints, weights } = g.attributes,
    M = new T.Matrix4(),
    N = new T.Matrix3(),
    p = new T.Vector3(),
    row = new Float64Array(12);
  for (let i = 0; !known && i < position.count; i++) {
    const wheel = m.wheels?.[joints.getX(i) - 250];
    if (wheel) continue; // spokes: any angle will do
    row.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = weights.getComponent(i, k),
        at = (frame * m.bones + joints.getComponent(i, k)) * 12;
      if (w) for (let q = 0; q < 12; q++) row[q] += w * frames[at + q];
    }
    M.set(...row, 0, 0, 0, 1);
    position.setXYZ(i, ...p.fromBufferAttribute(position, i).applyMatrix4(M));
    normal.setXYZ(i, ...p.fromBufferAttribute(normal, i).applyMatrix3(N.setFromMatrix4(M)).normalize());
  }
  for (const k of ['joints', 'weights', 'finish']) g.deleteAttribute(k);
  mesh.geometry = g;
  cache.set(pose, g);
  mesh.customDepthMaterial = undefined;
  const key = `${name} ${colour.getHexString()}`;
  if (!cache.has(key)) {
    const canvas = document.createElement('canvas'),
      context = canvas.getContext('2d', { willReadFrequently: true });
    canvas.width = map.image.width / 2;
    canvas.height = map.image.height / 2;
    context.drawImage(map.image, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height),
      px = image.data,
      linear = Array.from({ length: 256 }, (_, i) => new T.Color().setRGB(i / 255, 0, 0, T.SRGBColorSpace).r),
      encode = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055),
      body = colour.toArray();
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i + 3] / 255,
        k = T.MathUtils.smoothstep(a, 0.6, 0.9),
        rgb = [linear[px[i]], linear[px[i + 1]], linear[px[i + 2]]],
        shade = Math.min(1.35, (rgb[0] + rgb[1] + rgb[2]) / 3 / 0.604);
      for (let j = 0; j < 3; j++) px[i + j] = encode(rgb[j] + (body[j] * shade - rgb[j]) * k);
      px[i + 3] = a < 0.25 ? 0 : 255;
    }
    context.putImageData(image, 0, 0);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.flipY = false;
    const out = new T.MeshStandardMaterial({ map: texture, roughness: 0.8, metalness: 0, alphaTest: 0.5, side: T.DoubleSide });
    out.name = mesh.material.name;
    cache.set(key, out);
  }
  mesh.material = cache.get(key);
  return true;
}
