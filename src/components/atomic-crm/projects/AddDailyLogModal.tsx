import { useEffect, useRef } from "react";
import { useGetIdentity } from "ra-core";
import {
  Calendar,
  User,
  Users,
  PackageCheck,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProjectDailyLogEntry } from "../types";
import { ModalShell } from "../misc/ModalShell";
import { FormField, SaveError } from "../misc/validation/FormField";
import { controlClass } from "../misc/validation/formErrors";
import { todayInput } from "../misc/validation/fields";
import { useValidatedForm } from "../misc/validation/useValidatedForm";
import { dailyLogSchema } from "./projectItemSchemas";

export type NewDailyLog = Omit<ProjectDailyLogEntry, "id" | "created_at">;

interface AddDailyLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Saves the entry; a rejection keeps the form open with the reason. */
  onSubmit: (log: NewDailyLog) => Promise<void> | void;
}

const FORM_ID = "daily-log";

export const AddDailyLogModal = (props: AddDailyLogModalProps) =>
  props.isOpen ? <DailyLogForm {...props} /> : null;

const DailyLogForm = ({ onClose, onSubmit }: AddDailyLogModalProps) => {
  const { identity } = useGetIdentity();
  const form = useValidatedForm(FORM_ID, dailyLogSchema(), {
    date: todayInput(),
    authorName: identity?.fullName ?? "",
    workSummary: "",
    manpowerCount: "0",
    manpowerBreakdown: "",
    materialsReceived: "",
    weatherCondition: "",
    blockers: "",
  });
  const { errors, bind, setField } = form;

  // Identity arrives after the first render; fill the name once it does.
  const fullName = identity?.fullName;
  const prefilled = useRef(Boolean(identity?.fullName));
  useEffect(() => {
    if (!fullName || prefilled.current) return;
    prefilled.current = true;
    setField("authorName", fullName);
  }, [fullName, setField]);

  const save = form.handleSubmit(async (data) => {
    await onSubmit({
      date: data.date,
      author_id: identity?.id,
      author_name: data.authorName,
      author_role: "Site Engineer",
      work_summary: data.workSummary,
      manpower_count: data.manpowerCount,
      manpower_breakdown: data.manpowerBreakdown || undefined,
      materials_received: data.materialsReceived || undefined,
      weather_site_condition: data.weatherCondition || undefined,
      blockers_or_delays: data.blockers || undefined,
      photos_count: 0,
    });
    onClose();
  });

  return (
    <ModalShell
      id={FORM_ID}
      title="Post site daily log"
      description="Record manpower, materials delivered and site progress."
      onClose={onClose}
    >
      <form noValidate onSubmit={save} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField
            form={form}
            name="date"
            required
            label={
              <>
                <Calendar className="h-3.5 w-3.5" /> Date
              </>
            }
          >
            <input
              type="date"
              max={todayInput()}
              {...bind("date")}
              className={controlClass(errors, "date")}
            />
          </FormField>
          <FormField
            form={form}
            name="authorName"
            required
            label={
              <>
                <User className="h-3.5 w-3.5" /> Logging engineer
              </>
            }
          >
            <input
              type="text"
              maxLength={120}
              {...bind("authorName")}
              className={controlClass(errors, "authorName")}
            />
          </FormField>
        </div>

        <FormField
          form={form}
          name="workSummary"
          required
          label="Work executed today"
        >
          <textarea
            rows={3}
            maxLength={4000}
            placeholder="e.g. Completed MEP first-fix inspection with the consultant"
            {...bind("workSummary")}
            className={controlClass(errors, "workSummary")}
          />
        </FormField>

        <div className="grid grid-cols-3 gap-3">
          <FormField
            form={form}
            name="manpowerCount"
            label={
              <>
                <Users className="h-3.5 w-3.5" /> Manpower
              </>
            }
          >
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              {...bind("manpowerCount")}
              className={controlClass(errors, "manpowerCount")}
            />
          </FormField>
          <FormField
            form={form}
            name="manpowerBreakdown"
            label="Trades breakdown"
            className="col-span-2"
          >
            <input
              type="text"
              maxLength={500}
              placeholder="e.g. 4 joiners, 2 electricians"
              {...bind("manpowerBreakdown")}
              className={controlClass(errors, "manpowerBreakdown")}
            />
          </FormField>
        </div>

        <FormField
          form={form}
          name="materialsReceived"
          label={
            <>
              <PackageCheck className="h-3.5 w-3.5" /> Materials received on
              site
            </>
          }
        >
          <input
            type="text"
            maxLength={1000}
            placeholder="e.g. 20 sheets marine plywood, DEWA meter box"
            {...bind("materialsReceived")}
            className={controlClass(errors, "materialsReceived")}
          />
        </FormField>

        <FormField
          form={form}
          name="weatherCondition"
          label="Weather and site access"
        >
          <input
            type="text"
            maxLength={300}
            placeholder="e.g. Clear, normal site access"
            {...bind("weatherCondition")}
            className={controlClass(errors, "weatherCondition")}
          />
        </FormField>

        <FormField
          form={form}
          name="blockers"
          label={
            <>
              <AlertTriangle className="h-3.5 w-3.5 text-red-400" /> Blockers or
              authority delays
            </>
          }
        >
          <input
            type="text"
            maxLength={1000}
            placeholder="Leave blank if none"
            {...bind("blockers")}
            className={controlClass(errors, "blockers")}
          />
        </FormField>

        <SaveError message={form.saveError} />

        <div className="flex items-center justify-end gap-2.5 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={form.saving}>
            {form.saving ? "Saving…" : "Post daily log"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
};
