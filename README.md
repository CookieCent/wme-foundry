# Where Maps End: Foundry VTT v14 system (0.1.0, light automation)

## Install
Manifest URL (Foundry → Game Systems → Install System → Manifest URL):
`https://github.com/CookieCent/wme-foundry/releases/latest/download/system.json`

Or by hand:
1. Unzip so the folder is `Data/systems/wme/` (it must contain `system.json`).
2. Restart Foundry. Create a new world with game system **Where Maps End**.
3. Actor types: **character** (players) and **npc** (monsters). Item types: weapon, armour (incl. shields), focus, ability, gear.

## What it automates
- Derived stats: HP = 10 + CON×2, Max Exertion (CON table − Fatigue), Recovery (END table, halved at Fatigue 3, −1 Encumbered), Speed 25 + END bonus, Evasion 10 + DEX + shield, Armour from equipped armour, Parry from shield, DC 8 + INT + 2.
- Exposed, Shaken/Frightened, Fatigue, Frozen, Slowed and Speed-0 conditions change the numbers on their own.
- Attack: target tokens, click the weapon. d20 + Accuracy vs each target's Evasion, nat 20 crit (max dice + roll), nat 1 miss with a "Durability −1" button. Exertion added for Quick/Full (+1 for a Boosted second swing).
- Damage buttons subtract Armour (force halves it, "ignores Armour" skips it), minimum 1. Players can apply to monsters; the GM's client does it.
- Abilities/spells: Resonance/Radiance cost, overchannel (2 Exertion per missing Resonance, then Unstable), Unstable choice (+2 Exertion or risk), focus Unstable flaw (+1 Exertion and backfire on nat 1), backfire damage (1d6 per Resonance, Armour halved) applied automatically. Save spells: card with a "Targets roll save" button.
- Exertion over max: +1 Fatigue, carry-over, "turn ends" warning. Winded adds +X; Adrenaline makes actions free.
- Boost button: 1d4/1d6/…/1d12+n by Boosts today; no recovery next turn.
- Turn automation (setting): Exertion recovery and Bleeding/Burning at turn start, levelled conditions decay at turn end, meters drain at round end and reset when combat ends.
- Build-up meters with thresholds (5 + CON/INT, Elite +2, Boss Threat×2, +2 each fill on Elite/Boss) and fill effects.
- Short/long rest buttons, death saves, Fortune, Inspiration.
- Token icons are the WME conditions. Grid diagonals set to Equidistant.

## Not automated (you call it)
Advantage sources, cover, Parry reactions, area templates, Engagement, trait effects, combinations (Wet + fire…), Fortune rerolls.
