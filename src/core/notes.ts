// Section upsert for the queries note: the plugin's lines in a `## heading` section are replaced
// in place when the section exists and the section is appended otherwise, so repeated queries
// do not pile up. Also the one helper for writing a value into a note's properties.

/**
 * A text value for a `key: value` line in a note's properties. Plain when YAML reads it back
 * as the same text; double-quoted when it would not (a colon followed by a space, a leading
 * `#` or `[`, a bare number, `true`…), so a project called `Thesis: phase 2` does not leave
 * the note with invalid properties.
 */
export function yamlValue(text: string): string {
	const t = text.replace(/[\r\n]+/g, " ").trim();
	const plain =
		t !== "" &&
		!/^[-?:,[\]{}#&*!|>'"%@`]/.test(t) &&
		!/: |:$| #/.test(t) &&
		!/^(?:true|false|null|yes|no|on|off|~)$/i.test(t) &&
		!Number.isFinite(Number(t));
	return plain ? t : `"${t.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function queriesHeader(projectName: string): string {
	return `---\nproject: ${yamlValue(projectName)}\ntype: research-queries\n---\n\n# ${projectName} queries\n\nWritten by Research Log Companion. Each \`##\` section is written again when the same query runs again; lines you add to a section are kept below its new content.\n`;
}

/**
 * For each line, whether it is inside a fenced code block (fence lines included). A fence that
 * is never closed does not count: treating the rest of the note as code would make a section
 * run to the end of the note.
 */
function fencedLines(lines: string[]): boolean[] {
	const out: boolean[] = [];
	let fence: string | null = null;
	let opened = -1;
	lines.forEach((line, i) => {
		const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
		if (fence === null) {
			if (m) {
				fence = m[1];
				opened = i;
			}
			out.push(m !== null);
		} else {
			out.push(true);
			if (m && m[1][0] === fence[0] && m[1].length >= fence.length && line.trim() === m[1]) fence = null;
		}
	});
	if (fence !== null) for (let i = opened; i < out.length; i++) out[i] = false;
	return out;
}

/** Index of the line a `## heading` starts on, or -1. */
function findSection(lines: string[], fenced: boolean[], heading: string): number {
	const target = `## ${heading}`.trim();
	return lines.findIndex((l, i) => !fenced[i] && l.trim() === target);
}

const ENTRY_LINK = String.raw`\[\[.*?#\d{4}-\d{2}-\d{2} \d{2}:\d{2} · (?:run|result|decision|idea)(?: · \d+)?\]\]`;

/**
 * The shapes of the lines that the timeline, compare and find commands write into a section.
 * Replacing a section removes only lines of these shapes, so a new kind of line in one of the
 * three renderers needs its shape here (tests/review.test.ts fails when one is missing).
 */
const PLUGIN_LINES: RegExp[] = [
	new RegExp(`^- ${ENTRY_LINK}`), // timeline and find rows
	new RegExp(`^[AB]: ${ENTRY_LINK}$`), // compare: the two entries
	/^### \d{4}-W\d{2} \(\d{4}-\d{2}-\d{2} /, // timeline: week
	/^\|/, // compare: table rows
	/^[AB] data:$/,
	/^- .+ sha256:[0-9a-f]+(?: \(first 64 MB\))?$/, // compare: data files
	/^(?:No differences|\d+ differences?) in \d+ compared fields\.$/,
	/^\d+ entr(?:y|ies) match `.*`:$/,
	/^_No entries (?:yet|match `.*`)\._$/,
];

/**
 * What the user added between `from` and `to`: every line the plugin could not have written,
 * and whole code blocks (the plugin writes none). Blank lines between them are kept as one.
 */
function userLines(lines: string[], fenced: boolean[], from: number, to: number): string[] {
	const kept: string[] = [];
	for (let i = from; i < to; i++) {
		const line = lines[i];
		if (fenced[i]) kept.push(line);
		else if (line.trim() === "") {
			if (kept.length > 0 && kept[kept.length - 1] !== "") kept.push("");
		} else if (!PLUGIN_LINES.some((re) => re.test(line.trimEnd()))) kept.push(line);
	}
	while (kept.length > 0 && kept[kept.length - 1] === "") kept.pop();
	return kept;
}

/**
 * The section runs from its `## heading` to the next level 1 or level 2 heading; `##` lines
 * inside code blocks are not headings. Only the lines the plugin wrote there are replaced:
 * anything else found in the section is the user's and is kept below the new content.
 */
export function upsertSection(content: string, heading: string, body: string, headerIfEmpty: string): string {
	const base = content.trim() ? content.replace(/\r\n?/g, "\n") : headerIfEmpty;
	const lines = base.split("\n");
	const fenced = fencedLines(lines);
	const start = findSection(lines, fenced, heading);
	if (start < 0) {
		const sep = base.endsWith("\n\n") ? "" : base.endsWith("\n") ? "\n" : "\n\n";
		return `${base}${sep}## ${heading}\n\n${body.trim()}\n`;
	}
	let end = start + 1;
	while (end < lines.length && (fenced[end] || !/^#{1,2} /.test(lines[end]))) end++;
	const mine = userLines(lines, fenced, start + 1, end);
	const section = `## ${heading}\n\n${body.trim()}\n${mine.length > 0 ? `\n${mine.join("\n")}\n` : ""}`;
	const before = lines.slice(0, start).join("\n");
	const after = lines.slice(end).join("\n");
	return `${before.trimEnd()}\n\n${section}${after.trim() ? `\n${after.trimStart()}` : ""}`;
}
