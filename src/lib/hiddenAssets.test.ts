import { beforeEach, describe, expect, it, vi } from 'vitest';

let file = '[]';
vi.mock('$lib/admin/github', () => ({
	getRawFile: vi.fn(async () => file),
	commitFiles: vi.fn(async (_pat: string, u: { content: string }[]) => {
		await new Promise((r) => setTimeout(r, 5));
		file = u[0].content;
	})
}));
import { commitFiles } from '$lib/admin/github';
import { saveHidden } from './hiddenAssets';

describe('saveHidden', () => {
	beforeEach(() => (file = '[]'));
	it('keeps both of two quick taps', async () => {
		await Promise.all([saveHidden('t', 'b', true), saveHidden('t', 'a', true)]);
		expect(JSON.parse(file)).toEqual(['a', 'b']);
		expect(await saveHidden('t', 'a', false)).toEqual(['b']);
	});
	it('carries on after a failed write', async () => {
		vi.mocked(commitFiles).mockRejectedValueOnce(new Error('offline'));
		await expect(saveHidden('t', 'a', true)).rejects.toThrow('offline');
		expect(await saveHidden('t', 'b', true)).toEqual(['b']);
	});
});
