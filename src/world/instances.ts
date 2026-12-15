import * as THREE from "three";

// Neutral vertex colours take the instance's paint. Coloured trim (glass, shoes, etc.) keeps its own hue.
export const painted = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
painted.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", `
    #include <color_vertex>
    if (color.r != color.g || color.g != color.b) vColor.rgb = color.rgb;
  `);
};

export function batch(group: THREE.Object3D, geometry: THREE.BufferGeometry, capacity: number, material: THREE.Material = painted) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.frustumCulled = false;
  mesh.receiveShadow = !material.transparent;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);
  return mesh;
}

/** Only upload the filled part of a moving crowd or traffic batch. */
export function upload(mesh: THREE.InstancedMesh) {
  mesh.visible = mesh.count > 0;
  if (!mesh.visible) return;
  for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!attr) continue;
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, mesh.count * attr.itemSize);
    attr.needsUpdate = true;
  }
}

// Broad flat core under the chassis and a feathered edge that reaches the tyres.
export function vehicleShade(group: THREE.Object3D, capacity: number) {
  const g = new THREE.PlaneGeometry(2, 2, 3, 3).rotateX(-Math.PI / 2);
  const points = g.attributes.position;
  const rgba = new Float32Array(points.count * 4);
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = points.getZ(i);
    if (Math.abs(x) < 0.9 && Math.abs(z) < 0.9) rgba[i*4+3] = 0.46;
    points.setX(i, Math.abs(x) < 0.9 ? Math.sign(x)*0.57 : x);
    points.setZ(i, Math.abs(z) < 0.9 ? Math.sign(z)*0.62 : z);
  }
  return contact(group, capacity, g, rgba);
}

export function shade(group: THREE.Object3D, capacity: number) {
  const g = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  const rgba = new Float32Array(g.attributes.position.count * 4);
  rgba[3] = 0.42;
  return contact(group, capacity, g, rgba);
}

function contact(group: THREE.Object3D, capacity: number, g: THREE.BufferGeometry, rgba: Float32Array) {
  g.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  return batch(group, g, capacity, mat);
}
