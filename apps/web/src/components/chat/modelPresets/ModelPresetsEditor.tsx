import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { T, useGT } from "gt-react";
import { useRef } from "react";
import { flushSync } from "react-dom";
import {
  GripVerticalIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
  Undo2Icon,
  ZapIcon,
} from "lucide-react";
import { cn, randomUUID } from "~/lib/utils";
import { Button } from "../../ui/button";
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";
import { Toggle } from "../../ui/toggle";
import { composerFloatingLayerProps } from "../composerEventScope";
import { ProviderInstanceIcon } from "../ProviderInstanceIcon";
import type { ProviderInstanceEntry } from "../../../providerInstances";
import {
  type ModelPreset,
  type ModelPresetCatalog,
  type ModelPresetSelection,
  modelPresetDescriptors,
  presetEffortLabel,
  presetFullModelName,
  readPresetTraits,
  reasoningLevels,
  supportsFastMode,
  type useModelPresets,
} from "./modelPresets";

const DRAG_MODIFIERS = [restrictToVerticalAxis, restrictToFirstScrollableAncestor];

interface ModelChoice {
  readonly key: string;
  readonly entry: ProviderInstanceEntry;
  readonly model: string;
  readonly name: string;
}

const choiceKey = (preset: Pick<ModelPreset, "instanceId" | "model">) =>
  `${preset.instanceId}\n${preset.model}`;

function modelChoiceGroups(catalog: ModelPresetCatalog) {
  return catalog.instanceEntries
    .filter((entry) => entry.enabled && entry.isAvailable)
    .map((entry) => ({
      entry,
      choices: (catalog.modelOptionsByInstance.get(entry.instanceId) ?? [])
        .filter((option) => !option.isUnavailable)
        .map((option): ModelChoice => ({
          key: choiceKey({ instanceId: entry.instanceId, model: option.slug }),
          entry,
          model: option.slug,
          name: option.name,
        })),
    }))
    .filter((group) => group.choices.length > 0);
}

function retargetPreset(
  catalog: ModelPresetCatalog,
  preset: ModelPreset,
  choice: ModelChoice,
): ModelPreset {
  const descriptors = modelPresetDescriptors(catalog, choice.entry.instanceId, choice.model);
  const keepsEffort = reasoningLevels(descriptors).some((level) => level.id === preset.effort);
  return {
    ...preset,
    instanceId: choice.entry.instanceId,
    model: choice.model,
    effort: keepsEffort ? preset.effort : readPresetTraits(descriptors, null).effort,
    fast: preset.fast && supportsFastMode(descriptors),
  };
}

export function ModelPresetsEditor(props: {
  catalog: ModelPresetCatalog;
  current: ModelPresetSelection;
  store: ReturnType<typeof useModelPresets>;
  onDone: () => void;
}) {
  const gt = useGT();
  const { catalog, store } = props;
  const groups = modelChoiceGroups(catalog);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = store.presets.map((preset) => preset.id);
  const replace = (index: number, next: ModelPreset) =>
    store.setPresets(store.presets.map((preset, at) => (at === index ? next : preset)));
  const rowsRef = useRef<HTMLDivElement>(null);
  const removePreset = (index: number) => {
    flushSync(() => store.setPresets(store.presets.filter((_, at) => at !== index)));
    const deleteButtons = rowsRef.current?.querySelectorAll<HTMLElement>(
      "[data-model-preset-delete]",
    );
    deleteButtons?.[Math.min(index, deleteButtons.length - 1)]?.focus();
  };
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    store.setPresets(arrayMove([...store.presets], from, to));
  };
  return (
    <div data-model-presets className="flex w-[min(36rem,calc(100vw-2rem))] flex-col">
      <div className="flex items-center justify-between border-b border-border/70 py-1.5 ps-4 pe-2">
        <h2 className="font-medium text-sm">
          <T>Edit presets</T>
        </h2>
        <Button variant="ghost" size="sm" data-model-presets-done onClick={props.onDone}>
          <T context="finishes editing">Done</T>
        </Button>
      </div>
      <div
        ref={rowsRef}
        data-model-presets-scroll
        className="flex max-h-80 min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain px-2 py-1.5"
      >
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={DRAG_MODIFIERS}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            {store.presets.map((preset, index) => (
              <PresetRow
                key={preset.id}
                catalog={catalog}
                groups={groups}
                preset={preset}
                canRemove={store.presets.length > 1}
                onChange={(next) => replace(index, next)}
                onRemove={() => removePreset(index)}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
      <div className="flex items-center gap-1 border-t border-border/70 px-2 py-1.5">
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            store.setPresets([...store.presets, { id: randomUUID(), ...props.current }])
          }
        >
          <PlusIcon aria-hidden="true" />
          <T>Add preset</T>
        </Button>
        <div className="ms-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" disabled={!store.canUndo} onClick={store.undo}>
            <Undo2Icon aria-hidden="true" />
            <T context="reverts the last edit">Undo</T>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={store.isDefault}
            onClick={store.reset}
            aria-label={gt`Reset presets to defaults`}
          >
            <RotateCcwIcon aria-hidden="true" />
            <T context="restores default presets">Reset</T>
          </Button>
        </div>
      </div>
    </div>
  );
}

function PresetRow(props: {
  catalog: ModelPresetCatalog;
  groups: ReturnType<typeof modelChoiceGroups>;
  preset: ModelPreset;
  canRemove: boolean;
  onChange: (next: ModelPreset) => void;
  onRemove: () => void;
}) {
  const gt = useGT();
  const { catalog, preset } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: preset.id,
  });
  const entry = catalog.instanceEntries.find(
    (candidate) => candidate.instanceId === preset.instanceId,
  );
  const modelName = presetFullModelName(catalog, preset);
  const descriptors = modelPresetDescriptors(catalog, preset.instanceId, preset.model);
  const levels = reasoningLevels(descriptors);
  const effortLabel = presetEffortLabel(descriptors, preset.effort);
  const choices = props.groups.flatMap((group) => group.choices);
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex items-center gap-1.5 rounded-lg bg-popover",
        isDragging && "relative z-10 shadow-md",
      )}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        className="cursor-grab touch-none active:cursor-grabbing"
        {...attributes}
        {...listeners}
        aria-label={gt`Reorder ${{ model: modelName }}`}
      >
        <GripVerticalIcon aria-hidden="true" />
      </Button>
      <div className="min-w-0 flex-1">
        <Select
          value={choiceKey(preset)}
          onValueChange={(key) => {
            const choice = choices.find((candidate) => candidate.key === key);
            if (choice) props.onChange(retargetPreset(catalog, preset, choice));
          }}
        >
          <SelectTrigger variant="ghost" size="sm" aria-label={gt`Model`}>
            <SelectValue>
              <span className="flex min-w-0 items-center gap-2">
                {entry ? (
                  <ProviderInstanceIcon
                    driverKind={entry.driverKind}
                    displayName={entry.displayName}
                    accentColor={entry.accentColor}
                    acpRegistryAgentId={entry.acpRegistryAgentId}
                    acpRegistryIconUrl={entry.acpRegistryIconUrl}
                    className="size-4"
                    iconClassName="size-4"
                  />
                ) : null}
                <span className="truncate">{modelName}</span>
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectPopup
            align="start"
            alignItemWithTrigger={false}
            data-model-picker-option-menu
            {...composerFloatingLayerProps}
          >
            {props.groups.map((group) => (
              <SelectGroup key={group.entry.instanceId}>
                {props.groups.length > 1 ? (
                  <SelectGroupLabel>{group.entry.displayName}</SelectGroupLabel>
                ) : null}
                {group.choices.map((choice) => (
                  <SelectItem key={choice.key} value={choice.key}>
                    <span className="flex min-w-0 items-center gap-2">
                      <ProviderInstanceIcon
                        driverKind={choice.entry.driverKind}
                        displayName={choice.entry.displayName}
                        accentColor={choice.entry.accentColor}
                        acpRegistryAgentId={choice.entry.acpRegistryAgentId}
                        acpRegistryIconUrl={choice.entry.acpRegistryIconUrl}
                        className="size-4"
                        iconClassName="size-4"
                      />
                      <span className="truncate">{choice.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectPopup>
        </Select>
      </div>
      <div className="w-32 shrink-0">
        {levels.length > 0 ? (
          <Select
            value={preset.effort}
            onValueChange={(effort) => {
              if (effort !== null) props.onChange({ ...preset, effort });
            }}
          >
            <SelectTrigger variant="ghost" size="sm" aria-label={gt`Effort`}>
              <SelectValue>
                {effortLabel ?? gt({ context: "no effort picked" })`Default`}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup
              align="start"
              alignItemWithTrigger={false}
              data-model-picker-option-menu
              {...composerFloatingLayerProps}
            >
              {levels.map((level) => (
                <SelectItem key={level.id} value={level.id}>
                  {level.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : null}
      </div>
      <div className="flex size-7 shrink-0 items-center justify-center">
        {supportsFastMode(descriptors) ? (
          <Toggle
            variant="ghost"
            size="sm"
            pressed={preset.fast}
            onPressedChange={(fast) => props.onChange({ ...preset, fast })}
            aria-label={gt`Fast mode for ${{ model: modelName }}`}
          >
            <ZapIcon
              aria-hidden="true"
              className={cn("size-4", preset.fast && "fill-current text-warning")}
            />
          </Toggle>
        ) : null}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={!props.canRemove}
        data-model-preset-delete
        onClick={props.onRemove}
        aria-label={gt`Delete ${{ model: modelName }} preset`}
      >
        <Trash2Icon aria-hidden="true" />
      </Button>
    </div>
  );
}
