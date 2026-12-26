// BridgeSketch 3D · Post-processing: physically based bloom and a light vignette, in the style of current game
// engines (Jimenez, « Next Generation Post Processing in Call of Duty: Advanced Warfare », SIGGRAPH 2014):
// the scene renders into a 4× MSAA half-float target, a 13-tap downsample chain (Karis-averaged with a soft
// threshold on the first level) feeds a 3×3 tent upsample, and the final pass adds the bloom. About 1 ms on
// mid-range GPUs at 1080p.
// The scene target is display-referred: materials apply the renderer's ACES tone mapping and sRGB output exactly as
// on screen. The sky, stars, birds and weather are ShaderMaterials that write final display colours; tone mapping
// them a second time in the composite washed the sky out to a pale grey-white (0.6.1 fix).
import * as T from 'three';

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

// 0.10.0, High quality only: contact shadows. Ambient occlusion read from the depth buffer at half resolution (radius in
// metres, so the joint of a bearing darkens the same from every distance), then a depth-aware blur. Positions come from the
// inverse projection, so the orthographic views work too.
const occlusion = new T.ShaderMaterial({
  uniforms: {
    depth: { value: null },
    texel: { value: new T.Vector2() },
    projection: { value: new T.Matrix4() },
    unproject: { value: new T.Matrix4() },
    radius: { value: 0.9 },
  },
  vertexShader,
  fragmentShader: `
    uniform highp sampler2D depth; uniform vec2 texel; uniform mat4 projection, unproject; uniform float radius;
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
        float k = (float(i) + 0.5) / 14.0, angle = float(i) * 2.3999632 + turn;
        vec3 v = at(vUv + vec2(cos(angle), sin(angle)) * span * k) - p;
        float vv = dot(v, v), rise = dot(v, n) - 0.02 - 0.0012 * abs(p.z);
        sum += max(0.0, rise) / sqrt(vv + 1e-4) * max(0.0, 1.0 - vv / (reach * reach));
      }
      float open = clamp(1.0 - sum / 14.0 * 4.2, 0.0, 1.0);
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

const composite = new T.ShaderMaterial({
  uniforms: { scene: { value: null }, bloom: { value: null }, strength: { value: 0.1 }, vignette: { value: 0.12 }, contact: { value: null }, contacts: { value: 0 } },
  toneMapped: false,
  vertexShader,
  fragmentShader: `
    uniform sampler2D scene, bloom, contact; uniform float strength, vignette, contacts;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(scene, vUv);
      // less on what the sun lights: occlusion removes light of the sky, not of the sun
      if (contacts > 0.0) base.rgb *= 1.0 - (1.0 - texture2D(contact, vUv).r) * contacts * (1.0 - 0.45 * smoothstep(0.45, 0.95, dot(base.rgb, vec3(0.2126, 0.7152, 0.0722))));
      vec2 q = vUv - 0.5;
      vec3 col = (base.rgb + texture2D(bloom, vUv).rgb * strength) * (1.0 - vignette * dot(q, q) * 2.0);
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
    contacts = null;
  const pass = (material, out) => {
    quad.material = material;
    renderer.setRenderTarget(out);
    renderer.render(quad, camera);
  };
  const release = () => {
    sceneTarget?.depthTexture?.dispose();
    sceneTarget?.dispose();
    for (const t of [...mips, ...(contacts ?? [])]) t.dispose();
    contacts = null;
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
  };
  return {
    // Strength 0 renders straight to the canvas (Performance tier, or post-processing turned off).
    render(scene, view, { strength = 0.1, threshold = 0.82, vignette = 0.08, ao = 0, paint = null } = {}) {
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
      pass(composite, null);
      renderer.autoClear = autoClear;
    },
    dispose() {
      release();
      quad.geometry.dispose();
    },
  };
}
