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
				nowMs: 1_000,
				maxRequests: defaultLiveRunQuota.maxRequests,
				windowMs: hour
			});
			bucket = outcome.bucket;
			counts.push(outcome.decision.requestCount);
			expect(outcome.decision.status).toBe('allowed');
		}

		const blocked = consumeQuotaBucket(bucket, {
			clientKey: 'local',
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
			nowMs: 1_000,
			maxRequests: 1,
			windowMs: 60_000
		});
		const stillInside = consumeQuotaBucket(first.bucket, {
			clientKey: 'local',
			nowMs: 60_999,
			maxRequests: 1,
			windowMs: 60_000
		});
		const nextWindow = consumeQuotaBucket(first.bucket, {
			clientKey: 'local',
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

	it('rounds the remaining window up to at least one second', () => {
		expect(retryAfterSecondsForQuotaWindow(1_000, 60_000, 1_000)).toBe(60);
		expect(retryAfterSecondsForQuotaWindow(1_000, 60_000, 2_000)).toBe(59);
		expect(retryAfterSecondsForQuotaWindow(1_000, 60_000, 61_000)).toBe(1);
	});
});
