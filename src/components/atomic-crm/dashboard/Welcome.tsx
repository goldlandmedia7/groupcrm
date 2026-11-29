import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Building2, FileCheck2, HardHat, ShieldCheck } from "lucide-react";

export const Welcome = () => (
  <Card className="border-border bg-card shadow-xs">
    <CardHeader className="px-5 py-4 border-b border-border/60">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-base font-semibold text-foreground">
              Group Operations & Executive Overview
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Goldland Contracting LLC · Abbadi Tech Technical Services LLC ·
              Casavera Interiors LLC
            </p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            ISO & UAE Regulatory Compliant
          </span>
        </div>
      </div>
    </CardHeader>
    <CardContent className="px-5 py-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="flex items-start gap-3 p-3 rounded-lg border border-border/40 bg-muted/20">
          <HardHat className="h-4 w-4 text-primary mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-medium text-foreground">
              Project Execution
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Live milestones, engineering site visits, and daily task logs
              updated in real time.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 p-3 rounded-lg border border-border/40 bg-muted/20">
          <FileCheck2 className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-medium text-foreground">
              Authority Approvals
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Submissions tracked across DDA, DEWA, Dubai Municipality, and
              Civil Defence.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 p-3 rounded-lg border border-border/40 bg-muted/20">
          <ShieldCheck className="h-4 w-4 text-primary mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-medium text-foreground">
              Financial Governance
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Commercial quotations with 5% UAE Federal VAT, payment
              certificates, and 10% DLP retention.
            </p>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
);
