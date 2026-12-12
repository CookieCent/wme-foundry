// Where Maps End 1.5: rule tables used by the system.

export const WME = {};

WME.abilities = {
  str: "Strength", dex: "Dexterity", con: "Constitution",
  end: "Endurance", int: "Intelligence", luk: "Luck"
};
WME.physical = ["str", "dex", "con", "end"];

WME.skills = {
  athletics: { label: "Athletics", ability: "str" },
  intimidation: { label: "Intimidation", ability: "str" },
  acrobatics: { label: "Acrobatics", ability: "dex" },
  sleight: { label: "Sleight of Hand", ability: "dex" },
  stealth: { label: "Stealth", ability: "dex" },
  medicine: { label: "Medicine", ability: "dex" },
  survival: { label: "Survival", ability: "end" },
  perception: { label: "Perception", ability: "int" },
  investigation: { label: "Investigation", ability: "int" },
  insight: { label: "Insight", ability: "int" },
  persuasion: { label: "Persuasion", ability: "int" },
  deception: { label: "Deception", ability: "int" },
  animal: { label: "Animal Handling", ability: "int" }
};

// Score tables (Core Rules: Rolls and Stats)
WME.maxExertion = s => (s >= 16 ? 14 : s >= 13 ? 12 : s >= 11 ? 10 : 8);
WME.recovery = s => (s >= 16 ? 4 : s >= 13 ? 3 : s >= 11 ? 2 : 1);
WME.speedBonus = s => (s >= 16 ? 10 : s >= 12 ? 5 : 0);
WME.mod = s => Math.floor((s - 10) / 2);

// Boost Exertion by how many Boosts were already taken today
WME.boostFormula = n => (n < 5 ? ["1d4", "1d6", "1d8", "1d10", "1d12"][n] : `1d12 + ${n - 4}`);

WME.dice = { d4: "d4", d6: "d6", d8: "d8", d10: "d10", d12: "d12" };
WME.weaponAbility = { str: "STR", dex: "DEX", best: "STR or DEX (best)", none: "None (flat)" };
WME.damageTypes = {
  physical: "Physical (Armour applies)",
  force: "Force (Armour halved)",
  fire: "Fire", cold: "Cold", lightning: "Lightning", poison: "Poison",
  radiant: "Radiant",
  true: "Ignores Armour"
};
WME.actionTypes = { quick: "Quick", full: "Full", reaction: "Reaction", free: "Free", passive: "Passive" };
WME.magic = { none: "None", resonance: "Resonance", radiance: "Radiance" };
WME.rollTypes = { attack: "Attack vs Evasion", save: "Target save vs DC", none: "No roll" };
WME.armourTypes = { light: "Light (1)", medium: "Medium (2)", heavy: "Heavy (3)", plate: "Full Plate (4)", shield: "Shield", other: "Other" };
WME.ranks = { normal: "Normal", elite: "Elite", boss: "Boss" };

// Levelled conditions: cap, decays at end of turn
WME.levelled = {
  shaken: { label: "Shaken", cap: 3, decay: true, hint: "−X Accuracy and saves" },
  frightened: { label: "Frightened", cap: 3, decay: true, hint: "Shaken X; can't move closer to the source" },
  exposed: { label: "Exposed", cap: 3, decay: true, hint: "−X Armour and −X Evasion" },
  winded: { label: "Winded", cap: 3, decay: true, hint: "Each action costs +X Exertion" },
  bleeding: { label: "Bleeding", cap: 5, decay: false, hint: "Lose X HP at turn start (no Armour); treat to remove" },
  burning: { label: "Burning", cap: 5, decay: true, hint: "X d4 fire at turn start" }
};

// Build-up meters
WME.meters = {
  hemorrhage: { label: "Hemorrhage", type: "physical", fills: "Takes 2d6 damage that ignores Armour, then Bleeding 2." },
  frost: { label: "Frost", type: "physical", fills: "Frozen until the end of its next turn." },
  toxin: { label: "Toxin", type: "physical", fills: "Poisoned (save ends)." },
  slumber: { label: "Slumber", type: "mental", fills: "Asleep (save ends; damage ends it)." },
  dread: { label: "Dread", type: "mental", fills: "Frightened 3." }
};

WME.fatigue = [
  "None",
  "−5 ft Speed; can't Dash",
  "−1 Accuracy and −1 Evasion",
  "Exertion Recovery halved",
  "No offensive Full Actions",
  "Disadvantage on physical rolls",
  "Collapse: Unconscious until rested or DC 15 Medicine"
];

// Token status icons (core Foundry icons)
const I = n => `icons/svg/${n}.svg`;
WME.statusEffects = [
  ["dead", "Dead", "skull"],
  ["unconscious", "Unconscious", "unconscious"],
  ["asleep", "Asleep", "sleep"],
  ["incapacitated", "Incapacitated", "daze"],
  ["stunned", "Stunned", "daze"],
  ["paralysed", "Paralysed", "paralysis"],
  ["frozen", "Frozen", "frozen"],
  ["staggered", "Staggered", "falling"],
  ["dazed", "Dazed", "stoned"],
  ["surprised", "Surprised", "hazard"],
  ["restrained", "Restrained", "net"],
  ["grappled", "Grappled", "anchor"],
  ["immobilised", "Immobilised", "padlock"],
  ["slowed", "Slowed", "clockwork"],
  ["chilled", "Chilled", "ice-aura"],
  ["prone", "Prone", "falling"],
  ["engaged", "Engaged", "combat"],
  ["shaken", "Shaken", "terror"],
  ["frightened", "Frightened", "terror"],
  ["exposed", "Exposed", "downgrade"],
  ["winded", "Winded", "wing"],
  ["bleeding", "Bleeding", "blood"],
  ["burning", "Burning", "fire"],
  ["marked", "Marked", "target"],
  ["guardbroken", "Guard Broken", "shield"],
  ["weakened", "Weakened", "degen"],
  ["poisoned", "Poisoned", "poison"],
  ["corroded", "Corroded", "acid"],
  ["wet", "Wet", "waterfall"],
  ["oiled", "Oiled", "tankard"],
  ["breathless", "Breathless", "silenced"],
  ["adrenaline", "Adrenaline", "upgrade"],
  ["taunted", "Taunted", "sword"],
  ["charmed", "Charmed", "heal"],
  ["blinded", "Blinded", "blind"],
  ["deafened", "Deafened", "deaf"],
  ["invisible", "Invisible", "invisible"],
  ["hidden", "Hidden", "mystery-man"],
  ["silenced", "Silenced", "silenced"],
  ["unstable", "Unstable", "lightning"],
  ["hallowed", "Hallowed", "angel"],
  ["profaned", "Profaned", "cancel"],
  ["berserk", "Berserk", "explosion"],
  ["encumbered", "Encumbered", "anchor"],
  ["dodging", "Dodging", "shield"],
  ["boosted", "Boosted", "upgrade"]
].reduce((o, [id, name, icon], i) => {
  // v14: CONFIG.statusEffects is an object keyed by id; _id must be 16 characters
  o[id] = { id, _id: `wme${id}`.padEnd(16, "0").slice(0, 16), name, img: I(icon), order: i };
  return o;
}, {});

WME.speedZero = ["stunned", "paralysed", "unconscious", "asleep", "frozen", "restrained", "grappled", "immobilised"];
