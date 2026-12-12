// Created: 2026-12-12

export const defaultLiveRunQuota = {
	maxRequests: 3,
	windowMs: 60 * 60 * 1000
} as const;

export interface AccessQuotaLimit {
	maxRequests: number;
	windowMs: number;
}

export interface AccessQuotaConsumeRequest {
	clientKey: string;
	nowMs: number;
	maxRequests: number;
	windowMs: number;
}

export type AccessQuotaDecision =
	| {
			status: 'allowed';
			requestCount: number;
			windowStartedAtMs: number;
	  }
	| {
			status: 'limited';
			requestCount: number;
			windowStartedAtMs: number;
			retryAfterSeconds: number;
	  };
