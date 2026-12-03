import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Branches that are released with a provenance marker: master serves
// production, migration the app-v2-dev stand.
const releaseBranches = ["master", "migration"];

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const marker = JSON.parse(
      await readFile(join(process.cwd(), ".portal-release.json"), "utf8"),
    );
    if (
      !releaseBranches.includes(marker.branch) ||
      !/^[a-f0-9]{40}$/.test(marker.sha)
    )
      throw new Error("Invalid release marker");
    return Response.json(
      { branch: marker.branch, sha: marker.sha },
      { headers },
    );
  } catch {
    return Response.json(
      {
        branch: process.env.NODE_ENV === "development" ? "development" : null,
        sha: null,
      },
      { status: process.env.NODE_ENV === "development" ? 200 : 503, headers },
    );
  }
}
