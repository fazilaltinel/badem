// Gradient sky dome with a soft sun glow; the horizon colour is also the fog colour.
import * as THREE from "three";

export const HORIZON = new THREE.Color("#eae6dd");
export const ZENITH = new THREE.Color("#5595c9");

export function makeSky(sunDir: THREE.Vector3): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uHorizon: { value: HORIZON }, uZenith: { value: ZENITH }, uSun: { value: sunDir } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
        gl_Position.z = gl_Position.w; // always at the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon, uZenith, uSun;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = max(dir.y, 0.0);
        vec3 sky = mix(vec3(0.45, 0.68, 0.86), uZenith, smoothstep(0.06, 0.88, h));
        vec3 c = mix(uHorizon, sky, smoothstep(0.0, 0.29, h));
        float s = clamp(dot(dir, uSun), 0.0, 1.0);
        float glow = 0.22 * pow(s, 9.0) + 0.34 * pow(s, 140.0) + 0.32 * pow(s, 1600.0);
        c += vec3(1.0, 0.69, 0.33) * glow;
        c = mix(c, vec3(1.0, 0.98, 0.86), smoothstep(0.99987, 0.99992, s));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  m.scale.setScalar(20000);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}
