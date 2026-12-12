// Created: 2026-12-12

import {
	defaultLiveRunQuota,
	type AccessQuotaFailureReason,
	type AccessQuotaLimit
} from '#lib/core/contracts/accessQuotaContract.js';
import type { StoryStudioResponse } from '#lib/core/contracts/storyStudioContract.js';
import { openedAccessQuotaPort, type OpenedAccessQuota } from '#lib/core/ports/accessQuotaPort.js';

type LiveRunQuotaFailure = Extract<StoryStudioResponse, { success: false }>;

const sharedUnknownClientKey = 'unknown-client';

const quotaFailureMessage: Record<AccessQuotaFailureReason, string> = {
	'store-not-configured':
		'Live Story Studio is unavailable until the quota database is configured.',
	'store-unreachable':
		'Live Story Studio is unavailable because the quota database could not be reached.',
	'client-address-unknown':
		'Live Story Studio is unavailable because the client address could not be determined.'
};

export async function consumeLiveRunQuota(options: {
	openPort: () => OpenedAccessQuota;
	clientKey: string | undefined;
	idempotencyKey: string | undefined;
	nowMs?: number;
	limit?: AccessQuotaLimit;
	log?: (cause: unknown) => void;
}): Promise<LiveRunQuotaFailure | undefined> {
	const clientKey = options.clientKey?.trim();
	if (!clientKey || clientKey === sharedUnknownClientKey) {
		return writerQuotaFailure('client-address-unknown');
	}

	const idempotencyKey = options.idempotencyKey?.trim();
	if (!idempotencyKey) {
		return writerQuotaFailure('store-unreachable');
	}

	const limit = options.limit ?? defaultLiveRunQuota;
	const nowMs = options.nowMs ?? Date.now();
	const log = options.log ?? logQuotaFailure;

	try {
		const opened = options.openPort();
		if (!('port' in opened)) {
			if (opened.cause !== undefined) log(opened.cause);
			return writerQuotaFailure(opened.reason);
		}
		const port = openedAccessQuotaPort(opened);
		if (!port) return writerQuotaFailure('store-unreachable');

		const decision = await port.consume({
			clientKey,
			idempotencyKey,
			nowMs,
			maxRequests: limit.maxRequests,
			windowMs: limit.windowMs
		});

		if (decision.status === 'unavailable') {
			if (decision.cause !== undefined) log(decision.cause);
			return writerQuotaFailure(decision.reason);
		}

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
	} catch (cause) {
		log(cause);
		return writerQuotaFailure('store-unreachable');
	}
}

export function quotaFailureLog(cause: unknown): { name: string; code?: string; message: string } {
	const record = isRecord(cause) ? cause : undefined;
	const message = cause instanceof Error ? cause.message : 'Unknown quota failure';
	const code = typeof record?.code === 'string' ? record.code : undefined;

	return {
		name: cause instanceof Error ? cause.name : 'Unknown',
		...(code === undefined ? {} : { code }),
		message: message.replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[redacted-url]')
	};
}

function logQuotaFailure(cause: unknown): void {
	console.error('Live run quota failed.', quotaFailureLog(cause));
}

function writerQuotaFailure(reason: AccessQuotaFailureReason): LiveRunQuotaFailure {
	return {
		success: false,
		error: {
			code: 'QUOTA_STORE_UNAVAILABLE',
			message: quotaFailureMessage[reason]
		}
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
