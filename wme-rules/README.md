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

## Compendiums
- **WME Weapons & Armour**: every weapon family with Quick and Full attack activities, foci, shields, armour, and a "WME Adventurer" class item (keeps proficiency at +2).
- **WME Skills, Techniques & Traits**: actions, weapon techniques, class cores and nodes, subclass nodes and secrets, and race traits.
- **WME Rules**: the rulebook as journals.

Rebuild the packs: `python3 build/build_packs.py build/wme_data.json <out>`, then compile with `@foundryvtt/foundryvtt-cli`.

## Credits

Skill, technique and weapon icons from [game-icons.net](https://game-icons.net) by Lorc, Delapouite and other contributors, licensed CC BY 3.0.
