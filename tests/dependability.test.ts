// What a user would have seen go wrong, one test per defect. Each of these failed before its fix.

import { describe, expect, it } from "vitest";
import { appendEntry, appendNewEntry, emptyEntry, logHeader, parseLog } from "../src/core/entry";
import { queriesHeader, upsertSection } from "../src/core/notes";
import { normaliseSections, renderReportNote, reportFileName, reportUserMessage } from "../src/core/report";
import { cardFileName, renderReproCard } from "../src/core/repro";
import { updateNote, writeNewNote } from "../src/core/vault";
import { defaultLogPath, newProject } from "../src/settings";
import { FakeVault, T0 } from "./fakes";

const LOG = "Research/Thesis log.md";
const REPORT = "Research/Thesis report 2026-W45.md";

describe("the log and the queries note keep text that arrives while the plugin is writing", () => {
	it("keeps a sentence typed into the log between the plugin's read and its write", async () => {
		const vault = new FakeVault({ [LOG]: "# Thesis log\n" });
		vault.afterNextRead = () => vault.files.set(LOG, vault.files.get(LOG) + "\nA sentence typed while the entry was being written.\n");
		await updateNote(vault, LOG, (current) => appendEntry(current, "## 2026-11-07 21:14 · run\nwhat: a\n", "Thesis"));
		const log = vault.files.get(LOG) ?? "";
		expect(log).toContain("A sentence typed while the entry was being written.");
		expect(log).toContain("## 2026-11-07 21:14 · run\nwhat: a\n");
	});

	it("keeps both entries when two are logged at the same time", async () => {
		const vault = new FakeVault({ [LOG]: "# Thesis log\n" });
		// The second entry is written while the first one's write is between its read and its save.
		vault.afterNextRead = () => vault.files.set(LOG, appendEntry(vault.files.get(LOG) ?? "", "## 2026-11-07 21:14 · result\nwhat: second\n", "Thesis"));
		await updateNote(vault, LOG, (current) => appendEntry(current, "## 2026-11-07 21:14 · run\nwhat: first\n", "Thesis"));
		expect(parseLog(vault.files.get(LOG) ?? "").map((e) => e.what).sort()).toEqual(["first", "second"]);
	});

	it("still creates the note with its header when it does not exist", async () => {
		const vault = new FakeVault();
		await updateNote(vault, LOG, (current) => appendEntry(current, "## 2026-11-07 21:14 · run\nwhat: a\n", "Thesis"));
		expect(vault.files.get(LOG)).toBe(logHeader("Thesis") + "\n## 2026-11-07 21:14 · run\nwhat: a\n");
	});

	it("gives an entry the next number when its heading was taken while its files were being hashed", () => {
		const log = "# Thesis log\n\n## 2026-11-07 21:14 · run\nwhat: logged meanwhile\n";
		const entry = { ...emptyEntry("2026-11-07 21:14 · run", "run", T0), what: "slow one" };
		const ids = parseLog(appendNewEntry(log, entry, "Thesis")).map((e) => e.id);
		expect(ids).toEqual(["2026-11-07 21:14 · run", "2026-11-07 21:14 · run · 2"]);
	});
});

describe("reports and cards never replace a note that is already there", () => {
	it("keeps the earlier report of the same week, with what the user wrote in it", async () => {
		const monday = "---\nuntil: 2026-11-04 18:00\n---\n# Thesis — week 2026-W45\n\n## Summary\n\n- Monday to Wednesday\n\nMy own remarks for the advisor.\n";
		const vault = new FakeVault({ [REPORT]: monday });
		const written = await writeNewNote(vault, REPORT, "---\nuntil: 2026-11-07 21:14\n---\n# Thesis — week 2026-W45\n\n## Summary\n\n- Wednesday to Friday\n");
		expect(vault.files.get(REPORT)).toBe(monday);
		expect(written).toBe("Research/Thesis report 2026-W45 (2).md");
		expect(vault.files.get(written)).toContain("- Wednesday to Friday");
		// A third one in the same week takes the next number.
		expect(await writeNewNote(vault, REPORT, "third")).toBe("Research/Thesis report 2026-W45 (3).md");
	});

	it("writes nothing new when the note already holds exactly this content", async () => {
		const vault = new FakeVault({ "Research/Thesis card 2026-11-07 2114 result.md": "same card\n" });
		expect(await writeNewNote(vault, "Research/Thesis card 2026-11-07 2114 result.md", "same card\n")).toBe("Research/Thesis card 2026-11-07 2114 result.md");
		expect(vault.files.size).toBe(1);
	});
});

describe("replacing a query section", () => {
	const header = queriesHeader("Thesis");
	// A row as the timeline writes it; only lines the plugin writes are removed from a section.
	const row = (text: string) => `- [[Research/Thesis log#2026-11-07 21:14 · run]] — ${text}\n`;

	it("stops at a level 1 heading the user added below it", () => {
		// The table is the user's own, but a table row inside a query section would count as the plugin's.
		const mine = "# My reading of these numbers\n\nRun 12 is the one to keep.\n\n| run | verdict |\n|---|---|\n| 12 | keep |\n";
		const note = upsertSection("", "Timeline", row("one"), header) + "\n" + mine;
		const out = upsertSection(note, "Timeline", row("replaced"), header);
		expect(out).toContain(`## Timeline\n\n${row("replaced")}`);
		expect(out).not.toContain("— one");
		expect(out).toContain(mine);
	});

	it("does not take a `## Timeline` line inside a code block for the section", () => {
		const mine = "## Notes to self\n\n```markdown\n## Timeline\nhow I want the heading to look\n```\n\nkeep this paragraph\n";
		const out = upsertSection(header + "\n" + mine, "Timeline", "- one\n", header);
		expect(out).toContain(mine);
		expect(out.endsWith("## Timeline\n\n- one\n")).toBe(true);
	});

	it("does not end the section at a `## ` line inside a code block of that section, and keeps the code block", () => {
		const block = "```\n## not a heading\n```\n";
		const note = `${header}\n## Timeline\n\n${row("old")}\n${block}\n${row("old tail")}\n## Runs with lr=3e-4\n\n${row("two")}`;
		const out = upsertSection(note, "Timeline", row("new"), header);
		expect(out).not.toContain("old tail");
		expect(out).toContain(`## Timeline\n\n${row("new")}\n${block}\n## Runs with lr=3e-4\n\n${row("two")}`);
	});
});

describe("project names with characters that file names, links or properties cannot hold", () => {
	it("leaves them out of the file names the plugin creates", () => {
		const forbidden = /[\\:*?"<>|#^[\]]/;
		expect(defaultLogPath('Thesis: phase 2 / "final"?')).toBe("Research/Thesis phase 2 final log.md");
		expect(newProject("C# port").logPath).toBe("Research/C port log.md");
		expect(newProject("C# port").name).toBe("C# port");
		expect(reportFileName("Thesis: phase 2", "2026-W45")).toBe("Thesis phase 2 report 2026-W45.md");
		const card = cardFileName("What if?", emptyEntry("2026-11-07 21:14 · result", "result", T0));
		expect(card).toBe("What if card 2026-11-07 2114 result.md");
		expect(card).not.toMatch(forbidden);
		expect(defaultLogPath("???")).toBe("Research/Project log.md");
	});

	it("quotes them in the properties so the frontmatter stays valid", () => {
		const name = 'Thesis: phase "2"';
		const quoted = 'project: "Thesis: phase \\"2\\""';
		expect(logHeader(name).split("\n")[1]).toBe(quoted);
		expect(queriesHeader(name).split("\n")[1]).toBe(quoted);
		const meta = { projectName: name, logPath: LOG, since: new Date(T0 - 86_400_000), until: new Date(T0), model: "qwen3.5:9b", entryCount: 1, truncated: false, uncited: 0, unknown: [] };
		const report = renderReportNote(meta, "## Summary\n").split("\n");
		expect(report[1]).toBe(quoted);
		expect(report).toContain("model: qwen3.5:9b");
		const card = renderReproCard({ entry: emptyEntry("2026-11-07 21:14 · result", "result", T0), projectName: name, logPath: LOG, repoPath: "" });
		expect(card.split("\n")[1]).toBe(quoted);
		// Plain names stay as they were.
		expect(logHeader("Thesis").split("\n")[1]).toBe("project: Thesis");
		expect(logHeader("#1 idea").split("\n")[1]).toBe('project: "#1 idea"');
		expect(logHeader("2026").split("\n")[1]).toBe('project: "2026"');
	});
});

describe("weekly report input and output", () => {
	const week = Array.from({ length: 40 }, (_, i) => ({ ...emptyEntry(`2026-11-0${1 + Math.floor(i / 6)} 1${i % 6}:00 · run`, "run" as const, T0 - (40 - i) * 3_600_000), what: `run number ${i + 1}`, notes: "x".repeat(200) }));

	it("drops the oldest entries, not the newest, when the week does not fit the context window", () => {
		const { message, truncated } = reportUserMessage({ since: new Date(T0 - 7 * 86_400_000), until: new Date(T0), entries: week }, 2048);
		expect(truncated).toBe(true);
		expect(message).toContain("what: run number 40\n");
		expect(message).not.toContain("what: run number 1\n");
		expect(message).toContain("Older entries omitted");
		// The count in the first line is the number of entries that follow it.
		const sent = message.match(/^## /gm)?.length ?? 0;
		expect(sent).toBeGreaterThan(0);
		expect(sent).toBeLessThan(40);
		expect(message).toContain(` ${sent} entries, oldest first.`);
		expect(message.indexOf("what: run number 39\n")).toBeLessThan(message.indexOf("what: run number 40\n"));
	});

	it("sends the newest entry, shortened, when it alone is larger than the context window", () => {
		const huge = { ...emptyEntry("2026-11-07 21:14 · result", "result" as const, T0), what: "the long one", notes: "y".repeat(50_000) };
		const { message, truncated } = reportUserMessage({ since: new Date(T0 - 86_400_000), until: new Date(T0), entries: [week[0], huge] }, 2048);
		expect(truncated).toBe(true);
		expect(message).toContain("## 2026-11-07 21:14 · result\nwhat: the long one\n");
		expect(message.length).toBeLessThan(3000);
	});

	it("refuses an empty answer instead of writing a report that says nothing happened", () => {
		expect(() => normaliseSections("")).toThrow(/empty answer/);
		expect(() => normaliseSections("  \n")).toThrow(/empty answer/);
		expect(normaliseSections("- a")).toContain("## Summary");
	});
});
