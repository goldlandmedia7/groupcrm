import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useAuthProvider, useGetIdentity, useLogout } from "ra-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { initialPasswordSchema } from "../access/accessSchemas";
import {
  MUST_CHANGE_PASSWORD_KEY,
  chooseOwnPassword,
} from "./passwordChangeApi";

/**
 * After someone signs in with a password an admin set, asks them to choose
 * their own before showing the CRM.
 */
export function PasswordChangeGate({ children }: { children: ReactNode }) {
  const mustChange = useAuthProvider()?.getMustChangePassword as
    (() => Promise<boolean>) | undefined;
  if (!mustChange) return <>{children}</>;
  return <PasswordCheck mustChange={mustChange}>{children}</PasswordCheck>;
}

function PasswordCheck({
  mustChange,
  children,
}: {
  mustChange: () => Promise<boolean>;
  children: ReactNode;
}) {
  const { identity } = useGetIdentity();
  const { data } = useQuery({
    queryKey: [MUST_CHANGE_PASSWORD_KEY, identity?.id],
    queryFn: mustChange,
    enabled: identity?.id != null,
    staleTime: Infinity,
  });
  // Never block the CRM on this check: it is a prompt, not a gate on access.
  if (data !== true) return <>{children}</>;
  return <ChoosePasswordScreen />;
}

function ChoosePasswordScreen() {
  const queryClient = useQueryClient();
  const logout = useLogout();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = initialPasswordSchema.safeParse(password);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Choose a stronger password");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await chooseOwnPassword(password);
      await queryClient.invalidateQueries({
        queryKey: [MUST_CHANGE_PASSWORD_KEY],
      });
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Could not save your password",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="size-5 text-primary" />
              <h1 className="text-lg font-semibold">
                Choose your own password
              </h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Your account was set up with a password from your admin. Choose
              one only you know to continue.
            </p>
            <div className="space-y-1">
              <Label htmlFor="own-password">New password</Label>
              <Input
                id="own-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="own-password-confirm">Repeat new password</Label>
              <Input
                id="own-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              At least 10 characters with a letter and a number.
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              Save password
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => void logout()}
            >
              Sign out
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
