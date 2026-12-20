import type { Factor } from "@supabase/supabase-js";
import { z } from "zod";

import { getSupabaseClient } from "../providers/supabase/supabase";
import { isThisDeviceTrusted } from "./trustedDevice";

/** Six digits from an authenticator app; spaces typed by the user are dropped. */
export const totpCodeSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your app."));

export interface MfaStatus {
  /** The person's role requires two-step login (admins, HR, auditors). */
  requiresMfa: boolean;
  /** "aal2" once the second step has been passed in this session. */
  currentLevel: string | null;
  /** "aal2" when the person has an authenticator that can be asked for. */
  nextLevel: string | null;
  verifiedFactors: Factor[];
  /** This browser was trusted after a code, less than 30 days ago. */
  trustedDevice: boolean;
}

export type MfaStep = "none" | "setup" | "verify";

/** What the app must ask for before showing the CRM. */
export function mfaStep(status: MfaStatus): MfaStep {
  if (status.currentLevel === "aal2" || status.trustedDevice) return "none";
  if (status.nextLevel === "aal2" && status.verifiedFactors.length > 0) {
    return "verify";
  }
  return status.requiresMfa ? "setup" : "none";
}

const verifiedTotp = (factors: Factor[]) =>
  factors.filter(
    (factor) => factor.factor_type === "totp" && factor.status === "verified",
  );

export async function loadMfaStatus(): Promise<MfaStatus> {
  const supabase = getSupabaseClient();
  const [level, requirement, factors] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.rpc("crm_requires_mfa"),
    supabase.auth.mfa.listFactors(),
  ]);
  if (level.error) throw level.error;
  if (requirement.error) throw requirement.error;
  if (factors.error) throw factors.error;
  const verifiedFactors = verifiedTotp(factors.data.all);
  const needsCode =
    level.data.currentLevel !== "aal2" && verifiedFactors.length > 0;
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  return {
    requiresMfa: requirement.data === true,
    currentLevel: level.data.currentLevel,
    nextLevel: level.data.nextLevel,
    verifiedFactors,
    // Only asked when a code would otherwise be needed.
    trustedDevice:
      needsCode && userId ? await isThisDeviceTrusted(userId) : false,
  };
}

export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
}

/** Starts adding an authenticator app. Abandoned earlier attempts are removed first. */
export async function enrollTotp(): Promise<TotpEnrollment> {
  const supabase = getSupabaseClient();
  const existing = await supabase.auth.mfa.listFactors();
  if (existing.error) throw existing.error;
  for (const factor of existing.data.all) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      const { error } = await supabase.auth.mfa.unenroll({
        factorId: factor.id,
      });
      if (error) throw error;
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    // The name people see in their authenticator app.
    issuer: MFA_ISSUER,
    friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16)}`,
  });
  if (error) throw error;
  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

/** Checks a code; on success the session is upgraded to aal2. */
export async function verifyTotp(factorId: string, code: string) {
  const { error } = await getSupabaseClient().auth.mfa.challengeAndVerify({
    factorId,
    code,
  });
  if (error) throw error;
}

export async function removeFactor(factorId: string) {
  const { error } = await getSupabaseClient().auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

export const MFA_STATUS_KEY = "mfa-status";
export const MFA_ISSUER = "Connect – Goldland CRM";
