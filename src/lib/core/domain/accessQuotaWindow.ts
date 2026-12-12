// Created: 2026-12-12

import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';

export interface QuotaBucket {
	windowStartedAtMs: number;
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
	const openWindow = !existing || request.nowMs - existing.windowStartedAtMs >= request.windowMs;
	const windowStartedAtMs = !existing || openWindow ? request.nowMs : existing.windowStartedAtMs;
	const requestCount = !existing || openWindow ? 0 : existing.requestCount;

	if (requestCount >= request.maxRequests) {
		return {
			bucket: { windowStartedAtMs, requestCount },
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
		bucket: { windowStartedAtMs, requestCount: chargedCount },
		decision: {
			status: 'allowed',
			requestCount: chargedCount,
			windowStartedAtMs
		}
	};
}
