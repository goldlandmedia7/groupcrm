import { getCorsHeaders } from "./cors.ts";

/**
 * Runs an Edge Function handler and turns any uncaught error into a JSON 500
 * that still carries CORS headers. Without this, the runtime answers an
 * unhandled exception with a bare 500, and the browser reports it as a
 * misleading "No 'Access-Control-Allow-Origin' header" CORS failure instead
 * of showing the real error.
 */
export async function withErrorBoundary(
  req: Request,
  handler: (req: Request) => Promise<Response>,
): Promise<Response> {
  try {
    return await handler(req);
  } catch (error: unknown) {
    console.error("Unhandled Edge Function error", {
      method: req.method,
      url: new URL(req.url).pathname,
      error: error instanceof Error ? error.message : String(error),
    });
    return new Response(
      JSON.stringify({
        status: 500,
        message: "The server hit an unexpected error. Please try again.",
      }),
      {
        status: 500,
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      },
    );
  }
}
