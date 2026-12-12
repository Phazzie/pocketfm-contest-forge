// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from './inMemoryAccessQuota';

const limit = { maxRequests: 1, windowMs: 60_000 };

describe('in-memory access quota', () => {
	it('keeps a separate window for each client', async () => {
		const quota = new InMemoryAccessQuota();

		await expect(
			quota.consume({ clientKey: 'a', idempotencyKey: 'a-1', nowMs: 1_000, ...limit })
		).resolves.toMatchObject({ status: 'allowed', requestCount: 1 });
		await expect(
			quota.consume({ clientKey: 'b', idempotencyKey: 'b-1', nowMs: 1_000, ...limit })
		).resolves.toMatchObject({ status: 'allowed', requestCount: 1 });

		const blocked = await quota.consume({
			clientKey: 'a',
			idempotencyKey: 'a-2',
			nowMs: 1_000,
			...limit
		});

		expect(blocked).toEqual({
			status: 'limited',
			requestCount: 1,
			windowStartedAtMs: 1_000,
			retryAfterSeconds: 60
		});
		expect(quota.bucketCount()).toBe(2);
	});

	it('returns the original decision when the same submission is retried', async () => {
		const quota = new InMemoryAccessQuota();
		const first = await quota.consume({
			clientKey: 'a',
			idempotencyKey: 'same-submission',
			nowMs: 1_000,
			...limit
		});
		const retry = await quota.consume({
			clientKey: 'a',
			idempotencyKey: 'same-submission',
			nowMs: 1_000,
			...limit
		});

		expect(first).toEqual({
			status: 'allowed',
			requestCount: 1,
			windowStartedAtMs: 1_000
		});
		expect(retry).toEqual(first);
		expect(quota.bucketCount()).toBe(1);
	});

	it('does not apply one client submission key to another client', async () => {
		const quota = new InMemoryAccessQuota();
		await quota.consume({
			clientKey: 'a',
			idempotencyKey: 'shared',
			nowMs: 1_000,
			maxRequests: 3,
			windowMs: 60_000
		});

		const otherClient = await quota.consume({
			clientKey: 'b',
			idempotencyKey: 'shared',
			nowMs: 1_000,
			maxRequests: 3,
			windowMs: 60_000
		});

		expect(otherClient).toEqual({ status: 'unavailable', reason: 'store-unreachable' });
		expect(quota.bucketCount()).toBe(1);
	});

	it('deletes expired rate-limit buckets', async () => {
		const quota = new InMemoryAccessQuota();
		await quota.consume({
			clientKey: 'old',
			idempotencyKey: 'old-key',
			nowMs: 1_000,
			maxRequests: 1,
			windowMs: 1_000
		});
		await quota.consume({
			clientKey: 'fresh',
			idempotencyKey: 'fresh-key',
			nowMs: 2_500,
			maxRequests: 1,
			windowMs: 1_000
		});

		expect(quota.bucketCount()).toBe(1);
	});
});
