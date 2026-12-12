// Created: 2026-12-12

import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';
import type { AccessQuotaPort } from '#lib/core/ports/accessQuotaPort.js';
import { consumeQuotaBucket, type QuotaBucket } from '#lib/core/domain/accessQuotaWindow.js';

interface StoredSubmission {
	clientKey: string;
	windowStartedAtMs: number;
	windowMs: number;
	decision: Exclude<AccessQuotaDecision, { status: 'unavailable' }>;
}

export class InMemoryAccessQuota implements AccessQuotaPort {
	private readonly buckets = new Map<string, QuotaBucket>();
	private readonly submissions = new Map<string, StoredSubmission>();

	async consume(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision> {
		this.deleteExpired(request.nowMs);

		const prior = this.submissions.get(request.idempotencyKey);
		if (
			prior &&
			prior.clientKey === request.clientKey &&
			request.nowMs >= prior.windowStartedAtMs &&
			request.nowMs - prior.windowStartedAtMs < prior.windowMs
		) {
			return prior.decision;
		}

		if (prior && prior.clientKey !== request.clientKey) {
			return { status: 'unavailable', reason: 'store-unreachable' };
		}

		const outcome = consumeQuotaBucket(this.buckets.get(request.clientKey), request);
		if (outcome.decision.status === 'unavailable') return outcome.decision;

		this.buckets.set(request.clientKey, outcome.bucket);
		this.submissions.set(request.idempotencyKey, {
			clientKey: request.clientKey,
			windowStartedAtMs: outcome.bucket.windowStartedAtMs,
			windowMs: outcome.bucket.windowMs,
			decision: outcome.decision
		});
		return outcome.decision;
	}

	bucketCount(): number {
		return this.buckets.size;
	}

	private deleteExpired(nowMs: number): void {
		for (const [clientKey, bucket] of this.buckets) {
			if (bucket.windowStartedAtMs > nowMs || nowMs - bucket.windowStartedAtMs >= bucket.windowMs) {
				this.buckets.delete(clientKey);
			}
		}

		for (const [idempotencyKey, submission] of this.submissions) {
			if (
				submission.windowStartedAtMs > nowMs ||
				nowMs - submission.windowStartedAtMs >= submission.windowMs
			) {
				this.submissions.delete(idempotencyKey);
			}
		}
	}
}
