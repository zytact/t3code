import {
  isReasoningSelect,
  selectableProviderOptionChoices,
} from "@t3tools/client-runtime/model-traits";
import { TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import type {
  ProviderOptionChoice,
  ProviderOptionDescriptor,
  ProviderOptionSelection,
} from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  createModelSelection,
  formatModelSlugName,
  getProviderOptionCurrentValue,
  getProviderOptionDescriptors,
  withImplicitFastModeDefault,
} from "@t3tools/shared/model";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "../../../hooks/useLocalStorage";
import type { AppModelOption } from "../../../modelSelection";
import type { ProviderInstanceEntry } from "../../../providerInstances";
import { getProviderModelCapabilities } from "../../../providerModels";

export const ModelPreset = Schema.Struct({
  id: Schema.String,
  instanceId: ProviderInstanceId,
  model: TrimmedNonEmptyString,
  effort: Schema.NullOr(Schema.String),
  fast: Schema.Boolean,
});
export type ModelPreset = typeof ModelPreset.Type;

export const ModelPresets = Schema.Array(ModelPreset);
export type ModelPresets = typeof ModelPresets.Type;

export const StoredModelPresets = Schema.NullOr(ModelPresets);
export type StoredModelPresets = typeof StoredModelPresets.Type;

export const MODEL_PRESETS_STORAGE_KEY = "t3code:model-presets:v1";

export interface ModelPresetCatalog {
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<AppModelOption>>;
}

export type ModelPresetTraits = Pick<ModelPreset, "effort" | "fast">;
export type ModelPresetSelection = Pick<ModelPreset, "instanceId" | "model"> & ModelPresetTraits;

const MAX_DEFAULT_LEVELS = 3;

export function modelPresetDescriptors(
  catalog: ModelPresetCatalog,
  instanceId: ProviderInstanceId,
  model: string,
): ReadonlyArray<ProviderOptionDescriptor> {
  const entry = catalog.instanceEntries.find((candidate) => candidate.instanceId === instanceId);
  if (!entry) return [];
  return (
    getProviderModelCapabilities(entry.models, model, entry.driverKind).optionDescriptors ?? []
  );
}

function reasoningSelect(descriptors: ReadonlyArray<ProviderOptionDescriptor>) {
  return descriptors.find(isReasoningSelect) ?? null;
}

export function reasoningLevels(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
): ReadonlyArray<ProviderOptionChoice> {
  const select = reasoningSelect(descriptors);
  return select ? selectableProviderOptionChoices(select) : [];
}

function defaultReasoningLevel(descriptors: ReadonlyArray<ProviderOptionDescriptor>) {
  const value = getProviderOptionCurrentValue(reasoningSelect(descriptors));
  return typeof value === "string" ? value : null;
}

export function fastServiceTier(descriptor: ProviderOptionDescriptor) {
  if (descriptor.id !== "serviceTier" || descriptor.type !== "select") return null;
  const fast = descriptor.options.find((option) => option.label === "Fast");
  if (!fast) return null;
  const ultrafast = descriptor.options.find((option) => option.label === "Ultrafast");
  const standard =
    descriptor.options.find((option) => option.id === "default") ??
    descriptor.options.find((option) => option.id !== fast.id && option.id !== ultrafast?.id);
  return {
    fast: fast.id,
    standard: standard?.id ?? null,
    isFast: (value: unknown) =>
      value === fast.id || (ultrafast !== undefined && value === ultrafast.id),
  };
}

function isFastModeToggle(descriptor: ProviderOptionDescriptor) {
  return descriptor.id === "fastMode" && descriptor.type === "boolean";
}

export function supportsFastMode(descriptors: ReadonlyArray<ProviderOptionDescriptor>): boolean {
  return descriptors.some(
    (descriptor) => isFastModeToggle(descriptor) || fastServiceTier(descriptor) !== null,
  );
}

interface ReportedContext {
  readonly selection: Pick<ModelSelection, "instanceId" | "model">;
  readonly reportedSelection: ModelSelection | null | undefined;
}

export function readPresetTraits(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
  options: ReadonlyArray<ProviderOptionSelection> | null | undefined,
  reported?: ReportedContext,
): ModelPresetTraits {
  const caps = { optionDescriptors: descriptors };
  const selections = withImplicitFastModeDefault(caps, options);
  const resolved = getProviderOptionDescriptors({ caps, selections });
  const stated = reported
    ? createModelSelection(reported.selection.instanceId, reported.selection.model, selections)
    : undefined;
  const currentValue = (descriptor: ProviderOptionDescriptor | null | undefined) =>
    getProviderOptionCurrentValue(descriptor, stated, reported?.reportedSelection);
  const fast = resolved.some((descriptor) => {
    if (isFastModeToggle(descriptor)) return currentValue(descriptor) === true;
    const tier = fastServiceTier(descriptor);
    return tier !== null && tier.isFast(currentValue(descriptor));
  });
  const effort = currentValue(reasoningSelect(resolved));
  return { effort: typeof effort === "string" ? effort : null, fast };
}

export function readSelectionPresetState(
  catalog: ModelPresetCatalog,
  selection: ModelSelection,
  reportedSelection?: ModelSelection | null,
): ModelPresetSelection {
  const descriptors = modelPresetDescriptors(catalog, selection.instanceId, selection.model);
  return {
    instanceId: selection.instanceId,
    model: selection.model,
    ...readPresetTraits(descriptors, selection.options, { selection, reportedSelection }),
  };
}

export function presetToModelOptions(
  preset: ModelPresetTraits,
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
): ReadonlyArray<ProviderOptionSelection> {
  const overrides: Array<ProviderOptionSelection> = [];
  const select = reasoningSelect(descriptors);
  const effort =
    select && selectableProviderOptionChoices(select).some((choice) => choice.id === preset.effort)
      ? preset.effort
      : defaultReasoningLevel(descriptors);
  if (select && effort !== null) overrides.push({ id: select.id, value: effort });
  for (const descriptor of descriptors) {
    if (isFastModeToggle(descriptor)) {
      overrides.push({ id: descriptor.id, value: preset.fast });
      continue;
    }
    const tier = fastServiceTier(descriptor);
    const value = preset.fast ? tier?.fast : tier?.standard;
    if (value) overrides.push({ id: descriptor.id, value });
  }
  return overrides;
}

function appliedPresetState(
  catalog: ModelPresetCatalog,
  preset: ModelPreset,
): ModelPresetSelection {
  const descriptors = modelPresetDescriptors(catalog, preset.instanceId, preset.model);
  return {
    instanceId: preset.instanceId,
    model: preset.model,
    ...readPresetTraits(descriptors, presetToModelOptions(preset, descriptors)),
  };
}

function sameSelection(left: ModelPresetSelection, right: ModelPresetSelection) {
  return (
    left.instanceId === right.instanceId &&
    left.model === right.model &&
    left.effort === right.effort &&
    left.fast === right.fast
  );
}

export function isPresetApplied(
  catalog: ModelPresetCatalog,
  preset: ModelPreset,
  current: ModelPresetSelection,
): boolean {
  return sameSelection(appliedPresetState(catalog, preset), current);
}

export function findActivePresetIndex(
  catalog: ModelPresetCatalog,
  presets: ReadonlyArray<ModelPreset>,
  current: ModelPresetSelection,
): number {
  return presets.findIndex((preset) => sameSelection(appliedPresetState(catalog, preset), current));
}

export function findCyclePreset(
  catalog: ModelPresetCatalog,
  presets: ReadonlyArray<ModelPreset>,
  current: ModelPresetSelection,
  direction: 1 | -1,
): ModelPreset | undefined {
  const count = presets.length;
  const activeIndex = findActivePresetIndex(catalog, presets, current);
  const start = activeIndex < 0 ? (direction === 1 ? -1 : 0) : activeIndex;
  for (let step = 1; step <= count; step += 1) {
    const preset = presets[(((start + direction * step) % count) + count) % count];
    if (preset && !sameSelection(appliedPresetState(catalog, preset), current)) return preset;
  }
  return undefined;
}

function findModelOption(
  catalog: ModelPresetCatalog,
  preset: Pick<ModelPreset, "instanceId" | "model">,
) {
  return catalog.modelOptionsByInstance
    .get(preset.instanceId)
    ?.find((candidate) => candidate.slug === preset.model);
}

export function presetModelName(
  catalog: ModelPresetCatalog,
  preset: Pick<ModelPreset, "instanceId" | "model">,
): string {
  const option = findModelOption(catalog, preset);
  return option?.shortName ?? option?.name ?? formatModelSlugName(preset.model);
}

export function presetFullModelName(
  catalog: ModelPresetCatalog,
  preset: Pick<ModelPreset, "instanceId" | "model">,
): string {
  return findModelOption(catalog, preset)?.name ?? formatModelSlugName(preset.model);
}

export function presetEffortLabel(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
  effort: string | null,
): string | null {
  if (effort === null) return null;
  return reasoningLevels(descriptors).find((level) => level.id === effort)?.label ?? null;
}

function defaultLevelWindow(descriptors: ReadonlyArray<ProviderOptionDescriptor>) {
  const levels = reasoningLevels(descriptors);
  if (levels.length === 0) return [null];
  const defaultIndex = Math.max(
    0,
    levels.findIndex((level) => level.id === defaultReasoningLevel(descriptors)),
  );
  const start = Math.min(
    Math.max(0, defaultIndex - 1),
    Math.max(0, levels.length - MAX_DEFAULT_LEVELS),
  );
  return levels.slice(start, start + MAX_DEFAULT_LEVELS).map((level) => level.id);
}

function defaultPreset(
  instanceId: ProviderInstanceId,
  model: string,
  effort: string | null,
): ModelPreset {
  return {
    id: `default:${instanceId}:${model}:${effort ?? ""}`,
    instanceId,
    model,
    effort,
    fast: false,
  };
}

export function deriveDefaultModelPresets(catalog: ModelPresetCatalog): ReadonlyArray<ModelPreset> {
  for (const entry of catalog.instanceEntries) {
    if (!entry.enabled || !entry.isAvailable) continue;
    const models = (catalog.modelOptionsByInstance.get(entry.instanceId) ?? []).filter(
      (option) => !option.isUnavailable,
    );
    const [first, second] = models;
    if (!first) continue;
    const descriptorsOf = (model: string) =>
      modelPresetDescriptors(catalog, entry.instanceId, model);
    return [
      ...defaultLevelWindow(descriptorsOf(first.slug)).map((effort) =>
        defaultPreset(entry.instanceId, first.slug, effort),
      ),
      ...(second
        ? [
            defaultPreset(
              entry.instanceId,
              second.slug,
              defaultReasoningLevel(descriptorsOf(second.slug)),
            ),
          ]
        : []),
    ];
  }
  return [];
}

let undoHistory: ReadonlyArray<StoredModelPresets> = [];
const undoListeners = new Set<() => void>();

function setUndoHistory(next: ReadonlyArray<StoredModelPresets>) {
  undoHistory = next;
  for (const listener of undoListeners) listener();
}

function subscribeUndoHistory(listener: () => void) {
  undoListeners.add(listener);
  return () => {
    undoListeners.delete(listener);
  };
}

const hasUndoHistory = () => undoHistory.length > 0;

function writeStoredPresets(next: StoredModelPresets) {
  writeLocalStorageValue(MODEL_PRESETS_STORAGE_KEY, next, null, StoredModelPresets);
}

function commitStoredPresets(next: StoredModelPresets) {
  const previous = readLocalStorageValue(MODEL_PRESETS_STORAGE_KEY, null, StoredModelPresets);
  if (previous === null && next === null) return;
  setUndoHistory([...undoHistory, previous]);
  writeStoredPresets(next);
}

function undoStoredPresets() {
  const previous = undoHistory.at(-1);
  if (previous === undefined) return;
  setUndoHistory(undoHistory.slice(0, -1));
  writeStoredPresets(previous);
}

export function readModelPresets(catalog: ModelPresetCatalog): ReadonlyArray<ModelPreset> {
  return (
    readLocalStorageValue(MODEL_PRESETS_STORAGE_KEY, null, StoredModelPresets) ??
    deriveDefaultModelPresets(catalog)
  );
}

export function useHasModelPresets(catalog: ModelPresetCatalog) {
  const [stored] = useLocalStorage(MODEL_PRESETS_STORAGE_KEY, null, StoredModelPresets);
  return (stored ?? deriveDefaultModelPresets(catalog)).length > 0;
}

export function useModelPresets(catalog: ModelPresetCatalog) {
  const [stored] = useLocalStorage(MODEL_PRESETS_STORAGE_KEY, null, StoredModelPresets);
  const canUndo = useSyncExternalStore(subscribeUndoHistory, hasUndoHistory, hasUndoHistory);
  return {
    presets: stored ?? deriveDefaultModelPresets(catalog),
    isDefault: stored === null,
    setPresets: (next: ReadonlyArray<ModelPreset>) => commitStoredPresets(next),
    undo: undoStoredPresets,
    canUndo,
    reset: () => commitStoredPresets(null),
  };
}
