// Sidecar file helpers shared by the photo tools.
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isPhotoName } from '../../src/lib/photos/lib.mjs';

export const SIDECAR = '.photo.json';
export const sidecarPath = (file) => file + SIDECAR;
export const load = (file) => (existsSync(sidecarPath(file)) ? JSON.parse(readFileSync(sidecarPath(file), 'utf8')) : null);
export const save = (file, sc) => writeFileSync(sidecarPath(file), JSON.stringify(sc, null, 2) + '\n');

export function walk(dir, out = []) {
	const st = statSync(dir);
	if (st.isFile()) { if (isPhotoName(dir)) out.push(resolve(dir)); return out; }
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		if (e.name.startsWith('.')) continue;
		const p = join(dir, e.name);
		if (e.isDirectory()) walk(p, out);
		else if (e.isFile() && isPhotoName(e.name)) out.push(p);
	}
	return out;
}
