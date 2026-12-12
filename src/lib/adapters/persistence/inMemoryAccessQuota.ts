// Created: 2026-12-12

import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';
import type { AccessQuotaPort } from '#lib/core/ports/accessQuotaPort.js';
import { consumeQuotaBucket, type QuotaBucket } from '#lib/core/domain/accessQuotaWindow.js';

export class InMemoryAccessQuota implements AccessQuotaPort {
	private readonly buckets = new Map<string, QuotaBucket>();

	async consume(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision> {
		const outcome = consumeQuotaBucket(this.buckets.get(request.clientKey), request);
		this.buckets.set(request.clientKey, outcome.bucket);
		return outcome.decision;
	}

	bucketCount(): number {
		return this.buckets.size;
	}
}
