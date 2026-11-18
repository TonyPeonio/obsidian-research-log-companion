// Section upsert for the queries note: a `## heading` section is replaced in place when it
// exists and appended otherwise, so repeated queries do not pile up. Also the one helper for
// writing a value into a note's properties.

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
	return `---\nproject: ${yamlValue(projectName)}\ntype: research-queries\n---\n\n# ${projectName} queries\n\nWritten by Research Log Companion. Each \`##\` section is replaced when the same query runs again.\n`;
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

/**
 * The section runs from its `## heading` to the next level 1 or level 2 heading; `##` lines
 * inside code blocks are not headings.
 */
export function upsertSection(content: string, heading: string, body: string, headerIfEmpty: string): string {
	const base = content.trim() ? content.replace(/\r\n?/g, "\n") : headerIfEmpty;
	const lines = base.split("\n");
	const fenced = fencedLines(lines);
	const section = `## ${heading}\n\n${body.trim()}\n`;
	const start = findSection(lines, fenced, heading);
	if (start < 0) {
		const sep = base.endsWith("\n\n") ? "" : base.endsWith("\n") ? "\n" : "\n\n";
		return base + sep + section;
	}
	let end = start + 1;
	while (end < lines.length && (fenced[end] || !/^#{1,2} /.test(lines[end]))) end++;
	const before = lines.slice(0, start).join("\n");
	const after = lines.slice(end).join("\n");
	return `${before.trimEnd()}\n\n${section}${after.trim() ? `\n${after.trimStart()}` : ""}`;
}
