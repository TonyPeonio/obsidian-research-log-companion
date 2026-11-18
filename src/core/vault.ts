/**
 * Everything the core needs from the vault, so entries, queries and reports run without
 * Obsidian (the plugin implements it over `app.vault`; tests use an in-memory fake).
 */

export interface VaultAccess {
	exists(path: string): boolean;
	read(path: string): Promise<string>;
	create(path: string, content: string): Promise<void>;
	modify(path: string, content: string): Promise<void>;
	/** Reads the note and writes back `fn(content)` as one step (Obsidian's `vault.process`). */
	process(path: string, fn: (content: string) => string): Promise<void>;
	/** Vault-relative paths of notes in `folder` (not recursive). */
	listNotes(folder: string): string[];
	/** Images (png/jpg/jpeg/gif/svg/webp/pdf) under `folder`, recursive, with mtimes. */
	listImages(folder: string): { path: string; mtime: number }[];
}

/** Creates or overwrites. */
export async function writeNote(vault: VaultAccess, path: string, content: string): Promise<void> {
	if (vault.exists(path)) await vault.modify(path, content);
	else await vault.create(path, content);
}

/**
 * Changes a note the user also writes in (the log, the queries note). `change` gets the note's
 * content at the moment of writing, so text that reached the note after an earlier read is
 * kept. A note that does not exist is created from `change("")`.
 */
export async function updateNote(vault: VaultAccess, path: string, change: (content: string) => string): Promise<void> {
	if (vault.exists(path)) await vault.process(path, change);
	else await vault.create(path, change(""));
}

/**
 * Writes a generated note (report, card) without replacing a note that is already at `path`:
 * the content then goes to `<name> (2).md`, `<name> (3).md` and so on. A note that already
 * holds exactly this content is left alone. Returns the path that holds the content.
 */
export async function writeNewNote(vault: VaultAccess, path: string, content: string): Promise<string> {
	let target = path;
	for (let n = 2; vault.exists(target); n++) {
		if ((await vault.read(target)) === content) return target;
		target = path.replace(/(\.md)?$/, ` (${n})$1`);
	}
	await vault.create(target, content);
	return target;
}

/**
 * A project name as it can appear in a file name the plugin creates and in links to it:
 * without the characters Windows rejects (\ / : * ? " < > |) and the ones that break wiki
 * links (# ^ [ ]). A name with none of these comes back as typed, so the notes of a project
 * that needed no cleaning keep the names they had in 0.1.0.
 */
export function safeFileName(name: string, fallback = "Project"): string {
	const cleaned = name
		.replace(/\s*[\\/:*?"<>|#^[\]][\s\\/:*?"<>|#^[\]]*/g, " ")
		.trim()
		.replace(/^\.+/, "")
		.trim();
	return cleaned || fallback;
}

export async function readNoteOrEmpty(vault: VaultAccess, path: string): Promise<string> {
	return vault.exists(path) ? vault.read(path) : "";
}

export function folderOf(path: string): string {
	const i = path.lastIndexOf("/");
	return i < 0 ? "" : path.slice(0, i);
}

export const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "pdf", "bmp"]);
