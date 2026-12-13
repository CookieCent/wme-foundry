// Import characters from the Elarion Compendium's "Foundry export" (Simple Worldbuilding-shaped JSON
// with the full sheet in flags.elarion.sheet) as dnd5e characters with WME items from this module's packs.
import { MOD } from "./config.mjs";
import { esc, setupData } from "./rules.mjs";

const { DialogV2 } = foundry.applications.api;
const STAT = { Strength: "str", Dexterity: "dex", Constitution: "con", Endurance: "wis", Intelligence: "int" };
const COIN = { pc: "pp", gc: "gp", sc: "sp", cc: "cp" };
const ARMOUR = { light: "Light armour", medium: "Medium armour", heavy: "Heavy armour", plate: "Full plate" };
const norm = s => String(s ?? "").toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/[^a-z0-9']+/g, " ").trim();

async function packIndex(name) {
  const pack = game.packs.get(`${MOD}.${name}`);
  if (!pack) return { pack: null, docs: [] };
  return { pack, docs: await pack.getDocuments() };
}

function pick(docs, name, prefer) {
  const n = norm(name);
  const hits = docs.filter(d => norm(d.name) === n);
  if (!hits.length) return null;
  if (prefer && hits.length > 1) {
    const p = norm(prefer);
    return hits.find(d => norm(d.system.requirements ?? "").includes(p)) ?? hits[0];
  }
  return hits[0];
}

const plain = d => { const o = d.toObject(); delete o._id; delete o.folder; delete o.sort; delete o.ownership; return o; };

/** Build actor data (and a short report) from one Compendium export. */
async function buildActor(A, packs) {
  const S = A?.flags?.elarion?.sheet ?? {};
  const report = { matched: 0, missing: [] };
  const name = A.name || S.name || "Imported character";

  // Ability scores (Attribute Development picks add on top, like the Compendium does)
  const adds = {};
  for (const c of Object.values(S.classes ?? {})) for (const p of c.picks ?? []) {
    if (/^Attribute Development/.test(p.n) && p.opt) adds[p.opt] = (adds[p.opt] ?? 0) + (/IV$/.test(p.n) ? 2 : 1);
  }
  const score = a => { const v = S.stats?.[a]; const raw = v == null || v === "" ? (a === "Luck" ? 0 : 10) : Number(v); return raw + (adds[a] ?? 0); };
  const abilities = {};
  for (const [label, key] of Object.entries(STAT)) abilities[key] = { value: Math.min(20, score(label)) };
  const luck = Math.max(-5, Math.min(5, score("Luck")));
  abilities.cha = { value: Math.max(0, luck) };

  // Skills: proficient where the sheet has a value above 0
  const skills = {};
  const labels = Object.fromEntries(Object.entries(CONFIG.DND5E.skills).map(([k, v]) => [norm(game.i18n.localize(v.label)), k]));
  for (const [sk, v] of Object.entries(S.skills ?? {})) {
    const key = labels[norm(sk)];
    if (key && Number(v) > 0) skills[key] = { value: 1 };
  }

  // Money
  const currency = {};
  for (const [k, d] of Object.entries(COIN)) currency[d] = Number(S.purse?.[k] ?? 0) || 0;

  const items = [];
  const add = (doc, patch = {}) => { const o = foundry.utils.mergeObject(plain(doc), patch, { inplace: false }); items.push(o); report.matched++; return o; };

  // The holder class keeps proficiency at +2
  const holder = packs.items.docs.find(d => d.type === "class");
  if (holder) add(holder, { "system.levels": 1 });

  // Gear: weapons, armour, shields
  for (const g of S.gear ?? []) {
    const base = g.kind === "armour" ? ARMOUR[g.arm] : g.wpn || g.name;
    const doc = pick(packs.items.docs, base) ?? pick(packs.items.docs, g.name);
    const flags = { [MOD]: { durability: { value: Number(g.dur ?? g.max ?? 3), max: Number(g.max ?? 3) } } };
    const note = [g.mat, g.q != null ? `quality ${g.q}` : "", g.cap ? `${g.cap} trait slots` : "", (g.traits ?? []).join(", ")].filter(Boolean).join(" · ");
    if (doc) {
      const o = add(doc, { name: g.name || doc.name, "system.equipped": true, flags });
      if (note) o.system.description.value = `<p><em>${esc(note)}</em></p>` + (o.system.description.value ?? "");
    } else {
      report.missing.push(g.name || base);
      items.push({ name: g.name || base || "Gear", type: "loot", img: "icons/svg/item-bag.svg", flags, system: { description: { value: `<p>${esc(note)}</p>` }, quantity: 1 } });
    }
  }

  // Inventory: goods by name, else plain loot
  for (const x of S.inventory ?? []) {
    const qty = Number(x.qty) || 1;
    const doc = pick(packs.goods.docs, x.name) ?? pick(packs.items.docs, x.name);
    if (doc) {
      const patch = { "system.quantity": qty };
      if (doc.system.uses?.max && x.umax) patch["system.uses.spent"] = Math.max(0, Number(x.umax) - Number(x.uses ?? x.umax));
      add(doc, patch);
    } else {
      items.push({ name: x.name || "Item", type: "loot", img: "icons/svg/item-bag.svg", system: { description: { value: `<p>${esc(x.note ?? "")}</p>` }, quantity: qty } });
    }
  }

  // Skills taken: class picks, subclass picks, race traits
  const taken = new Set();
  const takeSkill = (n, prefer) => {
    if (!n || /^Attribute Development/.test(n) || taken.has(norm(n))) return;
    const doc = pick(packs.skills.docs, n, prefer);
    if (doc) { add(doc); taken.add(norm(n)); } else report.missing.push(n);
  };
  for (const [id, c] of Object.entries(S.classes ?? {})) for (const p of c.picks ?? []) takeSkill(p.n, id);
  for (const [id, c] of Object.entries(S.subs ?? {})) for (const p of c.picks ?? []) takeSkill(p.n, id);
  if (S.race) {
    // race ids are the race name plus a descriptor ("delversdwarves"); trait requirements read "Delvers trait"
    const rid = String(S.race).toLowerCase().replace(/[^a-z]/g, "");
    const raceOf = d => { const m = /^(.*) trait$/.exec(d.system.requirements ?? ""); return m ? m[1].toLowerCase().replace(/[^a-z]/g, "") : null; };
    const names = [...new Set(packs.skills.docs.map(raceOf).filter(Boolean))].filter(n => rid.startsWith(n)).sort((a, b) => b.length - a.length);
    if (names[0]) for (const d of packs.skills.docs) if (raceOf(d) === names[0] && !taken.has(norm(d.name))) { add(d); taken.add(norm(d.name)); }
  }

  const hp = Number(A.system?.health?.value ?? 0);
  const bio = [S.concept, S.race ? `Race: ${S.race}` : "", S.level ? `WME level ${S.level}` : "", S.notes].filter(Boolean).map(t => `<p>${esc(t)}</p>`).join("");
  const data = {
    name, type: "character", img: S.portrait && /^(https?:|data:image)/.test(S.portrait) ? S.portrait : (A.img || "icons/svg/mystery-man.svg"),
    system: {
      abilities, skills, currency,
      attributes: { hp: { value: hp } },
      resources: { primary: { value: Number(A.system?.power?.value ?? 0) } },
      details: { biography: { value: bio } }
    },
    flags: { [MOD]: { luck, importedFrom: "Elarion Compendium", importedAt: new Date().toISOString() } },
    items
  };
  foundry.utils.mergeObject(data, foundry.utils.expandObject(setupData({ type: "character" })));
  return { data, report };
}

export async function importDialog() {
  if (!game.user.isGM) return ui.notifications.warn("Only the GM can import characters.");
  const content = `<div class="wme-dialog">
    <p>In the Compendium (DM area → Foundry export, or a character's "Foundry VTT: export" box), copy the actor file and paste it below. One character, or "all characters" at once.</p>
    <label>Or load a .json file <input type="file" name="file" accept=".json,application/json"></label>
    <textarea name="json" rows="10" style="width:100%;font-family:monospace;font-size:11px" placeholder='{"name":"…","type":"character",…}'></textarea>
    <label><input type="checkbox" name="replace" checked> Replace an existing character with the same name</label>
  </div>`;
  const res = await DialogV2.wait({
    window: { title: "Import from the Elarion Compendium" }, content, rejectClose: false, position: { width: 520 },
    buttons: [{ action: "import", label: "Import", default: true, callback: async (e, b) => {
      const f = b.form.elements.file.files?.[0];
      const text = f ? await f.text() : b.form.elements.json.value;
      return { text, replace: b.form.elements.replace.checked };
    } }, { action: "cancel", label: "Cancel" }]
  });
  if (!res || res === "cancel" || !res.text?.trim()) return;
  let list;
  try { list = JSON.parse(res.text); } catch (e) { return ui.notifications.error(`That isn't valid JSON: ${e.message}`); }
  if (!Array.isArray(list)) list = [list];
  const packs = { items: await packIndex("wme-items"), goods: await packIndex("wme-goods"), skills: await packIndex("wme-skills") };
  const lines = [];
  for (const A of list) {
    if (!A?.name) continue;
    const { data, report } = await buildActor(A, packs);
    if (res.replace) for (const old of game.actors.filter(a => a.name === data.name && a.type === "character")) await old.delete();
    const actor = await Actor.implementation.create(data);
    lines.push(`<li><b>${esc(actor.name)}</b>: ${report.matched} items from the WME compendiums${report.missing.length ? `; not found (added as notes or skipped): ${esc(report.missing.slice(0, 12).join(", "))}${report.missing.length > 12 ? "…" : ""}` : ""}</li>`);
  }
  ChatMessage.create({ whisper: [game.user.id], content: `<div class="wme-card"><header>Compendium import</header><ul>${lines.join("")}</ul><p class="note">Check HP, Luck and equipped gear on each sheet.</p></div>` });
  ui.notifications.info(`Imported ${lines.length} character(s).`);
}

/** Button in the Actors sidebar for the GM. */
export function addImportButton(app, html) {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector(".wme-import")) return;
  const bar = root.querySelector(".header-actions") ?? root.querySelector(".directory-header");
  if (!bar) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "wme-import";
  b.innerHTML = `<i class="fa-solid fa-file-import"></i> Import from Compendium`;
  b.addEventListener("click", ev => { ev.preventDefault(); importDialog(); });
  bar.append(b);
}
