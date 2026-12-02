// Builds assets/languages-card.svg: the top languages across GITHUB_USER's own
// public repositories, each in a clearly different colour.
// Needs Node 20+ and a token in GITHUB_TOKEN (the Actions token is enough).
import { mkdirSync, writeFileSync } from "node:fs";

const USER = process.env.GITHUB_USER || "ZeekJager";
const TOKEN = process.env.GITHUB_TOKEN;
const OUT = process.env.OUT || "assets/languages-card.svg";
const TOP = 6;
if (!TOKEN) throw new Error("GITHUB_TOKEN is not set");

// Markup, styles and build files aren't programming languages; leave them out.
const IGNORE = new Set([
  "HTML", "CSS", "SCSS", "Less", "Dockerfile", "Makefile", "Batchfile",
  "Shell", "PowerShell", "Procfile", "Hack", "Assembly",
]);

// One distinct hue per rank, tuned for the dark "radical" background.
const PALETTE = ["#fe428e", "#f8d847", "#3fb950", "#58a6ff", "#bc8cff", "#f0883e"];
const OTHER = "#6e7681";

const query = `query($login: String!) {
  user(login: $login) {
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100) {
      nodes {
        languages(first: 15, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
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

const langs = new Map();
for (const repo of json.data.user.repositories.nodes) {
  for (const { size, node } of repo.languages.edges) {
    if (IGNORE.has(node.name)) continue;
    const l = langs.get(node.name) || { name: node.name, size: 0, repos: 0 };
    l.size += size;
    l.repos += 1;
    langs.set(node.name, l);
  }
}
// Weight code size and the number of repositories equally, so one very large
// project can't swamp every other language.
for (const l of langs.values()) l.score = Math.sqrt(l.size) * Math.sqrt(l.repos);

const sorted = [...langs.values()].sort((a, b) => b.score - a.score);
const total = sorted.reduce((s, l) => s + l.score, 0);
const top = sorted.slice(0, TOP).map((l, i) => ({ ...l, color: PALETTE[i] }));
const rest = sorted.slice(TOP).reduce((s, l) => s + l.score, 0);
if (rest > 0) top.push({ name: "Other", score: rest, color: OTHER });
for (const l of top) l.pct = (l.score / total) * 100;

// ---- SVG ----
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const W = 495, barX = 25, barY = 58, barW = W - 50, barH = 12;
const cols = 2, colW = (W - 50) / cols, legendY = 98, rowH = 26;
const H = legendY + Math.ceil(top.length / cols) * rowH + 10;

let x = barX;
const segments = top.map((l) => {
  const w = (l.pct / 100) * barW;
  const seg = `<rect x="${x.toFixed(2)}" y="${barY}" width="${w.toFixed(2)}" height="${barH}" fill="${l.color}"/>`;
  x += w;
  return seg;
}).join("\n    ");

const legend = top.map((l, i) => {
  const lx = barX + (i % cols) * colW;
  const ly = legendY + Math.floor(i / cols) * rowH;
  return `<g transform="translate(${lx.toFixed(1)} ${ly})">
    <circle cx="6" cy="0" r="6" fill="${l.color}"/>
    <text x="20" y="5" class="lang">${esc(l.name)}</text>
    <text x="${(colW - 20).toFixed(1)}" y="5" class="pct" text-anchor="end" fill="${l.color}">${l.pct.toFixed(1)}%</text>
  </g>`;
}).join("\n  ");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
  <title id="t">${esc(USER)}'s most used languages</title>
  <desc id="d">${top.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(", ")}</desc>
  <style>
    text { font-family: 'Segoe UI', Ubuntu, 'Helvetica Neue', Sans-Serif; }
    .title { font-size: 18px; font-weight: 700; fill: #fe428e; }
    .sub { font-size: 12px; fill: #a9fef7; }
    .lang { font-size: 13px; fill: #e6edf3; }
    .pct { font-size: 13px; font-weight: 700; }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="#141321" stroke="#e4e2e2" stroke-opacity=".2"/>
  <text x="25" y="34" class="title">Most Used Languages</text>
  <text x="${W - 25}" y="34" class="sub" text-anchor="end">across ${json.data.user.repositories.nodes.length} public repos</text>
  <clipPath id="bar"><rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="6"/></clipPath>
  <g clip-path="url(#bar)">
    ${segments}
  </g>
  ${legend}
</svg>
`;

mkdirSync(OUT.replace(/[^/]+$/, "") || ".", { recursive: true });
writeFileSync(OUT, svg);
for (const l of top) console.log(`${l.name.padEnd(12)} ${l.pct.toFixed(1).padStart(5)}%  ${l.color}`);
