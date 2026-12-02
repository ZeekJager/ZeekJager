// Builds assets/grade-card.svg: a report card that grades the past 12 months of
// GitHub activity (A+ down to F) for the user in GITHUB_USER.
// Needs Node 20+ and a token in GITHUB_TOKEN (the Actions token is enough).
import { mkdirSync, writeFileSync } from "node:fs";

const USER = process.env.GITHUB_USER || "ZeekJager";
const TOKEN = process.env.GITHUB_TOKEN;
const OUT = process.env.OUT || "assets/grade-card.svg";
if (!TOKEN) throw new Error("GITHUB_TOKEN is not set");

// A value equal to `target` earns an A. The ladder below sets every other grade
// as a share of the target, so A+ means half again more than the target.
const LADDER = [
  [1.5, "A+"], [1.0, "A"], [0.85, "A-"],
  [0.7, "B+"], [0.55, "B"], [0.45, "B-"],
  [0.35, "C+"], [0.25, "C"], [0.15, "C-"],
  [0.08, "D"], [0, "F"],
];
const grade = (ratio) => LADDER.find(([min]) => ratio >= min)[1];

const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalRepositoriesWithContributedCommits
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login: USER } }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
const c = json.data.user.contributionsCollection;

const days = c.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
let activeDays = 0, streak = 0, longest = 0;
for (const d of days) {
  if (d.contributionCount > 0) { activeDays++; streak++; longest = Math.max(longest, streak); }
  else streak = 0;
}

const metrics = [
  { label: "Commits", value: c.totalCommitContributions + c.restrictedContributionsCount, target: 500 },
  { label: "Pull requests", value: c.totalPullRequestContributions, target: 60 },
  { label: "Code reviews", value: c.totalPullRequestReviewContributions, target: 30 },
  { label: "Repositories", value: c.totalRepositoriesWithContributedCommits, target: 10 },
  { label: "Active days", value: activeDays, target: 200 },
  { label: "Longest streak", value: longest, target: 30, unit: " days" },
];
for (const m of metrics) {
  m.ratio = m.value / m.target;
  m.grade = grade(m.ratio);
}
// Overall: the average of each metric's ratio, capped at 1.5 so one huge number
// can't carry the rest.
const overallRatio = metrics.reduce((s, m) => s + Math.min(m.ratio, 1.5), 0) / metrics.length;
const overall = grade(overallRatio);
const total = c.contributionCalendar.totalContributions;

// ---- SVG ----
const COLORS = { A: "#3fb950", B: "#58a6ff", C: "#f8d847", D: "#f0883e", F: "#f85149" };
const color = (g) => COLORS[g[0]];
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const W = 495, rowH = 30, top = 62, H = top + metrics.length * rowH + 34;
const barX = 330, barW = 90;
const updated = new Date().toISOString().slice(0, 10);

const rows = metrics.map((m, i) => {
  const y = top + i * rowH;
  const fill = Math.min(m.ratio / 1.5, 1) * barW;
  return `
  <g transform="translate(0 ${y})" class="row" style="animation-delay:${150 + i * 90}ms">
    <text x="165" y="15" class="label">${esc(m.label)}</text>
    <text x="320" y="15" class="value" text-anchor="end">${m.value.toLocaleString("en-US")}${m.unit || ""}</text>
    <rect x="${barX}" y="7" width="${barW}" height="8" rx="4" fill="#ffffff14"/>
    <rect x="${barX}" y="7" width="${fill.toFixed(1)}" height="8" rx="4" fill="${color(m.grade)}"/>
    <rect x="432" y="-1" width="44" height="24" rx="6" fill="${color(m.grade)}22" stroke="${color(m.grade)}"/>
    <text x="454" y="16" class="grade" text-anchor="middle" fill="${color(m.grade)}">${m.grade}</text>
  </g>`;
}).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
  <title id="t">${esc(USER)}'s GitHub report card: overall ${overall}</title>
  <desc id="d">${metrics.map((m) => `${m.label}: ${m.value} (${m.grade})`).join("; ")}</desc>
  <style>
    text { font-family: 'Segoe UI', Ubuntu, 'Helvetica Neue', Sans-Serif; }
    .title { font-size: 18px; font-weight: 700; fill: #fe428e; }
    .sub { font-size: 12px; fill: #a9fef7; }
    .label { font-size: 13px; fill: #e6edf3; }
    .value { font-size: 13px; font-weight: 600; fill: #f8d847; }
    .grade { font-size: 14px; font-weight: 800; }
    .big { font-size: 46px; font-weight: 800; }
    .small { font-size: 11px; fill: #8b949e; }
    .row { opacity: 0; animation: in .5s ease forwards; }
    @keyframes in { from { opacity: 0; transform: translateX(-6px); } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .row { animation: none; opacity: 1; } }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="#141321" stroke="#e4e2e2" stroke-opacity=".2"/>
  <text x="25" y="34" class="title">GitHub Report Card</text>
  <text x="${W - 25}" y="34" class="sub" text-anchor="end">past 12 months · ${total.toLocaleString("en-US")} contributions</text>
  <circle cx="85" cy="${top + (metrics.length * rowH) / 2 - 4}" r="52" fill="${color(overall)}18" stroke="${color(overall)}" stroke-width="4"/>
  <text x="85" y="${top + (metrics.length * rowH) / 2 + 12}" class="big" text-anchor="middle" fill="${color(overall)}">${overall}</text>
  <text x="85" y="${top + (metrics.length * rowH) / 2 + 70}" class="small" text-anchor="middle">overall grade</text>
  ${rows}
  <text x="${W - 25}" y="${H - 12}" class="small" text-anchor="end">updated ${updated}</text>
</svg>
`;

mkdirSync(OUT.replace(/[^/]+$/, "") || ".", { recursive: true });
writeFileSync(OUT, svg);
console.log(`Overall ${overall}`);
for (const m of metrics) console.log(`${m.label.padEnd(22)} ${String(m.value).padStart(5)}  ${m.grade}`);
