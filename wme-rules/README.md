# Where Maps End: Rules for D&D 5e

Foundry VTT v13 module for the **dnd5e** system (5.x; tested target 5.1.0 on core 13.346). It runs Where Maps End on top of the dnd5e sheets, dice and chat cards, so other dnd5e modules (Dice So Nice, Midi-free automation helpers, token HUDs and so on) keep working.

**Manifest:** `https://raw.githubusercontent.com/CookieCent/wme-foundry/main/wme-rules/module.json`

## What it does
- Relabels WIS → Endurance and CHA → Luck; AC → Evasion; Exhaustion → Fatigue. Trims skills to WME's 13.
- **Evasion** = 10 + DEX + shield (new AC calc "WME Evasion").
- **Armour** comes from equipped armour and cuts incoming damage when you apply it from a chat card (minimum 1; force halves Armour; techniques can pierce).
- **Exertion** (primary resource) with the max set by CON minus Fatigue, recovery by END at turn start, overflow → Fatigue. Boost button.
- **Resonance / Radiance** pools (secondary/tertiary resources). Spells ask about overchannel and Unstable, and backfire on a natural 1.
- Levelled conditions (Shaken, Exposed, Winded, Bleeding, Burning…) with icons, turn-end decay, and build-up meters.
- **Techniques carry weapon damage**: drag a technique onto a sheet and use it. It picks your equipped weapon of the right family, spends the Exertion, rolls that weapon's attack, and on a hit rolls the weapon's damage plus any extra dice and Armour pierce.
- Natural 1 on a weapon or focus gives a Durability button.
- **Speed** = 25 ft + END bonus (12–15: +5, 16+: +10), less Fatigue and encumbrance. Slowed/Chilled halve it; Immobilised, Frozen, Restrained, Grappled and the like set it to 0. Shown on the WME panel with a +/− bonus.
- **Fighter Flow**: a Flow tile (0–3). Changing Style (Assault, Defence, Mobility, Control) gives +1 Flow, Read the Opponent gives 1, Bind gives 1 on a hit. Flow-cost techniques (Measured Cut, Decisive Blow, Sever, One Cut) spend it first. Weapon attacks crit on (20 − Flow)–20. Flow State starts combat at 2; Flow is lost when combat ends.
- **Effect DCs**: class nodes and spells use 8 + the class's key ability + 2 (Wizard and Priest: INT; Fighter: the higher of STR and DEX). A weapon technique with a save (Hooking Sweep) offers the save after a hit.
- **Immobilised** and **Frozen** end at the end of the creature's next turn.
- **Longsword (Hand-and-a-Half)**: two-handed adds +1 damage (dnd5e's versatile). Other one-or-two-handed weapons keep the same die.
- **Boost**: +1 Quick Action, which can be a second attack with a weapon you've already used this turn (+1 Exertion for that attack).

## Compendiums
- **WME Weapons & Armour**: every weapon family with Quick and Full attack activities, foci, shields, armour, and a "WME Adventurer" class item (keeps proficiency at +2).
- **WME Skills, Techniques & Traits**: actions, weapon techniques, class cores and nodes, subclass nodes and secrets, and race traits.
- **WME Rules**: the rulebook as journals.

Rebuild the packs: `python3 build/build_packs.py build/wme_data.json <out>`, then compile with `@foundryvtt/foundryvtt-cli`.

## Credits

Skill, technique and weapon icons from [game-icons.net](https://game-icons.net) by Lorc, Delapouite and other contributors, licensed CC BY 3.0.
