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
  wmeboosted: ["Boosted", "upgrade"], wmesilenced: ["Silenced", "silenced"]
};
// levelled condition -> its icon
export const LEVEL_ICON = { shaken: "wmeshaken", frightened: "wmefrightened", exposed: "wmeexposed", winded: "wmewinded", bleeding: "wmebleeding", burning: "wmeburning" };
export const status = (id, [name, icon]) => ({ id, _id: id.padEnd(16, "0").slice(0, 16), name, img: I(icon) });
