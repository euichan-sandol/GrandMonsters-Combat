// Character look chosen at creation: a hair style and a class style (the starting outfit and weapon). Stored on the server, shown to everyone.
export const HAIRS = Object.freeze(["spiky", "shaggy", "bob", "ponytail", "twintail"]);
export const STYLES = Object.freeze(["sword", "bow", "staff"]);
export const HAIR_LABEL = Object.freeze({ spiky: "삐죽머리", shaggy: "샤기컷", bob: "단발", ponytail: "포니테일", twintail: "트윈테일" });
export const STYLE_LABEL = Object.freeze({ sword: "검 · 가죽갑옷", bow: "활 · 경갑", staff: "지팡이 · 로브" });
// Anything not on the lists becomes "" (the client then falls back to a look derived from the id and the job).
export function cleanLook(look) {
  const hair = typeof look?.hair === "string" && HAIRS.includes(look.hair) ? look.hair : "";
  const style = typeof look?.style === "string" && STYLES.includes(look.style) ? look.style : "";
  return { hair, style };
}

// Drawn outfit layers: the worn body item decides first, otherwise the class style chosen at creation, otherwise the swordsman outfit.
export const OUTFITS = Object.freeze(["swordsman", "archer", "mage", "hooded"]);
export const OUTFIT_OF_ITEM = Object.freeze({ "leather-armor": "swordsman", "archer-tunic": "archer", "mage-robe": "mage", "hooded-robe": "hooded" });
export const OUTFIT_OF_STYLE = Object.freeze({ sword: "swordsman", bow: "archer", staff: "mage" });
export const outfitFor = (armorId, style) => OUTFIT_OF_ITEM[armorId] ?? OUTFIT_OF_STYLE[style] ?? "swordsman";

// Drawn weapon layers: a class weapon item decides, otherwise the class style chosen at creation.
export const WEAPON_LAYERS = Object.freeze(["sword", "bow", "staff"]);
export const WEAPON_OF_ITEM = Object.freeze({ "class-sword": "sword", "class-bow": "bow", "class-staff": "staff" });
export const WEAPON_OF_STYLE = Object.freeze({ sword: "sword", bow: "bow", staff: "staff" });
export const weaponLayerFor = (weaponId, style) => WEAPON_OF_ITEM[weaponId] ?? WEAPON_OF_STYLE[style] ?? "sword";
