import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    const supabaseUrl =
      Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    let dbStatus = "unconfigured";
    let statusCode = 200;

    if (supabaseUrl && serviceKey) {
      try {
        const supabase = createClient(supabaseUrl, serviceKey);
        const { error } = await supabase
          .from("tenants")
          .select("id", { count: "exact", head: true });
        dbStatus = error ? "degraded" : "connected";
        if (error) statusCode = 503;
      } catch {
        dbStatus = "unreachable";
        statusCode = 503;
      }
    }

    return new Response(
      JSON.stringify({
        status: statusCode === 200 ? "ok" : "degraded",
        db: dbStatus,
        timestamp: new Date().toISOString(),
      }),
      {
        status: statusCode,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          ...getCorsHeaders(req),
        },
      },
    );
  });
});
