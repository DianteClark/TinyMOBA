# Tiny Ranger

A phone-first top-down arena shooter built from the Tiny Rangers art kit. Instead of killstreaks, your streaks **summon beasts**.

**Play it: https://dianteclark.github.io/TinyMOBA/**

On iPhone: open the link in Safari, tap **Share → Add to Home Screen**, then launch it from your home screen for full-screen landscape play. It works offline against bots once loaded.

(The original TinyMOBA lives on the `tinymoba` branch.)

## What's in it

- **Team Deathmatch** in 2v2, 3v3 or 4v4 on four mirrored arenas (Courtyard, Sunken Ruins, Lava Foundry, Frostbite) floating over the void. First to the score limit wins; level at time goes to sudden death
- **Summon streaks**: takedowns (100), assists (50) and downing enemy summons (50) fill your streak bar. Pick three summons: Pup Pack, Scout Finch, Goblin Gunline, Guard Wolf, Magma Newts, Boar Stampede, Rex, or a Polar Bear you ride. Dying resets the bar; banked summons stay until you CALL them
- **Perks**: an Element (fire, frost, shock, poison, soak) on every bullet, plus a **last-bullet finisher** (ignite, freeze, paralyze + chain, poison burst, soaking splash); one Behavior (pierce, wall bounce, homing, split shot); one Body perk (tough, swift, quick mend, summoner, light feet)
- **Attachments**: two per loadout (heavy barrel, hair trigger, long barrel, precision sight, extended mag, speed loader, quick grip)
- **427 guns** generated from every weapon sprite in the kit, each with a signature trait
- **6 rangers**, each with an arena passive and a skill (Firebomb, Riptide, Bloom, Tesla Mine, Blink, Frost Guard)
- **Elements and reactions**: soak + shock chains, soak + frost freezes, poison + fire explodes; freeze/paralyze give short immunity so nobody gets chain-locked
- **Hazards**: the void, pits, lava, water, spikes and vents; knockback can throw anyone over the edge
- **Bots** with four difficulties and five personalities (Rusher, Slayer, Marksman, Anchor, Trickster) that use summons and perks
- **Online play** with 5-character invite codes (WebRTC, host-authoritative), up to 4v4, bots fill empty seats, rejoin after drop-outs
- **Progression**: stars unlock guns; dailies, ranger mastery, skins, 25 achievements, match history; backup codes in Settings

## Credits

- Art: **Tiny Rangers** asset packs
- Sound effects, music, announcer, UI panels and icons: **Kenney** ([kenney.nl](https://kenney.nl), CC0)
- Font: **BoldPixels by YukiPixels** ([yukipixels.itch.io/boldpixels](https://yukipixels.itch.io/boldpixels)), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), unmodified
- Networking: [PeerJS](https://peerjs.com) (MIT)

## Project layout

| Path | What |
|---|---|
| `index.html`, `src/` | The game (plain ES modules, no build step) |
| `src/game/` | Simulation: map, physics, combat, creatures, bots |
| `src/ui/` | Rendering, HUD, menus, online lobby |
| `src/net/` | Online play |
| `src/data/` | Biomes, weapons, creatures, rangers, loadout (summons, perks, attachments) |
| `gfx/` | Generated sprite atlas, tile sheets, UI pieces, fonts |
| `audio/` | Kenney sounds and music converted to MP3 (iOS can't play Ogg) |
| `assets/` | The original Tiny Rangers packs |
| `tools/` | `build_atlas.py`, `build_deco.py`, `build_ui.py`, `build_audio.sh`, `build_icons.py` |
| `DESIGN.md` | Design doc |

## Adding new art

Drop a new pack folder into `assets/`, then run:

```
python3 tools/build_atlas.py
```

Decorations are cut from the biome tilesets by `tools/build_deco.py` (named groups of sprites; edit the `GROUPS`/`ANIMS` tables) into `gfx/deco.png` + `src/data/deco_frames.js`; each biome's palette is `DECOR` in `src/data/biomes.js`.

New weapon sprites under a `Weapons/<Class>/` folder become guns automatically. New creatures and biome tile kits are added in `src/data/creatures.js` and `src/data/biomes.js`. Bump `TM_VERSION` in `index.html` so phones fetch the new art.
