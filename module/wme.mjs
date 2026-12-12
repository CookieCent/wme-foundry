// Where Maps End 1.5 for Foundry VTT v14: light automation.
import { WME } from "./config.mjs";
import * as data from "./data.mjs";
import { WmeActor } from "./actor.mjs";
import { WmeCombat, WmeChatMessage, registerSocket, syncLevelIcons, iconToLevel } from "./documents.mjs";
import { CharacterSheet, NpcSheet, WmeItemSheet } from "./sheets.mjs";

Hooks.once("init", () => {
  CONFIG.WME = WME;
  game.wme = { WME };

  CONFIG.Actor.documentClass = WmeActor;
  CONFIG.Combat.documentClass = WmeCombat;
  CONFIG.ChatMessage.documentClass = WmeChatMessage;

  CONFIG.Actor.dataModels = { character: data.CharacterData, npc: data.NpcData };
  CONFIG.Item.dataModels = {
    weapon: data.WeaponData, armour: data.ArmourData, focus: data.FocusData,
    ability: data.AbilityData, gear: data.GearData
  };
  CONFIG.Actor.trackableAttributes = {
    character: { bar: ["hp", "exertion", "resonance", "radiance"], value: ["fatigue", "evasion", "armour"] },
    npc: { bar: ["hp", "exertion", "resonance"], value: ["fatigue", "evasion", "armour"] }
  };

  // Initiative: d20 + DEX modifier
  CONFIG.Combat.initiative = { formula: "1d20 + @abilities.dex.mod", decimals: 0 };

  // WME conditions replace the default token icons
  CONFIG.statusEffects = WME.statusEffects;
  CONFIG.specialStatusEffects.DEFEATED = "dead";

  const DSC = foundry.applications.apps.DocumentSheetConfig;
  DSC.unregisterSheet(Actor, "core", foundry.appv1.sheets.ActorSheet);
  DSC.registerSheet(Actor, "wme", CharacterSheet, { types: ["character"], makeDefault: true, label: "WME Character" });
  DSC.registerSheet(Actor, "wme", NpcSheet, { types: ["npc"], makeDefault: true, label: "WME Monster / NPC" });
  DSC.unregisterSheet(Item, "core", foundry.appv1.sheets.ItemSheet);
  DSC.registerSheet(Item, "wme", WmeItemSheet, { makeDefault: true, label: "WME Item" });

  foundry.applications.handlebars.loadTemplates(["systems/wme/templates/items.hbs"]);

  game.settings.register("wme", "automateTurns", {
    name: "Automate turns",
    hint: "Start of turn: Exertion recovery (skipped after a Boost), Bleeding and Burning. End of turn: levelled conditions decay. End of round: build-up meters drain.",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register("wme", "setDiagonals", {
    name: "Equidistant diagonals",
    hint: "Every 5 ft costs 5 ft, diagonals included (WME movement rule). Applied when the GM loads the world.",
    scope: "world", config: true, type: Boolean, default: true
  });
});

Hooks.once("ready", async () => {
  registerSocket();
  if (game.user.isGM && game.settings.get("wme", "setDiagonals")) {
    try {
      const eq = CONST.GRID_DIAGONALS?.EQUIDISTANT;
      if (eq !== undefined && game.settings.get("core", "gridDiagonals") !== eq) await game.settings.set("core", "gridDiagonals", eq);
    } catch (e) { console.warn("WME | could not set grid diagonals", e); }
  }
});

Hooks.on("updateActor", syncLevelIcons);
Hooks.on("createActiveEffect", (effect, options, userId) => iconToLevel(effect, true, userId));
Hooks.on("deleteActiveEffect", (effect, options, userId) => iconToLevel(effect, false, userId));

// Meters reset when a combat ends
Hooks.on("deleteCombat", async combat => {
  if (!(game.users.activeGM === game.user)) return;
  for (const c of combat.combatants) if (c.actor) await c.actor.onCombatEnd();
});
