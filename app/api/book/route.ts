import { NextResponse } from "next/server";
import { createOnlineBooking, readOnlineCatalog, readOnlineSlots, RequestError } from "../../../lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

function failure(error: unknown) {
  if (error instanceof RequestError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
  console.error("Online booking request failed", error);
  return NextResponse.json({ error: "تعذر إتمام العملية. حاول مرة ثانية." }, { status: 500, headers });
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const data = params.has("date") ? await readOnlineSlots(params) : await readOnlineCatalog();
    return NextResponse.json(data, { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new RequestError("بيانات الطلب غير صالحة.");
    return NextResponse.json(await createOnlineBooking(body), { headers });
  } catch (error) {
    return failure(error);
  }
}
