#!/usr/bin/env python3
"""Build JSON sources for the WME compendium packs from the compendium's WME data.

Usage: build_packs.py <wme_data.json> <out_dir>
Then compile with build/pack.mjs (Foundry CLI) into packs/.
"""
import hashlib, json, re, sys, os, shutil
import markdown

SRC, OUT = sys.argv[1], sys.argv[2]
W = json.load(open(SRC))
MOD = "wme-rules"
shutil.rmtree(OUT, ignore_errors=True)

def did(*parts):
    h = hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()
    alpha = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    n = int(h, 16); s = ""
    while len(s) < 16: s += alpha[n % 62]; n //= 62
    return s

def md(t): return markdown.markdown(t or "", extensions=["tables"])
def clean(s): return re.sub(r"\*+", "", s or "").strip()

PACKS = {}
def add(pack, doc): PACKS.setdefault(pack, []).append(doc)

def folder(pack, name, parent=None, sort=0):
    fid = did("folder", pack, name, parent)
    add(pack, {"_id": fid, "_key": f"!folders!{fid}", "name": name, "type": "JournalEntry" if pack == "wme-rules-journal" else "Item",
               "folder": parent, "sorting": "a", "sort": sort, "color": None, "flags": {}})
    return fid

# ---------------- Skill icons (game-icons.net, CC BY 3.0; same set as the Elarion Compendium) ----------------
ICONS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "skill_icons.json")))
ICON_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons", "skills")
shutil.rmtree(ICON_DIR, ignore_errors=True); os.makedirs(ICON_DIR, exist_ok=True)
ICCOL = {"warrior": "#d0573f", "fighter": "#e0922a", "ranger": "#6fae5a", "rogue": "#a277cc", "wizard": "#5a8ee0", "priest": "#d9b53a"}
BRASS = "#c9a227"
SUBCLS = {}
for _s in W.get("subs", []):
    _m = re.search(r"(Warrior|Fighter|Ranger|Rogue|Wizard|Priest)", str(_s.get("req", "")))
    SUBCLS[_s["id"]] = _m.group(1).lower() if _m else None
BY_TAIL = {}
for _k in ICONS["node"]:
    _p = _k.split(":")
    BY_TAIL.setdefault(":".join(_p[1:]), []).append(_k)
    BY_TAIL.setdefault("*" + _p[-1], []).append(_k)

def icon_for(key):
    if not key or ":" not in key: return None
    kind, rest = key.split(":", 1)
    owner, _, name = rest.partition(":")
    if kind == "shared": cands = ["h:" + rest]
    elif kind == "sub": cands = ["s:" + rest]
    else: cands = BY_TAIL.get(rest, []) or ([] if kind in ("r", "u") else BY_TAIL.get("*" + name, []))
    for k in cands:
        gid = ICONS["node"].get(k)
        if not gid or gid not in ICONS["path"]: continue
        o = k.split(":")[1] if k.count(":") else ""
        col = BRASS if k.startswith("h:") else ICCOL.get(o) or ICCOL.get(SUBCLS.get(o)) or BRASS
        fn = f"{gid.replace('/', '-')}-{col[1:]}.svg"
        fp = os.path.join(ICON_DIR, fn)
        if not os.path.exists(fp):
            open(fp, "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="64" fill="#1b1814"/>'
                                f'<rect x="10" y="10" width="492" height="492" rx="56" fill="none" stroke="{col}" stroke-opacity=".55" stroke-width="12"/>'
                                f'<g transform="translate(64 64) scale(.75)"><path fill="{col}" d="{ICONS["path"][gid]}"/></g></svg>')
        return f"modules/{MOD}/icons/skills/{fn}"
    return None

GI = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gi_icons.json")))
TIERCOL = {"Starter": "#9aa3ad", "Technique": BRASS, "Mastery": "#d0573f"}

def svg_file(tag, inner, col):
    fn = f"{re.sub(r'[^a-z0-9]+', '-', tag.lower()).strip('-')}-{col[1:]}.svg"
    fp = os.path.join(ICON_DIR, fn)
    if not os.path.exists(fp):
        inner = re.sub(r'fill="[^"]*"', "", inner)
        open(fp, "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="64" fill="#1b1814"/>'
                            f'<rect x="10" y="10" width="492" height="492" rx="56" fill="none" stroke="{col}" stroke-opacity=".55" stroke-width="12"/>'
                            f'<g transform="translate(64 64) scale(.75)" fill="{col}">{inner}</g></svg>')
    return f"modules/{MOD}/icons/skills/{fn}"

def gi_for(key, flags, system):
    kind, _, rest = (key or "").partition(":")
    if kind == "u" and GI.get("c:" + rest): return svg_file("act-" + rest, GI["c:" + rest], BRASS)
    if kind == "t":
        fam, _, nm = rest.partition(":")
        tier = re.search(r"\*(\w+)\*", system.get("description", {}).get("value", "") or "")
        tier = next((t for t in TIERCOL if t in (system.get("description", {}).get("value", "") or "")[:200]), "Technique")
        if GI.get("f:" + fam): return svg_file(f"fam-{fam}", GI["f:" + fam], TIERCOL[tier])
    if kind == "r" and GI.get("t:race"): return svg_file("race", GI["t:race"], "#6fae5a")
    if kind == "sec" and GI.get("k:x"): return svg_file("secret", GI["k:x"], "#a277cc")
    if kind == "core" and GI.get("k:core"): return svg_file("core", GI["k:core"], ICCOL.get(rest, BRASS))
    fam = (flags or {}).get("family")
    if fam and GI.get("f:" + fam): return svg_file(f"fam-{fam}", GI["f:" + fam], BRASS)
    if (flags or {}).get("focus") and GI.get("f:Foci (Resonance and Radiance)"): return svg_file("fam-foci", GI["f:Foci (Resonance and Radiance)"], "#5a8ee0")
    if system.get("type", {}).get("value") == "shield" and GI.get("f:Shields"): return svg_file("fam-shields", GI["f:Shields"], BRASS)
    return None

ICON_HITS = [0, 0]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from goods_icons import GEAR, POTION_CYCLE, HERBS, ROUGH, CUT
CORE = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "core_icons.json"))))
def core(path):
    p = path if path.endswith(".webp") else path + ".webp"
    if p not in CORE: raise SystemExit(f"unknown core icon {p}")
    return p
SOURCE = {"book": "WME 1.5", "page": "", "custom": "", "license": "", "rules": "2024", "revision": 1}

def item(pack, name, type_, system, flags=None, img="icons/svg/book.svg", fold=None, sort=0, key=None):
    if isinstance(system, dict) and type_ != "Item": system.setdefault("source", dict(SOURCE))
    if pack in ("wme-items", "wme-goods") and name in GEAR: img = core(GEAR[name])
    if pack in ("wme-skills", "wme-items") and type_ not in ("Item",) and not img.endswith(".webp"):
        ic = (icon_for(key) if pack == "wme-skills" else None) or gi_for(key, flags, system)
        ICON_HITS[0 if ic else 1] += 1
        if ic: img = ic
    iid = did("item", pack, key or name, type_)
    doc = {"_id": iid, "_key": f"!items!{iid}", "name": name, "type": type_, "img": img, "system": system,
           "effects": [], "folder": fold, "sort": sort, "flags": {MOD: flags} if flags else {}, "ownership": {"default": 0}}
    add(pack, doc)
    return doc

DTYPES = {"force", "fire", "cold", "lightning", "radiant", "necrotic", "poison", "psychic", "acid", "thunder", "bludgeoning", "piercing", "slashing"}
LETTER = {"S": "slashing", "P": "piercing", "B": "bludgeoning"}
ABMAP = {"STR": "str", "DEX": "dex", "CON": "con", "END": "wis", "INT": "int", "LUK": "cha",
         "Strength": "str", "Dexterity": "dex", "Constitution": "con", "Endurance": "wis", "Intelligence": "int", "Luck": "cha"}

def part(n, d, types, bonus=""):
    return {"number": n, "denomination": d, "bonus": bonus, "types": types,
            "custom": {"enabled": False, "formula": ""}, "scaling": {"mode": "", "number": None, "formula": ""}}

def activity(key, type_, name, activation, **extra):
    aid = did("act", key, name, type_)
    a = {"_id": aid, "type": type_, "name": name, "img": "", "sort": 0,
         "activation": {"type": activation or "", "value": None, "condition": "", "override": False},
         "consumption": {"targets": [], "scaling": {"allowed": False, "max": ""}, "spellSlot": True},
         "description": {"chatFlavor": ""}}
    a.update(extra)
    return a

def attack_block(kind, classification, ability=""):
    return {"ability": ability, "bonus": "", "critical": {"threshold": None}, "flat": False,
            "type": {"value": kind, "classification": classification}}

def feat_system(desc_html, req, ftype="class", acts=None):
    return {"description": {"value": desc_html, "chat": ""}, "requirements": req,
            "type": {"value": ftype, "subtype": ""}, "activities": {a["_id"]: a for a in (acts or [])},
            "uses": {"max": "", "spent": 0, "recovery": []}}

ACTIVATION = {"Quick Action": "quick", "Full Action": "full", "Reaction": "reaction", "Free": "special"}

def parse_parts(parts):
    act, ex, res, rad, notes = None, 0, 0, 0, []
    for p in parts:
        c = clean(p)
        if act is None:
            for k, v in ACTIVATION.items():
                if c.startswith(k): act = v; break
        m = re.match(r"^(\d+) Exertion", c)
        if m: ex = int(m.group(1))
        m = re.match(r"^(\d+) Resonance", c)
        if m: res = int(m.group(1))
        m = re.match(r"^(\d+) Radiance", c)
        if m: rad = int(m.group(1))
    if any(clean(p).startswith("Passive") for p in parts) and act is None: act = None
    return act, ex, res, rad

def find_damage(txt):
    t = clean(txt)
    m = re.search(r"(\d+)d(\d+)\s*\+\s*(INT|STR|DEX)\s+(\w+) damage", t)
    if m and m.group(4) in DTYPES: return part(int(m.group(1)), int(m.group(2)), [m.group(4)], "@mod")
    m = re.search(r"(\d+)d(\d+)\s+(\w+) damage", t)
    if m and m.group(3) in DTYPES: return part(int(m.group(1)), int(m.group(2)), [m.group(3)])
    return None

WEAPON_RX = re.compile(r"[Mm]ake (a|one|an) (basic )?(weapon|melee|ranged) attack|\bweapon attack\b|^Attack\b|[Mm]ake an attack|^Make a basic|[Mm]ake a (?:Full|Quick) Action attack", re.M)

# Effect DC = 8 + the class's key ability modifier + 2 (Fighter: STR or DEX, whichever is higher)
CLASS_DC = {"warrior": "8 + @abilities.str.mod + 2", "fighter": "8 + max(@abilities.str.mod, @abilities.dex.mod) + 2",
            "ranger": "8 + @abilities.dex.mod + 2", "rogue": "8 + @abilities.dex.mod + 2",
            "wizard": "8 + @abilities.int.mod + 2", "priest": "8 + @abilities.int.mod + 2"}
ABW = r"(STR|DEX|CON|END|INT|LUK|Luck|Strength|Dexterity|Constitution|Endurance|Intelligence)"
SAVE_RX = re.compile(rf"(?:makes? an? |\(){ABW}(?: or {ABW})? save")
STYLES = ("Assault", "Defence", "Mobility", "Control")

def node_item(pack, key, name, parts, txt, req, fold, ftype="class", families=None, img="icons/svg/book.svg", cls=None):
    act, ex, res, rad = parse_parts(parts or [])
    t = clean(txt)
    flags = {}
    if ex: flags["exertion"] = ex
    if res: flags["resonance"] = res
    if rad: flags["radiance"] = rad
    # Fighter Flow: the node's Style, its Flow cost, and Flow it gives when used
    for p in parts or []:
        c = clean(p)
        if c in STYLES: flags["style"] = c
        m = re.match(r"^(\d+) Flow", c)
        if m: flags["flowCost"] = int(m.group(1))
    if act is not None:
        for sen in re.split(r"(?<=[.!?])\s+", t):
            g = re.search(r"\byou gain (\d+) Flow\b", sen)
            if not g: continue
            if re.match(r"(On a hit|If |When )", sen.strip()): flags["flowGainOnHit"] = int(g.group(1))
            else: flags["flowGain"] = int(g.group(1))
    acts = []
    if act is not None:
        dmg = find_damage(t)
        save = SAVE_RX.search(t)
        if "spell attack" in t:
            kind = "melee" if re.search(r"melee spell attack|touch", t) else "ranged"
            acts.append(activity(key, "attack", "Cast", act, attack=attack_block(kind, "spell"),
                                 damage={"critical": {"bonus": ""}, "includeBase": False, "parts": [dmg] if dmg else []}))
        elif save and not WEAPON_RX.search(t):
            half = bool(re.search(r"half (as much )?damage|half on a success|halves", t))
            abil = [ABMAP[x] for x in save.groups() if x]
            dcf = "8 + @abilities.cha.mod + 2" if "Hex DC" in t or "Luck save" in t else CLASS_DC.get(cls)
            dc = {"calculation": "", "formula": dcf} if dcf else {"calculation": "spellcasting", "formula": ""}
            acts.append(activity(key, "save", "Use", act, save={"ability": abil, "dc": dc},
                                 damage={"onSave": "half" if half else "none", "parts": [dmg] if dmg else []}))
        else:
            if WEAPON_RX.search(t):
                extra = sum(int(x) for x in re.findall(r"\+(\d) (?:weapon )?damage dic?e", t))
                pm = re.search(r"(?:ignores? (\d) Armour|Pierce (\d))", t)
                flags["technique"] = {"weapon": True, "extraDice": extra, "pierce": int(next(x for x in pm.groups() if x)) if pm else 0, "families": families or []}
                if "ignores Armour entirely" in t: flags["technique"]["ignoreArmour"] = True
                if re.search(r"[Ii]f it hits, it's a Critical Hit", t): flags["technique"]["autoCrit"] = True
            acts.append(activity(key, "utility", "Use", act))
            if save and WEAPON_RX.search(t):
                # weapon technique with a rider save: the save is offered after a hit
                abil = [ABMAP[x] for x in save.groups() if x]
                dcf = CLASS_DC.get(cls)
                dc = {"calculation": "", "formula": dcf} if dcf else {"calculation": "spellcasting", "formula": ""}
                acts.append(activity(key, "save", "Save", act, save={"ability": abil, "dc": dc}, damage={"onSave": "none", "parts": []}))
    sub = " · ".join(clean(p) for p in (parts or []))
    desc = (f"<p><em>{sub}</em></p>" if sub else "") + md(txt)
    return item(pack, name, "feat", feat_system(desc, req, ftype, acts), flags or None, img=img, fold=fold, key=key)

# ---------------- Weapons and techniques ----------------
TRAITS = {"Modest": (1, 2, 0), "Average": (1, 2, 0), "Forceful": (1, 2, 1), "Elegant": (1, 2, -1), "Super Heavy": (2, 4, 1),
          "Exquisite": (2, 3, -1), "Massive": (3, 6, 2), "Masterwork": (2, 4, -1), "Heavy": (2, 4, 1), "Light": (1, 2, 0)}
FAM_IMG = {"Swords": "icons/svg/sword.svg", "Bows": "icons/svg/target.svg", "Crossbows": "icons/svg/target.svg", "Firearms": "icons/svg/explosion.svg",
           "Shields": "icons/svg/shield.svg", "Foci (Resonance and Radiance)": "icons/svg/aura.svg"}

def table_rows(mdtext, first_header):
    rows, on = [], False
    for line in mdtext.splitlines():
        if line.startswith(f"| {first_header} |"): on = True; continue
        if on:
            if line.startswith("| ---"): continue
            if not line.startswith("|"): on = False; continue
            rows.append([c.strip() for c in line.strip().strip("|").split(" | ")])
    return rows

wfold_root = folder("wme-items", "Weapons")
tfold_root = folder("wme-skills", "Weapon techniques", sort=1)
for fam in W["families"]:
    name, text = fam["n"], fam["md"]
    basic = re.search(r"\*\*Basic:\*\*\s*([^\n]*)", text)
    qname, fname = "Quick attack", "Full attack"
    if basic:
        bits = [b.strip() for b in basic.group(1).split("·")]
        if bits: qname = re.sub(r"\s*\(.*", "", bits[0]).strip()
        if len(bits) > 1: fname = re.sub(r"\s*\(.*", "", bits[1]).strip()
    img = FAM_IMG.get(name, "icons/svg/sword.svg")

    if name.startswith("Foci"):
        ff = folder("wme-items", "Foci")
        for r in table_rows(text, "Focus"):
            fname_, magic, hands, sig, draw = (r + [""] * 5)[:5]
            flags = {"durability": {"value": 2, "max": 2}, "focus": magic}
            if "Fragile" in draw: flags["fragile"] = True
            item("wme-items", clean(fname_), "equipment", {"description": {"value": md(f"**{magic} focus** · {hands}\n\n{sig}\n\n*Drawback:* {draw}")},
                 "type": {"value": "trinket", "baseItem": ""}, "quantity": 1, "equipped": False, "properties": []}, flags, img, ff)
        continue
    if name == "Shields":
        sf = folder("wme-items", "Shields")
        for r in table_rows(text, "Shield"):
            sname, size, ev, parry, strq, spd, slots, sig = (r + [""] * 8)[:8]
            evn = int(re.sub(r"[^\d]", "", ev) or 1)
            item("wme-items", clean(sname), "equipment", {"description": {"value": md(f"**{size} shield** · Evasion {ev} · Parry {parry} · STR {strq} · Speed {spd} · {slots} slots\n\n{sig}")},
                 "type": {"value": "shield", "baseItem": ""}, "armor": {"value": evn, "dex": None, "magicalBonus": None},
                 "quantity": 1, "equipped": False, "properties": []}, {"durability": {"value": 3, "max": 3}, "parry": parry}, img, sf)
    else:
        wf = folder("wme-items", name, wfold_root)
        ranged = name in ("Bows", "Crossbows", "Firearms")
        for r in table_rows(text, "Weapon"):
            wname, dmg, col3, sig, draw = (r + [""] * 5)[:5]
            wname = clean(wname)
            dm = re.search(r"d(\d+)", dmg); die = int(dm.group(1)) if dm else 6
            trait = next((t for t in TRAITS if dmg.startswith(t)), "Average")
            q, f, dmod = TRAITS[trait]
            if "Exhausting" in draw: f += 1
            tm = re.search(r"·\s*([SPB](?:/[SPB])*)\s*·?", dmg)
            types = [LETTER[x] for x in (tm.group(1).split("/") if tm else ["B"])]
            ab = "STR or DEX" if "STR or DEX" in dmg else ("DEX" if "DEX" in dmg else "STR")
            props = []
            if ab == "STR or DEX": props.append("fin")
            hands = col3 if not ranged else ""
            if hands.startswith("Two"): props.append("two")
            if hands.startswith("One or two"): props.append("ver")
            if "Reach" in sig or "Reach" in draw or name == "Polearms": props.append("rch")
            if trait in ("Super Heavy", "Massive"): props.append("hvy")
            rng = {"value": None, "long": None, "units": "ft", "reach": None}
            if ranged:
                rm = re.search(r"(\d+)\s*/\s*(\d+)", col3)
                if rm: rng.update(value=int(rm.group(1)), long=int(rm.group(2)))
            kind = "ranged" if ranged else "melee"
            ability = "" if ab == "STR or DEX" else ABMAP[ab]
            qa = activity(f"w:{name}:{wname}", "attack", qname, "quick", attack=attack_block(kind, "weapon", ability),
                          damage={"critical": {"bonus": ""}, "includeBase": True, "parts": []})
            fa = activity(f"w:{name}:{wname}", "attack", fname, "full", attack=attack_block(kind, "weapon", ability),
                          damage={"critical": {"bonus": ""}, "includeBase": True, "parts": [part(1, die, types)]})
            dur = max(1, 3 + dmod)
            flags = {"family": name, "exertion": {qa["_id"]: q, fa["_id"]: f}, "durability": {"value": dur, "max": dur}}
            if "Fragile" in draw: flags["fragile"] = True
            desc = md(f"**{name}** · {dmg} · {col3}\n\n**Exertion** {q} / {f} · **Durability** {dur}\n\n{sig}\n\n*Drawback:* {draw}")
            item("wme-items", wname, "weapon", {
                "description": {"value": desc, "chat": ""}, "quantity": 1, "weight": {"value": 3, "units": "lb"},
                "price": {"value": 0, "denomination": "gp"}, "equipped": False, "proficient": 1, "identified": True,
                "type": {"value": "martialR" if ranged else "martialM", "baseItem": ""},
                "damage": {"base": part(1, die, types), **({"versatile": part(1, die, types, "1" if "Hand-and-a-Half" in sig else "")} if "ver" in props else {})}, "properties": props, "range": rng,
                "activities": {qa["_id"]: qa, fa["_id"]: fa}}, flags, img, wf, key=f"{name}:{wname}")

    # techniques
    tf = folder("wme-skills", name, tfold_root)
    for r in table_rows(text, "Technique"):
        tname, ttype, tex, eff = (r + [""] * 4)[:4]
        tier = "Mastery" if "Mastery" in tname else "Starter" if "Starter" in tname else "Technique"
        nm = re.sub(r"\s*\*\(.*?\)\*", "", tname).strip()
        act = {"Quick": "quick", "Full": "full", "Reaction": "reaction"}.get(ttype.split()[0] if ttype else "", "quick")
        exn = int(re.match(r"\d+", tex).group(0)) if re.match(r"\d+", tex) else 0
        e = clean(eff)
        flags = {"exertion": exn}
        key = f"t:{name}:{nm}"
        own = re.match(r"^d(\d+) \+ (STR|DEX)", e)
        acts = []
        if own:
            acts.append(activity(key, "attack", nm, act, attack=attack_block("melee", "weapon", ABMAP[own.group(2)]),
                                 damage={"critical": {"bonus": ""}, "includeBase": False, "parts": [part(1, int(own.group(1)), ["bludgeoning"], "@mod")]}))
        else:
            weaponish = not e.lower().startswith("no attack") and (re.search(rf"\bAttack\b|{re.escape(qname)}|{re.escape(fname)}", e) is not None)
            if weaponish:
                extra = (1 if fname in e else 0) + sum(int(x) for x in re.findall(r"\+(\d) (?:weapon )?damage dic?e", e))
                pm = re.search(r"ignores? (\d) Armour", e)
                flags["technique"] = {"weapon": True, "extraDice": extra, "pierce": int(pm.group(1)) if pm else 0, "families": [name], "fromFamily": True}
            acts.append(activity(key, "utility", nm, act))
        desc = md(f"*{name} {tier}* · {ttype} · Exertion {tex}\n\n{eff}")
        item("wme-skills", nm, "feat", feat_system(desc, f"{name} ({tier})", "feat", acts), flags, img, tf, key=key)

# ---------------- Universal actions ----------------
af = folder("wme-skills", "Universal actions", sort=0)
for a in W["actions"]:
    exn = int(re.match(r"\d+", a["ex"]).group(0)) if re.match(r"\d+", a.get("ex", "")) else 0
    act = {"Quick": "quick", "Full": "full"}.get(a["type"].split()[0], "special")
    item("wme-skills", a["n"], "feat", feat_system(md(f"*{a['type']} · Exertion {a['ex']}*\n\n{a['e']}"), "Universal action", "feat",
         [activity(f"u:{a['n']}", "utility", a["n"], act)]), {"exertion": exn} if exn else None, "icons/svg/combat.svg", af, key=f"u:{a['n']}")

# ---------------- Classes ----------------
TIERN = ["", "Tier I", "Tier II", "Tier III", "Tier IV"]
CLASS_FAMS = {"warrior": ["Swords", "Axes", "Blunt weapons", "Polearms", "Fist weapons", "Shields"], "wizard": ["Staves", "Daggers"],
              "priest": ["Blunt weapons", "Staves", "Shields", "Polearms"], "rogue": ["Daggers", "Swords", "Whips", "Fist weapons", "Crossbows", "Bows", "Firearms"],
              "ranger": ["Bows", "Crossbows", "Firearms", "Daggers", "Polearms", "Axes", "Swords", "Whips"], "fighter": []}
cfold = folder("wme-skills", "Classes", sort=2)
for c in W["classes"]:
    f = folder("wme-skills", c["n"], cfold)
    if isinstance(c.get("extra"), dict) and c["extra"].get("n"):
        item("wme-skills", c["extra"]["n"], "feat", feat_system(md(c["extra"].get("md", "")), f"{c['n']} core feature"), None, "icons/svg/aura.svg", f, key=f"core:{c['id']}")
    for n in c["nodes"]:
        if "parts" not in n: continue
        node_item("wme-skills", f"c:{c['id']}:{n['n']}", n["n"], n["parts"], n.get("txt", ""), f"{c['n']} {TIERN[n.get('tier', 1)]}", f, families=CLASS_FAMS.get(c["id"]), cls=c["id"])
    for a in c.get("ach", []):
        desc = md(f"**Goal:** {a.get('goal','')}\n\n**Conditions:** {a.get('cond','')}\n\n**Unlocks:** {a.get('unlock','')}")
        item("wme-skills", a["title"], "feat", feat_system(desc, f"{c['n']} achievement ({TIERN[a.get('tier',1)]})"), None, "icons/svg/upgrade.svg", f, key=f"ach:{c['id']}:{a['title']}")

# shared nodes
sh = folder("wme-skills", "Shared nodes", cfold)
for nm, tr, eff in [("Weapon Training I", "Tier I", "Raise one weapon family from your class list to Proficient."),
                    ("Weapon Training II", "Tier II", "Raise one weapon family to Advanced."),
                    ("Weapon Training III", "Tier III", "Raise one weapon family to Mastery."),
                    ("Attribute Development I", "Tier II", "+1 to one ability score."), ("Attribute Development II", "Tier II", "+1 to one ability score."),
                    ("Attribute Development III", "Tier II", "+1 to one ability score."), ("Attribute Development IV", "Tier III", "+2 to one ability score.")]:
    item("wme-skills", nm, "feat", feat_system(md(eff), f"Shared node ({tr})"), None, "icons/svg/upgrade.svg", sh, key=f"shared:{nm}")

# ---------------- Subclasses ----------------
STIER = ["", "Initiate", "Adept", "Master"]
sfold = folder("wme-skills", "Subclasses", sort=3)
for s in W["subs"]:
    f = folder("wme-skills", s["n"], sfold)
    over = md(f"**{s.get('rarity','')}** · Requires {s.get('req','')}\n\n{s.get('idea','')}\n\n**How to learn:** {s.get('learn','')}\n\n{s.get('intro','')}")
    item("wme-skills", f"{s['n']} (subclass overview)", "feat", feat_system(over, f"Subclass: {s.get('req','')}", "class"), None, "icons/svg/book.svg", f, key=f"sub:{s['id']}")
    for n in s.get("nodes", []):
        if "parts" not in n: continue
        node_item("wme-skills", f"s:{s['id']}:{n['n']}", n["n"], n["parts"], n.get("txt", ""), f"{s['n']} {STIER[min(3, n.get('tier', 1))]}", f, cls=SUBCLS.get(s["id"]))
    for a in s.get("secrets", []):
        desc = md(f"**How:** {a.get('how','')}\n\n**Gives:** {a.get('gives','')}")
        item("wme-skills", a["title"], "feat", feat_system(desc, f"{s['n']} secret ({STIER[min(3, a.get('tier', 1))]})"), None, "icons/svg/mystery-man.svg", f, key=f"sec:{s['id']}:{a['title']}")

# ---------------- Races ----------------
rfold = folder("wme-skills", "Races", sort=4)
for r in W["races"]:
    f = folder("wme-skills", r["n"], rfold)
    for ft in r.get("feats", []):
        typ = ft.get("type", "Passive")
        node_item("wme-skills", f"r:{r['id']}:{ft['n']}", ft["n"], [typ], ft.get("e", ""), f"{r['n']} trait", f, ftype="race")

# ---------------- Goods and loot (the Compendium's DM item catalogue) ----------------
GOODS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "goods.json")))
GOODS += [{"cat": "Adventuring gear", "n": "Backpack", "d": "Carries your gear.", "uses": 0},
          {"cat": "Adventuring gear", "n": "Lantern", "d": "Burns Lantern oil: an hour of light per Use.", "uses": 0}]
GOODS += [{"cat": "Adventuring gear", "n": "Belt pouch", "d": "Container: +1 slot while worn. Getting something out is free.", "uses": 0},
          {"cat": "Adventuring gear", "n": "Satchel", "d": "Container: +2 slots while worn. Getting something out is a Quick Action.", "uses": 0},
          {"cat": "Adventuring gear", "n": "Frame pack", "d": "Container: +6 slots while worn, and −5 ft Speed. Getting something out is a Quick Action. Only one back container counts.", "uses": 0},
          {"cat": "Adventuring gear", "n": "Quiver", "d": "Holds 20 arrows or bolts in 0 slots. Drawing is free.", "uses": 0}]
for _g in GOODS:
    if _g["n"] == "Backpack": _g["d"] = "Container: +4 slots while worn. Getting something out is a Quick Action. Only one back container counts. Dropping it is free."
CONTAINER = {"Backpack": 4, "Belt pouch": 1, "Satchel": 2, "Frame pack": 6, "Quiver": 0}
SLOTS0 = {"Lock picks", "Tumbler picks", "Healer's splint", "Night goggles", "Foam bead", "Rune fragment", "Steel kerchief", "Alchemy pouch", "Cook's pouch"} | set(CONTAINER)
SLOTS2 = {"Bedroll", "Crystal sentry", "Drift umbrella"}
SLOTS3 = {"Cold box"}
GROUP = {"Plants (Key Components)": "Herbs and plants", "Moon blooms": "Herbs and plants", "Deadly look-alikes": "Herbs and plants",
         "Monster parts (Key Components)": "Monster parts", "Minerals and spices (Key Components)": "Minerals and spices",
         "Bulk supplies": "Crafting materials", "Metals, scales and hides": "Crafting materials", "Rough stones": "Gems and stones", "Cut gems": "Gems and stones",
         "Potions and reagents": "Healing and potions", "Field kits": "Healing and potions", "Food": "Food",
         "Devices (Artificer)": "Devices", "Adventuring gear": "General goods", "Lore": "Loot and curios"}
GSORT = ["Healing and potions", "General goods", "Food", "Devices", "Herbs and plants", "Monster parts", "Minerals and spices", "Crafting materials", "Gems and stones", "Loot and curios"]
gfolders = {g: folder("wme-goods", g, sort=i) for i, g in enumerate(GSORT)}
HEAL_RX = re.compile(r"[Hh]eals (\d+)d(\d+)(?: \+ (\d+))?")
NAMED_HEAL = {"Medical supplies": (2, 6, "@skills.med.total + @abilities.con.mod"), "Field kit: Poultice": (2, 6, "@skills.med.total + @abilities.con.mod")}

def heal_act(key, n, d, bonus, temp=False):
    return activity(key, "heal", "Use", "quick",
        consumption={"targets": [{"type": "itemUses", "target": "", "value": "1", "scaling": {"mode": "", "formula": ""}}], "scaling": {"allowed": False, "max": ""}, "spellSlot": True},
        range={"units": "touch", "special": "", "override": False},
        target={"affects": {"count": "1", "type": "creature", "choice": False, "special": ""}, "prompt": True, "override": False},
        healing={"number": n, "denomination": d, "bonus": bonus, "types": ["temphp" if temp else "healing"],
                 "custom": {"enabled": False, "formula": ""}, "scaling": {"mode": "", "number": None, "formula": ""}})

def use_act(key):
    return activity(key, "utility", "Use", "quick",
        consumption={"targets": [{"type": "itemUses", "target": "", "value": "1", "scaling": {"mode": "", "formula": ""}}], "scaling": {"allowed": False, "max": ""}, "spellSlot": True})

def slot_flags(cat, nm, base=None):
    fl = dict(base or {})
    if nm in CONTAINER: fl["containerSlots"] = CONTAINER[nm]
    if nm in SLOTS0 or cat in ("Plants (Key Components)", "Moon blooms", "Deadly look-alikes", "Minerals and spices (Key Components)", "Rough stones", "Cut gems", "Field kits", "Potions and reagents"): fl["slots"] = 0
    elif nm in SLOTS2: fl["slots"] = 2
    elif nm in SLOTS3: fl["slots"] = 3
    return fl or None

pc = 0
for g in GOODS:
    cat, nm, desc = g["cat"], g["n"], g.get("d", "")
    grp = GROUP.get(cat, "Loot and curios")
    key = f"good:{cat}:{nm}"
    uses = g.get("uses")
    body = md(f"*{cat}*\n\n{desc}")
    base = {"description": {"value": body, "chat": ""}, "quantity": 1, "weight": {"value": 0, "units": "lb"},
            "price": {"value": 0, "denomination": "gp"}, "identified": True, "properties": []}
    # pick the icon
    if nm in GEAR: img = GEAR[nm]
    elif cat == "Potions and reagents":
        img = ("icons/consumables/potions/potion-bottle-corked-labeled-red" if HEAL_RX.search(desc) or "Temporary HP" in desc else
               "icons/consumables/potions/potion-jar-corked-labeled-poison-skull-green" if re.search(r"poison|venom|Lethal|Kiss", desc + nm, re.I) else
               "icons/consumables/potions/" + POTION_CYCLE[pc % len(POTION_CYCLE)]); pc += 1
    elif cat == "Moon blooms": img = "icons/commodities/flowers/lotus-pink"
    elif cat in ("Plants (Key Components)", "Deadly look-alikes"):
        img = HERBS[4] if re.search(r"cap|mushroom|fung|morel", nm, re.I) else HERBS[3] if re.search(r"berr", nm, re.I) else HERBS[sum(map(ord, nm)) % 3]
    elif cat == "Monster parts (Key Components)":
        low = nm.lower()
        img = ("icons/skills/wounds/blood-drip-droplet-red" if "blood" in low or "ichor" in low else
               "icons/commodities/claws/claw-bear-brown-grey" if "claw" in low or "talon" in low else
               "icons/commodities/bones/tooth-spiked-brown" if "fang" in low or "tooth" in low else
               "icons/commodities/bones/horn-curved-worn-brown" if "horn" in low else
               "icons/commodities/biological/eye-red-pink" if "eye" in low else
               "icons/commodities/biological/stinger-insect-brown" if "sting" in low or "venom" in low else
               "icons/skills/wounds/anatomy-organ-heart-red" if "heart" in low else
               "icons/commodities/materials/feather-white" if "feather" in low or "plume" in low else
               "icons/commodities/biological/shell-tan" if "scale" in low or "shell" in low or "carapace" in low else
               "icons/commodities/bones/skull-tusked-grey")
    elif cat == "Minerals and spices (Key Components)":
        img = "icons/commodities/materials/bowl-powder-gold" if re.search(r"dust|powder|salt|spice|pepper", nm, re.I) else "icons/commodities/stone/ore-pile-" + ["grey"[0:0] + "teal", "red", "green", "purple", "white"][sum(map(ord, nm)) % 5]
    elif cat == "Metals, scales and hides":
        low = nm.lower()
        img = ("icons/commodities/leather/leather-buckle-steel-tan" if re.search(r"hide|leather|pelt|skin|fur", low) else
               "icons/commodities/biological/shell-tan" if "scale" in low else
               "icons/commodities/metal/ingot-gold" if "gold" in low else "icons/commodities/metal/ingot-stamped-silver" if "silver" in low or "mithril" in low else
               "icons/commodities/metal/ingot-stamped-bronze" if "bronze" in low or "copper" in low or "brass" in low else
               "icons/commodities/metal/ingot-iron" if "iron" in low else "icons/commodities/metal/ingot-steel")
    elif cat == "Rough stones": img = "icons/commodities/gems/" + ROUGH[sum(map(ord, nm)) % len(ROUGH)]
    elif cat == "Cut gems": img = "icons/commodities/gems/" + CUT[sum(map(ord, nm)) % len(CUT)]
    elif cat == "Devices (Artificer)": img = "icons/commodities/tech/cog-steel"
    else: img = "icons/containers/bags/sack-simple-leather-tan"
    img = core(img)
    # the dnd5e document
    hm = HEAL_RX.search(desc)
    if cat in ("Potions and reagents", "Field kits", "Food") or (cat == "Adventuring gear" and uses):
        ctype = "potion" if cat == "Potions and reagents" else "food" if cat == "Food" else "ammo" if re.search(r"Arrows|bolts|stones|cartridges", nm) else "trinket"
        n_uses = uses if uses else 1
        acts = []
        if nm in NAMED_HEAL: acts.append(heal_act(key, *NAMED_HEAL[nm]))
        elif hm: acts.append(heal_act(key, int(hm.group(1)), int(hm.group(2)), hm.group(3) or ""))
        elif "Temporary HP" in desc: acts.append(heal_act(key, 4, 6, "4", temp=True))
        elif ctype != "ammo": acts.append(use_act(key))
        sysd = dict(base, type={"value": ctype, "subtype": ""}, uses={"max": str(n_uses), "spent": 0, "recovery": [], "autoDestroy": ctype != "ammo"},
                    activities={a["_id"]: a for a in acts}, rarity="", attunement="", equipped=False, container=None, magicalBonus=None)
        item("wme-goods", nm, "consumable", sysd, slot_flags(cat, nm), img, gfolders[grp], key=key)
    elif cat in ("Devices (Artificer)", "Adventuring gear"):
        item("wme-goods", nm, "equipment", dict(base, type={"value": "trinket", "baseItem": ""}, equipped=False, armor={"value": None, "dex": None, "magicalBonus": None}),
             slot_flags(cat, nm, {"durability": {"value": 3, "max": 3}} if cat == "Devices (Artificer)" else None), img, gfolders[grp], key=key)
    else:
        ltype = "gem" if cat == "Cut gems" else "resource" if cat == "Bulk supplies" else "treasure" if cat == "Lore" else "material"
        item("wme-goods", nm, "loot", dict(base, type={"value": ltype, "subtype": ""}), slot_flags(cat, nm), img, gfolders[grp], key=key)

# ---------------- Relics: the three Dragon Gate keys and a blank relic sheet ----------------
RD = os.path.join(os.path.dirname(os.path.abspath(__file__)), "relics")
rtxt = lambda f: open(os.path.join(RD, f)).read()
relf = folder("wme-items", "Relics", sort=-1)
RELIC_RULES = ("**Relic rules (WME):** bonded to one bearer; anyone else takes −2 Accuracy with it. It doesn't count against the trait cap. "
               "A smith can't repair it: it regains 1 Durability per kill. Growth: killing blows +1, a boss +3.")
SLEEP = ("**Durability:** it can't be destroyed. At 0 it goes to sleep: it shrinks back into its raw object and loses its traits, signature and stage abilities "
         "until it wakes (growth is kept). Use the WME box below to track Durability.")
EYE_PLAYER = """*Relic · bearer: Naziron*

A bent staff of dark, warm wood that looks like it was cut too young. It was a disc in the labyrinth until you touched it. Sometimes you think you hear it ticking.

Works as a quarterstaff (Average d6 · B, Defensive, Low Lethality) and as a Resonance catalyst. Durability 4.

**Signature, Foresight:** once per fight, when initiative is rolled, point at one enemy: the DM tells you what it means to do on its first turn.

**Conductive:** +1 Accuracy on the first Resonance ability through it each turn.

**Flaw, Unstable Heart:** any natural 1 through it gives +1 Exertion and a backfire, even if you paid to be safe.

**Flaw, Slow Hand:** the first Resonance ability you cast through it each fight costs +1 Exertion.

*It's changing. The more you use it, the more it becomes. The DM tracks how.*"""
HEART_PLAYER = """A fist-sized stone, warm as a body. Hold it still and you feel it beat, once, slow.

*Relic, raw and unbonded.* Hold it through a flash and pass the check (INT or END, DC 12) to bond it; it reshapes into a weapon you already fight with."""
MOUTH_PLAYER = """A bronze fang longer than a forearm, still sharp. It smells of old coin, and animals won't come near it.

*Relic, raw and unbonded.* Hold it through a flash and pass the check (INT or END, DC 12) to bond it; it reshapes into a weapon you already fight with."""
qs = next(d for d in PACKS["wme-items"] if d.get("name") == "Quarterstaff" and d.get("type") == "weapon")
eye = json.loads(json.dumps(qs))
eye_sys = eye["system"]
eye_sys["description"]["value"] = md("*Relic · the Eye of the Dragon Gate · bearer: Naziron*\n\n"
    "**Signature, Foresight:** once per fight, when initiative is rolled, point at one enemy: the DM tells you what it means to do on its first turn. Stage II: twice per fight. Stage III: also ask \"where will it go?\"\n\n"
    + rtxt("eye.md") + "\n\n" + SLEEP + "\n\n" + RELIC_RULES + "\n\n" + rtxt("flashes.md"))
eye_sys["equipped"] = False
# Player view: dnd5e shows players the "unidentified" description while the item is unidentified; the GM sees everything.
eye_sys["identified"] = False
eye_sys["unidentified"] = {"name": "The Waiting Hour", "description": md(EYE_PLAYER + "\n\n" + SLEEP + "\n\n" + RELIC_RULES)}
fore = activity("relic:eye:foresight", "utility", "Foresight", "special")
eye_sys["activities"][fore["_id"]] = fore
eflags = dict(eye.get("flags", {}).get(MOD, {}))
eflags.update({"durability": {"value": 4, "max": 4}, "focus": "Resonance", "unstableFlaw": True,
               "relic": {"key": "eye", "stage": 0, "growth": {"arcane": 0, "martial": 0}, "bearer": "Naziron"}})
item("wme-items", "The Waiting Hour", "weapon", eye_sys, eflags, core("icons/weapons/staves/staff-simple-knotted"), relf, sort=1, key="relic:eye")

def raw_key(name, keyname, img, txt, sort, pname, ptxt):
    body = md(f"*Relic · the {keyname} of the Dragon Gate · raw, unbonded*\n\n"
              "It does nothing while carried. To bond it, the bearer holds it through one flash and passes the check (INT or END, DC 12); "
              "then it reshapes into a weapon that bearer already fights with. Make that weapon by dragging the matching WME weapon onto the bearer, "
              "renaming it, and pasting this description in.\n\n" + txt + "\n\n" + SLEEP + "\n\n" + RELIC_RULES + "\n\n" + rtxt("together.md"))
    item("wme-items", name, "loot", {"description": {"value": body, "chat": ""}, "quantity": 1, "weight": {"value": 1, "units": "lb"},
         "price": {"value": 0, "denomination": "gp"}, "identified": False, "unidentified": {"name": pname, "description": md(ptxt)},
         "properties": [], "type": {"value": "treasure", "subtype": ""}},
         {"relic": {"key": keyname.lower(), "stage": 0, "growth": {}, "bearer": ""}}, core(img), relf, sort=sort, key=f"relic:{keyname}")

raw_key("The Ember Hour (warm stone)", "Heart", "icons/commodities/gems/pearl-fire-swirl", rtxt("heart.md"), 2, "Warm stone", HEART_PLAYER)
raw_key("The Devouring Hour (bronze fang)", "Mouth", "icons/creatures/abilities/fang-tooth-blood-red", rtxt("mouth.md"), 3, "Bronze fang", MOUTH_PLAYER)

BLANK = """*Relic sheet: copy this item, rename it, and fill it in.*

**Name:** · **Form:** (weapon type, hands, damage) · **Bearer:**

**Origin:** where it came from, and what it wants.

**Dormant form:** Flawed (0 slots). Trait: … · Flaw: … · Flaw: …

**Signature (always on):** … Stage II: … Stage III: …

**Growth paths** (each keeps its own Growth count; at each stage the bearer picks from the path fed most)

| Path | Grows when |
| --- | --- |
| … | killing blow +1, boss +3, or … |
| … | … |

**Stages**

| Stage | Growth | Choose one | What it costs |
| --- | --- | --- | --- |
| I | 3 | … **or** … | … |
| II | 6 | … **or** … | … |
| III | 10 | … **or** … | … |
| IV: Awakened | a boss killing blow after III | it speaks; 3 Echo slots and a final ability built from what it fed on | … |

**Why it's dangerous:** hunger, backfires that grow, a price at each stage.

**Combat drawback:** …

**Narrative drawback:** …

**Echo:** what it leaves on the world around it.

*Player view: the players only see the item's* Unidentified Description *while the item is unidentified (wand icon off). Put what the bearer knows there; keep this full sheet for yourself.*

"""
item("wme-items", "Relic sheet (blank)", "equipment", {"description": {"value": md(BLANK + SLEEP + "\n\n" + RELIC_RULES), "chat": ""}, "quantity": 1,
     "weight": {"value": 0, "units": "lb"}, "price": {"value": 0, "denomination": "gp"}, "identified": True, "properties": [], "equipped": False,
     "type": {"value": "trinket", "baseItem": ""}, "armor": {"value": None, "dex": None, "magicalBonus": None}},
     {"durability": {"value": 3, "max": 3}, "relic": {"key": "", "stage": 0, "growth": {}, "bearer": ""}}, core("icons/sundries/scrolls/scroll-bound-sealed-black-orange"), relf, sort=4, key="relic:blank")

# ---------------- Armour and a class item ----------------
arf = folder("wme-items", "Armour")
for nm, t, a, strq in [("Light armour", "light", 1, 0), ("Medium armour", "medium", 2, 10), ("Heavy armour", "heavy", 3, 12), ("Full plate", "heavy", 4, 14)]:
    item("wme-items", nm, "equipment", {"description": {"value": md(f"**Armour {a}** (reduces damage). STR {strq or '—'}.")},
         "type": {"value": t, "baseItem": ""}, "armor": {"value": 10, "dex": None, "magicalBonus": None}, "strength": strq or None,
         "quantity": 1, "equipped": False, "properties": ["stealthDisadvantage"] if a == 4 else []},
         {"armour": a, "durability": {"value": 4 if a >= 3 else 3, "max": 4 if a >= 3 else 3}}, "icons/svg/shield.svg", arf, key=f"armour:{nm}")
item("wme-items", "WME Adventurer (class)", "class", {"description": {"value": md("Give every character this class at **level 1** and keep it there. It keeps the dnd5e proficiency bonus at **+2**, which is WME's flat proficiency. Track the real WME classes with the skill feats.")},
     "identifier": "wme-adventurer", "levels": 1, "hd": {"denomination": "d10", "spent": 0, "additional": ""}, "advancement": {}}, None, "icons/svg/mystery-man.svg", None, key="class:adventurer")

# ---------------- Rules journal ----------------
groups = {}
for ch in W["chapters"]:
    g, _, t = ch["title"].partition(": ")
    groups.setdefault(g if t else "Rules", []).append((t or g, ch["body"]))
for gi, (g, chs) in enumerate(groups.items()):
    jid = did("journal", g)
    pages = []
    for pi, (t, body) in enumerate(chs):
        pid = did("page", g, t)
        pages.append({"_id": pid, "_key": f"!journal.pages!{jid}.{pid}", "name": t, "type": "text", "sort": pi * 100,
                      "title": {"show": True, "level": 1}, "text": {"format": 1, "content": md(body)}, "flags": {}, "ownership": {"default": -1}})
    add("wme-rules-journal", {"_id": jid, "_key": f"!journal!{jid}", "name": g, "pages": pages, "folder": None, "sort": gi * 100,
                              "flags": {}, "ownership": {"default": 0}})

for pack, docs in PACKS.items():
    d = os.path.join(OUT, pack); os.makedirs(d, exist_ok=True)
    for doc in docs:
        json.dump(doc, open(os.path.join(d, f"{doc['_id']}.json"), "w"), ensure_ascii=False, indent=1)
    kinds = {}
    for doc in docs: kinds[doc.get("type", "journal")] = kinds.get(doc.get("type", "journal"), 0) + 1
    print(pack, len(docs), kinds)
print("skill icons: matched", ICON_HITS[0], "default", ICON_HITS[1], "files", len(os.listdir(ICON_DIR)))
