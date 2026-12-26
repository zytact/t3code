import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { msg } from "gt-react";
import type { MessageResolver } from "~/i18n/messages";
import { announce } from "~/lib/announce";
import type { ProviderModelSelectOptions } from "../useComposerSelection";
import {
  findCyclePreset,
  type ModelPreset,
  type ModelPresetCatalog,
  modelPresetDescriptors,
  presetEffortLabel,
  presetFullModelName,
  presetToModelOptions,
  readModelPresets,
  readSelectionPresetState,
} from "./modelPresets";

export interface ModelPresetTarget {
  readonly catalog: ModelPresetCatalog;
  readonly selection: ModelSelection;
  readonly reportedSelection: ModelSelection | null | undefined;
  readonly m: MessageResolver;
  readonly onProviderModelSelect: (
    instanceId: ProviderInstanceId,
    model: string,
    options?: ProviderModelSelectOptions,
  ) => void;
  readonly onMultipleModelSelectionsChange: (selections: null) => void;
  readonly getModelDisabledReason: (instanceId: ProviderInstanceId, model: string) => string | null;
}

export function presetDisabledReason(target: ModelPresetTarget, preset: ModelPreset) {
  const entry = target.catalog.instanceEntries.find(
    (candidate) => candidate.instanceId === preset.instanceId,
  );
  const option = target.catalog.modelOptionsByInstance
    .get(preset.instanceId)
    ?.find((candidate) => candidate.slug === preset.model);
  if (!entry?.enabled || !entry.isAvailable || !option || option.isUnavailable) {
    return target.m(msg`This model is not available`);
  }
  return target.getModelDisabledReason(preset.instanceId, preset.model);
}

export function applyModelPreset(target: ModelPresetTarget, preset: ModelPreset) {
  const descriptors = modelPresetDescriptors(target.catalog, preset.instanceId, preset.model);
  const name = [
    presetFullModelName(target.catalog, preset),
    presetEffortLabel(descriptors, preset.effort),
  ]
    .filter(Boolean)
    .join(" ");
  announce(target.m(msg`Model: ${{ name }}`), "model-picker");
  target.onMultipleModelSelectionsChange(null);
  target.onProviderModelSelect(preset.instanceId, preset.model, {
    focusComposer: false,
    optionOverrides: presetToModelOptions(preset, descriptors),
  });
}

export function cycleModelPreset(target: ModelPresetTarget, direction: 1 | -1) {
  const preset = findCyclePreset(
    target.catalog,
    readModelPresets(target.catalog).filter(
      (preset) => presetDisabledReason(target, preset) === null,
    ),
    readSelectionPresetState(target.catalog, target.selection, target.reportedSelection),
    direction,
  );
  if (preset) applyModelPreset(target, preset);
}
