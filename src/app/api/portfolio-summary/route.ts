import { NextResponse } from "next/server";
import { currentSession } from "@/modules/authentication/access";
import { allowsAccess } from "@/modules/authentication/policy";
import { currentPortfolioSummary } from "@/modules/portfolio-transfer/portfolio-summary";

export async function GET() {
  const session = await currentSession();
  if (!allowsAccess(session, true)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  const summary = await currentPortfolioSummary();
  return new NextResponse(JSON.stringify(summary, null, 2) + "\n", {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="portfolio-summary-v1.json"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
