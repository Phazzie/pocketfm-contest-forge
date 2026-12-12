// Created: 2026-12-12

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { accessCodesMatch } from './accessCode';

describe('access code comparison', () => {
	it('matches identical codes and rejects different ones, including different lengths', () => {
		expect(accessCodesMatch('studio-key', 'studio-key')).toBe(true);
		expect(accessCodesMatch('studio-key', 'Studio-key')).toBe(false);
		expect(accessCodesMatch('studio-key', 'no')).toBe(false);
		expect(accessCodesMatch('studio-key', '')).toBe(false);
		expect(accessCodesMatch('short', 'a-much-longer-wrong-code')).toBe(false);
		expect(accessCodesMatch('café', 'café')).toBe(true);
		expect(accessCodesMatch('demo', ' demo ')).toBe(false);
	});

	it('compares fixed-length digests instead of the raw strings', () => {
		const source = readFileSync(new URL('./accessCode.ts', import.meta.url), 'utf8');

		expect(source).toContain('timingSafeEqual');
		expect(source).toContain("createHash('sha256')");
		expect(source).not.toMatch(/[=!]==/);
	});
});
