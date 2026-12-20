// Legacy horizontal values remain valid in existing character records.
export const EAST = 1;
export const WEST = -1;
export const NORTH = 2;
export const SOUTH = 3;

export function facingFromVector(x, y, previous = EAST) {
  if (!x && !y) return previous;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? WEST : EAST;
  return y < 0 ? NORTH : SOUTH;
}

export function facingName(facing) {
  switch (facing) {
    case WEST: return "west";
    case NORTH: return "north";
    case SOUTH: return "south";
    default: return "east";
  }
}
