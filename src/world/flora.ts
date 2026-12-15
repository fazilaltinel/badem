// Stable codes in the packed city tree list.
export const TREE = { broad: 0, cypress: 1, plane: 2, palm: 3, judas: 4, willow: 5, poplar: 6, pine: 7 } as const;
export type TreeForm = keyof typeof TREE;

// Trunk height, crown centre above the fork, horizontal and vertical radii in metres.
export const forms = [
  [3.6, 1.85, 3.15, 2.85], [2.3, 3.6, 1.42, 4.8], [4.65, 2.6, 4.85, 3.85],
  [7.5, 0.25, 2.7, 1.35], [2.85, 1.24, 2.45, 2.12], [3.8, 1.65, 4.1, 3.28],
  [3.7, 3.9, 1.98, 5.42], [3.5, 2.5, 3.12, 3.82],
] as const;
export const plantSeed = (x: number, z: number) => Math.imul(x, 73856093) ^ Math.imul(z, 19349663);
