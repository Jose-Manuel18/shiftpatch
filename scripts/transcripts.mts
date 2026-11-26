// Copies every AI session about this project into one folder, with the owner's private details
// replaced by visible [REDACTED: ...] markers, and writes an index.
// Usage: pnpm transcripts
// Output: ../shiftpatch-transcripts, next to the repo and outside it, so it can never be committed.
// The private rules also live outside the repo, because the rules themselves contain the private words.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join, resolve } from "node:path";

type PrivateRules = {
  /** Regular expressions (case-insensitive) for private words: accounts, hosts, other projects. */
  patterns: string[];
  /** Markdown "## " headings whose whole section is private. */
  sections: string[];
  /** A tool output containing one of these is private as a whole. */
  toolOutputMarkers: string[];
  /** Any text containing this word is the rules themselves. */
  sentinel: string;
};

const PROJECT_START = new Date("2026-11-26T00:00:00");
// Matched by keyword, but the owner confirmed they are about other work.
const EXCLUDED_SESSIONS = ["df712804", "49b6a3f8"];

const source = process.env.CLAUDE_PROJECTS_DIR ?? join(homedir(), ".claude-personal", "projects");
const out = resolve(import.meta.dirname, "..", "..", "shiftpatch-transcripts");
const rulesFile = process.env.REDACTIONS_FILE ?? join(homedir(), ".config", "shiftpatch", "redactions.json");
if (!existsSync(rulesFile)) throw new Error(`No redaction rules at ${rulesFile}. Refusing to export unredacted sessions.`);
const rules = JSON.parse(readFileSync(rulesFile, "utf8")) as PrivateRules;

const counts = new Map<string, number>();
const mark = (label: string) => {
  counts.set(label, (counts.get(label) ?? 0) + 1);
  return `[REDACTED: ${label}]`;
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sectionRule = new RegExp(
  `(^|\\n)## (?:${rules.sections.map(escapeRegExp).join("|")})[^\\n]*[\\s\\S]*?(?=\\n## |\\n# |$)`,
  "g",
);
const tokenRules: { label: string; pattern: RegExp }[] = [
  // Sample addresses from the spec (example.com, *.example) and the commit trailer stay readable.
  { label: "email", pattern: /[\w.%+-]+@(?!(?:[\w-]+\.)*(?:example\.com|example|anthropic\.com)\b)[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g },
  { label: "ip address", pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
  { label: "token", pattern: /\b(?:gh[opsu]_[\w*]{8,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})/g },
  { label: "account id", pattern: /\b(?:team|prj|icfg|store)_[A-Za-z0-9]{12,}\b/g },
  ...rules.patterns.map((pattern) => ({ label: "private", pattern: new RegExp(pattern, "gi") })),
];

/** True when a tool's output, as text or as structured data, holds something private as a whole. */
function isPrivateOutput(value: unknown): boolean {
  const text = typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  return rules.toolOutputMarkers.some((marker) => text.includes(marker));
}

function redactText(text: string): string {
  if (text.includes(rules.sentinel)) return mark("redaction rules");
  let result = text.replace(sectionRule, (_match, lead: string) => `${lead}## ${mark("private section")}`);
  for (const { label, pattern } of tokenRules) result = result.replace(pattern, () => mark(label));
  return result;
}

/** Walks a parsed record and redacts every string in it. Signatures are opaque and left alone. */
function redact(value: unknown): unknown {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map(redact);
  if (value === null || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => {
      if (key === "signature") return [key, item];
      // The three places a session keeps what a tool answered.
      const isToolOutput =
        key === "toolUseResult" || key === "mcpMeta" || (key === "content" && record.type === "tool_result");
      return [key, isToolOutput && isPrivateOutput(item) ? mark("private tool output") : redact(item)];
    }),
  );
}

const redactJson = (text: string) => JSON.stringify(redact(JSON.parse(text)));

function copyRedacted(from: string, to: string): void {
  if (statSync(from).isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from)) copyRedacted(join(from, entry), join(to, entry));
    return;
  }
  const extension = extname(from);
  if (![".jsonl", ".json", ".txt", ".md"].includes(extension)) return cpSync(from, to); // images
  const text = readFileSync(from, "utf8");
  // Files next to a session are saved tool outputs.
  if (extension !== ".jsonl" && isPrivateOutput(text)) return writeFileSync(to, mark("private tool output"));
  if (extension === ".jsonl") {
    const lines = text.split("\n").map((line) => (line.trim() ? redactJson(line) : line));
    return writeFileSync(to, lines.join("\n"));
  }
  writeFileSync(to, extension === ".json" ? redactJson(text) : redactText(text));
}

rmSync(out, { recursive: true, force: true }); // only ever this script's own output
mkdirSync(out, { recursive: true });

const rows: string[] = [];
for (const folder of readdirSync(source)) {
  const dir = join(source, folder);
  if (!statSync(dir).isDirectory()) continue;

  for (const name of readdirSync(dir).filter((entry) => entry.endsWith(".jsonl"))) {
    const file = join(dir, name);
    const id = basename(name, ".jsonl");
    if (statSync(file).mtime < PROJECT_START || EXCLUDED_SESSIONS.some((excluded) => id.startsWith(excluded))) continue;
    const text = readFileSync(file, "utf8");
    // Sessions started inside the repo share one folder. Earlier ones ran in scratch folders,
    // so those are matched by content. Check the index: a match is not proof the session belongs.
    if (!folder.endsWith("-shiftpatch") && !/shiftpatch/i.test(text)) continue;

    const extras = join(dir, id); // subagent sessions and large tool outputs of this session
    const started = /"timestamp":"([^"]+)"/.exec(text)?.[1] ?? "";
    const hostTitle = join(extras, "custom-title.json");
    const title = existsSync(hostTitle)
      ? (JSON.parse(readFileSync(hostTitle, "utf8")) as { customTitle: string }).customTitle
      : ([...text.matchAll(/"customTitle":"([^"]*)"/g)].at(-1)?.[1] ?? "(untitled)");

    const stem = `${started.slice(0, 16).replace(/[:T]/g, "-")}_${id.slice(0, 8)}`;
    copyRedacted(file, join(out, `${stem}.jsonl`));
    if (existsSync(extras)) copyRedacted(extras, join(out, stem));

    const subagents = join(extras, "subagents");
    const subagentCount = existsSync(subagents)
      ? readdirSync(subagents).filter((entry) => entry.endsWith(".jsonl")).length
      : 0;
    const shownTitle = redactText(title).replaceAll("|", "/");
    rows.push(`| ${started.slice(0, 16).replace("T", " ")} | ${shownTitle} | \`${stem}.jsonl\` | ${subagentCount} |`);
  }
}

writeFileSync(
  join(out, "INDEX.md"),
  [
    "# ShiftPatch AI sessions",
    "",
    "Times are UTC. Subagent sessions are in the folder with the same name as the file.",
    "",
    "| Started | Title | File | Subagents |",
    "|---|---|---|---|",
    ...rows.sort(),
    "",
    "## What was redacted",
    "",
    "Private details that have nothing to do with this project (other employers and clients, account",
    "names, email addresses, machine and network details, and the list of my other projects) were",
    "replaced with a visible `[REDACTED: ...]` marker by `scripts/transcripts.mts` in the project",
    "repo. Nothing else was changed, added or removed. The request to redact is itself part of the",
    "first session.",
    "",
    "| Marker | Times |",
    "|---|---|",
    ...[...counts].sort().map(([label, count]) => `| \`[REDACTED: ${label}]\` | ${count} |`),
    "",
  ].join("\n"),
);
console.log(`${rows.length} sessions copied to ${out}`);
