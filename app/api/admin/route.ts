import { NextResponse } from "next/server";
import { dateValue, mutate, readDashboard, readStatistics, RequestError, roleFor } from "../../../lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const privateHeaders = { "Cache-Control": "private, no-store" };

function failure(error: unknown) {
  if (error instanceof RequestError) return NextResponse.json({ error: error.message }, { status: error.status, headers: privateHeaders });
  console.error(error);
  return NextResponse.json({ error: "تعذر إتمام العملية. حاول مرة ثانية." }, { status: 500, headers: privateHeaders });
}

export async function GET(request: Request) {
  try {
    const role = await roleFor(request);
    const params = new URL(request.url).searchParams;
    if (params.has("from") || params.has("to")) {
      return NextResponse.json(await readStatistics(params.get("from"), params.get("to"), role), { headers: privateHeaders });
    }
    const date = dateValue(params.get("date"));
    return NextResponse.json(await readDashboard(date, role), { headers: privateHeaders });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const role = await roleFor(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new RequestError("بيانات الطلب غير صالحة.");
    await mutate(body, role);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
