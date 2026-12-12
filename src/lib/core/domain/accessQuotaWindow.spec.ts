// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { defaultLiveRunQuota } from '#lib/core/contracts/accessQuotaContract.js';
import { consumeQuotaBucket, retryAfterSecondsForQuotaWindow } from './accessQuotaWindow';

const hour = defaultLiveRunQuota.windowMs;

describe('access quota window', () => {
	it('charges the first three runs in a window and stops on the fourth without incrementing', () => {
		let bucket = undefined;
		const counts: number[] = [];

		for (let attempt = 0; attempt < 3; attempt += 1) {
			const outcome = consumeQuotaBucket(bucket, {
				clientKey: 'local',
				idempotencyKey: `hour-${attempt}`,
				nowMs: 1_000,
				maxRequests: defaultLiveRunQuota.maxRequests,
				windowMs: hour
			});
			bucket = outcome.bucket;
			expect(outcome.decision.status).toBe('allowed');
			if (outcome.decision.status !== 'allowed') {
				throw new Error('Expected the charge to be allowed.');
			}
			counts.push(outcome.decision.requestCount);
		}

		const blocked = consumeQuotaBucket(bucket, {
			clientKey: 'local',
			idempotencyKey: 'hour-blocked',
			nowMs: 1_000,
			maxRequests: defaultLiveRunQuota.maxRequests,
			windowMs: hour
		});

		expect(counts).toEqual([1, 2, 3]);
		expect(blocked.decision).toEqual({
			status: 'limited',
			requestCount: 3,
			windowStartedAtMs: 1_000,
			retryAfterSeconds: 3_600
		});
		expect(blocked.bucket.requestCount).toBe(3);
	});

	it('starts a new window when the previous one has fully elapsed', () => {
		const first = consumeQuotaBucket(undefined, {
			clientKey: 'local',
			idempotencyKey: 'window-first',
			nowMs: 1_000,
			maxRequests: 1,
			windowMs: 60_000
		});
		const stillInside = consumeQuotaBucket(first.bucket, {
			clientKey: 'local',
			idempotencyKey: 'window-inside',
			nowMs: 60_999,
			maxRequests: 1,
			windowMs: 60_000
		});
		const nextWindow = consumeQuotaBucket(first.bucket, {
			clientKey: 'local',
			idempotencyKey: 'window-next',
			nowMs: 61_000,
			maxRequests: 1,
			windowMs: 60_000
		});

		expect(stillInside.decision.status).toBe('limited');
		if (stillInside.decision.status !== 'limited') {
			throw new Error('Expected the in-window charge to be limited.');
		}
		expect(stillInside.decision.retryAfterSeconds).toBe(1);
		expect(nextWindow.decision).toEqual({
			status: 'allowed',
			requestCount: 1,
			windowStartedAtMs: 61_000
		});
	});

	it('does not allow the first charge when the limit is zero or negative', () => {
		for (const maxRequests of [0, -1]) {
			const outcome = consumeQuotaBucket(undefined, {
				clientKey: 'local',
				idempotencyKey: `limit-${maxRequests}`,
				nowMs: 1_000,
				maxRequests,
				windowMs: 60_000
			});

			expect(outcome.decision.status).toBe('limited');
			expect(outcome.bucket.requestCount).toBe(0);
		}
	});

	it('does not let a future window start extend the hour', () => {
		const outcome = consumeQuotaBucket(
			{ windowStartedAtMs: 99_000, windowMs: 60_000, requestCount: 1 },
			{
				clientKey: 'local',
				idempotencyKey: 'future-window',
				nowMs: 1_000,
				maxRequests: 1,
				windowMs: 60_000
			}
		);

		expect(outcome.decision).toEqual({
			status: 'allowed',
			requestCount: 1,
			windowStartedAtMs: 1_000
		});
	});

	it('rounds the remaining window up to at least one second', () => {
		expect(retryAfterSecondsForQuotaWindow(1_000, 60_000, 1_000)).toBe(60);
		expect(retryAfterSecondsForQuotaWindow(1_000, 60_000, 2_000)).toBe(59);
		expect(retryAfterSecondsForQuotaWindow(1_000, 60_000, 61_000)).toBe(1);
	});
});
