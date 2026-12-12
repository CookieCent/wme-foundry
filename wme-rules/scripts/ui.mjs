// WME panel injected into dnd5e actor sheets, and WME fields on item sheets.
import { MOD, LEVELLED, METERS, FATIGUE } from "./config.mjs";
import { boost, askExertion, setLevel, addBuildup, setupData, esc } from "./rules.mjs";
import { markDurability } from "./techniques.mjs";

const num = v => Number(v) || 0;

export function injectActorPanel(app, html) {
  const actor = app.document;
  if (!actor?.isOwner || !["character", "npc"].includes(actor.type) || !actor.wme) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  root.querySelector(".wme-panel")?.remove();
  const W = actor.wme, f = actor.flags[MOD] ?? {};
  const pc = actor.type === "character";
  const res = actor.system.resources ?? {};
  const pools = pc ? `
    <span class="wme-pool"><b>Exertion</b> <a data-wme="ex" data-d="-1">−</a> ${W.exertion.value ?? 0}/${W.exertion.max} <a data-wme="ex" data-d="1">+</a> <span class="note">rec ${W.recovery}</span></span>
    <span class="wme-pool"><b>Resonance</b> <a data-wme="pool" data-k="secondary" data-d="-1">−</a> ${res.secondary?.value ?? 0}/${res.secondary?.max ?? 0} <a data-wme="pool" data-k="secondary" data-d="1">+</a></span>
    <span class="wme-pool"><b>Radiance</b> <a data-wme="pool" data-k="tertiary" data-d="-1">−</a> ${res.tertiary?.value ?? 0}/${res.tertiary?.max ?? 0} <a data-wme="pool" data-k="tertiary" data-d="1">+</a></span>`
    : `<span class="wme-pool"><b>Exertion</b> <input type="number" data-wme-flag="exertion.value" value="${W.exertion.value}"> / <input type="number" data-wme-flag="exertion.max" value="${W.exertion.max}"></span>
       <span class="wme-pool"><b>Rank</b> <select data-wme-flag="rank">${["normal", "elite", "boss"].map(r => `<option ${f.rank === r ? "selected" : ""}>${r}</option>`).join("")}</select>
       Threat <input type="number" data-wme-flag="threat" value="${f.threat ?? 1}"></span>`;
  const levels = Object.entries(LEVELLED).map(([k, c]) => {
    const v = num(W.cond[k]);
    return `<span class="wme-lvl ${v ? "on" : ""}" title="${c.hint}">${c.label} <a data-wme="lvl" data-k="${k}" data-d="-1">−</a>${v}<a data-wme="lvl" data-k="${k}" data-d="1">+</a></span>`;
  }).join("");
  const meters = Object.entries(METERS).map(([k, m]) => {
    const v = W.meters[k];
    return `<span class="wme-lvl ${v.value ? "on" : ""}" title="${m.fills}">${m.label} <a data-wme="meter" data-k="${k}" data-d="-1">−</a>${v.value}/${v.max}<a data-wme="meter" data-k="${k}" data-d="1">+</a></span>`;
  }).join("");
  const setupNeeded = actor.system.attributes?.ac?.calc !== "wme";
  const div = document.createElement("section");
  div.className = "wme-panel";
  div.innerHTML = `
    <div class="wme-row">
      ${pools}
      <span class="wme-pool"><b>Armour</b> ${W.armour} <input type="number" title="${pc ? "Armour bonus" : "Armour"}" data-wme-flag="${pc ? "armourBonus" : "armour"}" value="${num(pc ? f.armourBonus : f.armour)}"></span>
      <span class="wme-pool" title="${FATIGUE[W.fatigue]}"><b>Fatigue</b> ${W.fatigue}</span>
      ${pc ? `<button type="button" data-wme="boost">Boost (#${num(f.boostCount)})</button>` : ""}
      <button type="button" data-wme="spend">Spend Exertion</button>
      ${setupNeeded ? `<button type="button" class="bad" data-wme="setup" title="Evasion formula, spellcasting INT, resource labels">Apply WME setup</button>` : ""}
    </div>
    <details class="wme-row" ${Object.values(W.cond).some(v => v > 0) || Object.values(W.meters).some(m => m.value) ? "open" : ""}>
      <summary>Conditions and build-up</summary>
      <div class="wme-row">${levels}</div><div class="wme-row">${meters}</div>
    </details>`;
  const host = root.querySelector(".window-content") ?? root;
  host.prepend(div);

  div.addEventListener("click", async ev => {
    const a = ev.target.closest("[data-wme]"); if (!a) return;
    ev.preventDefault(); ev.stopPropagation();
    const d = num(a.dataset.d), k = a.dataset.k;
    switch (a.dataset.wme) {
      case "ex": return actor.update({ "system.resources.primary.value": Math.max(0, num(W.exertion.value) + d) });
      case "pool": {
        const p = res[k]; return actor.update({ [`system.resources.${k}.value`]: Math.clamp(num(p?.value) + d, 0, num(p?.max) || 99) });
      }
      case "lvl": return setLevel(actor, k, num(W.cond[k]) + d);
      case "meter": return addBuildup(actor, k, d);
      case "boost": return boost(actor);
      case "spend": return askExertion(actor);
      case "setup": return actor.update(setupData(actor));
    }
  });
  div.addEventListener("change", ev => {
    const el = ev.target; const key = el.dataset.wmeFlag; if (!key) return;
    ev.stopPropagation();
    actor.setFlag(MOD, key, el.type === "number" ? num(el.value) : el.value);
  });
}

export function injectItemFields(app, html) {
  const item = app.document;
  if (!item?.isOwner || !["weapon", "equipment", "feat", "consumable"].includes(item.type)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  root.querySelector(".wme-item")?.remove();
  const f = item.flags[MOD] ?? {};
  const dur = f.durability ?? { value: "", max: "" };
  const ex = typeof f.exertion === "number" ? f.exertion : (f.exertion?.default ?? "");
  const gearish = ["weapon", "equipment"].includes(item.type);
  const div = document.createElement("fieldset");
  div.className = "wme-item";
  div.innerHTML = `<legend>Where Maps End</legend>
    ${item.type !== "weapon" ? `<label>Exertion <input type="number" data-f="exertion" value="${ex}"></label>` : `<span class="note">Exertion per attack is set on the weapon's activities (flags).</span>`}
    ${item.type === "feat" ? `<label>Resonance <input type="number" data-f="resonance" value="${f.resonance ?? ""}"></label><label>Radiance <input type="number" data-f="radiance" value="${f.radiance ?? ""}"></label>` : ""}
    ${gearish ? `<label>Durability <input type="number" data-f="durability.value" value="${dur.value}"> / <input type="number" data-f="durability.max" value="${dur.max}"></label>
      <label><input type="checkbox" data-f="fragile" ${f.fragile ? "checked" : ""}> Fragile</label>
      <button type="button" data-wme-btn-item="durability">Durability −1</button>` : ""}
    ${item.type === "equipment" ? `<label>Armour <input type="number" data-f="armour" value="${f.armour ?? ""}" placeholder="auto"></label>
      <label><input type="checkbox" data-f="unstableFlaw" ${f.unstableFlaw ? "checked" : ""}> Unstable flaw (focus)</label>` : ""}
    ${item.type === "weapon" ? `<label>Family <input type="text" data-f="family" value="${esc(f.family ?? "")}"></label>` : ""}`;
  const host = root.querySelector(".tab.active .sheet-body, .tab.active, .window-content") ?? root;
  host.prepend(div);
  div.addEventListener("change", ev => {
    const el = ev.target, k = el.dataset.f; if (!k) return;
    ev.stopPropagation();
    let v = el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? null : Number(el.value)) : el.value;
    if (k === "exertion" && typeof f.exertion === "object" && f.exertion) return item.setFlag(MOD, "exertion.default", v);
    if (v === null) return item.unsetFlag(MOD, k);
    item.setFlag(MOD, k, v);
  });
  div.querySelector("[data-wme-btn-item]")?.addEventListener("click", ev => { ev.preventDefault(); markDurability(item); });
}
