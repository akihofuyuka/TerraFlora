<div align="center">

<img src="./public/logo.png" alt="TerraFlora Logo" width="88" height="88" />

# TerraFlora

**A fast, 100% local, cross-platform toolbox for *Terraria* players.**  
Edit characters, explore & purify worlds, look up TShock commands & IDs offline, stamp pixel art directly into `.wld` saves, and manage backups across **Web, Windows, macOS, Linux, and Android**.

**English** | [简体中文](./README.zh-CN.md)

[![Online App](https://img.shields.io/badge/Launch-terraflora.top-739CBF?style=flat-square)](https://terraflora.top/)
[![Latest Release](https://img.shields.io/github/v/release/akihofuyuka/TerraFlora?style=flat-square&color=E598A3)](https://github.com/akihofuyuka/TerraFlora/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/akihofuyuka/TerraFlora/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/akihofuyuka/TerraFlora/actions/workflows/ci.yml)
[![Platforms](https://img.shields.io/badge/Platforms-Web%20%7C%20Win%20%7C%20macOS%20%7C%20Linux%20%7C%20Android-739CBF?style=flat-square)](#platform-support)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-lightgrey?style=flat-square)](LICENSE)

[Try Online](https://terraflora.top/) · [Download](https://github.com/akihofuyuka/TerraFlora/releases) · [Platform Support](#platform-support) · [Features](#features) · [Save Locations](#default-save-locations)

</div>

---

## Why TerraFlora?

- **100% Local & Offline-First** — Every save read, conversion, lookup, and pixel-art calculation happens directly on your device. Nothing is uploaded to any server unless you explicitly configure and use WebDAV cloud backup, and the web app works offline as a PWA.
- **True Cross-Platform** — Run in your browser, install the lightweight desktop app (Windows / macOS / Linux), or use the native Android app with **Shizuku** to edit `Android/data` saves directly without root.
- **11 Languages & 5 Themes** — Full UI and official *Terraria* item/NPC/buff translations (简体中文, English, Deutsch, Español, Français, Italiano, Polski, Português (Brasil), Русский, 日本語, 한국어), Light / Dark / System modes, and 5 color palettes.

---

## Platform Support

| Capability | Web (PWA) | Desktop (Win / macOS / Linux) | Android (APK) |
| :--- | :---: | :---: | :---: |
| Character, World, Pixel Art, Lookup & Game Config Editors | ✓ | ✓ | ✓ |
| Offline Usage | PWA | Native | Native |
| Direct Save Write-Back & Auto `.bak` Backups | Import / Export | ✓ | ✓ (Shizuku / SAF) |
| Auto-Detect Saves, Steam Cloud, Mods & Resource Packs | Guide | ✓ | ✓ (Saves / Patches, Shizuku) |
| Local ZIP & WebDAV Cloud Backup / Restore | ✓ | ✓ | ✓ |

> [!TIP]
> - Press **`Ctrl / Cmd + K`** anywhere to open the offline **Global Lookup** for TShock commands/permissions and *Terraria* IDs.
> - **macOS**: Release builds are not Apple-notarized. If Gatekeeper blocks first launch, run `xattr -cr /Applications/TerraFlora.app` once in Terminal.
> - **Android**: With **Shizuku** running, TerraFlora can browse and write back to `Android/data` directly, or hand off to your preferred file manager via **Open With**.

---

## Features

### Character Editor (`.plr`) & Partial Transfer
- **Live Dye & Loadout Preview** — Real-time paper-doll rendering with hair, skin, armor, vanity, accessories, dyes, and transparent PNG avatar export.
- **Full Inventory, Loadouts & Banks** — Edit main inventory, coins, ammo, 3 equipment loadouts, Piggy Bank, Safe, Defender's Forge, and Void Vault.
- **Partial Data Import / Export & Merge** — Cherry-pick specific modules (appearance, vitals, permanent unlocks, loadouts, storage, buffs, Journey research, spawns, stats) from another local `.plr` save or a portable `.json` preset. Choose **Overwrite**, **Merge (Keep Existing)**, or **Merge (Prefer Source)** with a live change preview.
- **Quality-of-Life Tools** — One-click **Smart God Prefix** (matches each weapon's real damage class), **Max Stack All**, multilingual instant search, buffs & stats editing, Journey Mode full research unlock, and creating new characters from scratch.

### World Editor & 2D Interactive Radar (`.wld`)
- **2D World Map & Tile Radar** — Inspect the entire world in seconds and locate **Shimmer**, **Plantera's Bulbs**, **Enchanted Sword Shrines**, or any block, ore, wall, or liquid.
- **One-Click Cleanup with Undo** — **Purify** that last 1% Corruption, Crimson, or Hallow, and clear **death tombstones** (protecting custom signs/memorials with regex exclusions) — all with **one-click Undo**.
- **Complete World Controls** — Edit time, weather, invasions, spawn points, moon & biome backgrounds, Boss/event flags, Bestiary, Town NPCs, Angler quest fish, Journey powers, 37 Secret World Seeds, and search/edit every **chest and sign** across the map.

### Cross-Edition, Version Conversion & Full Map Reveal (`.map`)
- **Multi-Version & Cross-Edition** — Convert `.plr`, `.wld`, and `.map` files across versions (`1.4.4.9 – 1.4.6.2` for worlds; `1.0 – 1.4.6.2` for characters) and between **Global (Steam / Mobile)** and **China XD Edition**, automatically cleaning incompatible items and tiles.
- **One-Click Full Map Reveal** — Generate fully revealed `.map` files straight from a `.wld` world and batch-import them into multiple characters.

### Pixel Art Studio → Direct World Stamp
- **Accurate Block & Paint Matching** — Convert any image into *Terraria* tiles or walls (including **Gemspark Wall** presets and per-color overrides) and export a complete material shopping list.
- **Direct World Stamping** — Drag and place pixel art directly onto the 2D world map preview and write it into your `.wld` file, with container overlap warnings and one-click Undo.

### Offline Global Lookup (`Ctrl / Cmd + K`)
- **TShock Command & Permission Reference** — Search commands and permissions offline with an interactive parameter builder.
- **Multilingual *Terraria* ID Index** — Look up Item, Tile, NPC, Buff, and Prefix IDs across languages with official sprites and prefix stat effects.

### Game Config, Achievements & Resource Packs
- **Settings & Secret Seeds (`config.json`)** — Edit display, audio, HUD, and hidden options, toggle Secret World Seeds, and edit all raw JSON fields losslessly.
- **Achievements (`achievements.dat` / `achievements-steam.dat`)** — Browse official icons and 11-language names, and toggle or batch unlock/reset achievements for both local and Steam Cloud saves.
- **Favorites, Servers, Controls & Resource Packs** — Manage starred characters/worlds (`favorites.json`), saved servers (`dedServers.dat` / `servers.dat`), keybindings (`input profiles.json`), and local / Steam Workshop resource pack order (`pack.json`).

### Save Library, Backup & Path Guide
- **Unified Save Library** — Browse local folders and **Steam Cloud** saves in one card view with search, favorites, rename (syncing linked `.map` folders), copy, share, and orphan backup recovery.
- **Local ZIP & WebDAV Cloud Backup** — Export or restore bundled save backups locally as `.zip` archives or sync through your own **WebDAV** server, backed by automatic `.bak` safety snapshots on write-back.
- **Built-In Path Guide** — Auto-detects local *Terraria* saves, **Steam Cloud** roots, **tModLoader Mods**, and **Resource Packs** (local & Steam Workshop).

> [!NOTE]
> Exclusive China XD Edition item icons and paper-doll visuals are not rendered.

---

## Default Save Locations

| Platform | Characters (`.plr`) & Worlds (`.wld`) |
| :--- | :--- |
| **Windows (Steam)** | `Documents\My Games\Terraria\Players` & `Worlds` (or `Win + R` → `shell:Personal`) |
| **macOS (Steam)** | `~/Library/Application Support/Terraria/Players` & `Worlds` (`⌘⇧G` in Finder) |
| **Linux (Steam)** | `~/.local/share/Terraria/Players` & `Worlds` |
| **Android (Global)** | `Android/data/com.and.games505.TerrariaPaid/Players` & `Worlds` |
| **Android (China XD)** | `Android/data/com.xd.terraria/[NumericID]/Players` & `Worlds` |
| **iOS / iPadOS** | `Files App > On My iPhone / iPad > Terraria > Players` & `Worlds` |

---

<details>
<summary><strong>For Developers (Tech Stack, Local Build & Third-Party Licenses)</strong></summary>

### Tech Stack

`Vue 3` · `TypeScript` · `Tailwind CSS` · `Tauri v2` · `Capacitor` · `Vitest`

### Local Development

```bash
npm install
npm run dev           # Start web dev server
npm test              # Run unit tests
npm run i18n:check    # Verify locale dictionary parity (add --strict to fail on missing keys)
npm run build         # Production web build
npm run desktop:build # Build desktop Tauri app (Windows / macOS / Linux)
npm run mobile:sync   # Build & sync Android Capacitor project
```

### Third-Party Licenses

- **MIT**: `vue`, `vue-i18n`, `radix-vue`, `tailwindcss`, `tailwindcss-animate`, `tailwind-merge`, `clsx`, `autoprefixer`, `postcss`, `vite`, `vitest`, `vite-plugin-pwa`, `@vitejs/plugin-vue`, `pinyin-pro`, `pngjs`
- **ISC**: `lucide-vue-next`
- **Apache-2.0**: `class-variance-authority`, `typescript`
- **GPL-3.0**: TShock reference data (`public/data/tshock-ref.min.json`, derived from [Pryaxis/TShock](https://github.com/Pryaxis/TShock), see [LICENSES/GPL-3.0.txt](LICENSES/GPL-3.0.txt))

</details>

---

## Credits & References

Inspired by and referencing community tools and documentation:
- [Terrasavr](https://yal.cc/r/terrasavr/) by YellowAfterlife
- [TEdit](https://github.com/TEdit/Terraria-Map-Editor)
- [TShock](https://github.com/Pryaxis/TShock) (GPL-3.0)
- [Official Terraria Wiki](https://terraria.wiki.gg/)
- WeChat Mini Program: 书呆子史莱姆的存档助手

## License & Disclaimer

> [!WARNING]
> Unofficial fan-made tool unaffiliated with Re-Logic or XD Inc. **Always back up your `.plr` and `.wld` files before editing or converting.**

- Original source code is licensed under **[AGPL-3.0](LICENSE)** by **akihofuyuka**.
- TShock command/permission reference data (`public/data/tshock-ref.min.json`) is derived from **[TShock](https://github.com/Pryaxis/TShock)** (`Copyright (c) TShock Contributors 2011-2026`) under **[GPL-3.0](LICENSES/GPL-3.0.txt)** (combined with AGPL-3.0 per Section 13 of both licenses).
- *Terraria* icons, sprites, names, and game data belong to **[Re-Logic](https://re-logic.com/)** (and XD Inc. for the China edition). They are **not** covered by AGPL-3.0 or GPL-3.0 and are included for personal, non-commercial use only. See **[NOTICE](NOTICE)**.
