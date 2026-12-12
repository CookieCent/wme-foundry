import { WME } from "./config.mjs";

const F = foundry.data.fields;
const num = (initial = 0, opts = {}) => new F.NumberField({ required: true, nullable: false, integer: true, initial, ...opts });
const bool = (initial = false) => new F.BooleanField({ initial });
const str = (initial = "", opts = {}) => new F.StringField({ required: true, blank: true, initial, ...opts });
const pool = (v = 0, b = 0) => new F.SchemaField({ value: num(v, { min: 0 }), base: num(b, { min: 0 }) });

function levelledSchema() {
  const o = {};
  for (const k of Object.keys(WME.levelled)) o[k] = num(0, { min: 0 });
  return new F.SchemaField(o);
}
function meterSchema() {
  const o = {};
  for (const k of Object.keys(WME.meters)) o[k] = new F.SchemaField({ value: num(0, { min: 0 }), last: num(-1), bumps: num(0, { min: 0 }) });
  return new F.SchemaField(o);
}
function abilitySchema(score) {
  const o = {};
  for (const k of Object.keys(WME.abilities)) o[k] = new F.SchemaField({ value: num(k === "luk" ? 0 : score), save: bool() });
  return new F.SchemaField(o);
}

/* Shared derived pieces for both actor types. */
function deriveCommon(sys, actor) {
  const st = actor.statuses ?? new Set();
  const c = sys.cond;
  sys.shaken = Math.max(c.shaken, c.frightened);
  // meter thresholds
  const rankAdd = sys.rank === "elite" ? 2 : sys.rank === "boss" ? 2 * (sys.threat || 1) : 0;
  sys.meterMax = {};
  for (const [k, m] of Object.entries(WME.meters)) {
    const base = 5 + (m.type === "physical" ? sys.abilities.con.mod : sys.abilities.int.mod);
    sys.meterMax[k] = Math.max(1, base + rankAdd + 2 * sys.meters[k].bumps);
  }
  // armour and evasion modifiers
  sys.armour = Math.max(0, sys.armour - c.exposed + (st.has("frozen") ? 2 : 0));
  sys.evasion = sys.evasion - c.exposed - (sys.fatigue >= 2 ? 1 : 0);
  // speed
  if (WME.speedZero.some(s => st.has(s))) sys.speed = 0;
  else if (st.has("slowed") || st.has("chilled")) sys.speed = Math.floor(sys.speed / 10) * 5;
  sys.bloodied = sys.hp.value <= Math.floor(sys.hp.max / 2);
  sys.desperate = sys.hp.value <= Math.floor(sys.hp.max / 4);
}

export class CharacterData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      abilities: abilitySchema(10),
      skills: new F.SchemaField(Object.fromEntries(Object.keys(WME.skills).map(k => [k, bool()]))),
      hp: new F.SchemaField({ value: num(30, { min: 0 }), temp: num(0, { min: 0 }), bonus: num(0) }),
      exertion: new F.SchemaField({ value: num(0, { min: 0 }), bonus: num(0), recoveryBonus: num(0) }),
      fatigue: num(0, { min: 0, max: 6 }),
      resonance: pool(0, 0),
      radiance: pool(0, 0),
      bonus: new F.SchemaField({ evasion: num(0), armour: num(0), accuracy: num(0), speed: num(0), parry: num(0) }),
      boost: new F.SchemaField({ count: num(0, { min: 0 }), active: bool(), lastTurn: bool() }),
      death: new F.SchemaField({ success: num(0, { min: 0, max: 3 }), fail: num(0, { min: 0, max: 3 }), desperate: num(0, { min: 0, max: 3 }) }),
      inspiration: bool(),
      fortune: num(0, { min: 0 }),
      cond: levelledSchema(),
      meters: meterSchema(),
      rank: str("normal"),
      threat: num(1),
      level: num(1),
      mainClass: str(),
      subclass: str(),
      race: str(),
      notes: new F.HTMLField()
    };
  }

  prepareDerivedData() {
    const actor = this.parent;
    const a = this.abilities;
    for (const [k, ab] of Object.entries(a)) ab.mod = k === "luk" ? ab.value : WME.mod(ab.value);
    const items = actor.items ?? [];
    const eq = t => items.filter(i => i.type === t && i.system.equipped);

    this.hp.max = 10 + a.con.value * 2 + this.hp.bonus;
    this.exertion.max = Math.max(1, WME.maxExertion(a.con.value) - this.fatigue + this.exertion.bonus);
    let rec = WME.recovery(a.end.value) + this.exertion.recoveryBonus;
    if (this.fatigue >= 3) rec = Math.floor(rec / 2);
    if (actor.statuses?.has("encumbered")) rec -= 1;
    this.exertion.recovery = Math.max(0, rec);

    // armour / shield / foci from equipped items
    const armours = eq("armour");
    const body = armours.filter(i => i.system.kind !== "shield");
    const shields = armours.filter(i => i.system.kind === "shield");
    const live = i => i.system.durability.max === 0 || i.system.durability.value > 0;
    this.armour = Math.max(0, ...body.filter(live).map(i => i.system.armour)) + this.bonus.armour;
    const shieldEv = shields.filter(live).reduce((s, i) => s + i.system.evasion, 0);
    this.parry = Math.max(0, ...shields.filter(live).map(i => i.system.parry)) + this.bonus.parry;
    this.evasion = 10 + a.dex.mod + shieldEv + this.bonus.evasion + body.reduce((s, i) => s + i.system.evasion, 0);
    const armourPenalty = armours.reduce((s, i) => s + (i.system.speedPenalty || 0), 0);
    this.speed = 25 + WME.speedBonus(a.end.value) + this.bonus.speed - armourPenalty
      - (this.fatigue >= 1 ? 5 : 0) - (actor.statuses?.has("encumbered") ? 5 : 0);
    const foci = eq("focus");
    this.resonance.max = this.resonance.base + foci.reduce((s, i) => s + (i.system.magic === "resonance" ? i.system.poolBonus : 0), 0);
    this.radiance.max = this.radiance.base + foci.reduce((s, i) => s + (i.system.magic === "radiance" ? i.system.poolBonus : 0), 0);
    this.accuracyBonus = this.bonus.accuracy - (this.fatigue >= 2 ? 1 : 0);
    this.dc = 8 + Math.max(a.int.mod, 0) + 2;
    this.fortuneMax = Math.max(0, a.luk.value);
    deriveCommon(this, actor);
    this.accuracyBonus -= this.shaken;
    this.passiveSearch = 10 + a.int.mod;
  }
}

export class NpcData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      abilities: new F.SchemaField(Object.fromEntries(Object.keys(WME.abilities).map(k =>
        [k, new F.SchemaField({ mod: num(0), save: bool() })]))),
      hp: new F.SchemaField({ value: num(20, { min: 0 }), max: num(20), temp: num(0, { min: 0 }) }),
      exertion: new F.SchemaField({ value: num(0, { min: 0 }), max: num(0), recovery: num(0) }),
      fatigue: num(0, { min: 0, max: 6 }),
      resonance: pool(0, 0),
      radiance: pool(0, 0),
      evasionBase: num(10),
      armourBase: num(0),
      accuracy: num(3),
      parryBase: num(0),
      speedBase: num(30),
      dcBase: num(12),
      rank: str("normal"),
      threat: num(1, { min: 1, max: 4 }),
      morale: str(),
      senses: str(),
      resist: str(),
      cond: levelledSchema(),
      meters: meterSchema(),
      notes: new F.HTMLField()
    };
  }

  prepareDerivedData() {
    const actor = this.parent;
    for (const ab of Object.values(this.abilities)) ab.value = ab.mod;
    this.armour = this.armourBase;
    this.evasion = this.evasionBase;
    this.parry = this.parryBase;
    this.speed = this.speedBase;
    this.dc = this.dcBase;
    this.resonance.max = this.resonance.base;
    this.radiance.max = this.radiance.base;
    deriveCommon(this, actor);
    this.accuracyBonus = this.accuracy - this.shaken - (this.fatigue >= 2 ? 1 : 0);
  }
}

const dur = () => new F.SchemaField({ value: num(3, { min: 0 }), max: num(3, { min: 0 }) });

export class WeaponData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      family: str(), die: str("d8"), dice: num(1, { min: 0 }), ability: str("best"),
      proficient: bool(true), accuracy: num(0), damageBonus: num(0), damageType: str("physical"),
      exertionQuick: num(1, { min: 0 }), exertionFull: num(2, { min: 0 }), slow: bool(),
      range: str(), traits: str(), equipped: bool(true), slots: num(1), durability: dur(),
      fragile: bool(), description: new F.HTMLField()
    };
  }
}
export class ArmourData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      kind: str("light"), armour: num(1), evasion: num(0), parry: num(0), strReq: num(0), speedPenalty: num(0),
      traits: str(), equipped: bool(true), slots: num(1), durability: dur(), description: new F.HTMLField()
    };
  }
}
export class FocusData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      magic: str("resonance"), accuracy: num(0), damageBonus: num(0), poolBonus: num(0),
      unstableFlaw: bool(), traits: str(), equipped: bool(true), slots: num(1), durability: dur(),
      fragile: bool(), description: new F.HTMLField()
    };
  }
}
export class AbilityData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      source: str(), action: str("quick"), exertion: num(0, { min: 0 }), magic: str("none"),
      cost: num(0, { min: 0 }), roll: str("none"), ability: str("int"), proficient: bool(true),
      accuracy: num(0), saveAbility: str("dex"), dcOverride: num(0), damage: str(), damageType: str("physical"),
      uses: new F.SchemaField({ value: num(0, { min: 0 }), max: num(0, { min: 0 }) }),
      description: new F.HTMLField()
    };
  }
}
export class GearData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      quantity: num(1, { min: 0 }), slots: num(1),
      uses: new F.SchemaField({ value: num(0, { min: 0 }), max: num(0, { min: 0 }) }),
      description: new F.HTMLField()
    };
  }
}
