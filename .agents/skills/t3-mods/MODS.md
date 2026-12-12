# Mods registry

One entry per mod on `mods`. Rebases and reviews check each entry survives: its files still exist, its hooks into upstream files still apply, its keys and commands still work.

## model-presets

Preset slider in the composer's model picker. A preset is `{ instanceId, model, effort, fast }`. Clicking a dot applies all of it through the picker's own selection path. The header shows the selected model, its effort and a Fast switch. Edit presets panel: reorder by drag, add the current selection, change model or effort, delete (the last row stays), Undo, Reset. Advanced opens the stock picker.

- New files: `apps/web/src/components/chat/modelPresets/`
- Hooks into upstream files:
  - `ProviderModelPicker.tsx`: optional `overview` prop, `PickerOverviewContext`, Advanced state, scroll-lock selector
  - `ComposerControlsBar.tsx`: passes `ModelPresetsPanel` as `overview` when presets exist
  - `useComposerSelection.ts`: `ProviderModelSelectOptions.modelOptions` replaces the pick's options, also on a same-model pick
  - `ChatComposer.tsx`, `ComposerFooterControls.tsx`: `ProviderModelSelectOptions` type, `cycleModelPreset` handle method
  - `composerShortcuts.ts`: routes the two commands
  - `KeybindingsSettings.logic.ts`: command labels and group
  - `packages/contracts/src/keybindings.ts`: the two commands
  - `packages/shared/src/keybindings.ts`: default chords
- Storage: `localStorage` key `t3code:model-presets:v1`. Absent means defaults derived from the first available provider's models.
- Commands: `modelPreset.next` (`mod+shift+.`), `modelPreset.previous` (`mod+shift+,`), both `!terminalFocus`. They work with the picker closed.
- Not done: translation catalogs. New strings render in English, and `vp run i18n:generate` would rewrite thousands of unrelated stale keys.
