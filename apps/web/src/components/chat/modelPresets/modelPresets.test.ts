import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";
import { deriveProviderInstanceEntries } from "../../../providerInstances";
import {
  deriveDefaultModelPresets,
  findActivePresetIndex,
  findCyclePreset,
  type ModelPreset,
  type ModelPresetCatalog,
  presetToModelOptions,
  readPresetTraits,
  readSelectionPresetState,
} from "./modelPresets";

const effort = (levels: ReadonlyArray<string>, defaultLevel: string): ProviderOptionDescriptor => ({
  id: "reasoningEffort",
  label: "Reasoning",
  type: "select",
  options: levels.map((id) => ({ id, label: id.toUpperCase() })),
  currentValue: defaultLevel,
});
const fastMode: ProviderOptionDescriptor = { id: "fastMode", label: "Fast", type: "boolean" };
const serviceTier: ProviderOptionDescriptor = {
  id: "serviceTier",
  label: "Service Tier",
  type: "select",
  options: [
    { id: "default", label: "Standard", isDefault: true },
    { id: "priority", label: "Fast" },
  ],
};
const contextWindow: ProviderOptionDescriptor = {
  id: "contextWindow",
  label: "Context",
  type: "select",
  options: [{ id: "200k", label: "200k", isDefault: true }],
};

const codex = ProviderInstanceId.make("codex");

function catalog(
  providers: ReadonlyArray<{
    readonly instanceId: string;
    readonly enabled?: boolean;
    readonly models: ReadonlyArray<{
      readonly slug: string;
      readonly descriptors: ReadonlyArray<ProviderOptionDescriptor>;
    }>;
  }>,
): ModelPresetCatalog {
  const snapshots = providers.map((input): ServerProvider => ({
    instanceId: ProviderInstanceId.make(input.instanceId),
    driver: ProviderDriverKind.make("codex"),
    enabled: input.enabled ?? true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: input.models.map((model) => ({
      slug: model.slug,
      name: model.slug,
      isCustom: false,
      capabilities: { optionDescriptors: model.descriptors },
    })),
    slashCommands: [],
    skills: [],
  }));
  return {
    instanceEntries: deriveProviderInstanceEntries(snapshots),
    modelOptionsByInstance: new Map(
      snapshots.map((snapshot) => [
        snapshot.instanceId,
        snapshot.models.map((model) => ({ slug: model.slug, name: model.name, isCustom: false })),
      ]),
    ),
  };
}

const preset = (model: string, presetEffort: string | null, fast = false): ModelPreset => ({
  id: `${model}:${presetEffort}:${fast}`,
  instanceId: codex,
  model,
  effort: presetEffort,
  fast,
});

describe("deriveDefaultModelPresets", () => {
  it("uses the first enabled instance: three levels around the default, then one for the second model", () => {
    const presets = deriveDefaultModelPresets(
      catalog([
        { instanceId: "off", enabled: false, models: [{ slug: "nope", descriptors: [] }] },
        {
          instanceId: "codex",
          models: [
            {
              slug: "gpt-a",
              descriptors: [effort(["minimal", "low", "medium", "high", "xhigh"], "medium")],
            },
            { slug: "gpt-b", descriptors: [effort(["low", "high"], "high")] },
            { slug: "gpt-c", descriptors: [] },
          ],
        },
      ]),
    );
    expect(presets.map(({ model, effort }) => [model, effort])).toEqual([
      ["gpt-a", "low"],
      ["gpt-a", "medium"],
      ["gpt-a", "high"],
      ["gpt-b", "high"],
    ]);
    expect(new Set(presets.map(({ id }) => id)).size).toBe(presets.length);
  });

  it("clamps the level window at the edges and handles models without reasoning", () => {
    const presets = deriveDefaultModelPresets(
      catalog([
        {
          instanceId: "codex",
          models: [
            { slug: "gpt-a", descriptors: [effort(["low", "medium", "high", "xhigh"], "xhigh")] },
            { slug: "gpt-b", descriptors: [] },
          ],
        },
      ]),
    );
    expect(presets.map(({ model, effort }) => [model, effort])).toEqual([
      ["gpt-a", "medium"],
      ["gpt-a", "high"],
      ["gpt-a", "xhigh"],
      ["gpt-b", null],
    ]);
  });

  it("is empty when no instance offers a model", () => {
    expect(deriveDefaultModelPresets(catalog([{ instanceId: "codex", models: [] }]))).toEqual([]);
  });
});

describe("presetToModelOptions", () => {
  it("sets effort and the fast toggle only", () => {
    expect(
      presetToModelOptions({ effort: "high", fast: true }, [
        effort(["low", "high"], "low"),
        fastMode,
        contextWindow,
      ]),
    ).toEqual([
      { id: "reasoningEffort", value: "high" },
      { id: "fastMode", value: true },
    ]);
  });

  it("maps fast to the service tier and falls back to the default for an effort the model no longer offers", () => {
    const descriptors = [effort(["low", "high"], "low"), serviceTier];
    expect(presetToModelOptions({ effort: "ultra", fast: true }, descriptors)).toEqual([
      { id: "reasoningEffort", value: "low" },
      { id: "serviceTier", value: "priority" },
    ]);
    expect(presetToModelOptions({ effort: "low", fast: false }, descriptors)).toEqual([
      { id: "reasoningEffort", value: "low" },
      { id: "serviceTier", value: "default" },
    ]);
  });

  it("reads an Ultrafast tier as fast", () => {
    const tiers: ProviderOptionDescriptor = {
      ...serviceTier,
      options: [
        ...(serviceTier.type === "select" ? serviceTier.options : []),
        { id: "ultra", label: "Ultrafast" },
      ],
    };
    expect(readPresetTraits([tiers], [{ id: "serviceTier", value: "ultra" }]).fast).toBe(true);
  });

  it("round-trips through readPresetTraits", () => {
    for (const descriptors of [
      [effort(["low", "high"], "low"), fastMode],
      [effort(["low", "high"], "low"), serviceTier],
    ]) {
      for (const traits of [
        { effort: "high", fast: true },
        { effort: "low", fast: false },
      ]) {
        expect(readPresetTraits(descriptors, presetToModelOptions(traits, descriptors))).toEqual(
          traits,
        );
      }
    }
  });
});

describe("readPresetTraits", () => {
  it("reads the model defaults when the selection states nothing", () => {
    expect(readPresetTraits([effort(["low", "high"], "high"), fastMode], undefined)).toEqual({
      effort: "high",
      fast: false,
    });
    expect(readPresetTraits([], undefined)).toEqual({ effort: null, fast: false });
  });
});

describe("preset cycling", () => {
  const presetCatalog = catalog([
    {
      instanceId: "codex",
      models: [
        { slug: "gpt-a", descriptors: [effort(["low", "high"], "low"), fastMode] },
        { slug: "gpt-b", descriptors: [] },
      ],
    },
  ]);
  const state = (model: string, presetEffort: string | null, fast = false) => ({
    instanceId: codex,
    model,
    effort: presetEffort,
    fast,
  });
  const presets = [preset("gpt-a", "low"), preset("gpt-a", "high"), preset("gpt-b", null)];

  it("finds the preset matching model, effort and fast", () => {
    expect(findActivePresetIndex(presetCatalog, presets, state("gpt-a", "high"))).toBe(1);
    expect(findActivePresetIndex(presetCatalog, presets, state("gpt-a", "high", true))).toBe(-1);
  });

  it("matches a preset whose effort the model no longer offers by the effort it applies", () => {
    const stale = [preset("gpt-a", "ultra"), preset("gpt-b", null)];
    expect(findActivePresetIndex(presetCatalog, stale, state("gpt-a", "low"))).toBe(0);
  });

  it("wraps, starts from the matching end when none is active, and skips duplicates", () => {
    expect(findCyclePreset(presetCatalog, presets, state("gpt-b", null), 1)).toBe(presets[0]);
    expect(findCyclePreset(presetCatalog, presets, state("gpt-a", "low"), -1)).toBe(presets[2]);
    expect(findCyclePreset(presetCatalog, presets, state("gpt-a", "low", true), 1)).toBe(
      presets[0],
    );
    expect(findCyclePreset(presetCatalog, presets, state("gpt-a", "low", true), -1)).toBe(
      presets[2],
    );
    const duplicated = [preset("gpt-a", "low"), preset("gpt-a", "low"), preset("gpt-b", null)];
    expect(findCyclePreset(presetCatalog, duplicated, state("gpt-a", "low"), 1)).toBe(
      duplicated[2],
    );
    expect(findCyclePreset(presetCatalog, [], state("gpt-a", "low"), 1)).toBeUndefined();
  });

  it("reads what the session reports for options the selection leaves unset", () => {
    const tierCatalog = catalog([
      {
        instanceId: "codex",
        models: [{ slug: "gpt-a", descriptors: [effort(["low", "high"], "low"), serviceTier] }],
      },
    ]);
    const selection = { instanceId: codex, model: "gpt-a" };
    const reported = {
      ...selection,
      options: [
        { id: "reasoningEffort", value: "high" },
        { id: "serviceTier", value: "priority" },
      ],
    };
    expect(readSelectionPresetState(tierCatalog, selection, reported)).toEqual(
      state("gpt-a", "high", true),
    );
    expect(
      readSelectionPresetState(
        tierCatalog,
        { ...selection, options: [{ id: "reasoningEffort", value: "low" }] },
        reported,
      ),
    ).toEqual(state("gpt-a", "low", true));
    expect(
      readSelectionPresetState(tierCatalog, selection, { ...reported, model: "gpt-b" }),
    ).toEqual(state("gpt-a", "low"));
  });

  it("keeps the implicit fast-mode default over a reported toggle, like the composer", () => {
    expect(
      readSelectionPresetState(
        presetCatalog,
        { instanceId: codex, model: "gpt-a" },
        { instanceId: codex, model: "gpt-a", options: [{ id: "fastMode", value: true }] },
      ),
    ).toEqual(state("gpt-a", "low"));
  });
});
