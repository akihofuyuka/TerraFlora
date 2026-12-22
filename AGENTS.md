# TerraFlora Repository Guidelines

- Sourcery reviews pull requests in this repository. After opening or pushing to a pull request, wait for the `Sourcery review` check to finish, read its summary, and follow the `<agent_instructions>` in it. If no `Sourcery review` check appears within 5 minutes, carry on without it.
- Work on feature branches and merge via PR (`main` is protected; local `.git/hooks/pre-commit` enforces branch & author checks).
- Run `npx vitest run --no-isolate`, `npm run i18n:check`, and `npm run build` before pushing code changes.
- Write all commit messages, PR titles, and PR descriptions in English.
- **Synthetic data only in tests & comments**: Never place real save files, character/world names, Steam IDs, UUIDs, server IPs, raw personal hex dumps, or local machine paths in tests, fixtures, or comments. Use RFC 5737 TEST-NET IPs (`198.51.100.*` / `203.0.113.*`), dummy UUIDs, and generic placeholder names.
- **i18n & data separation**: Never hardcode UI or config-label translations in TypeScript/Vue. Put all user-facing strings in `src/i18n/messages/{zh-CN,en-US}/` (`public/data/` is strictly for official game data dumps and is not synced by Crowdin).
- **UI & platform consistency**: Reuse TerraFlora's shared UI primitives (`<Card>`, `bg-background` grouped panels, `<AppSelect>` instead of native `<select>`) and `@/platform/clipboard` (`copyText`) instead of raw `navigator.clipboard.writeText`.
- **Semantic color tokens**: Use `--tf-*` CSS variables and Tailwind semantic classes (`background`, `card`, `surface`, `muted`, `border`, `foreground`, `foreground-soft`, `muted-foreground`, `ink-subtle`, `primary`, `primary-hover`, `secondary`, `highlight`, `info-*`, `danger-*`) for UI styling instead of hardcoded hex colors or `bg-white`; keep literal hex values only for Canvas 2D (or read via `readThemeRgb` in `@/utils/theme`) and SVG data URLs.
