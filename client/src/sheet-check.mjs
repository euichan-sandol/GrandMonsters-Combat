// Pure checks for sprite sheets against the slot spec (used by the compare sheet, the converter and tests).
// rgba: Uint8Array w*h*4. Returns { ok, problems, cells }.

// Generic layout: { frameSize, columns, rows: [{ name, frames, airborne?: [frameIndex] }] }
export function checkLayout(rgba, w, h, layout, opts = {}) {
  const F = layout.frameSize, problems = [], cells = [];
  const expectW = layout.columns * F, expectH = layout.rows.length * F;
  if (w !== expectW || h !== expectH) problems.push({ level: "error", where: "sheet", msg: `size ${w}x${h}, expected ${expectW}x${expectH}` });
  else {
    for (const [ri, row] of layout.rows.entries()) for (let col = 0; col < layout.columns; col++) {
      const used = col < row.frames, where = `${row.name}#${col + 1}`;
      let count = 0, minX = F, maxX = -1, minY = F, maxY = -1, soft = 0;
      for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
        const a = rgba[((ri * F + y) * w + col * F + x) * 4 + 3];
        if (!a) continue;
        count++; if (a !== 255) soft++;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      cells.push({ row: row.name, frame: col + 1, used, count, bbox: count ? [minX, minY, maxX, maxY] : null });
      if (!used) { if (count) problems.push({ level: "error", where, msg: "pixels in an unused cell (frame swap or overflow)" }); continue; }
      if (!count) { problems.push({ level: "error", where, msg: "empty frame" }); continue; }
      if (soft) problems.push({ level: "warn", where, msg: `${soft} semi-transparent pixels (alpha must be binary)` });
      if (minX === 0 || maxX === F - 1 || minY === 0) problems.push({ level: "error", where, msg: "touches the cell edge (cropped or shifted)" });
      if (!row.airborne?.includes(col) && maxY !== F - 1) problems.push({ level: "warn", where, msg: `feet at row ${maxY}, expected ${F - 1}` });
      const cx = (minX + maxX) / 2;
      if (Math.abs(cx - (F / 2 - 0.5)) > 4) problems.push({ level: "warn", where, msg: `horizontal centre ${cx.toFixed(1)} is off the anchor` });
    }
  }
  if (opts.palette) problems.push(...checkPalette(rgba, opts.palette));
  return { ok: !problems.some(p => p.level === "error"), problems, cells };
}

// Palette rule (art-src/palette.json): <= maxColorsPerSheet opaque colours besides the pure-black outline.
export function paletteStats(rgba, outline = "#000000") {
  const o = parseInt(outline.slice(1), 16), colors = new Set(); let outlinePx = 0, opaque = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    opaque++;
    const n = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    if (n === o) outlinePx++; else colors.add(n);
  }
  return { colors: colors.size, opaque, outlinePx };
}
export function checkPalette(rgba, palette) {
  const st = paletteStats(rgba, palette.outline), out = [];
  if (st.colors > palette.maxColorsPerSheet) out.push({ level: "error", where: "palette", msg: `${st.colors} colours, at most ${palette.maxColorsPerSheet} (plus the ${palette.outline} outline)` });
  if (st.opaque && st.outlinePx / st.opaque < 0.05) out.push({ level: "warn", where: "palette", msg: `only ${(100 * st.outlinePx / st.opaque).toFixed(1)}% of pixels are the pure-black outline` });
  return out;
}

export function combatLayout(manifest) {
  const rows = [];
  for (const dir of manifest.directions) for (const [kind, frames] of Object.entries(manifest.motions))
    rows.push({ name: `${dir}/${kind}`, frames: frames.length, airborne: kind === "dodge" ? [1] : [] });
  return { frameSize: manifest.frameSize, columns: manifest.columns, rows };
}
export function monsterLayout(spec) {
  return { frameSize: spec.frame, columns: spec.columns, rows: spec.layout.map((name, i) => ({ name, frames: spec.frames[i], airborne: [] })) };
}
export function checkSheet(rgba, w, h, manifest, opts) { return checkLayout(rgba, w, h, combatLayout(manifest), opts); }
