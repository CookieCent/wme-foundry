#!/usr/bin/env python3
"""Build the WME Enemies actor pack, using dnd5e's own SRD 5.2 monsters as the base for each actor.

Usage: build_enemies.py <dnd5e actors24 json dir> <out_dir>
Stats are the level-4 numbers from the session prep (4 players; the 5-player HP is in each biography).
"""
import copy, glob, hashlib, json, os, shutil, sys
import markdown

SRC, OUT = sys.argv[1], sys.argv[2]
MOD = "wme-rules"
PACK = "wme-enemies"
here = os.path.dirname(os.path.abspath(__file__))
CORE = set(json.load(open(os.path.join(here, "core_icons.json"))))

def did(*parts):
    h = hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()
    alpha = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    n = int(h, 16); s = ""
    while len(s) < 16: s += alpha[n % 62]; n //= 62
    return s

def md(t): return markdown.markdown(t or "", extensions=["tables"])
def core(p):
    p = p if p.endswith(".webp") else p + ".webp"
    assert p in CORE, p
    return p

BASE = {}
for f in glob.glob(os.path.join(SRC, "*.json")):
    j = json.load(open(f))
    if j.get("type") == "npc": BASE[j["name"]] = j
WEAPON_T = next(i for i in BASE["Lion"]["items"] if i["type"] == "weapon")

out = os.path.join(OUT, PACK)
shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
def write(doc): json.dump(doc, open(os.path.join(out, doc["_id"] + ".json"), "w"), indent=1)

def folder(name, sort):
    fid = did("efolder", name)
    write({"_id": fid, "_key": f"!folders!{fid}", "name": name, "type": "Actor", "folder": None, "sorting": "m", "sort": sort,
           "color": None, "flags": {}, "description": ""})
    return fid

def weapon(aid, name, acc, num, die, bonus, dtype, img, reach=None, rng=None, extra=""):
    w = copy.deepcopy(WEAPON_T)
    iid = did("eweapon", aid, name)
    w.update({"_id": iid, "_key": f"!actors.items!{aid}.{iid}", "name": name, "img": core(img), "folder": None, "sort": 0, "flags": {}})
    w["_stats"] = {"compendiumSource": None, "duplicateSource": None}
    s = w["system"]
    s["identifier"] = name.lower().replace(" ", "-")
    s["source"] = {"revision": 1, "rules": "2024", "book": "WME 1.5"}
    s["description"]["value"] = md(f"**{name}:** +{acc} vs Evasion. {num}d{die}+{bonus} {dtype}." + (f" {extra}" if extra else "")
                                   + " Armour comes off the damage automatically.")
    s["damage"]["base"].update({"number": num, "denomination": die, "types": [dtype], "bonus": str(bonus)})
    s["range"] = {"value": rng, "long": None, "reach": reach, "units": "ft"}
    s["equipped"] = True
    act = next(iter(s["activities"].values()))
    aid2 = did("eact", aid, name)
    act["_id"] = aid2
    act["attack"] = {"ability": "none", "bonus": str(acc), "critical": {"threshold": None}, "flat": True,
                     "type": {"value": "ranged" if rng else "melee", "classification": "weapon"}}
    s["activities"] = {aid2: act}
    return w

def feat(aid, name, text, img="icons/svg/book.svg", act="special"):
    iid = did("efeat", aid, name)
    return {"_id": iid, "_key": f"!actors.items!{aid}.{iid}", "name": name, "type": "feat", "img": img if img.startswith("icons/svg") else core(img),
            "system": {"description": {"value": md(text), "chat": ""}, "type": {"value": "monster", "subtype": ""},
                       "activation": {"type": act}, "activities": {}, "source": {"book": "WME 1.5", "rules": "2024"},
                       "requirements": ""},
            "effects": [], "folder": None, "sort": 0, "flags": {}, "ownership": {"default": 0},
            "_stats": {"compendiumSource": None, "duplicateSource": None}}

def enemy(name, base, img, fold, sort, hp, hp5, ev, arm, speed, attacks, feats, bio, size=None, fly=0, run="", climb=0, swim=0):
    b = copy.deepcopy(BASE[base])
    aid = did("enemy", name)
    s = b["system"]
    s["attributes"]["hp"].update({"value": hp, "max": hp, "formula": "", "temp": None, "tempmax": None})
    s["attributes"]["ac"] = {"flat": ev, "calc": "flat", "formula": ""}
    mv = s["attributes"]["movement"]
    mv.update({"walk": speed, "fly": fly, "climb": climb, "swim": swim, "burrow": 0, "units": "ft"})
    if size: s["traits"]["size"] = size
    s.setdefault("source", {})
    s["source"] = {"book": "WME 1.5", "rules": "2024", "revision": 1, "custom": "", "license": ""}
    s["details"]["biography"] = {"value": md(
        f"**HP {hp}** (5 players: {hp5}) · **Evasion {ev}** · **Armour {arm}** · **Speed {speed}**" + (f" (fly {fly})" if fly else "") + (f" (climb {climb})" if climb else "") + (f" (swim {swim})" if swim else "")
        + "\n\n" + bio + (("\n\n**How to run it:** " + run) if run else "")), "public": ""}
    items = [weapon(aid, *a) for a in attacks]
    items += [feat(aid, *f) for f in feats]
    b.update({"_id": aid, "_key": f"!actors!{aid}", "name": name, "img": core(img), "folder": fold, "sort": sort, "items": items,
              "effects": [], "ownership": {"default": 0}, "flags": {MOD: {"armour": arm, "enemy": True}}})
    b["_stats"] = {"compendiumSource": None, "duplicateSource": None}
    t = b["prototypeToken"]
    t.update({"name": name, "actorLink": False, "disposition": -1, "displayBars": 20, "displayName": 20,
              "bar1": {"attribute": "attributes.hp"}})
    t["texture"] = dict(t.get("texture") or {}, src=core(img))
    sz = {"tiny": 0.5, "sm": 1, "med": 1, "lg": 2, "huge": 3, "grg": 4}.get(s["traits"].get("size", "med"), 1)
    t["width"] = t["height"] = sz
    write(b)

arena = folder("Arena: the gauntlet", 1)
lab = folder("Labyrinth", 2)
S = lambda dex: f"[[/save dex {dex}]]"

# ---- Arena, bout 1
enemy("Sand Lion", "Lion", "icons/creatures/abilities/lion-roar-yellow", arena, 1, 40, 50, 12, 1, 40,
      [("Claws", 6, 1, 8, 3, "slashing", "icons/creatures/abilities/lion-roar-yellow")],
      [("Pounce", "If it moves at least 20 ft straight at a target and hits, the target is knocked Prone: [[/save str 13]]."),
       ("Hesitates at Caranthir", "The first time it would attack Caranthir, it stops and stares, as if it knows a hunter. It picks someone else.")],
      "Bout 1, the Beasts. Comes out with four jackals.",
      run="Fast: two or three rounds, then the beasts flee or fall. At the end of round 2 the beast gate opens for two more jackals, unless someone chained it shut (Athletics DC 13, Full Action).")
enemy("Jackal", "Jackal", "icons/creatures/mammals/wolf-shadow-black", arena, 2, 12, 15, 12, 0, 40,
      [("Bite", 4, 1, 6, 1, "piercing", "icons/creatures/mammals/wolf-shadow-black")],
      [("Pack", "+1 Accuracy while another jackal is next to the target.")],
      "Bout 1. Four of them, plus two more if the beast gate opens at the end of round 2. Drag the token in several times.",
      run="They go for whoever is alone. They flee when half the pack is down.")

# ---- Arena, bout 2: the Brass Wolves
enemy("Dagna Hollis, Brass Wolves captain", "Gladiator", "icons/environment/people/charge", arena, 3, 38, 48, 14, 2, 30,
      [("Sword and buckler", 6, 1, 8, 3, "slashing", "icons/equipment/shield/buckler-iron-cross-gray")],
      [("Taunt (short turn)", "One PC is Shaken 1 unless they attack her on their next turn.", "icons/svg/book.svg", "bonus"),
       ("Yield", "The Brass Wolves yield at half strength if the party fights well. Dagna remembers it.")],
      "Bout 2. Captain of the gladiators who want adventurers humbled. She says so on the sand, loudly. Fights fair and talks the whole time. She trained under a master Valdricht knows, and her style gives it away.",
      run="Taunt the strongest PC, keep the shield-bearer next to her. Derren is in the stands taking bets against the party (Perception DC 14).")
enemy("Brass Wolf net-fighter", "Guard", "icons/environment/people/spearfighter", arena, 4, 26, 32, 13, 1, 30,
      [("Trident", 5, 1, 6, 2, "piercing", "icons/weapons/polearms/trident-curved-steel", 10)],
      [("Net", f"Throw at a target within 15 ft: Restrained, {S(13)}. A Quick Action cuts free.", "icons/magic/control/debuff-chains-ropes-net-white", "action")],
      "Bout 2. Reach 10.", run="Net the fastest PC first, then poke from reach.")
enemy("Brass Wolf shield-bearer", "Warrior Infantry", "icons/environment/people/infantry-armored", arena, 5, 30, 38, 12, 3, 25,
      [("Mace", 5, 1, 6, 2, "bludgeoning", "icons/weapons/maces/flail-studded-grey")],
      [("Shield wall", "The ally next to it gets +2 Evasion.", "icons/equipment/shield/heater-steel-sword-yellow-black")],
      "Bout 2.", run="Stays next to Dagna. Kill it or the fight drags.")
enemy("Brass Wolf wall archer", "Scout", "icons/environment/people/infantry", arena, 6, 22, 28, 13, 1, 30,
      [("Bow", 5, 1, 8, 2, "piercing", "icons/environment/people/infantry", None, 80)],
      [("On the wall", "Half cover while on the wall. Shove her off (Athletics DC 13) and she's out of the bout.")],
      "Bout 2. Starts on the arena wall.", run="Shoots whoever the net-fighter caught.")

# ---- Arena, bout 3: Kael Draven
enemy("Kael Draven, Champion of the Arena", "Gladiator", "icons/creatures/magical/humanoid-silhouette-dashing-blue", arena, 7, 120, 150, 14, 2, 35,
      [("Trident (phase 1)", 7, 1, 8, 3, "piercing", "icons/weapons/polearms/trident-ornate-red", 10),
       ("Twin blades (phase 2+, two attacks)", 7, 1, 6, 3, "slashing", "icons/skills/melee/hand-grip-sword-red")],
      [("Two turns a round", "Kael takes two turns each round. **Lines at 80 and 40** (5 players: 100 and 50). Phase guard: one hit can't cross two lines, and crossing a line costs him his next short turn."),
       ("Net (phase 1, short turn)", f"Restrained, {S(13)}. A Quick Action cuts free.", "icons/magic/control/debuff-chains-ropes-net-red-orange", "bonus"),
       ("Phase 1: The Show", "While he stands on the central dais he has +2 Evasion, and every hit he lands costs the party 1 favour. **Solve:** Shove him off, tip the brazier onto the dais (burning ground), or reach favour 6 and the crowd boos him down."),
       ("Phase 2: Blood on the Sand", f"He drops the net and draws two blades. At the end of each round a spiked chain sweeps one marked line across the sand: {S(13)}, or [[/damage 2d6 bludgeoning]] and Prone. He baits people into it. **Solve:** jam the winch (Full Action, Athletics DC 13) or Shove him into the line."),
       ("Phase 3: Thumbs Down (finisher)", "Telegraphed. At the end of his turn he points his blade at one PC and the crowd roars. At the start of his next turn: [[/damage 3d8+3 piercing]] (max 18) and Bleeding 2. **Stop it:** Stagger him, or favour 8+ (the crowd falls silent and he hesitates).", "icons/skills/melee/hand-grip-sword-orange"),
       ("Yield", "At 10 HP he drops his blades. Sparing him: +2 favour and a friend who helps find Rovan. Killing him is legal in the champion bout, but the gladiators never forgive it.")],
      "Bout 3, the champion bout. The arena's darling, a showman with trident and net who turns to twin blades when it gets real. He owes Rovan a rematch, and he's afraid Rovan is dead.",
      run="Play to the crowd. Say every telegraph out loud. Change tactics when a line breaks and describe it. If you're running late, he yields early.")

# ---- Labyrinth
enemy("Echo of an explorer", "Ghost", "icons/creatures/magical/spirit-undead-ghost-tan-teal", lab, 1, 18, 22, 13, 0, 30,
      [("Old blade", 5, 1, 6, 2, "slashing", "icons/skills/melee/hand-grip-sword-orange")],
      [("Out of step", "The first hit on it each round misses, unless the attacker moved this turn."),
       ("Talk", "They think it's centuries ago. They can be talked to. One wears steppe furs and a burn-scarred tribal token (Caranthir).")],
      "L3, the Still Garden. Three of them. Afterimages of people who waited too long, repeating their last hours.",
      run="Talk first. They only fight if someone breaks their loop.")
enemy("Hour-Warden", "Animated Armor", "icons/creatures/magical/construct-iron-stomping-yellow", lab, 2, 40, 50, 11, 3, 25,
      [("Bronze maul", 6, 1, 10, 3, "bludgeoning", "icons/weapons/maces/flail-spiked-grey")],
      [("Ticks", "No turn on odd rounds, two turns on even rounds. Tell the players.", "icons/magic/time/clock-analog-gray")],
      "L6. Two of them, with an age-moth swarm.", run="Say \"tick\" on odd rounds and \"tock\" on even ones. Let the players use the gap.")
enemy("Age-moth swarm", "Swarm of Insects", "icons/creatures/invertebrates/wasp-swarm-attack", lab, 3, 20, 25, 13, 0, 0,
      [("Touch", 5, 1, 4, 0, "necrotic", "icons/creatures/invertebrates/wasp-swarm-attack", None, None,
        "The target's weapon or armour loses 1 Durability.")],
      [("Scatter", "Fire or a strong wind (Shove-sized) scatters it for a round.")],
      "L6.", fly=30, run="Goes for the best-looking weapon.")
enemy("The Stopped Knight, keeper of the crypt", "Knight", "icons/equipment/chest/breastplate-helmet-metal", lab, 4, 150, 190, 12, 3, 25,
      [("Greatsword", 7, 1, 10, 3, "slashing", "icons/skills/melee/hand-grip-sword-red")],
      [("Two turns a round", "**Lines at 100 and 50** (5 players: 127 and 63). Phase guard: one hit can't cross two lines, and crossing a line costs it its next short turn. Armour 3 (force halves it)."),
       ("Phase 1: The Frozen Swing", f"At the end of round 1 its old swing finishes: a 30-ft line toward the door, [[/damage 3d6 slashing]], {S(13)} halves. *Gimmick:* three hourglasses on pillars. The first time it would cross a line while one stands, that hourglass empties and it goes back to the top of the phase. **Solve:** smash them (Evasion 10, 10 HP each) or topple one (Athletics DC 13). The players can see the sand moving.", "icons/magic/time/hourglass-tilted-gray"),
       ("Phase 2: Slow and Quick", "The room splits. Slow half: half speed, −1 Accuracy. Quick half: +10 speed, each Exertion spend costs 1 more. It fights from whichever half hurts the party. Short turn: Rewind one PC to where they started their last turn; they are Shaken 1.", "icons/magic/time/clock-spinning-gold-pink", "bonus"),
       ("Phase 3: The Hour Strikes (finisher)", "Telegraphed: a bell tolls, and it strikes after two of the Knight's turns. Everyone within 15 ft takes [[/damage 3d8+3 force]] (max 18) and gains 1 Fatigue (they age). **Stop it:** Stagger it, or ring the bell early (a Quick Action at the rope makes it strike harmlessly). Naziron can spend 2 Resonance to delay the strike one round.", "icons/magic/time/hourglass-tilted-glowing-gold"),
       ("Escape", "It never leaves the crypt. If they run, the doors close behind them.")],
      "L8, the crypt where Naziron's disc lay. An armoured warden frozen mid-swing for centuries. The party's arrival starts its time again.",
      run="Point the frozen swing at the door before they notice. Phase changes are the show: describe them, then change tactics.")

# ---- Sewer (playbook sections 8 and 9)
sew = folder("Sewer", 3)
enemy("Rat swarm", "Swarm of Rats", "icons/creatures/mammals/rodent-rat-green", sew, 1, 30, 38, 11, 0, 30,
      [("Bites", 5, 1, 6, 2, "piercing", "icons/creatures/mammals/rodent-rat-green", None, None, "Hits everyone in its square.")],
      [("Swarm", "Fills a 10 ft square. Area damage hurts it double.")],
      "Two of them. Fight 1, a warm-up you can skip.", climb=20, size="lg", run="Pour into the narrowest tunnel and make the party bunch up.")
enemy("Smuggler", "Bandit", "icons/equipment/back/cloak-hooded-blue", sew, 2, 20, 25, 12, 1, 30,
      [("Cudgel", 5, 1, 6, 2, "bludgeoning", "icons/weapons/clubs/club-banded-brown"),
       ("Crossbow", 5, 1, 8, 2, "piercing", "icons/weapons/crossbows/crossbow-loaded-black", None, 60)],
      [],
      "The Tollroom, sewer area 6. Three of them with Hessa.", run="Crossbows first, cudgels when it's close. They follow Hessa: if she runs, they run.")
enemy("Hessa Quay, smuggler sergeant", "Bandit Captain", "icons/equipment/head/hood-cloth-teal-gold", sew, 3, 42, 52, 13, 2, 30,
      [("Hook-sword", 6, 1, 8, 3, "slashing", "icons/skills/melee/strike-blade-hooked-orange-blue")],
      [("Trip (short turn)", "Prone: [[/save dex 13]].", "icons/svg/book.svg", "bonus"),
       ("Hessa's terms", "She lets them pass for 20 SC, or for a promise that Rovan won't tell the city about the smugglers' tax-dodging. Persuasion DC 13 brings it to 10 SC. She knows Derren's name but not where he is."),
       ("Runs", "If her people are losing, she runs for the Cart Ramp.")],
      "The Tollroom, sewer area 6. Talk first.", run="Fights like a real duellist. Trip, then hit the one on the ground.")

enemy("The Rat King", "Giant Rat", "icons/creatures/mammals/rodent-rat-green", sew, 4, 130, 165, 12, 1, 35,
      [("Bites", 7, 1, 8, 3, "piercing", "icons/creatures/mammals/rodent-rat-green")],
      [("Two turns a round", "**Lines at 87 and 43** (5 players: 110 and 55). Phase guard: one hit can't cross two lines, and crossing a line costs it its next short turn. DC 13."),
       ("Phase 1: The Court", "Short turn: two **rat runts** squeeze out of the walls (at most 6 at once). *Gimmick:* while 3 or more runts are alive it takes **half damage**: the swarm shields it. **Solve:** kill the runts, or set its bedding on fire (Quick Action with a flame; the straw burns: [[/damage 2d6 fire]] to it and the runts). **Payoff:** it loses its next short turn and squeals; the runts scatter.", "icons/creatures/mammals/rodent-rat-green", "bonus"),
       ("Phase 2: Tails Tear", "Three rats rip free and run. Speed 45. *Gimmick:* it dives into one of **three holes** in the walls and bites out of another (d8+3), then it's back in the walls; it can only be hit at a hole. **Solve:** block holes (Full Action with rubble, a shield or fire) or ready an attack at a hole. Two holes blocked and it has to come out."),
       ("Phase 3: Swarm Over (finisher)", "Two bites each turn. Telegraphed: at the end of its turn it fixes on the PC with the **fewest allies next to them**. At the start of its next turn it piles on: [[/damage 3d8+3 piercing]] (max 18), Prone and Bleeding 2. **Stop it:** Stagger it, or drive it back with fire or bright light (Intimidation DC 13 with a flame in hand)."),
       ("Escape", "It won't cross the running channel. Anyone who jumps into the water is safe from it."),
       ("Loot", "Rat King hide (1 material), Rat King fang (2 materials), 10 silver from the maintenance crew. The nest: 5–15 silver, scraps of stolen goods, and one small item (s: Rovan's left boot, 3 SC hidden in the heel).")],
      "Sewer area 12, the Nest. A knot of a dozen huge rats whose tails have grown together, as big as a pony, eyes shining in lamplight. Wears a crown of keys, rings and buttons. Optional: it stays in the Nest unless the Nest is raided.",
      climb=20, size="lg", run="Fill the walls with squeaking first. Change tactics at each line and describe it.")
enemy("Rat runt", "Rat", "icons/creatures/mammals/rodent-rat-green", sew, 5, 1, 1, 11, 0, 30,
      [("Bite", 5, 1, 4, 1, "piercing", "icons/creatures/mammals/rodent-rat-green")],
      [("One hit", "Any hit kills it.")],
      "Comes out of the walls with the Rat King, two per short turn, at most 6 at once. Shields the King while 3+ are alive.", size="tiny")

enemy("The Slime King", "Black Pudding", "icons/creatures/slimes/slime-giant-face-eyes", sew, 6, 150, 190, 8, 0, 15,
      [("Lash", 7, 1, 8, 3, "bludgeoning", "icons/creatures/slimes/slime-movement-dripping-pseudopods-green", 15),
       ("Lash (phase 3, twice)", 7, 1, 8, 4, "bludgeoning", "icons/creatures/slimes/slime-movement-dripping-pseudopods-green", 15)],
      [("Two turns a round", "**Lines at 100 and 50** (5 players: 127 and 63). Phase guard: one hit can't cross two lines, and crossing a line costs it its next short turn. DC 13. **Fire does double damage.** Lightning heals it while the regulator still leaks."),
       ("Engulf (phase 1, short turn)", "One creature standing in the water: [[/damage 1d6+3 acid]] and Restrained (Athletics DC 13 to break out; an ally can help).", "icons/magic/acid/dissolve-pool-bubbles", "bonus"),
       ("Phase 1: Still Water", "*Gimmick:* while it touches the water it **heals 8 a round** and can't be seen until it attacks. **Solve:** drain the cistern (the Sluice Hall's third wheel; if they turned it earlier, this phase starts solved), or lure it onto the dry ledge. It goes for warmth: a torch, or Rovan. **Payoff:** it loses 15 HP (19 for 5 players) and its next short turn."),
       ("Phase 2: Divide", "It splits into **three Slime blobs**, each with a third of its current HP (drag in 3 blobs and set their HP). Each blob: Lash d6+3. *Gimmick:* at the end of each round, blobs next to each other merge and heal 10. **Solve:** keep them apart (Shove, fire between them, or a blob dragged into the dry channel). Fire stops a blob rejoining. When two blobs are dead, the last becomes phase 3."),
       ("Phase 3: Swallow (finisher)", "It rises as a wave. Telegraphed: it leans over the PC **nearest Rovan** at the end of its turn; at the start of its next it falls on them: [[/damage 3d8+3 bludgeoning]] (max 18), Restrained and Suffocating. **Stop it:** Stagger or Daze it, or burn it (any 10 fire damage in one hit makes it recoil)."),
       ("Escape", "Slow on dry stone (Speed 15). The party can carry Rovan out if they leave the water."),
       ("Loot", "Concentrated slime residue (1–2 materials), 10 silver from the crew, the section reopened. Rovan's blade, floating inside it, is his to take back (s: if he dies, it goes to whoever carries his body out).")],
      "Sewer area 13, the Drowned Cistern. A cistern full of slime that has learned to be one thing. Clear as the water until it moves. Floating inside it, slowly turning: Rovan's own blade.",
      swim=30, size="huge", run="The main sewer boss: it's between them and Rovan. Let them see the blade turning in the water before it moves.")
enemy("Slime blob", "Ochre Jelly", "icons/creatures/slimes/slime-movement-dripping-pseudopods-green", sew, 7, 50, 63, 8, 0, 15,
      [("Lash", 7, 1, 6, 3, "bludgeoning", "icons/creatures/slimes/slime-movement-dripping-pseudopods-green", 10)],
      [("Merge", "At the end of each round, blobs next to each other merge and heal 10. Fire stops a blob rejoining. **Fire does double damage.**")],
      "The Slime King's phase 2. Drag in three and set each one's HP to a third of the King's current HP.", size="med")

print("ok", len(os.listdir(out)))
