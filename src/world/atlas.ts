import * as THREE from "three";

/** Quads on one texture: positions and uvs, built into one mesh. */
export class Quads {
  pos: number[] = []; uv: number[] = [];
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, v0: number, u1: number, v1: number) {
    this.pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
  /** A quad with its own texture coordinates at each corner (a flag hanging from its hoist, say). */
  quadUV(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ta: [number, number], tb: [number, number], tc: [number, number], td: [number, number]) {
    this.pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
    this.uv.push(...ta, ...tb, ...tc, ...ta, ...tc, ...td);
  }
  mesh(mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }
}

const TOUCH = matchMedia("(pointer: coarse)").matches;
/** A texture from a canvas; on a phone, a big one at half the resolution (a quarter of the memory). */
export const tex = (cv: HTMLCanvasElement) => {
  if (TOUCH && cv.width * cv.height > 512 * 512) {
    const half = document.createElement("canvas");
    half.width = Math.ceil(cv.width / 2); half.height = Math.ceil(cv.height / 2);
    half.getContext("2d")!.drawImage(cv, 0, 0, half.width, half.height);
    cv.width = cv.height = 0;
    cv = half;
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
