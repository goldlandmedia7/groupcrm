import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { getSupabaseClient } from "../providers/supabase/supabase";

/** How long a trusted browser skips the code (enforced by the database). */
export const TRUST_DAYS = 30;
/** Header the access-management function reads (see _shared/cors.ts). */
export const DEVICE_TRUST_HEADER = "x-crm-device-trust";

const storageKey = (userId: string) => `groupcrm-trusted-device:${userId}`;

export interface TrustedDevice {
  id: string;
  label: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
}

const readToken = (userId: string): string | null => {
  try {
    return window.localStorage.getItem(storageKey(userId));
  } catch {
    return null;
  }
};

const dropToken = (userId: string) => {
  try {
    window.localStorage.removeItem(storageKey(userId));
  } catch {
    // Storage blocked: nothing to remove.
  }
};

/** "Chrome on Windows", shown in the person's list of trusted devices. */
export function describeBrowser(userAgent: string): string {
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "Browser";
  const system = /Windows/.test(userAgent)
    ? "Windows"
    : /iPhone|iPad/.test(userAgent)
      ? "iPhone"
      : /Android/.test(userAgent)
        ? "Android"
        : /Mac OS X/.test(userAgent)
          ? "Mac"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return system ? `${browser} on ${system}` : browser;
}

const sessionUserId = async (): Promise<string> => {
  const { data } = await getSupabaseClient().auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("Sign in first");
  return userId;
};

/** Remembers this browser after the code was entered (session at aal2). */
export async function trustThisDevice(): Promise<void> {
  const userId = await sessionUserId();
  const { data, error } = await getSupabaseClient().rpc(
    "crm_trust_this_device",
    { _label: describeBrowser(navigator.userAgent) },
  );
  if (error) throw error;
  window.localStorage.setItem(storageKey(userId), String(data));
}

/** True when this browser holds a live trust token for this person. */
export async function isThisDeviceTrusted(userId: string): Promise<boolean> {
  const token = readToken(userId);
  if (!token) return false;
  const { data, error } = await getSupabaseClient().rpc(
    "crm_is_trusted_device",
    { _token: token },
  );
  if (error) throw error;
  if (data !== true) dropToken(userId);
  return data === true;
}

/** The header proving a trusted browser to the access-management function. */
export async function deviceTrustHeaders(): Promise<Record<string, string>> {
  // No server configured (demo mode, unit tests): there is no session to
  // trust, and creating a client would throw "supabaseUrl is required".
  if (!isSupabaseBackendAvailable()) return {};
  const { data } = await getSupabaseClient().auth.getSession();
  const userId = data.session?.user.id;
  const token = userId ? readToken(userId) : null;
  return token ? { [DEVICE_TRUST_HEADER]: token } : {};
}

export async function listTrustedDevices(): Promise<TrustedDevice[]> {
  const { data, error } = await getSupabaseClient()
    .from("mfa_trusted_devices")
    .select("id, label, created_at, expires_at, last_used_at")
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as TrustedDevice[];
}

/** Forgets every trusted browser of this person, this one included. */
export async function forgetTrustedDevices(): Promise<void> {
  const userId = await sessionUserId();
  const { error } = await getSupabaseClient().rpc("crm_forget_trusted_devices");
  if (error) throw error;
  dropToken(userId);
}
