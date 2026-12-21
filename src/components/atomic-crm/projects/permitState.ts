/** A permit expiring within this many days is flagged. */
export const PERMIT_WARNING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type PermitState = "expired" | "expiring" | "valid";

export function permitState(
  expiryDate: string | null | undefined,
  now: Date = new Date(),
): PermitState | null {
  if (!expiryDate) return null;
  const expiry = new Date(`${expiryDate}T23:59:59`);
  if (Number.isNaN(expiry.getTime())) return null;
  const daysLeft = (expiry.getTime() - now.getTime()) / DAY_MS;
  if (daysLeft < 0) return "expired";
  return daysLeft <= PERMIT_WARNING_DAYS ? "expiring" : "valid";
}
