import { WME } from "./config.mjs";

const { DialogV2 } = foundry.applications.api;

/* ---------- small helpers ---------- */
const sign = n => (n >= 0 ? `+${n}` : `${n}`);
export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export async function post(actor, title, body, rolls = [], flags = {}) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="wme-card"><header>${esc(title)}</header>${body}</div>`,
    rolls,
    flags: { wme: flags }
  });
}

/** Natural d20 result of the first die (kept die for advantage). */
const natural = roll => roll.dice[0]?.total ?? 0;
const d20 = mode => (mode === "adv" ? "2d20kh" : mode === "dis" ? "2d20kl" : "1d20");

/** Pick a roll mode, bonus and extra options in one dialog. */
async function rollDialog(title, extra = "") {
  const content = `<div class="wme-dialog">
    <label>Roll <select name="mode"><option value="normal">Normal</option><option value="adv">Advantage</option><option value="dis">Disadvantage</option></select></label>
    <label>Extra bonus <input type="text" name="bonus" value="" placeholder="e.g. 2 or 1d6"></label>
    ${extra}</div>`;
  return DialogV2.wait({
    window: { title },
    content,
    rejectClose: false,
    buttons: [{
      action: "roll", label: "Roll", default: true,
      callback: (event, button) => {
        const out = {};
        for (const el of button.form.elements) {
          if (!el.name) continue;
          out[el.name] = el.type === "checkbox" ? el.checked : el.value;
        }
        return out;
      }
    }]
  });
}

export class WmeActor extends Actor {
  get isPC() { return this.type === "character"; }

  /** Roll data with short ability keys: @str, @dex, @con, @end, @int, @luk. */
  getRollData() {
    const d = super.getRollData();
    for (const k of Object.keys(WME.abilities)) d[k] = d.abilities?.[k]?.mod ?? 0;
    return d;
  }

  /* ---------- d20 tests ---------- */

  /** Physical rolls get Disadvantage at Fatigue 5. */
  _autoMode(ability, mode) {
    if (this.system.fatigue >= 5 && WME.physical.includes(ability)) {
      if (mode === "adv") return "normal";
      if (mode === "normal") return "dis";
    }
    return mode;
  }

  async rollTest({ kind, key }) {
    const s = this.system;
    let ability, prof = false, label;
    if (kind === "skill") {
      ability = WME.skills[key].ability; prof = !!s.skills?.[key]; label = WME.skills[key].label;
    } else if (kind === "search") {
      ability = "int"; label = "Search";
    } else {
      ability = key; prof = kind === "save" && s.abilities[key].save;
      label = `${WME.abilities[key]} ${kind === "save" ? "save" : "check"}`;
    }
    const opts = await rollDialog(label, kind === "save" ? `<label>DC <input type="number" name="dc" value=""></label>` : "");
    if (!opts) return;
    const mode = this._autoMode(ability, opts.mode);
    const parts = [d20(mode), s.abilities[ability].mod];
    if (prof) parts.push(2);
    if (kind === "search") parts.push(s.abilities.luk.mod);
    if (kind === "save" && s.shaken) parts.push(-s.shaken);
    if (opts.bonus) parts.push(opts.bonus);
    const roll = await new Roll(parts.join(" + ").replace(/\+ -/g, "- ")).evaluate();
    let res = "";
    if (opts.dc) res = roll.total >= Number(opts.dc) ? `<p class="ok">Success vs DC ${opts.dc}</p>` : `<p class="bad">Failed vs DC ${opts.dc}</p>`;
    const notes = [];
    if (mode !== opts.mode) notes.push("Fatigue 5: Disadvantage on physical rolls");
    if (kind === "save" && s.shaken) notes.push(`Shaken −${s.shaken}`);
    await post(this, label, `${res}${notes.length ? `<p class="note">${notes.join(" · ")}</p>` : ""}`, [roll]);
    return roll;
  }

  async rollDeathSave() {
    const roll = await new Roll("1d20").evaluate();
    const n = natural(roll), d = foundry.utils.deepClone(this.system.death);
    let text;
    if (n === 20) {
      await this.update({ "system.hp.value": 1, "system.death.success": 0, "system.death.fail": d.desperate });
      await this.toggleStatusEffect("unconscious", { active: false });
      await this.toggleStatusEffect("adrenaline", { active: true });
      text = "<p class='ok'>Natural 20: back up at 1 HP with Adrenaline!</p>";
    } else if (n >= 10) {
      d.success += 1;
      text = d.success >= 3 ? "<p class='ok'>Third success: stable.</p>" : `<p class="ok">Success (${d.success}/3). You may instead Hold on or Inspire.</p>`;
      await this.update({ "system.death.success": Math.min(3, d.success) });
    } else {
      d.fail += n === 1 ? 2 : 1;
      text = d.fail >= 3 ? "<p class='bad'>Third failure: dead.</p>" : `<p class="bad">Failure${n === 1 ? " ×2 (natural 1)" : ""} (${Math.min(3, d.fail)}/3).</p>`;
      await this.update({ "system.death.fail": Math.min(3, d.fail) });
      if (d.fail >= 3) await this.toggleStatusEffect("dead", { active: true, overlay: true });
    }
    await post(this, "Death save", text, [roll]);
  }

  /* ---------- Exertion, Fatigue, Boost ---------- */

  /**
   * Add Exertion. Winded adds +X to actions, Adrenaline makes them free.
   * Going over max: +1 Fatigue, the extra carries over, the turn ends.
   */
  async spendExertion(cost, { action = true, label = "" } = {}) {
    const s = this.system;
    if (s.exertion === undefined) return;
    if (action && this.statuses.has("adrenaline")) cost = 0;
    else if (action && s.cond.winded) cost += s.cond.winded;
    if (!cost) return;
    const max = s.exertion.max;
    let value = s.exertion.value + cost;
    if (max > 0 && value > max) {
      const fat = Math.min(6, s.fatigue + 1);
      value -= max;
      await this.update({ "system.exertion.value": value, "system.fatigue": fat });
      await post(this, "Over the limit!", `<p class="bad">${esc(label)} pushed Exertion past ${max}.</p>
        <p>Fatigue → <b>${fat}</b> (${WME.fatigue[fat]}). Exertion carries over: <b>${value}</b>.</p>
        <p><b>Your turn ends, and no Reaction until your next turn.</b></p>`);
      if (fat >= 6) await this.toggleStatusEffect("unconscious", { active: true });
    } else {
      await this.update({ "system.exertion.value": value });
    }
  }

  async boost() {
    const s = this.system;
    const formula = WME.boostFormula(s.boost.count);
    const roll = await new Roll(formula).evaluate();
    await this.update({ "system.boost.count": s.boost.count + 1, "system.boost.active": true });
    await this.toggleStatusEffect("boosted", { active: true });
    await post(this, `Boost #${s.boost.count + 1} today`,
      `<p>+1 Quick Action this turn. Exertion <b>${roll.total}</b> (${formula}).</p><p class="note">No Exertion recovery at the start of your next turn.</p>`, [roll]);
    await this.spendExertion(roll.total, { action: false, label: "Boost" });
  }

  async askExertion() {
    const v = await DialogV2.prompt({
      window: { title: "Spend Exertion" },
      content: `<div class="wme-dialog"><label>Exertion <input type="number" name="n" value="1" autofocus></label>
        <label><input type="checkbox" name="act" checked> Counts as an action (Winded / Adrenaline apply)</label></div>`,
      ok: { label: "Spend", callback: (e, b) => ({ n: Number(b.form.elements.n.value) || 0, act: b.form.elements.act.checked }) },
      rejectClose: false
    });
    if (v) await this.spendExertion(v.n, { action: v.act, label: "Action" });
  }

  /* ---------- Turn automation (called by the combat on the GM client) ---------- */

  async onTurnStart() {
    const s = this.system, upd = {}, lines = [];
    if (s.exertion && s.exertion.value > 0) {
      if (this.isPC && s.boost.active) {
        lines.push("Boosted last turn: no Exertion recovery.");
      } else if (s.exertion.recovery) {
        upd["system.exertion.value"] = Math.max(0, s.exertion.value - s.exertion.recovery);
        lines.push(`Exertion −${s.exertion.recovery} → ${upd["system.exertion.value"]}.`);
      }
    }
    if (this.isPC && s.boost.active) upd["system.boost.active"] = false;
    if (this.statuses.has("boosted")) await this.toggleStatusEffect("boosted", { active: false });
    if (this.statuses.has("adrenaline")) await this.toggleStatusEffect("adrenaline", { active: false });
    const rolls = [];
    if (s.cond.bleeding) {
      upd["system.hp.value"] = Math.max(0, (upd["system.hp.value"] ?? s.hp.value) - s.cond.bleeding);
      lines.push(`<span class="bad">Bleeding ${s.cond.bleeding}: −${s.cond.bleeding} HP (no Armour).</span>`);
    }
    if (s.cond.burning) {
      const r = await new Roll(`${s.cond.burning}d4`).evaluate(); rolls.push(r);
      const dmg = Math.max(1, r.total - s.armour);
      upd["system.hp.value"] = Math.max(0, (upd["system.hp.value"] ?? s.hp.value) - dmg);
      lines.push(`<span class="bad">Burning ${s.cond.burning}: ${r.total} fire − ${s.armour} Armour = ${dmg}.</span>`);
    }
    if (this.isPC && s.hp.value === 0) lines.push("<b>At 0 HP: roll a death save.</b>");
    if (Object.keys(upd).length) await this.update(upd);
    if (lines.length) await post(this, "Start of turn", `<p>${lines.join("<br>")}</p>`, rolls);
  }

  async onTurnEnd() {
    const s = this.system, upd = {}, gone = [];
    for (const [k, c] of Object.entries(WME.levelled)) {
      if (c.decay && s.cond[k] > 0) { upd[`system.cond.${k}`] = s.cond[k] - 1; if (s.cond[k] === 1) gone.push(c.label); }
    }
    if (Object.keys(upd).length) await this.update(upd);
  }

  /** End of round: meters with no new build-up this round drain by 1. */
  async onRoundEnd(round) {
    const upd = {};
    for (const k of Object.keys(WME.meters)) {
      const m = this.system.meters[k];
      if (m.value > 0 && m.last < round) upd[`system.meters.${k}.value`] = m.value - 1;
    }
    if (Object.keys(upd).length) await this.update(upd);
  }

  async onCombatEnd() {
    const upd = {};
    for (const k of Object.keys(WME.meters)) {
      upd[`system.meters.${k}.value`] = 0; upd[`system.meters.${k}.bumps`] = 0;
    }
    await this.update(upd);
  }

  /* ---------- conditions and meters ---------- */

  async setLevel(key, level) {
    const c = WME.levelled[key];
    level = Math.clamp(level, 0, c.cap);
    await this.update({ [`system.cond.${key}`]: level });
  }

  async addBuildup(key, amount) {
    const m = this.system.meters[key], max = this.system.meterMax[key];
    const round = game.combat?.round ?? 0;
    let value = Math.max(0, m.value + amount);
    if (amount > 0 && value >= max) {
      const bumps = m.bumps + (this.system.rank !== "normal" ? 1 : 0);
      await this.update({ [`system.meters.${key}`]: { value: 0, last: round, bumps } });
      await post(this, `${WME.meters[key].label} meter fills!`, `<p class="bad">${WME.meters[key].fills}</p>`);
      if (key === "frost") await this.toggleStatusEffect("frozen", { active: true });
      if (key === "toxin") await this.toggleStatusEffect("poisoned", { active: true });
      if (key === "slumber") await this.toggleStatusEffect("asleep", { active: true });
      if (key === "dread") await this.setLevel("frightened", 3);
      if (key === "hemorrhage") {
        const r = await new Roll("2d6").evaluate();
        await this.applyDamage(r.total, "true");
        await this.setLevel("bleeding", this.system.cond.bleeding + 2);
        await post(this, "Hemorrhage", `<p>${r.total} damage (ignores Armour), Bleeding +2.</p>`, [r]);
      }
    } else {
      await this.update({ [`system.meters.${key}`]: { value, last: amount > 0 ? round : m.last } });
    }
  }

  /* ---------- damage and healing ---------- */

  /** mode: physical (Armour), force (Armour halved), true (ignores), heal. */
  async applyDamage(amount, mode = "physical", { hit = true } = {}) {
    const s = this.system;
    if (mode === "heal") {
      const value = Math.min(s.hp.max, s.hp.value + amount);
      await this.update({ "system.hp.value": value });
      if (value > 0 && this.statuses.has("unconscious")) await this.toggleStatusEffect("unconscious", { active: false });
      if (this.isPC && value > 0) await this.update({ "system.death.success": 0, "system.death.fail": s.death.desperate });
      return amount;
    }
    let armour = s.armour;
    if (mode === "force" || mode === "half") armour = Math.floor(armour / 2);
    if (mode === "true") armour = 0;
    let dmg = Math.max(hit ? 1 : 0, amount - armour);
    let temp = s.hp.temp;
    const fromTemp = Math.min(temp, dmg); temp -= fromTemp;
    const value = Math.max(0, s.hp.value - (dmg - fromTemp));
    await this.update({ "system.hp.temp": temp, "system.hp.value": value });
    if (value === 0 && s.hp.value > 0) {
      if (this.isPC) {
        await this.toggleStatusEffect("unconscious", { active: true });
        await post(this, "Down!", `<p class="bad">${esc(this.name)} drops to 0 HP and falls Unconscious. Death saves start next turn.</p>`);
      } else await this.toggleStatusEffect("dead", { active: true, overlay: true });
    } else if (value === 0 && this.isPC) {
      await post(this, "Hit while down", `<p class="bad">Damage at 0 HP: one death save failure (two from a Critical Hit).${dmg >= s.hp.max ? " <b>Damage ≥ max HP: killed outright.</b>" : ""}</p>`);
    }
    return dmg;
  }

  /* ---------- rests ---------- */

  async shortRest() {
    const s = this.system, upd = { "system.exertion.value": 0 };
    let res = "";
    if (s.resonance.max > 0) {
      const gain = Math.max(1, s.abilities.int.mod);
      upd["system.resonance.value"] = Math.min(s.resonance.max, s.resonance.value + gain);
      res = `<br>Resonance +${gain} (Settle your Vessel).`;
    }
    await this.update(upd);
    await post(this, "Short rest (1 hour)", `<p>Exertion cleared.${res}</p><p class="note">Medical supplies: 2d6 + healer's Medicine + own CON mod. Maintain one item: +1 Durability.</p>`);
  }

  async longRest() {
    const kind = await DialogV2.wait({
      window: { title: "Long rest" },
      content: `<p>What kind of rest?</p>`,
      rejectClose: false,
      buttons: [
        { action: "poor", label: "Poor" },
        { action: "standard", label: "Standard", default: true },
        { action: "safe", label: "Safe and comfortable" }
      ]
    });
    if (!kind) return;
    const s = this.system;
    const upd = {
      "system.exertion.value": 0, "system.boost.count": 0, "system.boost.active": false,
      "system.death.desperate": 0, "system.death.fail": 0, "system.death.success": 0,
      "system.fortune": s.fortuneMax,
      "system.resonance.value": s.resonance.max, "system.radiance.value": s.radiance.max
    };
    const lines = ["Exertion cleared, Boost count reset, Resonance/Radiance refilled."];
    const rolls = [];
    if (kind === "poor") { upd["system.fatigue"] = Math.max(0, s.fatigue - 1); lines.push("Fatigue −1 (none in really bad conditions). No healing."); }
    if (kind === "standard") {
      upd["system.fatigue"] = Math.max(0, s.fatigue - 1);
      const med = s.abilities.dex.mod + (s.skills.medicine ? 2 : 0);
      const r = await new Roll(`2d10 + ${med}`).evaluate(); rolls.push(r);
      upd["system.hp.value"] = Math.min(s.hp.max, s.hp.value + r.total);
      lines.push(`Fatigue −1. Healed ${r.total} (2d10 + Medicine).`);
    }
    if (kind === "safe") { upd["system.fatigue"] = 0; upd["system.hp.value"] = s.hp.max; lines.push("All Fatigue gone. Full HP."); }
    await this.update(upd);
    for (const st of ["unconscious", "boosted"]) if (this.statuses.has(st)) await this.toggleStatusEffect(st, { active: false });
    await post(this, `Long rest (${kind})`, `<p>${lines.join("<br>")}</p>`, rolls);
  }

  /* ---------- weapons, foci and abilities ---------- */

  equippedFocus(magic) {
    return this.items.find(i => i.type === "focus" && i.system.equipped && i.system.magic === magic);
  }

  async useWeapon(item) {
    const s = this.system, w = item.system;
    const canQuick = !w.slow;
    const opts = await rollDialog(`Attack: ${item.name}`, `
      <label>Action <select name="act">${canQuick ? `<option value="quick">Quick (Exertion ${w.exertionQuick})</option>` : ""}<option value="full">Full (+1 damage die, Exertion ${w.exertionFull})</option></select></label>
      <label><input type="checkbox" name="boosted"> Boosted second swing with this weapon (+1 Exertion)</label>
      <label><input type="checkbox" name="offhand"> Off-hand attack (no modifier on damage)</label>`);
    if (!opts) return;
    const full = opts.act === "full";
    let abil = w.ability, mod = 0;
    if (this.isPC || abil !== "none") {
      if (abil === "best") abil = s.abilities.str.mod >= s.abilities.dex.mod ? "str" : "dex";
      mod = abil === "none" ? 0 : s.abilities[abil].mod;
    }
    const acc = (this.isPC ? mod + (w.proficient ? 2 : 0) : 0) + w.accuracy + s.accuracyBonus;
    const mode = this._autoMode("str", opts.mode);
    const parts = [d20(mode), acc]; if (opts.bonus) parts.push(opts.bonus);
    const attack = await new Roll(parts.join(" + ").replace(/\+ -/g, "- ")).evaluate();
    let dice = Math.max(0, w.dice + (full ? 1 : 0));
    let die = w.die;
    if (this.statuses.has("weakened")) die = { d12: "d10", d10: "d8", d8: "d6", d6: "d4", d4: "d4" }[die];
    const dmgMod = opts.offhand ? 0 : mod + w.damageBonus;
    const cost = (full ? w.exertionFull : w.exertionQuick) + (opts.boosted ? 1 : 0);
    await this.spendExertion(cost, { label: item.name });
    return this._resolveAttack({ item, attack, mode, formula: `${dice}${die} + ${dmgMod}`, damageType: w.damageType, durability: true });
  }

  async useAbility(item) {
    const s = this.system, a = item.system;
    const magic = a.magic;
    const focus = magic !== "none" ? this.equippedFocus(magic) : null;
    const wasUnstable = magic === "resonance" && this.statuses.has("unstable");
    const pool = magic === "none" ? null : s[magic];
    const short = pool ? Math.max(0, a.cost - pool.value) : 0;
    let extra = "";
    if (wasUnstable) extra += `<label><input type="checkbox" name="payUnstable" checked> Unstable: pay +2 Exertion to cast safely (unticked = a natural 1 backfires)</label>`;
    if (short && magic === "resonance") extra += `<p class="bad">Short ${short} Resonance: overchannel for ${short * 2} Exertion and become Unstable.</p>`;
    if (short && magic === "radiance") extra += `<p class="bad">Not enough Radiance (${pool.value}/${a.cost}).</p>`;
    if (focus?.system.unstableFlaw) extra += `<p class="note">${esc(focus.name)} has the Unstable flaw: a natural 1 through it costs +1 Exertion and backfires.</p>`;
    const opts = a.roll === "none" && !extra ? { mode: "normal", bonus: "" } : await rollDialog(item.name, extra);
    if (!opts) return;
    if (short && magic === "radiance") return ui.notifications.warn("Not enough Radiance.");

    // pay costs
    let exertion = a.exertion;
    if (wasUnstable && opts.payUnstable) exertion += 2;
    if (short && magic === "resonance") exertion += short * 2;
    if (pool && a.cost) await this.update({ [`system.${magic}.value`]: Math.max(0, pool.value - a.cost) });
    if (a.uses.max) await item.update({ "system.uses.value": Math.max(0, a.uses.value - 1) });
    await this.spendExertion(exertion, { label: item.name });
    if (wasUnstable) await this.toggleStatusEffect("unstable", { active: false });
    if (short && magic === "resonance") await this.toggleStatusEffect("unstable", { active: true });

    const risk = (wasUnstable && !opts.payUnstable) || !!focus?.system.unstableFlaw;
    const flaw = !!focus?.system.unstableFlaw;
    const dmgBonus = (focus?.system.damageBonus || 0);
    const rd = this.getRollData();
    const formula = a.damage ? `${a.damage}${dmgBonus ? ` + ${dmgBonus}` : ""}` : "";

    if (a.roll === "attack") {
      const mod = a.ability === "none" ? 0 : s.abilities[a.ability].mod;
      const acc = (this.isPC ? mod + (a.proficient ? 2 : 0) : s.accuracy) + a.accuracy + (focus?.system.accuracy || 0) - s.shaken - (s.fatigue >= 2 ? 1 : 0);
      const parts = [d20(opts.mode), acc]; if (opts.bonus) parts.push(opts.bonus);
      const attack = await new Roll(parts.join(" + ").replace(/\+ -/g, "- ")).evaluate();
      if (risk && natural(attack) === 1) return this._backfire(item, attack, flaw);
      return this._resolveAttack({ item, attack, mode: opts.mode, formula, damageType: a.damageType, rd });
    }

    // save spells and plain abilities
    let rolls = [], body = "";
    if (risk && magic === "resonance") {
      const control = await new Roll("1d20").evaluate();
      if (natural(control) === 1) return this._backfire(item, control, flaw);
      rolls.push(control);
      body += `<p class="note">Channel d20: ${control.total} (no backfire).</p>`;
    }
    const dc = a.dcOverride || s.dc;
    const targets = [...game.user.targets].map(t => t.document.uuid);
    if (a.roll === "save") body += `<p><b>${WME.abilities[a.saveAbility]} save, DC ${dc}</b></p>
      <button type="button" data-wme="save" data-ability="${a.saveAbility}" data-dc="${dc}">Targets roll save</button>`;
    let flags = {};
    if (formula) {
      const r = await new Roll(formula, rd).evaluate(); rolls.push(r);
      body += `<p>Damage <b>${r.total}</b> (${esc(WME.damageTypes[a.damageType] ?? a.damageType)})</p>${this._applyButtons()}`;
      flags = { damage: r.total, type: a.damageType, targets, hits: targets };
    }
    body += a.description ? `<div class="desc">${a.description}</div>` : "";
    await post(this, item.name, body, rolls, { ...flags, saveTargets: targets });
  }

  async _backfire(item, roll, flaw) {
    const cost = item.system.cost || 0;
    if (flaw) await this.spendExertion(1, { action: false, label: "Unstable flaw" });
    let dmgRoll = null, dealt = 0;
    if (cost > 0) {
      dmgRoll = await new Roll(`${cost}d6`).evaluate();
      dealt = await this.applyDamage(dmgRoll.total, "force");
    }
    await post(this, `BACKFIRE: ${item.name}`, `<p class="bad">Natural 1. The spell fails and its Resonance is spent.</p>
      <p>${cost ? `${dmgRoll.total} force (Armour halved): <b>${dealt}</b> damage to ${esc(this.name)}.` : "0-Resonance spell: no damage."}</p>
      ${flaw ? "<p class='note'>Focus flaw: +1 Exertion.</p>" : ""}`, [roll, dmgRoll].filter(Boolean));
  }

  _applyButtons() {
    return `<div class="wme-apply">
      <button type="button" data-wme="apply" data-mode="auto">Apply to hit targets</button>
      <button type="button" data-wme="apply" data-mode="selected">Apply to selected</button>
      <button type="button" data-wme="apply" data-mode="heal">Heal selected</button></div>`;
  }

  async _resolveAttack({ item, attack, mode, formula, damageType, durability = false, rd }) {
    const nat = natural(attack);
    const targets = [...game.user.targets];
    const hits = [], lines = [];
    for (const t of targets) {
      const ev = t.actor?.system.evasion ?? 10;
      const hit = nat === 20 || (nat !== 1 && attack.total >= ev);
      if (hit) hits.push(t.document.uuid);
      lines.push(`<li class="${hit ? "ok" : "bad"}">${esc(t.name)}: ${hit ? "HIT" : "miss"}</li>`);
    }
    let body = `<ul class="wme-targets">${lines.join("") || "<li>No target selected</li>"}</ul>`;
    if (nat === 20) body += `<p class="ok"><b>Natural 20: Critical Hit.</b></p>`;
    if (nat === 1) body += `<p class="bad"><b>Natural 1: miss.</b>${durability ? " Mark 1 Durability on the weapon." : ""}</p>`;
    if (nat === 1 && durability) body += `<button type="button" data-wme="durability" data-item="${item.uuid}">Mark Durability −1</button>`;
    const rolls = [attack];
    let flags = {};
    if (formula && nat !== 1 && (hits.length || !targets.length)) {
      const dmg = await new Roll(formula, rd ?? this.getRollData()).evaluate();
      let total = dmg.total, critText = "";
      if (nat === 20) {
        const max = dmg.dice.reduce((s, d) => s + d.number * d.faces, 0);
        total += max; critText = ` (crit: +${max} max dice)`;
      }
      rolls.push(dmg);
      body += `<p>Damage <b>${total}</b>${critText} · ${esc(WME.damageTypes[damageType] ?? damageType)}</p>${this._applyButtons()}`;
      flags = { damage: total, type: damageType, targets: targets.map(t => t.document.uuid), hits };
    }
    await post(this, item.name, body, rolls, flags);
  }
}
