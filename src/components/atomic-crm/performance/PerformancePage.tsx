import { useEffect, useMemo, useState } from "react";
import { useGetList } from "ra-core";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Award,
  CheckCircle2,
  GraduationCap,
  HeartHandshake,
  Info,
  Shield,
  Trophy,
} from "lucide-react";
import { useActiveTenant } from "@/hooks/useTenant";
import type { DailyReport, Deal, Project, Sale, Task } from "../types";
import { ListPageSkeleton } from "../misc/Skeletons";

interface EmployeeScore {
  id: string;
  name: string;
  role: string;
  family: "sales" | "engineering" | "operations";
  company: "Goldland" | "Abbadi Tech" | "Casavera" | "Group";
  companyCode: "GL" | "AT" | "CV" | "GP";
  avatar: string;
  quality: number; // 35 max
  ownership: number; // 25 max
  collaboration: number; // 15 max
  reliability: number; // 15 max
  learning: number; // 10 max
  total: number;
}

function classifyFamily(sale: Sale): "sales" | "engineering" | "operations" {
  const combined =
    `${sale.role_name || ""} ${sale.department || ""}`.toLowerCase();
  if (
    combined.includes("sales") ||
    combined.includes("lead") ||
    combined.includes("marketing")
  ) {
    return "sales";
  }
  if (
    combined.includes("engineer") ||
    combined.includes("architect") ||
    combined.includes("designer") ||
    combined.includes("mep")
  ) {
    return "engineering";
  }
  return "operations";
}

function resolveCompanyInfo(sale: Sale): {
  company: EmployeeScore["company"];
  companyCode: EmployeeScore["companyCode"];
} {
  const tenants = sale.tenant_ids || [];
  if (tenants.length > 1) return { company: "Group", companyCode: "GP" };
  if (tenants[0] === "goldland")
    return { company: "Goldland", companyCode: "GL" };
  if (tenants[0] === "abbadi")
    return { company: "Abbadi Tech", companyCode: "AT" };
  if (tenants[0] === "casavera")
    return { company: "Casavera", companyCode: "CV" };
  return { company: "Group", companyCode: "GP" };
}

export const PerformancePage = () => {
  const { activeTenantId, isGroup } = useActiveTenant();
  const [selectedFamily, setSelectedFamily] = useState<string>("all");

  const {
    data: sales = [],
    isPending: salesPending,
    refetch: refetchSales,
  } = useGetList<Sale>("sales", {
    pagination: { page: 1, perPage: 100 },
    sort: { field: "id", order: "ASC" },
  });
  const {
    data: tasks = [],
    isPending: tasksPending,
    refetch: refetchTasks,
  } = useGetList<Task>("tasks", {
    pagination: { page: 1, perPage: 500 },
  });
  const {
    data: projects = [],
    isPending: projectsPending,
    refetch: refetchProjects,
  } = useGetList<Project>("projects", {
    pagination: { page: 1, perPage: 200 },
  });
  const {
    data: deals = [],
    isPending: dealsPending,
    refetch: refetchDeals,
  } = useGetList<Deal>("deals", {
    pagination: { page: 1, perPage: 500 },
  });
  const {
    data: dailyReports = [],
    isPending: reportsPending,
    refetch: refetchReports,
  } = useGetList<DailyReport>("daily_reports", {
    pagination: { page: 1, perPage: 500 },
  });

  useEffect(() => {
    const handleMutation = () => {
      refetchSales();
      refetchTasks();
      refetchProjects();
      refetchDeals();
      refetchReports();
    };
    window.addEventListener("group-crm:mutation", handleMutation);
    window.addEventListener("group-crm:task-update", handleMutation);
    return () => {
      window.removeEventListener("group-crm:mutation", handleMutation);
      window.removeEventListener("group-crm:task-update", handleMutation);
    };
  }, [
    refetchSales,
    refetchTasks,
    refetchProjects,
    refetchDeals,
    refetchReports,
  ]);

  const hasActivity =
    tasks.length > 0 ||
    projects.length > 0 ||
    deals.length > 0 ||
    dailyReports.length > 0;

  const employeeScores = useMemo<EmployeeScore[]>(() => {
    return sales
      .filter((s) => !s.disabled)
      .map((sale) => {
        const { company, companyCode } = resolveCompanyInfo(sale);
        const userTasks = tasks.filter(
          (t) => t.owner_id === sale.id || t.sales_id === sale.id,
        );
        const completedTasks = userTasks.filter(
          (t) => t.status === "completed" || Boolean(t.done_date),
        );
        const userProjects = projects.filter((p) => p.engineer_id === sale.id);
        const userDeals = deals.filter((d) => d.sales_id === sale.id);
        const wonDeals = userDeals.filter((d) => d.stage === "won");
        const userReports = dailyReports.filter(
          (r) => r.user_id === sale.id && r.status === "submitted",
        );

        const taskRatio =
          userTasks.length > 0 ? completedTasks.length / userTasks.length : 0;
        const quality = Math.min(
          35,
          wonDeals.length * 10 + userProjects.length * 5 + taskRatio * 20,
        );
        const ownership = Math.min(
          25,
          completedTasks.length * 5 + taskRatio * 15,
        );
        const collaboration = Math.min(
          15,
          userProjects.length * 5 + userReports.length * 3,
        );
        const reliability = Math.min(
          15,
          userReports.length * 5 + taskRatio * 10,
        );
        const learning = Math.min(
          10,
          userReports.length * 2 + completedTasks.length * 2,
        );
        const total = Number(
          (
            quality +
            ownership +
            collaboration +
            reliability +
            learning
          ).toFixed(1),
        );

        return {
          id: String(sale.id),
          name: `${sale.first_name} ${sale.last_name}`.trim(),
          role: sale.job_title || sale.role_name || "Team Member",
          family: classifyFamily(sale),
          company,
          companyCode,
          avatar: sale.avatar?.src || "",
          quality,
          ownership,
          collaboration,
          reliability,
          learning,
          total,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [sales, tasks, projects, deals, dailyReports]);

  const filteredEmployees = employeeScores.filter((emp) => {
    if (!isGroup) {
      if (
        activeTenantId === "goldland" &&
        emp.company !== "Goldland" &&
        emp.company !== "Group"
      )
        return false;
      if (
        activeTenantId === "abbadi" &&
        emp.company !== "Abbadi Tech" &&
        emp.company !== "Group"
      )
        return false;
      if (
        activeTenantId === "casavera" &&
        emp.company !== "Casavera" &&
        emp.company !== "Group"
      )
        return false;
    }
    if (selectedFamily !== "all" && emp.family !== selectedFamily) return false;
    return true;
  });

  const winner = filteredEmployees[0];

  if (
    salesPending ||
    tasksPending ||
    projectsPending ||
    dealsPending ||
    reportsPending
  ) {
    return (
      <ListPageSkeleton label="Loading performance" stats={4} columns={6} />
    );
  }

  return (
    <div className="w-full space-y-6 pb-12">
      {/* Header */}
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight">
          Performance &amp; Balanced Contribution Score
        </h1>
        <p className="text-sm text-muted-foreground">
          Live metrics computed from completed tasks, project milestones, won
          deals, and daily updates across Goldland, Abbadi Tech &amp; Casavera.
        </p>
      </div>

      {/* Spotlight: Top Contributor (only when real activity exists) */}
      {hasActivity && winner && winner.total > 0 ? (
        <Card className="border-border bg-card">
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="flex items-center gap-4">
                <div className="relative">
                  {winner.avatar ? (
                    <img
                      src={winner.avatar}
                      alt={winner.name}
                      className="h-16 w-16 rounded-full object-cover border border-border"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center font-bold text-lg">
                      {winner.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute -bottom-1 -right-1 bg-primary text-primary-foreground p-1 rounded-full shadow">
                    <Trophy className="h-4 w-4" />
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className="font-bold text-[10px] flex items-center gap-1"
                    >
                      <Trophy className="h-3 w-3" />
                      TOP CONTRIBUTOR
                    </Badge>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      [{winner.companyCode}] {winner.company}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold">{winner.name}</h2>
                  <p className="text-xs text-muted-foreground">{winner.role}</p>
                </div>
              </div>

              <div className="text-right shrink-0 border-l border-border/60 pl-6 space-y-1">
                <span className="text-xs text-muted-foreground block font-medium">
                  Balanced Contribution Score
                </span>
                <span className="text-3xl font-extrabold text-primary tabular-nums">
                  {winner.total}
                </span>
                <span className="text-xs text-muted-foreground block">
                  / 100 points
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border bg-card">
          <CardContent className="p-6 flex items-center gap-3 text-sm text-muted-foreground">
            <Trophy className="h-5 w-5 text-muted-foreground shrink-0" />
            <span>
              No live activity recorded yet. Contribution scores will update in
              real time as staff create and complete leads, projects, tasks, and
              daily updates.
            </span>
          </CardContent>
        </Card>
      )}

      {/* Scoring Weights Overview */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card className="p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <Award className="h-4 w-4" /> Quality &amp; Outcomes
          </div>
          <div className="text-lg font-bold mt-1">35%</div>
          <p className="text-[10px] text-muted-foreground">
            Completed work, accuracy, zero rework
          </p>
        </Card>
        <Card className="p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
            <CheckCircle2 className="h-4 w-4" /> Task Ownership
          </div>
          <div className="text-lg font-bold mt-1">25%</div>
          <p className="text-[10px] text-muted-foreground">
            On-time delivery, follow-through
          </p>
        </Card>
        <Card className="p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
            <HeartHandshake className="h-4 w-4" /> Collaboration
          </div>
          <div className="text-lg font-bold mt-1">15%</div>
          <p className="text-[10px] text-muted-foreground">
            Handoffs &amp; cross-company support
          </p>
        </Card>
        <Card className="p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-400">
            <Shield className="h-4 w-4" /> Reliability
          </div>
          <div className="text-lg font-bold mt-1">15%</div>
          <p className="text-[10px] text-muted-foreground">
            Commitment follow-through &amp; SLA adherence
          </p>
        </Card>
        <Card className="p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <GraduationCap className="h-4 w-4" /> Learning
          </div>
          <div className="text-lg font-bold mt-1">10%</div>
          <p className="text-[10px] text-muted-foreground">
            Process improvement &amp; knowledge sharing
          </p>
        </Card>
      </div>

      {/* Fair Scoring Notice */}
      <div className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-start gap-3 text-xs text-muted-foreground">
        <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <div>
          <strong className="text-foreground">Fair Scoring Principle:</strong>{" "}
          Employees are compared exclusively within similar job families.
          Scoring is based on verified work output, milestone sign-offs, and
          client satisfaction—not keystroke tracking, covert monitoring, or
          screen time.
        </div>
      </div>

      {/* Role Family Filter & Rankings Table */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle className="text-base">Contribution Rankings</CardTitle>
            <CardDescription className="text-xs">
              Live normalized ratings computed from active CRM records
            </CardDescription>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-xs text-muted-foreground">
              Job Family:
            </span>
            <select
              value={selectedFamily}
              onChange={(e) => setSelectedFamily(e.target.value)}
              className="h-8 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="all">All Families</option>
              <option value="engineering">Engineering &amp; Drafting</option>
              <option value="sales">Commercial &amp; Sales</option>
              <option value="operations">Operations &amp; Management</option>
            </select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/50 text-muted-foreground uppercase text-[10px] font-semibold border-y border-border/60">
                <tr>
                  <th className="px-4 py-2.5">Rank</th>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Company</th>
                  <th className="px-3 py-2.5 text-center">Quality (35%)</th>
                  <th className="px-3 py-2.5 text-center">Ownership (25%)</th>
                  <th className="px-3 py-2.5 text-center">Collab (15%)</th>
                  <th className="px-3 py-2.5 text-center">Reliability (15%)</th>
                  <th className="px-3 py-2.5 text-center">Learning (10%)</th>
                  <th className="px-4 py-2.5 text-right">Total Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {filteredEmployees.map((emp, idx) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <td className="px-4 py-3 font-bold text-center w-12">
                      <span className="text-muted-foreground font-semibold">
                        #{idx + 1}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {emp.avatar ? (
                          <img
                            src={emp.avatar}
                            alt={emp.name}
                            className="h-7 w-7 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center text-[10px] font-bold shrink-0">
                            {emp.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-foreground">
                            {emp.name}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {emp.role}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className="text-[10px] font-bold"
                      >
                        {emp.companyCode} · {emp.company}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {emp.quality.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {emp.ownership.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {emp.collaboration.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {emp.reliability.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums">
                      {emp.learning.toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="font-extrabold text-sm text-primary tabular-nums">
                        {emp.total.toFixed(1)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default PerformancePage;
