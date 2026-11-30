# TinyMOBA

A possession MOBA for phones, built from the Tiny Rangers art kit.

**Play it: https://dianteclark.github.io/TinyMOBA/**

On iPhone: open the link in Safari, tap **Share → Add to Home Screen**, then launch it from your home screen for full-screen landscape play. It works offline against bots once loaded.

Knock out any creature, climb on, and fight with its body while your gun stays yours. The map is a set of connected dungeon rooms floating over the void, and lanes reshape into new biomes during the match.

## What's in it

- **3v3 on a 2-lane room map** with a jungle, a boss room, towers and a Tiny House core per team. Towers stand on the lane so every route through their room is covered, and structures fall in order (outer, then that lane's inner, then the house)
- **Living rooms**: each biome is dressed from the kit's other tilesets (plants, ruins, crystals, coral, cacti), lit by animated torches and campfires, with weather, lava bubbles, hanging roots and a parallax void
- **6 rangers** (duplicates allowed), each with a passive; Super at level 5, Ultra at level 10
- **427 guns** generated from every weapon sprite in the kit: class rhythm, biome family, one signature trait each, plus hand-built oddballs (ramen toss, slingshot, squirt bottle, boomerang, flamethrower, prism rifle, gunblade)
- **Magazines and reloads as cooldowns**, two weapon slots, and an upgrade machine (element, behavior, handling, tuning)
- **Riding**: 30+ jungle creatures across 10 biomes, each with a signature skill (charge, slam, leap, burrow, beam...)
- **Minions you can convert**, plus lane squads you unlock and bring into your lane
- **Hazards**: void and pits (knockback can throw anyone in), lava, acid, water, spike traps and elemental vents
- **Elements and reactions**: soak + shock chains, soak + frost freezes, poison + fire explodes, fire on frozen makes steam
- **Bots** with four difficulties and six personalities (Pusher, Body Hunter, Poke, Brawler, Roamer, Anchor)
- **Online play** with 5-character invite codes (WebRTC, host-authoritative), bots fill empty seats
- **Supply Drops**: contested crates land mid-map every few minutes; crack one for team gold and a 60s Overcharge
- **Achievements**: 25 goals with star rewards, shown on the Profile screen
- **Progression**: earn stars from matches to unlock guns and squads; save backup codes in Settings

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
| `src/ui/` | Rendering, HUD, menus, shop, online lobby |
| `src/net/` | Online play |
| `src/data/` | Biomes, weapons, creatures, rangers |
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
