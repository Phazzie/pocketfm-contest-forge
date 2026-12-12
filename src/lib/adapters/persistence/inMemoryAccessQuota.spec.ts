// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from './inMemoryAccessQuota';

describe('in-memory access quota', () => {
	it('keeps a separate window for each client', async () => {
		const quota = new InMemoryAccessQuota();
		const limit = { maxRequests: 1, windowMs: 60_000 };

		await expect(quota.consume({ clientKey: 'a', nowMs: 1_000, ...limit })).resolves.toMatchObject({
			status: 'allowed',
			requestCount: 1
		});
		await expect(quota.consume({ clientKey: 'b', nowMs: 1_000, ...limit })).resolves.toMatchObject({
			status: 'allowed',
			requestCount: 1
		});

		const blocked = await quota.consume({ clientKey: 'a', nowMs: 1_000, ...limit });

		expect(blocked).toEqual({
			status: 'limited',
			requestCount: 1,
			windowStartedAtMs: 1_000,
			retryAfterSeconds: 60
		});
		expect(quota.bucketCount()).toBe(2);
	});
});
