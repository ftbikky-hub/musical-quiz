import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { privateImageBucket } from "@/lib/tsum-collection/images";

export const dynamic = "force-dynamic";

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Vary": "Authorization",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(request: Request) {
  const refuse = (status: number) => new Response(null, { status, headers: privateHeaders });
  const token = request.headers.get("authorization");
  if (!token?.startsWith("Bearer ") || token.length > 12000) return refuse(401);
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id)) return refuse(404);

  const owner = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: async () => token.slice(7),
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  const { data: path, error } = await owner.rpc("tsum_image_object", { tsum_id: id });
  if (error || typeof path !== "string" || !/^[0-9a-f]{64}\.webp$/.test(path)) return refuse(404);
  if (!supabaseAdmin) return refuse(503);

  const { data, error: downloadError } = await supabaseAdmin.storage.from(privateImageBucket).download(path, {}, { cache: "no-store" });
  if (downloadError || !data) return refuse(404);
  return new Response(data, { headers: { ...privateHeaders, "Content-Type": "image/webp" } });
}
