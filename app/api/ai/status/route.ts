import { MODEL } from "@/lib/server/ai";
export const dynamic = "force-dynamic";
export async function GET() {
  return Response.json({ configured: !!process.env.ANTHROPIC_API_KEY, model: MODEL });
}
