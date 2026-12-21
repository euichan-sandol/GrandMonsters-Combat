// Damage numbers: large Galmuri glyphs, 6px pure-black stroke, warm white / gold / cyan fills.
// Readable on both the muted meadow and the stone arena, including under sparks and white flashes.
export const DAMAGE_FONT = '"Galmuri11 UI", "Malgun Gothic", monospace';
export function damageStyle(color = "#fff6dc", size = 22) {
  return { fontFamily: DAMAGE_FONT, fontSize: size + "px", fontStyle: "bold", color, stroke: "#000000", strokeThickness: 6 };
}
