// Where Maps End rules for the dnd5e system (Foundry VTT v13, dnd5e 5.x).
import { MOD, STATUSES, status } from "./config.mjs";
import { deriveWME, armourHook, turnStart, turnEnd, roundEnd, onRest, setupData, onStatusAdded, isFighter } from "./rules.mjs";
import { patchActivities, onAttackRoll, markDurability, migrateVersatile } from "./techniques.mjs";
import { injectActorPanel, injectItemFields } from "./ui.mjs";
import { addImportButton, importDialog } from "./importer.mjs";

const gm = () => game.users.activeGM === game.user;

Hooks.once("init", () => {
  const S = (k, name, hint, def = true, extra = {}) => game.settings.register(MOD, k, { name, hint, scope: "world", config: true, type: Boolean, default: def, ...extra });
  S("automateTurns", "Automate turns", "Turn start: Exertion recovery (skipped after a Boost), Bleeding, Burning. Turn end: levelled conditions decay. Round end: build-up meters drain.");
  S("armour", "Armour reduces damage", "Incoming damage loses the target's Armour (minimum 1; force halves Armour).");
  S("autoHP", "HP = 10 + CON × 2", "Player character max HP comes from CON instead of class hit dice.");
  S("autoSpeed", "Speed = 25 ft + END bonus", "Player character walking Speed comes from Endurance (12–15: +5 ft, 16+: +10 ft). Fatigue, encumbrance and conditions (Slowed halves; Immobilised, Frozen, Restrained set 0) apply on top.");
  S("dndTweaks", "WME rule settings for dnd5e", "On load: maximise critical dice, equidistant diagonals, and turn off dnd5e weight encumbrance (WME inventory slots replace it).");

  // Skills: WME's 13, on WME abilities (WIS = Endurance, CHA = Luck)
  const K = CONFIG.DND5E.skills;
  for (const k of ["arc", "his", "nat", "rel", "prf"]) delete K[k];
  const map = { ath: "str", itm: "str", acr: "dex", slt: "dex", ste: "dex", med: "dex", sur: "wis", prc: "int", inv: "int", ins: "int", per: "int", dec: "int", ani: "int" };
  for (const [k, ab] of Object.entries(map)) if (K[k]) K[k].ability = ab;

  // WME items show up as their own source in dnd5e's Compendium Browser
  if (CONFIG.DND5E.sourceBooks) CONFIG.DND5E.sourceBooks["WME 1.5"] = "Where Maps End 1.5";

  // Evasion = 10 + DEX + shield
  CONFIG.DND5E.armorClasses.wme = { label: "WME Evasion (10 + DEX + shield)", formula: "10 + @abilities.dex.mod", armored: false };

  // Fatigue uses dnd5e exhaustion (0–6) with WME effects applied by this module
  const ex = CONFIG.DND5E.conditionTypes.exhaustion;
  if (ex) { ex.reduction = { rolls: 0, speed: 0 }; ex.conditions = { 6: ["unconscious"] }; }

  // WME action types
  Object.assign(CONFIG.DND5E.activityActivationTypes, {
    quick: { label: "Quick Action", header: "Quick Actions", group: "DND5E.ACTIVATION.Category.Standard" },
    full: { label: "Full Action", header: "Full Actions", group: "DND5E.ACTIVATION.Category.Standard" }
  });

  // Extra condition icons
  for (const [id, d] of Object.entries(STATUSES)) CONFIG.statusEffects[id] = status(id, d);

  // Derived data runs after dnd5e's own
  const proto = CONFIG.Actor.documentClass.prototype;
  const origDerive = proto.prepareDerivedData;
  proto.prepareDerivedData = function (...args) {
    const r = origDerive.apply(this, args);
    try { deriveWME(this); } catch (e) { console.error("WME | derive failed", e); }
    return r;
  };

  // Turn automation on the active GM's client
  const Base = CONFIG.Combat.documentClass;
  class WmeCombat extends Base {
    async _onStartTurn(c, ...r) { await super._onStartTurn(c, ...r); if (game.settings.get(MOD, "automateTurns") && c.actor) await turnStart(c.actor); }
    async _onEndTurn(c, ...r) { await super._onEndTurn(c, ...r); if (game.settings.get(MOD, "automateTurns") && c.actor) await turnEnd(c.actor); }
    async _onEndRound(...r) {
      await super._onEndRound(...r);
      if (!game.settings.get(MOD, "automateTurns")) return;
      for (const c of this.combatants) if (c.actor) await roundEnd(c.actor, this.round);
    }
  }
  CONFIG.Combat.documentClass = WmeCombat;

  patchActivities();
});

Hooks.once("ready", async () => {
  if (gm() && game.settings.get(MOD, "dndTweaks")) {
    try { if (game.settings.get("dnd5e", "encumbrance") !== "none") await game.settings.set("dnd5e", "encumbrance", "none"); } catch (e) { console.warn("WME |", e); }
    try { if (!game.settings.get("dnd5e", "criticalDamageMaxDice")) await game.settings.set("dnd5e", "criticalDamageMaxDice", true); } catch (e) { console.warn("WME |", e); }
    try {
      const eq = CONST.GRID_DIAGONALS?.EQUIDISTANT;
      if (eq !== undefined && game.settings.get("core", "gridDiagonals") !== eq) await game.settings.set("core", "gridDiagonals", eq);
    } catch (e) { console.warn("WME |", e); }
  }
  if (gm()) { try { await migrateVersatile(); } catch (e) { console.warn("WME | versatile", e); } }
  // Chat buttons
  document.addEventListener("click", async ev => {
    const b = ev.target.closest?.("[data-wme-btn]"); if (!b) return;
    ev.preventDefault();
    if (b.dataset.wmeBtn === "durability") {
      const item = await fromUuid(b.dataset.uuid);
      if (item?.isOwner) await markDurability(item);
      else ui.notifications.warn("You don't own that item.");
    }
  });
});

Hooks.on("dnd5e.preCalculateDamage", armourHook);
Hooks.on("dnd5e.rollAttackV2", onAttackRoll);
Hooks.on("dnd5e.restCompleted", (actor, result, config) => { if (actor.isOwner) onRest(actor, result, config); });

// New actors start with the WME setup
Hooks.on("preCreateActor", (actor, data) => {
  if (!["character", "npc"].includes(actor.type)) return;
  actor.updateSource(setupData(actor));
});

Hooks.on("renderActorSheetV2", injectActorPanel);
Hooks.on("renderActorDirectory", addImportButton);

// Relics: only the GM can identify one. Until then players see the Unidentified Description (the player view).
Hooks.on("preUpdateItem", (item, changed) => {
  if (game.user.isGM || !item.flags?.[MOD]?.relic) return;
  if (foundry.utils.hasProperty(changed, "system.identified")) {
    ui.notifications.warn("Only the DM can reveal a relic.");
    return false;
  }
});
Hooks.once("ready", () => { const m = game.modules.get(MOD); if (m) m.api = { importDialog }; });
Hooks.on("renderItemSheetV2", injectItemFields);

// Meters reset and Flow is lost when a combat ends
Hooks.on("deleteCombat", async combat => {
  if (!gm()) return;
  for (const c of combat.combatants) {
    if (c.actor?.getFlag(MOD, "meters")) await c.actor.unsetFlag(MOD, "meters");
    if (c.actor?.getFlag(MOD, "flow")) await c.actor.setFlag(MOD, "flow", 0);
    if (c.actor?.getFlag(MOD, "lastStyle")) await c.actor.unsetFlag(MOD, "lastStyle");
  }
});
// Flow State: start each combat with 2 Flow
Hooks.on("combatStart", async combat => {
  if (!gm()) return;
  for (const c of combat.combatants) {
    const a = c.actor;
    if (a && isFighter(a) && a.items.some(i => i.name === "Flow State")) await a.setFlag(MOD, "flow", Math.max(2, Number(a.getFlag(MOD, "flow") ?? 0)));
  }
});
// Immobilised / Frozen: start counting turn ends when put on
Hooks.on("createActiveEffect", effect => { if (gm()) onStatusAdded(effect); });

