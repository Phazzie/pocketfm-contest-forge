// Created: 2026-12-13

import type { ContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import type {
	ContestBriefPin,
	ContestBriefStoreFailureReason
} from '#lib/core/contracts/contestBriefStoreContract.js';
import type { StoryStudioResponse } from '#lib/core/contracts/storyStudioContract.js';
import type { OpenedContestBriefStore } from '#lib/core/ports/contestBriefStorePort.js';

type LiveBriefFailure = Extract<StoryStudioResponse, { success: false }>;

const briefFailureMessage: Record<ContestBriefStoreFailureReason, string> = {
	'store-not-configured':
		'Live Story Studio is unavailable until the contest brief database is configured.',
	'store-unreachable':
		'Live Story Studio is unavailable because the contest brief database could not be reached.'
};

export async function pinLiveContestBrief(options: {
	openPort: () => OpenedContestBriefStore;
	requestId: string | undefined;
	lane: ContestGenre;
	log?: (cause: unknown) => void;
}): Promise<{ ok: true; pin: ContestBriefPin } | { ok: false; failure: LiveBriefFailure }> {
	const requestId = options.requestId?.trim();
	const log = options.log ?? logBriefFailure;
	if (!requestId) return { ok: false, failure: writerBriefFailure('store-unreachable') };

	try {
		const opened = options.openPort();
		if (!('port' in opened)) {
			if (opened.cause !== undefined) log(opened.cause);
			return { ok: false, failure: writerBriefFailure(opened.reason) };
		}

		const decision = await opened.port.pinCurrent({ requestId, lane: options.lane });
		if (decision.status === 'unavailable') {
			if (decision.cause !== undefined) log(decision.cause);
			return { ok: false, failure: writerBriefFailure(decision.reason) };
		}
		if (decision.status === 'missing') {
			return {
				ok: false,
				failure: {
					success: false,
					error: {
						code: 'CONTEST_NOT_FOUND',
						message: `No current contest brief is stored for ${options.lane}.`
					}
				}
			};
		}

		return { ok: true, pin: decision.pin };
	} catch (cause) {
		log(cause);
		return { ok: false, failure: writerBriefFailure('store-unreachable') };
	}
}

export function briefFailureLog(cause: unknown): { name: string; code?: string; message: string } {
	const record = isRecord(cause) ? cause : undefined;
	const message = cause instanceof Error ? cause.message : 'Unknown contest brief failure';
	const code = typeof record?.code === 'string' ? record.code : undefined;

	return {
		name: cause instanceof Error ? cause.name : 'Unknown',
		...(code === undefined ? {} : { code }),
		message: message.replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[redacted-url]')
	};
}

function logBriefFailure(cause: unknown): void {
	console.error('Live contest brief pin failed.', briefFailureLog(cause));
}

function writerBriefFailure(reason: ContestBriefStoreFailureReason): LiveBriefFailure {
	return {
		success: false,
		error: {
			code: 'BRIEF_STORE_UNAVAILABLE',
			message: briefFailureMessage[reason]
		}
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
