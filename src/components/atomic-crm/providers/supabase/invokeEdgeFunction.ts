import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from "@supabase/supabase-js";
import { getSupabaseClient } from "./supabase";

/** An Edge Function refused or failed; `message` is safe to show users. */
export class EdgeFunctionError extends Error {
  constructor(
    message: string,
    /** HTTP status, when the function answered. */
    readonly httpStatus?: number,
    /** The function's own machine-readable status field, if any. */
    readonly status?: string,
  ) {
    super(message);
    this.name = "EdgeFunctionError";
  }
}

async function readErrorBody(
  response: Response,
): Promise<{ message?: string; status?: string }> {
  try {
    const body = (await response.clone().json()) as Record<string, unknown>;
    return {
      message:
        typeof body.message === "string"
          ? body.message
          : typeof body.error === "string"
            ? body.error
            : undefined,
      status: typeof body.status === "string" ? body.status : undefined,
    };
  } catch {
    return {};
  }
}

const FALLBACK_MESSAGES: Record<number, string> = {
  401: "Your session has expired. Please sign in again.",
  403: "You do not have permission to do this.",
  404: "Not found.",
};

/**
 * Invokes an Edge Function with the current session and turns any failure
 * into an EdgeFunctionError carrying the server's own explanation (the
 * default supabase-js error only says "non-2xx status code").
 */
export async function invokeEdgeFunction<T>(
  name: string,
  body: Record<string, unknown>,
  headers?: Record<string, string>,
): Promise<T> {
  const { data, error } = await getSupabaseClient().functions.invoke<T>(name, {
    method: "POST",
    body,
    ...(headers ? { headers } : {}),
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response;
      const details = await readErrorBody(response);
      throw new EdgeFunctionError(
        details.message ??
          FALLBACK_MESSAGES[response.status] ??
          `Request failed (${response.status})`,
        response.status,
        details.status,
      );
    }
    if (error instanceof FunctionsFetchError) {
      throw new EdgeFunctionError(
        "The server could not be reached. Check your connection and try again.",
      );
    }
    if (error instanceof FunctionsRelayError) {
      throw new EdgeFunctionError("The server is unavailable. Try again.");
    }
    throw new EdgeFunctionError(error.message || "Request failed");
  }
  if (data == null) {
    throw new EdgeFunctionError("The server returned no data");
  }
  return data;
}
