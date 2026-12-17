import { supabaseAdmin } from "@/lib/supabase/admin";
import { castMonitorResponse } from "@/lib/weekly-cast/health";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return castMonitorResponse(request,supabaseAdmin);
}
