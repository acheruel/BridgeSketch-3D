// BridgeSketch 3D · Post-processing: physically based bloom and a light vignette, in the style of current game
// engines (Jimenez, « Next Generation Post Processing in Call of Duty: Advanced Warfare », SIGGRAPH 2014):
// the scene renders into a 4× MSAA half-float target, a 13-tap downsample chain (Karis-averaged with a soft
// threshold on the first level) feeds a 3×3 tent upsample, and the final pass adds the bloom. About 1 ms on
// mid-range GPUs at 1080p.
// The scene target is display-referred: materials apply the renderer's ACES tone mapping and sRGB output exactly as
// on screen. The sky, stars, birds and weather are ShaderMaterials that write final display colours; tone mapping
// them a second time in the composite washed the sky out to a pale grey-white (0.6.1 fix).
import * as T from 'three';

// 0.12.0: tone curve of the viewer. The levels are those of the ACES curve used before (shade, snow and night keep their
// brightness), but it is applied to the luminance: ACES bends each channel, which turned the blue of a girder to violet.
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float l = max(dot(color, vec3(.2126, .7152, .0722)), 1e-5), v = l / .6;
  float t = clamp((v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081), 0., 1.);
  // saturation of a print, close to that of ACES: more in the shade, less in the highlights
  vec3 c = max(mix(vec3(t), max(color, 0.) * t / l, mix(1.4, .5, smoothstep(.02, .85, t))), 0.);
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 1.) c = mix(c, vec3(t), (peak - 1.) / max(peak - t, 1e-5));
  return clamp(c, 0., 1.);
}`,
);

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const downsample = new T.ShaderMaterial({
  uniforms: { src: { value: null }, texel: { value: new T.Vector2() }, prefilter: { value: false }, threshold: { value: 0.82 }, knee: { value: 0.12 } },
  vertexShader,
  fragmentShader: `
    uniform sampler2D src; uniform vec2 texel; uniform bool prefilter; uniform float threshold, knee;
    varying vec2 vUv;
    vec3 s(float x, float y) { return texture2D(src, vUv + vec2(x, y) * texel).rgb; }
    float w(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))); }
    void main() {
      vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.),
        g = s(-2., -2.), h = s(0., -2.), i = s(2., -2.), j = s(-1., 1.), k = s(1., 1.), l = s(-1., -1.), m = s(1., -1.);
      vec3 g0 = (j + k + l + m) * 0.25, g1 = (a + b + d + e) * 0.25, g2 = (b + c + e + f) * 0.25,
        g3 = (d + e + g + h) * 0.25, g4 = (e + f + h + i) * 0.25, col;
      if (prefilter) {
        // Karis average: luminance-weighted groups remove single-pixel fireflies (sun glints on water).
        float w0 = w(g0) * 0.5, w1 = w(g1) * 0.125, w2 = w(g2) * 0.125, w3 = w(g3) * 0.125, w4 = w(g4) * 0.125;
        col = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
        float br = max(col.r, max(col.g, col.b)),
          soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
        soft = soft * soft / (4.0 * knee + 1e-4);
        col *= max(soft, br - threshold) / max(br, 1e-4);
      } else col = g0 * 0.5 + (g1 + g2 + g3 + g4) * 0.125;
      gl_FragColor = vec4(min(col, vec3(64.0)), 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
});

const upsample = new T.ShaderMaterial({
  uniforms: { src: { value: null }, texel: { value: new T.Vector2() }, radius: { value: 1 } },
  vertexShader,
  fragmentShader: `
    uniform sampler2D src; uniform vec2 texel; uniform float radius;
    varying vec2 vUv;
    vec3 s(float x, float y) { return texture2D(src, vUv + vec2(x, y) * texel * radius).rgb; }
    void main() {
      vec3 col = (s(-1., 1.) + s(1., 1.) + s(-1., -1.) + s(1., -1.)) + 2.0 * (s(0., 1.) + s(-1., 0.) + s(1., 0.) + s(0., -1.)) + 4.0 * s(0., 0.);
      gl_FragColor = vec4(col / 16.0, 1.0);
    }`,
  blending: T.AdditiveBlending,
  depthTest: false,
  depthWrite: false,
});

// 0.10.0: contact shadows (0.11.0: on Medium too, with 8 directions instead of 14). Ambient occlusion read from the depth buffer at half resolution (radius in
// metres, so the joint of a bearing darkens the same from every distance), then a depth-aware blur. Positions come from the
// inverse projection, so the orthographic views work too.
const occlusion = new T.ShaderMaterial({
  uniforms: {
    depth: { value: null },
    texel: { value: new T.Vector2() },
    projection: { value: new T.Matrix4() },
    unproject: { value: new T.Matrix4() },
    radius: { value: 0.9 },
    count: { value: 14 }, // 0.11.0: fewer directions on Medium
  },
  vertexShader,
  fragmentShader: `
    uniform highp sampler2D depth; uniform vec2 texel; uniform mat4 projection, unproject; uniform float radius; uniform int count;
    varying vec2 vUv;
    vec3 at(vec2 uv) {
      vec4 p = unproject * vec4(vec3(uv, texture2D(depth, uv).r) * 2.0 - 1.0, 1.0);
      return p.xyz / p.w;
    }
    void main() {
      float d = texture2D(depth, vUv).r;
      vec3 p = at(vUv);
      float fade = 1.0 - smoothstep(110.0, 190.0, -p.z);
      if (d >= 1.0 || fade <= 0.0) { gl_FragColor = vec4(1.0, -p.z, 0.0, 1.0); return; }
      // the smaller of the two differences on each axis: no halo along silhouettes
      vec3 r = at(vUv + vec2(texel.x, 0.)) - p, l = p - at(vUv - vec2(texel.x, 0.)),
        u = at(vUv + vec2(0., texel.y)) - p, b = p - at(vUv - vec2(0., texel.y));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
      // size of the radius on screen (perspective or orthographic), kept between 3 pixels and an eighth of the image
      float w = projection[2][3] * p.z + projection[3][3];
      vec2 span = radius * vec2(projection[0][0], projection[1][1]) / abs(w) * 0.5;
      float grow = max(1.0, 3.0 * texel.y / span.y);
      float reach = radius * grow;
      span = min(span * grow, vec2(0.125));
      float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0;
      for (int i = 0; i < 14; i++) {
        if (i >= count) break;
        float k = (float(i) + 0.5) / float(count), angle = float(i) * 2.3999632 + turn;
        vec3 v = at(vUv + vec2(cos(angle), sin(angle)) * span * k) - p;
        float vv = dot(v, v), rise = dot(v, n) - 0.02 - 0.0012 * abs(p.z);
        sum += max(0.0, rise) / sqrt(vv + 1e-4) * max(0.0, 1.0 - vv / (reach * reach));
      }
      float open = clamp(1.0 - sum / float(count) * 4.2, 0.0, 1.0);
      gl_FragColor = vec4(mix(1.0, open, fade), -p.z, 0.0, 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
});
const occlusionBlur = new T.ShaderMaterial({
  uniforms: { src: { value: null }, texel: { value: new T.Vector2() } },
  vertexShader,
  fragmentShader: `
    uniform sampler2D src; uniform vec2 texel; varying vec2 vUv;
    void main() {
      vec2 mid = texture2D(src, vUv).rg; float sum = mid.r, total = 1.0;
      for (int i = -3; i <= 3; i++) {
        if (i == 0) continue;
        vec2 s = texture2D(src, vUv + float(i) * texel).rg;
        float k = exp(-float(i * i) * 0.14) * max(0.0, 1.0 - abs(s.g - mid.g) / (0.15 + 0.01 * mid.g));
        sum += s.r * k; total += k;
      }
      gl_FragColor = vec4(sum / total, mid.g, 0.0, 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
});

// 0.11.0: sun shafts: the bright sky around the sun, smeared away from it at an eighth of the resolution, so that piers, stays
// and trees in front of it cut rays through the haze (Mitchell, « Volumetric Light Scattering as a Post-Process », GPU Gems 3).
const shafts = new T.ShaderMaterial({
  uniforms: { src: { value: null }, sun: { value: new T.Vector2() } },
  vertexShader,
  fragmentShader: `
    uniform sampler2D src; uniform vec2 sun; varying vec2 vUv;
    void main() {
      vec2 stride = (sun - vUv) * 0.72 / 18.0, at = vUv + stride * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      vec3 sum = vec3(0.0); float weight = 1.0, total = 0.0;
      for (int i = 0; i < 18; i++) {
        sum += min(texture2D(src, at).rgb, vec3(1.5)) * weight; total += weight;
        weight *= 0.93; at += stride;
      }
      gl_FragColor = vec4(sum / total, 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
});

// 0.11.0: the last pass also grades the image like a film print: a little sharpening that never overshoots its neighbours,
// contrast around middle grey, cool shade against warm light, and half a level of noise against banding in the sky.
const composite = new T.ShaderMaterial({
  uniforms: {
    scene: { value: null }, bloom: { value: null }, strength: { value: 0.1 }, vignette: { value: 0.12 }, contact: { value: null }, contacts: { value: 0 },
    texel: { value: new T.Vector2() }, grade: { value: 0 }, warmth: { value: 0 }, rays: { value: null }, raysTint: { value: new T.Color(0, 0, 0) },
  },
  toneMapped: false,
  vertexShader,
  fragmentShader: `
    uniform sampler2D scene, bloom, contact, rays; uniform float strength, vignette, contacts, grade, warmth; uniform vec2 texel; uniform vec3 raysTint;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(scene, vUv);
      if (grade > 0.0) {
        vec3 a = texture2D(scene, vUv + vec2(texel.x, 0.)).rgb, b = texture2D(scene, vUv - vec2(texel.x, 0.)).rgb,
          c = texture2D(scene, vUv + vec2(0., texel.y)).rgb, d = texture2D(scene, vUv - vec2(0., texel.y)).rgb;
        base.rgb = clamp(base.rgb + (base.rgb - (a + b + c + d) * 0.25) * 0.35 * grade, min(base.rgb, min(min(a, b), min(c, d))), max(base.rgb, max(max(a, b), max(c, d))));
      }
      // less on what the sun lights: occlusion removes light of the sky, not of the sun
      if (contacts > 0.0) base.rgb *= 1.0 - (1.0 - texture2D(contact, vUv).r) * contacts * (1.0 - 0.45 * smoothstep(0.45, 0.95, dot(base.rgb, vec3(0.2126, 0.7152, 0.0722))));
      vec2 q = vUv - 0.5;
      vec3 col = (base.rgb + texture2D(bloom, vUv).rgb * strength) * (1.0 - vignette * dot(q, q) * 2.0);
      if (raysTint.r > 0.0) { vec3 beam = texture2D(rays, vUv).rgb * raysTint; col = 1.0 - (1.0 - min(col, vec3(1.0))) * (1.0 - min(beam, vec3(1.0))); }
      if (grade > 0.0) {
        col = clamp(col, 0.0, 1.0);
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 bent = mix(col, col * col * (3.0 - 2.0 * col), 0.2);
        bent = mix(vec3(dot(bent, vec3(0.2126, 0.7152, 0.0722))), bent, 1.03);
        bent *= mix(vec3(0.965, 0.995, 1.05), vec3(1.0) + vec3(0.03, 0.006, -0.045) * (0.5 + warmth), smoothstep(0.12, 0.7, l));
        col = mix(col, bent, grade) + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
      }
      gl_FragColor = vec4(min(col, vec3(1.0)), base.a);
    }`,
  depthTest: false,
  depthWrite: false,
});

export function createPost(renderer, { levels = 5 } = {}) {
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    size = new T.Vector2(),
    target = (w, h, samples = 0) =>
      new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples, depthBuffer: samples > 0, magFilter: T.LinearFilter, minFilter: T.LinearFilter });
  quad.frustumCulled = false;
  let sceneTarget = null,
    mips = [],
    contacts = null,
    beam = null;
  const at = new T.Vector3();
  const pass = (material, out) => {
    quad.material = material;
    renderer.setRenderTarget(out);
    renderer.render(quad, camera);
  };
  const release = () => {
    sceneTarget?.depthTexture?.dispose();
    sceneTarget?.dispose();
    for (const t of [...mips, ...(contacts ?? []), ...(beam ? [beam] : [])]) t.dispose();
    contacts = beam = null;
  };
  const resize = ao => {
    renderer.getDrawingBufferSize(size);
    if (sceneTarget && sceneTarget.width === size.x && sceneTarget.height === size.y && !!contacts === ao) return;
    release();
    sceneTarget = target(size.x, size.y, 4);
    // three.js tone-maps and encodes only the canvas and XR targets; flag this one so every material renders as on
    // screen (half-float storage keeps the values linear-filtered, without hardware sRGB decoding).
    sceneTarget.isXRRenderTarget = true;
    sceneTarget.texture.colorSpace = T.SRGBColorSpace;
    if (ao) {
      sceneTarget.depthTexture = new T.DepthTexture(size.x, size.y, T.UnsignedIntType);
      contacts = [0, 1].map(() => target(Math.max(1, size.x >> 1), Math.max(1, size.y >> 1)));
    }
    mips = [];
    for (let i = 0, w = size.x, h = size.y; i < levels; i++) {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      mips.push(target(w, h));
    }
    beam = target(mips[2].width, mips[2].height);
  };
  return {
    // Strength 0 renders straight to the canvas (Performance tier, or post-processing turned off).
    render(scene, view, { strength = 0.1, threshold = 0.82, vignette = 0.08, ao = 0, aoSamples = 14, grade = 0, warmth = 0, sun = null, shaft = 0, shaftColor = null, paint = null } = {}) {
      // 0.10.0: paint(target) draws the scene itself (two options, one on each side of the curtain).
      if (!(strength > 0) && !(ao > 0)) {
        renderer.setRenderTarget(null);
        if (paint) paint(null);
        else renderer.render(scene, view);
        return;
      }
      resize(ao > 0);
      const autoClear = renderer.autoClear;
      renderer.setRenderTarget(sceneTarget);
      if (paint) paint(sceneTarget);
      else renderer.render(scene, view);
      renderer.autoClear = true;
      if (contacts) {
        const [a, b] = contacts,
          texel = occlusionBlur.uniforms.texel.value;
        occlusion.uniforms.depth.value = sceneTarget.depthTexture;
        occlusion.uniforms.texel.value.set(1 / a.width, 1 / a.height);
        occlusion.uniforms.count.value = aoSamples;
        occlusion.uniforms.projection.value.copy(view.projectionMatrix);
        occlusion.uniforms.unproject.value.copy(view.projectionMatrixInverse);
        pass(occlusion, a);
        occlusionBlur.uniforms.src.value = a.texture;
        texel.set(1 / a.width, 0);
        pass(occlusionBlur, b);
        occlusionBlur.uniforms.src.value = b.texture;
        texel.set(0, 1 / a.height);
        pass(occlusionBlur, a);
        composite.uniforms.contact.value = a.texture;
      }
      composite.uniforms.contacts.value = contacts ? ao : 0;
      downsample.uniforms.threshold.value = threshold;
      let src = sceneTarget;
      mips.forEach((mip, i) => {
        downsample.uniforms.src.value = src.texture;
        downsample.uniforms.texel.value.set(1 / src.width, 1 / src.height);
        downsample.uniforms.prefilter.value = i === 0;
        pass(downsample, mip);
        src = mip;
      });
      // Shafts: only when the sun is in front of the camera and not far outside the frame.
      const tint = composite.uniforms.raysTint.value.setRGB(0, 0, 0);
      if (sun && shaft > 0 && view.isPerspectiveCamera && at.copy(sun).transformDirection(view.matrixWorldInverse).z < -0.05) {
        const depth = -at.z;
        at.set((at.x / depth) * view.projectionMatrix.elements[0], (at.y / depth) * view.projectionMatrix.elements[5], 0);
        const power = shaft * (1 - T.MathUtils.smoothstep(Math.max(Math.abs(at.x), Math.abs(at.y)), 0.95, 1.6));
        if (power > 0.01) {
          shafts.uniforms.src.value = mips[2].texture;
          shafts.uniforms.sun.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
          pass(shafts, beam);
          composite.uniforms.rays.value = beam.texture;
          tint.copy(shaftColor).multiplyScalar(power);
        }
      }
      renderer.autoClear = false;
      for (let i = mips.length - 1; i > 0; i--) {
        upsample.uniforms.src.value = mips[i].texture;
        upsample.uniforms.texel.value.set(1 / mips[i].width, 1 / mips[i].height);
        pass(upsample, mips[i - 1]);
      }
      renderer.autoClear = true;
      composite.uniforms.scene.value = sceneTarget.texture;
      composite.uniforms.bloom.value = mips[0].texture;
      composite.uniforms.strength.value = strength;
      composite.uniforms.vignette.value = vignette;
      composite.uniforms.texel.value.set(1 / size.x, 1 / size.y);
      composite.uniforms.grade.value = grade;
      composite.uniforms.warmth.value = warmth;
      pass(composite, null);
      renderer.autoClear = autoClear;
    },
    dispose() {
      release();
      quad.geometry.dispose();
    },
  };
}
