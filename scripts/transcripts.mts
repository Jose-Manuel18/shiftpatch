// Copies every AI session about this project into one folder, unedited, and writes an index of them.
// Usage: pnpm transcripts
// Output: ../shiftpatch-transcripts, next to the repo and outside it, so it can never be committed.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";

const PROJECT_START = new Date("2026-11-26T00:00:00");
const source = process.env.CLAUDE_PROJECTS_DIR ?? join(homedir(), ".claude-personal", "projects");
const out = resolve(import.meta.dirname, "..", "..", "shiftpatch-transcripts");
mkdirSync(out, { recursive: true });

const rows: string[] = [];
for (const folder of readdirSync(source)) {
  const dir = join(source, folder);
  if (!statSync(dir).isDirectory()) continue;

  for (const name of readdirSync(dir).filter((entry) => entry.endsWith(".jsonl"))) {
    const file = join(dir, name);
    if (statSync(file).mtime < PROJECT_START) continue;
    const text = readFileSync(file, "utf8");
    // Sessions started inside the repo share one folder. Earlier ones ran in scratch folders,
    // so those are matched by content. Check the index: a match is not proof the session belongs.
    if (!folder.endsWith("-shiftpatch") && !/shiftpatch/i.test(text)) continue;

    const id = basename(name, ".jsonl");
    const extras = join(dir, id); // subagent sessions and large tool outputs of this session
    const started = /"timestamp":"([^"]+)"/.exec(text)?.[1] ?? "";
    const hostTitle = join(extras, "custom-title.json");
    const title = existsSync(hostTitle)
      ? (JSON.parse(readFileSync(hostTitle, "utf8")) as { customTitle: string }).customTitle
      : ([...text.matchAll(/"customTitle":"([^"]*)"/g)].at(-1)?.[1] ?? "(untitled)");

    const stem = `${started.slice(0, 16).replace(/[:T]/g, "-")}_${id.slice(0, 8)}`;
    cpSync(file, join(out, `${stem}.jsonl`), { preserveTimestamps: true });
    if (existsSync(extras)) cpSync(extras, join(out, stem), { recursive: true, preserveTimestamps: true });

    const subagents = join(extras, "subagents");
    const subagentCount = existsSync(subagents)
      ? readdirSync(subagents).filter((entry) => entry.endsWith(".jsonl")).length
      : 0;
    rows.push(`| ${started.slice(0, 16).replace("T", " ")} | ${title.replaceAll("|", "/")} | \`${stem}.jsonl\` | ${subagentCount} |`);
  }
}

const header = "# ShiftPatch AI sessions\n\nTimes are UTC. Subagent sessions are in the folder with the same name as the file.\n\n| Started | Title | File | Subagents |\n|---|---|---|---|\n";
writeFileSync(join(out, "INDEX.md"), `${header}${rows.sort().join("\n")}\n`);
console.log(`${rows.length} sessions copied to ${out}`);
