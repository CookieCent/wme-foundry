import { WME } from "./config.mjs";
import { post } from "./actor.mjs";

const auto = () => game.settings.get("wme", "automateTurns");

/** Combat: start/end of turn automation. These run on the active GM's client only. */
export class WmeCombat extends Combat {
  async _onStartTurn(combatant, ...rest) {
    await super._onStartTurn(combatant, ...rest);
    if (auto() && combatant.actor) await combatant.actor.onTurnStart();
  }
  async _onEndTurn(combatant, ...rest) {
    await super._onEndTurn(combatant, ...rest);
    if (auto() && combatant.actor) await combatant.actor.onTurnEnd();
  }
  async _onEndRound(...rest) {
    await super._onEndRound(...rest);
    if (!auto()) return;
    for (const c of this.combatants) if (c.actor) await c.actor.onRoundEnd(this.round);
  }
}

/** Chat messages: wire up the buttons on WME cards. */
export class WmeChatMessage extends ChatMessage {
  async renderHTML(options = {}) {
    const html = await super.renderHTML(options);
    html.querySelectorAll("[data-wme]").forEach(btn => btn.addEventListener("click", ev => this._onButton(ev, btn)));
    return html;
  }

  async _onButton(ev, btn) {
    ev.preventDefault();
    const f = this.flags.wme ?? {};
    const kind = btn.dataset.wme;
    if (kind === "apply") {
      const mode = btn.dataset.mode;
      let uuids;
      if (mode === "auto") uuids = f.hits ?? [];
      else uuids = canvas.tokens.controlled.map(t => t.document.uuid);
      if (!uuids.length) return ui.notifications.warn(mode === "auto" ? "No targets were hit." : "Select tokens first.");
      const dmgMode = mode === "heal" ? "heal" : (f.type === "force" ? "force" : f.type === "true" ? "true" : "physical");
      for (const u of uuids) await applyTo(u, f.damage, dmgMode);
    }
    if (kind === "durability") {
      const item = await fromUuid(btn.dataset.item);
      if (!item?.isOwner) return ui.notifications.warn("You don't own that item.");
      const d = item.system.durability, loss = item.system.fragile ? 2 : 1;
      const value = Math.max(0, d.value - loss);
      await item.update({ "system.durability.value": value });
      ui.notifications.info(`${item.name}: Durability ${value}/${d.max}${value === 0 ? " (Broken)" : value < d.max / 2 ? " (Damaged)" : ""}`);
    }
    if (kind === "save") {
      const uuids = f.saveTargets?.length ? f.saveTargets : canvas.tokens.controlled.map(t => t.document.uuid);
      for (const u of uuids) {
        const tok = await fromUuid(u); const actor = tok?.actor;
        if (!actor?.isOwner) continue;
        await rollSaveVs(actor, btn.dataset.ability, Number(btn.dataset.dc));
      }
    }
  }
}

async function rollSaveVs(actor, ability, dc) {
  const s = actor.system;
  const parts = ["1d20", s.abilities[ability].mod];
  if (s.abilities[ability].save) parts.push(2);
  if (s.shaken) parts.push(-s.shaken);
  const mode = s.fatigue >= 5 && WME.physical.includes(ability) ? "dis" : "normal";
  if (mode === "dis") parts[0] = "2d20kl";
  const roll = await new Roll(parts.join(" + ").replace(/\+ -/g, "- ")).evaluate();
  const ok = roll.total >= dc;
  await post(actor, `${WME.abilities[ability]} save vs DC ${dc}`, `<p class="${ok ? "ok" : "bad"}">${ok ? "Success" : "Failed"}</p>`, [roll]);
}

/** Apply damage to a token; players ask the GM through the socket if they don't own it. */
export async function applyTo(uuid, amount, mode) {
  const tok = await fromUuid(uuid);
  const actor = tok?.actor;
  if (!actor) return;
  if (actor.isOwner) {
    const dealt = await actor.applyDamage(amount, mode);
    ui.notifications.info(`${tok.name}: ${mode === "heal" ? "+" : "−"}${dealt} HP`);
  } else {
    if (!game.users.activeGM) return ui.notifications.warn("No GM is connected to apply that.");
    game.socket.emit("system.wme", { action: "apply", uuid, amount, mode });
  }
}

export function registerSocket() {
  game.socket.on("system.wme", async data => {
    if (!(game.users.activeGM === game.user)) return;
    if (data.action === "apply") await applyTo(data.uuid, data.amount, data.mode);
  });
}

/** Keep token icons in step with levelled condition numbers. */
export function syncLevelIcons(actor, changes, options, userId) {
  if (userId !== game.user.id || !changes.system?.cond) return;
  for (const k of Object.keys(WME.levelled)) {
    if (changes.system.cond[k] === undefined) continue;
    const on = actor.system.cond[k] > 0;
    if (on !== actor.statuses.has(k)) actor.toggleStatusEffect(k, { active: on });
  }
}

/** Toggling a levelled icon on the token sets it to level 1 / 0. */
export function iconToLevel(effect, on, userId) {
  if (userId !== game.user.id) return;
  const actor = effect.parent;
  if (!(actor instanceof Actor) || !actor.system?.cond) return;
  for (const s of effect.statuses ?? []) {
    if (!(s in WME.levelled)) continue;
    const lvl = actor.system.cond[s];
    if (on && lvl === 0) actor.update({ [`system.cond.${s}`]: 1 });
    if (!on && lvl > 0) actor.update({ [`system.cond.${s}`]: 0 });
  }
}
