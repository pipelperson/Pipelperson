import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PROFILE_DIR = path.join(ROOT, "profile");
const ASSETS_DIR = path.join(ROOT, "assets");

fs.mkdirSync(ASSETS_DIR, { recursive: true });

const config = JSON.parse(fs.readFileSync(path.join(PROFILE_DIR, "config.json"), "utf8"));
const avatarData = JSON.parse(fs.readFileSync(path.join(PROFILE_DIR, "avatar-grid.json"), "utf8"));

// 5x7 pixel font for LED matrix display name
const PIXEL_FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["000", "000", "000", "000", "000", "000", "000"],
};

const THEMES = {
  dark: {
    bg: "#0B080A",
    cardBg: "#0F0A0D",
    tileBg: "#171014",
    tileBorder: "#291B23",
    border: "#281922",
    text: "#F8F2F5",
    subtext: "#B29EA8",
    muted: "#7D6773",
    gridOff: "#1A1116",
    gridHint: "#2D1823",
    accent: "#E14B7B",
    accentBright: "#FF72A0",
    accentSoft: "#45152A",
    ramp: config.accent.dark,
    langColors: ["#E14B7B", "#F59E0B", "#38BDF8", "#A78BFA", "#34D399", "#FB7185"],
  },
  light: {
    bg: "#FAF6EE",
    cardBg: "#FFFEFB",
    tileBg: "#F7F1EC",
    tileBorder: "#E8DCE1",
    border: "#E5D7DD",
    text: "#2E1423",
    subtext: "#664C5A",
    muted: "#957D89",
    gridOff: "#EFE6E9",
    gridHint: "#E6D0D8",
    accent: "#C93669",
    accentBright: "#E14B7B",
    accentSoft: "#FBE6EE",
    ramp: config.accent.light,
    langColors: ["#C93669", "#D97706", "#0284C7", "#7C3AED", "#059669", "#E11D48"],
  },
};

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function seededRand(seed) {
  let x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers: { "User-Agent": "pipelperson-profile-builder", ...headers } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function fetchGitHubData() {
  const username = config.username;
  const token = process.env.GITHUB_TOKEN || "";
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  let commits = 0;
  let prs = 0;
  let issues = 0;
  let stars = 0;
  let repos = 0;
  let contributions = [];
  let totalContribs = 0;
  let languages = [];
  let isLive = false;

  // 1. Try GraphQL when GITHUB_TOKEN is present (GitHub Actions daily run)
  if (token) {
    try {
      const query = `query($login: String!) {
        user(login: $login) {
          repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
            totalCount
            nodes {
              stargazerCount
              languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
                edges { size node { name } }
              }
            }
          }
          contributionsCollection {
            totalCommitContributions
            totalPullRequestContributions
            totalIssueContributions
            restrictedContributionsCount
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays { date contributionCount contributionLevel }
              }
            }
          }
        }
      }`;
      const gqlRes = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json", "User-Agent": "pipelperson-profile-builder" },
        body: JSON.stringify({ query, variables: { login: username } }),
      });
      const gql = await gqlRes.json();
      const user = gql?.data?.user;
      if (user) {
        isLive = true;
        repos = user.repositories.totalCount;
        const langMap = new Map();
        for (const r of user.repositories.nodes) {
          stars += r.stargazerCount;
          for (const e of r.languages.edges) {
            langMap.set(e.node.name, (langMap.get(e.node.name) || 0) + e.size);
          }
        }
        const cc = user.contributionsCollection;
        commits = cc.totalCommitContributions + cc.restrictedContributionsCount;
        prs = cc.totalPullRequestContributions;
        issues = cc.totalIssueContributions;
        totalContribs = cc.contributionCalendar.totalContributions;
        const lvlMap = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
        contributions = cc.contributionCalendar.weeks.flatMap((w) =>
          w.contributionDays.map((d) => ({
            date: d.date,
            count: d.contributionCount,
            level: lvlMap[d.contributionLevel] ?? 0,
          }))
        );
        languages = [...langMap.entries()].sort((a, b) => b[1] - a[1]);
      }
    } catch (e) {
      console.warn("GraphQL fetch failed, falling back to public APIs:", e.message);
    }
  }

  // 2. Public REST + contributions API fallback (works locally without token!)
  if (!isLive) {
    try {
      const [user, userRepos, contribData] = await Promise.all([
        fetchJson(`https://api.github.com/users/${username}`, authHeaders),
        fetchJson(`https://api.github.com/users/${username}/repos?per_page=100`, authHeaders),
        fetchJson(`https://github-contributions-api.jogruber.de/v4/${username}?y=last`).catch(() => null),
      ]);
      isLive = true;
      repos = user.public_repos || userRepos.length;
      stars = userRepos.reduce((s, r) => s + (r.stargazers_count || 0), 0);

      if (contribData?.contributions?.length) {
        contributions = contribData.contributions;
        totalContribs = contribData.total?.lastYear ?? contributions.reduce((s, d) => s + d.count, 0);
        commits = totalContribs;
      }

      // Fetch real PR & issue counts via public search
      try {
        const [prRes, issRes] = await Promise.all([
          fetchJson(`https://api.github.com/search/issues?q=author:${username}+type:pr`, authHeaders),
          fetchJson(`https://api.github.com/search/issues?q=author:${username}+type:issue`, authHeaders),
        ]);
        prs = prRes.total_count || 0;
        issues = issRes.total_count || 0;
      } catch {
        prs = 0;
        issues = 0;
      }

      // Aggregate real language bytes from featured repos + owned repos
      const repoList = [
        "pipelperson/facicheck",
        "Arettaaa/TANKEN-APP",
        "azrilzulfan/PuskesMap",
        "Arettaaa/Kant.in",
        ...userRepos.filter((r) => !r.fork && r.name !== "facicheck" && r.name !== "Pipelperson").map((r) => r.full_name),
      ];
      const langMap = new Map();
      const uniqueRepos = [...new Set(repoList)].slice(0, 8);
      for (const full of uniqueRepos) {
        try {
          const langs = await fetchJson(`https://api.github.com/repos/${full}/languages`, authHeaders);
          for (const [k, v] of Object.entries(langs)) {
            if (["ShaderLab", "HLSL", "C", "C++", "Makefile", "Dockerfile", "Shell"].includes(k)) continue;
            langMap.set(k, (langMap.get(k) || 0) + v);
          }
        } catch {}
      }
      languages = [...langMap.entries()].sort((a, b) => b[1] - a[1]);
    } catch (e) {
      console.warn("Public API fallback failed, using sample data:", e.message);
    }
  }

  // Also enrich languages from featured team repos if GraphQL only saw owned repos with tiny/empty stats
  if (languages.length < 3) {
    const fallbackLangs = new Map(languages);
    const featured = ["pipelperson/facicheck", "Arettaaa/TANKEN-APP", "azrilzulfan/PuskesMap", "Arettaaa/Kant.in"];
    for (const full of featured) {
      try {
        const langs = await fetchJson(`https://api.github.com/repos/${full}/languages`, authHeaders);
        for (const [k, v] of Object.entries(langs)) {
          if (["ShaderLab", "HLSL", "Makefile", "Dockerfile", "Shell"].includes(k)) continue;
          fallbackLangs.set(k, (fallbackLangs.get(k) || 0) + v);
        }
      } catch {}
    }
    languages = [...fallbackLangs.entries()].sort((a, b) => b[1] - a[1]);
  }

  if (languages.length === 0) {
    languages = [
      ["JavaScript", 34],
      ["Blade", 26],
      ["PHP", 22],
      ["TypeScript", 12],
      ["CSS", 6],
    ];
  }

  // Compute streaks from contributions array
  let longestStreak = 0;
  let longestStart = -1;
  let longestEnd = -1;
  let run = 0;
  let runStart = 0;
  contributions.forEach((d, idx) => {
    if (d.count > 0) {
      if (run === 0) runStart = idx;
      run++;
      if (run > longestStreak) {
        longestStreak = run;
        longestStart = runStart;
        longestEnd = idx;
      }
    } else {
      run = 0;
    }
  });
  let currentStreak = 0;
  for (let i = contributions.length - 1; i >= 0; i--) {
    if (contributions[i].count > 0) currentStreak++;
    else if (i < contributions.length - 1) break;
  }

  // Normalize top 5 languages + Other into exact 100 squares
  const top = languages.slice(0, 5);
  const restBytes = languages.slice(5).reduce((s, [, v]) => s + v, 0);
  if (restBytes > 0) top.push(["Other", restBytes]);
  const totalBytes = top.reduce((s, [, v]) => s + v, 0) || 1;
  const langPercents = top.map(([name, bytes]) => ({
    name,
    raw: (bytes / totalBytes) * 100,
    pct: Math.floor((bytes / totalBytes) * 100),
  }));
  let rem = 100 - langPercents.reduce((s, l) => s + l.pct, 0);
  const byFrac = [...langPercents].sort((a, b) => (b.raw - b.pct) - (a.raw - a.pct));
  for (let i = 0; i < rem; i++) byFrac[i % byFrac.length].pct++;
  const finalLangs = langPercents.filter((l) => l.pct > 0);

  return {
    isLive,
    commits,
    prs,
    issues,
    stars,
    repos,
    totalContribs,
    contributions,
    longestStreak,
    longestStart,
    longestEnd,
    currentStreak,
    languages: finalLangs,
  };
}

// ============================================================
// CARD 1: HEADER (40x40 LED Portrait + Animated Name Matrix)
// ============================================================
function buildHeaderSvg(themeName) {
  const t = THEMES[themeName];
  const W = 840;
  const H = 276;

  // Left: 40x40 portrait grid
  const pX = 24;
  const pY = 24;
  const pPitch = 5.7;
  const pSize = 4.5;
  let portraitRects = "";
  for (let y = 0; y < 40; y++) {
    const row = avatarData.grid[y] || "";
    for (let x = 0; x < 40; x++) {
      const lvl = Number(row[x] || "0");
      const rx = (pX + x * pPitch).toFixed(1);
      const ry = (pY + y * pPitch).toFixed(1);
      if (lvl === 0) {
        portraitRects += `<rect x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="1" fill="${t.gridOff}" />`;
      } else {
        const delay = (((x + y) / 78) * 1.4).toFixed(2);
        const col = t.ramp[lvl];
        portraitRects += `<rect class="px" style="animation-delay:${delay}s" x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="1" fill="${col}" />`;
      }
    }
  }

  // Right: LED Name matrix ("KAYLA" = 5 letters * 5 + 4 gaps = 29 cols -> pad to 31x7)
  const nameStr = config.displayName.toUpperCase();
  const cols = [];
  for (let i = 0; i < nameStr.length; i++) {
    const glyph = PIXEL_FONT[nameStr[i]] || PIXEL_FONT[" "];
    for (let c = 0; c < glyph[0].length; c++) {
      cols.push(glyph.map((r) => r[c] === "1"));
    }
    if (i < nameStr.length - 1) cols.push([false, false, false, false, false, false, false]);
  }
  const padCols = Math.max(0, 31 - cols.length);
  const leftPad = Math.floor(padCols / 2);
  const rightPad = padCols - leftPad;
  const emptyCol = [false, false, false, false, false, false, false];
  const matrix = [...Array(leftPad).fill(emptyCol), ...cols, ...Array(rightPad).fill(emptyCol)];

  const mX = 282;
  const mY = 30;
  const mPitch = 17.2;
  const mSize = 13.8;
  let nameRects = "";
  for (let c = 0; c < matrix.length; c++) {
    for (let r = 0; r < 7; r++) {
      const x = (mX + c * mPitch).toFixed(1);
      const y = (mY + r * mPitch).toFixed(1);
      const isOn = matrix[c][r];
      const seed = c * 13 + r * 37;
      const rnd = seededRand(seed);
      const bgCol = rnd > 0.72 ? t.gridHint : t.gridOff;
      if (isOn) {
        const delay = (0.35 + c * 0.045 + r * 0.03).toFixed(2);
        const litCol = r <= 1 ? t.accentBright : t.accent;
        nameRects += `<rect x="${x}" y="${y}" width="${mSize}" height="${mSize}" rx="2.5" fill="${bgCol}" />`;
        nameRects += `<rect class="led-on" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${mSize}" height="${mSize}" rx="2.5" fill="${litCol}" />`;
      } else {
        const twinkle = rnd > 0.78 ? ` class="led-idle" style="animation-delay:${(rnd * 3).toFixed(2)}s"` : "";
        nameRects += `<rect${twinkle} x="${x}" y="${y}" width="${mSize}" height="${mSize}" rx="2.5" fill="${bgCol}" />`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .px {
      animation: pxCycle 11s ease-in-out infinite;
    }
    @keyframes pxCycle {
      0%, 58% { opacity: 1; }
      65%, 71% { opacity: 0; }
      82%, 100% { opacity: 1; }
    }
    .led-on {
      animation: ledCycle 11s ease-in-out infinite;
    }
    @keyframes ledCycle {
      0%, 58% { opacity: 1; }
      65%, 72% { opacity: 0; }
      84%, 100% { opacity: 1; }
    }
    .led-idle {
      animation: idlePulse 4.5s ease-in-out infinite;
    }
    @keyframes idlePulse {
      0%, 100% { opacity: 0.45; }
      50% { opacity: 0.95; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="${pX - 6}" y="${pY - 6}" width="240" height="240" rx="8" fill="${t.bg}" stroke="${t.border}" stroke-opacity="0.7" />
  ${portraitRects}
  <rect x="${mX - 8}" y="${mY - 8}" width="546" height="136" rx="8" fill="${t.bg}" stroke="${t.border}" stroke-opacity="0.7" />
  ${nameRects}
  <text x="282" y="204" class="mono" font-size="12.8" font-weight="700" fill="${t.text}">${esc(config.tagline)}</text>
  <rect x="282" y="220" width="8" height="8" rx="1.8" fill="${t.accent}" />
  <text x="298" y="228" class="mono" font-size="12" fill="${t.subtext}">${esc(config.location)}  ·  @${esc(config.username)}</text>
</svg>`;
}

// ============================================================
// CARD 2: ABOUT (git log --graph)
// ============================================================
function buildAboutSvg(themeName) {
  const t = THEMES[themeName];
  const W = 840;
  const rows = config.about;
  const rowH = 32;
  const startY = 72;
  const H = startY + rows.length * rowH + 18;
  const lineLen = (rows.length - 1) * rowH;

  let items = "";
  rows.forEach((item, idx) => {
    const y = startY + idx * rowH;
    const delay = (0.25 + idx * 0.22).toFixed(2);
    const isHead = Boolean(item.ref);
    const refPart = isHead
      ? `<tspan fill="${t.accentBright}" font-weight="700"> (${esc(item.ref)})</tspan>`
      : "";
    items += `
    <g class="row" style="animation-delay:${delay}s">
      <rect x="28" y="${y - 5}" width="10" height="10" rx="2.5" fill="${isHead ? t.cardBg : t.accent}" stroke="${t.accent}" stroke-width="2" />
      <text x="52" y="${y + 4}" class="mono" font-size="12.5">
        <tspan fill="${t.muted}">${esc(item.hash)}</tspan>${refPart}<tspan fill="${t.text}">  ${esc(item.message)}</tspan>
      </text>
      <text x="${W - 26}" y="${y + 4}" text-anchor="end" class="mono" font-size="11.5" fill="${t.muted}">${esc(item.when)}</text>
    </g>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .branch {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawLine 11s ease-in-out infinite;
    }
    @keyframes drawLine {
      0%, 58% { stroke-dashoffset: 0; }
      66%, 72% { stroke-dashoffset: ${lineLen}; }
      86%, 100% { stroke-dashoffset: 0; }
    }
    .row {
      animation: fadeRow 11s ease-in-out infinite;
    }
    @keyframes fadeRow {
      0%, 58% { opacity: 1; }
      66%, 72% { opacity: 0; }
      84%, 100% { opacity: 1; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="24" y="22" width="9" height="9" rx="2" fill="${t.accent}" />
  <text x="41" y="31" class="mono" font-size="13" font-weight="700" fill="${t.text}">about</text>
  <text x="95" y="31" class="mono" font-size="12" fill="${t.muted}">git log --graph --oneline</text>
  <line x1="33" y1="${startY}" x2="33" y2="${startY + lineLen}" stroke="${t.accent}" stroke-width="2" class="branch" />
  ${items}
</svg>`;
}

// ============================================================
// CARD 3: STACK (16 flipping tool tiles with crisp SVG glyphs)
// ============================================================
function stackGlyph(icon, color, t) {
  switch (icon) {
    case "js":
      return `<rect x="-14" y="-14" width="28" height="28" rx="5" fill="#F7DF1E" /><text x="3" y="9" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="14" font-weight="800" fill="#18181B">JS</text>`;
    case "ts":
      return `<rect x="-14" y="-14" width="28" height="28" rx="5" fill="#3178C6" /><text x="2" y="9" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="14" font-weight="800" fill="#FFFFFF">TS</text>`;
    case "react":
      return `<circle cx="0" cy="0" r="3" fill="#61DAFB" /><ellipse cx="0" cy="0" rx="14" ry="5.5" stroke="#61DAFB" stroke-width="1.6" fill="none" /><ellipse cx="0" cy="0" rx="14" ry="5.5" transform="rotate(60)" stroke="#61DAFB" stroke-width="1.6" fill="none" /><ellipse cx="0" cy="0" rx="14" ry="5.5" transform="rotate(120)" stroke="#61DAFB" stroke-width="1.6" fill="none" />`;
    case "laravel":
      return `<path d="M-12 -8 L-5 -12 L2 -8 L2 2 L9 -2 L13 0.5 L13 8 L2 14 L-12 6 Z" stroke="#FF2D20" stroke-width="1.8" fill="none" stroke-linejoin="round" /><path d="M-12 -8 L-5 -4 L2 -8 M-5 -4 L-5 10 M2 2 L2 14" stroke="#FF2D20" stroke-width="1.5" fill="none" />`;
    case "php":
      return `<ellipse cx="0" cy="0" rx="16" ry="10" fill="#777BB4" /><text x="0" y="4.5" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="11" font-weight="800" font-style="italic" fill="#FFFFFF">php</text>`;
    case "tailwind":
      return `<path d="M-14 -1 C-11 -9 -4 -9 0 -3 C3 1 8 1 13 -5 C10 3 3 3 -1 -2 C-4 -6 -9 -6 -14 -1 Z" fill="#38BDF8" /><path d="M-14 7 C-11 -1 -4 -1 0 5 C3 9 8 9 13 3 C10 11 3 11 -1 6 C-4 2 -9 2 -14 7 Z" fill="#38BDF8" />`;
    case "html":
      return `<path d="M-12 -14 L12 -14 L9.5 10 L0 14 L-9.5 10 Z" fill="#E34F26" /><text x="0" y="4" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="12" font-weight="800" fill="#FFFFFF">5</text>`;
    case "css":
      return `<path d="M-12 -14 L12 -14 L9.5 10 L0 14 L-9.5 10 Z" fill="#1572B6" /><text x="0" y="4" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="12" font-weight="800" fill="#FFFFFF">3</text>`;
    case "mysql":
      return `<ellipse cx="0" cy="-8" rx="12" ry="4.5" stroke="#4EA1D3" stroke-width="1.8" fill="none" /><path d="M-12 -8 L-12 8 C-12 10.5 -6.6 12.5 0 12.5 C6.6 12.5 12 10.5 12 8 L12 -8" stroke="#4EA1D3" stroke-width="1.8" fill="none" /><path d="M-12 0 C-12 2.5 -6.6 4.5 0 4.5 C6.6 4.5 12 2.5 12 0" stroke="#F29111" stroke-width="1.6" fill="none" />`;
    case "postgres":
      return `<ellipse cx="0" cy="-8" rx="12" ry="4.5" stroke="#6096C8" stroke-width="1.8" fill="#336791" fill-opacity="0.25" /><path d="M-12 -8 L-12 8 C-12 10.5 -6.6 12.5 0 12.5 C6.6 12.5 12 10.5 12 8 L12 -8" stroke="#6096C8" stroke-width="1.8" fill="none" /><text x="0" y="6" text-anchor="middle" font-family="ui-monospace,monospace" font-size="8.5" font-weight="700" fill="${t.text}">PG</text>`;
    case "python":
      return `<path d="M-2 -13 H5 C8.5 -13 10 -11 10 -8 V-2 H-5 C-8.5 -2 -10 0 -10 3 V6 H-12 C-13.5 6 -14 4 -14 0 C-14 -4 -12 -6 -8 -6 H2 V-8 H-5 C-5 -11 -4 -13 -2 -13 Z" fill="#3776AB" /><path d="M2 13 H-5 C-8.5 13 -10 11 -10 8 V2 H5 C8.5 2 10 0 10 -3 V-6 H12 C13.5 -6 14 -4 14 0 C14 4 12 6 8 6 H-2 V8 H5 C5 11 4 13 2 13 Z" fill="#FFD43B" /><circle cx="-1" cy="-9.5" r="1.4" fill="#FFF" /><circle cx="1" cy="9.5" r="1.4" fill="#FFF" />`;
    case "java":
      return `<path d="M-9 2 H7 V7 C7 11 3 13 -1 13 C-5 13 -9 11 -9 7 Z" stroke="#F89820" stroke-width="1.8" fill="none" /><path d="M7 3 H11 C12.5 3 13 4.5 13 6 C13 7.5 12.5 9 11 9 H7" stroke="#F89820" stroke-width="1.6" fill="none" /><path d="M-4 -2 C-4 -6 -1 -6 -1 -10 M2 -2 C2 -6 5 -6 5 -10" stroke="#5382A1" stroke-width="1.6" stroke-linecap="round" fill="none" />`;
    case "git":
      return `<rect x="-10" y="-10" width="20" height="20" rx="3.5" transform="rotate(45)" fill="#F05033" /><circle cx="-2" cy="-3" r="2.2" fill="#FFF" /><circle cx="-2" cy="5" r="2.2" fill="#FFF" /><circle cx="5" cy="1" r="2.2" fill="#FFF" /><path d="M-2 -3 V5 M-2 -2 L5 1" stroke="#FFF" stroke-width="1.6" />`;
    case "figma":
      return `<circle cx="4" cy="0" r="4.5" fill="#1ABCFE" /><path d="M-5 -9.5 H0 V-0.5 H-5 A4.5 4.5 0 0 1 -5 -9.5 Z" fill="#F24E1E" /><path d="M0 -9.5 H4.5 A4.5 4.5 0 0 1 4.5 -0.5 H0 Z" fill="#FF7262" /><path d="M-5 -0.5 H0 V8.5 H-5 A4.5 4.5 0 0 1 -5 -0.5 Z" fill="#A259FF" /><path d="M-5 8.5 H0 V13 A4.5 4.5 0 0 1 -5 8.5 Z" fill="#0ACF83" />`;
    case "selenium":
      return `<rect x="-14" y="-14" width="28" height="28" rx="5" fill="#43B02A" /><text x="-2" y="6" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="13" font-weight="800" fill="#FFFFFF">Se</text><path d="M5 -8 L8 -5 L13 -11" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" />`;
    case "vitest":
      return `<polygon points="0,-14 13,-4 0,14 -13,-4" fill="#6E9F18" fill-opacity="0.22" stroke="#84CC16" stroke-width="1.8" stroke-linejoin="round" /><path d="M-5 -1 L-1 4 L6 -5" stroke="#FACC15" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round" />`;
    default:
      return `<rect x="-12" y="-12" width="24" height="24" rx="5" fill="${color}" />`;
  }
}

function buildStackSvg(themeName) {
  const t = THEMES[themeName];
  const W = 840;
  const cols = 8;
  const tileW = 92;
  const tileH = 78;
  const gap = 8;
  const startX = 24;
  const startY = 52;
  const rowsCount = Math.ceil(config.stack.length / cols);
  const H = startY + rowsCount * tileH + (rowsCount - 1) * gap + 24;

  let tiles = "";
  config.stack.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (tileW + gap);
    const y = startY + row * (tileH + gap);
    const cx = x + tileW / 2;
    const cy = y + 31;
    const delay = (0.12 + idx * 0.09).toFixed(2);
    tiles += `
    <g class="tile" style="animation-delay:${delay}s; transform-origin:${cx}px ${y + tileH / 2}px;">
      <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="9" fill="${t.tileBg}" stroke="${t.tileBorder}" />
      <g transform="translate(${cx}, ${cy})">${stackGlyph(item.icon, item.color, t)}</g>
      <text x="${cx}" y="${y + 64}" text-anchor="middle" class="mono" font-size="10.5" fill="${t.subtext}">${esc(item.name)}</text>
    </g>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .tile {
      animation: flipTile 11s ease-in-out infinite;
    }
    @keyframes flipTile {
      0%, 60% { opacity: 1; transform: scaleY(1); }
      67%, 73% { opacity: 0; transform: scaleY(0.2); }
      83%, 100% { opacity: 1; transform: scaleY(1); }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="24" y="22" width="9" height="9" rx="2" fill="${t.accent}" />
  <text x="41" y="31" class="mono" font-size="13" font-weight="700" fill="${t.text}">stack</text>
  <text x="94" y="31" class="mono" font-size="12" fill="${t.muted}">ls ~/stack | wc -l  ${config.stack.length}</text>
  ${tiles}
</svg>`;
}

// ============================================================
// CARD 4: STATS (5 towers of dropping blocks)
// ============================================================
function buildStatsSvg(themeName, data) {
  const t = THEMES[themeName];
  const W = 840;
  const H = 228;
  const metrics = [
    { label: "Commits", value: data.commits, blocks: Math.max(2, Math.min(8, Math.round(Math.log2(data.commits + 2)))) },
    { label: "PRs", value: data.prs, blocks: Math.max(1, Math.min(8, data.prs > 0 ? Math.round(Math.log2(data.prs + 2)) + 1 : 1)) },
    { label: "Issues", value: data.issues, blocks: Math.max(1, Math.min(8, data.issues > 0 ? Math.round(Math.log2(data.issues + 2)) + 1 : 1)) },
    { label: "Stars", value: data.stars, blocks: Math.max(1, Math.min(8, data.stars > 0 ? Math.round(Math.log2(data.stars + 2)) + 1 : 1)) },
    { label: "Repos", value: data.repos, blocks: Math.max(2, Math.min(8, Math.round(Math.log2(data.repos + 2)) + 1)) },
  ];

  const colW = 148;
  const gap = 13;
  const startX = 24;
  const baseY = 178;
  const bW = 28;
  const bH = 8.5;
  const bGap = 2.5;

  let towers = "";
  metrics.forEach((m, ci) => {
    const x = startX + ci * (colW + gap);
    const cx = x + colW / 2;
    let blocksSvg = "";
    for (let b = 0; b < 8; b++) {
      const by = (baseY - (b + 1) * (bH + bGap)).toFixed(1);
      if (b < m.blocks) {
        const lvl = Math.min(4, 1 + Math.floor((b / Math.max(1, m.blocks - 1)) * 3));
        const delay = (0.12 + ci * 0.14 + b * 0.07).toFixed(2);
        blocksSvg += `<rect class="blk" style="animation-delay:${delay}s" x="${cx - bW / 2}" y="${by}" width="${bW}" height="${bH}" rx="2.2" fill="${t.ramp[lvl]}" />`;
      } else {
        blocksSvg += `<rect x="${cx - bW / 2}" y="${by}" width="${bW}" height="${bH}" rx="2.2" fill="${t.gridOff}" />`;
      }
    }
    towers += `
    <rect x="${x}" y="52" width="${colW}" height="154" rx="9" fill="${t.tileBg}" stroke="${t.tileBorder}" />
    <text x="${cx}" y="78" text-anchor="middle" class="mono" font-size="16" font-weight="800" fill="${t.text}">${m.value}</text>
    ${blocksSvg}
    <text x="${cx}" y="196" text-anchor="middle" class="mono" font-size="11" fill="${t.subtext}">${m.label}</text>`;
  });

  const badge = data.isLive ? "live · last 12 months" : "sample data";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .blk {
      animation: dropBlk 11s cubic-bezier(.22,1,.36,1) infinite;
    }
    @keyframes dropBlk {
      0%, 60% { opacity: 1; transform: translateY(0); }
      67%, 73% { opacity: 0; transform: translateY(-14px); }
      84%, 100% { opacity: 1; transform: translateY(0); }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="24" y="22" width="9" height="9" rx="2" fill="${t.accent}" />
  <text x="41" y="31" class="mono" font-size="13" font-weight="700" fill="${t.text}">stats</text>
  <text x="94" y="31" class="mono" font-size="12" fill="${t.muted}">gh stats --blocks</text>
  <text x="${W - 24}" y="31" text-anchor="end" class="mono" font-size="11" fill="${t.muted}">${badge}</text>
  ${towers}
</svg>`;
}

// ============================================================
// CARD 5: LANGUAGES (100 squares waffle = 1% each)
// ============================================================
function buildLanguagesSvg(themeName, data) {
  const t = THEMES[themeName];
  const W = 840;
  const H = 218;
  const cols = 25;
  const rows = 4;
  const sq = 25.5;
  const gap = 6.3;
  const startX = 24;
  const startY = 52;

  const cells = [];
  data.languages.forEach((l, li) => {
    const col = t.langColors[li % t.langColors.length];
    for (let k = 0; k < l.pct; k++) cells.push(col);
  });
  while (cells.length < 100) cells.push(t.gridOff);

  let squares = "";
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const x = (startX + c * (sq + gap)).toFixed(1);
    const y = (startY + r * (sq + gap)).toFixed(1);
    const delay = (0.04 + i * 0.022).toFixed(2);
    squares += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${t.gridOff}" />`;
    squares += `<rect class="sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${cells[i]}" />`;
  }

  let legend = "";
  let lx = 24;
  data.languages.forEach((l, li) => {
    const col = t.langColors[li % t.langColors.length];
    legend += `<rect x="${lx}" y="191" width="9" height="9" rx="2" fill="${col}" />`;
    legend += `<text x="${lx + 14}" y="200" class="mono" font-size="11.5" fill="${t.subtext}">${esc(l.name)} <tspan fill="${t.text}" font-weight="700">${l.pct}%</tspan></text>`;
    lx += Math.max(118, l.name.length * 8 + 64);
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .sq {
      animation: sqFill 11s ease-in-out infinite;
    }
    @keyframes sqFill {
      0%, 60% { opacity: 1; }
      67%, 73% { opacity: 0; }
      83%, 100% { opacity: 1; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="24" y="22" width="9" height="9" rx="2" fill="${t.accent}" />
  <text x="41" y="31" class="mono" font-size="13" font-weight="700" fill="${t.text}">languages</text>
  <text x="126" y="31" class="mono" font-size="12" fill="${t.muted}">100 squares · 1 square = 1%</text>
  ${squares}
  ${legend}
</svg>`;
}

// ============================================================
// CARD 6: STREAK (52x7 contribution year + longest streak highlight)
// ============================================================
function buildStreakSvg(themeName, data) {
  const t = THEMES[themeName];
  const W = 840;
  const H = 198;
  const days = data.contributions.slice(-364);
  while (days.length < 364) days.unshift({ date: "", count: 0, level: 0 });

  const startX = 24;
  const startY = 56;
  const cell = 12.2;
  const gap = 3;
  const offset = data.contributions.length - days.length;

  let gridSvg = "";
  for (let i = 0; i < days.length; i++) {
    const w = Math.floor(i / 7);
    const d = i % 7;
    const x = (startX + w * (cell + gap)).toFixed(1);
    const y = (startY + d * (cell + gap)).toFixed(1);
    const origIdx = i + offset;
    const inLongest = origIdx >= data.longestStart && origIdx <= data.longestEnd && data.longestStreak > 0;
    const lvl = days[i].level || 0;
    const col = inLongest ? t.accentBright : t.ramp[lvl];
    if (lvl === 0) {
      gridSvg += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${t.gridOff}" />`;
    } else {
      const delay = inLongest
        ? (1.2 + (origIdx - data.longestStart) * 0.12).toFixed(2)
        : ((w / 52) * 1.1).toFixed(2);
      const cls = inLongest ? "day-streak" : "day";
      gridSvg += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${t.gridOff}" />`;
      gridSvg += `<rect class="${cls}" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${col}" />`;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .day {
      animation: dayPop 11s ease-in-out infinite;
    }
    .day-streak {
      animation: streakGlow 11s ease-in-out infinite;
    }
    @keyframes dayPop {
      0%, 60% { opacity: 1; }
      67%, 73% { opacity: 0; }
      83%, 100% { opacity: 1; }
    }
    @keyframes streakGlow {
      0%, 30% { opacity: 1; }
      44% { opacity: 0.55; }
      58% { opacity: 1; }
      67%, 73% { opacity: 0; }
      84%, 100% { opacity: 1; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="24" y="22" width="9" height="9" rx="2" fill="${t.accent}" />
  <text x="41" y="31" class="mono" font-size="13" font-weight="700" fill="${t.text}">streak</text>
  <text x="102" y="31" class="mono" font-size="12" fill="${t.muted}">last 52 weeks</text>
  <text x="${W - 24}" y="31" text-anchor="end" class="mono" font-size="11.5" fill="${t.subtext}">
    total <tspan fill="${t.text}" font-weight="700">${data.totalContribs}</tspan>  ·  longest <tspan fill="${t.accentBright}" font-weight="700">${data.longestStreak}d</tspan>  ·  current <tspan fill="${t.text}" font-weight="700">${data.currentStreak}d</tspan>
  </text>
  ${gridSvg}
  <text x="24" y="182" class="mono" font-size="10.5" fill="${t.muted}">Less</text>
  ${t.ramp.map((c, idx) => `<rect x="${58 + idx * 14}" y="173" width="10" height="10" rx="2" fill="${c}" />`).join("")}
  <text x="134" y="182" class="mono" font-size="10.5" fill="${t.muted}">More</text>
</svg>`;
}

// ============================================================
// CARD 7: PROJECTS (Header + 4 clickable repo cards)
// ============================================================
function buildProjectsHeaderSvg(themeName) {
  const t = THEMES[themeName];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="44" viewBox="0 0 840 44" fill="none">
  <style>.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }</style>
  <rect x="0.5" y="0.5" width="839" height="43" rx="10" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="20" y="17.5" width="9" height="9" rx="2" fill="${t.accent}" />
  <text x="37" y="26.5" class="mono" font-size="13" font-weight="700" fill="${t.text}">projects</text>
  <text x="114" y="26.5" class="mono" font-size="12" fill="${t.muted}">ls ~/projects · click any card to open repo</text>
</svg>`;
}

function wrapTwoLines(str, maxChars = 48) {
  if (str.length <= maxChars) return [str, ""];
  const cut = str.lastIndexOf(" ", maxChars);
  const idx = cut > 15 ? cut : maxChars;
  return [str.slice(0, idx).trim(), str.slice(idx).trim()];
}

function buildProjectCardSvg(themeName, proj, idx) {
  const t = THEMES[themeName];
  const W = 414;
  const H = 122;
  const delay = (0.15 + idx * 0.16).toFixed(2);
  const [line1, line2] = wrapTwoLines(proj.description, 48);
  // Decorative 4-square LED accent in top-right
  const sqs = [0, 1, 2, 3].map((k) => {
    const col = t.ramp[k + 1];
    return `<rect x="${W - 70 + k * 12}" y="20" width="8" height="8" rx="2" fill="${col}" />`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .card {
      animation: cardIn 11s ease-in-out infinite;
    }
    @keyframes cardIn {
      0%, 62% { opacity: 1; }
      69%, 75% { opacity: 0; }
      85%, 100% { opacity: 1; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <g class="card" style="animation-delay:${delay}s">
    <rect x="20" y="20" width="8" height="8" rx="2" fill="${t.accent}" />
    <text x="36" y="29" class="mono" font-size="14" font-weight="700" fill="${t.text}">${esc(proj.name)}</text>
    ${sqs}
    <text x="20" y="57" class="mono" font-size="11.5" fill="${t.subtext}">${esc(line1)}</text>
    <text x="20" y="75" class="mono" font-size="11.5" fill="${t.subtext}">${esc(line2)}</text>
    <rect x="20" y="90" width="${Math.min(260, proj.stack.length * 7.2 + 20)}" height="20" rx="5" fill="${t.tileBg}" stroke="${t.tileBorder}" />
    <text x="30" y="103.5" class="mono" font-size="10.5" fill="${t.accentBright}">${esc(proj.stack)}</text>
    <text x="${W - 20}" y="103.5" text-anchor="end" class="mono" font-size="10.5" fill="${t.muted}">repo ↗</text>
  </g>
</svg>`;
}

// ============================================================
// CARD 8: LINKS (4 individual clickable buttons)
// ============================================================
function linkGlyph(icon, col) {
  switch (icon) {
    case "globe":
      return `<circle cx="0" cy="0" r="8" stroke="${col}" stroke-width="1.6" fill="none" /><ellipse cx="0" cy="0" rx="3.8" ry="8" stroke="${col}" stroke-width="1.4" fill="none" /><line x1="-8" y1="0" x2="8" y2="0" stroke="${col}" stroke-width="1.4" />`;
    case "github":
      return `<path d="M0 -8.5 A8.5 8.5 0 0 0 -2.7 8.1 C-2.3 8.2 -2.1 7.9 -2.1 7.6 V6 C-4.4 6.5 -4.9 4.9 -4.9 4.9 C-5.3 3.9 -5.8 3.6 -5.8 3.6 C-6.5 3.1 -5.7 3.1 -5.7 3.1 C-4.9 3.2 -4.5 4 -4.5 4 C-3.8 5.2 -2.6 4.8 -2.1 4.6 C-2 4.1 -1.8 3.7 -1.5 3.5 C-3.4 3.3 -5.4 2.5 -5.4 -0.7 C-5.4 -1.6 -5.1 -2.4 -4.5 -3 C-4.6 -3.2 -4.9 -4.1 -4.4 -5.3 C-4.4 -5.3 -3.7 -5.5 -2.1 -4.4 C-1.4 -4.6 -0.7 -4.7 0 -4.7 C0.7 -4.7 1.4 -4.6 2.1 -4.4 C3.7 -5.5 4.4 -5.3 4.4 -5.3 C4.9 -4.1 4.6 -3.2 4.5 -3 C5.1 -2.4 5.4 -1.6 5.4 -0.7 C5.4 2.5 3.4 3.3 1.5 3.5 C1.8 3.8 2.1 4.4 2.1 5.3 V7.6 C2.1 7.9 2.3 8.2 2.7 8.1 A8.5 8.5 0 0 0 0 -8.5 Z" fill="${col}" />`;
    case "linkedin":
      return `<rect x="-8" y="-8" width="16" height="16" rx="3" stroke="${col}" stroke-width="1.6" fill="none" /><text x="0" y="4.5" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="11" font-weight="800" fill="${col}">in</text>`;
    case "mail":
      return `<rect x="-8.5" y="-6" width="17" height="12" rx="2.5" stroke="${col}" stroke-width="1.6" fill="none" /><path d="M-8 -5 L0 1.2 L8 -5" stroke="${col}" stroke-width="1.5" fill="none" />`;
    default:
      return `<rect x="-6" y="-6" width="12" height="12" rx="2" fill="${col}" />`;
  }
}

function buildLinkCardSvg(themeName, link, idx) {
  const t = THEMES[themeName];
  const W = 204;
  const H = 62;
  const delay = (0.1 + idx * 0.12).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .btn { animation: btnIn 11s ease-in-out infinite; }
    @keyframes btnIn {
      0%, 62% { opacity: 1; }
      69%, 75% { opacity: 0; }
      85%, 100% { opacity: 1; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="${t.cardBg}" stroke="${t.border}" />
  <g class="btn" style="animation-delay:${delay}s">
    <rect x="12" y="15" width="32" height="32" rx="8" fill="${t.tileBg}" stroke="${t.tileBorder}" />
    <g transform="translate(28, 31)">${linkGlyph(link.icon, t.accentBright)}</g>
    <text x="52" y="28" class="mono" font-size="12" font-weight="700" fill="${t.text}">${esc(link.label)}</text>
    <text x="52" y="44" class="mono" font-size="8.4" fill="${t.muted}">${esc(link.handle)}</text>
  </g>
</svg>`;
}

// ============================================================
// CARD 9: FOOTER (git push origin main + square progress bar)
// ============================================================
function buildFooterSvg(themeName) {
  const t = THEMES[themeName];
  const W = 840;
  const H = 74;
  const totalBars = 28;
  const startX = 216;
  const sq = 11;
  const gap = 4;

  let barSvg = "";
  for (let i = 0; i < totalBars; i++) {
    const x = startX + i * (sq + gap);
    const delay = (0.2 + i * 0.08).toFixed(2);
    const col = i > totalBars - 6 ? t.accentBright : t.accent;
    barSvg += `<rect x="${x}" y="31" width="${sq}" height="${sq}" rx="2.2" fill="${t.gridOff}" />`;
    barSvg += `<rect class="pbar" style="animation-delay:${delay}s" x="${x}" y="31" width="${sq}" height="${sq}" rx="2.2" fill="${col}" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .pbar { animation: barStep 10s ease-in-out infinite; }
    @keyframes barStep {
      0%, 58% { opacity: 1; }
      65%, 71% { opacity: 0; }
      82%, 100% { opacity: 1; }
    }
    .done { animation: donePop 10s ease-in-out infinite; }
    @keyframes donePop {
      0%, 58% { opacity: 1; }
      65%, 80% { opacity: 0; }
      88%, 100% { opacity: 1; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${t.cardBg}" stroke="${t.border}" />
  <rect x="24" y="32" width="8" height="8" rx="2" fill="${t.accent}" />
  <text x="40" y="40.5" class="mono" font-size="12.5" fill="${t.subtext}"><tspan fill="${t.accentBright}">$</tspan> git push origin main</text>
  ${barSvg}
  <text x="${W - 24}" y="40.5" text-anchor="end" class="mono done" font-size="12" font-weight="700" fill="${t.text}">Everything up-to-date</text>
</svg>`;
}

async function main() {
  const data = await fetchGitHubData();
  console.log("Fetched GitHub data:", {
    isLive: data.isLive,
    commits: data.commits,
    prs: data.prs,
    issues: data.issues,
    stars: data.stars,
    repos: data.repos,
    totalContribs: data.totalContribs,
    longestStreak: data.longestStreak,
    currentStreak: data.currentStreak,
    languages: data.languages,
  });

  for (const theme of ["dark"]) {
    fs.writeFileSync(path.join(ASSETS_DIR, "header.svg"), buildHeaderSvg(theme));
    fs.writeFileSync(path.join(ASSETS_DIR, "about.svg"), buildAboutSvg(theme));
    fs.writeFileSync(path.join(ASSETS_DIR, "stack.svg"), buildStackSvg(theme));
    fs.writeFileSync(path.join(ASSETS_DIR, "stats.svg"), buildStatsSvg(theme, data));
    fs.writeFileSync(path.join(ASSETS_DIR, "languages.svg"), buildLanguagesSvg(theme, data));
    fs.writeFileSync(path.join(ASSETS_DIR, "streak.svg"), buildStreakSvg(theme, data));
    fs.writeFileSync(path.join(ASSETS_DIR, "projects-header.svg"), buildProjectsHeaderSvg(theme));
    config.projects.forEach((p, idx) => {
      fs.writeFileSync(path.join(ASSETS_DIR, `project-${idx + 1}.svg`), buildProjectCardSvg(theme, p, idx));
    });
    config.links.forEach((l, idx) => {
      fs.writeFileSync(path.join(ASSETS_DIR, `link-${idx + 1}.svg`), buildLinkCardSvg(theme, l, idx));
    });
    fs.writeFileSync(path.join(ASSETS_DIR, "footer.svg"), buildFooterSvg(theme));
  }

  console.log("Generated all dark SVG cards in", ASSETS_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
