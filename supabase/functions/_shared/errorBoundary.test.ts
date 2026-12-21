import { afterEach, describe, expect, it, vi } from "vitest";
import { withErrorBoundary } from "./errorBoundary.ts";

const QA_ORIGIN = "https://qaconnect.goldlandcontracting.ae";

const request = () =>
  new Request("https://example.supabase.co/functions/v1/user-access", {
    method: "POST",
    headers: { Origin: QA_ORIGIN },
  });

describe("withErrorBoundary", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("answers an uncaught handler error with a JSON 500 the browser can read cross-origin", async () => {
    // Arrange
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    // Act
    const response = await withErrorBoundary(request(), async () => {
      throw new Error('relation "sales" does not exist');
    });

    // Assert
    expect(response.status).toBe(500);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(QA_ORIGIN);
    const body = await response.json();
    expect(body.message).toBe(
      "The server hit an unexpected error. Please try again.",
    );
    // Internal details stay in the server log, not the response.
    expect(JSON.stringify(body)).not.toContain("sales");
  });

  it("returns the handler's own response untouched when it succeeds", async () => {
    // Arrange
    const ok = new Response("{}", { status: 201 });

    // Act
    const response = await withErrorBoundary(request(), async () => ok);

    // Assert
    expect(response).toBe(ok);
  });
});
