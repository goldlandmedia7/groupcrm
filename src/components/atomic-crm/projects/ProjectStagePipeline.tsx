import { GitCommitHorizontal } from "lucide-react";
import { CountUp } from "../misc/CountUp";
import { PROJECT_STAGES } from "./projectStages";

interface ProjectStagePipelineProps {
  /** Projects (not cancelled) at each stage, by stage id. */
  counts: Record<string, number>;
  selected: string;
  onSelect: (stageId: string) => void;
}

/**
 * Where projects sit in the eight-stage workflow, as one column per stage, so
 * a pile-up (many projects waiting at one stage) stands out. A column filters
 * the list to that stage.
 */
export const ProjectStagePipeline = ({
  counts,
  selected,
  onSelect,
}: ProjectStagePipelineProps) => {
  const highest = Math.max(1, ...PROJECT_STAGES.map((s) => counts[s.id] ?? 0));
  const total = PROJECT_STAGES.reduce((sum, s) => sum + (counts[s.id] ?? 0), 0);

  return (
    <section
      aria-labelledby="project-stage-pipeline"
      className="rounded-lg border border-border bg-card p-4"
    >
      <div className="mb-3 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
        <h2
          id="project-stage-pipeline"
          className="flex items-center gap-1.5 text-sm font-semibold"
        >
          <GitCommitHorizontal className="h-4 w-4 text-muted-foreground" />
          Stage pipeline
        </h2>
        <p className="text-xs text-muted-foreground">
          {total} {total === 1 ? "project" : "projects"} across the eight stages
          · click a stage to list it
        </p>
      </div>
      <ol className="grid grid-cols-8 items-end gap-1.5 sm:gap-3">
        {PROJECT_STAGES.map((stage, index) => {
          const count = counts[stage.id] ?? 0;
          const isSelected = selected === stage.id;
          const height = count === 0 ? 0 : Math.max(6, (count / highest) * 100);
          return (
            <li key={stage.id} className="min-w-0">
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={`${stage.order}. ${stage.label}: ${count} ${count === 1 ? "project" : "projects"}`}
                title={`${stage.order}. ${stage.label}: ${count} · ${stage.description}`}
                onClick={() => onSelect(isSelected ? "all" : stage.id)}
                className={`group flex w-full flex-col items-center gap-1 rounded-md px-0.5 py-1 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-primary/10 ring-1 ring-primary/40"
                    : "hover:bg-muted/50"
                }`}
              >
                <span className="text-xs font-semibold tabular-nums">
                  <CountUp value={count} />
                </span>
                <span
                  aria-hidden="true"
                  className="flex h-20 w-full max-w-10 items-end overflow-hidden rounded-t bg-muted/60"
                >
                  <span
                    className="insight-column block w-full rounded-t bg-primary transition-[height] duration-300 group-hover:opacity-90"
                    style={{
                      height: `${height}%`,
                      animationDelay: `${index * 45}ms`,
                    }}
                  />
                </span>
                <span className="w-full truncate text-center text-[10px] leading-tight text-muted-foreground sm:text-[11px]">
                  <span className="font-semibold text-foreground">
                    {stage.order}
                  </span>
                  <span className="hidden sm:inline"> {stage.label}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
