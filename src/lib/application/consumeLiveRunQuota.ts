// Created: 2026-12-12

import {
	defaultLiveRunQuota,
	type AccessQuotaLimit
} from '#lib/core/contracts/accessQuotaContract.js';
import type { StoryStudioResponse } from '#lib/core/contracts/storyStudioContract.js';
import type { AccessQuotaPort } from '#lib/core/ports/accessQuotaPort.js';

type LiveRunQuotaFailure = Extract<StoryStudioResponse, { success: false }>;

export async function consumeLiveRunQuota(options: {
	openPort: () => AccessQuotaPort | undefined;
	clientKey: string;
	nowMs?: number;
	limit?: AccessQuotaLimit;
}): Promise<LiveRunQuotaFailure | undefined> {
	const limit = options.limit ?? defaultLiveRunQuota;
	const nowMs = options.nowMs ?? Date.now();

	try {
		const port = options.openPort();

		if (!port) {
			return quotaStoreUnavailable(
				'Live Story Studio is unavailable until the quota database is configured.'
			);
		}

		const decision = await port.consume({
			clientKey: options.clientKey,
			nowMs,
			maxRequests: limit.maxRequests,
			windowMs: limit.windowMs
		});

		if (decision.status === 'limited') {
			return {
				success: false,
				error: {
					code: 'RATE_LIMITED',
					message: 'Live AI request limit reached for this demo window.',
					retryAfterSeconds: decision.retryAfterSeconds
				}
			};
		}

		return undefined;
	} catch {
		return quotaStoreUnavailable(
			'Live Story Studio is unavailable because the quota database could not be reached.'
		);
	}
}

function quotaStoreUnavailable(message: string): LiveRunQuotaFailure {
	return {
		success: false,
		error: {
			code: 'QUOTA_STORE_UNAVAILABLE',
			message
		}
	};
}
