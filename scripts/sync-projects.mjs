#!/usr/bin/env node
/**
 * Auto-sync public GitHub repositories into monochrome Light/Dark SVG cards
 * and update README.md between <!-- PROJECTS:START --> and <!-- PROJECTS:END -->.
 *
 * Zero external dependencies (Node.js 20+).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const REPOS_DIR = path.join(ROOT, "assets", "repos");
const README_PATH = path.join(ROOT, "README.md");
const OVERRIDES_PATH = path.join(ROOT, "projects.overrides.json");

const OWNER = process.env.GITHUB_REPOSITORY_OWNER || process.env.GH_USER || "lazy-jig";
const TOKEN = process.env.GITHUB_TOKEN || "";
const MAX_REPOS = Number(process.env.MAX_REPOS || 6);
const INCLUDE_FORKS = process.env.INCLUDE_FORKS === "true";

const START_MARKER = "<!-- PROJECTS:START -->";
const END_MARKER = "<!-- PROJECTS:END -->";

const THEMES = {
  light: {
    cardBg: "#FFFFFF",
    cardStroke: "#E2DFD7",
    pillBg: "#F4F2EC",
    pillStroke: "#E2DFD7",
    pillText: "#4B4A45",
    badgeBg: "#171717",
    badgeText: "#F6F5F2",
    title: "#141413",
    desc1: "#4B4A45",
    desc2: "#78756E",
    meta: "#78756E",
    tagBg: "#F6F5F2",
    tagStroke: "#E5E2DB",
    tagText: "#171717",
    dotColor: "#171717",
  },
  dark: {
    cardBg: "#181816",
    cardStroke: "#2D2C28",
    pillBg: "#22211E",
    pillStroke: "#32302C",
    pillText: "#B5B2A8",
    badgeBg: "#F3F2EE",
    badgeText: "#111110",
    title: "#F3F2EE",
    desc1: "#D4D1C8",
    desc2: "#9A978F",
    meta: "#9A978F",
    tagBg: "#22211E",
    tagStroke: "#32302C",
    tagText: "#F3F2EE",
    dotColor: "#F3F2EE",
  },
};

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isWideChar(ch) {
  const cp = ch.codePointAt(0);
  return (
    (cp >= 0x2e80 && cp <= 0x9fff) ||
    (cp >= 0xac00 && cp <= 0xd7af) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xffef) ||
    (cp >= 0x20000 && cp <= 0x2fa1f)
  );
}

function measureUnits(str) {
  let w = 0;
  for (const ch of String(str)) {
    if (isWideChar(ch)) w += 1.95;
    else if (/[A-ZMW@#%&]/.test(ch)) w += 1.12;
    else if (/[ilI1.,:;'|! ]/.test(ch)) w += 0.58;
    else w += 0.92;
  }
  return w;
}

function wrapTwoLines(text, maxUnits = 84) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return ["No description provided yet.", ""];
  if (measureUnits(clean) <= maxUnits) return [clean, ""];

  const hasSpaces = clean.includes(" ");
  const tokens = hasSpaces ? clean.split(/(\s+)/) : [...clean];
  let line1 = "";
  let idx = 0;

  while (idx < tokens.length) {
    const candidate = (line1 + tokens[idx]).trimEnd();
    if (measureUnits(candidate) > maxUnits && line1.trim()) break;
    line1 += tokens[idx];
    idx++;
  }

  let rest = tokens.slice(idx).join("").trim();
  line1 = line1.trim();

  if (!rest) return [line1, ""];
  if (measureUnits(rest) <= maxUnits) return [line1, rest];

  let line2 = "";
  for (const ch of rest) {
    if (measureUnits(line2 + ch + "…") > maxUnits) break;
    line2 += ch;
  }
  return [line1, line2.trimEnd() + "…"];
}

function formatDate(iso) {
  if (!iso) return "";
  return String(iso).slice(0, 10);
}

function safeSlug(name) {
  return String(name).replace(/[^a-zA-Z0-9._-]/g, "-");
}

function renderCardSvg(repo, index, mode, override) {
  const t = THEMES[mode];
  const idxLabel = `PROJECT · ${String(index + 1).padStart(2, "0")}`;

  // Top-right inverted pill: prefer License + Release tag, else License + Language, else Language/Public
  const badgeParts = [];
  if (repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION") {
    badgeParts.push(repo.license.spdx_id);
  }
  if (repo.latestTag) {
    badgeParts.push(repo.latestTag);
  } else if (repo.language) {
    badgeParts.push(repo.language);
  }
  const badgeText = badgeParts.length ? badgeParts.join(" · ") : "Public";
  const badgeWidth = Math.max(76, Math.round(measureUnits(badgeText) * 7.1 + 28));
  const badgeX = 860 - 28 - badgeWidth;

  // Compact live stats to the left of the top-right badge
  const statsParts = [`★ ${repo.stargazers_count ?? 0}`];
  if ((repo.forks_count ?? 0) > 0) statsParts.push(`⑂ ${repo.forks_count}`);
  const pushed = formatDate(repo.pushed_at);
  if (pushed) statsParts.push(pushed);
  const statsText = statsParts.join("  ·  ");

  // Description lines
  let line1 = "";
  let line2 = "";
  if (override?.line1) {
    line1 = override.line1;
    line2 = override.line2 || "";
  } else {
    [line1, line2] = wrapTwoLines(repo.description, 84);
  }

  // Bottom tags: custom override tags OR language + topics
  let rawTags = [];
  if (Array.isArray(override?.tags) && override.tags.length) {
    rawTags = override.tags;
  } else {
    if (repo.language) rawTags.push(repo.language);
    if (Array.isArray(repo.topics)) {
      for (const topic of repo.topics) {
        if (rawTags.length >= 5) break;
        if (topic.toLowerCase() !== String(repo.language || "").toLowerCase()) {
          rawTags.push(topic);
        }
      }
    }
    if (repo.fork) rawTags.push("Fork");
    if (rawTags.length < 2) rawTags.push(repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? `${repo.license.spdx_id} License` : "Open Source");
  }

  // Render tags dynamically without overflowing 804px content width
  let tagX = 0;
  const maxTagsWidth = 804;
  const tagNodes = [];
  for (const raw of rawTags.slice(0, 6)) {
    const label = String(raw).trim();
    if (!label) continue;
    const isMono = /^[a-zA-Z0-9.+_\- /]+$/.test(label);
    const pxPerUnit = isMono ? 7.2 : 6.7;
    const w = Math.max(58, Math.round(measureUnits(label) * pxPerUnit + 26));
    if (tagX + w > maxTagsWidth) break;
    tagNodes.push(
      `    <rect x="${tagX}" y="0" width="${w}" height="24" rx="12" fill="${t.tagBg}" stroke="${t.tagStroke}"/>`,
      `    <text x="${tagX + w / 2}" y="15.5" text-anchor="middle" class="${isMono ? "f-mono" : "f-sans"}" font-size="${isMono ? "11" : "11.5"}" fill="${t.tagText}">${escapeXml(label)}</text>`
    );
    tagX += w + 10;
  }

  const height = line2 ? 196 : 176;
  const tagsY = line2 ? 152 : 132;
  const desc1Y = 112;
  const desc2Y = 134;

  // Truncate very long repo names gracefully
  const displayName =
    measureUnits(repo.name) > 54 ? repo.name.slice(0, 48) + "…" : repo.name;

  return `<svg width="860" height="${height}" viewBox="0 0 860 ${height}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Project: ${escapeXml(repo.name)}">
  <defs>
    <style>
      .f-sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif; }
      .f-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    </style>
  </defs>

  <rect x="0.5" y="0.5" width="859" height="${height - 1}" rx="16" fill="${t.cardBg}" stroke="${t.cardStroke}"/>

  <!-- Top bar -->
  <rect x="28" y="24" width="108" height="22" rx="11" fill="${t.pillBg}" stroke="${t.pillStroke}"/>
  <text x="82" y="38.5" text-anchor="middle" class="f-mono" font-size="10.5" fill="${t.pillText}" letter-spacing="0.9">${escapeXml(idxLabel)}</text>

  <text x="${badgeX - 14}" y="38.5" text-anchor="end" class="f-mono" font-size="11" fill="${t.meta}">${escapeXml(statsText)}</text>

  <rect x="${badgeX}" y="24" width="${badgeWidth}" height="22" rx="11" fill="${t.badgeBg}"/>
  <text x="${badgeX + badgeWidth / 2}" y="38.5" text-anchor="middle" class="f-mono" font-size="10.5" fill="${t.badgeText}" font-weight="600">${escapeXml(badgeText)}</text>

  <!-- Title & description -->
  <text x="28" y="82" class="f-mono" font-size="21" font-weight="700" fill="${t.title}" letter-spacing="-0.4">${escapeXml(displayName)}</text>
  <text x="28" y="${desc1Y}" class="f-sans" font-size="13.5" fill="${t.desc1}">${escapeXml(line1)}</text>
${line2 ? `  <text x="28" y="${desc2Y}" class="f-sans" font-size="12.5" fill="${t.desc2}">${escapeXml(line2)}</text>\n` : ""}
  <!-- Tags -->
  <g transform="translate(28, ${tagsY})">
${tagNodes.join("\n")}
  </g>
</svg>
`;
}

async function ghFetch(url) {
  const headers = {
    "User-Agent": "lazy-jig-profile-sync",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchLatestTag(owner, repoName) {
  try {
    const rel = await ghFetch(`https://api.github.com/repos/${owner}/${repoName}/releases/latest`);
    return typeof rel?.tag_name === "string" ? rel.tag_name : "";
  } catch {
    return "";
  }
}

function loadOverrides() {
  if (!fs.existsSync(OVERRIDES_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(OVERRIDES_PATH, "utf8"));
  } catch {
    return {};
  }
}

async function main() {
  const overrides = loadOverrides();
  const rawRepos = await ghFetch(
    `https://api.github.com/users/${encodeURIComponent(OWNER)}/repos?type=owner&sort=pushed&per_page=100`
  );

  const filtered = rawRepos
    .filter((r) => {
      if (!r || r.private || r.archived) return false;
      if (String(r.name).toLowerCase() === OWNER.toLowerCase()) return false;
      if (!INCLUDE_FORKS && r.fork) return false;
      return true;
    })
    .sort((a, b) => {
      const starDiff = (b.stargazers_count || 0) - (a.stargazers_count || 0);
      if (starDiff !== 0) return starDiff;
      return Date.parse(b.pushed_at || 0) - Date.parse(a.pushed_at || 0);
    })
    .slice(0, MAX_REPOS);

  // Enrich with latest release tag
  for (const repo of filtered) {
    repo.latestTag = await fetchLatestTag(OWNER, repo.name);
  }

  fs.mkdirSync(REPOS_DIR, { recursive: true });
  const generatedFiles = new Set();
  const cardBlocks = [];

  for (let i = 0; i < filtered.length; i++) {
    const repo = filtered[i];
    const slug = safeSlug(repo.name);
    const lightFile = `${slug}-light.svg`;
    const darkFile = `${slug}-dark.svg`;
    const override = overrides[repo.name];

    fs.writeFileSync(path.join(REPOS_DIR, lightFile), renderCardSvg(repo, i, "light", override), "utf8");
    fs.writeFileSync(path.join(REPOS_DIR, darkFile), renderCardSvg(repo, i, "dark", override), "utf8");
    generatedFiles.add(lightFile);
    generatedFiles.add(darkFile);

    cardBlocks.push(
`<p align="center">
  <a href="${repo.html_url}">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/repos/${darkFile}" />
      <source media="(prefers-color-scheme: light)" srcset="./assets/repos/${lightFile}" />
      <img alt="${escapeXml(repo.name)}" src="./assets/repos/${lightFile}" width="100%" />
    </picture>
  </a>
</p>`
    );
  }

  // Clean up SVGs for deleted/archived repos
  for (const existing of fs.readdirSync(REPOS_DIR)) {
    if (existing.endsWith(".svg") && !generatedFiles.has(existing)) {
      fs.unlinkSync(path.join(REPOS_DIR, existing));
    }
  }

  const readme = fs.readFileSync(README_PATH, "utf8");
  const startIdx = readme.indexOf(START_MARKER);
  const endIdx = readme.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`README.md is missing ${START_MARKER} ... ${END_MARKER} markers`);
  }

  const inner = cardBlocks.length
    ? `\n${cardBlocks.join("\n\n")}\n`
    : `\n_No public repositories yet._\n`;

  const updated =
    readme.slice(0, startIdx + START_MARKER.length) + inner + readme.slice(endIdx);

  if (updated !== readme) {
    fs.writeFileSync(README_PATH, updated, "utf8");
  }

  console.log(`Synced ${filtered.length} repositories for @${OWNER}: ${filtered.map((r) => r.name).join(", ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
