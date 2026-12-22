<div align="center">

<img src="./public/logo.png" alt="TerraFlora Logo" width="88" height="88" />

# TerraFlora

**A fast, 100% local, cross-platform toolbox for *Terraria* players.**  
Edit characters, explore & purify worlds, turn images into in-game pixel art, and manage saves seamlessly across **Web, Windows, macOS, Linux, and Android**.

**English** | [简体中文](./README.zh-CN.md)

[![Online App](https://img.shields.io/badge/Launch-terraflora.top-739CBF?style=flat-square)](https://terraflora.top/)
[![Releases](https://img.shields.io/github/v/release/akihofuyuka/TerraFlora?style=flat-square&color=E598A3)](https://github.com/akihofuyuka/TerraFlora/releases)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-lightgrey?style=flat-square)](LICENSE)

[Try Online](https://terraflora.top/) · [Download PC / Android](https://github.com/akihofuyuka/TerraFlora/releases) · [Features](#features) · [Save Locations](#default-save-locations)

</div>

---

## Why TerraFlora?

- **100% Local & Private** — Everything runs directly on your device. Your saves and images are never uploaded to any server, and the web app works offline (PWA).
- **Web · Windows · macOS · Linux · Android** — Open right in your browser, install the lightweight desktop app (Windows / macOS / Linux), or use the native Android app with **Shizuku** to edit `Android/data` saves directly without root.
- **Multi-Language & Themes** — 11 UI languages (简体中文, English, Deutsch, Español, Français, Italiano, Polski, Português (Brasil), Русский, 日本語, 한국어) with official *Terraria* game item/NPC/buff translations, plus Light / Dark / System modes and 5 color themes.

---

## Features

### Character Editor (`.plr`)
- **Live Dye & Loadout Preview** — Real-time character preview with hair, skin, vanity, armor, accessories, dyes, and transparent PNG avatar export.
- **Full Inventory & Banks** — Edit main inventory, coins, ammo, 3 equipment loadouts, Piggy Bank, Safe, Defender's Forge, and Void Vault.
- **Quality-of-Life Tools** — One-click **Smart God Prefix** (matches each weapon's real damage class), **Max Stack All**, fast multilingual search, stats/buffs editing, Journey Mode full research unlock, and creating new characters from scratch.

### World Editor & Interactive Radar (`.wld`)
- **2D World Map & Tile Radar** — Instantly inspect your entire world and locate **Shimmer**, **Plantera's Bulbs**, **Enchanted Sword Shrines**, or any block, ore, wall, or liquid.
- **One-Click World Cleanup** — **Purify** that last 1% Corruption, Crimson, or Hallow, and clear **death tombstones** (while keeping custom signs/memorials safe via regex exclusions) — all with **one-click Undo**.
- **Complete World Controls** — Edit time, weather, invasions, spawn points, moon & biome backgrounds, Boss/event flags, Bestiary, Town NPCs, Angler quest fish, Journey powers, 37 Secret World Seeds, and search/edit every **chest and sign** across the map.

### Cross-Edition, Version Conversion & Full Map Reveal (`.map`)
- **Multi-Version & Cross-Edition** — Convert `.plr`, `.wld`, and `.map` files across versions (`1.4.4.9` – `1.4.6.2` for worlds; `1.0` – `1.4.6.2` for characters) and between **Global (Steam / Mobile)** and **China XD Edition**, automatically cleaning incompatible items/tiles.
- **One-Click Full Map Reveal** — Generate fully revealed `.map` files straight from a `.wld` world and batch-import them into your characters.

### Pixel Art to World (Stamp Directly into `.wld`)
- **Accurate Block & Paint Matching** — Convert any image into *Terraria* tiles or walls (with built-in presets like **Gemspark Walls** and per-color overrides) and export a full material shopping list.
- **Direct World Stamping** — Drag and place your pixel art right onto the 2D world map preview and write it straight into your `.wld` file (with container overlap warnings and one-click Undo).

### Game Config, Achievements & Resource Packs
- **Settings & Secret Seeds (`config.json`)** — Edit display, audio, HUD, and hidden settings, toggle unlocked Secret World Seeds, and edit all raw JSON fields losslessly.
- **Achievements (`achievements.dat` / `achievements-steam.dat`)** — Browse official icons and 11-language names, toggle or batch unlock/reset achievements for both local and Steam Cloud saves.
- **Favorites, Servers, Controls & Resource Packs** — Manage starred characters/worlds (`favorites.json`), saved servers (`dedServers.dat` / `servers.dat`), keybindings (`input profiles.json`), and local / Steam Workshop resource pack order (`pack.json`).

### Built-In Save Path Guide
- **Auto-Detection & One-Click Open** — Automatically detects local *Terraria* saves, **Steam Cloud** roots, **tModLoader Mods**, and **Resource Packs** (both local and Steam Workshop) on Desktop, and integrates with **Shizuku** and Android's **Open With** chooser on mobile.

> *Note: Exclusive China XD Edition item icons and paper-doll visuals are not rendered.*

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

> **macOS note**: Release builds are not Apple-notarized. If Gatekeeper blocks first launch, run `xattr -cr /Applications/TerraFlora.app` once in Terminal.

---

<details>
<summary><strong>For Developers (Local Build & Third-Party Licenses)</strong></summary>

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

## Credits & References

Inspired by and referencing community tools and documentation:
- [Terrasavr](https://yal.cc/r/terrasavr/) by YellowAfterlife
- [TEdit](https://github.com/TEdit/Terraria-Map-Editor)
- [TShock](https://github.com/Pryaxis/TShock) (GPL-3.0)
- [Official Terraria Wiki](https://terraria.wiki.gg/)
- WeChat Mini Program: 书呆子史莱姆的存档助手

## License & Disclaimer

- Original source code is licensed under **[AGPL-3.0](LICENSE)** by **akihofuyuka**.
- TShock command/permission reference data (`public/data/tshock-ref.min.json`) is derived from **[TShock](https://github.com/Pryaxis/TShock)** (`Copyright (c) TShock Contributors 2011-2026`) under **[GPL-3.0](LICENSES/GPL-3.0.txt)** (combined with AGPL-3.0 per Section 13 of both licenses).
- *Terraria* icons, sprites, names, and game data belong to **[Re-Logic](https://re-logic.com/)** (and XD Inc. for the China edition). They are **not** covered by AGPL-3.0 or GPL-3.0 and are included for personal, non-commercial use only. See **[NOTICE](NOTICE)**.
- Unofficial fan-made tool unaffiliated with Re-Logic or XD Inc. **Always back up your `.plr` and `.wld` files before editing or converting.**
