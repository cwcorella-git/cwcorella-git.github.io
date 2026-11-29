import { describe, it, expect } from 'vitest';
import { credits, usdFor, dollars, sealedSize, thumbPath, shardPath } from './promoteLogic';

describe('promote money and paths', () => {
	it('credits: winc over 1e12, readable at both ends', () => {
		expect(credits('70508916654')).toBe('0.071');
		expect(credits('0')).toBe('0');
		expect(credits(2_500_000_000_000n)).toBe('2.500');
	});
	it('usd comes from the quote as an exchange rate', () => {
		const q = { winc: '1000', usd: 0.5 };
		expect(usdFor('2000', q)).toBe(1);
		expect(usdFor('0', q)).toBe(0);
		expect(usdFor('5', { winc: '0', usd: 1 })).toBeNull();
		expect(usdFor('5', { winc: '10', usd: null })).toBeNull();
	});
	it('dollars are tidy', () => {
		expect([dollars(null), dollars(0.0004), dollars(0.236), dollars(12.5)]).toEqual(['', '< $0.01', '$0.236', '$12.50']);
	});
	it('sealed size = header + tag; paths match the local tool', () => {
		expect(sealedSize(100)).toBe(149);
		expect(thumbPath('abc')).toBe('static/docs/private/photos/t/abc.bin');
		expect(shardPath('2019')).toBe('static/docs/private/photos/index-2019.enc');
	});
});
