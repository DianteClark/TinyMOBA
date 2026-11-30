# TinyMOBA — Design Doc

A possession MOBA built from the Tiny Rangers art kit, made as an HTML game that plays well on a phone.

**One-line pitch:** You're a tiny ranger. Knock out any creature on the map, climb inside it, and fight with its body while your gun stays yours.

**Core formula:** Ranger (passive + growth) × Body (movement + signature move) × Gun (your build).

---

## 1. Design pillars

1. **Clean and readable.** One room is about one screen. One idea per room. Big outlines, clear team rings, no visual clutter.
2. **Bodies are temporary, guns are forever.** Your build lives on your weapon, not in an item shop.
3. **Every fight is two lives.** Break the creature, then catch the ranger.
4. **Short and snappy.** Target match length is 10–15 minutes.

---

## 2. Map: connected dungeon rooms

- The map is a grid of hand-built rooms connected by doors (the two-pillar gates from the tileset).
- **Layout (starting version):** 2 lanes, 3–4 rooms each, between two bases. Jungle rooms sit between the lanes and connect to both.
- **Mode:** 3v3. (5v5 and 3 lanes can come later, but they're harder to read on a phone.)
- **Camera:** eases between rooms so the whole fight is always on screen.
- **Minimap:** built from the kit's `rooms_map` HUD piece, where each room is one icon.

### Biome shifts
- Each room has a biome (Forest, Desert, Vulcano, Ice Crystal Peak, Void Realm, Underwater, …).
- Every few minutes, one lane shifts. The doors flash for **~10 s** of warning, then the rooms swap tileset, props and hazard one at a time.
- Rooms are self-contained templates, so new layouts can be added and rotated in at any time.

| Biome | Hazard / rule (draft) |
|---|---|
| Forest | Tall grass hides you |
| Desert | Quicksand patches slow you |
| Vulcano | Lava pools burn |
| Ice Crystal Peak / Frosty Forest | Ice floors make you slide |
| Underwater | Bullets travel slower |
| Void Realm | Low gravity: knockback is stronger |
| Pirates Cave | Water channels split the room |

### Bases
- Each base is the **Tiny House**. Its rooms hold the weapon upgrade machine and the spawn point. The final fight of a match takes place inside it.
- Each lane room has a tower. Destroying a room's tower claims the room for your team.

---

## 3. Rangers

There are six rangers: **Blu, Green, Grey, Purple, Red and Yellow**.

- **Duplicates are allowed.** Teams are marked by a **colored ring under each player's feet**, not by ranger color.
- Each ranger has **one passive** that changes how it treats bodies. Each one leans into an element.

| Ranger | Element lean | Passive (draft) |
|---|---|---|
| Red | Fire | Bodies deal +20% damage, but their HP drains over time |
| Blu | Water | Takes over bodies 40% faster |
| Green | Poison | Bodies slowly heal; fruit heals more |
| Yellow | Electric | Cheaper weapon upgrades, faster reload |
| Purple | Void | Getting thrown out of a body sets off a blast; shorter ghost wait after dying |
| Grey | Frost | Extra ranger HP; the best at fighting without a body |

### Playing without a body
A ranger outside a body is **faster, smaller and has a dodge roll**. This rewards players who like playing as the ranger.

### Evolutions (Base → Super → Ultra)
| Stage | Level | Unlocks |
|---|---|---|
| Base | 1 | Primary weapon + basic pistol sidearm; can take over lane minions |
| **Super** | ~5 | Super health bar; **the sidearm becomes a full second build slot**; can take over mid-size jungle beasts |
| **Ultra** | ~10 | Ultra health bar; stronger passive; **a special move that only works without a body**; can take over boss creatures |

---

## 4. Possession (riding inside)

- **The map never pauses.** Possession is real-time.
- **Taking over a creature:** finishing off a creature leaves it **knocked down for ~3 s**. Stand on it to take it over. That takes ~1 s for lane minions and 3 s or more for big jungle beasts. Enemies can interrupt it.
- You can take only **enemy or neutral** creatures, never your own team's minions.
- **The ranger rides inside.** While you're in a creature, its HP shows as your **armor bar** and your ranger's HP is safe beneath it.
- **When the body dies:** you're thrown out with a short dash and **~1 s** of being unhittable.
- **When the ranger dies:** you become the `dead_spirit` ghost and wait out a respawn timer.
- **Bodies don't heal on their own.** Heal by eating fruit. This pushes you to keep swapping bodies.

### What a body gives you
- Move speed, size/hitbox and HP
- One passive (e.g., ghosts go through walls, bats fly over pits, slimes bounce)
- One **signature move** (the creature's own attack: a laser, a charge, a spit…)

### Body tiers
| Tier | Where | Take-over time |
|---|---|---|
| Small | Lane minions | ~1 s |
| Mid | Jungle beasts | ~2–3 s (Super required) |
| Boss | Boss rooms (e.g., the crab mech) | ~4 s (Ultra required) |

---

## 5. Guns: your build

Your build is your weapon instead of an item shop.

### Picking
Before the match, pick a **weapon class**: pistol, SMG, rifle, shotgun, sniper, heavy, melee or throw.

### Ammo and reload (reload works like a cooldown)
- Every gun has a **magazine** and a **reload time**. An empty magazine forces you to back off or switch weapons, so reloading does the job an ability cooldown does in other MOBAs.
- **Two weapons:** every player carries a primary and a sidearm. The core loop is **back off → swap → re-engage**.
- **Swap time:** ~0.3 s.
- **A holstered weapon reloads at half speed.** That keeps swapping useful without making nonstop swapping the best play.
- A **reload bar above your head** (using the kit's `weapon_shot_loading_bar`) shows everyone when you're vulnerable.

| Class | Mag | Reload | Identity |
|---|---|---|---|
| Pistol | 8 | 0.8 s | Reliable sidearm |
| SMG | 24 | 1.6 s | Close-range spray |
| Rifle | 16 | 1.4 s | All-rounder |
| Shotgun | 4 | 2.0 s | Burst at close range |
| Sniper | 2 | 2.6 s | Hand-aim only, huge damage |
| Heavy | — | Energy + overheat | Uses energy per shot instead of a magazine |
| Melee | — | Swing timer | No ammo, but commits you to the fight |
| Throw | 3 | 2.2 s | Lobbed shots that make zones |

### Upgrade slots
Spend gold at the **weapon upgrade machine** (in your base) or at **chests** on the map.

| Slot | Options (pick one unless noted) |
|---|---|
| **Element** | Fire, frost, electric, poison, water |
| **Behavior** | Pierce, bounce, homing, wider spread |
| **Handling** | Auto-reload (reloads after 1.5 s without firing), active reload (tap at the right moment on the reload bar for a fast reload and a damage buff), quick swap, extended magazine, reload burst (reloading sets off a short element blast), last-shot bonus (the final bullet in each magazine deals +50%) |
| **Stats** | Fire rate, range, damage, crit (these stack in tiers) |

- **The gun's sprite changes as you upgrade.** The kit has several versions of each class across the biomes, so a maxed gun looks maxed.
- The kit's **power-up icons** cover the upgrade menu (bounce, pierce, crit, fire chance, frost chance, …).

### Element reactions
| Combo | Result |
|---|---|
| Water → Electric | Chains to nearby enemies |
| Frost → Fire | A steam cloud that blocks vision |
| Poison → Fire | Explosion |
| Water → Frost | Freezes the target in an ice block |
| Electric → Frost | Shatter for bonus damage |

### Aiming (phone)
- **Tap the fire button** to auto-target the nearest enemy in front of you.
- **Drag the right stick** to aim by hand.
- **Snipers only fire when aimed by hand.** That's where skill shows.
- Homing is an upgrade, not the default.

---

## 6. Fruit

| Fruit | Effect |
|---|---|
| Health | Heals your body (or your ranger if you have no body) |
| Energy | Refills energy for heavy weapons |
| Heat | Bullets become fire for ~15 s |
| Chill | Bullets become frost for ~15 s |
| Poison | Bullets become poison for ~15 s |
| Paralysis | Bullets become electric for ~15 s |

**Where it comes from:**
- bushes in jungle rooms that regrow on a timer
- drops when creatures die
- the merchant, who wanders the jungle rooms

---

## 7. Controls (phone first)

- Left stick: move
- Right stick: aim (or tap to auto-aim)
- Buttons: **Fire**, **Body skill**, **Swap weapon**, **Dodge** (only without a body)
- Stand on a knocked-down creature to take it over automatically (no extra button)

---

## 8. First playable slice (milestone 1)

- [ ] One base each, 2 lanes of 3 rooms, 2 jungle rooms
- [ ] 3v3 with bots
- [ ] 6 rangers with passives
- [ ] ~10 creature bodies with a signature move each
- [ ] ~15 guns across the classes, with magazines, reload and two weapon slots
- [ ] Upgrade machine with the Element, Behavior and Handling slots
- [ ] Fruit bushes
- [ ] One lane biome shift
- [ ] Twin-stick touch controls plus keyboard and mouse

---

## 9. Open questions

- Should gold come from last hits, kills, chests, or all three?
- Does the body you're in change your gun at all (e.g., big bodies fire slower but hit harder)?
- Should the match end by destroying a core inside the Tiny House, or by winning the final fight in its rooms?
- How long should the respawn timer be early vs. late in the match?
