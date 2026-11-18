// Found while reviewing the 0.1.1 changes: text a user could still lose from the queries note,
// and a note name that changed for a project that needed no cleaning.

import { describe, expect, it } from "vitest";
import { findByParam, renderCompare, renderFindResults } from "../src/core/compare";
import { parseLog } from "../src/core/entry";
import { queriesHeader, upsertSection } from "../src/core/notes";
import { reportFileName } from "../src/core/report";
import { renderTimeline } from "../src/core/timeline";
import { safeFileName } from "../src/core/vault";
import { defaultLogPath, logPathAfterRename } from "../src/settings";

const LOG = "Research/Thesis log.md";
const header = queriesHeader("Thesis");

const entries = parseLog(
	[
		"## 2026-11-02 09:00 · run",
		"what: baseline | first try",
		"repo: main @ 3f2a9c1 (dirty: 2 files)",
		"params: lr=3e-4, batch=64 (from configs/base.yaml)",
		"command: python train.py --config configs/base.yaml",
		"data: results/run1.csv 1.2 MB sha256:9f3cab12e4f0",
		"data: results/big.bin 70 MB sha256:00ff00ff00ff (first 64 MB)",
		"figures: ![[Research/figures/loss.png]]",
		"",
		"## 2026-11-07 21:14 · result",
		"what: 0.91 accuracy",
		"repo: main @ 77aa001 (clean)",
		"params: lr=1e-3, batch=64 (from configs/base.yaml)",
		"data: results/run2.csv 900 B sha256:aa11bb22cc33",
		"",
		"## 2026-11-07 21:14 · result · 2",
		"what: rerun",
		"",
		"## 2026-11-10 08:30 · idea",
		"what: try a cosine schedule",
	].join("\n"),
);

describe("running a query again", () => {
	it("keeps what the user wrote inside the section, below the new content", () => {
		const before = renderTimeline(entries.slice(0, 2), LOG);
		const after = renderTimeline(entries, LOG);
		const mine = "Run 1 is the one to show the advisor.\n\n### My reading\n\n- the dirty tree explains the jump\n  - check again on Monday\n";
		const note = upsertSection("", "Timeline", before, header) + "\n" + mine + "\n## Runs with lr=3e-4\n\n" + renderFindResults("lr=3e-4", findByParam(entries, "lr=3e-4"), LOG);
		const out = upsertSection(note, "Timeline", after, header);
		expect(out).toContain(`## Timeline\n\n${after.trim()}\n\n${mine}\n## Runs with lr=3e-4\n`);
		// The old rows are gone, not stacked under the new ones.
		expect(out.match(/^### 2026-W45 /gm)).toHaveLength(1);
		expect(out.match(/^## /gm)).toHaveLength(2);
		// Running it once more changes nothing.
		expect(upsertSection(out, "Timeline", after, header)).toBe(out);
	});

	it("keeps a section of the user's that follows a stray code fence in a query section", () => {
		const mine = "```\n\n## My analysis\n\nRun 1 is the one to keep.\n\n```python\nx = 1\n```\n\nmore of my text\n";
		const note = upsertSection("", "Timeline", renderTimeline(entries.slice(0, 2), LOG), header) + "\n" + mine;
		const out = upsertSection(note, "Timeline", renderTimeline(entries, LOG), header);
		expect(out).toContain(mine);
		expect(out.match(/^### 2026-W45 /gm)).toHaveLength(1);
	});

	it("replaces every line the three queries write, so nothing stacks up in a section nobody edited", () => {
		const bodies: [string, string, string][] = [
			["Timeline", renderTimeline(entries, LOG), renderTimeline(entries.slice(0, 1), LOG)],
			["Timeline", renderTimeline([], LOG), renderTimeline(entries, LOG)],
			["Compare A vs B", renderCompare(entries[0], entries[1], LOG), renderCompare(entries[1], entries[1], LOG)],
			["Compare A vs B", renderCompare(entries[1], entries[0], LOG), renderCompare(entries[2], entries[3], LOG)],
			["Runs with lr", renderFindResults("lr", findByParam(entries, "lr"), LOG), renderFindResults("lr=3e-4", findByParam(entries, "lr=3e-4"), LOG)],
			["Runs with lr", renderFindResults("nothing=1", [], LOG), renderFindResults("lr", findByParam(entries, "lr").slice(0, 1), LOG)],
		];
		for (const [heading, first, second] of bodies) {
			const once = upsertSection("", heading, first, header);
			expect(upsertSection(once, heading, second, header)).toBe(upsertSection("", heading, second, header));
			// The note as an editor on Windows or one that strips trailing spaces would save it.
			expect(upsertSection(once.replace(/ +$/gm, "").replace(/\n/g, "\r\n"), heading, second, header)).toBe(upsertSection("", heading, second, header));
		}
	});
});

describe("renaming a project in the settings", () => {
	it("leaves the log where it is once the log note exists", () => {
		// Before: the path followed the name, the plugin looked for `Research/Thesis 2026 log.md`,
		// found no entries, and the next entry started a second log.
		expect(logPathAfterRename("Research/Thesis log.md", "Thesis", "Thesis 2026", "Research", true)).toBe("Research/Thesis log.md");
	});

	it("still follows the name while nothing has been logged, and never changes a path typed by hand", () => {
		expect(logPathAfterRename("Research/Project 1 log.md", "Project 1", "Thesis", "Research", false)).toBe("Research/Thesis log.md");
		expect(logPathAfterRename("Notes/lab book.md", "Project 1", "Thesis", "Research", false)).toBe("Notes/lab book.md");
		expect(logPathAfterRename("Notes/lab book.md", "Project 1", "Thesis", "Research", true)).toBe("Notes/lab book.md");
	});
});

describe("note names for a project whose name needs no cleaning", () => {
	it("are the name as typed, as in 0.1.0", () => {
		for (const name of ["Thesis", "Thesis  v2", "Étude (2026) – phase 2", "a.b, c & d's"]) {
			expect(safeFileName(name)).toBe(name);
			expect(defaultLogPath(name)).toBe(`Research/${name} log.md`);
			expect(reportFileName(name, "2026-W45")).toBe(`${name} report 2026-W45.md`);
		}
	});

	it("still leaves out what file names and links cannot hold", () => {
		expect(safeFileName('Thesis: phase 2 / "final"?')).toBe("Thesis phase 2 final");
		expect(safeFileName("C# port")).toBe("C port");
		expect(safeFileName("  [draft]  paper  ")).toBe("draft paper");
		expect(safeFileName("..hidden")).toBe("hidden");
		expect(safeFileName("???")).toBe("Project");
	});
});
