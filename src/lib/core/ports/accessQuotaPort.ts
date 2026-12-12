// Created: 2026-12-12

import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';

export interface AccessQuotaPort {
	consume(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision>;
}

export type OpenedAccessQuota =
	| { port: AccessQuotaPort }
	| Extract<AccessQuotaDecision, { status: 'unavailable' }>;

export function openedAccessQuotaPort(opened: OpenedAccessQuota): AccessQuotaPort | undefined {
	return 'port' in opened ? opened.port : undefined;
}
