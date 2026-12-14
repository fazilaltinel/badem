// The rank is in map decimetres, parked instances in metres (x, y, z, yaw).
export function rankSpaces(rank: { x: number; z: number; cars: number[] }, parked: number[]) {
  const count = rank.cars.length / 3;
  if (!count) return [];
  const yaw = rank.cars[2] / 100, dx = Math.sin(yaw), dz = Math.cos(yaw);
  const spaces: { i: number; distance: number }[] = [];
  for (let i = 0; i < parked.length; i += 4) {
    const x = parked[i] - rank.x / 10, z = parked[i + 2] - rank.z / 10;
    if (x * x + z * z > (count * 6 + 4) ** 2) continue;
    if (Math.abs(Math.cos(yaw - parked[i + 3])) < 0.95) continue;
    const across = (parked[i] - rank.cars[0] / 10) * dz - (parked[i + 2] - rank.cars[1] / 10) * dx;
    if (Math.abs(across) <= 3.5) spaces.push({ i: i / 4, distance: x * x + z * z });
  }
  return spaces.sort((a, b) => a.distance - b.distance).slice(0, count).map(s => s.i);
}
