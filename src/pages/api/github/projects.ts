import type { APIRoute } from "astro";
import { getProjects } from "@/lib/github-projects";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const data = await getProjects({ forceRefresh });

  return Response.json(data, {
    status: 200,
    headers: {
      "cache-control": forceRefresh
        ? "no-store"
        : data.source === "github"
          ? "public, max-age=300, s-maxage=600, stale-while-revalidate=3600"
          : "public, max-age=60, s-maxage=60",
      "x-projects-source": data.source,
    },
  });
};
