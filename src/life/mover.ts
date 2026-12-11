// Things Badem can stand on and ride: their pose, and boxes for collisions (in their local space).
import type * as THREE from "three";

export interface MoverBox { half: [number, number, number]; at: [number, number, number] }

export interface Mover {
  id: number;
  kind?: "ferry" | "tram" | "car";
  matrix: THREE.Matrix4;     // current world pose
  boxes: MoverBox[];
  /** where the mover is, for "is it near Badem" tests */
  position: THREE.Vector3;
}

let nextId = 1;
export const moverId = () => nextId++;
