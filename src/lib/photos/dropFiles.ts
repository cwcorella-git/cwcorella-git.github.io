// Files from a drop, including whole folders (Chromium/Safari: webkitGetAsEntry). A 25 GB library
// is a folder tree, so dropping a folder has to work.
type FsEntry = { isFile: boolean; isDirectory: boolean; file?: (ok: (f: File) => void, err: () => void) => void; createReader?: () => { readEntries: (ok: (e: FsEntry[]) => void, err: () => void) => void } };

export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
	// Entries must be taken synchronously, before the first await: the browser empties dt afterwards.
	const entries = [...dt.items].filter((i) => i.kind === 'file')
		.map((i) => (i as unknown as { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry?.() ?? null)
		.filter((e): e is FsEntry => !!e);
	if (!entries.length) return [...dt.files];
	const out: File[] = [];
	async function walk(e: FsEntry): Promise<void> {
		if (e.isFile && e.file) await new Promise<void>((res) => e.file!((f) => { out.push(f); res(); }, () => res()));
		else if (e.isDirectory && e.createReader) {
			const reader = e.createReader();
			for (;;) { // readEntries returns at most ~100 at a time; read until it is empty
				const batch = await new Promise<FsEntry[]>((res) => reader.readEntries(res, () => res([])));
				if (!batch.length) break;
				for (const child of batch) await walk(child);
			}
		}
	}
	for (const e of entries) await walk(e);
	return out;
}
