---
name: t3-mods
description: Build, review, verify, sync and ship Arnab's web-only T3 Code mods on the `mods` branch of the zytact/t3code fork. Use for any work in this repo, including a tweak to an existing mod, a new mod, rebasing onto a new upstream release, or shipping the build to Windows.
---

# T3 mods

`zytact/t3code` is Arnab's fork of `pingdotgg/t3code` (remote `upstream`). `mods` is a long-lived branch of web-only mods stacked on an upstream release tag. The official T3 desktop app loads the fork's web build through Custom frontend (`mod+k` → Custom frontend, or View → Use Custom Frontend…). The desktop shell and server stay bundled and auto-update underneath it.

## Rules every mod follows

- Change only `apps/web` and client-side code in shared packages. Server, desktop and wire protocol stay upstream's, because the bundled ones run your frontend.
- Keep each mod isolated: new files in a mod-named folder, one-line hooks into upstream files. Every line in an upstream file is a future rebase conflict.
- Persist mod state in the mod's own versioned `localStorage` key (`t3code:<mod>:v1`) through `apps/web/src/hooks/useLocalStorage.ts` with an Effect Schema codec. The bundled desktop decodes client settings with its own `ClientSettingsSchema` and silently drops fields it does not know.
- Give every new keybinding command a default in `DEFAULT_KEYBINDINGS` (`packages/shared/src/keybindings.ts`). The web client merges those defaults itself. The bundled server drops `keybindings.json` entries for commands it does not know, so custom bindings for mod commands only work against a server built from `mods`.
- Push to `origin` only. `mods` never becomes a PR against `upstream`.
- Conventional commits scoped to the mod: `feat(model-presets): add preset slider`, `fix(model-presets): keep fast on cycle`.
- Code follows AGENTS.md and Arnab's global preferences: strict TypeScript, no `any`, no code comments, the repo's `components/ui` primitives and theme tokens so T3 themes still style the mod.

[MODS.md](MODS.md) is the registry: each mod's purpose, files, storage keys and commands. Read it before touching a mod. Update it in the same commit as any mod change.

## Pick the scale

- **Small tweak** to an existing mod: follow the steps below.
- **New mod**: read [new-mod.md](new-mod.md).
- **Upstream sync** after the desktop app updates: read [sync.md](sync.md).
- **Ship to Windows** so Arnab's desktop app picks up the build: read [ship-windows.md](ship-windows.md).

### Small tweak

1. Record the base: `git rev-parse HEAD` before editing.
2. Make the change inside the mod's files from MODS.md.
3. Verify (below).
4. Review against the recorded base (below). Fix every confirmed finding.
5. Update the mod's MODS.md entry if its files, keys or commands changed. Commit, then `git push origin mods`.

## Verify

Done means every item holds:

- `vp run check <changed paths>` passes (format, lint, types, Effect rules). Plain `vp check` and `vp lint` fail on this repo.
- `vp test run <test files of touched modules>` passes.
- The `test-t3-app` skill walked every flow the change affects in the Browser panel, against the worktree's `.t3` state, never `~/.t3/userdata`. Persisted state survives a reload.
- `vp run --filter @t3tools/web build` succeeds. Output: `apps/web/dist`.

This replaces Arnab's global verification skills (such as full-stop) in this repo.

## Review

Required at every scale except an upstream sync with no conflicts. Run the `code-review` skill with:

- Base: the previous `mods` head for a tweak, the upstream tag `mods` sits on for a new mod (`git describe --tags --abbrev=0 --match 'v*'`).
- Standards axis: this repo's AGENTS.md and CLAUDE.md plus Arnab's global preferences.
- Spec axis: the mod's MODS.md entry, or the spec written for a new mod.

Fix confirmed findings before committing.
