export const SCHEMA: number;
export const isPhotoName: (name: string) => boolean;
export type Precision = 'exact' | 'day' | 'month' | 'year' | 'approx';
export type ManualDate = { taken: string; precision: Precision };
export function parseExifDate(raw: unknown, offset?: unknown, subsec?: unknown, now?: Date): string | null;
export function dateFromFilename(name: string, now?: Date): { taken: string; precision: Precision } | null;
export function parseManualDate(input: unknown, now?: Date): ManualDate | null;
export function resolveDate(a: {
	manual?: ManualDate | null; exifTaken?: string | null; exifRaw?: unknown;
	fileName?: { taken: string; precision: Precision } | null; mtimeMs?: number | null;
}): { taken: string | null; precision: Precision | null; dateSource: 'manual' | 'exif' | 'filename' | 'mtime' | 'unknown'; warnings: string[] };
export const cleanTags: (list: string[]) => string[];
/** The index shard a photo lives in: its year, or "undated". */
export const shardKey: (taken: string | null | undefined) => string;
