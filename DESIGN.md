# TinyMOBA — Design Doc

A possession MOBA built from the Tiny Rangers art kit, played on phones in landscape.

**One-line pitch:** You're a tiny ranger. Knock out a creature, climb on, and fight with its body while your gun stays yours.

**Core formula:** Ranger (passive + growth) × Body (movement + signature skill) × Gun (your build).

---

## 1. Pillars

1. **Clean and readable.** One room is about one screen. Team rings under every unit, enemy bars red, ally bars blue, you in gold.
2. **Bodies are temporary, guns are forever.** Your build lives on your weapon, not in an item shop.
3. **Every fight is two lives.** Break the creature, then catch the ranger.
4. **Fifteen minutes.** Overtime starts at 15:00; the match is always decided by 20:00.

---

## 2. Map

- A 5×3 grid of rooms floating over the void, joined by 2-tile bridges.
- **Row 0 and row 2 are lanes** (corner → outer → middle → outer → corner). **Row 1** is blue base, blue jungle, boss room, red jungle, red base.
- Each base has a team-only gate into its own jungle (the kit's barrier pillars).
- Layouts are hand-built templates; the red side is a mirror of blue and the bottom lane is a vertical flip of the top lane, so the map is always fair.
- 10 biome kits from the kit's tileset: Verdant Grove, Ember Woods, Rustrock Canyon, Prism Hollow, Sunspire Dunes, Cinder Peaks, Frostbite Pass, Gilded Vault, Tangle Ruins, Coral Shallows.

### Hazards
| Hazard | Effect |
|---|---|
| Void / pits | You can't walk off an edge, but knockback can throw anyone in. Rangers take 25% max HP and respawn at their last safe spot; creatures and bodies are lost. |
| Lava | Burns and deals damage while standing in it |
| Acid | Stacks poison |
| Water | Slows and soaks (sets up freeze and chain lightning) |
| Spike traps | Cycle up and down |
| Fire / frost / poison vents | Erupt on a timer with their element |

### Biome shifts
Every 4 minutes one lane's non-base rooms are rebuilt as a new biome **and** a new layout. Doors flash for 10 s first. Towers move to the new room's tower spot.

---

## 3. Rangers

Six rangers; duplicates allowed.

| Ranger | Passive |
|---|---|
| Red | Bodies hit 20% harder but slowly drain |
| Blu | Takes over creatures 40% faster |
| Green | Bodies slowly heal; fruit heals 50% more |
| Yellow | Upgrades cost 20% less; reloads 15% faster |
| Purple | Getting thrown out of a body sets off a blast; shorter ghost timer |
| Grey | +35% ranger HP |

**Without a body** a ranger is faster and has a dodge roll.

| Stage | Level | Unlocks |
|---|---|---|
| Base | 1 | Primary + sidearm; ride small creatures |
| Super | 5 | Bigger HP; sidearm upgrades; ride mid creatures |
| Ultra | 10 | Biggest HP; ride bosses; ULT (no-body special, per ranger) |

---

## 4. Creatures

- **Lane minions are converted, not ridden.** Knock one out, stand on it for ~1 s, and it switches sides and pushes with your wave (max 6 converted per team).
- **Jungle creatures are ridden.** Knock one out, stand on it, and climb on. Its HP is your armor bar; your ranger's HP is safe underneath. When it dies you're thrown clear with a second of invulnerability.
- **Body tiers:** small (anyone), mid (Super), boss (Ultra). The Void Crab in the boss room grants the team +15% damage and stronger minions for 90 s.
- **Skills:** Charge, Ground Slam, Shell Up, Spit, Spine Volley, Leap (crosses pits), Burrow, Beam.
- Bodies don't heal on their own; fruit heals them.

### Lane squads
Each laner brings a squad that marches with every wave in their lane. All squads cost the same budget (side-grades, not upgrades): Sprout Patrol, Pup Pack, Goblin Gunline, Bone Bandits, Viking Wall, Finch Flock (flyers), Pumpkin Brute, Antler Brute, Boulder Brute. From minute 5, every other wave also brings a siege golem.

---

## 5. Guns

Every gun sprite in the kit is a weapon (427 at launch). Each gun = **class rhythm** + **biome family** (name, stat lean, sometimes a built-in element) + **one signature trait** (burst fire, spin-up, ricochet, twin barrel, big finish, quickdraw, kickback dash, nova ring, seeker, phase shot, leech, arc rounds, parry, shockwave, cluster…). Specials are hand-built: Ramen Toss, Slingshot, Squirt Bottle, Boomerang, Rang Cannon, Prism Rifle, Dragon Breath, Gunblade.

### Ammo and reload
- Every gun has a magazine and a reload: emptying it is your "cooldown".
- You carry two guns. Swapping takes 0.3 s; the holstered gun reloads at half speed.
- Heavy guns burn energy and overheat; melee has no ammo.
- Without Auto-Reload you tap RELOAD (or keep holding fire on empty, which starts a slower reload).

### Upgrade machine (in base, or while dead)
| Slot | Options |
|---|---|
| Element | Fire, Frost, Electric, Poison, Water |
| Behavior | Pierce, Bounce, Homing, Wide Spread |
| Handling | Auto-Reload, Active Reload, Quick Swap, Extended Mag, Reload Burst, Final Round |
| Tuning | Damage, Fire Rate, Range, Crit (3 tiers each) |

### Reactions
Water→Electric chains · Water→Frost freezes · Poison→Fire explodes · Fire on frozen makes steam · Electric shatters frozen.

### Progression
Start with 8 guns (one per core class). Earn ★ from matches (win/loss, kills, CS, riding) and unlock guns by rarity (Common 3★, Rare 6★, Epic 10★, Legend 15★) and squads.

---

## 6. Economy
- Gold: minion last hits, jungle kills, ranger kills/assists, towers, chests, and a passive trickle.
- XP: same sources, shared with allies nearby.
- Fruit bushes in jungle rooms regrow; chests in jungles and the boss room.

---

## 7. Towers and core
- Towers only hit and can be hit inside their own room. They shoot minions first, but switch to any ranger who hurts an allied ranger under them; damage ramps on the same target.
- The Tiny House core is shielded until one of its team's inner towers falls. It defends itself in its room.
- Spawn pads heal allies and burn invaders.
- **Overtime (15:00):** core shields drop, structures take double damage, waves come faster and every wave has a siege golem. At 20:00 the match is decided by towers, core HP and kills.

---

## 8. Bots
Two separate dials:
- **Difficulty** (Rookie, Ranger, Veteran, Ultra): reaction time, aim error, strafing, dodging, tower sense, focus on low targets, buying.
- **Personality**: Pusher, Body Hunter, Poke, Brawler, Roamer, Anchor — lane focus, jungling, roaming, spacing, build path and preferred guns.
Bots path with A* over the room grid (hazard-aware costs), avoid diving towers without minion cover, recall to shop, convert minions and ride creatures.

---

## 9. Online
- Host-authoritative over WebRTC (PeerJS public broker; the library is vendored in `vendor/`).
- Host shares a 5-character code or a `?join=CODE` link. Empty seats are bots; a dropped player is taken over by a bot.
- Guests send inputs; the host streams snapshots (~10/s) plus the event stream for effects and sound.

---

## 10. iPhone notes
- Landscape only; portrait shows a "turn your phone" screen (iOS ignores orientation locks).
- Controls and HUD respect safe-area insets (notch, home indicator).
- Zoom, text selection and callouts are blocked; audio unlocks on first touch and resumes after interruptions.
- Screen wake lock during matches; offline matches auto-pause when the app is backgrounded.
- Saves live in localStorage with a copy-paste backup code.

---

## 11. Next ideas
- Merchant creature wandering the jungle
- More room templates per role
- Ranked-style bot ladder; daily gun challenges
- Cosmetic gun mastery
