# Shadowrun SNES Enhanced: Native Browser Port

This port of the classic 1993 Super Nintendo game is a complete disassembly and implementation in JavaScript and Rust. This is NOT an emulator, all code runs native in your browser OR standalone on your computer, the original ROM ist not needed since all content is reversed-engineered.

Link to website, play the game here: [Shadowrun SNES Browser Port](https://www.shadowrun-snes.de/)

Download [Shadowrun Enhanced 0.3.1 for Windows x64](https://github.com/StefanKubsch/SNES_Shadowrun/raw/main/release/Shadowrun-Enhanced-0.3.1-Windows-x64.zip) ([SHA-256 checksum](https://github.com/StefanKubsch/SNES_Shadowrun/raw/main/release/Shadowrun-Enhanced-0.3.1-Windows-x64.zip.sha256)).

This build includes the Examination quest fix. Unzip the download and start `Shadowrun Enhanced.exe`. If Microsoft Defender shows a cloud check, wait for it to finish.

Other standalone versions (Linux, OSX etc.) are planned or in work, but not yet ready.

At this point, the game is clearly targeted to be played on a computer: Browser, mouse/keyboard or controller. Sorry, no touch at the moment!

## In addition to the complete game, it includes the following enhancements:

- customizable controls (mouse/keyboard/controller)
- full German (with fixed bugs) and English localization
- optional highlighting of interactive objects in the game
- optional bug fixes for the original game
- optional cheats
- better handling of savegames, more slots & previews
- direct access to the secret “debug room”
- credits can be accessed from the in-game startmenu
- a searchable handbook
- full support of 50/60Hz (or multiples of that); runs best at 60Hz
- a CRT filter that models the signal path from the Super Nintendo to a Sony PVM-20M2E CRT monitor based on technical specifications (optional, but enabled by default)
- modeling of the Super Nintendo’s audio output including analog filters (optional, but enabled by default)
- some performance fixes killing annoying delays and slowdowns
- several quality-of-life features (all optional)

## Why this game?

I’ve been a fan of the pen-and-paper role-playing game “Shadowrun” since the early ’90s. The blend of cyberpunk, fantasy, and magic is unique, and when the Aussies from Beam Software ported the game to the Super Nintendo in 1993, I wasn’t the only one who was thrilled: an ambitious role-playing game mixed with a point-and-click adventure - quite extensive by the standards of the time - that wonderfully captures the spirit and core mechanics of the pen-and-paper original, critically acclaimed by players and gaming magazines.

Unfortunately, the controls were always a bit clunky with a controller, there were a few (very few...) game-breaking bugs, and for 20 years I’ve been toying with the idea of porting this game. Here it is now, almost completely disassembled and in readable code, with some nice quality-of-life features.

AI disclaimer: This project was created with the help of AI; I want to make that clear here. AI was/is used for reverse engineering and code, but no graphics or audio were altered or created by AI, with exception of the loading-animation.

This project is still "work-in-progress", as I always find stuff I like to change and optimize. Maybe there are still bugs, please report them to me. Or fork the project and do whatever you want!

[Original game by Beam Softwware / Data East / Laser Beam Entertainment, 1993](<https://en.wikipedia.org/wiki/Shadowrun_(1993_video_game)>)
