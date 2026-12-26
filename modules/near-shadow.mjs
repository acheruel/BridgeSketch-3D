// BridgeSketch 3D · 0.10.0: a second sun shadow map over the area around the point the camera looks at. The first map covers the
// whole site: on a long bridge one of its texels is 10 cm or more, and railings, bearings and vehicles lost their shadow.
// The second map is carried by a directional light that lights nothing (three.js then uploads its map and matrix with the
// others); the sun reads it where it covers the ground, the site map elsewhere, with a short blend. One map is read per
// pixel as before, and the second one is drawn only when the view has moved to another place, not at every frame.
import * as T from 'three';

const chunk = T.ShaderChunk.lights_fragment_begin;
if (!chunk.includes('nearShade')) {
  const load = 'directionalLight = directionalLights[ i ];',
    from = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ],',
    to = 'vDirectionalShadowCoord[ i ] ) : 1.0;',
    shade = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
    // the loop over the directional lights only (point and spot lights come first in the chunk)
    start = chunk.indexOf(load),
    a = chunk.indexOf(from, start),
    b = chunk.indexOf(to, a) + to.length,
    r = chunk.indexOf(shade, b);
  if (start > 0 && a > 0 && r > 0) {
    const read = n =>
      `getShadow( directionalShadowMap[ ${n} ], directionalLightShadows[ ${n} ].shadowMapSize, directionalLightShadows[ ${n} ].shadowIntensity, directionalLightShadows[ ${n} ].shadowBias, directionalLightShadows[ ${n} ].shadowRadius, vDirectionalShadowCoord[ ${n} ] )`;
    T.ShaderChunk.lights_fragment_begin =
      chunk.slice(0, a) +
      `#if UNROLLED_LOOP_INDEX == 0 && NUM_DIR_LIGHT_SHADOWS > 1
		if ( directLight.visible && receiveShadow ) {
			vec3 nearAt = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
			vec2 nearEdge = abs( nearAt.xy - 0.5 );
			float nearShade = directionalLightShadows[ 1 ].shadowIntensity > 0.0 ? 1.0 - smoothstep( 0.44, 0.49, max( nearEdge.x, nearEdge.y ) ) : 0.0;
			float sunShade = nearShade > 0.0 ? ${read(1)} : 1.0;
			if ( nearShade < 1.0 ) sunShade = mix( ${read(0)}, sunShade, nearShade );
			directLight.color *= sunShade;
		}
		#elif UNROLLED_LOOP_INDEX > 0
		` +
      chunk.slice(a, b) +
      `
		#else
		` +
      chunk.slice(a, b) +
      `
		#endif` +
      chunk.slice(b, r) +
      `#if ! ( UNROLLED_LOOP_INDEX == 1 && NUM_DIR_LIGHT_SHADOWS > 1 )
		` +
      shade +
      `
		#endif` +
      chunk.slice(r + shade.length);
  }
}

export function createNearShadow(scene, sun) {
  const light = new T.DirectionalLight(0xffffff, 0),
    cam = light.shadow.camera,
    wanted = new T.Vector3(),
    direction = new T.Vector3();
  // Always there and always casting: a light that comes or goes would recompile every shader.
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = false;
  light.shadow.intensity = 0;
  light.shadow.normalBias = 0.02;
  light.shadow.bias = -0.00004;
  scene.add(light, light.target);
  let half = 0,
    at = 0;
  return {
    light,
    // Before a frame. `renewed`: the site map is drawn again in this frame (the model or the sun moved). Returns true when
    // the near map must be drawn.
    frame(camera, target, siteRadius, time, { on, renewed, forward }) {
      const distance = camera.position.distanceTo(target);
      let radius = T.MathUtils.clamp(distance * 0.62, 9, 80);
      if (!on || radius > siteRadius * 0.55 || !(sun.shadow.intensity > 0)) {
        light.shadow.intensity = 0;
        half = 0;
        return false;
      }
      wanted.copy(target);
      if (forward) wanted.copy(camera.getWorldDirection(direction)).multiplyScalar((radius = 24) * 0.8).add(camera.position);
      const far = half ? wanted.distanceTo(light.target.position) > half * 0.4 : true,
        size = half ? radius / half : 2,
        moved = far || size < 0.6 || size > 1.7;
      if (!renewed && (!moved || time - at < 400)) {
        light.shadow.intensity = half ? sun.shadow.intensity : 0;
        return false;
      }
      if (moved) {
        half = radius;
        light.target.position.copy(wanted);
      }
      light.position.copy(sun.position).sub(sun.target.position).normalize().multiplyScalar(siteRadius).add(light.target.position);
      Object.assign(cam, { left: -half, right: half, top: half, bottom: -half, near: -siteRadius, far: 3 * siteRadius });
      cam.updateProjectionMatrix();
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      light.shadow.intensity = sun.shadow.intensity;
      light.shadow.needsUpdate = true;
      at = time;
      return true;
    },
  };
}
