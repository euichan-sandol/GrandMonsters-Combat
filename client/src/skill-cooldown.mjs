// Pure cooldown presentation: fraction (1 = just used, 0 = ready) and the big centre number.
export function cooldownView(remainingMs, totalMs) {
  const remaining = Number.isFinite(remainingMs) ? Math.max(0, remainingMs) : 0;
  const total = Math.max(1, Number.isFinite(totalMs) ? totalMs : remaining || 1);
  return { fraction: remaining > 0 ? Math.min(1, remaining / total) : 0, text: remaining > 0 ? String(Math.ceil(remaining / 100) / 10) : "" };
}
export function applyCooldown(button, remainingMs, totalMs) {
  const v = cooldownView(remainingMs, totalMs);
  button.style.setProperty("--cd", String(v.fraction));
  button.dataset.cd = v.text;
  button.classList.toggle("cooling", v.fraction > 0);
}
