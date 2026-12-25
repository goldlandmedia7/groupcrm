/* eslint-disable react-refresh/only-export-components */
import {
  Building2,
  ListChecks,
  Palette,
  RotateCcw,
  Save,
  StickyNote,
  Target,
} from "lucide-react";
import type { RaRecord } from "ra-core";
import {
  EditBase,
  Form,
  useGetList,
  useInput,
  useNotify,
  useTranslate,
} from "ra-core";
import { useCallback, useMemo } from "react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { toSlug } from "@/lib/toSlug";
import { ArrayInput } from "@/components/admin/array-input";
import { AutocompleteInput } from "@/components/admin/autocomplete-input";
import { SimpleFormIterator } from "@/components/admin/simple-form-iterator";
import { TextInput } from "@/components/admin/text-input";

import ImageEditorField from "../misc/ImageEditorField";
import { SectionCard, SectionSubtitle } from "../misc/SectionCard";
import { useActiveSection } from "../misc/useActiveSection";
import {
  useConfigurationContext,
  useConfigurationUpdater,
  type ConfigurationContextValue,
} from "../root/ConfigurationContext";
import { defaultConfiguration } from "../root/defaultConfiguration";
import { SettingsTags } from "./SettingsTags";

const SECTIONS = [
  {
    id: "branding",
    label: "crm.settings.sections.branding",
    fallback: "Branding",
  },
  {
    id: "companies",
    label: "resources.companies.name",
    fallback: "Companies",
  },
  { id: "deals", label: "resources.deals.name", fallback: "Deals" },
  { id: "notes", label: "resources.notes.name", fallback: "Notes" },
  { id: "tasks", label: "resources.tasks.name", fallback: "Tasks" },
  { id: "tags", label: "resources.tags.name", fallback: "Tags" },
];

const SECTION_IDS = SECTIONS.map((section) => section.id);

/** Ensure every item in a { value, label } array has a value (slug from label). */
const ensureValues = (items: { value?: string; label: string }[] | undefined) =>
  items?.map((item) => ({ ...item, value: item.value || toSlug(item.label) }));

type ValidateItemsInUseMessages = {
  duplicate?: (displayName: string, duplicates: string[]) => string;
  inUse?: (displayName: string, inUse: string[]) => string;
  validating?: string;
};

/**
 * Validate that no items were removed if they are still referenced by existing deals.
 * Also rejects duplicate slug values.
 * Returns undefined if valid, or an error message string.
 */
export const validateItemsInUse = (
  items: { value: string; label: string }[] | undefined,
  deals: RaRecord[] | undefined,
  fieldName: string,
  displayName: string,
  messages?: ValidateItemsInUseMessages,
) => {
  if (!items) return undefined;
  // Check for duplicate slugs
  const slugs = items.map((i) => i.value || toSlug(i.label));
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const slug of slugs) {
    if (seen.has(slug)) duplicates.add(slug);
    seen.add(slug);
  }
  if (duplicates.size > 0) {
    const duplicatesList = [...duplicates];
    return (
      messages?.duplicate?.(displayName, duplicatesList) ??
      `Duplicate ${displayName}: ${duplicatesList.join(", ")}`
    );
  }
  // Check that no in-use value was removed (skip if deals haven't loaded)
  if (!deals) return messages?.validating ?? "Validating…";
  const values = new Set(slugs);
  const inUse = [
    ...new Set(
      deals
        .flatMap((deal) => [deal[fieldName]].flat() as string[])
        .filter((value) => value && !values.has(value)),
    ),
  ];
  if (inUse.length > 0) {
    return (
      messages?.inUse?.(displayName, inUse) ??
      `Cannot remove ${displayName} that are still used by deals: ${inUse.join(", ")}`
    );
  }
  return undefined;
};

const getCurrencyChoices = () => {
  const displayNames = new Intl.DisplayNames(
    typeof navigator !== "undefined"
      ? (navigator.languages as string[])
      : ["en"],
    { type: "currency" },
  );
  return Intl.supportedValuesOf("currency").map((code) => ({
    id: code,
    name: `${code} – ${displayNames.of(code)}`,
  }));
};

const transformFormValues = (data: Record<string, any>) => ({
  config: {
    title: data.title,
    lightModeLogo: data.lightModeLogo,
    darkModeLogo: data.darkModeLogo,
    currency: data.currency,
    companySectors: ensureValues(data.companySectors),
    dealCategories: ensureValues(data.dealCategories),
    taskTypes: ensureValues(data.taskTypes),
    dealStages: ensureValues(data.dealStages),
    dealPipelineStatuses: data.dealPipelineStatuses,
    noteStatuses: ensureValues(data.noteStatuses),
  } as ConfigurationContextValue,
});

export const SettingsPage = () => {
  const updateConfiguration = useConfigurationUpdater();
  const notify = useNotify();

  return (
    <EditBase
      resource="configuration"
      id={1}
      mutationMode="pessimistic"
      redirect={false}
      transform={transformFormValues}
      mutationOptions={{
        onSuccess: (data: any) => {
          updateConfiguration(data.config);
          notify("crm.settings.saved");
        },
        onError: () => {
          notify("crm.settings.save_error", {
            type: "error",
          });
        },
      }}
    >
      <SettingsForm />
    </EditBase>
  );
};

SettingsPage.path = "/settings";

const SettingsForm = () => {
  const config = useConfigurationContext();

  const defaultValues = useMemo(
    () => ({
      title: config.title,
      lightModeLogo: { src: config.lightModeLogo },
      darkModeLogo: { src: config.darkModeLogo },
      currency: config.currency,
      companySectors: config.companySectors,
      dealCategories: config.dealCategories,
      taskTypes: config.taskTypes,
      dealStages: config.dealStages,
      dealPipelineStatuses: config.dealPipelineStatuses,
      noteStatuses: config.noteStatuses,
    }),
    [config],
  );

  return (
    <Form defaultValues={defaultValues}>
      <SettingsFormFields />
    </Form>
  );
};

const SettingsFormFields = () => {
  const translate = useTranslate();
  const currencyChoices = useMemo(() => getCurrencyChoices(), []);
  const {
    watch,
    setValue,
    reset,
    formState: { isSubmitting },
  } = useFormContext();

  const dealStages = watch("dealStages");
  const dealPipelineStatuses: string[] = watch("dealPipelineStatuses") ?? [];
  const stageDisplayName = translate("crm.settings.validation.entities.stages");
  const categoryDisplayName = translate(
    "crm.settings.validation.entities.categories",
  );

  const { data: deals } = useGetList("deals", {
    pagination: { page: 1, perPage: 1000 },
  });

  const validateDealStages = useCallback(
    (stages: { value: string; label: string }[] | undefined) =>
      validateItemsInUse(stages, deals, "stage", stageDisplayName, {
        duplicate: (displayName, duplicates) =>
          translate("crm.settings.validation.duplicate", {
            display_name: displayName,
            items: duplicates.join(", "),
          }),
        inUse: (displayName, inUse) =>
          translate("crm.settings.validation.in_use", {
            display_name: displayName,
            items: inUse.join(", "),
          }),
        validating: translate("crm.settings.validation.validating"),
      }),
    [deals, stageDisplayName, translate],
  );

  const validateDealCategories = useCallback(
    (categories: { value: string; label: string }[] | undefined) =>
      validateItemsInUse(categories, deals, "categories", categoryDisplayName, {
        duplicate: (displayName, duplicates) =>
          translate("crm.settings.validation.duplicate", {
            display_name: displayName,
            items: duplicates.join(", "),
          }),
        inUse: (displayName, inUse) =>
          translate("crm.settings.validation.in_use", {
            display_name: displayName,
            items: inUse.join(", "),
          }),
        validating: translate("crm.settings.validation.validating"),
      }),
    [categoryDisplayName, deals, translate],
  );

  const activeSection = useActiveSection(SECTION_IDS);

  return (
    <div className="flex gap-8 mt-4 pb-20">
      {/* Left navigation */}
      <nav className="hidden md:block w-48 shrink-0">
        <div className="sticky top-4 space-y-1">
          <h1 className="mb-2 px-3 text-xl font-bold tracking-tight md:text-2xl">
            {translate("crm.settings.title")}
          </h1>
          {SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              aria-current={activeSection === section.id ? "true" : undefined}
              onClick={() => {
                document
                  .getElementById(section.id)
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
              className={cn(
                "relative block w-full rounded-lg px-3 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                activeSection === section.id &&
                  "bg-primary/10 font-medium text-primary before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary hover:bg-primary/15 hover:text-primary",
              )}
            >
              {translate(section.label, { smart_count: 2 })}
            </button>
          ))}
        </div>
      </nav>

      {/* Main content */}
      <div className="flex-1 min-w-0 max-w-2xl space-y-6">
        {/* Branding */}
        <SectionCard
          id="branding"
          index={0}
          icon={Palette}
          title={translate("crm.settings.sections.branding")}
          description="The app name and the logos shown in the menu and on the login page."
        >
          <TextInput source="title" label="crm.settings.app_title" />
          <div className="flex gap-8">
            <div className="flex flex-col items-center gap-1">
              <p className="text-sm text-muted-foreground">
                {translate("crm.settings.light_mode_logo")}
              </p>
              <ImageEditorField
                source="lightModeLogo"
                width={100}
                height={100}
                linkPosition="bottom"
                backgroundImageColor="#f5f5f5"
              />
            </div>
            <div className="flex flex-col items-center gap-1">
              <p className="text-sm text-muted-foreground">
                {translate("crm.settings.dark_mode_logo")}
              </p>
              <ImageEditorField
                source="darkModeLogo"
                width={100}
                height={100}
                linkPosition="bottom"
                backgroundImageColor="#1a1a1a"
              />
            </div>
          </div>
        </SectionCard>

        {/* Companies */}
        <SectionCard
          id="companies"
          index={1}
          icon={Building2}
          title={translate("resources.companies.name", {
            smart_count: 2,
          })}
          description="Choices offered when you describe an organization."
        >
          <SectionSubtitle>
            {translate("crm.settings.companies.sectors")}
          </SectionSubtitle>
          <ArrayInput source="companySectors" label={false} helperText={false}>
            <SimpleFormIterator disableReordering disableClear>
              <TextInput source="label" label={false} />
            </SimpleFormIterator>
          </ArrayInput>
        </SectionCard>

        {/* Deals */}
        <SectionCard
          id="deals"
          index={2}
          icon={Target}
          title={translate("resources.deals.name", {
            smart_count: 2,
          })}
          description="Currency, pipeline stages and categories used on the leads board."
        >
          <SectionSubtitle>
            {translate("crm.settings.deals.currency")}
          </SectionSubtitle>
          <AutocompleteInput
            source="currency"
            label={false}
            choices={currencyChoices}
            inputText={(choice) => choice?.id}
            modal
          />

          <Separator />

          <SectionSubtitle>
            {translate("crm.settings.deals.stages")}
          </SectionSubtitle>
          <ArrayInput
            source="dealStages"
            label={false}
            helperText={false}
            validate={validateDealStages}
          >
            <SimpleFormIterator disableClear>
              <TextInput source="label" label={false} />
            </SimpleFormIterator>
          </ArrayInput>

          <Separator />

          <SectionSubtitle>
            {translate("crm.settings.deals.pipeline_statuses")}
          </SectionSubtitle>
          <p className="text-sm text-muted-foreground">
            {translate("crm.settings.deals.pipeline_help")}
          </p>
          <div className="flex flex-wrap gap-2">
            {dealStages?.map(
              (stage: { value: string; label: string }, idx: number) => {
                const isSelected = dealPipelineStatuses.includes(stage.value);
                return (
                  <Button
                    key={idx}
                    type="button"
                    variant={isSelected ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      if (isSelected) {
                        setValue(
                          "dealPipelineStatuses",
                          dealPipelineStatuses.filter((s) => s !== stage.value),
                        );
                      } else {
                        setValue("dealPipelineStatuses", [
                          ...dealPipelineStatuses,
                          stage.value,
                        ]);
                      }
                    }}
                  >
                    {stage.label || stage.value}
                  </Button>
                );
              },
            )}
          </div>

          <Separator />

          <SectionSubtitle>
            {translate("crm.settings.deals.categories")}
          </SectionSubtitle>
          <ArrayInput
            source="dealCategories"
            label={false}
            helperText={false}
            validate={validateDealCategories}
          >
            <SimpleFormIterator disableReordering disableClear>
              <TextInput source="label" label={false} />
            </SimpleFormIterator>
          </ArrayInput>
        </SectionCard>

        {/* Notes */}
        <SectionCard
          id="notes"
          index={3}
          icon={StickyNote}
          title={translate("resources.notes.name", {
            smart_count: 2,
          })}
          description="Statuses and colors you can give a note."
        >
          <SectionSubtitle>
            {translate("crm.settings.notes.statuses")}
          </SectionSubtitle>
          <ArrayInput source="noteStatuses" label={false} helperText={false}>
            <SimpleFormIterator inline disableReordering disableClear>
              <TextInput source="label" label={false} className="flex-1" />
              <ColorInput source="color" />
            </SimpleFormIterator>
          </ArrayInput>
        </SectionCard>

        {/* Tasks */}
        <SectionCard
          id="tasks"
          index={4}
          icon={ListChecks}
          title={translate("resources.tasks.name", {
            smart_count: 2,
          })}
          description="The kinds of task people can create."
        >
          <SectionSubtitle>
            {translate("crm.settings.tasks.types")}
          </SectionSubtitle>
          <ArrayInput source="taskTypes" label={false} helperText={false}>
            <SimpleFormIterator disableReordering disableClear>
              <TextInput source="label" label={false} />
            </SimpleFormIterator>
          </ArrayInput>
        </SectionCard>

        {/* Tags */}
        <SettingsTags index={5} />
      </div>

      {/* Sticky save button */}
      <div className="fixed bottom-0 left-0 right-0 border-t bg-background/85 p-4 backdrop-blur-md">
        <div className="max-w-screen-xl mx-auto flex gap-8 px-4">
          <div className="hidden md:block w-48 shrink-0" />
          <div className="flex-1 min-w-0 max-w-2xl flex justify-between">
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                reset({
                  ...defaultConfiguration,
                  lightModeLogo: {
                    src: defaultConfiguration.lightModeLogo,
                  },
                  darkModeLogo: { src: defaultConfiguration.darkModeLogo },
                })
              }
            >
              <RotateCcw className="h-4 w-4 mr-1" />
              {translate("crm.settings.reset_defaults")}
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => window.history.back()}
              >
                {translate("ra.action.cancel")}
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                <Save className="h-4 w-4 mr-1" />
                {isSubmitting
                  ? translate("crm.settings.saving")
                  : translate("ra.action.save")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** A minimal color picker input compatible with ra-core's useInput. */
const ColorInput = ({ source }: { source: string }) => {
  const { field } = useInput({ source });
  return (
    <input
      type="color"
      {...field}
      value={field.value || "#000000"}
      className="w-9 h-9 shrink-0 cursor-pointer appearance-none rounded border bg-transparent p-0.5 [&::-webkit-color-swatch-wrapper]:cursor-pointer [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:cursor-pointer [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-none [&::-moz-color-swatch]:cursor-pointer [&::-moz-color-swatch]:rounded-sm [&::-moz-color-swatch]:border-none"
    />
  );
};
