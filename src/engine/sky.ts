// Gradient sky dome with a soft sun glow; the horizon colour is also the fog colour.
import * as THREE from "three";

export const HORIZON = new THREE.Color("#dde6e6");
export const ZENITH = new THREE.Color("#7fb0d6");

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
        float h = max(vDir.y, 0.0);
        vec3 c = mix(uHorizon, uZenith, pow(h, 0.55));
        float s = max(dot(vDir, normalize(uSun)), 0.0);
        c += vec3(1.0, 0.86, 0.62) * (pow(s, 12.0) * 0.25 + pow(s, 400.0) * 0.8);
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
