// Using items: Exertion costs, Resonance/Radiance, Unstable and backfire,
// and weapon techniques that carry the equipped weapon's damage.
import { MOD } from "./config.mjs";
import { card, esc, spendExertion, setFlow } from "./rules.mjs";

const { DialogV2 } = foundry.applications.api;
const pendingCast = new Map(); // actorId -> { itemId, cost, risk, flaw, time }
const bypass = new Set();       // activity ids to run without the WME wrapper (a technique's rider save)

/* ---------- Effect DC fallback for items built before 0.4.7 ---------- */
const CLASS_DC = { warrior: "8 + @abilities.str.mod + 2", fighter: "8 + max(@abilities.str.mod, @abilities.dex.mod) + 2",
  ranger: "8 + @abilities.dex.mod + 2", rogue: "8 + @abilities.dex.mod + 2", wizard: "8 + @abilities.int.mod + 2", priest: "8 + @abilities.int.mod + 2" };
function fixSaveDC(activity) {
  const dc = activity.save?.dc; if (!dc || dc.calculation !== "spellcasting") return;
  const m = /^(Warrior|Fighter|Ranger|Rogue|Wizard|Priest)\b/.exec(activity.item.system?.requirements ?? ""); if (!m) return;
  const f = CLASS_DC[m[1].toLowerCase()];
  try {
    const v = Roll.safeEval(Roll.replaceFormulaData(f, activity.item.actor.getRollData()));
    if (Number.isFinite(v)) { dc.value = v; dc.formula = f; }
  } catch (e) { console.warn("WME | DC", e); }
}

/* ---------- Fighter Flow ---------- */
const UNIVERSAL_STYLE = { Dash: "Mobility", Disengage: "Mobility", Parry: "Defence", Dodge: "Defence", Shove: "Control", Grapple: "Control", Trip: "Control", Disarm: "Control" };
function styleOf(item, activity) {
  const f = item.flags?.[MOD] ?? {};
  if (f.style) return f.style;
  const n = item.name ?? "";
  for (const [k, v] of Object.entries(UNIVERSAL_STYLE)) if (new RegExp(`^${k}\\b`).test(n)) return v;
  if (f.technique?.weapon) return /\b(Trip|Disarm|Hook|Sweep|Pin|Bind|Shove|Grapple|Entangle)\b/i.test(n) ? "Control" : "Assault";
  if (item.type === "weapon" && activity?.type === "attack") return "Assault";
  return null;
}
const inFight = actor => !!game.combat?.started && game.combat.combatants.some(c => c.actor === actor);

/** Before the action: pay its Flow cost. Returns false if there isn't enough Flow. */
async function flowBefore(actor, item) {
  const W = actor.wme; if (!W?.fighter) return true;
  const cost = Number(item.flags?.[MOD]?.flowCost ?? 0);
  if (!cost) return true;
  if (W.flow < cost) { ui.notifications.warn(`${item.name} needs ${cost} Flow (you have ${W.flow}).`); return false; }
  await setFlow(actor, W.flow - cost);
  return true;
}
/** After the action: +1 Flow for a new Style, or the node's own gain (Read the Opponent), whichever is more. At most 3. */
async function flowAfter(actor, item, activity, { hit = false } = {}) {
  const W = actor.wme; if (!W?.fighter || !inFight(actor)) return;
  const f = item.flags?.[MOD] ?? {};
  const style = styleOf(item, activity), last = actor.getFlag(MOD, "lastStyle");
  const changed = style && style !== last ? 1 : 0;
  const gain = Math.max(changed, Number(f.flowGain ?? 0), hit ? Number(f.flowGainOnHit ?? 0) : 0);
  if (style) await actor.setFlag(MOD, "lastStyle", style);
  if (!gain) return;
  const before = actor.wme.flow, now = await setFlow(actor, before + gain), got = now - before;
  const lines = [];
  if (got) lines.push(`+${got} Flow → <b>${now}</b>${style ? ` (${style}${changed ? ", new Style" : ""})` : ""}. Weapon crits on <b>${20 - now}–20</b>.`);
  if (gain > got && actor.items.some(i => i.name === "Overflow")) lines.push("Already at 3: <b>Overflow</b>, choose Exertion −2 or +1 Accuracy on your next attack this turn.");
  else if (gain > got) lines.push("Already at 3 Flow.");
  const key = `${game.combat.id}:${game.combat.round}:${game.combat.turn}`;
  if (got && actor.items.some(i => i.name === "Precise Recovery") && actor.getFlag(MOD, "preciseTurn") !== key) {
    await actor.setFlag(MOD, "preciseTurn", key);
    const v = Number(actor.wme.exertion.value ?? 0);
    if (v > 0) { if (actor.type === "character") await actor.update({ "system.resources.primary.value": v - 1 }); lines.push("Precise Recovery: Exertion −1."); }
  }
  if (lines.length) await card(actor, "Flow", `<p>${lines.join("<br>")}</p>`);
}

/** Hand-and-a-Half and other one-or-two-handed weapons: give old items a versatile damage part (same die; Longsword +1). */
export async function migrateVersatile() {
  const fix = async i => {
    if (i.type !== "weapon" || !i.system.properties?.has?.("ver") || i.system.damage?.versatile?.number) return;
    const b = i.system.damage.base; if (!b?.denomination) return;
    const hh = /Hand-and-a-Half/.test(i.system.description?.value ?? "");
    await i.update({ "system.damage.versatile": { number: b.number || 1, denomination: b.denomination, bonus: hh ? "1" : "", types: [...(b.types ?? [])] } });
  };
  for (const i of game.items) await fix(i);
  for (const a of game.actors) for (const i of a.items) await fix(i);
}

function exertionFor(item, activity) {
  const e = item.getFlag(MOD, "exertion");
  if (e === undefined || e === null) return 0;
  if (typeof e === "number") return e;
  return Number(e[activity.id] ?? e.default ?? 0);
}

function flawFocus(actor) {
  return actor.items.find(i => i.system.equipped && i.getFlag(MOD, "unstableFlaw"));
}

/** Wrap Activity#use for every activity type. */
export function patchActivities() {
  for (const cfg of Object.values(CONFIG.DND5E.activityTypes)) {
    const proto = cfg.documentClass?.prototype;
    if (!proto?.use || proto.use.wme) continue;
    const orig = proto.use;
    const wrapped = async function (...args) { return wmeUse.call(this, orig, args); };
    wrapped.wme = true;
    proto.use = wrapped;
  }
}

async function wmeUse(orig, args) {
  const item = this.item, actor = item?.actor;
  const f = item?.flags?.[MOD] ?? {};
  if (!actor || !item.isEmbedded || bypass.has(this.id)) return orig.apply(this, args);
  if (this.type === "save") fixSaveDC(this);
  if (f.technique?.weapon) return techniqueFlow(this, f.technique);
  if (!(await flowBefore(actor, item))) return null;

  // Spells: work out costs and the Unstable choice before casting
  let ctx = null;
  const magic = f.resonance ? "resonance" : f.radiance ? "radiance" : null;
  if (magic) {
    ctx = await preCast(actor, item, magic, Number(f[magic]));
    if (!ctx) return null;
    if (ctx.risk) pendingCast.set(actor.id, { ...ctx, itemId: item.id, time: Date.now() });
  }
  if (actor.wme?.fatigue >= 4 && this.activation?.type === "full" && (this.type === "attack" || this.damage?.parts?.length)) {
    ui.notifications.warn("Fatigue 4: no offensive Full Actions.");
  }

  const res = await orig.apply(this, args);
  if (!res) { pendingCast.delete(actor.id); return res; }

  const cost = exertionFor(item, this) + (ctx?.extraExertion ?? 0);
  if (cost) await spendExertion(actor, cost, { label: item.name });
  if (ctx) await afterCast(actor, item, this, ctx);
  await flowAfter(actor, item, this);
  return res;
}

async function preCast(actor, item, magic, cost) {
  const pool = actor.type === "character" ? actor.system.resources?.[magic === "resonance" ? "secondary" : "tertiary"] : null;
  const ctx = { magic, cost, extraExertion: 0, paid: false, short: 0, risk: false, flaw: false };
  if (pool && cost) {
    ctx.short = Math.max(0, cost - (pool.value ?? 0));
    if (ctx.short && magic === "radiance") { ui.notifications.warn(`Not enough Radiance (${pool.value}/${cost}).`); return null; }
  }
  if (magic !== "resonance") return ctx;
  const wasUnstable = actor.statuses.has("wmeunstable");
  const focus = flawFocus(actor);
  ctx.flaw = !!focus; ctx.wasUnstable = wasUnstable;
  if (wasUnstable || ctx.short) {
    const lines = [];
    if (ctx.short) lines.push(`<p class="bad">Short ${ctx.short} Resonance: overchannel for <b>${ctx.short * 2} Exertion</b> and become Unstable.</p>`);
    if (wasUnstable) lines.push(`<label><input type="checkbox" name="pay" checked> Unstable: pay <b>+2 Exertion</b> to cast safely (untick = a natural 1 backfires)</label>`);
    if (focus) lines.push(`<p class="note">${esc(focus.name)} has the Unstable flaw: a natural 1 through it costs +1 Exertion and backfires anyway.</p>`);
    const ok = await DialogV2.wait({
      window: { title: item.name }, content: `<div class="wme-dialog">${lines.join("")}</div>`, rejectClose: false,
      buttons: [{ action: "cast", label: "Cast", default: true, callback: (e, b) => ({ pay: b.form.elements.pay?.checked ?? false }) },
        { action: "cancel", label: "Cancel" }]
    });
    if (!ok || ok === "cancel") return null;
    ctx.paid = !!ok.pay;
  }
  if (ctx.paid) ctx.extraExertion += 2;
  if (ctx.short) ctx.extraExertion += ctx.short * 2;
  ctx.risk = (wasUnstable && !ctx.paid) || ctx.flaw;
  return ctx;
}

async function afterCast(actor, item, activity, ctx) {
  const key = ctx.magic === "resonance" ? "secondary" : "tertiary";
  const pool = actor.type === "character" ? actor.system.resources?.[key] : null;
  if (pool && ctx.cost) await actor.update({ [`system.resources.${key}.value`]: Math.max(0, (pool.value ?? 0) - ctx.cost) });
  if (ctx.wasUnstable) await actor.toggleStatusEffect("wmeunstable", { active: false });
  if (ctx.short && ctx.magic === "resonance") await actor.toggleStatusEffect("wmeunstable", { active: true });
  // Save spells and other non-attacks: roll the channel d20 now
  if (ctx.risk && activity.type !== "attack") {
    pendingCast.delete(actor.id);
    const r = await new Roll("1d20").evaluate();
    if (r.total === 1) await backfire(actor, item, ctx, r);
    else await card(actor, `${item.name}: channel`, `<p class="note">Channel d20: ${r.total}. No backfire.</p>`, [r]);
  }
}

async function backfire(actor, item, ctx, roll) {
  if (ctx.flaw) await spendExertion(actor, 1, { action: false, label: "Unstable flaw" });
  let dmg = null, text = "0-Resonance spell: no damage.";
  if (ctx.cost > 0) {
    dmg = await new Roll(`${ctx.cost}d6`).evaluate();
    await actor.applyDamage([{ value: dmg.total, type: "force", properties: new Set() }]);
    text = `${dmg.total} force damage to ${esc(actor.name)} (Armour halved), applied.`;
  }
  await card(actor, `BACKFIRE: ${item.name}`, `<p class="bad"><b>Natural 1.</b> The spell fails: ignore its effect and damage. Its Resonance is spent.</p><p>${text}</p>${ctx.flaw ? "<p class='note'>Focus flaw: +1 Exertion.</p>" : ""}`, [roll, dmg].filter(Boolean));
}

/** dnd5e.rollAttackV2: Durability on a natural 1, and spell backfires. */
export async function onAttackRoll(rolls, data) {
  const roll = rolls?.[0], activity = data?.subject;
  const item = activity?.item, actor = item?.actor;
  if (!roll || !actor || !actor.isOwner) return;
  const p = pendingCast.get(actor.id);
  if (p && p.itemId === item.id && Date.now() - p.time < 120000) {
    pendingCast.delete(actor.id);
    if (roll.isFumble) return backfire(actor, item, p, roll);
  }
  if (roll.isFumble && ["weapon", "equipment"].includes(item.type)) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="wme-card"><header>Natural 1: ${esc(item.name)}</header><p>Mark 1 Durability${item.getFlag(MOD, "fragile") ? " (Fragile: 2)" : ""}.</p>
        <button type="button" data-wme-btn="durability" data-uuid="${item.uuid}">Durability −1</button></div>`
    });
  }
}

export async function markDurability(item) {
  const d = item.getFlag(MOD, "durability") ?? { value: 3, max: 3 };
  const loss = item.getFlag(MOD, "fragile") ? 2 : 1;
  const value = Math.max(0, d.value - loss);
  await item.setFlag(MOD, "durability", { value, max: d.max });
  const state = value === 0 ? "Broken" : value < d.max / 2 ? "Damaged (−1 damage)" : "Worn";
  ui.notifications.info(`${item.name}: Durability ${value}/${d.max} (${state})`);
}

/* ---------- Weapon techniques ---------- */

async function pickWeapon(actor, families) {
  let weapons = actor.items.filter(i => i.type === "weapon" && i.system.equipped);
  if (families?.length) {
    const fit = weapons.filter(w => families.includes(w.getFlag(MOD, "family")));
    if (fit.length) weapons = fit;
  }
  if (!weapons.length) { ui.notifications.warn("Equip a weapon first."); return null; }
  if (weapons.length === 1) return weapons[0];
  const opts = weapons.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join("");
  const id = await DialogV2.prompt({
    window: { title: "Which weapon?" },
    content: `<div class="wme-dialog"><select name="w">${opts}</select></div>`,
    ok: { label: "Use", callback: (e, b) => b.form.elements.w.value },
    rejectClose: false
  });
  return id ? actor.items.get(id) : null;
}

async function techniqueFlow(activity, tech) {
  const item = activity.item, actor = item.actor;
  const weapon = await pickWeapon(actor, tech.families);
  if (!weapon) return null;
  // Class nodes that "make a Full Action attack" use the weapon's Full Action attack (+1 die).
  // Weapon-family techniques keep the Quick attack: their extra die is already counted in extraDice.
  const atks = weapon.system.activities.filter(a => a.type === "attack");
  const full = activity.activation?.type === "full" && !tech.fromFamily;
  const atk = atks.find(a => (a.activation?.type === "full") === full) ?? atks[0];
  if (!atk) return ui.notifications.warn(`${weapon.name} has no attack.`);
  if (!(await flowBefore(actor, item))) return null;

  // "your weapon's Full Action Exertion" (Measured Cut): no cost on the node, so use the weapon's
  const own = item.getFlag(MOD, "exertion");
  const cost = own === undefined || own === null ? exertionFor(weapon, atk) : exertionFor(item, activity);
  const base = weapon.system.damage?.base;
  const die = base?.denomination ? `d${base.denomination}` : "";
  const notes = [];
  if (tech.extraDice) notes.push(`+${tech.extraDice} weapon damage die`);
  if (tech.pierce) notes.push(`ignores ${tech.pierce} Armour`);
  if (tech.accuracy) notes.push(`${tech.accuracy > 0 ? "+" : ""}${tech.accuracy} Accuracy`);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="wme-card"><header>${esc(item.name)} <span class="note">with ${esc(weapon.name)}</span></header>
      <p class="note">${[`Exertion ${cost}`, ...notes].join(" · ")}</p>${item.system.description?.value ?? ""}</div>`
  });
  if (cost) await spendExertion(actor, cost, { label: item.name });
  if (tech.attack === false) { await flowAfter(actor, item, activity); return true; }

  const config = tech.accuracy ? { rolls: [{ parts: [String(tech.accuracy)] }] } : {};
  const rolls = await atk.rollAttack(config);
  const roll = rolls?.[0];
  if (!roll || roll.isFumble) { await flowAfter(actor, item, activity); return true; }
  const targets = [...game.user.targets];
  const hit = roll.isCritical || !targets.length || targets.some(t => roll.total >= (t.actor?.system.attributes?.ac?.value ?? 10));
  if (!hit || tech.damage === false) { await flowAfter(actor, item, activity, { hit }); return true; }
  const crit = roll.isCritical || !!tech.autoCrit;
  const extra = tech.extraDice && die ? [{ parts: [`${tech.extraDice}${die}`], options: { type: base.types?.first?.() ?? [...(base.types ?? [])][0], isCritical: crit } }] : [];
  await atk.rollDamage({ isCritical: crit, rolls: extra }, {}, { data: { flags: { [MOD]: { pierce: tech.pierce || 0, ignoreArmour: !!tech.ignoreArmour } } } });
  // a rider save on a hit (Hooking Sweep and the like)
  const sv = item.system.activities?.find?.(a => a.type === "save");
  if (sv) { fixSaveDC(sv); bypass.add(sv.id); try { await sv.use(); } finally { bypass.delete(sv.id); } }
  await flowAfter(actor, item, activity, { hit: true });
  return true;
}
