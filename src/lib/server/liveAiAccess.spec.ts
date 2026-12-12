// Created: 2026-05-28 05:59

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	liveAiAccessBucketCount,
	resetLiveAiAccessBuckets,
	verifyLiveAiAccessCode
} from './liveAiAccess';

describe('live AI access gate', () => {
	beforeEach(() => {
		resetLiveAiAccessBuckets();
	});

	it('fails closed when the deployment has no configured access code', () => {
		const result = verifyLiveAiAccessCode({
			clientKey: 'local',
			submittedAccessCode: 'demo'
		});

		expect(result?.success).toBe(false);
		expect(result?.error.code).toBe('ACCESS_NOT_CONFIGURED');
	});

	it('rejects missing or incorrect submitted access codes', () => {
		const result = verifyLiveAiAccessCode({
			clientKey: 'local',
			configuredAccessCode: 'demo',
			submittedAccessCode: 'wrong'
		});

		expect(result?.success).toBe(false);
		expect(result?.error.code).toBe('ACCESS_DENIED');
		expect(result?.error.message).toBe('Enter the live AI access code to run Story Studio.');
	});

	it('rejects a wrong code of a different length and a blank submission', () => {
		const shortCode = verifyLiveAiAccessCode({
			clientKey: 'local',
			configuredAccessCode: 'studio-key',
			submittedAccessCode: 'x',
			nowMs: 1_000
		});
		const blankCode = verifyLiveAiAccessCode({
			clientKey: 'other',
			configuredAccessCode: 'studio-key',
			submittedAccessCode: '   ',
			nowMs: 1_000
		});

		expect(shortCode?.error.code).toBe('ACCESS_DENIED');
		expect(blankCode?.error.code).toBe('ACCESS_DENIED');
	});

	it('allows a matching access code, including surrounding whitespace, without charging a bucket', () => {
		const result = verifyLiveAiAccessCode({
			clientKey: 'local',
			configuredAccessCode: 'demo',
			submittedAccessCode: '  demo  ',
			nowMs: 1_000
		});

		expect(result).toBeUndefined();
		expect(liveAiAccessBucketCount()).toBe(0);
	});

	it('compares submitted codes through the constant-time helper', () => {
		const source = readFileSync(new URL('./liveAiAccess.ts', import.meta.url), 'utf8');

		expect(source).toContain('accessCodesMatch');
		expect(source).not.toContain('!submittedAccessCode');
		expect(source).not.toContain('submittedAccessCode !==');
		expect(source).not.toContain('!== configuredAccessCode');
	});

	it('rate limits repeated failed access-code attempts', () => {
		for (let attempt = 0; attempt < 10; attempt += 1) {
			const result = verifyLiveAiAccessCode({
				clientKey: 'local',
				configuredAccessCode: 'demo',
				submittedAccessCode: 'wrong',
				nowMs: 1000
			});

			expect(result?.success).toBe(false);
			expect(result?.error.code).toBe('ACCESS_DENIED');
		}

		const result = verifyLiveAiAccessCode({
			clientKey: 'local',
			configuredAccessCode: 'demo',
			submittedAccessCode: 'wrong',
			nowMs: 1000
		});

		expect(result?.success).toBe(false);
		expect(result?.error.code).toBe('RATE_LIMITED');
		expect(result?.error.retryAfterSeconds).toBe(900);
	});

	it('prunes expired denied-attempt buckets when tracked clients exceed the demo threshold', () => {
		for (let index = 0; index < 1001; index += 1) {
			verifyLiveAiAccessCode({
				clientKey: `client-${index}`,
				configuredAccessCode: 'demo',
				submittedAccessCode: 'wrong',
				nowMs: 1000
			});
		}

		expect(liveAiAccessBucketCount()).toBe(1001);

		verifyLiveAiAccessCode({
			clientKey: 'fresh-client',
			configuredAccessCode: 'demo',
			submittedAccessCode: 'wrong',
			nowMs: 1000 + 15 * 60 * 1000
		});

		expect(liveAiAccessBucketCount()).toBe(1);
	});
});
