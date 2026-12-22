// Where Maps End 1.5 tables, for the dnd5e add-on.
export const MOD = "wme-rules";

// dnd5e keeps its ability keys; WIS is shown as Endurance and CHA as Luck.
export const AB = { str: "str", dex: "dex", con: "con", end: "wis", int: "int", luk: "cha" };

export const maxExertion = s => (s >= 16 ? 14 : s >= 13 ? 12 : s >= 11 ? 10 : 8);
export const recovery = s => (s >= 16 ? 4 : s >= 13 ? 3 : s >= 11 ? 2 : 1);
export const boostFormula = n => (n < 5 ? ["1d4", "1d6", "1d8", "1d10", "1d12"][n] : `1d12 + ${n - 4}`);

export const LEVELLED = {
  shaken: { label: "Shaken", cap: 3, decay: true, hint: "−X Accuracy and saves" },
  frightened: { label: "Frightened", cap: 3, decay: true, hint: "Shaken X; can't move closer to the source" },
  exposed: { label: "Exposed", cap: 3, decay: true, hint: "−X Armour and −X Evasion" },
  winded: { label: "Winded", cap: 3, decay: true, hint: "Each action costs +X Exertion" },
  bleeding: { label: "Bleeding", cap: 5, decay: false, hint: "Lose X HP at turn start (no Armour)" },
  burning: { label: "Burning", cap: 5, decay: true, hint: "X d4 fire at turn start" }
};

export const METERS = {
  hemorrhage: { label: "Hemorrhage", type: "physical", fills: "Takes 2d6 damage that ignores Armour, then Bleeding 2." },
  frost: { label: "Frost", type: "physical", fills: "Frozen until the end of its next turn." },
  toxin: { label: "Toxin", type: "physical", fills: "Poisoned (save ends)." },
  slumber: { label: "Slumber", type: "mental", fills: "Asleep (save ends; damage ends it)." },
  dread: { label: "Dread", type: "mental", fills: "Frightened 3." }
};

export const FATIGUE = [
  "Rested",
  "−5 ft Speed; can't Dash",
  "−1 Accuracy and −1 Evasion",
  "Exertion Recovery halved",
  "No offensive Full Actions",
  "Disadvantage on physical rolls",
  "Collapse: Unconscious until rested or DC 15 Medicine"
];

// Extra token status icons WME needs that dnd5e doesn't have
const I = n => `icons/svg/${n}.svg`;
export const STATUSES = {
  wmeshaken: ["Shaken", "terror"], wmefrightened: ["Frightened", "terror"], wmeexposed: ["Exposed", "downgrade"], wmewinded: ["Winded", "wing"],
  wmebleeding: ["Bleeding", "blood"], wmeburning: ["Burning", "fire"], wmefrozen: ["Frozen", "frozen"],
  wmestaggered: ["Staggered", "falling"], wmedazed: ["Dazed", "daze"], wmeslowed: ["Slowed", "clockwork"],
  wmechilled: ["Chilled", "ice-aura"], wmeengaged: ["Engaged", "combat"], wmemarked: ["Marked", "target"],
  wmeguardbroken: ["Guard Broken", "shield"], wmeweakened: ["Weakened", "degen"], wmecorroded: ["Corroded", "acid"],
  wmewet: ["Wet", "waterfall"], wmeoiled: ["Oiled", "tankard"], wmebreathless: ["Breathless", "silenced"],
  wmeadrenaline: ["Adrenaline", "upgrade"], wmetaunted: ["Taunted", "sword"], wmeunstable: ["Unstable", "lightning"],
  wmehallowed: ["Hallowed", "angel"], wmeprofaned: ["Profaned", "cancel"], wmeberserk: ["Berserk", "explosion"],
  wmeboosted: ["Boosted", "upgrade"], wmesilenced: ["Silenced", "silenced"], wmeimmobilised: ["Immobilised", "net"]
};
// levelled condition -> its icon
export const LEVEL_ICON = { shaken: "wmeshaken", frightened: "wmefrightened", exposed: "wmeexposed", winded: "wmewinded", bleeding: "wmebleeding", burning: "wmeburning" };
export const status = (id, [name, icon]) => ({ id, _id: id.padEnd(16, "0").slice(0, 16), name, img: I(icon) });

// Inventory slots: 10 base + STR bonus + worn containers (Core Rules: Equipment, Inventory and Durability)
// Speed: 25 ft + Endurance bonus (12–15: +5 ft, 16+: +10 ft)
export const endSpeed = s => (s >= 16 ? 10 : s >= 12 ? 5 : 0);
// Conditions that set Speed to 0, and ones that halve it (round down to 5 ft)
export const SPEED_ZERO = { wmeimmobilised: "Immobilised", wmefrozen: "Frozen", restrained: "Restrained", grappled: "Grappled", stunned: "Stunned",
  paralyzed: "Paralysed", unconscious: "Unconscious", petrified: "Petrified", sleeping: "Asleep" };
export const SPEED_HALF = { wmeslowed: "Slowed", wmechilled: "Chilled" };
// Conditions that last until the end of the affected creature's next turn
export const NEXT_TURN = ["wmeimmobilised", "wmefrozen"];
export const MAX_FLOW = 3;

export const strSlots = s => (s >= 16 ? 8 : s >= 14 ? 6 : s >= 12 ? 4 : s >= 10 ? 2 : 0);
const NO_SLOTS = new Set(["feat", "spell", "class", "subclass", "background", "race", "facility"]);

/** Slots one of this item takes (before quantity). A number set on the item's WME box wins. */
export function itemSlots(item) {
  const f = item.flags?.[MOD]?.slots;
  if (f !== undefined && f !== null && f !== "") return Number(f) || 0;
  if (NO_SLOTS.has(item.type)) return 0;
  const s = item.system ?? {}, t = s.type?.value ?? "";
  const desc = s.description?.value ?? "";
  const extra = (/\bBulky\b/.test(desc) ? 1 : 0) + (/\bWeighty\b/.test(desc) ? 1 : 0);
  switch (item.type) {
    case "weapon": {
      const fam = item.flags?.[MOD]?.family;
      let n = /\bMassive\b/.test(desc) ? 3 : /\bSuper Heavy\b/.test(desc) ? 2 : (fam === "Crossbows" && !/hand/i.test(item.name)) ? 2 : 1;
      return Math.min(3, n + extra);
    }
    case "equipment":
      if (["light", "medium", "heavy", "shield"].includes(t)) return Math.min(3, 2 + extra);
      if (["clothing", "ring", "natural"].includes(t)) return 0;
      return 1 + extra;
    case "consumable": return ["potion", "scroll", "poison"].includes(t) ? 0 : 1;
    case "loot": return t === "gem" ? 0 : 1;
    case "container": return 0;
    default: return 1;
  }
}

/** Slots used and available for an actor. */
export function slotsFor(actor) {
  let used = 0, bonus = 0;
  for (const i of actor.items) {
    if (i.container) continue; // inside a dnd5e container
    const q = Math.max(0, Number(i.system?.quantity ?? 1));
    used += itemSlots(i) * (i.type === "weapon" || i.type === "equipment" ? Math.max(1, q) : q);
    const c = Number(i.flags?.[MOD]?.containerSlots ?? 0);
    if (c && (i.system?.equipped ?? true)) bonus += c;
    if (i.type === "feat" && i.name === "Powerful Build") bonus += 4;
    if (i.type === "feat" && i.name === "Little Pack") bonus -= 2;
  }
  // A worn quiver holds one bundle of 20 arrows or bolts in 0 slots
  const quiver = actor.items.some(i => /quiver/i.test(i.name) && (i.system?.equipped ?? true));
  if (quiver && actor.items.some(i => i.type === "consumable" && i.system?.type?.value === "ammo" && !i.container)) used = Math.max(0, used - 1);
  const str = actor.system?.abilities?.str?.value ?? 10;
  const max = Math.max(0, 10 + strSlots(str) + bonus + Number(actor.flags?.[MOD]?.slotBonus ?? 0));
  return { used, max, over: used > max };
}
