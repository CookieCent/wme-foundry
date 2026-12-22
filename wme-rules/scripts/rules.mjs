// Core WME mechanics on top of dnd5e actors.
import { MOD, AB, maxExertion, recovery, boostFormula, LEVELLED, METERS, FATIGUE, LEVEL_ICON, slotsFor, endSpeed, SPEED_ZERO, SPEED_HALF, NEXT_TURN, MAX_FLOW } from "./config.mjs";

const { DialogV2 } = foundry.applications.api;
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ESC[c]);
export const setting = k => game.settings.get(MOD, k);
const isPC = a => a?.type === "character";
const flag = (a, k, d) => a.getFlag(MOD, k) ?? d;

export async function card(actor, title, body, rolls = []) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="wme-card"><header>${esc(title)}</header>${body}</div>`,
    rolls
  });
}

/* ---------- Derived data (runs after dnd5e's own) ---------- */

/** Luck: the panel's value if set, else a CHA score of 0–5 read as Luck itself, else 0. */
export function luckOf(actor) {
  const f = actor.getFlag(MOD, "luck");
  if (f !== undefined && f !== null) return Math.clamp(Number(f) || 0, -5, 5);
  const v = Number(actor._source.system?.abilities?.cha?.value ?? 10);
  return v >= 0 && v <= 5 ? v : 0;
}

export function deriveWME(actor) {
  if (!["character", "npc"].includes(actor.type)) return;
  const s = actor.system;
  const st = actor.statuses ?? new Set();
  const cond = flag(actor, "cond", {});
  const lvl = k => Number(cond[k] ?? 0);
  const fat = Number(s.attributes?.exhaustion ?? 0);
  const shaken = Math.max(lvl("shaken"), lvl("frightened"));
  const W = actor.wme = { cond, fatigue: fat, shaken };

  // Luck (CHA) runs −5 to +5 and is its own modifier
  const cha = s.abilities?.cha;
  if (cha) {
    const L = luckOf(actor), d = L - (cha.mod ?? 0);
    cha.mod = L;
    if (cha.save && Number.isFinite(cha.save.value)) cha.save.value += d;
    if (Number.isFinite(cha.attack)) cha.attack += d;
    if (Number.isFinite(cha.dc)) cha.dc += d;
    W.luck = L;
  }

  // Armour (damage reduction)
  let armour = 0;
  if (isPC(actor) || flag(actor, "armour", null) === null) {
    for (const i of actor.items) {
      if (i.type !== "equipment" || !i.system.equipped) continue;
      const t = i.system.type?.value;
      if (!["light", "medium", "heavy"].includes(t)) continue;
      const d = i.getFlag(MOD, "durability");
      if (d && d.max > 0 && d.value <= 0) continue; // broken armour gives nothing
      armour = Math.max(armour, Number(i.getFlag(MOD, "armour") ?? { light: 1, medium: 2, heavy: 3 }[t]));
    }
  }
  armour += Number(flag(actor, "armour", 0)) + Number(flag(actor, "armourBonus", 0));
  armour = armour - lvl("exposed") + (st.has("wmefrozen") ? 2 : 0);
  W.armour = Math.max(0, armour);

  // Evasion = AC
  const ac = s.attributes?.ac;
  if (ac && Number.isFinite(ac.value)) ac.value -= lvl("exposed") + (fat >= 2 ? 1 : 0);

  // Accuracy and save penalties
  const accPen = shaken + (fat >= 2 ? 1 : 0);
  if (s.bonuses) {
    const add = (o, k, n) => { if (o && n) o[k] = `${o[k] || ""} - ${n}`; };
    for (const t of ["mwak", "rwak", "msak", "rsak"]) add(s.bonuses[t], "attack", accPen);
    add(s.bonuses.abilities, "save", shaken);
  }

  // Speed: characters walk 25 ft + END bonus (+ the panel's bonus); −5 ft from Fatigue 1
  // (dnd5e's own exhaustion reduction is turned off). Conditions come last, after encumbrance.
  const mv = s.attributes?.movement;
  const why = [];
  if (mv && isPC(actor) && setting("autoSpeed")) {
    const endB = endSpeed(s.abilities?.[AB.end]?.value ?? 10), bonus = Number(flag(actor, "speedBonus", 0));
    mv.walk = 25 + endB + bonus;
    if (endB) why.push(`END +${endB}`);
    if (bonus) why.push(`bonus ${bonus > 0 ? "+" : ""}${bonus}`);
  }
  if (mv && fat >= 1 && Number.isFinite(mv.walk)) { mv.walk = Math.max(0, mv.walk - 5); why.push("Fatigue −5"); }

  // Exertion pool (characters: resources.primary)
  const con = s.abilities?.con?.value ?? 10, end = s.abilities?.[AB.end]?.value ?? 10;
  if (isPC(actor) && s.resources?.primary) {
    const p = s.resources.primary;
    p.max = Math.max(1, maxExertion(con) - fat + Number(flag(actor, "exertionBonus", 0)));
    p.label = "Exertion";
    let rec = recovery(end);
    if (fat >= 3) rec = Math.floor(rec / 2);
    W.recovery = Math.max(0, rec);
    W.exertion = p;
    if (s.resources.secondary && !s.resources.secondary.label) s.resources.secondary.label = "Resonance";
    if (s.resources.tertiary && !s.resources.tertiary.label) s.resources.tertiary.label = "Radiance";
  } else {
    const e = flag(actor, "exertion", { value: 0, max: 0, recovery: 0 });
    W.exertion = { value: e.value ?? 0, max: e.max ?? 0 };
    W.recovery = e.recovery ?? 0;
  }

  // Inventory slots replace dnd5e's weight-based encumbrance (characters only)
  if (isPC(actor)) {
    const sl = W.slots = slotsFor(actor);
    const enc = s.attributes?.encumbrance;
    if (enc) {
      Object.assign(enc, { value: sl.used, max: sl.max, encumbered: sl.over, pct: sl.max ? Math.clamp((sl.used * 100) / sl.max, 0, 100) : 100,
        thresholds: { encumbered: sl.max, heavilyEncumbered: sl.max, maximum: sl.max }, stops: { encumbered: 100, heavilyEncumbered: 100 } });
    }
    if (sl.over) {
      W.recovery = Math.max(0, (W.recovery ?? 0) - 1);
      if (mv && Number.isFinite(mv.walk)) { mv.walk = Math.max(0, mv.walk - 5); why.push("encumbered −5"); }
    }
  }
  if (mv && Number.isFinite(mv.walk)) {
    const zero = Object.keys(SPEED_ZERO).find(k => st.has(k)), half = Object.keys(SPEED_HALF).find(k => st.has(k));
    if (zero) { mv.walk = 0; why.push(`${SPEED_ZERO[zero]}: 0`); }
    else if (half) { mv.walk = Math.floor(mv.walk / 2 / 5) * 5; why.push(`${SPEED_HALF[half]}: halved`); }
    W.speed = mv.walk; W.speedWhy = why.join(", ");
  }

  // Fighter Flow (0–3): weapon attacks crit on (20 − Flow)–20
  W.fighter = isFighter(actor);
  W.flow = Math.clamp(Number(flag(actor, "flow", 0)) || 0, 0, MAX_FLOW);
  if (W.fighter) {
    const base = Number(actor._source.flags?.dnd5e?.weaponCriticalThreshold) || 20;
    actor.flags.dnd5e ??= {};
    if (W.flow) actor.flags.dnd5e.weaponCriticalThreshold = Math.min(base, 20 - W.flow);
    W.crit = Math.min(base, 20 - W.flow);
  }

  // HP = 10 + CON × 2. dnd5e has already clamped hp.value to its own max (0 with no class),
  // so start again from the stored value. A max typed on the sheet still wins.
  if (isPC(actor) && setting("autoHP") && s.attributes?.hp) {
    const hp = s.attributes.hp;
    const src = actor._source.system?.attributes?.hp ?? {};
    hp.max = (src.max ?? (10 + con * 2)) + Number(flag(actor, "hpBonus", 0));
    hp.effectiveMax = Math.max(hp.max + (hp.tempmax ?? 0), 0);
    hp.value = Math.clamp(Number(src.value ?? hp.value ?? 0), 0, hp.effectiveMax);
    hp.damage = hp.effectiveMax - hp.value;
    hp.pct = hp.effectiveMax ? Math.clamp(Math.round((hp.value / hp.effectiveMax) * 100), 0, 100) : 0;
  }

  // Build-up thresholds
  const rank = flag(actor, "rank", "normal"), threat = Number(flag(actor, "threat", 1));
  const rankAdd = rank === "elite" ? 2 : rank === "boss" ? 2 * threat : 0;
  const meters = flag(actor, "meters", {});
  W.meters = {};
  for (const [k, m] of Object.entries(METERS)) {
    const mod = m.type === "physical" ? s.abilities?.con?.mod ?? 0 : s.abilities?.int?.mod ?? 0;
    const cur = meters[k] ?? {};
    W.meters[k] = { value: cur.value ?? 0, last: cur.last ?? -1, bumps: cur.bumps ?? 0, max: Math.max(1, 5 + mod + rankAdd + 2 * (cur.bumps ?? 0)) };
  }
}

/** A Fighter: a dnd5e "fighter" class item, a Fighter node, or the Flow flag already in use. */
export function isFighter(actor) {
  if (!isPC(actor)) return false;
  for (const i of actor.items) {
    if (i.type === "class" && i.system.identifier === "fighter") return true;
    if (i.type === "feat" && /^Fighter\b/.test(i.system?.requirements ?? "")) return true;
  }
  return actor.getFlag(MOD, "flow") !== undefined;
}

/* ---------- Flow ---------- */

export async function setFlow(actor, v, why = "") {
  const old = actor.wme?.flow ?? 0, n = Math.clamp(v, 0, MAX_FLOW);
  if (n !== old) await actor.setFlag(MOD, "flow", n);
  return n;
}

/* ---------- Exertion ---------- */

async function setExertion(actor, value) {
  if (isPC(actor)) return actor.update({ "system.resources.primary.value": Math.max(0, value) });
  return actor.setFlag(MOD, "exertion.value", Math.max(0, value));
}

export async function spendExertion(actor, cost, { action = true, label = "" } = {}) {
  const W = actor.wme; if (!W) return;
  if (action && actor.statuses.has("wmeadrenaline")) cost = 0;
  else if (action) cost += Number(W.cond.winded ?? 0);
  if (!cost) return;
  const max = W.exertion.max || 0;
  let value = (W.exertion.value || 0) + cost;
  if (max > 0 && value > max) {
    value -= max;
    const fat = Math.min(6, W.fatigue + 1);
    await actor.update({ "system.attributes.exhaustion": fat });
    await setExertion(actor, value);
    await card(actor, "Over the limit!", `<p class="bad">${esc(label || "That")} pushed Exertion past ${max}.</p>
      <p>Fatigue → <b>${fat}</b> (${FATIGUE[fat]}). Exertion carries over: <b>${value}</b>.</p>
      <p><b>Your turn ends, and no Reaction until your next turn.</b></p>`);
    if (fat >= 6) await actor.toggleStatusEffect("unconscious", { active: true });
  } else await setExertion(actor, value);
}

export async function askExertion(actor) {
  const v = await DialogV2.prompt({
    window: { title: "Spend Exertion" },
    content: `<div class="wme-dialog"><label>Exertion <input type="number" name="n" value="1" autofocus></label>
      <label><input type="checkbox" name="act" checked> Counts as an action (Winded / Adrenaline apply)</label></div>`,
    ok: { label: "Spend", callback: (e, b) => ({ n: Number(b.form.elements.n.value) || 0, act: b.form.elements.act.checked }) },
    rejectClose: false
  });
  if (v) await spendExertion(actor, v.n, { action: v.act, label: "Action" });
}

export async function boost(actor) {
  const n = Number(flag(actor, "boostCount", 0));
  const formula = boostFormula(n);
  const roll = await new Roll(formula).evaluate();
  await actor.setFlag(MOD, "boostCount", n + 1);
  await actor.setFlag(MOD, "boosted", true);
  await actor.toggleStatusEffect("wmeboosted", { active: true });
  await card(actor, `Boost #${n + 1} today`, `<p>+1 Quick Action this turn. It can be a second attack with a weapon you've already attacked with this turn (that attack costs +1 Exertion). Exertion <b>${roll.total}</b> (${formula}).</p><p class="note">No Exertion recovery at the start of your next turn.</p>`, [roll]);
  await spendExertion(actor, roll.total, { action: false, label: "Boost" });
}

/* ---------- Levelled conditions and meters ---------- */

export async function setLevel(actor, key, level) {
  level = Math.clamp(level, 0, LEVELLED[key].cap);
  await actor.setFlag(MOD, `cond.${key}`, level);
  const icon = LEVEL_ICON[key];
  if (icon && (level > 0) !== actor.statuses.has(icon)) await actor.toggleStatusEffect(icon, { active: level > 0 });
}

export async function addBuildup(actor, key, amount) {
  const m = actor.wme.meters[key];
  const round = game.combat?.round ?? 0;
  const value = Math.max(0, m.value + amount);
  if (amount > 0 && value >= m.max) {
    const bumps = m.bumps + (flag(actor, "rank", "normal") !== "normal" ? 1 : 0);
    await actor.setFlag(MOD, `meters.${key}`, { value: 0, last: round, bumps });
    await card(actor, `${METERS[key].label} meter fills!`, `<p class="bad">${METERS[key].fills}</p>`);
    if (key === "frost") await actor.toggleStatusEffect("wmefrozen", { active: true });
    if (key === "toxin") await actor.toggleStatusEffect("poisoned", { active: true });
    if (key === "slumber") await actor.toggleStatusEffect("sleeping", { active: true });
    if (key === "dread") await setLevel(actor, "frightened", 3);
    if (key === "hemorrhage") {
      const r = await new Roll("2d6").evaluate();
      await loseHP(actor, r.total);
      await setLevel(actor, "bleeding", Number(actor.wme.cond.bleeding ?? 0) + 2);
      await card(actor, "Hemorrhage", `<p>${r.total} damage (ignores Armour), Bleeding +2.</p>`, [r]);
    }
  } else await actor.setFlag(MOD, `meters.${key}`, { value, last: amount > 0 ? round : m.last, bumps: m.bumps });
}

async function loseHP(actor, n) {
  const hp = actor.system.attributes.hp;
  const temp = Math.max(0, (hp.temp || 0) - n);
  const rest = Math.max(0, n - (hp.temp || 0));
  await actor.update({ "system.attributes.hp.temp": temp, "system.attributes.hp.value": Math.max(0, hp.value - rest) });
}

/* ---------- Armour against incoming damage (dnd5e.preCalculateDamage) ---------- */

const NOT_DAMAGE = new Set(["healing", "temphp", "maximum"]);
export function armourHook(actor, damages, options) {
  if (!setting("armour") || !actor.wme) return;
  const parts = damages.filter(d => !NOT_DAMAGE.has(d.type) && d.value > 0);
  if (!parts.length) return;
  const total = parts.reduce((s, d) => s + d.value, 0);
  const pierce = Number(options?.originatingMessage?.getFlag?.(MOD, "pierce") ?? 0);
  let armour = Math.max(0, actor.wme.armour - pierce);
  if (parts.every(d => d.type === "force")) armour = Math.floor(armour / 2);
  if (options?.originatingMessage?.getFlag?.(MOD, "ignoreArmour")) armour = 0;
  let left = Math.min(armour, total - 1); // a hit always deals at least 1
  for (const d of parts.sort((a, b) => b.value - a.value)) {
    const cut = Math.min(d.value, left); d.value -= cut; left -= cut;
    if (left <= 0) break;
  }
}

/* ---------- Turn automation ---------- */

export async function turnStart(actor) {
  const W = actor.wme; if (!W) return;
  const lines = [], rolls = [];
  if (flag(actor, "boosted", false)) {
    lines.push("Boosted last turn: no Exertion recovery.");
    await actor.setFlag(MOD, "boosted", false);
  } else if (W.exertion.value > 0 && W.recovery) {
    const v = Math.max(0, W.exertion.value - W.recovery);
    await setExertion(actor, v);
    lines.push(`Exertion −${W.recovery} → ${v}.`);
  }
  for (const s of ["wmeboosted", "wmeadrenaline"]) if (actor.statuses.has(s)) await actor.toggleStatusEffect(s, { active: false });
  const bleed = Number(W.cond.bleeding ?? 0), burn = Number(W.cond.burning ?? 0);
  if (bleed) { await loseHP(actor, bleed); lines.push(`<span class="bad">Bleeding ${bleed}: −${bleed} HP (no Armour).</span>`); }
  if (burn) {
    const r = await new Roll(`${burn}d4`).evaluate(); rolls.push(r);
    const dmg = Math.max(1, r.total - W.armour);
    await loseHP(actor, dmg);
    lines.push(`<span class="bad">Burning ${burn}: ${r.total} fire − ${W.armour} Armour = ${dmg}.</span>`);
  }
  if (lines.length) await card(actor, "Start of turn", `<p>${lines.join("<br>")}</p>`, rolls);
}

export async function turnEnd(actor) {
  const cond = actor.wme?.cond ?? {};
  for (const [k, c] of Object.entries(LEVELLED)) if (c.decay && cond[k] > 0) await setLevel(actor, k, cond[k] - 1);
  // Immobilised and Frozen: gone at the end of the creature's next turn
  const until = flag(actor, "until", {});
  for (const id of NEXT_TURN) {
    if (!actor.statuses.has(id)) continue;
    const left = Number(until[id] ?? 1) - 1;
    if (left <= 0) { await actor.toggleStatusEffect(id, { active: false }); await actor.unsetFlag(MOD, `until.${id}`); }
    else await actor.setFlag(MOD, `until.${id}`, left);
  }
}

/** When Immobilised/Frozen is put on during a combat, count the turn ends it lasts:
 *  put on during its own turn, it lasts through its next one (2 turn ends); otherwise 1. */
export async function onStatusAdded(effect) {
  const actor = effect.parent; if (!(actor instanceof Actor)) return;
  for (const id of NEXT_TURN) {
    if (!effect.statuses?.has(id)) continue;
    const own = game.combat?.started && game.combat.combatant?.actor === actor;
    await actor.setFlag(MOD, `until.${id}`, own ? 2 : 1);
  }
}

export async function roundEnd(actor, round) {
  if (!actor.wme) return;
  for (const [k, m] of Object.entries(actor.wme.meters)) {
    if (m.value > 0 && m.last < round) await actor.setFlag(MOD, `meters.${k}.value`, m.value - 1);
  }
}

/* ---------- Rests (dnd5e.restCompleted) ---------- */

export async function onRest(actor, result, config) {
  if (!actor.wme) return;
  const long = config?.type === "long" || result?.longRest;
  await setExertion(actor, 0);
  const upd = {};
  const res = actor.system.resources?.secondary;
  if (!long && res?.max) upd["system.resources.secondary.value"] = Math.min(res.max, res.value + Math.max(1, actor.system.abilities.int.mod));
  if (long) {
    await actor.setFlag(MOD, "boostCount", 0);
    await actor.setFlag(MOD, "boosted", false);
    if (actor.wme.flow) await actor.setFlag(MOD, "flow", 0);
    if (res?.max) upd["system.resources.secondary.value"] = res.max;
    const rad = actor.system.resources?.tertiary;
    if (rad?.max) upd["system.resources.tertiary.value"] = rad.max;
  }
  if (Object.keys(upd).length) await actor.update(upd);
  await card(actor, long ? "Long rest (WME)" : "Short rest (WME)",
    `<p>Exertion cleared.${long ? " Boost count reset, Resonance/Radiance refilled." : res?.max ? " Resonance + INT mod." : ""}</p>`);
}

/* ---------- Setup an actor for WME ---------- */

export function setupData(actor) {
  const d = { "system.attributes.ac.calc": "wme" };
  if (actor.type === "character") Object.assign(d, {
    "system.attributes.spellcasting": "int",
    "system.resources.primary.label": "Exertion", "system.resources.primary.sr": false, "system.resources.primary.lr": false,
    "system.resources.secondary.label": "Resonance", "system.resources.secondary.lr": true,
    "system.resources.tertiary.label": "Radiance", "system.resources.tertiary.lr": true
  });
  return d;
}
