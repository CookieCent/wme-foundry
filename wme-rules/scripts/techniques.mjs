// Using items: Exertion costs, Resonance/Radiance, Unstable and backfire,
// and weapon techniques that carry the equipped weapon's damage.
import { MOD } from "./config.mjs";
import { card, esc, spendExertion } from "./rules.mjs";

const { DialogV2 } = foundry.applications.api;
const pendingCast = new Map(); // actorId -> { itemId, cost, risk, flaw, time }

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
  if (!actor || !item.isEmbedded) return orig.apply(this, args);
  if (f.technique?.weapon) return techniqueFlow(this, f.technique);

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
  const atk = weapon.system.activities.find(a => a.type === "attack");
  if (!atk) return ui.notifications.warn(`${weapon.name} has no attack.`);

  const cost = exertionFor(item, activity);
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
  if (tech.attack === false) return true;

  const config = tech.accuracy ? { rolls: [{ parts: [String(tech.accuracy)] }] } : {};
  const rolls = await atk.rollAttack(config);
  const roll = rolls?.[0];
  if (!roll || roll.isFumble || tech.damage === false) return true;
  const targets = [...game.user.targets];
  const hit = roll.isCritical || !targets.length || targets.some(t => roll.total >= (t.actor?.system.attributes?.ac?.value ?? 10));
  if (!hit) return true;
  const extra = tech.extraDice && die ? [{ parts: [`${tech.extraDice}${die}`], options: { type: base.types?.first?.() ?? [...(base.types ?? [])][0], isCritical: roll.isCritical } }] : [];
  await atk.rollDamage({ isCritical: roll.isCritical, rolls: extra }, {}, { data: { flags: { [MOD]: { pierce: tech.pierce || 0 } } } });
  return true;
}
