// Pure checks for a combat sheet against the slot spec (used by the compare sheet and by tests).
// rgba: Uint8Array w*h*4. manifest: combat-actor-manifest.json. Returns { ok, problems, cells }.
export function checkSheet(rgba, w, h, manifest) {
  const F = manifest.frameSize, kinds = Object.keys(manifest.motions), dirs = manifest.directions, problems = [], cells = [];
  if (w !== manifest.columns * F || h !== dirs.length * kinds.length * F) problems.push({ level: "error", where: "sheet", msg: `size ${w}x${h}, expected ${manifest.columns * F}x${dirs.length * kinds.length * F}` });
  else for (const [di, dir] of dirs.entries()) for (const [ki, kind] of kinds.entries()) for (let col = 0; col < manifest.columns; col++) {
    const used = col < manifest.motions[kind].length, where = `${dir}/${kind}#${col + 1}`;
    let count = 0, minX = F, maxX = -1, minY = F, maxY = -1, soft = 0;
    for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
      const a = rgba[(((di * kinds.length + ki) * F + y) * w + col * F + x) * 4 + 3];
      if (!a) continue;
      count++; if (a !== 255) soft++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const cell = { dir, kind, frame: col + 1, used, count, bbox: count ? [minX, minY, maxX, maxY] : null };
    cells.push(cell);
    if (!used) { if (count) problems.push({ level: "error", where, msg: "pixels in an unused cell (frame swap or overflow)" }); continue; }
    if (!count) { problems.push({ level: "error", where, msg: "empty frame" }); continue; }
    if (soft) problems.push({ level: "warn", where, msg: `${soft} semi-transparent pixels (alpha must be binary)` });
    if (minX === 0 || maxX === F - 1 || minY === 0) problems.push({ level: "error", where, msg: "touches the cell edge (cropped or shifted)" });
    const airborne = kind === "dodge" && col === 1;
    if (!airborne && maxY !== F - 1) problems.push({ level: "warn", where, msg: `feet at row ${maxY}, expected ${F - 1}` });
    const cx = (minX + maxX) / 2;
    if (Math.abs(cx - (F / 2 - 0.5)) > 4) problems.push({ level: "warn", where, msg: `horizontal centre ${cx.toFixed(1)} is off the anchor` });
  }
  return { ok: !problems.some(p => p.level === "error"), problems, cells };
}
