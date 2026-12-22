// Eight facings from the movement. The server stores four facings; the diagonal ones are derived from how the figure actually moves on screen.
// The human sheet has 8 directions x 6 motions x 8 columns of 64px cells; the first four directions are the combat-sheet layout.
export const DIRS8 = ["east", "west", "north", "south", "southeast", "southwest", "northeast", "northwest"];
const KINDS = ["idle", "walk", "attack", "hit", "dodge", "down"], COLS = 8;
const CARDINALS_OF = { southeast: ["south", "east"], southwest: ["south", "west"], northeast: ["north", "east"], northwest: ["north", "west"] };
export function dir8Of(mv, cardinal, prev, moving) {
  const ax = Math.abs(mv.x), ay = Math.abs(mv.y);
  if (moving && Math.max(ax, ay) > 0.15 && Math.min(ax, ay) / Math.max(ax, ay) > 0.45) return (mv.y > 0 ? "south" : "north") + (mv.x > 0 ? "east" : "west");
  if (!moving && prev && CARDINALS_OF[prev]?.includes(cardinal)) return prev;    // stopped after a diagonal walk: keep the diagonal while the facing agrees
  return cardinal;
}
export const frameIndexFor = (dir8, cf) => (DIRS8.indexOf(dir8) * KINDS.length + KINDS.indexOf(cf.action)) * COLS + cf.offset;
