# Documentation map

Where to find what. Start with HANDOFF.md and
`npm run status:next` (reads [PROJECT-STATUS.json](PROJECT-STATUS.json)).

## Project direction and process

| File                                                   | Content                                                              |
| ------------------------------------------------------ | -------------------------------------------------------------------- |
| [STRATEGY.md](STRATEGY.md)                             | Direction and standing decisions                                     |
| [WORKFLOW.md](WORKFLOW.md)                             | Work and testing process, release check                              |
| [READABLE-GAME.md](READABLE-GAME.md)                   | The readable, system-agnostic game: plan and results                 |
| [STATE-MODEL-REBUILD.md](STATE-MODEL-REBUILD.md)       | Typed state model and golden traces                                  |
| [GENERATOR-DEPENDENCIES.md](GENERATOR-DEPENDENCIES.md) | Generator dependency inventory used by the incremental release check |
| [STATIC-HOSTING.md](STATIC-HOSTING.md)                 | Hosting with Cloudflare Workers, preview and production              |

## Understanding the code

| File                                             | Content                                    |
| ------------------------------------------------ | ------------------------------------------ |
| [VM-ARCHITECTURE.md](VM-ARCHITECTURE.md)         | Module layout of the game                  |
| [SCRIPT-LANGUAGE.md](SCRIPT-LANGUAGE.md)         | Script bytecode and the decompiled scripts |
| [FRAME-DESCRIPTION.md](FRAME-DESCRIPTION.md)     | Frame description and renderer             |
| [ROM-FREE.md](ROM-FREE.md)                       | How the game runs without a ROM            |
| [ROM-ANALYSIS.md](ROM-ANALYSIS.md)               | Initial ROM analysis                       |
| [ROM-CODE-AUDIT.md](ROM-CODE-AUDIT.md)           | Retained code bytes and data read margins  |
| [ROM-UNREAD-AUDIT.md](ROM-UNREAD-AUDIT.md)       | Unidentified ROM data                      |
| [STARTUP-PERFORMANCE.md](STARTUP-PERFORMANCE.md) | Startup time measurements                  |

## Editable content

| File                                                       | Content                          |
| ---------------------------------------------------------- | -------------------------------- |
| [EDITABLE-TEXT.md](EDITABLE-TEXT.md)                       | Editable text content            |
| [TEXT-REFERENCES.md](TEXT-REFERENCES.md)                   | Original Huffman text references |
| [PACKED-TEXT-EDITING.md](PACKED-TEXT-EDITING.md)           | Packed intro and credits text    |
| [MATRIX-TEXT-EDITING.md](MATRIX-TEXT-EDITING.md)           | Matrix text                      |
| [PACKED-ASSET-EDITING.md](PACKED-ASSET-EDITING.md)         | Packed graphics and maps         |
| [CHARACTER-STREAM-EDITING.md](CHARACTER-STREAM-EDITING.md) | Packed character graphics        |
| [MAP-STREAM-EDITING.md](MAP-STREAM-EDITING.md)             | Packed maps                      |
| [SCENE-STREAM-EDITING.md](SCENE-STREAM-EDITING.md)         | Packed scenes                    |
| [SCENE-SHAPE-EDITING.md](SCENE-SHAPE-EDITING.md)           | Scene shape footprints           |

## Picture, sound and hardware

| File                                           | Content                                                 |
| ---------------------------------------------- | ------------------------------------------------------- |
| [PPU-BROWSER.md](PPU-BROWSER.md)               | First native browser picture (logo)                     |
| [PPU-ROOM.md](PPU-ROOM.md)                     | First room, OBJ, windows, HDMA, brightness, colour math |
| [VIDEO-OUTPUT.md](VIDEO-OUTPUT.md)             | PAL 1CHIP RGB output                                    |
| [VIDEO-STANDARD.md](VIDEO-STANDARD.md)         | 50/60 Hz switch                                         |
| [CRT-FILTER.md](CRT-FILTER.md)                 | CRT filter, its sources and the bezel                   |
| [SOUND-DRIVER.md](SOUND-DRIVER.md)             | Sound driver, sequencer and sound chip                  |
| [AUDIO-OUTPUT.md](AUDIO-OUTPUT.md)             | PAL 1CHIP analogue audio output                         |
| [TRIBUTE-SOUNDTRACK.md](TRIBUTE-SOUNDTRACK.md) | Alternative soundtrack by Julian Daniels                |

## Player-facing features

| File                                                                                                   | Content                                    |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| [CONTROLS.md](CONTROLS.md)                                                                             | Controls in the browser                    |
| [SAVING.md](SAVING.md)                                                                                 | Saving in the browser                      |
| [RECORDING.md](RECORDING.md)                                                                           | Session recording                          |
| [START-SCREEN.md](START-SCREEN.md)                                                                     | Monitor startup screen                     |
| [CARTRIDGE-ARTWORK.md](CARTRIDGE-ARTWORK.md)                                                           | Loading-screen cartridge artwork           |
| [INTRO-SKIP.md](INTRO-SKIP.md)                                                                         | Skipping the intro                         |
| [INSTANT-TEXT.md](INSTANT-TEXT.md)                                                                     | Instant menus and dialogs                  |
| [OBJECT-MARKERS.md](OBJECT-MARKERS.md)                                                                 | Marking usable objects                     |
| [BUGFIXES.md](BUGFIXES.md)                                                                             | Optional corrections to original game bugs |
| [CHEATS.md](CHEATS.md)                                                                                 | Cheats                                     |
| [LANGUAGES.md](LANGUAGES.md)                                                                           | Text languages                             |
| [MANUAL.md](MANUAL.md)                                                                                 | In-game handbook                           |
| [manual-source-pilot.md](manual-source-pilot.md), [manual-source-content.md](manual-source-content.md) | Handbook source transcription              |
| [TCRF-NOTES.md](TCRF-NOTES.md)                                                                         | Hidden and unused content                  |

## Status files

| File                                                         | Content                                                                                               |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| [PROJECT-STATUS.json](PROJECT-STATUS.json)                   | Current work (`npm run status:next`)                                                                  |
| `PORTIERUNGSSTAND.json`                                      | Historical proof groups (about 1 MB; use `node tools/status-next.mjs <group-id>`, never load in full) |
| [GENERATOR-INPUT-SOURCES.json](GENERATOR-INPUT-SOURCES.json) | Recorded generator inputs                                                                             |
