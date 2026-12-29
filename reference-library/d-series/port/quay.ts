import * as T from 'three'
import { studioLight } from '../../../workshop/player/studio-light'
import { apron } from './quay-ground'
import { backdrop } from './quay-backdrop'

const haze = 0xb7d0dd

function openWater(scene: T.Scene) {
  const clock = { value: 0 }
  const grain = new Uint8Array(256 * 256)
  let seed = 415
  for (let i = 0; i < grain.length; i++) {
    seed = seed * 16807 % 2147483647
    grain[i] = seed & 255
  }
  const wave = new T.DataTexture(grain, 256, 256, T.RedFormat)
  wave.wrapS = wave.wrapT = T.RepeatWrapping
  wave.minFilter = T.LinearMipmapLinearFilter
  wave.magFilter = T.LinearFilter
  wave.generateMipmaps = true
  wave.needsUpdate = true
  const water = new T.Mesh(new T.PlaneGeometry(200, 200), new T.ShaderMaterial({
    uniforms: { seconds: clock, fogColor: { value: new T.Color(haze) }, wave: { value: wave } },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform float seconds;
      uniform vec3 fogColor;
      uniform sampler2D wave;
      float noise(vec2 p) {
        return texture2D(wave, p / 256.).r * 2. - 1.;
      }
      void main() {
        vec3 v = normalize(cameraPosition - world);
        vec2 p = world.xz;
        float t = seconds;
        vec2 u = vec2(p.x + .27 * p.y, p.y - .27 * p.x);
        float a = noise(u * vec2(.55, 1.3) + t * vec2(.09, -.25));
        float b = noise(u * vec2(1.06, 4.3) + vec2(-.3, .56) * t + a);
        float c = noise(u * vec2(2.56, 9.3) + vec2(.75, -1.12) * t + .7 * b);
        float d = noise(u * vec2(5.56, 18.3) - vec2(1.24, -1.85) * t + .6 * c);
        float swell = .27 * a + .43 * b + .46 * c + .41 * d;
        float glint = smoothstep(.61, .89, swell);
        float fresnel = pow(clamp(1. - v.y + .22 * swell, 0., 1.), 3.);
        vec3 blue = mix(vec3(.008, .094, .151), vec3(.027, .271, .307), .49 + .41 * a);
        vec3 tint = mix(blue, fogColor, clamp(.02 + .55 * fresnel, 0., 1.));
        float coast = min(-11.5 - p.y, 2. - p.x);
        float ship = max(abs(p.x + 28.7) - 18.55, abs(p.y + 43.) - 4.2);
        // Project the moored ship onto the water along the view ray. A
        // rippled silhouette avoids a second full-scene reflection pass.
        float dist = (p.y + 38.8) / max(.01, v.z);
        float x = p.x - dist * v.x + .9 * b + .6 * d;
        float y = dist * v.y + 3.6 * swell;
        float mask = step(0., dist) * step(.01, v.z) * smoothstep(-48., -44., x) * (1. - smoothstep(-12., -9., x));
        vec3 body = mix(vec3(.014, .034, .047), vec3(.275, .323, .31), step(-17., x) * smoothstep(1.5, 5., y));
        tint = mix(tint, body, mask * .85 * (1. - smoothstep(1.7, 7., y)));
        tint *= mix(.25, 1., smoothstep(-.27, 2., min(coast, ship) + .38 * swell));
        tint += vec3(.71, .81, .88) * glint * smoothstep(0., 5., ship);
        float f = smoothstep(47., 124., length(cameraPosition - world));
        gl_FragColor = vec4(mix(tint, fogColor, f), 1.);
        #include <colorspace_fragment>
      }`
  }))
  water.rotation.x = -Math.PI / 2
  water.position.set(-97, -1.65, -110.5)
  water.material.addEventListener('dispose', () => wave.dispose())
  scene.add(water)
  return (elapsed: number) => { clock.value = elapsed }
}

function morning(scene: T.Scene, gl: T.WebGLRenderer) {
  gl.toneMapping = T.ACESFilmicToneMapping
  gl.toneMappingExposure = .98
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFShadowMap
  scene.background = new T.Color(haze)
  scene.fog = new T.Fog(haze, 36, 133)
  scene.environment = studioLight()
  scene.environmentIntensity = .35
  const sun = new T.DirectionalLight(0xffe1b4, 3.82)
  sun.position.set(-24, 20, 12)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 4, far: 75 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -.00015
  sun.shadow.normalBias = .022
  sun.shadow.radius = 1.75
  scene.add(sun, new T.HemisphereLight(0xbcdfff, 0xb5a997, .91))
  const sky = new T.Mesh(new T.SphereGeometry(1, 24, 16), new T.ShaderMaterial({
    depthWrite: false, side: T.BackSide, uniforms: { horizon: { value: new T.Color(haze) } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 horizon;
      void main() {
        vec3 ray = normalize(direction);
        vec3 color = mix(horizon, vec3(.095, .296, .519), smoothstep(0., .38, ray.y));
        float sun = max(0., dot(ray, normalize(vec3(-24., 20., 12.))));
        gl_FragColor = vec4(color + vec3(.9, .61, .27) * pow(sun, 17.), 1.);
        #include <colorspace_fragment>
      }`
  }))
  sky.frustumCulled = false
  sky.renderOrder = 10
  scene.add(sky)
}

/** Set dressing in world metres. Only the water has an animated uniform. */
export function quay(scene: T.Scene, gl: T.WebGLRenderer): (elapsed: number) => void {
  morning(scene, gl)
  apron(scene)
  backdrop(scene)
  return openWater(scene)
}
