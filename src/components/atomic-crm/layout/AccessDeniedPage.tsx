import { Link } from "react-router";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const AccessDeniedPage = () => {
  return (
    <div className="w-full min-h-[60vh] flex items-center justify-center p-6">
      <Card className="max-w-md w-full border-border bg-card">
        <CardContent className="p-6 text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-foreground">
              Access Restricted
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Your current role does not have permission to view this module.
              Contact your Group Administrator if you need access.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <Link to="/my-day" className="inline-flex items-center gap-1.5" />
            }
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to My Day
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};
