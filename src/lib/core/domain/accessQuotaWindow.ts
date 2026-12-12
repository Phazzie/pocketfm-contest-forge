// Created: 2026-12-12

import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';

export interface QuotaBucket {
	windowStartedAtMs: number;
	windowMs: number;
	requestCount: number;
}

export function retryAfterSecondsForQuotaWindow(
	windowStartedAtMs: number,
	windowMs: number,
	nowMs: number
): number {
	return Math.max(1, Math.ceil((windowStartedAtMs + windowMs - nowMs) / 1000));
}

export function consumeQuotaBucket(
	existing: QuotaBucket | undefined,
	request: AccessQuotaConsumeRequest
): { bucket: QuotaBucket; decision: AccessQuotaDecision } {
	const futureStart = existing !== undefined && existing.windowStartedAtMs > request.nowMs;
	const openWindow =
		!existing || futureStart || request.nowMs - existing.windowStartedAtMs >= request.windowMs;
	const windowStartedAtMs = !existing || openWindow ? request.nowMs : existing.windowStartedAtMs;
	const windowMs = !existing || openWindow ? request.windowMs : existing.windowMs;
	const requestCount = !existing || openWindow ? 0 : existing.requestCount;

	if (requestCount >= request.maxRequests) {
		return {
			bucket: { windowStartedAtMs, windowMs, requestCount },
			decision: {
				status: 'limited',
				requestCount,
				windowStartedAtMs,
				retryAfterSeconds: retryAfterSecondsForQuotaWindow(
					windowStartedAtMs,
					request.windowMs,
					request.nowMs
				)
			}
		};
	}

	const chargedCount = requestCount + 1;

	return {
		bucket: { windowStartedAtMs, windowMs, requestCount: chargedCount },
		decision: {
			status: 'allowed',
			requestCount: chargedCount,
			windowStartedAtMs
		}
	};
}
