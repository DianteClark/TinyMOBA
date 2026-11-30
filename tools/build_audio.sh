#!/bin/sh
# Convert the Kenney sounds the game uses into small MP3s (iOS Safari can't
# decode Ogg). Usage: tools/build_audio.sh /path/to/Kenney/Audio
set -e
SRC="$1"; OUT="$(dirname "$0")/../audio"
mkdir -p "$OUT"
# $2 is "Pack/whatever/file.ogg": the file is found anywhere inside the pack
find_src() { pack="${1%%/*}"; f="${1##*/}"; find "$SRC/$pack" -name "$f" | head -1; }
sfx() { s="$(find_src "$2")"; [ -n "$s" ] || { echo "missing $2"; return 0; }; ffmpeg -loglevel error -y -i "$s" -ac 1 -ar 44100 -b:a 80k "$OUT/$1.mp3"; }
mus() { s="$(find_src "$2")"; [ -n "$s" ] || { echo "missing $2"; return 0; }; ffmpeg -loglevel error -y -i "$s" -ac 2 -ar 44100 -b:a 112k "$OUT/$1.mp3"; }
# guns
sfx pistol      "Retro Sounds 2/Audio/laser1.ogg"
sfx smg         "Sci-Fi Sounds/Audio/laserSmall_000.ogg"
sfx rifle       "Retro Sounds 2/Audio/laser3.ogg"
sfx shotgun     "Sci-Fi Sounds/Audio/explosionCrunch_000.ogg"
sfx sniper      "Sci-Fi Sounds/Audio/laserLarge_000.ogg"
sfx heavy       "Sci-Fi Sounds/Audio/laserRetro_002.ogg"
sfx bow         "Foley Sounds/Audio/woosh2.ogg"
sfx melee       "Foley Sounds/Audio/sword1.ogg"
sfx lob         "Retro Sounds 1/Audio/jump2.ogg"
sfx towershot   "Retro Sounds 2/Audio/laser4.ogg"
# hits and hurts
sfx hit1        "Impact Sounds/Audio/impactGeneric_light_000.ogg"
sfx hit2        "Impact Sounds/Audio/impactGeneric_light_002.ogg"
sfx crit        "Impact Sounds/Audio/impactBell_heavy_000.ogg"
sfx hurt        "Retro Sounds 2/Audio/hurt1.ogg"
sfx hurt2       "Retro Sounds 2/Audio/hurt3.ogg"
sfx boom        "Retro Sounds 2/Audio/explosion1.ogg"
sfx boom2       "Sci-Fi Sounds/Audio/lowFrequency_explosion_000.ogg"
sfx zap         "Sci-Fi Sounds/Audio/forceField_000.ogg"
sfx quake       "Retro Sounds 1/Audio/rumble1.ogg"
sfx shatter     "Impact Sounds/Audio/impactGlass_medium_000.ogg"
sfx bite        "Foley Sounds/Audio/hitHelmet1.ogg"
# gun handling
sfx reload      "RPG Audio/Audio/metalLatch.ogg"
sfx reloaded    "RPG Audio/Audio/metalClick.ogg"
sfx dry         "Interface Sounds/Audio/error_004.ogg"
sfx swap        "RPG Audio/Audio/drawKnife1.ogg"
sfx perfect     "Retro Sounds 2/Audio/upgrade3.ogg"
sfx overheat    "Sci-Fi Sounds/Audio/slime_000.ogg"
# body and ranger
sfx dodge       "Foley Sounds/Audio/woosh1.ogg"
sfx skill       "Retro Sounds 1/Audio/jump3.ogg"
sfx possess     "Retro Sounds 2/Audio/secret1.ogg"
sfx convert     "Retro Sounds 1/Audio/pickup2.ogg"
sfx eject       "Retro Sounds 1/Audio/jump1.ogg"
sfx fall        "Retro Sounds 2/Audio/fall1.ogg"
sfx death       "Retro Sounds 2/Audio/lose2.ogg"
sfx level       "Retro Sounds 2/Audio/upgrade1.ogg"
sfx evolve      "Music Jingles/Audio (Retro)/jingles-retro_04.ogg"
sfx coin        "Retro Sounds 2/Audio/coin1.ogg"
sfx fruit       "Foley Sounds/Audio/pickup1.ogg"
sfx chest       "Retro Sounds 2/Audio/coin3.ogg"
sfx respawn     "Retro Sounds 1/Audio/pickup4.ogg"
sfx tower_down  "Sci-Fi Sounds/Audio/explosionCrunch_003.ogg"
sfx alarm       "Interface Sounds/Audio/bong_001.ogg"
sfx shift       "Retro Sounds 1/Audio/radar1.ogg"
# ui
sfx ui_click    "Interface Sounds/Audio/click_002.ogg"
sfx ui_select   "Interface Sounds/Audio/select_002.ogg"
sfx ui_back     "Interface Sounds/Audio/back_002.ogg"
sfx ui_buy      "Interface Sounds/Audio/confirmation_001.ogg"
sfx ui_error    "Interface Sounds/Audio/error_002.ogg"
sfx ui_open     "Interface Sounds/Audio/open_001.ogg"
sfx ui_close    "Interface Sounds/Audio/close_001.ogg"
# announcer
sfx vo_fight    "Voiceover Pack Fighter/Audio/fight.ogg"
sfx vo_begin    "Voiceover Pack Fighter/Audio/prepare_yourself.ogg"
sfx vo_win      "Voiceover Pack Fighter/Audio/you_win.ogg"
sfx vo_lose     "Voiceover Pack Fighter/Audio/you_lose.ogg"
sfx vo_sudden   "Voiceover Pack Fighter/Audio/sudden_death.ogg"
sfx vo_multi    "Voiceover Pack Fighter/Audio/multi_kill.ogg"
sfx vo_combo    "Voiceover Pack Fighter/Audio/combo.ogg"
sfx vo_flawless "Voiceover Pack Fighter/Audio/flawless_victory.ogg"
# music
mus music_menu  "Music Loops/Retro Mystic.ogg"
mus music_match "Music Loops/Retro Beat.ogg"
mus music_late  "Music Loops/Infinite Descent.ogg"
mus jingle_win  "Music Jingles/Audio (Retro)/jingles-retro_00.ogg"
mus jingle_lose "Music Jingles/Audio (Retro)/jingles-retro_10.ogg"
echo done
