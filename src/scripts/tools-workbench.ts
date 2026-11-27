import QRCode from "qrcode";
import { diffChars, diffLines } from "diff";
import * as prettier from "prettier/standalone";
import * as parserBabel from "prettier/plugins/babel";
import * as parserEstree from "prettier/plugins/estree";
import * as parserHtml from "prettier/plugins/html";
import * as parserMarkdown from "prettier/plugins/markdown";
import * as parserPostcss from "prettier/plugins/postcss";
import * as parserTypescript from "prettier/plugins/typescript";
import * as parserYaml from "prettier/plugins/yaml";
import { format as formatSql } from "sql-formatter";

// Lightweight pure-JS MD5 implementation so hashing always works even outside secure contexts.
function md5Hex(bytes: Uint8Array): string {
  const k = new Uint32Array([
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
  ]);
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  const bitLen = bytes.length * 8;
  const paddedLen = ((bytes.length + 8) >> 6) * 64 + 64;
  const buffer = new Uint8Array(paddedLen);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;
  const view = new DataView(buffer.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const m = new Uint32Array(16);
    for (let j = 0; j < 16; j += 1) m[j] = view.getUint32(offset + j * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i += 1) {
      let f = 0;
      let g = 0;
      if (i < 16) {
        f = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        f = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        f = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const sum = (A + f + k[i] + m[g]) >>> 0;
      const rot = (sum << s[i]) | (sum >>> (32 - s[i]));
      A = D;
      D = C;
      C = B;
      B = (B + rot) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return Array.from(out, (b) => b.toString(16).padStart(2, "0")).join("");
}

type PromptEntry = {
  id: string;
  title: string;
  category: string;
  content: string;
  note: string;
};

const DEFAULT_PROMPTS: PromptEntry[] = [
  {
    id: "code-review",
    title: "代码审查专家",
    category: "开发",
    content: "请作为资深 {{language}} 工程师审查下面的代码，重点指出潜在 Bug、边界条件、安全隐患与性能瓶颈，并给出可直接落地的重构建议：\n\n{{code}}",
    note: "适合提交 PR 前快速过一遍关键改动。",
  },
  {
    id: "tech-design",
    title: "技术方案拆解",
    category: "架构",
    content: "围绕需求「{{requirement}}」，请输出简洁的技术设计方案：1. 核心数据流与模块划分 2. 关键接口契约 3. 异常与兜底策略 4. 分阶段实施清单。",
    note: "开始写复杂功能前用来对齐边界与风险。",
  },
  {
    id: "bug-triage",
    title: "报错定位与排查",
    category: "开发",
    content: "以下是在 {{env}} 环境中出现的错误日志：\n{{error}}\n请列出最可能的 3 个根因（按概率排序），并给出每项对应的最小验证命令和修复方案。",
    note: "快速缩小排查范围，减少盲猜。",
  },
  {
    id: "article-polish",
    title: "技术文章润色",
    category: "写作",
    content: "请帮我润色下面的技术笔记，保持准确、克制、有可读性的中文表达，不要过度夸张，优化小标题层级并补充一段 60 字以内的导语：\n\n{{content}}",
    note: "整理博客文章和周报时非常顺手。",
  },
  {
    id: "translate-tech",
    title: "中英技术文档翻译",
    category: "效率",
    content: "请将以下内容翻译为自然流畅的 {{target_lang}}，保留专有名词与代码标识符不强行意译：\n\n{{text}}",
    note: "读英文 RFC / README 或写双语 README 时常用。",
  },
];

const CODE_SAMPLES: Record<string, string> = {
  typescript: 'type User = { id: number; name: string; roles: string[] };\nconst greet=(user:User)=>{return {ok:true,msg:`Hello ${user.name}`,roles:user.roles}}',
  babel: 'const formatUser=(name,tags=["astro","tools"])=>{return {name:name.trim(),count:tags.length,tags}}',
  json: '{"site":"Marchen","version":2,"features":["github-sync","workbench","dark-mode"],"active":true}',
  html: '<section class="card"><header><h2>Marchen Toolbox</h2></header><p>Clean layout &amp; fast local tools.</p></section>',
  css: '.card{display:grid;gap:12px;padding:16px;border:1px solid var(--border);border-radius:8px;background:var(--surface)}',
  markdown: '# Marchen 工具箱\n- 支持   多种语言格式化\n- 本地运行，**无需上传**\n\n|工具|分类|\n|---|---|\n|JSON|开发工具|',
  yaml: 'site:\n  name: Marchen\n  url: https://marchen.dev\nfeatures:\n  - github-auto-sync\n  - local-toolbox',
  sql: "select u.id, u.name, count(o.id) as total_orders from users u left join orders o on o.user_id = u.id where u.active = 1 group by u.id, u.name order by total_orders desc limit 20;",
};

const PROMPT_STORAGE_KEY = "marchen_prompt_drawer_v2";
const RECENT_TOOL_STORAGE_KEY = "marchen_tools_last_active";
const DEMO_JWT =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJtYXJjaGVuIiwibmFtZSI6Ik1hcmNoZW4iLCJyb2xlIjoiYnVpbGRlciIsImlhdCI6MTc2MDAwMDAwMCwiZXhwIjoxODkzNDU2MDAwfQ.9t8Y5f8K2m3x8m6q9s8d5f7g6h5j4k3l2m1n0b9v8c7";

let activeCleanup: (() => void) | null = null;

export function initToolsWorkbench() {
  const appNode = document.querySelector("[data-tool-app]");
  const stageNode = document.querySelector("[data-tool-stage]");
  if (!(appNode instanceof HTMLElement) || !(stageNode instanceof HTMLElement)) return;
  if (appNode.dataset.ready === "true") return;

  const app: HTMLElement = appNode;
  const stage: HTMLElement = stageNode;

  activeCleanup?.();
  app.dataset.ready = "true";

  const controller = new AbortController();
  const { signal } = controller;
  const intervals: number[] = [];
  const objectUrls: string[] = [];

  activeCleanup = () => {
    controller.abort();
    intervals.forEach((id) => window.clearInterval(id));
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
  };

  const cards = Array.from(app.querySelectorAll<HTMLElement>("[data-tool-card]"));
  const filters = Array.from(app.querySelectorAll<HTMLElement>("[data-filter]"));
  const panels = Array.from(stage.querySelectorAll<HTMLElement>("[data-tool-panel]"));
  const emptyState = app.querySelector<HTMLElement>("[data-empty-state]");
  const searchInput = app.querySelector<HTMLInputElement>("[data-tool-search]");
  const searchClear = app.querySelector<HTMLButtonElement>("[data-tool-search-clear]");
  const visibleCountEl = app.querySelector<HTMLElement>("[data-tool-visible-count]");
  const toastEl = document.querySelector<HTMLElement>("[data-tool-toast]");

  let activeFilter = "all";
  let activeToolId = "json";
  let toastTimer = 0;

  const qs = <T extends Element = HTMLElement>(selector: string): T | null => stage.querySelector<T>(selector);
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

  const showToast = (message: string, isError = false) => {
    if (!(toastEl instanceof HTMLElement)) return;
    toastEl.textContent = message;
    toastEl.dataset.state = isError ? "error" : "ok";
    toastEl.hidden = false;
    toastEl.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 1800);
  };

  const textValue = (target: Element | null): string => {
    if (
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLOutputElement
    ) {
      return target.value;
    }
    return target?.textContent ?? "";
  };

  const setValue = (target: Element | null, value: string) => {
    if (
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLOutputElement
    ) {
      target.value = value;
    } else if (target instanceof HTMLElement) {
      target.textContent = value;
    }
  };

  const setStatus = (target: Element | null, message: string, isError = false) => {
    if (!(target instanceof HTMLElement)) return;
    target.textContent = message;
    target.dataset.state = isError ? "error" : "ok";
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const copyText = async (value: string): Promise<boolean> => {
    if (!value) return false;
    try {
      if (typeof navigator.clipboard?.writeText === "function") {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch {
      // Fallback below
    }
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.append(textarea);
    textarea.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      textarea.remove();
    }
  };

  const utf8ToBase64 = (value: string, urlSafe = false) => {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const encoded = btoa(binary);
    return urlSafe ? encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "") : encoded;
  };

  const base64ToUtf8 = (value: string) => {
    const cleaned = value.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = cleaned.padEnd(Math.ceil(cleaned.length / 4) * 4, "=");
    return new TextDecoder().decode(Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)));
  };

  const base64UrlToBytes = (value: string) => {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  };
  const base64UrlToJson = (value: string) => JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
  const bytesToBase64Url = (bytes: ArrayBuffer) =>
    btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const bytesToHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

  const webCrypto = globalThis.crypto;
  const randomBytes = (length: number) => {
    const bytes = new Uint8Array(length);
    if (typeof webCrypto?.getRandomValues === "function") {
      webCrypto.getRandomValues(bytes);
      return bytes;
    }
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    return bytes;
  };

  const createUuid = () => {
    if (typeof webCrypto?.randomUUID === "function") return webCrypto.randomUUID();
    const bytes = randomBytes(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytesToHex(bytes);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };

  const createNanoId = (size = 21) => {
    const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-";
    const bytes = randomBytes(size);
    let id = "";
    for (let i = 0; i < size; i += 1) id += alphabet[bytes[i] & 63];
    return id;
  };

  const requireSubtleCrypto = () => {
    if (!webCrypto?.subtle) throw new Error("当前地址不支持 Web Crypto，请使用 localhost 或 HTTPS。");
    return webCrypto.subtle;
  };

  function openTool(id: string, shouldPushHash = true, scrollOnMobile = false) {
    const hasPanel = panels.some((panel) => panel.dataset.panelId === id);
    const targetId = hasPanel ? id : "json";
    activeToolId = targetId;

    cards.forEach((card) => {
      const active = card.dataset.toolId === targetId;
      card.classList.toggle("is-active", active);
      card.setAttribute("aria-current", active ? "true" : "false");
    });

    panels.forEach((panel) => {
      const active = panel.dataset.panelId === targetId;
      panel.classList.toggle("is-active", active);
      panel.setAttribute("aria-hidden", active ? "false" : "true");
      panel.inert = !active;
    });

    try {
      localStorage.setItem(RECENT_TOOL_STORAGE_KEY, targetId);
    } catch {
      // ignore
    }

    if (shouldPushHash) history.replaceState(null, "", `#${targetId}`);

    if (targetId === "colors") refreshThemeTokenHex();

    if (scrollOnMobile && window.innerWidth <= 980) {
      const header = document.querySelector<HTMLElement>("[data-site-header]");
      const offset = (header?.offsetHeight ?? 64) + 12;
      const top = stage.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }

  function applyFilter() {
    const keyword = searchInput?.value.trim().toLowerCase() ?? "";
    if (searchClear) searchClear.hidden = !keyword;

    filters.forEach((button) => {
      button.classList.toggle("is-active", button.dataset.filter === activeFilter);
    });

    let count = 0;
    cards.forEach((card) => {
      const matchCategory = activeFilter === "all" || card.dataset.category === activeFilter;
      const matchSearch = !keyword || (card.dataset.search ?? "").toLowerCase().includes(keyword);
      const visible = matchCategory && matchSearch;
      card.hidden = !visible;
      if (visible) count += 1;
    });

    if (visibleCountEl) visibleCountEl.textContent = `${count} / ${cards.length}`;
    if (emptyState) emptyState.hidden = count > 0;

    const currentVisible = cards.find((card) => card.classList.contains("is-active") && !card.hidden);
    if (!currentVisible) {
      const firstVisible = cards.find((card) => !card.hidden);
      if (firstVisible?.dataset.toolId) openTool(firstVisible.dataset.toolId, false);
    }
  }

  filters.forEach((button) => {
    button.addEventListener(
      "click",
      () => {
        activeFilter = button.dataset.filter ?? "all";
        applyFilter();
      },
      { signal },
    );
  });

  searchInput?.addEventListener("input", applyFilter, { signal });
  searchClear?.addEventListener(
    "click",
    () => {
      if (searchInput) {
        searchInput.value = "";
        searchInput.focus();
      }
      applyFilter();
    },
    { signal },
  );

  // Keyboard shortcut: press "/" to focus tool search, "Escape" to clear
  window.addEventListener(
    "keydown",
    (event) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      const isEditing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (event.key === "/" && !isEditing && searchInput) {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      } else if (event.key === "Escape" && document.activeElement === searchInput && searchInput) {
        searchInput.value = "";
        searchInput.blur();
        applyFilter();
      }
    },
    { signal },
  );

  cards.forEach((card) => {
    card.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        openTool(card.dataset.toolId ?? "json", true, true);
      },
      { signal },
    );
  });

  // Share link buttons on panel headers
  stage.querySelectorAll<HTMLElement>("[data-share-tool]").forEach((btn) => {
    btn.addEventListener(
      "click",
      async () => {
        const id = btn.dataset.shareTool ?? activeToolId;
        const shareUrl = `${window.location.origin}${window.location.pathname}#${id}`;
        const ok = await copyText(shareUrl);
        showToast(ok ? "已复制工具直达链接" : "复制失败", !ok);
      },
      { signal },
    );
  });

  // Fill defaults
  stage.querySelectorAll<HTMLTextAreaElement>("textarea[data-default]").forEach((input) => {
    if (!input.value) input.value = input.dataset.default ?? "";
  });

  // ─────────────────────────────────────────────────────────────
  // 1. JSON Formatter
  // ─────────────────────────────────────────────────────────────
  const sortObjectKeys = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sortObjectKeys);
    if (value && typeof value === "object") {
      const sorted: Record<string, unknown> = {};
      Object.keys(value as Record<string, unknown>)
        .sort((a, b) => a.localeCompare(b))
        .forEach((key) => {
          sorted[key] = sortObjectKeys((value as Record<string, unknown>)[key]);
        });
      return sorted;
    }
    return value;
  };

  const countJsonNodes = (value: unknown): { keys: number; depth: number } => {
    if (!value || typeof value !== "object") return { keys: 0, depth: 0 };
    if (Array.isArray(value)) {
      return value.reduce<{ keys: number; depth: number }>(
        (acc, item) => {
          const child = countJsonNodes(item);
          return { keys: acc.keys + child.keys, depth: Math.max(acc.depth, child.depth + 1) };
        },
        { keys: 0, depth: 1 },
      );
    }
    const entries = Object.values(value as Record<string, unknown>);
    return entries.reduce<{ keys: number; depth: number }>(
      (acc, item) => {
        const child = countJsonNodes(item);
        return { keys: acc.keys + child.keys, depth: Math.max(acc.depth, child.depth + 1) };
      },
      { keys: entries.length, depth: 1 },
    );
  };

  const getJsonIndent = () => {
    const raw = textValue(qs("[data-json-indent]"));
    return raw === "tab" ? "\t" : Number.parseInt(raw, 10) || 2;
  };

  const runJsonFormat = (mode: "format" | "minify" | "sort" | "escape" | "unescape") => {
    const input = qs<HTMLTextAreaElement>("[data-json-input]");
    const output = qs<HTMLTextAreaElement>("[data-json-output]");
    const status = qs("[data-json-status]");
    const raw = textValue(input);
    if (!raw.trim()) {
      setValue(output, "");
      setStatus(status, "请输入 JSON 内容");
      return;
    }

    try {
      if (mode === "escape") {
        setValue(output, JSON.stringify(raw));
        setStatus(status, `已转义为 JSON 字符串 · ${formatBytes(new TextEncoder().encode(textValue(output)).length)}`);
        return;
      }
      if (mode === "unescape") {
        const parsed = JSON.parse(raw);
        if (typeof parsed === "string") {
          setValue(output, parsed);
          setStatus(status, "已反转义字符串");
        } else {
          setValue(output, JSON.stringify(parsed, null, getJsonIndent()));
          setStatus(status, "输入为标准 JSON，已自动格式化");
        }
        return;
      }

      const parsed = JSON.parse(raw);
      const target = mode === "sort" ? sortObjectKeys(parsed) : parsed;
      const result = mode === "minify" ? JSON.stringify(target) : JSON.stringify(target, null, getJsonIndent());
      const stats = countJsonNodes(target);
      const byteLen = new TextEncoder().encode(result).length;
      setValue(output, result);
      const actionLabel = mode === "minify" ? "已压缩" : mode === "sort" ? "已按键名排序" : "已格式化";
      setStatus(status, `${actionLabel} · ${stats.keys} 个键 · 深度 ${stats.depth} · ${formatBytes(byteLen)}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "JSON 解析失败";
      setStatus(status, `解析失败：${msg}`, true);
    }
  };

  qs("[data-json-format]")?.addEventListener("click", () => runJsonFormat("format"), { signal });
  qs("[data-json-minify]")?.addEventListener("click", () => runJsonFormat("minify"), { signal });
  qs("[data-json-sort]")?.addEventListener("click", () => runJsonFormat("sort"), { signal });
  qs("[data-json-escape]")?.addEventListener("click", () => runJsonFormat("escape"), { signal });
  qs("[data-json-unescape]")?.addEventListener("click", () => runJsonFormat("unescape"), { signal });
  qs("[data-json-indent]")?.addEventListener("change", () => runJsonFormat("format"), { signal });
  qs("[data-json-clear]")?.addEventListener(
    "click",
    () => {
      setValue(qs("[data-json-input]"), "");
      setValue(qs("[data-json-output]"), "");
      setStatus(qs("[data-json-status]"), "已清空");
    },
    { signal },
  );
  qs("[data-json-sample]")?.addEventListener(
    "click",
    () => {
      const sample = JSON.stringify(
        {
          site: "Marchen的小站",
          github: "https://github.com/Marchen-orz",
          projects: ["Sshairy", "MiyoQian", "Cue"],
          meta: { theme: "paper-grid", updated: 2026 },
        },
        null,
        2,
      );
      setValue(qs("[data-json-input]"), sample);
      runJsonFormat("format");
    },
    { signal },
  );
  qs("[data-json-input]")?.addEventListener(
    "keydown",
    (e) => {
      const ev = e as KeyboardEvent;
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
        ev.preventDefault();
        runJsonFormat("format");
      }
    },
    { signal },
  );
  runJsonFormat("format");

  // ─────────────────────────────────────────────────────────────
  // 2. Timestamp Converter + Live Clock
  // ─────────────────────────────────────────────────────────────
  const pad2 = (value: number) => String(value).padStart(2, "0");
  const formatDateTimeLocal = (date: Date) =>
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  const formatHumanTime = (date: Date) =>
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;

  const formatRelativeTime = (date: Date) => {
    const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
    const abs = Math.abs(diffSec);
    const suffix = diffSec >= 0 ? "后" : "前";
    if (abs < 5) return "刚刚";
    if (abs < 60) return `${abs} 秒${suffix}`;
    if (abs < 3600) return `${Math.floor(abs / 60)} 分钟${suffix}`;
    if (abs < 86400) return `${Math.floor(abs / 3600)} 小时${suffix}`;
    return `${Math.floor(abs / 86400)} 天${suffix}`;
  };

  let clockPaused = false;
  const updateLiveClock = () => {
    if (clockPaused) return;
    const now = new Date();
    const sec = Math.floor(now.getTime() / 1000);
    setValue(qs("[data-ts-live-sec]"), String(sec));
    setValue(qs("[data-ts-live-ms]"), String(now.getTime()));
    setValue(qs("[data-ts-live-human]"), formatHumanTime(now));
  };
  updateLiveClock();
  intervals.push(window.setInterval(updateLiveClock, 1000));

  qs("[data-ts-live-toggle]")?.addEventListener(
    "click",
    (event) => {
      clockPaused = !clockPaused;
      const btn = event.currentTarget as HTMLElement;
      btn.textContent = clockPaused ? "继续时钟" : "暂停时钟";
      if (!clockPaused) updateLiveClock();
    },
    { signal },
  );

  const renderTimestampResult = (date: Date, note = "") => {
    const ms = date.getTime();
    const sec = Math.floor(ms / 1000);
    setValue(qs("[data-ts-date]"), formatDateTimeLocal(date));
    setValue(qs("[data-ts-out-local]"), formatHumanTime(date));
    setValue(qs("[data-ts-out-iso]"), date.toISOString());
    setValue(qs("[data-ts-out-rel]"), formatRelativeTime(date));
    setValue(qs("[data-ts-out-sec]"), String(sec));
    setValue(qs("[data-ts-out-ms]"), String(ms));
    setStatus(qs("[data-ts-status]"), note || "转换完成");
  };

  const timestampToDate = () => {
    const rawText = textValue(qs("[data-ts-input]")).trim();
    if (!rawText) {
      setStatus(qs("[data-ts-status]"), "请输入时间戳或日期字符串", true);
      return;
    }
    if (/^-?\d+(\.\d+)?$/.test(rawText)) {
      const raw = Number(rawText);
      const abs = Math.abs(raw);
      let ms = raw * 1000;
      let label = "识别为 10 位秒级时间戳";
      if (abs >= 1e14) {
        ms = Math.floor(raw / 1000);
        label = "识别为 16 位微秒级时间戳";
      } else if (abs >= 1e11) {
        ms = raw;
        label = "识别为 13 位毫秒级时间戳";
      }
      const date = new Date(ms);
      if (Number.isNaN(date.getTime())) {
        setStatus(qs("[data-ts-status]"), "时间戳超出有效范围", true);
        return;
      }
      renderTimestampResult(date, label);
      return;
    }

    const parsedDate = new Date(rawText.replace(" ", "T"));
    if (Number.isNaN(parsedDate.getTime())) {
      setStatus(qs("[data-ts-status]"), "无法识别输入格式，请输入数字时间戳或 ISO 日期", true);
      return;
    }
    renderTimestampResult(parsedDate, "已从日期文本解析");
  };

  const dateToTimestamp = () => {
    const value = textValue(qs("[data-ts-date]")).trim();
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) {
      setStatus(qs("[data-ts-status]"), "请输入有效本地时间", true);
      return;
    }
    setValue(qs("[data-ts-input]"), String(Math.floor(date.getTime() / 1000)));
    renderTimestampResult(date, "已从本地时间生成时间戳");
  };

  qs("[data-ts-to-date]")?.addEventListener("click", timestampToDate, { signal });
  qs("[data-ts-to-stamp]")?.addEventListener("click", dateToTimestamp, { signal });
  qs("[data-ts-now]")?.addEventListener(
    "click",
    () => {
      const now = new Date();
      setValue(qs("[data-ts-input]"), String(Math.floor(now.getTime() / 1000)));
      renderTimestampResult(now, "已填入当前时间");
    },
    { signal },
  );
  qs("[data-ts-input]")?.addEventListener(
    "keydown",
    (e) => {
      if ((e as KeyboardEvent).key === "Enter") timestampToDate();
    },
    { signal },
  );
  renderTimestampResult(new Date(), "当前本地时间");

  // ─────────────────────────────────────────────────────────────
  // 3. Base64 Encode / Decode
  // ─────────────────────────────────────────────────────────────
  const isBase64UrlSafe = () => Boolean(qs<HTMLInputElement>("[data-base64-urlsafe]")?.checked);

  const encodeBase64 = () => {
    const plain = textValue(qs("[data-base64-plain]"));
    const encoded = utf8ToBase64(plain, isBase64UrlSafe());
    setValue(qs("[data-base64-encoded]"), encoded);
    const plainBytes = new TextEncoder().encode(plain).length;
    setStatus(
      qs("[data-base64-status]"),
      `已编码（${isBase64UrlSafe() ? "URL-Safe" : "标准"}）· 原文 ${formatBytes(plainBytes)} → ${encoded.length} 字符`,
    );
  };

  const decodeBase64 = () => {
    const encoded = textValue(qs("[data-base64-encoded]"));
    try {
      const plain = base64ToUtf8(encoded);
      setValue(qs("[data-base64-plain]"), plain);
      setStatus(qs("[data-base64-status]"), `已解码 · ${plain.length} 字符`);
    } catch {
      setStatus(qs("[data-base64-status]"), "Base64 解码失败，请检查字符是否合法", true);
    }
  };

  qs("[data-base64-encode]")?.addEventListener("click", encodeBase64, { signal });
  qs("[data-base64-decode]")?.addEventListener("click", decodeBase64, { signal });
  qs("[data-base64-urlsafe]")?.addEventListener("change", encodeBase64, { signal });
  qs("[data-base64-clear]")?.addEventListener(
    "click",
    () => {
      setValue(qs("[data-base64-plain]"), "");
      setValue(qs("[data-base64-encoded]"), "");
      setStatus(qs("[data-base64-status]"), "已清空");
    },
    { signal },
  );
  encodeBase64();

  // ─────────────────────────────────────────────────────────────
  // 4. URL Encode / Decode + Query Inspector
  // ─────────────────────────────────────────────────────────────
  const renderUrlParams = (rawUrl: string) => {
    const container = qs<HTMLElement>("[data-url-params]");
    if (!container) return;
    container.replaceChildren();
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      container.hidden = true;
      return;
    }

    try {
      const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : trimmed.includes("?") ? `https://example.com/${trimmed.replace(/^\/+/, "")}` : "";
      if (!candidate) {
        container.hidden = true;
        return;
      }
      const parsed = new URL(candidate);
      const entries = Array.from(parsed.searchParams.entries());
      if (!/^https?:\/\//i.test(trimmed) && entries.length === 0) {
        container.hidden = true;
        return;
      }

      container.hidden = false;
      const meta = document.createElement("div");
      meta.className = "url-meta-grid";
      if (/^https?:\/\//i.test(trimmed)) {
        [
          ["Origin", parsed.origin],
          ["Path", parsed.pathname],
          ...(parsed.hash ? [["Hash", parsed.hash]] : []),
        ].forEach(([label, val]) => {
          const item = document.createElement("div");
          item.className = "url-meta-chip";
          const k = document.createElement("span");
          k.textContent = label;
          const v = document.createElement("code");
          v.textContent = val;
          item.append(k, v);
          meta.append(item);
        });
      }

      if (meta.childElementCount > 0) container.append(meta);

      if (entries.length > 0) {
        const table = document.createElement("div");
        table.className = "kv-table";
        entries.forEach(([key, val]) => {
          const row = document.createElement("div");
          row.className = "kv-row";
          const k = document.createElement("strong");
          k.textContent = key;
          const v = document.createElement("code");
          v.textContent = val;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tool-button mini";
          btn.textContent = "复制";
          btn.addEventListener("click", async () => {
            const ok = await copyText(val);
            showToast(ok ? `已复制参数 ${key}` : "复制失败", !ok);
          });
          row.append(k, v, btn);
          table.append(row);
        });
        container.append(table);
      }
    } catch {
      container.hidden = true;
    }
  };

  const runUrlTransform = (mode: "encode" | "decode") => {
    const raw = textValue(qs("[data-url-input]"));
    const encodeMode = textValue(qs("[data-url-mode]")) || "component";
    try {
      const result =
        mode === "encode"
          ? encodeMode === "uri"
            ? encodeURI(raw)
            : encodeURIComponent(raw)
          : decodeURIComponent(raw);
      setValue(qs("[data-url-output]"), result);
      setStatus(
        qs("[data-url-status]"),
        mode === "encode" ? `已编码（${encodeMode === "uri" ? "保留结构" : "参数值"}）` : "URL 已解码",
      );
      renderUrlParams(mode === "decode" ? result : raw);
    } catch {
      setStatus(qs("[data-url-status]"), "URL 解码失败，存在不完整的 % 转义", true);
    }
  };

  qs("[data-url-encode]")?.addEventListener("click", () => runUrlTransform("encode"), { signal });
  qs("[data-url-decode]")?.addEventListener("click", () => runUrlTransform("decode"), { signal });
  qs("[data-url-input]")?.addEventListener(
    "input",
    () => renderUrlParams(textValue(qs("[data-url-input]"))),
    { signal },
  );
  qs("[data-url-clear]")?.addEventListener(
    "click",
    () => {
      setValue(qs("[data-url-input]"), "");
      setValue(qs("[data-url-output]"), "");
      renderUrlParams("");
      setStatus(qs("[data-url-status]"), "已清空");
    },
    { signal },
  );
  runUrlTransform("encode");

  // ─────────────────────────────────────────────────────────────
  // 5. UUID / NanoID Generator
  // ─────────────────────────────────────────────────────────────
  const generateIds = () => {
    const count = clamp(Number.parseInt(textValue(qs("[data-uuid-count]")), 10) || 5, 1, 100);
    const format = textValue(qs("[data-uuid-format]")) || "uuid";
    const uppercase = Boolean(qs<HTMLInputElement>("[data-uuid-upper]")?.checked);
    const noHyphens = Boolean(qs<HTMLInputElement>("[data-uuid-nodash]")?.checked);

    const list = Array.from({ length: count }, () => {
      let id = format === "nanoid" ? createNanoId(21) : format === "short" ? createNanoId(12) : createUuid();
      if (format === "uuid" && noHyphens) id = id.replace(/-/g, "");
      if (uppercase) id = id.toUpperCase();
      return id;
    });

    setValue(qs("[data-uuid-output]"), list.join("\n"));
    setStatus(qs("[data-uuid-status]"), `已生成 ${count} 条 ${format === "uuid" ? "UUID v4" : format === "nanoid" ? "NanoID" : "短 ID"}`);
  };

  qs("[data-uuid-generate]")?.addEventListener("click", generateIds, { signal });
  qs("[data-uuid-format]")?.addEventListener("change", generateIds, { signal });
  qs("[data-uuid-upper]")?.addEventListener("change", generateIds, { signal });
  qs("[data-uuid-nodash]")?.addEventListener("change", generateIds, { signal });
  stage.querySelectorAll<HTMLElement>("[data-uuid-preset]").forEach((btn) => {
    btn.addEventListener(
      "click",
      () => {
        setValue(qs("[data-uuid-count]"), btn.dataset.uuidPreset ?? "5");
        generateIds();
      },
      { signal },
    );
  });
  generateIds();

  // ─────────────────────────────────────────────────────────────
  // 6. Multi-Algorithm Hash (MD5 + SHA-1/256/384/512 + File Hash)
  // ─────────────────────────────────────────────────────────────
  let lastHashBytes: Uint8Array | null = null;
  let lastHashLabel = "";

  const computeAllHashes = async (bytes: Uint8Array, sourceLabel: string) => {
    lastHashBytes = bytes;
    lastHashLabel = sourceLabel;
    const upper = Boolean(qs<HTMLInputElement>("[data-hash-upper]")?.checked);
    const fmt = (hex: string) => (upper ? hex.toUpperCase() : hex);

    setValue(qs("[data-hash-out='md5']"), fmt(md5Hex(bytes)));

    if (webCrypto?.subtle) {
      const algos: Array<[string, string]> = [
        ["sha1", "SHA-1"],
        ["sha256", "SHA-256"],
        ["sha384", "SHA-384"],
        ["sha512", "SHA-512"],
      ];
      await Promise.all(
        algos.map(async ([key, alg]) => {
          const digest = await webCrypto.subtle.digest(alg, bytes as BufferSource);
          setValue(qs(`[data-hash-out='${key}']`), fmt(bytesToHex(new Uint8Array(digest))));
        }),
      );
      setStatus(qs("[data-hash-status]"), `${sourceLabel} · ${formatBytes(bytes.length)} · 5 种摘要计算完成`);
    } else {
      ["sha1", "sha256", "sha384", "sha512"].forEach((key) => {
        setValue(qs(`[data-hash-out='${key}']`), "需要 HTTPS / localhost 环境以启用 SubtleCrypto");
      });
      setStatus(qs("[data-hash-status]"), `${sourceLabel} · MD5 已计算（SHA 系列需 HTTPS/localhost）`, true);
    }
  };

  const runTextHash = () => {
    const raw = textValue(qs("[data-hash-input]"));
    void computeAllHashes(new TextEncoder().encode(raw), "文本摘要");
  };

  qs("[data-hash-run]")?.addEventListener("click", runTextHash, { signal });
  qs("[data-hash-input]")?.addEventListener("input", runTextHash, { signal });
  qs("[data-hash-upper]")?.addEventListener(
    "change",
    () => {
      if (lastHashBytes) void computeAllHashes(lastHashBytes, lastHashLabel || "文本摘要");
      else runTextHash();
    },
    { signal },
  );
  qs<HTMLInputElement>("[data-hash-file]")?.addEventListener(
    "change",
    async (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const buf = await file.arrayBuffer();
      await computeAllHashes(new Uint8Array(buf), `文件：${file.name}`);
    },
    { signal },
  );
  runTextHash();

  // ─────────────────────────────────────────────────────────────
  // 7. JWT Decoder + HMAC Verifier
  // ─────────────────────────────────────────────────────────────
  const describeJwt = (payload: Record<string, unknown>) => {
    const now = Math.floor(Date.now() / 1000);
    const parts: string[] = [];
    let expired = false;
    if (typeof payload.exp === "number") {
      const expDate = new Date(payload.exp * 1000);
      expired = payload.exp < now;
      parts.push(
        expired
          ? `已过期（${formatHumanTime(expDate)} · ${formatRelativeTime(expDate)}）`
          : `有效至 ${formatHumanTime(expDate)}（${formatRelativeTime(expDate)}）`,
      );
    }
    if (typeof payload.iat === "number") {
      parts.push(`签发：${formatHumanTime(new Date(payload.iat * 1000))}`);
    }
    return { text: parts.join(" / ") || "已解码（无 exp 字段）", expired };
  };

  const decodeJwt = () => {
    const token = textValue(qs("[data-jwt-input]")).trim();
    if (!token) {
      setValue(qs("[data-jwt-header]"), "");
      setValue(qs("[data-jwt-payload]"), "");
      setStatus(qs("[data-jwt-meta]"), "粘贴 JWT 后将自动解码");
      return null;
    }
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("JWT 需要包含由 . 分隔的三段内容");
    const header = base64UrlToJson(parts[0]) as Record<string, unknown>;
    const payload = base64UrlToJson(parts[1]) as Record<string, unknown>;
    setValue(qs("[data-jwt-header]"), JSON.stringify(header, null, 2));
    setValue(qs("[data-jwt-payload]"), JSON.stringify(payload, null, 2));
    const info = describeJwt(payload);
    setStatus(qs("[data-jwt-meta]"), `${String(header.alg ?? "JWT")} · ${info.text}`, info.expired);
    return { token, parts, header, payload, info };
  };

  const safeDecodeJwt = () => {
    try {
      decodeJwt();
    } catch (error) {
      setStatus(qs("[data-jwt-meta]"), error instanceof Error ? error.message : "JWT 解码失败", true);
    }
  };

  qs("[data-jwt-decode]")?.addEventListener("click", safeDecodeJwt, { signal });
  qs("[data-jwt-input]")?.addEventListener("input", safeDecodeJwt, { signal });
  qs("[data-jwt-sample]")?.addEventListener(
    "click",
    () => {
      setValue(qs("[data-jwt-input]"), DEMO_JWT);
      safeDecodeJwt();
    },
    { signal },
  );
  qs("[data-jwt-verify]")?.addEventListener(
    "click",
    async () => {
      try {
        const decoded = decodeJwt();
        if (!decoded) return;
        const alg = decoded.header.alg;
        const hash = alg === "HS256" ? "SHA-256" : alg === "HS384" ? "SHA-384" : alg === "HS512" ? "SHA-512" : "";
        if (!hash) throw new Error("签名校验目前支持 HS256 / HS384 / HS512");
        const secret = textValue(qs("[data-jwt-secret]"));
        if (!secret) throw new Error("请输入 HMAC Secret");
        const subtle = requireSubtleCrypto();
        const key = await subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash }, false, ["sign"]);
        const signature = await subtle.sign("HMAC", key, new TextEncoder().encode(`${decoded.parts[0]}.${decoded.parts[1]}`));
        const valid = bytesToBase64Url(signature) === decoded.parts[2];
        setStatus(qs("[data-jwt-meta]"), `${decoded.info.text} / 签名${valid ? "验证通过 ✓" : "不匹配 ✕"}`, !valid);
      } catch (error) {
        setStatus(qs("[data-jwt-meta]"), error instanceof Error ? error.message : "JWT 验证失败", true);
      }
    },
    { signal },
  );
  if (!textValue(qs("[data-jwt-input]")).trim()) {
    setValue(qs("[data-jwt-input]"), DEMO_JWT);
  }
  safeDecodeJwt();

  // ─────────────────────────────────────────────────────────────
  // 8. Text Stats & Quick Cleaner
  // ─────────────────────────────────────────────────────────────
  const updateTextStats = () => {
    const text = textValue(qs("[data-text-input]"));
    const noSpace = text.replace(/\s/g, "").length;
    const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
    const words = (text.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)?/g) ?? []).length;
    const lines = text.length ? text.split(/\r\n|\r|\n/).length : 0;
    const paragraphs = text.trim() ? text.trim().split(/(?:\r?\n\s*){2,}/).filter(Boolean).length : 0;
    const bytes = new TextEncoder().encode(text).length;
    const minutes = text.trim() ? Math.max(1, Math.ceil(cjk / 450 + words / 220)) : 0;

    const map: Record<string, string> = {
      chars: String(text.length),
      nospace: String(noSpace),
      cjk: String(cjk),
      words: String(words),
      lines: String(lines),
      paragraphs: String(paragraphs),
      bytes: formatBytes(bytes),
      reading: minutes ? `${minutes} 分钟` : "0 分钟",
    };

    Object.entries(map).forEach(([key, value]) => {
      setValue(qs(`[data-stat='${key}']`), value);
    });
  };

  qs("[data-text-input]")?.addEventListener("input", updateTextStats, { signal });
  stage.querySelectorAll<HTMLElement>("[data-text-action]").forEach((btn) => {
    btn.addEventListener(
      "click",
      () => {
        const input = qs<HTMLTextAreaElement>("[data-text-input]");
        if (!input) return;
        const action = btn.dataset.textAction;
        let val = input.value;
        if (action === "trim-lines") {
          val = val
            .split(/\r?\n/)
            .map((line) => line.trim())
            .join("\n");
        } else if (action === "remove-empty") {
          val = val
            .split(/\r?\n/)
            .filter((line) => line.trim().length > 0)
            .join("\n");
        } else if (action === "dedupe") {
          val = Array.from(new Set(val.split(/\r?\n/))).join("\n");
        } else if (action === "upper") {
          val = val.toUpperCase();
        } else if (action === "lower") {
          val = val.toLowerCase();
        } else if (action === "clear") {
          val = "";
        }
        input.value = val;
        updateTextStats();
        showToast("已处理文本");
      },
      { signal },
    );
  });
  updateTextStats();

  // ─────────────────────────────────────────────────────────────
  // 9. Regex Tester (Highlight + Groups + Replace + Presets)
  // ─────────────────────────────────────────────────────────────
  const syncRegexFlagChips = () => {
    const flags = textValue(qs("[data-regex-flags]"));
    stage.querySelectorAll<HTMLElement>("[data-regex-flag-chip]").forEach((chip) => {
      const f = chip.dataset.regexFlagChip ?? "";
      chip.classList.toggle("is-active", flags.includes(f));
    });
  };

  const runRegex = () => {
    const pattern = textValue(qs("[data-regex-pattern]"));
    const flagsRaw = textValue(qs("[data-regex-flags]"));
    const text = textValue(qs("[data-regex-text]"));
    const replaceTpl = textValue(qs("[data-regex-replace]"));
    const highlightBox = qs<HTMLElement>("[data-regex-highlight]");
    const groupsBox = qs<HTMLElement>("[data-regex-groups]");
    const replaceOut = qs<HTMLTextAreaElement>("[data-regex-replace-output]");
    const status = qs("[data-regex-output]");

    syncRegexFlagChips();

    if (!pattern) {
      if (highlightBox) highlightBox.textContent = text;
      if (groupsBox) groupsBox.replaceChildren();
      if (replaceOut) replaceOut.value = text;
      setStatus(status, "请输入正则表达式");
      return;
    }

    try {
      const safeFlags = flagsRaw.includes("g") ? flagsRaw : `${flagsRaw}g`;
      const regexp = new RegExp(pattern, safeFlags);
      const matches = Array.from(text.matchAll(regexp));

      if (highlightBox) {
        highlightBox.replaceChildren();
        let cursor = 0;
        matches.forEach((match, idx) => {
          const start = match.index ?? 0;
          const end = start + match[0].length;
          if (start > cursor) {
            highlightBox.append(document.createTextNode(text.slice(cursor, start)));
          }
          const mark = document.createElement("mark");
          mark.className = "regex-mark";
          mark.title = `#${idx + 1} [${start}, ${end}]`;
          mark.textContent = match[0] || "∅";
          highlightBox.append(mark);
          cursor = Math.max(cursor, end);
        });
        if (cursor < text.length) {
          highlightBox.append(document.createTextNode(text.slice(cursor)));
        }
      }

      if (groupsBox) {
        groupsBox.replaceChildren();
        if (matches.length === 0) {
          const empty = document.createElement("span");
          empty.className = "regex-empty";
          empty.textContent = "没有匹配项";
          groupsBox.append(empty);
        } else {
          matches.slice(0, 30).forEach((match, idx) => {
            const pill = document.createElement("div");
            pill.className = "regex-match-item";
            const head = document.createElement("strong");
            head.textContent = `#${idx + 1}`;
            const val = document.createElement("code");
            val.textContent = match[0];
            pill.append(head, val);
            if (match.length > 1) {
              const groups = document.createElement("small");
              groups.textContent = match
                .slice(1)
                .map((g, gi) => `$${gi + 1}=${g ?? ""}`)
                .join(" · ");
              pill.append(groups);
            }
            groupsBox.append(pill);
          });
        }
      }

      if (replaceOut) {
        const replaceRe = new RegExp(pattern, flagsRaw);
        replaceOut.value = replaceTpl ? text.replace(replaceRe, replaceTpl) : text;
      }

      setStatus(status, `共匹配 ${matches.length} 处${matches.length > 30 ? "（下方展示前 30 项）" : ""}`);
    } catch (error) {
      setStatus(status, error instanceof Error ? error.message : "正则表达式错误", true);
    }
  };

  qs("[data-regex-run]")?.addEventListener("click", runRegex, { signal });
  qs("[data-regex-pattern]")?.addEventListener("input", runRegex, { signal });
  qs("[data-regex-flags]")?.addEventListener("input", runRegex, { signal });
  qs("[data-regex-text]")?.addEventListener("input", runRegex, { signal });
  qs("[data-regex-replace]")?.addEventListener("input", runRegex, { signal });

  stage.querySelectorAll<HTMLElement>("[data-regex-flag-chip]").forEach((chip) => {
    chip.addEventListener(
      "click",
      () => {
        const f = chip.dataset.regexFlagChip ?? "";
        const input = qs<HTMLInputElement>("[data-regex-flags]");
        if (!input) return;
        input.value = input.value.includes(f) ? input.value.replaceAll(f, "") : `${input.value}${f}`;
        runRegex();
      },
      { signal },
    );
  });

  stage.querySelectorAll<HTMLElement>("[data-regex-preset]").forEach((btn) => {
    btn.addEventListener(
      "click",
      () => {
        setValue(qs("[data-regex-pattern]"), btn.dataset.regexPreset ?? "");
        if (btn.dataset.regexSample) setValue(qs("[data-regex-text]"), btn.dataset.regexSample);
        runRegex();
      },
      { signal },
    );
  });
  runRegex();

  // ─────────────────────────────────────────────────────────────
  // 10. Color Palette Reference (Live Theme Tokens + Curated Swatches)
  // ─────────────────────────────────────────────────────────────
  const rgbStringToHex = (rgbStr: string): string => {
    const match = rgbStr.match(/\d+/g);
    if (!match || match.length < 3) return rgbStr;
    return `#${match
      .slice(0, 3)
      .map((n) => clamp(Number(n), 0, 255).toString(16).padStart(2, "0"))
      .join("")}`;
  };

  function refreshThemeTokenHex() {
    const styles = getComputedStyle(document.documentElement);
    stage.querySelectorAll<HTMLElement>("[data-token]").forEach((btn) => {
      const tokenVar = btn.dataset.token ?? "";
      const varName = tokenVar.replace(/^var\((.+)\)$/, "$1");
      const resolved = styles.getPropertyValue(varName).trim();
      const hex = resolved.startsWith("#") ? resolved : rgbStringToHex(resolved);
      const badge = btn.querySelector<HTMLElement>("[data-token-hex]");
      if (badge && hex) badge.textContent = hex.toUpperCase();
    });
  }

  stage.querySelectorAll<HTMLElement>("[data-token]").forEach((btn) => {
    btn.addEventListener(
      "click",
      async () => {
        const token = btn.dataset.token ?? "";
        const ok = await copyText(token);
        showToast(ok ? `已复制 ${token}` : "复制失败", !ok);
      },
      { signal },
    );
  });

  stage.querySelectorAll<HTMLElement>("[data-palette-hex]").forEach((btn) => {
    btn.addEventListener(
      "click",
      async () => {
        const hex = btn.dataset.paletteHex ?? "";
        const ok = await copyText(hex);
        showToast(ok ? `已复制色值 ${hex}` : "复制失败", !ok);
      },
      { signal },
    );
  });

  stage.querySelectorAll<HTMLElement>("[data-send-to-converter]").forEach((btn) => {
    btn.addEventListener(
      "click",
      (event) => {
        event.stopPropagation();
        const hex = btn.dataset.sendToConverter ?? "#2f6fe4";
        setValue(qs("[data-color-input]"), hex);
        updateColor();
        openTool("color-converter", true, false);
        showToast(`已载入 ${hex} 到颜色转换器`);
      },
      { signal },
    );
  });
  refreshThemeTokenHex();

  // ─────────────────────────────────────────────────────────────
  // 11. Code Formatter (TS / JS / JSON / HTML / CSS / MD / YAML / SQL)
  // ─────────────────────────────────────────────────────────────
  const runCodeFormat = async () => {
    const lang = textValue(qs("[data-format-lang]")) || "typescript";
    const tabWidth = clamp(Number.parseInt(textValue(qs("[data-format-tab]")), 10) || 2, 2, 8);
    const singleQuote = Boolean(qs<HTMLInputElement>("[data-format-single-quote]")?.checked);
    const semi = Boolean(qs<HTMLInputElement>("[data-format-semi]")?.checked);
    const input = textValue(qs("[data-format-input]"));
    if (!input.trim()) {
      setStatus(qs("[data-format-status]"), "请输入待格式化代码", true);
      return;
    }

    try {
      let formatted = "";
      if (lang === "sql") {
        formatted = formatSql(input, { language: "sql", tabWidth });
      } else {
        formatted = await prettier.format(input, {
          parser: lang,
          plugins: [
            parserBabel,
            parserTypescript,
            parserEstree,
            parserYaml,
            parserHtml,
            parserPostcss,
            parserMarkdown,
          ],
          tabWidth,
          semi,
          singleQuote,
        });
      }
      const result = formatted.trimEnd();
      setValue(qs("[data-format-output]"), result);
      const lines = result.split(/\r?\n/).length;
      setStatus(qs("[data-format-status]"), `格式化完成 · ${lines} 行 · ${formatBytes(new TextEncoder().encode(result).length)}`);
    } catch (error) {
      setStatus(qs("[data-format-status]"), error instanceof Error ? error.message : "格式化失败", true);
    }
  };

  qs("[data-format-run]")?.addEventListener("click", () => void runCodeFormat(), { signal });
  qs("[data-format-sample]")?.addEventListener(
    "click",
    () => {
      const lang = textValue(qs("[data-format-lang]")) || "typescript";
      setValue(qs("[data-format-input]"), CODE_SAMPLES[lang] ?? CODE_SAMPLES.typescript);
      void runCodeFormat();
    },
    { signal },
  );
  qs("[data-format-clear]")?.addEventListener(
    "click",
    () => {
      setValue(qs("[data-format-input]"), "");
      setValue(qs("[data-format-output]"), "");
      setStatus(qs("[data-format-status]"), "已清空");
    },
    { signal },
  );

  // ─────────────────────────────────────────────────────────────
  // 12. QR Code Generator (Single / Batch + Error Correction + SVG + Copy PNG)
  // ─────────────────────────────────────────────────────────────
  let latestQrFirstDataUrl = "";
  let latestQrFirstText = "";

  const getQrOptions = () => ({
    dark: textValue(qs("[data-qr-dark]")) || "#0f172a",
    light: textValue(qs("[data-qr-light]")) || "#ffffff",
    size: clamp(Number.parseInt(textValue(qs("[data-qr-size]")), 10) || 280, 64, 2048),
    margin: clamp(Number.parseInt(textValue(qs("[data-qr-margin]")), 10) || 2, 0, 8),
    errorCorrectionLevel: (textValue(qs("[data-qr-ecl]")) || "M") as "L" | "M" | "Q" | "H",
  });

  async function renderQr() {
    const input = textValue(qs("[data-qr-input]")).trim();
    const lines = input
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const { dark, light, size, margin, errorCorrectionLevel } = getQrOptions();
    const gallery = qs<HTMLElement>("[data-qr-gallery]");
    if (!gallery) return;

    if (lines.length === 0) {
      gallery.replaceChildren();
      latestQrFirstDataUrl = "";
      latestQrFirstText = "";
      setStatus(qs("[data-qr-status]"), "请输入文本或链接", true);
      return;
    }

    try {
      gallery.replaceChildren();
      const limited = lines.slice(0, 20);
      for (const [index, line] of limited.entries()) {
        const url = await QRCode.toDataURL(line, {
          width: size,
          margin,
          errorCorrectionLevel,
          color: { dark, light },
        });
        if (index === 0) {
          latestQrFirstDataUrl = url;
          latestQrFirstText = line;
        }
        const item = document.createElement("a");
        item.href = url;
        item.download = `qrcode-${size}-${index + 1}.png`;
        item.title = `点击下载：${line}`;
        item.className = "qr-code-item";

        const img = document.createElement("img");
        img.className = "qr-code-image";
        img.src = url;
        img.alt = `二维码 #${index + 1}`;
        img.dataset.noMediaShell = "true";

        const label = document.createElement("span");
        label.className = "qr-batch-label";
        label.textContent = limited.length > 1 ? `#${index + 1} ${line.slice(0, 18)}` : `${size} × ${size}px · 点击下载`;

        item.append(img, label);
        gallery.append(item);
      }

      setStatus(
        qs("[data-qr-status]"),
        `已生成 ${limited.length} 个二维码（容错 ${errorCorrectionLevel} / 导出 ${size} × ${size}px）${lines.length > 20 ? " · 最多显示前 20 条" : ""}`,
      );
    } catch (error) {
      setStatus(qs("[data-qr-status]"), error instanceof Error ? error.message : "二维码生成失败", true);
    }
  }

  qs("[data-qr-generate]")?.addEventListener("click", () => void renderQr(), { signal });
  ["[data-qr-dark]", "[data-qr-light]", "[data-qr-size]", "[data-qr-margin]", "[data-qr-ecl]"].forEach((sel) => {
    qs(sel)?.addEventListener("change", () => void renderQr(), { signal });
  });
  stage.querySelectorAll<HTMLElement>("[data-qr-preset]").forEach((btn) => {
    btn.addEventListener(
      "click",
      () => {
        setValue(qs("[data-qr-input]"), btn.dataset.qrPreset ?? "");
        void renderQr();
      },
      { signal },
    );
  });

  qs("[data-qr-download]")?.addEventListener(
    "click",
    () => {
      if (!latestQrFirstDataUrl) {
        setStatus(qs("[data-qr-status]"), "请先生成二维码", true);
        return;
      }
      const { size } = getQrOptions();
      const link = document.createElement("a");
      link.href = latestQrFirstDataUrl;
      link.download = `qrcode-${size}.png`;
      link.click();
      showToast(`已下载 ${size} × ${size}px PNG`);
    },
    { signal },
  );

  qs("[data-qr-download-svg]")?.addEventListener(
    "click",
    async () => {
      if (!latestQrFirstText) {
        setStatus(qs("[data-qr-status]"), "请先生成二维码", true);
        return;
      }
      const { dark, light, margin, errorCorrectionLevel } = getQrOptions();
      const svg = await QRCode.toString(latestQrFirstText, {
        type: "svg",
        margin,
        errorCorrectionLevel,
        color: { dark, light },
      });
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "qrcode.svg";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("已导出矢量 SVG");
    },
    { signal },
  );

  qs("[data-qr-copy-image]")?.addEventListener(
    "click",
    async () => {
      if (!latestQrFirstDataUrl) return;
      try {
        const res = await fetch(latestQrFirstDataUrl);
        const blob = await res.blob();
        if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          showToast("二维码图片已复制到剪贴板");
          return;
        }
        throw new Error("unsupported");
      } catch {
        const ok = await copyText(latestQrFirstDataUrl);
        showToast(ok ? "当前浏览器不支持图片剪贴板，已复制 Data URL" : "复制失败", !ok);
      }
    },
    { signal },
  );

  // ─────────────────────────────────────────────────────────────
  // 13. Cron Parser (Standard DOM/DOW OR semantics + Natural Summary)
  // ─────────────────────────────────────────────────────────────
  const cronMonthAliases: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  };
  const cronWeekdayAliases: Record<string, number> = {
    sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
  };
  const weekdayNames = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  const formatCronDate = (date: Date) =>
    date.toLocaleString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

  const formatCronDelta = (date: Date) => {
    const diff = Math.max(0, date.getTime() - Date.now());
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const minutes = Math.ceil((diff % 3600000) / 60000);
    if (days > 0) return `${days} 天 ${hours} 小时后`;
    if (hours > 0) return `${hours} 小时 ${minutes} 分钟后`;
    return `${minutes || 1} 分钟后`;
  };

  function normalizeCronToken(value: string, aliases: Record<string, number> = {}) {
    const lower = value.trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(aliases, lower) ? aliases[lower] : Number(lower);
  }

  function parseCronField(field: string, min: number, max: number, aliases: Record<string, number> = {}) {
    const values = new Set<number>();
    const normalizedField = field.trim().replace(/\?/g, "*");
    if (!normalizedField) throw new Error("Cron 字段不能为空");
    normalizedField.split(",").forEach((part) => {
      const [rangePart, stepPart] = part.trim().split("/");
      const step = stepPart !== undefined ? Number.parseInt(stepPart, 10) : 1;
      if (!Number.isFinite(step) || step < 1) throw new Error(`无效步长：${field}`);
      const range =
        rangePart === "*"
          ? [min, max]
          : rangePart.includes("-")
            ? rangePart.split("-").map((item) => normalizeCronToken(item, aliases))
            : [normalizeCronToken(rangePart, aliases), normalizeCronToken(rangePart, aliases)];
      if (range.length !== 2 || !range.every(Number.isFinite)) throw new Error(`无效字段：${field}`);
      if (range[0] > range[1]) throw new Error(`范围起点不能大于终点：${field}`);
      if (range[0] < min || range[1] > max) throw new Error(`字段超出范围 (${min}-${max})：${field}`);
      for (let value = range[0]; value <= range[1]; value += step) values.add(value);
    });
    return [...values].sort((a, b) => a - b);
  }

  function describeCronField(raw: string, values: number[], unit: string, isWeekday = false) {
    const value = raw.trim();
    if (value === "*" || value === "?") return `每${unit}`;
    if (/^\*\/\d+$/.test(value)) return `每 ${value.slice(2)} ${unit}`;
    const formatVal = (v: number) => (isWeekday ? weekdayNames[v] ?? String(v) : String(v));
    if (values.length <= 6) return `${unit} ${values.map(formatVal).join("、")}`;
    return `${unit} ${formatVal(values[0])}-${formatVal(values[values.length - 1])}（共 ${values.length} 项）`;
  }

  let lastCronTimesText = "";

  function parseCron() {
    try {
      const expression = textValue(qs("[data-cron-expression]")).trim();
      const parts = expression.split(/\s+/);
      if (parts.length !== 5) throw new Error("请输入标准 5 段式 cron 表达式（分 时 日 月 周）");
      ["minute", "hour", "day", "month", "weekday"].forEach((name, index) => {
        setValue(qs(`[data-cron-field='${name}']`), parts[index]);
      });

      const [minute, hour, day, month, weekday] = parts;
      const minutes = parseCronField(minute, 0, 59);
      const hours = parseCronField(hour, 0, 23);
      const days = parseCronField(day, 1, 31);
      const months = parseCronField(month, 1, 12, cronMonthAliases);
      const weekdays = Array.from(
        new Set(parseCronField(weekday, 0, 7, cronWeekdayAliases).map((v) => (v === 7 ? 0 : v))),
      ).sort((a, b) => a - b);

      const dayWildcard = day.trim() === "*" || day.trim() === "?";
      const weekdayWildcard = weekday.trim() === "*" || weekday.trim() === "?";

      const results: Date[] = [];
      const cursor = new Date(Date.now() + 60000);
      cursor.setSeconds(0, 0);
      for (let guard = 0; guard < 525600 && results.length < 8; guard += 1) {
        const matchMonth = months.includes(cursor.getMonth() + 1);
        const matchHour = hours.includes(cursor.getHours());
        const matchMin = minutes.includes(cursor.getMinutes());
        if (matchMonth && matchHour && matchMin) {
          const domMatch = days.includes(cursor.getDate());
          const dowMatch = weekdays.includes(cursor.getDay());
          const dayOk = !dayWildcard && !weekdayWildcard ? domMatch || dowMatch : domMatch && dowMatch;
          if (dayOk) results.push(new Date(cursor));
        }
        cursor.setMinutes(cursor.getMinutes() + 1);
      }

      const summary = [
        describeCronField(month, months, "月"),
        describeCronField(day, days, "日"),
        describeCronField(weekday, weekdays, "星期", true),
        describeCronField(hour, hours, "小时"),
        describeCronField(minute, minutes, "分钟"),
      ].join(" · ");

      setValue(qs("[data-cron-description]"), summary);
      setValue(
        qs("[data-cron-next]"),
        results[0] ? `${formatCronDate(results[0])}\n距离现在 ${formatCronDelta(results[0])}` : "未来一年内没有匹配时间",
      );
      setStatus(qs("[data-cron-description]"), summary);
      if (qs("[data-cron-next]") instanceof HTMLElement) {
        qs("[data-cron-next]")!.dataset.state = results[0] ? "ok" : "error";
      }

      lastCronTimesText = results.map((d, i) => `#${i + 1} ${formatCronDate(d)}`).join("\n");

      const list = qs<HTMLElement>("[data-cron-times]");
      if (list) {
        list.replaceChildren();
        results.forEach((date, index) => {
          const item = document.createElement("div");
          item.className = "cron-time-row";
          const order = document.createElement("span");
          order.textContent = `#${index + 1}`;
          const time = document.createElement("strong");
          time.textContent = formatCronDate(date);
          const delta = document.createElement("em");
          delta.textContent = formatCronDelta(date);
          item.append(order, time, delta);
          list.append(item);
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "解析失败";
      setStatus(qs("[data-cron-description]"), msg, true);
      setStatus(qs("[data-cron-next]"), "无法计算下次执行时间", true);
      lastCronTimesText = "";
      qs<HTMLElement>("[data-cron-times]")?.replaceChildren();
    }
  }

  qs("[data-cron-parse]")?.addEventListener("click", parseCron, { signal });
  qs("[data-cron-expression]")?.addEventListener(
    "keydown",
    (e) => {
      if ((e as KeyboardEvent).key === "Enter") parseCron();
    },
    { signal },
  );
  qs("[data-cron-compose]")?.addEventListener(
    "click",
    () => {
      const parts = ["minute", "hour", "day", "month", "weekday"].map(
        (name) => textValue(qs(`[data-cron-field='${name}']`)).trim() || "*",
      );
      setValue(qs("[data-cron-expression]"), parts.join(" "));
      parseCron();
    },
    { signal },
  );
  qs("[data-cron-copy-times]")?.addEventListener(
    "click",
    async () => {
      if (!lastCronTimesText) return;
      const ok = await copyText(lastCronTimesText);
      showToast(ok ? "已复制最近 8 次执行时间" : "复制失败", !ok);
    },
    { signal },
  );
  stage.querySelectorAll<HTMLElement>("[data-cron-template]").forEach((button) => {
    button.addEventListener(
      "click",
      () => {
        setValue(qs("[data-cron-expression]"), button.dataset.cronTemplate ?? "* * * * *");
        parseCron();
      },
      { signal },
    );
  });

  // ─────────────────────────────────────────────────────────────
  // 14. Image Format Converter (Dropzone + Paste + Resize + Compression Ratio)
  // ─────────────────────────────────────────────────────────────
  const imageState: {
    file: File | null;
    fileName: string;
    originalSize: number;
    url: string;
    blob: Blob | null;
    width: number;
    height: number;
  } = { file: null, fileName: "", originalSize: 0, url: "", blob: null, width: 0, height: 0 };

  const loadImageFile = (file: File) =>
    new Promise<{ img: HTMLImageElement; url: string }>((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      objectUrls.push(url);
      img.onload = () => resolve({ img, url });
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("图片读取失败，请确认文件格式有效"));
      };
      img.src = url;
    });

  const handleImageSelect = async (file: File) => {
    try {
      if (imageState.url) URL.revokeObjectURL(imageState.url);
      const { img, url } = await loadImageFile(file);
      imageState.file = file;
      imageState.fileName = file.name.replace(/\.[^.]+$/, "") || "image";
      imageState.originalSize = file.size;
      imageState.url = url;
      imageState.blob = null;
      imageState.width = img.naturalWidth;
      imageState.height = img.naturalHeight;

      const preview = qs<HTMLImageElement>("[data-image-preview]");
      if (preview) {
        preview.src = url;
        preview.hidden = false;
      }
      const placeholder = qs<HTMLElement>("[data-image-placeholder]");
      if (placeholder) placeholder.hidden = true;

      setValue(qs("[data-image-base64-output]"), "");
      setStatus(
        qs("[data-image-status]"),
        `已载入 ${file.name} · ${img.naturalWidth} × ${img.naturalHeight} · ${formatBytes(file.size)}`,
      );
    } catch (error) {
      setStatus(qs("[data-image-status]"), error instanceof Error ? error.message : "图片读取失败", true);
    }
  };

  qs<HTMLInputElement>("[data-image-file]")?.addEventListener(
    "change",
    (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) void handleImageSelect(file);
    },
    { signal },
  );

  const imageDropZone = qs<HTMLElement>("[data-image-drop]");
  if (imageDropZone) {
    ["dragenter", "dragover"].forEach((ev) => {
      imageDropZone.addEventListener(
        ev,
        (e) => {
          e.preventDefault();
          imageDropZone.classList.add("is-dragover");
        },
        { signal },
      );
    });
    ["dragleave", "drop"].forEach((ev) => {
      imageDropZone.addEventListener(
        ev,
        (e) => {
          e.preventDefault();
          imageDropZone.classList.remove("is-dragover");
        },
        { signal },
      );
    });
    imageDropZone.addEventListener(
      "drop",
      (e) => {
        const file = (e as DragEvent).dataTransfer?.files?.[0];
        if (file && file.type.startsWith("image/")) void handleImageSelect(file);
      },
      { signal },
    );
  }

  const updateQualityLabel = () => {
    const val = Number.parseFloat(textValue(qs("[data-image-quality]")) || "0.82");
    setValue(qs("[data-image-quality-label]"), `${Math.round(val * 100)}%`);
  };
  qs("[data-image-quality]")?.addEventListener("input", updateQualityLabel, { signal });
  updateQualityLabel();

  qs("[data-image-convert]")?.addEventListener(
    "click",
    async () => {
      try {
        if (!imageState.file) throw new Error("请先选择、拖拽或粘贴图片");
        const canvas = qs<HTMLCanvasElement>("[data-image-canvas]");
        if (!canvas) throw new Error("当前浏览器不支持 Canvas");
        const { img, url } = await loadImageFile(imageState.file);
        const maxWidth = Number.parseInt(textValue(qs("[data-image-max-width]")), 10) || 0;
        const scale = maxWidth > 0 && img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
        const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
        const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("无法创建 Canvas 上下文");
        const type = textValue(qs("[data-image-format]")) || "image/webp";
        if (type === "image/jpeg") {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, targetW, targetH);
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        URL.revokeObjectURL(url);

        const quality = Number.parseFloat(textValue(qs("[data-image-quality]")) || "0.82");
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
        if (!blob) throw new Error("图片转换失败");
        imageState.blob = blob;

        const ratio = imageState.originalSize > 0 ? ((blob.size - imageState.originalSize) / imageState.originalSize) * 100 : 0;
        const ratioText = `${ratio <= 0 ? "" : "+"}${ratio.toFixed(1)}%`;
        setStatus(
          qs("[data-image-status]"),
          `转换完成 · ${targetW} × ${targetH} · ${formatBytes(imageState.originalSize)} → ${formatBytes(blob.size)}（${ratioText}）`,
        );
        setValue(qs("[data-image-base64-output]"), "");
      } catch (error) {
        setStatus(qs("[data-image-status]"), error instanceof Error ? error.message : "图片转换失败", true);
      }
    },
    { signal },
  );

  qs("[data-image-download]")?.addEventListener(
    "click",
    () => {
      if (!imageState.blob) {
        setStatus(qs("[data-image-status]"), "请先点击「转换」生成目标图片", true);
        return;
      }
      const type = textValue(qs("[data-image-format]")) || "image/webp";
      const ext = type.includes("jpeg") ? "jpg" : type.split("/")[1];
      const url = URL.createObjectURL(imageState.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${imageState.fileName || "image"}.${ext}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    { signal },
  );

  qs("[data-image-base64]")?.addEventListener(
    "click",
    () => {
      if (!imageState.blob) {
        setStatus(qs("[data-image-status]"), "请先转换图片", true);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setValue(qs("[data-image-base64-output]"), String(reader.result ?? ""));
        showToast("已导出 Base64 Data URL");
      };
      reader.readAsDataURL(imageState.blob);
    },
    { signal },
  );

  // ─────────────────────────────────────────────────────────────
  // 15. Base64 Image Converter (Drop + Paste + CSS/HTML Export + Smart Ext)
  // ─────────────────────────────────────────────────────────────
  let base64ImageUrl = "";

  const applyBase64ImagePreview = (dataUrl: string, label: string) => {
    base64ImageUrl = dataUrl;
    const preview = qs<HTMLImageElement>("[data-b64-image-preview]");
    const placeholder = qs<HTMLElement>("[data-b64-placeholder]");
    if (preview) {
      preview.onload = () => {
        setStatus(
          qs("[data-b64-image-status]"),
          `${label} · ${preview.naturalWidth} × ${preview.naturalHeight} · Base64 ${formatBytes(dataUrl.length)}`,
        );
      };
      preview.onerror = () => {
        setStatus(qs("[data-b64-image-status]"), "无法解析为有效图片，请检查 Base64 内容", true);
      };
      preview.src = dataUrl;
      preview.hidden = false;
    }
    if (placeholder) placeholder.hidden = true;
  };

  const readFileToBase64Image = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      setValue(qs("[data-b64-image-text]"), result);
      applyBase64ImagePreview(result, file.name);
    };
    reader.readAsDataURL(file);
  };

  qs<HTMLInputElement>("[data-b64-image-file]")?.addEventListener(
    "change",
    (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) readFileToBase64Image(file);
    },
    { signal },
  );

  const b64DropZone = qs<HTMLElement>("[data-b64-drop]");
  if (b64DropZone) {
    ["dragenter", "dragover"].forEach((ev) => {
      b64DropZone.addEventListener(
        ev,
        (e) => {
          e.preventDefault();
          b64DropZone.classList.add("is-dragover");
        },
        { signal },
      );
    });
    ["dragleave", "drop"].forEach((ev) => {
      b64DropZone.addEventListener(
        ev,
        (e) => {
          e.preventDefault();
          b64DropZone.classList.remove("is-dragover");
        },
        { signal },
      );
    });
    b64DropZone.addEventListener(
      "drop",
      (e) => {
        const file = (e as DragEvent).dataTransfer?.files?.[0];
        if (file && file.type.startsWith("image/")) readFileToBase64Image(file);
      },
      { signal },
    );
  }

  // Global clipboard paste support when image-convert or base64-image is active
  window.addEventListener(
    "paste",
    (event) => {
      if (activeToolId !== "image-convert" && activeToolId !== "base64-image") return;
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            if (activeToolId === "image-convert") void handleImageSelect(file);
            else readFileToBase64Image(file);
            showToast("已粘贴剪贴板图片");
            break;
          }
        }
      }
    },
    { signal },
  );

  qs("[data-b64-text-to-image]")?.addEventListener(
    "click",
    () => {
      const raw = textValue(qs("[data-b64-image-text]")).trim();
      if (!raw) {
        setStatus(qs("[data-b64-image-status]"), "请先粘贴 Base64 或 Data URL", true);
        return;
      }
      const dataUrl = raw.startsWith("data:") ? raw : `data:image/png;base64,${raw}`;
      applyBase64ImagePreview(dataUrl, "Base64 还原图片");
    },
    { signal },
  );

  qs("[data-b64-copy-css]")?.addEventListener(
    "click",
    async () => {
      const val = textValue(qs("[data-b64-image-text]")).trim();
      if (!val) return;
      const dataUrl = val.startsWith("data:") ? val : `data:image/png;base64,${val}`;
      const ok = await copyText(`background-image: url("${dataUrl}");`);
      showToast(ok ? "已复制 CSS background-image" : "复制失败", !ok);
    },
    { signal },
  );

  qs("[data-b64-copy-html]")?.addEventListener(
    "click",
    async () => {
      const val = textValue(qs("[data-b64-image-text]")).trim();
      if (!val) return;
      const dataUrl = val.startsWith("data:") ? val : `data:image/png;base64,${val}`;
      const ok = await copyText(`<img src="${dataUrl}" alt="" />`);
      showToast(ok ? "已复制 HTML <img> 标签" : "复制失败", !ok);
    },
    { signal },
  );

  qs("[data-b64-image-download]")?.addEventListener(
    "click",
    () => {
      if (!base64ImageUrl) {
        setStatus(qs("[data-b64-image-status]"), "请先转换或还原图片", true);
        return;
      }
      const mimeMatch = base64ImageUrl.match(/^data:image\/([a-z0-9+.-]+);/i);
      let ext = (mimeMatch?.[1] ?? "png").toLowerCase();
      if (ext === "jpeg") ext = "jpg";
      if (ext === "svg+xml") ext = "svg";
      const link = document.createElement("a");
      link.href = base64ImageUrl;
      link.download = `base64-image.${ext}`;
      link.click();
    },
    { signal },
  );

  // ─────────────────────────────────────────────────────────────
  // 16. Color Converter + WCAG Contrast + CSS Gradient Generator
  // ─────────────────────────────────────────────────────────────
  function hslToRgb(h: number, s: number, l: number): [number, number, number] {
    s /= 100;
    l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function parseColor(value: string): [number, number, number] {
    const input = value.trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(input)) {
      const hex =
        input.length === 4
          ? `#${[...input.slice(1)].map((c) => c + c).join("")}`
          : input.slice(0, 7);
      return [
        Number.parseInt(hex.slice(1, 3), 16),
        Number.parseInt(hex.slice(3, 5), 16),
        Number.parseInt(hex.slice(5, 7), 16),
      ];
    }
    const rgb = input.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i);
    if (rgb) {
      return [clamp(Number(rgb[1]), 0, 255), clamp(Number(rgb[2]), 0, 255), clamp(Number(rgb[3]), 0, 255)];
    }
    const hsl = input.match(/^hsla?\(\s*(\d{1,3})(?:deg)?[\s,]+(\d{1,3})%[\s,]+(\d{1,3})%/i);
    if (hsl) {
      return hslToRgb(((Number(hsl[1]) % 360) + 360) % 360, clamp(Number(hsl[2]), 0, 100), clamp(Number(hsl[3]), 0, 100));
    }
    throw new Error("请输入有效的 HEX、RGB 或 HSL 颜色值");
  }

  function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
  }

  function relativeLuminance(r: number, g: number, b: number) {
    const channel = (c: number) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }

  function contrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]) {
    const l1 = relativeLuminance(...rgb1);
    const l2 = relativeLuminance(...rgb2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function updateColor() {
    try {
      const rgb = parseColor(textValue(qs("[data-color-input]")));
      const [r, g, b] = rgb;
      const hex = `#${[r, g, b].map((v) => clamp(v, 0, 255).toString(16).padStart(2, "0")).join("")}`;
      const [h, s, l] = rgbToHsl(r, g, b);

      setValue(qs("[data-color-picker]"), hex);
      setValue(qs("[data-color-out-hex]"), hex.toUpperCase());
      setValue(qs("[data-color-out-rgb]"), `rgb(${r}, ${g}, ${b})`);
      setValue(qs("[data-color-out-hsl]"), `hsl(${h} ${s}% ${l}%)`);

      const preview = qs<HTMLElement>("[data-color-preview]");
      if (preview) preview.style.background = hex;

      const onWhite = contrastRatio(rgb, [255, 255, 255]);
      const onInk = contrastRatio(rgb, [23, 35, 59]);
      setValue(
        qs("[data-color-contrast]"),
        `配白字 ${onWhite.toFixed(2)}:1 (${onWhite >= 4.5 ? "AA✓" : "偏低"}) · 配深字 ${onInk.toFixed(2)}:1 (${onInk >= 4.5 ? "AA✓" : "偏低"})`,
      );
      setStatus(qs("[data-color-status]"), `已转换 · ${hex.toUpperCase()}`);
    } catch (error) {
      setStatus(qs("[data-color-status]"), error instanceof Error ? error.message : "颜色格式无法识别", true);
    }
  }

  const updateGradient = () => {
    const start = textValue(qs("[data-grad-start]")) || "#2f6fe4";
    const end = textValue(qs("[data-grad-end]")) || "#ff7a2f";
    const angle = textValue(qs("[data-grad-angle]")) || "135";
    const type = textValue(qs("[data-grad-type]")) || "linear";
    setValue(qs("[data-grad-angle-label]"), `${angle}°`);
    const cssValue =
      type === "radial"
        ? `radial-gradient(circle, ${start}, ${end})`
        : `linear-gradient(${angle}deg, ${start}, ${end})`;
    const preview = qs<HTMLElement>("[data-grad-preview]");
    if (preview) preview.style.background = cssValue;
    setValue(qs("[data-grad-code]"), `background: ${cssValue};`);
  };

  qs("[data-color-picker]")?.addEventListener(
    "input",
    () => {
      setValue(qs("[data-color-input]"), textValue(qs("[data-color-picker]")));
      updateColor();
    },
    { signal },
  );
  qs("[data-color-input]")?.addEventListener("input", updateColor, { signal });
  ["[data-grad-start]", "[data-grad-end]", "[data-grad-angle]", "[data-grad-type]"].forEach((sel) => {
    qs(sel)?.addEventListener("input", updateGradient, { signal });
    qs(sel)?.addEventListener("change", updateGradient, { signal });
  });
  qs("[data-grad-random]")?.addEventListener(
    "click",
    () => {
      const randHex = () =>
        `#${Math.floor(Math.random() * 0xffffff)
          .toString(16)
          .padStart(6, "0")}`;
      setValue(qs("[data-grad-start]"), randHex());
      setValue(qs("[data-grad-end]"), randHex());
      setValue(qs("[data-grad-angle]"), String(Math.floor(Math.random() * 36) * 10));
      updateGradient();
    },
    { signal },
  );
  updateColor();
  updateGradient();

  // ─────────────────────────────────────────────────────────────
  // 17. Diff Tool (Split / Unified + Options + Swap)
  // ─────────────────────────────────────────────────────────────
  function splitDiffLines(value: string) {
    if (!value) return [];
    const lines = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    if (lines[lines.length - 1] === "") lines.pop();
    return lines;
  }

  function createDiffCode(text: string, pairText: string | null, side: "left" | "right", changed: boolean) {
    const code = document.createElement("span");
    code.className = "diff-code";
    if (!changed || pairText === null) {
      code.textContent = text || " ";
      return code;
    }
    diffChars(side === "left" ? text : pairText, side === "left" ? pairText : text).forEach((part) => {
      if (side === "left" && part.added) return;
      if (side === "right" && part.removed) return;
      const span = document.createElement("span");
      span.className = part.removed ? "diff-char-remove" : part.added ? "diff-char-add" : "";
      span.textContent = part.value;
      code.append(span);
    });
    if (!code.textContent) code.textContent = " ";
    return code;
  }

  function runDiff() {
    const output = qs<HTMLElement>("[data-diff-output]");
    if (!output) return;
    output.replaceChildren();

    const leftRaw = textValue(qs("[data-diff-left]"));
    const rightRaw = textValue(qs("[data-diff-right]"));
    const viewMode = textValue(qs("[data-diff-mode]")) || "split";
    const ignoreWs = Boolean(qs<HTMLInputElement>("[data-diff-ignore-ws]")?.checked);
    const ignoreCase = Boolean(qs<HTMLInputElement>("[data-diff-ignore-case]")?.checked);
    const onlyChanges = Boolean(qs<HTMLInputElement>("[data-diff-only-changes]")?.checked);

    const leftCompare = ignoreCase ? leftRaw.toLowerCase() : leftRaw;
    const rightCompare = ignoreCase ? rightRaw.toLowerCase() : rightRaw;
    const parts = diffLines(leftCompare, rightCompare, { ignoreWhitespace: ignoreWs });
    let added = 0;
    let removed = 0;
    let leftLine = 1;
    let rightLine = 1;

    output.classList.toggle("is-unified", viewMode === "unified");

    if (viewMode === "unified") {
      const unified = document.createElement("section");
      unified.className = "diff-pane unified";
      const body = document.createElement("div");
      body.className = "diff-pane-body";

      parts.forEach((part) => {
        const lines = splitDiffLines(part.value);
        lines.forEach((line) => {
          if (part.removed) {
            removed += 1;
            const row = document.createElement("div");
            row.className = "diff-line diff-removed";
            const num = document.createElement("span");
            num.className = "diff-line-number";
            num.textContent = `-${leftLine++}`;
            const code = document.createElement("span");
            code.className = "diff-code";
            code.textContent = line || " ";
            row.append(num, code);
            body.append(row);
          } else if (part.added) {
            added += 1;
            const row = document.createElement("div");
            row.className = "diff-line diff-added";
            const num = document.createElement("span");
            num.className = "diff-line-number";
            num.textContent = `+${rightLine++}`;
            const code = document.createElement("span");
            code.className = "diff-code";
            code.textContent = line || " ";
            row.append(num, code);
            body.append(row);
          } else {
            const ln = leftLine++;
            rightLine++;
            if (onlyChanges) return;
            const row = document.createElement("div");
            row.className = "diff-line diff-same";
            const num = document.createElement("span");
            num.className = "diff-line-number";
            num.textContent = String(ln);
            const code = document.createElement("span");
            code.className = "diff-code";
            code.textContent = line || " ";
            row.append(num, code);
            body.append(row);
          }
        });
      });

      unified.append(body);
      output.append(unified);
    } else {
      const makePane = (title: string, tone: "removed" | "added") => {
        const pane = document.createElement("section");
        pane.className = `diff-pane ${tone}`;
        const head = document.createElement("div");
        head.className = "diff-pane-head";
        const label = document.createElement("strong");
        label.textContent = title;
        const meta = document.createElement("span");
        head.append(label, meta);
        const body = document.createElement("div");
        body.className = "diff-pane-body";
        pane.append(head, body);
        return { pane, body, meta };
      };

      const leftPane = makePane("原文本 / 删除", "removed");
      const rightPane = makePane("新文本 / 新增", "added");

      const appendRow = (
        container: HTMLElement,
        number: number | "",
        text: string,
        pairText: string | null,
        side: "left" | "right",
        type: string,
        changed: boolean,
      ) => {
        const row = document.createElement("div");
        row.className = `diff-line diff-${type}`;
        const numEl = document.createElement("span");
        numEl.className = "diff-line-number";
        numEl.textContent = number ? String(number) : "";
        row.append(numEl, createDiffCode(text, pairText, side, changed));
        container.append(row);
      };

      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        if (part.removed && parts[i + 1]?.added) {
          const removedLines = splitDiffLines(part.value);
          const addedLines = splitDiffLines(parts[i + 1].value);
          const len = Math.max(removedLines.length, addedLines.length);
          for (let j = 0; j < len; j += 1) {
            const left = removedLines[j] !== undefined ? { n: leftLine++, t: removedLines[j] } : null;
            const right = addedLines[j] !== undefined ? { n: rightLine++, t: addedLines[j] } : null;
            if (left) removed += 1;
            if (right) added += 1;
            const changed = Boolean(left && right);
            appendRow(leftPane.body, left?.n ?? "", left?.t ?? "", right?.t ?? null, "left", left ? "removed" : "empty", changed);
            appendRow(rightPane.body, right?.n ?? "", right?.t ?? "", left?.t ?? null, "right", right ? "added" : "empty", changed);
          }
          i += 1;
          continue;
        }

        const lines = splitDiffLines(part.value);
        lines.forEach((line) => {
          if (part.removed) {
            removed += 1;
            appendRow(leftPane.body, leftLine++, line, null, "left", "removed", false);
            appendRow(rightPane.body, "", "", null, "right", "empty", false);
          } else if (part.added) {
            added += 1;
            appendRow(leftPane.body, "", "", null, "left", "empty", false);
            appendRow(rightPane.body, rightLine++, line, null, "right", "added", false);
          } else {
            const ln = leftLine++;
            const rn = rightLine++;
            if (onlyChanges) return;
            appendRow(leftPane.body, ln, line, line, "left", "same", false);
            appendRow(rightPane.body, rn, line, line, "right", "same", false);
          }
        });
      }

      leftPane.meta.textContent = `-${removed} 行`;
      rightPane.meta.textContent = `+${added} 行`;
      output.append(leftPane.pane, rightPane.pane);
    }

    setStatus(qs("[data-diff-status]"), added === 0 && removed === 0 ? "两段文本完全一致 ✓" : `删除 ${removed} 行 / 新增 ${added} 行`);
  }

  qs("[data-diff-run]")?.addEventListener("click", runDiff, { signal });
  ["[data-diff-mode]", "[data-diff-ignore-ws]", "[data-diff-ignore-case]", "[data-diff-only-changes]"].forEach((sel) => {
    qs(sel)?.addEventListener("change", runDiff, { signal });
  });
  qs("[data-diff-swap]")?.addEventListener(
    "click",
    () => {
      const left = textValue(qs("[data-diff-left]"));
      const right = textValue(qs("[data-diff-right]"));
      setValue(qs("[data-diff-left]"), right);
      setValue(qs("[data-diff-right]"), left);
      runDiff();
    },
    { signal },
  );
  qs("[data-diff-clear]")?.addEventListener(
    "click",
    () => {
      setValue(qs("[data-diff-left]"), "");
      setValue(qs("[data-diff-right]"), "");
      runDiff();
    },
    { signal },
  );
  runDiff();

  // ─────────────────────────────────────────────────────────────
  // 18. Prompt Drawer (Local Persistence + Variable Interpolation)
  // ─────────────────────────────────────────────────────────────
  const loadPrompts = (): PromptEntry[] => {
    try {
      const raw = localStorage.getItem(PROMPT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return structuredClone(DEFAULT_PROMPTS);
  };

  let promptList: PromptEntry[] = loadPrompts();
  let activePromptId = promptList[0]?.id ?? "";
  let promptVarValues: Record<string, string> = {};

  const savePrompts = () => {
    try {
      localStorage.setItem(PROMPT_STORAGE_KEY, JSON.stringify(promptList));
    } catch {
      // ignore
    }
  };

  const extractPromptVars = (content: string) =>
    Array.from(new Set(Array.from(content.matchAll(/\{\{\s*([^{}\s]+)\s*\}\}/g), (m) => m[1])));

  const renderInterpolatedPrompt = (content: string) =>
    content.replace(/\{\{\s*([^{}\s]+)\s*\}\}/g, (full, name) => {
      const val = promptVarValues[name]?.trim();
      return val ? val : full;
    });

  const renderPromptVarsUI = () => {
    const varsWrap = qs<HTMLElement>("[data-prompt-vars]");
    if (!varsWrap) return;
    const content = textValue(qs("[data-prompt-content]"));
    const vars = extractPromptVars(content);
    varsWrap.replaceChildren();
    varsWrap.hidden = vars.length === 0;
    vars.forEach((varName) => {
      const label = document.createElement("label");
      label.className = "prompt-var-field";
      const span = document.createElement("span");
      span.textContent = `{{${varName}}}`;
      const input = document.createElement("input");
      input.className = "tool-control";
      input.placeholder = `填入 ${varName}`;
      input.value = promptVarValues[varName] ?? "";
      input.addEventListener("input", () => {
        promptVarValues[varName] = input.value;
      });
      label.append(span, input);
      varsWrap.append(label);
    });
  };

  const selectPrompt = (id: string) => {
    const item = promptList.find((entry) => entry.id === id) ?? promptList[0];
    if (!item) return;
    activePromptId = item.id;
    promptVarValues = {};
    setValue(qs("[data-prompt-title]"), item.title);
    setValue(qs("[data-prompt-category]"), item.category);
    setValue(qs("[data-prompt-content]"), item.content);
    setValue(qs("[data-prompt-note]"), item.note);
    renderPromptList();
    renderPromptVarsUI();
  };

  const renderPromptList = () => {
    const listEl = qs<HTMLElement>("[data-prompt-list]");
    if (!listEl) return;
    const keyword = textValue(qs("[data-prompt-search]")).trim().toLowerCase();
    listEl.replaceChildren();
    const filtered = promptList.filter((item) => {
      if (!keyword) return true;
      return `${item.title} ${item.category} ${item.content} ${item.note}`.toLowerCase().includes(keyword);
    });
    filtered.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `prompt-list-item${item.id === activePromptId ? " is-active" : ""}`;
      const title = document.createElement("strong");
      title.textContent = item.title || "未命名模板";
      const cat = document.createElement("small");
      cat.textContent = item.category || "通用";
      btn.append(title, cat);
      btn.addEventListener("click", () => selectPrompt(item.id));
      listEl.append(btn);
    });
  };

  qs("[data-prompt-search]")?.addEventListener("input", renderPromptList, { signal });
  qs("[data-prompt-content]")?.addEventListener("input", renderPromptVarsUI, { signal });

  qs("[data-prompt-new]")?.addEventListener(
    "click",
    () => {
      const next: PromptEntry = {
        id: `prompt-${Date.now()}`,
        title: "新建提示词",
        category: "自定义",
        content: "请围绕 {{topic}} 输出简洁清晰的要点总结：",
        note: "",
      };
      promptList.unshift(next);
      savePrompts();
      selectPrompt(next.id);
      setStatus(qs("[data-prompt-status]"), "已新建模板，编辑后点击「保存」");
    },
    { signal },
  );

  qs("[data-prompt-save]")?.addEventListener(
    "click",
    () => {
      const current = promptList.find((item) => item.id === activePromptId);
      if (!current) return;
      current.title = textValue(qs("[data-prompt-title]")).trim() || "未命名模板";
      current.category = textValue(qs("[data-prompt-category]")).trim() || "通用";
      current.content = textValue(qs("[data-prompt-content]"));
      current.note = textValue(qs("[data-prompt-note]"));
      savePrompts();
      renderPromptList();
      setStatus(qs("[data-prompt-status]"), `已保存到本地浏览器（共 ${promptList.length} 条）`);
      showToast("模板已保存");
    },
    { signal },
  );

  qs("[data-prompt-delete]")?.addEventListener(
    "click",
    () => {
      if (promptList.length <= 1) {
        setStatus(qs("[data-prompt-status]"), "至少保留一条模板", true);
        return;
      }
      promptList = promptList.filter((item) => item.id !== activePromptId);
      savePrompts();
      selectPrompt(promptList[0].id);
      setStatus(qs("[data-prompt-status]"), "已删除模板");
    },
    { signal },
  );

  qs("[data-prompt-copy]")?.addEventListener(
    "click",
    async () => {
      const rendered = renderInterpolatedPrompt(textValue(qs("[data-prompt-content]")));
      const ok = await copyText(rendered);
      showToast(ok ? "已复制填充后的 Prompt" : "复制失败", !ok);
    },
    { signal },
  );

  qs("[data-prompt-reset]")?.addEventListener(
    "click",
    () => {
      promptList = structuredClone(DEFAULT_PROMPTS);
      savePrompts();
      selectPrompt(promptList[0].id);
      setStatus(qs("[data-prompt-status]"), "已恢复默认示例模板");
    },
    { signal },
  );

  selectPrompt(activePromptId);

  // ─────────────────────────────────────────────────────────────
  // Global copy-target handler
  // ─────────────────────────────────────────────────────────────
  stage.querySelectorAll<HTMLElement>("[data-copy-target]").forEach((button) => {
    button.addEventListener(
      "click",
      async () => {
        const target = stage.querySelector(button.dataset.copyTarget ?? "");
        const value = textValue(target);
        if (!value) {
          showToast("暂无可复制内容", true);
          return;
        }
        const copied = await copyText(value);
        const origin = button.textContent ?? "复制";
        button.textContent = copied ? "已复制 ✓" : "失败";
        showToast(copied ? "已复制到剪贴板" : "复制失败", !copied);
        window.setTimeout(() => {
          button.textContent = origin;
        }, 1200);
      },
      { signal },
    );
  });

  // Initial route / hash
  const hashId = decodeURIComponent(location.hash.replace("#", ""));
  let savedId = "";
  try {
    savedId = localStorage.getItem(RECENT_TOOL_STORAGE_KEY) ?? "";
  } catch {
    // ignore
  }
  const initialId =
    (hashId && cards.some((c) => c.dataset.toolId === hashId) && hashId) ||
    (savedId && cards.some((c) => c.dataset.toolId === savedId) && savedId) ||
    cards[0]?.dataset.toolId ||
    "json";

  openTool(initialId, false);
  applyFilter();
  parseCron();
  void renderQr();
}
