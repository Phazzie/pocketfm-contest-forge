// Created: 2026-12-12

import type { LiveColdOpenResponse } from '#lib/core/contracts/contestForgeContract.js';
import {
	identityMessages,
	parseIdentityUserId,
	type IdentitySession
} from '#lib/core/contracts/identityContract.js';
import type { StoryStudioResponse } from '#lib/core/contracts/storyStudioContract.js';

type LiveRunFailure = Extract<StoryStudioResponse, { success: false }>;

export type AccessCodeFailure = Extract<LiveColdOpenResponse, { success: false }>;

export type LiveRunAccessDecision =
	| { ok: true; quotaKey: string | undefined }
	| { ok: false; failure: LiveRunFailure };

export function resolveLiveRunAccess(input: {
	identity: IdentitySession;
	clientAddress: string | undefined;
	deniedAttemptKey: string;
	verifyAccessCode: (clientKey: string) => AccessCodeFailure | undefined;
}): LiveRunAccessDecision {
	switch (input.identity.status) {
		case 'unconfigured':
			return resolveAccessCode(input);
		case 'signed-in':
			return resolveSignedIn(input.identity.userId);
		case 'signed-out':
			return blocked('SIGN_IN_REQUIRED', identityMessages.signInRequired);
		case 'misconfigured':
			return blocked('LOGIN_MISCONFIGURED', identityMessages.loginMisconfigured);
		case 'unavailable':
			return blocked('AUTH_UNAVAILABLE', identityMessages.authUnavailable);
	}
}

function resolveAccessCode(input: {
	clientAddress: string | undefined;
	deniedAttemptKey: string;
	verifyAccessCode: (clientKey: string) => AccessCodeFailure | undefined;
}): LiveRunAccessDecision {
	const failure = input.verifyAccessCode(input.deniedAttemptKey);
	if (failure) return { ok: false, failure: studioFailureFromAccess(failure) };

	const quotaKey = input.clientAddress?.trim();
	return { ok: true, quotaKey: quotaKey ? quotaKey : undefined };
}

function resolveSignedIn(userId: string): LiveRunAccessDecision {
	const quotaKey = parseIdentityUserId(userId);
	if (!quotaKey) return blocked('AUTH_UNAVAILABLE', identityMessages.authUnavailable);
	return { ok: true, quotaKey };
}

function studioFailureFromAccess(failure: AccessCodeFailure): LiveRunFailure {
	return {
		success: false,
		error: {
			code: failure.error.code,
			message: failure.error.message,
			...(failure.error.issues === undefined ? {} : { issues: failure.error.issues }),
			...(failure.error.retryAfterSeconds === undefined
				? {}
				: { retryAfterSeconds: failure.error.retryAfterSeconds })
		}
	};
}

function blocked(
	code: 'SIGN_IN_REQUIRED' | 'LOGIN_MISCONFIGURED' | 'AUTH_UNAVAILABLE',
	message: string
): LiveRunAccessDecision {
	return {
		ok: false,
		failure: {
			success: false,
			error: { code, message }
		}
	};
}
