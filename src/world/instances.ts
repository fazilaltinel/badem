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

export function shade(group: THREE.Object3D, capacity: number) {
  const g = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  const rgba = new Float32Array(g.attributes.position.count * 4);
  rgba[3] = 0.42;
  g.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  return batch(group, g, capacity, mat);
}
