import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, SlidersHorizontalIcon, ZapIcon } from "lucide-react";
import { use, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "~/lib/utils";
import {
  modelPickerJumpIndexFromCommand,
  resolveShortcutCommand,
  shortcutLabelForCommand,
} from "../../../keybindings";
import { Button } from "../../ui/button";
import { Kbd } from "../../ui/kbd";
import { SharedTooltipTrigger } from "../../ui/shared-tooltip";
import { Switch } from "../../ui/switch";
import { ProviderInstanceIcon } from "../ProviderInstanceIcon";
import { PickerOverviewContext } from "../ProviderModelPicker";
import { type TraitsSelectionInput, useTraitsSelection } from "../TraitsPicker";
import { applyModelPreset, type ModelPresetTarget, presetDisabledReason } from "./applyModelPreset";
import { ModelPresetsEditor } from "./ModelPresetsEditor";
import {
  fastServiceTier,
  findActivePresetIndex,
  isPresetApplied,
  type ModelPreset,
  type ModelPresetSelection,
  modelPresetDescriptors,
  presetEffortLabel,
  presetFullModelName,
  presetModelName,
  readSelectionPresetState,
  useModelPresets,
} from "./modelPresets";

export function ModelPresetsPanel(props: {
  target: ModelPresetTarget;
  traits: TraitsSelectionInput | null;
  keybindings: ResolvedKeybindingsConfig | undefined;
}) {
  const { showAdvanced } = use(PickerOverviewContext);
  const [editing, setEditing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const store = useModelPresets(props.target.catalog);
  const current = readSelectionPresetState(
    props.target.catalog,
    props.target.selection,
    props.target.reportedSelection,
  );
  const switchView = (nextEditing: boolean, focusSelector: string) => {
    flushSync(() => setEditing(nextEditing));
    rootRef.current?.querySelector<HTMLElement>(focusSelector)?.focus();
  };
  return (
    <div ref={rootRef} className="contents">
      {editing ? (
        <ModelPresetsEditor
          catalog={props.target.catalog}
          current={current}
          store={store}
          onDone={() => switchView(false, "[data-model-presets-edit]")}
        />
      ) : (
        <ModelPresetsOverview
          target={props.target}
          traits={props.traits}
          keybindings={props.keybindings}
          presets={store.presets}
          current={current}
          activeIndex={findActivePresetIndex(props.target.catalog, store.presets, current)}
          onEdit={() => switchView(true, "[data-model-presets-done]")}
          onShowAdvanced={showAdvanced}
        />
      )}
    </div>
  );
}

function ModelPresetsOverview(props: {
  target: ModelPresetTarget;
  traits: TraitsSelectionInput | null;
  keybindings: ResolvedKeybindingsConfig | undefined;
  presets: ReadonlyArray<ModelPreset>;
  current: ModelPresetSelection;
  activeIndex: number;
  onEdit: () => void;
  onShowAdvanced: () => void;
}) {
  const { catalog, selection } = props.target;
  const entry = catalog.instanceEntries.find(
    (candidate) => candidate.instanceId === selection.instanceId,
  );
  const descriptors = modelPresetDescriptors(catalog, selection.instanceId, selection.model);
  const effortLabel = presetEffortLabel(descriptors, props.current.effort);
  const nextShortcut = props.keybindings
    ? shortcutLabelForCommand(props.keybindings, "modelPreset.next")
    : null;
  return (
    <div
      data-model-presets
      className="flex w-[min(36rem,calc(100vw-2rem))] flex-col"
      onKeyDown={(event) => {
        const command = props.keybindings
          ? resolveShortcutCommand(event.nativeEvent, props.keybindings, {
              platform: navigator.platform,
              context: { terminalFocus: false, modelPickerOpen: true },
            })
          : null;
        const jumpIndex = modelPickerJumpIndexFromCommand(command ?? "");
        if (jumpIndex !== null) {
          const preset = props.presets[jumpIndex];
          if (!preset || presetDisabledReason(props.target, preset) !== null) return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat && !isPresetApplied(catalog, preset, props.current)) {
            applyModelPreset(props.target, preset);
          }
          return;
        }
        if (event.key.length !== 1 || event.key === " ") return;
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        props.onShowAdvanced();
      }}
    >
      <div className="flex min-w-0 items-center gap-2 px-4 pt-3.5 pb-1">
        {entry ? (
          <ProviderInstanceIcon
            driverKind={entry.driverKind}
            displayName={entry.displayName}
            accentColor={entry.accentColor}
            acpRegistryAgentId={entry.acpRegistryAgentId}
            acpRegistryIconUrl={entry.acpRegistryIconUrl}
            className="size-5"
            iconClassName="size-5"
          />
        ) : null}
        <span className="min-w-0 truncate font-medium text-base">
          {presetFullModelName(catalog, selection)}
        </span>
        {effortLabel ? (
          <span className="shrink-0 text-base text-primary">{effortLabel}</span>
        ) : null}
        {props.traits ? <FastModeSwitch traits={props.traits} /> : null}
      </div>
      <PresetSlider
        target={props.target}
        presets={props.presets}
        current={props.current}
        activeIndex={props.activeIndex}
      />
      <div className="flex min-w-0 items-center gap-2 border-t border-border/70 px-2 py-1.5">
        <Button variant="ghost" size="sm" data-model-presets-edit onClick={props.onEdit}>
          <SlidersHorizontalIcon aria-hidden="true" />
          <T>Edit presets</T>
        </Button>
        <div className="ms-auto flex items-center gap-2">
          {nextShortcut ? (
            <span className="flex items-center gap-1.5 text-muted-foreground text-xs max-sm:hidden pointer-coarse:hidden">
              <Kbd>{nextShortcut}</Kbd>
              <T>Next model</T>
            </span>
          ) : null}
          <Button variant="ghost" size="sm" onClick={props.onShowAdvanced}>
            <T context="opens the full model picker">Advanced</T>
            <ChevronRightIcon aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function FastModeSwitch(props: { traits: TraitsSelectionInput }) {
  const traits = useTraitsSelection(props.traits);
  const toggle = traits.booleanDescriptors.find((descriptor) => descriptor.id === "fastMode");
  const speedSelect = traits.selectDescriptors.find(
    (descriptor) => fastServiceTier(descriptor) !== null,
  );
  const tier = speedSelect ? fastServiceTier(speedSelect) : null;
  if (traits.modelIsUnavailable || (!toggle && !(speedSelect && tier))) return null;
  const checked = toggle
    ? toggle.currentValue === true
    : speedSelect !== undefined && tier !== null && tier.isFast(traits.selectValue(speedSelect));
  const setFast = (next: boolean) => {
    if (toggle) {
      traits.changeBoolean(toggle.id, next);
      return;
    }
    const value = next ? tier?.fast : tier?.standard;
    if (speedSelect && value) traits.changeSelect(speedSelect, value);
  };
  return (
    <label className="ms-auto flex shrink-0 cursor-pointer items-center gap-2 text-sm">
      <ZapIcon
        aria-hidden="true"
        className={cn("size-4", checked ? "fill-current text-warning" : "text-muted-foreground")}
      />
      <T context="response speed">Fast</T>
      <Switch checked={checked} onCheckedChange={setFast} />
    </label>
  );
}

function PresetSlider(props: {
  target: ModelPresetTarget;
  presets: ReadonlyArray<ModelPreset>;
  current: ModelPresetSelection;
  activeIndex: number;
}) {
  const gt = useGT();
  const { catalog } = props.target;
  const count = props.presets.length;
  const edge = `${50 / count}%`;
  const filled = count > 1 && props.activeIndex > 0 ? props.activeIndex / (count - 1) : 0;
  const disabledReasons = props.presets.map((preset) => presetDisabledReason(props.target, preset));
  const enabledIndexes = disabledReasons.flatMap((reason, index) =>
    reason === null ? [index] : [],
  );
  const tabStop = enabledIndexes.includes(props.activeIndex)
    ? props.activeIndex
    : (enabledIndexes[0] ?? props.activeIndex);
  const moveFocus = (group: HTMLElement, from: number, key: string) => {
    const target =
      key === "Home"
        ? enabledIndexes[0]
        : key === "End"
          ? enabledIndexes.at(-1)
          : key === "ArrowRight"
            ? (enabledIndexes.find((index) => index > from) ?? enabledIndexes[0])
            : (enabledIndexes.findLast((index) => index < from) ?? enabledIndexes.at(-1));
    if (target === undefined) return;
    group.querySelectorAll<HTMLElement>("[data-model-preset-dot]")[target]?.focus();
  };
  return (
    <div className="px-2 pt-3 pb-3">
      <div
        role="radiogroup"
        aria-label={gt`Model presets`}
        className="relative grid"
        style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          const dot =
            event.target instanceof HTMLElement
              ? event.target.closest<HTMLElement>("[data-model-preset-dot]")
              : null;
          const from = Number(dot?.dataset.modelPresetDot);
          if (Number.isNaN(from)) return;
          event.preventDefault();
          event.stopPropagation();
          moveFocus(event.currentTarget, from, event.key);
        }}
      >
        {count > 1 ? (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-3 h-0.5 -translate-y-1/2 rounded-full bg-muted-foreground/25"
              style={{ left: edge, right: edge }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-3 h-0.5 -translate-y-1/2 rounded-full bg-primary"
              style={{ left: edge, width: `calc((100% - ${100 / count}%) * ${filled})` }}
            />
          </>
        ) : null}
        {props.presets.map((preset, index) => {
          const active = index === props.activeIndex;
          const reached = props.activeIndex >= 0 && index <= props.activeIndex;
          const name = presetModelName(catalog, preset);
          const disabledReason = disabledReasons[index] ?? null;
          const effort = presetEffortLabel(
            modelPresetDescriptors(catalog, preset.instanceId, preset.model),
            preset.effort,
          );
          return (
            <SharedTooltipTrigger
              key={preset.id}
              label={disabledReason}
              disabled={disabledReason === null}
              render={
                <button
                  type="button"
                  role="radio"
                  data-model-preset-dot={index}
                  data-picker-overview-focus={index === tabStop ? true : undefined}
                  tabIndex={index === tabStop ? 0 : -1}
                  aria-checked={active}
                  aria-disabled={disabledReason !== null}
                  aria-label={[
                    name,
                    effort,
                    preset.fast ? gt({ context: "response speed" })`Fast` : null,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    if (disabledReason !== null) return;
                    if (isPresetApplied(catalog, preset, props.current)) return;
                    applyModelPreset(props.target, preset);
                  }}
                  className="group relative flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-md pb-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                />
              }
            >
              <span className="flex h-6 items-center">
                <span
                  className={cn(
                    "rounded-full",
                    active
                      ? "size-4 border-2 border-primary bg-background"
                      : cn(
                          "size-2.5",
                          reached
                            ? "bg-primary"
                            : "bg-muted-foreground/50 group-hover:bg-muted-foreground",
                        ),
                  )}
                />
              </span>
              <span
                className={cn(
                  "flex max-w-full items-center gap-0.5 truncate font-medium",
                  active ? "text-primary" : "text-foreground",
                )}
              >
                <span className="truncate">{name}</span>
                {preset.fast ? (
                  <ZapIcon aria-hidden="true" className="size-3 shrink-0 fill-current" />
                ) : null}
              </span>
              <span
                className={cn(
                  "min-h-4 max-w-full truncate",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                {effort}
              </span>
            </SharedTooltipTrigger>
          );
        })}
      </div>
    </div>
  );
}
