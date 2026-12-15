// Created: 2026-12-15

import { randomUUID } from 'node:crypto';
import { consumeLiveRunQuota } from '#lib/application/consumeLiveRunQuota.js';
import { pinLiveContestBrief } from '#lib/application/pinLiveContestBrief.js';
import {
	resolveLiveRunAccess,
	type AccessCodeFailure
} from '#lib/application/resolveLiveRunAccess.js';
import {
	validateForgeRequest,
	type ForgeRequest
} from '#lib/core/contracts/contestForgeContract.js';
import type { IdentitySession } from '#lib/core/contracts/identityContract.js';
import type { OpenedAccessQuota } from '#lib/core/ports/accessQuotaPort.js';
import type { OpenedContestBriefStore } from '#lib/core/ports/contestBriefStorePort.js';
import {
	createInitialStoryRunSteps,
	hashStoryRunCookieToken,
	storyRunStatusFromSteps,
	toStoryStudioRun,
	type SavedStoryRun,
	type StoryRunFailureReason,
	type StoryRunSummary
} from '#lib/core/contracts/storyRunContract.js';
import type {
	StoryStudioResponse,
	StoryStudioRun
} from '#lib/core/contracts/storyStudioContract.js';
import {
	storyStudioRunPlan,
	type StoryStudioRunPlanStep
} from '#lib/core/domain/storyStudioRunPlan.js';
import type {
	OpenedStoryRun,
	StoryRunAccessQuery,
	StoryRunDeleteResult,
	StoryRunListResult,
	StoryRunPort,
	StoryRunStoreResult
} from '#lib/core/ports/storyRunPort.js';

type LiveRunFailure = Extract<StoryStudioResponse, { success: false }>;

const runFailureMessage: Record<StoryRunFailureReason, string> = {
	'store-not-configured': 'Live Story Studio is unavailable until the run database is configured.',
	'store-unreachable':
		'Live Story Studio is unavailable because the run database could not be reached.',
	'run-table-missing': 'Live Story Studio is unavailable because the run table is missing.'
};

export const storyRunCookieName = 'story_studio_run';
export const storyRunTokenCookieName = 'story_studio_run_token';
export const storyRunCookieMaxAgeSeconds = 60 * 60 * 24 * 400;

export function storyRunCookieOptions(protocol: string): {
	path: '/';
	httpOnly: true;
	sameSite: 'lax';
	secure: boolean;
	maxAge: number;
} {
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: protocol === 'https:',
		maxAge: storyRunCookieMaxAgeSeconds
	};
}

export interface StoryRunCredential {
	runId: string;
	token: string;
}

export const storyRunCookieLimit = 20;

export function parseStoryRunCredentials(
	runCookie: string | undefined,
	tokenCookie?: string
): StoryRunCredential[] {
	if (!runCookie?.trim()) return [];
	if (!runCookie.includes('.')) {
		if (!tokenCookie?.trim()) return [];
		return [{ runId: runCookie.trim(), token: tokenCookie.trim() }];
	}

	return runCookie.split(',').flatMap((entry) => {
		const trimmed = entry.trim();
		const dot = trimmed.indexOf('.');
		if (dot <= 0) return [];
		const runId = trimmed.slice(0, dot);
		const token = trimmed.slice(dot + 1);
		if (!runId || !token) return [];
		return [{ runId, token }];
	});
}

export function storyRunCredentialCookie(
	existing: string | undefined,
	tokenCookie: string | undefined,
	runId: string,
	token: string
): string {
	const credentials = parseStoryRunCredentials(existing, tokenCookie).filter(
		(credential) => credential.runId !== runId
	);
	credentials.push({ runId, token });
	return credentials
		.slice(-storyRunCookieLimit)
		.map((credential) => `${credential.runId}.${credential.token}`)
		.join(',');
}

export function storyRunCredentialCookieWithout(
	existing: string | undefined,
	tokenCookie: string | undefined,
	runId: string
): string {
	return parseStoryRunCredentials(existing, tokenCookie)
		.filter((credential) => credential.runId !== runId)
		.map((credential) => `${credential.runId}.${credential.token}`)
		.join(',');
}

export type StartStoryRunResult =
	| {
			ok: true;
			exposed: true;
			replayed: boolean;
			runId: string;
			cookieToken: string | undefined;
			run: SavedStoryRun;
			studio: StoryStudioRun;
	  }
	| {
			ok: true;
			exposed: false;
			replayed: true;
			runId: string;
			cookieToken: string;
	  }
	| { ok: false; failure: LiveRunFailure; submittedRequest: ForgeRequest };

export type StoryRunLibraryPresentation =
	| { status: 'unconfigured' }
	| { status: 'unavailable'; message: string }
	| { status: 'ready'; runs: StoryRunSummary[] };

export async function startStoryRun(input: {
	identity: IdentitySession;
	clientAddress: string | undefined;
	deniedAttemptKey: string;
	verifyAccessCode: (clientKey: string) => AccessCodeFailure | undefined;
	quota: OpenedAccessQuota;
	briefs: OpenedContestBriefStore;
	runs: OpenedStoryRun;
	request: ForgeRequest;
	modelId: string;
	provider: string;
	submissionKey: string | undefined;
	presentedToken?: string | null;
	plan?: readonly StoryStudioRunPlanStep[];
	now?: Date;
	createId?: () => string;
	createToken?: () => string;
	log?: (cause: unknown) => void;
}): Promise<StartStoryRunResult> {
	const submittedRequest = input.request;
	const access = resolveLiveRunAccess({
		identity: input.identity,
		clientAddress: input.clientAddress,
		deniedAttemptKey: input.deniedAttemptKey,
		verifyAccessCode: input.verifyAccessCode
	});

	if (!access.ok) return { ok: false, failure: access.failure, submittedRequest };

	const issues = validateForgeRequest(submittedRequest).filter(
		(issue) => issue.severity === 'error'
	);
	if (issues.length > 0 || !input.modelId.trim() || !input.provider.trim()) {
		return {
			ok: false,
			submittedRequest,
			failure: {
				success: false,
				error: {
					code: 'CONTRACT_INVALID',
					message: 'Live Story Studio request failed contract validation.',
					issues
				}
			}
		};
	}

	if (!('port' in input.runs)) {
		return {
			ok: false,
			submittedRequest,
			failure: writerRunFailure(input.runs.reason)
		};
	}

	const quotaFailure = await consumeLiveRunQuota({
		openPort: () => input.quota,
		clientKey: access.quotaKey,
		idempotencyKey: input.submissionKey,
		...(input.now ? { nowMs: input.now.getTime() } : {}),
		...(input.log ? { log: input.log } : {})
	});
	if (quotaFailure) return { ok: false, failure: quotaFailure, submittedRequest };

	const pinnedBrief = await pinLiveContestBrief({
		openPort: () => input.briefs,
		requestId: input.submissionKey,
		lane: submittedRequest.contestId,
		...(input.log ? { log: input.log } : {})
	});
	if (!pinnedBrief.ok) return { ok: false, failure: pinnedBrief.failure, submittedRequest };

	const now = input.now ?? new Date();
	const plan = input.plan ?? storyStudioRunPlan;
	const id = (input.createId ?? randomUUID)();
	const cookieToken = (input.createToken ?? randomUUID)();
	const ownerUserId = input.identity.status === 'signed-in' ? input.identity.userId : null;
	const steps = createInitialStoryRunSteps(submittedRequest, plan);
	const proposed: SavedStoryRun = {
		id,
		submissionKey: input.submissionKey?.trim() ?? '',
		ownerUserId,
		cookieTokenHash: hashStoryRunCookieToken(cookieToken),
		modelId: input.modelId,
		provider: input.provider,
		pinnedBriefVersionId: pinnedBrief.pin.versionId,
		brief: pinnedBrief.pin.brief,
		request: submittedRequest,
		status: storyRunStatusFromSteps(steps),
		createdAt: now.toISOString(),
		steps
	};

	try {
		const stored = await input.runs.port.start(proposed, {
			cookieToken,
			presentedToken: input.presentedToken ?? null
		});
		if (stored.status === 'unavailable') {
			if (stored.cause !== undefined) (input.log ?? logRunFailure)(stored.cause);
			return { ok: false, submittedRequest, failure: writerRunFailure(stored.reason) };
		}
		if (stored.status === 'credential') {
			return {
				ok: true,
				exposed: false,
				replayed: true,
				runId: stored.runId,
				cookieToken: stored.cookieToken
			};
		}

		return {
			ok: true,
			exposed: true,
			replayed: stored.run.id !== proposed.id,
			runId: stored.run.id,
			run: stored.run,
			studio: toStoryStudioRun(stored.run, now),
			cookieToken
		};
	} catch (cause) {
		(input.log ?? logRunFailure)(cause);
		return { ok: false, submittedRequest, failure: writerRunFailure('store-unreachable') };
	}
}

export async function readSavedStoryRun(
	port: StoryRunPort,
	query: StoryRunAccessQuery
): Promise<StoryRunStoreResult> {
	return port.read(query);
}

export function storyRunDeleteOutcome(
	result: StoryRunDeleteResult
): { ok: true } | { ok: false; httpStatus: number; failure: LiveRunFailure } {
	if (result.status === 'deleted') return { ok: true };
	if (result.status === 'unavailable') {
		return { ok: false, httpStatus: 503, failure: writerRunFailure(result.reason) };
	}
	return {
		ok: false,
		httpStatus: 404,
		failure: {
			success: false,
			error: { code: 'CONTEST_NOT_FOUND', message: 'That saved run could not be found.' }
		}
	};
}

export async function deleteSavedStoryRun(
	port: StoryRunPort,
	query: StoryRunAccessQuery
): Promise<StoryRunDeleteResult> {
	return port.delete(query);
}

export async function listOwnedStoryRuns(
	opened: OpenedStoryRun,
	userId: string | null
): Promise<StoryRunListResult> {
	if (!('port' in opened)) return opened;
	return opened.port.list({ userId });
}

export function presentStoryRunLibrary(
	opened: OpenedStoryRun,
	listed?: StoryRunListResult
): StoryRunLibraryPresentation {
	if (!('port' in opened)) {
		if (opened.reason === 'store-not-configured') return { status: 'unconfigured' };
		return { status: 'unavailable', message: runFailureMessage[opened.reason] };
	}

	if (!listed || listed.status === 'unavailable') {
		const reason = listed?.status === 'unavailable' ? listed.reason : 'store-unreachable';
		return { status: 'unavailable', message: runFailureMessage[reason] };
	}

	return { status: 'ready', runs: listed.runs };
}

export function writerRunFailure(reason: StoryRunFailureReason): LiveRunFailure {
	return {
		success: false,
		error: {
			code: 'RUN_STORE_UNAVAILABLE',
			message: runFailureMessage[reason]
		}
	};
}

function logRunFailure(cause: unknown): void {
	const message = cause instanceof Error ? cause.message : 'Unknown run store failure';
	console.error('Live story run failed.', {
		name: cause instanceof Error ? cause.name : 'Unknown',
		message: message.replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[redacted-url]')
	});
}
