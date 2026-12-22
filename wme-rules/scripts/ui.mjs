// WME panel injected into dnd5e actor sheets, and WME fields on item sheets.
import { MOD, LEVELLED, METERS, FATIGUE, boostFormula, itemSlots } from "./config.mjs";
import { boost, askExertion, setLevel, addBuildup, setupData, esc } from "./rules.mjs";
import { markDurability } from "./techniques.mjs";

const num = v => Number(v) || 0;

const tile = (label, value, { key, d = true, sub = "", cls = "", title = "" } = {}) => `
  <div class="wme-tile ${cls}" ${title ? `title="${title}"` : ""}>
    <span class="wme-label">${label}</span>
    <span class="wme-value">${d && key ? `<a class="wme-step" ${key} data-d="-1" aria-label="Lower">−</a>` : ""}<b>${value}</b>${d && key ? `<a class="wme-step" ${key} data-d="1" aria-label="Raise">+</a>` : ""}</span>
    ${sub ? `<span class="wme-subtext">${sub}</span>` : ""}
  </div>`;

export function injectActorPanel(app, html) {
  const actor = app.document;
  if (!actor?.isOwner || !["character", "npc"].includes(actor.type) || !actor.wme) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  root.querySelector(".wme-panel")?.remove();
  const W = actor.wme, f = actor.flags[MOD] ?? {};
  const pc = actor.type === "character";
  const res = actor.system.resources ?? {};
  const L = W.luck ?? 0;
  const boosts = num(f.boostCount);
  const exPct = W.exertion.max ? Math.min(100, Math.round((num(W.exertion.value) / W.exertion.max) * 100)) : 0;

  const tiles = pc ? [
    tile("Exertion", `${W.exertion.value ?? 0}<small>/${W.exertion.max}</small>`, { key: 'data-wme="ex"', sub: `<span class="wme-bar"><i style="width:${exPct}%"></i></span>recovers ${W.recovery}/turn`, cls: exPct >= 100 ? "danger" : "" }),
    tile("Resonance", `${res.secondary?.value ?? 0}<small>/${res.secondary?.max ?? 0}</small>`, { key: 'data-wme="pool" data-k="secondary"' }),
    tile("Radiance", `${res.tertiary?.value ?? 0}<small>/${res.tertiary?.max ?? 0}</small>`, { key: 'data-wme="pool" data-k="tertiary"' }),
    tile("Armour", W.armour, { key: 'data-wme="armour"', sub: "reduces each hit", title: "Raise or lower the Armour bonus" }),
    tile("Luck", `${L > 0 ? "+" : ""}${L}`, { key: 'data-wme="luck"', sub: L > 0 ? `${L} Fortune / rest` : L < 0 ? `${-L} Misfortune / rest` : "no rerolls" }),
    tile("Fatigue", W.fatigue, { d: false, sub: FATIGUE[W.fatigue] ?? "", cls: W.fatigue >= 3 ? "danger" : "" }),
    tile("Speed", `${W.speed ?? "–"}<small> ft</small>`, { key: 'data-wme="speed"', sub: esc(W.speedWhy || "25 + END"), title: "Walking Speed. +/− changes the bonus (race, items)." }),
    W.fighter ? tile("Flow", `${W.flow}<small>/3</small>`, { key: 'data-wme="flow"', sub: W.flow ? `crit ${W.crit}–20` : "crit 20", cls: W.flow >= 3 ? "good" : "", title: "Fighter Flow: +1 for a new Style. Lost when combat ends." }) : "",
    tile("Slots", `${W.slots?.used ?? 0}<small>/${W.slots?.max ?? 0}</small>`, { key: 'data-wme="slots"', title: "Inventory slots used / available. +/− changes the bonus.",
      sub: W.slots?.over ? "Encumbered: −5 ft, recovery −1" : "10 + STR + packs", cls: W.slots?.over ? "danger" : "" })
  ].join("") : `
    <div class="wme-tile"><span class="wme-label">Exertion</span><span class="wme-value"><input type="number" data-wme-flag="exertion.value" value="${W.exertion.value}"><small>/</small><input type="number" data-wme-flag="exertion.max" value="${W.exertion.max}"></span></div>
    <div class="wme-tile"><span class="wme-label">Armour</span><span class="wme-value"><input type="number" data-wme-flag="armour" value="${num(f.armour)}"></span><span class="wme-subtext">total ${W.armour}</span></div>
    <div class="wme-tile"><span class="wme-label">Rank</span><span class="wme-value"><select data-wme-flag="rank">${["normal", "elite", "boss"].map(r => `<option ${f.rank === r ? "selected" : ""}>${r}</option>`).join("")}</select></span></div>
    <div class="wme-tile"><span class="wme-label">Threat</span><span class="wme-value"><input type="number" data-wme-flag="threat" value="${f.threat ?? 1}"></span></div>
    ${tile("Fatigue", W.fatigue, { d: false, sub: FATIGUE[W.fatigue] ?? "" })}
    ${tile("Speed", `${W.speed ?? "–"}<small> ft</small>`, { d: false, sub: esc(W.speedWhy || "") })}`;

  const levels = Object.entries(LEVELLED).map(([k, c]) => {
    const v = num(W.cond[k]);
    return `<span class="wme-chip ${v ? "on" : ""}" title="${c.hint}">${c.label}<a class="wme-step" data-wme="lvl" data-k="${k}" data-d="-1">−</a><b>${v}</b><a class="wme-step" data-wme="lvl" data-k="${k}" data-d="1">+</a></span>`;
  }).join("");
  const meters = Object.entries(METERS).map(([k, m]) => {
    const v = W.meters[k];
    return `<span class="wme-chip ${v.value ? "on" : ""}" title="${m.fills}">${m.label}<a class="wme-step" data-wme="meter" data-k="${k}" data-d="-1">−</a><b>${v.value}/${v.max}</b><a class="wme-step" data-wme="meter" data-k="${k}" data-d="1">+</a></span>`;
  }).join("");
  const active = Object.values(W.cond).some(v => v > 0) || Object.values(W.meters).some(m => m.value);
  const setupNeeded = actor.system.attributes?.ac?.calc !== "wme";

  const div = document.createElement("section");
  div.className = "wme-panel";
  div.innerHTML = `
    <header class="wme-head">
      <span class="wme-title">Where Maps End</span>
      <span class="wme-actions">
        ${setupNeeded ? `<button type="button" class="wme-btn warn" data-wme="setup" title="Evasion formula, spellcasting INT, resource labels"><i class="fa-solid fa-wrench"></i> Apply WME setup</button>` : ""}
        <button type="button" class="wme-btn" data-wme="spend" title="Spend Exertion for something not on the sheet"><i class="fa-solid fa-droplet"></i> Spend</button>
        ${pc ? `<button type="button" class="wme-btn boost" data-wme="boost" title="+1 Quick Action this turn (can be a second attack with the same weapon, +1 Exertion). Costs ${boostFormula(boosts)} Exertion and skips your next recovery."><i class="fa-solid fa-bolt"></i> Boost <span class="wme-badge">${boostFormula(boosts)}</span></button>` : ""}
      </span>
    </header>
    <div class="wme-tiles">${tiles}</div>
    <details class="wme-conds" ${active ? "open" : ""}>
      <summary><i class="fa-solid fa-heart-crack"></i> Conditions and build-up${active ? ` <span class="wme-badge">active</span>` : ""}</summary>
      <div class="wme-chips">${levels}</div>
      <div class="wme-chips">${meters}</div>
    </details>`;
  const host = root.querySelector(".tab-body") ?? root.querySelector(".sheet-body") ?? root.querySelector(".window-content") ?? root;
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
      case "armour": return actor.setFlag(MOD, "armourBonus", num(f.armourBonus) + d);
      case "slots": return actor.setFlag(MOD, "slotBonus", num(f.slotBonus) + d);
      case "speed": return actor.setFlag(MOD, "speedBonus", num(f.speedBonus) + 5 * d);
      case "flow": return actor.setFlag(MOD, "flow", Math.clamp(num(W.flow) + d, 0, 3));
      case "luck": return actor.setFlag(MOD, "luck", Math.clamp(L + d, -5, 5));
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
  if (!item?.isOwner || !["weapon", "equipment", "feat", "consumable", "loot", "tool", "container"].includes(item.type)) return;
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
    ${item.type !== "feat" ? `<label title="Inventory slots each one takes. Empty = automatic.">Slots <input type="number" min="0" data-f="slots" value="${f.slots ?? ""}" placeholder="${itemSlots({ ...item, flags: { [MOD]: { ...f, slots: null } }, system: item.system, type: item.type, name: item.name })}"></label>` : ""}
    ${item.type === "equipment" || item.type === "container" ? `<label title="Extra slots while worn (Backpack +4, Satchel +2, Belt pouch +1, Frame pack +6)">Container + <input type="number" min="0" data-f="containerSlots" value="${f.containerSlots ?? ""}"></label>` : ""}
    ${["loot", "tool", "container"].includes(item.type) ? "" : item.type !== "weapon" ? `<label>Exertion <input type="number" data-f="exertion" value="${ex}"></label>` : `<span class="note">Exertion per attack is set on the weapon's activities (flags).</span>`}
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
