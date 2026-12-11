// Stylised sea: depth colour, sky reflection by view angle, small moving wave facets and sun glints.
import * as THREE from "three";

export function makeWater(sunDir: THREE.Vector3, skyColor: THREE.Color): { mesh: THREE.Mesh; update: (t: number) => void } {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uSun: { value: sunDir },
      uDeep: { value: new THREE.Color("#2b6f8c") },
      uShallow: { value: new THREE.Color("#4f97ad") },
      uSky: { value: skyColor },
    },
  ]);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSun, uDeep, uShallow, uSky;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      vec2 wave(vec2 p, vec2 d, float f, float s) { float k = dot(p, d) * f + uTime * s; return d * cos(k) * f; }
      void main() {
        vec2 p = vWorld.xz;
        vec2 g = wave(p, normalize(vec2(1.0, 0.3)), 0.21, 1.3) * 0.5
               + wave(p, normalize(vec2(-0.4, 1.0)), 0.33, 1.7) * 0.35
               + wave(p, normalize(vec2(0.7, -0.8)), 0.57, 2.3) * 0.2
               + wave(p, normalize(vec2(-1.0, -0.2)), 1.1, 3.1) * 0.08;
        vec3 n = normalize(vec3(-g.x * 0.35, 1.0, -g.y * 0.35));
        vec3 v = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        float dist = length(cameraPosition - vWorld);
        vec3 c = mix(uShallow, uDeep, clamp(dist / 3000.0, 0.0, 1.0) * 0.6 + 0.2);
        c = mix(c, uSky, fres * 0.55);
        vec3 h = normalize(normalize(uSun) + v);
        float spec = pow(max(dot(n, h), 0.0), 220.0);
        c += vec3(1.0, 0.93, 0.8) * spec * 0.9;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const g = new THREE.PlaneGeometry(60000, 60000);
  g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = false;
  return { mesh, update: (t) => (uniforms.uTime.value = t) };
}
