import { WME } from "./config.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2, ItemSheetV2 } = foundry.applications.sheets;

const itemOf = (sheet, target) => sheet.document.items.get(target.closest("[data-item-id]")?.dataset.itemId);

class WmeActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["wme", "sheet", "actor"],
    position: { width: 760, height: 820 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      test: WmeActorSheet.#test,
      boost: WmeActorSheet.#boost,
      exert: WmeActorSheet.#exert,
      shortRest: WmeActorSheet.#shortRest,
      longRest: WmeActorSheet.#longRest,
      deathSave: WmeActorSheet.#deathSave,
      level: WmeActorSheet.#level,
      meter: WmeActorSheet.#meter,
      useItem: WmeActorSheet.#useItem,
      editItem: WmeActorSheet.#editItem,
      deleteItem: WmeActorSheet.#deleteItem,
      createItem: WmeActorSheet.#createItem,
      toggleEquip: WmeActorSheet.#toggleEquip,
      editImage: WmeActorSheet.#editImage
    }
  };

  async _prepareContext(options) {
    const ctx = await super._prepareContext(options);
    const actor = this.document, s = actor.system;
    const by = t => actor.items.filter(i => i.type === t).sort((a, b) => (a.sort || 0) - (b.sort || 0));
    Object.assign(ctx, {
      actor, system: s, source: actor.system._source ?? actor._source.system, editable: this.isEditable,
      cfg: WME, isPC: actor.type === "character",
      abilities: Object.entries(WME.abilities).map(([k, label]) => ({ k, label, ...s.abilities[k], short: k.toUpperCase() })),
      skills: Object.entries(WME.skills).map(([k, v]) => ({ k, label: v.label, ab: v.ability.toUpperCase(), prof: s.skills?.[k] })),
      levels: Object.entries(WME.levelled).map(([k, c]) => ({ k, ...c, value: s.cond[k] })),
      meters: Object.entries(WME.meters).map(([k, m]) => ({ k, ...m, value: s.meters[k].value, max: s.meterMax[k] })),
      fatigueText: WME.fatigue[s.fatigue],
      weapons: by("weapon"), armours: by("armour"), foci: by("focus"), abilitiesList: by("ability"), gear: by("gear"),
      rankOptions: WME.ranks,
      enrichedNotes: await foundry.applications.ux.TextEditor.implementation.enrichHTML(s.notes ?? "", { relativeTo: actor })
    });
    return ctx;
  }

  static #test(ev, t) { this.document.rollTest({ kind: t.dataset.kind, key: t.dataset.key }); }
  static #boost() { this.document.boost(); }
  static #exert() { this.document.askExertion(); }
  static #shortRest() { this.document.shortRest(); }
  static #longRest() { this.document.longRest(); }
  static #deathSave() { this.document.rollDeathSave(); }
  static #level(ev, t) {
    const k = t.dataset.key, d = Number(t.dataset.delta);
    this.document.setLevel(k, this.document.system.cond[k] + d);
  }
  static #meter(ev, t) { this.document.addBuildup(t.dataset.key, Number(t.dataset.delta)); }
  static #useItem(ev, t) {
    const item = itemOf(this, t); if (!item) return;
    if (item.type === "weapon") return this.document.useWeapon(item);
    if (item.type === "ability") return this.document.useAbility(item);
    item.sheet.render(true);
  }
  static #editItem(ev, t) { itemOf(this, t)?.sheet.render(true); }
  static async #deleteItem(ev, t) {
    const item = itemOf(this, t); if (!item) return;
    const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Delete item" }, content: `<p>Delete ${foundry.utils.escapeHTML(item.name)}?</p>` });
    if (ok) item.delete();
  }
  static #createItem(ev, t) {
    const type = t.dataset.type;
    this.document.createEmbeddedDocuments("Item", [{ name: `New ${type}`, type }]).then(([i]) => i?.sheet.render(true));
  }
  static #toggleEquip(ev, t) { const i = itemOf(this, t); i?.update({ "system.equipped": !i.system.equipped }); }
  static #editImage(ev, t) {
    new foundry.applications.apps.FilePicker.implementation({
      type: "image", current: this.document.img,
      callback: path => this.document.update({ img: path })
    }).browse();
  }
}

export class CharacterSheet extends WmeActorSheet {
  static PARTS = { sheet: { template: "systems/wme/templates/character.hbs", scrollable: [""] } };
}
export class NpcSheet extends WmeActorSheet {
  static DEFAULT_OPTIONS = { position: { width: 680, height: 720 } };
  static PARTS = { sheet: { template: "systems/wme/templates/npc.hbs", scrollable: [""] } };
}

export class WmeItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["wme", "sheet", "item"],
    position: { width: 520, height: 600 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      editImage(ev, t) {
        new foundry.applications.apps.FilePicker.implementation({
          type: "image", current: this.document.img, callback: path => this.document.update({ img: path })
        }).browse();
      }
    }
  };
  static PARTS = { sheet: { template: "systems/wme/templates/item.hbs", scrollable: [""] } };

  async _prepareContext(options) {
    const ctx = await super._prepareContext(options);
    const item = this.document;
    Object.assign(ctx, {
      item, system: item.system, cfg: WME, editable: this.isEditable,
      isType: Object.fromEntries(["weapon", "armour", "focus", "ability", "gear"].map(t => [t, item.type === t])),
      abilityOpts: { ...WME.abilities, none: "None" },
      enrichedDesc: await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description ?? "", { relativeTo: item })
    });
    return ctx;
  }
}
