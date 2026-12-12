// Created: 2026-12-12

import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';

export interface AccessQuotaPort {
	consume(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision>;
}
