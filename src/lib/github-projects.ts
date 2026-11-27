import { projects as fallbackProjects } from "@/data/projects";
import { siteConfig } from "@/data/site";

export type ProjectRelation = "owned" | "contributed";

export interface ProjectItem {
  name: string;
  description: string;
  techStack: string[];
  tags: string[];
  category: string;
  cover: string;
  github: string;
  demo: string;
  status: string;
  featured?: boolean;
  stars?: number;
  forks?: number;
  updatedAt?: string;
  language?: string;
  source?: "github" | "fallback";
  relation?: ProjectRelation;
  role?: string;
  contributions?: number;
  repoFullName?: string;
}

export interface ProjectsResult {
  projects: ProjectItem[];
  source: "github" | "fallback";
  owner: string;
  fetchedAt: string | null;
  totalStars: number;
  ownedStars: number;
  totalForks: number;
  ownedCount: number;
  contributedCount: number;
  fallbackReason?: string;
}

interface GitHubRepoApiItem {
  name?: string;
  full_name?: string;
  description?: string | null;
  language?: string | null;
  topics?: string[];
  stargazers_count?: number;
  forks_count?: number;
  fork?: boolean;
  archived?: boolean;
  disabled?: boolean;
  homepage?: string | null;
  html_url?: string;
  pushed_at?: string | null;
  updated_at?: string | null;
}

interface GitHubContributorApiItem {
  login?: string;
  contributions?: number;
}

const DEFAULT_COVER = "/images/project-default.svg";
const SUCCESS_TTL_MS = 10 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;

let memoryCache: {
  expiresAt: number;
  value: ProjectsResult;
} | null = null;

function extractOwnerFromUrl(url: string | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes("github.com")) return "";
    return parsed.pathname.split("/").filter(Boolean)[0] ?? "";
  } catch {
    return "";
  }
}

function extractRepoFullName(url: string | undefined): string {
  if (!url || url === "#") return "";
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes("github.com")) return "";
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length >= 2) {
      return `${segments[0]}/${segments[1].replace(/\.git$/i, "")}`;
    }
    return "";
  } catch {
    return "";
  }
}

export function getGitHubOwner(): string {
  const fromEnv = (import.meta.env?.GITHUB_OWNER ?? process.env.GITHUB_OWNER ?? "").trim();
  if (fromEnv) return fromEnv;
  const socialGithub = siteConfig.socials.find((item) => item.name.toLowerCase() === "github")?.href;
  return extractOwnerFromUrl(socialGithub) || "Marchen-orz";
}

function inferRelation(item: Pick<ProjectItem, "github" | "relation">, siteOwner: string): ProjectRelation {
  if (item.relation === "owned" || item.relation === "contributed") {
    return item.relation;
  }
  const repoOwner = extractOwnerFromUrl(item.github);
  if (repoOwner && repoOwner.toLowerCase() !== siteOwner.toLowerCase()) {
    return "contributed";
  }
  return "owned";
}

function normalizeUrl(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value || value === "#") return "#";
  if (/^https?:\/\//i.test(value)) return value;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(value)) return `https://${value}`;
  return "#";
}

function capitalizeTag(tag: string): string {
  const cleaned = tag.trim();
  if (!cleaned) return "";
  const specialMap: Record<string, string> = {
    ai: "AI",
    ssh: "SSH",
    llm: "LLM",
    mcp: "MCP",
    api: "API",
    cli: "CLI",
    ui: "UI",
    vue: "Vue",
    react: "React",
    astro: "Astro",
    go: "Go",
    golang: "Go",
    typescript: "TypeScript",
    javascript: "JavaScript",
    python: "Python",
    dart: "Dart",
    flutter: "Flutter",
    rust: "Rust",
    wails: "Wails",
    tailwindcss: "Tailwind CSS",
    dotnet: ".NET",
    ".net": ".NET",
    ".net 8": ".NET 8",
    "winui 3": "WinUI 3",
    "c#": "C#",
    "c++": "C++",
    c: "C",
  };
  const key = cleaned.toLowerCase();
  if (specialMap[key]) return specialMap[key];
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function uniqueNonEmpty(items: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const formatted = item ? capitalizeTag(item) : "";
    if (!formatted) continue;
    const key = formatted.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(formatted);
  }
  return result;
}

function inferCategory(repo: GitHubRepoApiItem, fallback?: ProjectItem): string {
  if (fallback?.category) return fallback.category;

  const text = `${repo.name ?? ""} ${repo.description ?? ""} ${(repo.topics ?? []).join(" ")}`.toLowerCase();
  const lang = (repo.language ?? "").toLowerCase();

  if (/\b(ai|llm|agent|copilot|mcp|gpt|rag|prompt)\b/.test(text) || /助手|大模型/.test(text)) {
    return "AI 应用";
  }
  if (["dart", "go", "rust", "c++", "c#", "c", "swift", "kotlin"].includes(lang) || /\b(ssh|desktop|cli|wails|flutter|tauri|electron|winui)\b/.test(text)) {
    return "桌面与效率";
  }
  if (["vue", "astro", "typescript", "javascript", "html", "css", "svelte"].includes(lang) || /\b(blog|web|frontend|vite|next)\b/.test(text)) {
    return "前端实验";
  }
  if (["python", "shell"].includes(lang) || /\b(automation|spider|bot|script|crawler|checkin)\b/.test(text) || /脚本|自动|签到|预约|抢号/.test(text)) {
    return "自动化工具";
  }
  return "开源项目";
}

function inferStatus(repo: GitHubRepoApiItem, fallback?: ProjectItem): string {
  if (repo.archived) return "已归档";
  const lastTouch = repo.pushed_at ?? repo.updated_at;
  if (lastTouch) {
    const daysAgo = (Date.now() - new Date(lastTouch).getTime()) / 86400000;
    if (Number.isFinite(daysAgo) && daysAgo <= 180) return "维护中";
  }
  return fallback?.status ?? "已发布";
}

function normalizeFallbackItem(item: ProjectItem, owner: string): ProjectItem {
  const relation = inferRelation(item, owner);
  const repoFullName = item.repoFullName || extractRepoFullName(item.github) || undefined;
  return {
    ...item,
    tags: item.tags?.length ? item.tags : item.techStack,
    techStack: item.techStack?.length ? item.techStack : item.tags ?? [],
    cover: item.cover || DEFAULT_COVER,
    demo: normalizeUrl(item.demo),
    stars: typeof item.stars === "number" ? item.stars : 0,
    forks: typeof item.forks === "number" ? item.forks : 0,
    relation,
    role: item.role ?? (relation === "contributed" ? "开源贡献" : undefined),
    contributions: typeof item.contributions === "number" ? item.contributions : undefined,
    repoFullName,
    source: "fallback",
  };
}

function buildResultMeta(projects: ProjectItem[]) {
  const owned = projects.filter((item) => item.relation !== "contributed");
  const contributed = projects.filter((item) => item.relation === "contributed");
  return {
    totalStars: projects.reduce((sum, item) => sum + (item.stars ?? 0), 0),
    ownedStars: owned.reduce((sum, item) => sum + (item.stars ?? 0), 0),
    totalForks: projects.reduce((sum, item) => sum + (item.forks ?? 0), 0),
    ownedCount: owned.length,
    contributedCount: contributed.length,
  };
}

function buildFallbackResult(owner: string, reason?: string): ProjectsResult {
  const normalized = (fallbackProjects as ProjectItem[]).map((item) => normalizeFallbackItem(item, owner));
  return {
    projects: normalized,
    source: "fallback",
    owner,
    fetchedAt: null,
    ...buildResultMeta(normalized),
    fallbackReason: reason,
  };
}

function mapRepoToProject(
  repo: GitHubRepoApiItem,
  siteOwner: string,
  fallback?: ProjectItem,
  liveContributions?: number,
): ProjectItem {
  const name = (fallback?.name ?? repo.name ?? "Untitled").trim();
  const repoDesc = (repo.description ?? "").trim();
  const fallbackDesc = (fallback?.description ?? "").trim();
  const fallbackHasZh = /[\u4e00-\u9fa5]/.test(fallbackDesc);
  const repoHasZh = /[\u4e00-\u9fa5]/.test(repoDesc);
  const description =
    fallbackDesc &&
    (!repoDesc ||
      repoDesc.toLowerCase() === name.toLowerCase() ||
      repoDesc.length < 18 ||
      (fallbackHasZh && !repoHasZh))
      ? fallbackDesc
      : repoDesc || fallbackDesc || "开源仓库，点击查看源码与文档。";

  const topics = Array.isArray(repo.topics) ? repo.topics : [];
  const techStack = uniqueNonEmpty([
    ...(fallback?.techStack ?? []),
    repo.language,
    ...topics.slice(0, 3),
  ]).slice(0, 4);

  const tags = uniqueNonEmpty([
    ...(fallback?.tags ?? []),
    repo.language,
    ...topics,
  ]).slice(0, 6);

  const demoFromRepo = normalizeUrl(repo.homepage);
  const demoFromFallback = normalizeUrl(fallback?.demo);
  const demo = demoFromFallback !== "#" ? demoFromFallback : demoFromRepo;
  const updatedAt = repo.pushed_at ?? repo.updated_at ?? fallback?.updatedAt;
  const github = repo.html_url || fallback?.github || "#";
  const relation = inferRelation({ github, relation: fallback?.relation }, siteOwner);
  const repoFullName = repo.full_name || fallback?.repoFullName || extractRepoFullName(github) || undefined;
  const contributions =
    typeof liveContributions === "number" && liveContributions > 0
      ? liveContributions
      : fallback?.contributions;

  return {
    name,
    description,
    techStack: techStack.length ? techStack : ["GitHub"],
    tags: tags.length ? tags : techStack.length ? techStack : ["GitHub"],
    category: inferCategory(repo, fallback),
    cover: fallback?.cover || DEFAULT_COVER,
    github,
    demo,
    status: inferStatus(repo, fallback),
    featured: fallback?.featured ?? ((repo.stargazers_count ?? 0) >= 3),
    stars: typeof repo.stargazers_count === "number" ? repo.stargazers_count : (fallback?.stars ?? 0),
    forks: typeof repo.forks_count === "number" ? repo.forks_count : (fallback?.forks ?? 0),
    updatedAt: updatedAt ?? undefined,
    language: repo.language ?? undefined,
    relation,
    role: fallback?.role ?? (relation === "contributed" ? "开源贡献" : undefined),
    contributions,
    repoFullName,
    source: "github",
  };
}

async function fetchExternalProject(
  fallback: ProjectItem,
  siteOwner: string,
  headers: Record<string, string>,
): Promise<ProjectItem> {
  const fullName = extractRepoFullName(fallback.github);
  if (!fullName) {
    return normalizeFallbackItem(fallback, siteOwner);
  }

  try {
    const repoUrl = `https://api.github.com/repos/${fullName}`;
    const contributorsUrl = `https://api.github.com/repos/${fullName}/contributors?per_page=50`;

    const [repoRes, contributorsRes] = await Promise.allSettled([
      fetch(repoUrl, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
      fetch(contributorsUrl, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    ]);

    if (repoRes.status !== "fulfilled" || !repoRes.value.ok) {
      return normalizeFallbackItem(fallback, siteOwner);
    }

    const repoPayload = (await repoRes.value.json()) as GitHubRepoApiItem;
    if (!repoPayload?.name) {
      return normalizeFallbackItem(fallback, siteOwner);
    }

    let liveContributions: number | undefined;
    if (contributorsRes.status === "fulfilled" && contributorsRes.value.ok) {
      const contributorsPayload = (await contributorsRes.value.json()) as unknown;
      if (Array.isArray(contributorsPayload)) {
        const matched = (contributorsPayload as GitHubContributorApiItem[]).find(
          (entry) => entry?.login?.toLowerCase() === siteOwner.toLowerCase(),
        );
        if (typeof matched?.contributions === "number" && matched.contributions > 0) {
          liveContributions = matched.contributions;
        }
      }
    }

    return mapRepoToProject(repoPayload, siteOwner, fallback, liveContributions);
  } catch {
    return normalizeFallbackItem(fallback, siteOwner);
  }
}

export async function getProjects(options: { forceRefresh?: boolean } = {}): Promise<ProjectsResult> {
  const owner = getGitHubOwner();
  const now = Date.now();

  if (!options.forceRefresh && memoryCache && memoryCache.expiresAt > now) {
    return memoryCache.value;
  }

  const token = (import.meta.env?.GITHUB_TOKEN ?? process.env.GITHUB_TOKEN ?? "").trim();
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": "Marchen-Personal-Site/1.0",
    "x-github-api-version": "2022-11-28",
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }

  const curatedList = fallbackProjects as ProjectItem[];
  const externalEntries = curatedList
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => inferRelation(item, owner) === "contributed");

  try {
    const endpoint = `https://api.github.com/users/${encodeURIComponent(owner)}/repos?per_page=100&sort=updated&type=owner`;
    const [ownResponse, externalResults] = await Promise.all([
      fetch(endpoint, {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }),
      Promise.all(externalEntries.map(({ item }) => fetchExternalProject(item, owner, headers))),
    ]);

    if (!ownResponse.ok) {
      const fallback = buildFallbackResult(owner, `GitHub API ${ownResponse.status}`);
      memoryCache = { expiresAt: now + FAILURE_TTL_MS, value: fallback };
      return fallback;
    }

    const payload = (await ownResponse.json()) as unknown;
    if (!Array.isArray(payload)) {
      const fallback = buildFallbackResult(owner, "GitHub API 返回格式异常");
      memoryCache = { expiresAt: now + FAILURE_TTL_MS, value: fallback };
      return fallback;
    }

    const ownRepos = (payload as GitHubRepoApiItem[]).filter(
      (repo) => Boolean(repo?.name) && !repo.fork && !repo.disabled && repo.name?.toLowerCase() !== owner.toLowerCase(),
    );

    if (ownRepos.length === 0) {
      const fallback = buildFallbackResult(owner, "未读取到公开原创仓库");
      memoryCache = { expiresAt: now + FAILURE_TTL_MS, value: fallback };
      return fallback;
    }

    const ownedFallbackMap = new Map<string, { item: ProjectItem; index: number }>();
    curatedList.forEach((item, index) => {
      if (inferRelation(item, owner) === "owned") {
        const fullName = extractRepoFullName(item.github).toLowerCase();
        const shortName = item.name.trim().toLowerCase();
        if (fullName) ownedFallbackMap.set(fullName, { item, index });
        ownedFallbackMap.set(`${owner.toLowerCase()}/${shortName}`, { item, index });
      }
    });

    const newlyDiscovered: ProjectItem[] = [];
    const matchedCurated: Array<{ index: number; item: ProjectItem }> = [];

    for (const repo of ownRepos) {
      const fullKey = (repo.full_name ?? `${owner}/${repo.name ?? ""}`).trim().toLowerCase();
      const matched = ownedFallbackMap.get(fullKey);
      const mapped = mapRepoToProject(repo, owner, matched?.item);
      if (matched) {
        matchedCurated.push({ index: matched.index, item: mapped });
      } else {
        newlyDiscovered.push(mapped);
      }
    }

    externalEntries.forEach(({ index }, idx) => {
      matchedCurated.push({ index, item: externalResults[idx] });
    });

    newlyDiscovered.sort((a, b) => {
      const starDiff = (b.stars ?? 0) - (a.stars ?? 0);
      if (starDiff !== 0) return starDiff;
      return new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime();
    });

    matchedCurated.sort((a, b) => a.index - b.index);

    const merged = [
      ...newlyDiscovered,
      ...matchedCurated.map((entry) => entry.item),
    ];

    const result: ProjectsResult = {
      projects: merged,
      source: "github",
      owner,
      fetchedAt: new Date().toISOString(),
      ...buildResultMeta(merged),
    };

    memoryCache = { expiresAt: now + SUCCESS_TTL_MS, value: result };
    return result;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "网络请求失败";
    const fallback = buildFallbackResult(owner, reason);
    memoryCache = { expiresAt: now + FAILURE_TTL_MS, value: fallback };
    return fallback;
  }
}
