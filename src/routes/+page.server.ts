// Created: 2026-05-26 01:35

import {
	ANTHROPIC_API_KEY,
	DATABASE_URL,
	STORY_AI_ACCESS_CODE,
	STORY_AI_REASONING_EFFORT,
	XAI_API_KEY
} from '$app/env/private';
import { randomUUID } from 'node:crypto';
import { fail, redirect, type Actions } from '@sveltejs/kit';
import { authActionHttpStatus } from '#lib/core/contracts/identityContract.js';
import type { IdentityPort } from '#lib/core/ports/identityPort.js';
import { consumeLiveRunQuota } from '#lib/application/consumeLiveRunQuota.js';
import { resolveLiveRunAccess } from '#lib/application/resolveLiveRunAccess.js';
import { createInitialStoryStudioRun } from '#lib/application/createInitialStoryStudioRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { RunLiveStoryStudio } from '#lib/application/runLiveStoryStudio.js';
import { createStoryModuleProviderFromEnv } from '#lib/adapters/ai/storyModuleProviderFactory.js';
import { postgresAccessQuotaFromEnv } from '#lib/adapters/persistence/postgresAccessQuota.js';
import { InMemoryContestResearchRepository } from '#lib/adapters/research/inMemoryContestResearchRepository.js';
import type { ForgeRequest, RiskTolerance } from '#lib/core/contracts/contestForgeContract.js';
import {
	isContestGenre,
	isMechanismId,
	validateForgeRequest
} from '#lib/core/contracts/contestForgeContract.js';
import type { StoryStudioResponse } from '#lib/core/contracts/storyStudioContract.js';
import {
	defaultLiveModelId,
	findLiveModelChoice,
	liveModelChoices
} from '#lib/core/domain/liveModelCatalog.js';
import { mechanismCatalog } from '#lib/core/domain/mechanisms.js';
import { verifyLiveAiAccessCode } from '#lib/server/liveAiAccess.js';
import { defaultStoryModuleRegistry } from '#lib/story-modules/registry.js';

const LIVE_STORY_STUDIO_PROVIDER_TIMEOUT_MS = 55_000;
const LIVE_STORY_STUDIO_EXECUTOR_TIMEOUT_MS = 56_000;
const LIVE_STORY_STUDIO_MAX_RUN_DURATION_MS = 285_000;
const LIVE_STORY_STUDIO_MIN_REMAINING_MS = 70_000;

export async function load({ locals }: { locals: App.Locals }) {
	const identity = await locals.identity.currentIdentity();
	const research = new InMemoryContestResearchRepository();
	const brief = research.findById(defaultForgeRequest.contestId);
	const initialStudioRuns = Object.fromEntries(
		research.list().map((candidate) => [candidate.id, createInitialStoryStudioRun(candidate)])
	);

	if (!brief) {
		throw new Error(`Default contest brief missing: ${defaultForgeRequest.contestId}.`);
	}

	return {
		initialStudioRun: createInitialStoryStudioRun(brief),
		initialStudioRuns,
		defaultRequest: defaultForgeRequest,
		briefs: research.list(),
		mechanisms: mechanismCatalog,
		liveModels: liveModelChoices,
		quotaSubmissionId: randomUUID(),
		identity
	};
}

export const actions: Actions = {
	runLiveStudio: async ({ request, getClientAddress, locals }) => {
		const formData = await request.formData();
		const submittedRequest = parseForgeRequest(formData);
		const clientAddress = readClientAddress(getClientAddress);
		const access = resolveLiveRunAccess({
			identity: await locals.identity.currentIdentity(),
			clientAddress,
			deniedAttemptKey: clientAddress ?? `unaddressed-${randomUUID()}`,
			verifyAccessCode(clientKey) {
				return verifyLiveAiAccessCode({
					configuredAccessCode: STORY_AI_ACCESS_CODE,
					submittedAccessCode: stringValue(formData, 'accessCode'),
					clientKey
				});
			}
		});

		if (!access.ok) {
			return fail(
				statusForStoryStudioFailure(access.failure),
				liveActionData(submittedRequest, access.failure)
			);
		}

		const research = new InMemoryContestResearchRepository();
		const requestFailure = validateLiveStudioRequest(submittedRequest, research);

		if (requestFailure) {
			return fail(
				statusForStoryStudioFailure(requestFailure),
				liveActionData(submittedRequest, requestFailure)
			);
		}

		const modelChoice = findLiveModelChoice(
			stringValue(formData, 'storyAiModel', defaultLiveModelId)
		);

		if (!modelChoice) {
			const storyStudio = {
				success: false as const,
				error: {
					code: 'CONTRACT_INVALID' as const,
					message: 'Choose a supported live model.',
					issues: [
						{
							field: 'storyAiModel',
							message: 'That model is not available.',
							severity: 'error' as const
						}
					]
				}
			};

			return fail(400, liveActionData(submittedRequest, storyStudio));
		}

		const quotaFailure = await consumeLiveRunQuota({
			openPort: () => postgresAccessQuotaFromEnv(DATABASE_URL),
			clientKey: access.quotaKey,
			idempotencyKey: stringValue(formData, 'quotaSubmissionId')
		});

		if (quotaFailure) {
			return fail(
				statusForStoryStudioFailure(quotaFailure),
				liveActionData(submittedRequest, quotaFailure)
			);
		}

		const provider = createStoryModuleProviderFromEnv(
			{
				ANTHROPIC_API_KEY,
				STORY_AI_MODEL: modelChoice.id,
				STORY_AI_PROVIDER: modelChoice.provider,
				STORY_AI_REASONING_EFFORT,
				XAI_API_KEY
			},
			{
				timeoutMs: LIVE_STORY_STUDIO_PROVIDER_TIMEOUT_MS
			}
		);
		const storyStudio = await new RunLiveStoryStudio(
			research,
			provider,
			defaultStoryModuleRegistry,
			{
				maxRunDurationMs: LIVE_STORY_STUDIO_MAX_RUN_DURATION_MS,
				minimumRemainingMsBeforeProviderCall: LIVE_STORY_STUDIO_MIN_REMAINING_MS,
				executorConfig: {
					providerTimeoutMs: LIVE_STORY_STUDIO_EXECUTOR_TIMEOUT_MS
				}
			}
		).run(submittedRequest);

		if (!storyStudio.success) {
			return fail(
				statusForStoryStudioFailure(storyStudio),
				liveActionData(submittedRequest, storyStudio)
			);
		}

		return liveActionData(submittedRequest, storyStudio);
	},
	signIn: async ({ request, locals }) => authenticate(locals.identity, request, 'sign-in'),
	signUp: async ({ request, locals }) => authenticate(locals.identity, request, 'sign-up'),
	signOut: async ({ locals }) => {
		const result = await locals.identity.signOut();

		if (!result.success) {
			return fail(authActionHttpStatus(result.error.code), {
				authMessage: result.error.message,
				authEmail: ''
			});
		}

		redirect(303, '/');
	}
};

function validateLiveStudioRequest(
	request: ForgeRequest,
	research: InMemoryContestResearchRepository
): Extract<StoryStudioResponse, { success: false }> | undefined {
	const issues = validateForgeRequest(request);
	const errors = issues.filter((issue) => issue.severity === 'error');

	if (errors.length > 0) {
		return {
			success: false,
			error: {
				code: 'CONTRACT_INVALID',
				message: 'Live Story Studio request failed contract validation.',
				issues
			}
		};
	}

	if (!research.findById(request.contestId)) {
		return {
			success: false,
			error: {
				code: 'CONTEST_NOT_FOUND',
				message: `No contest brief found for ${request.contestId}.`
			}
		};
	}

	return undefined;
}

function parseForgeRequest(formData: FormData): ForgeRequest {
	const contestIdValue = stringValue(formData, 'contestId');
	const contestId = isContestGenre(contestIdValue) ? contestIdValue : defaultForgeRequest.contestId;
	const selectedMechanisms = formData
		.getAll('selectedMechanisms')
		.map((value) => String(value))
		.filter(isMechanismId);

	return {
		...defaultForgeRequest,
		contestId,
		riskTolerance: riskToleranceValue(formData, 'riskTolerance'),
		selectedMechanisms,
		seed: {
			...defaultForgeRequest.seed,
			workingTitle: stringValue(formData, 'workingTitle', defaultForgeRequest.seed.workingTitle),
			protagonistName: stringValue(
				formData,
				'protagonistName',
				defaultForgeRequest.seed.protagonistName
			),
			logline: stringValue(formData, 'logline', defaultForgeRequest.seed.logline),
			genre: contestId,
			emotionalPromise: stringValue(
				formData,
				'emotionalPromise',
				defaultForgeRequest.seed.emotionalPromise
			),
			tabooLever: stringValue(formData, 'tabooLever', defaultForgeRequest.seed.tabooLever),
			episodeCountTarget: numberValue(
				formData,
				'episodeCountTarget',
				defaultForgeRequest.seed.episodeCountTarget
			),
			minutesPerEpisode: numberValue(
				formData,
				'minutesPerEpisode',
				defaultForgeRequest.seed.minutesPerEpisode
			)
		}
	};
}

function statusForStoryStudioFailure(response: Extract<StoryStudioResponse, { success: false }>) {
	switch (response.error.code) {
		case 'ACCESS_DENIED':
			return 403;
		case 'ACCESS_NOT_CONFIGURED':
			return 503;
		case 'SIGN_IN_REQUIRED':
			return 401;
		case 'AUTH_UNAVAILABLE':
			return 503;
		case 'LOGIN_MISCONFIGURED':
			return 503;
		case 'QUOTA_STORE_UNAVAILABLE':
			return 503;
		case 'RATE_LIMITED':
			return 429;
		case 'CONTEST_NOT_FOUND':
			return 404;
		case 'CONTRACT_INVALID':
			return 400;
		case 'PROVIDER_UNAVAILABLE':
			return 503;
		case 'STUDIO_RUN_FAILED':
			return 500;
	}
}

function stringValue(formData: FormData, name: string, fallback = ''): string {
	const value = formData.get(name);
	return typeof value === 'string' ? value : fallback;
}

function numberValue(formData: FormData, name: string, fallback: number): number {
	const parsed = Number(stringValue(formData, name));
	return Number.isFinite(parsed) ? parsed : fallback;
}

function riskToleranceValue(formData: FormData, name: string): RiskTolerance {
	const parsed = Math.round(numberValue(formData, name, defaultForgeRequest.riskTolerance));

	if (parsed === 1 || parsed === 2 || parsed === 3 || parsed === 4 || parsed === 5) {
		return parsed;
	}

	return defaultForgeRequest.riskTolerance;
}

async function authenticate(identity: IdentityPort, request: Request, mode: 'sign-in' | 'sign-up') {
	const formData = await request.formData();
	const email = stringValue(formData, 'email');
	const password = stringValue(formData, 'password');
	const result =
		mode === 'sign-in'
			? await identity.signIn({ email, password })
			: await identity.signUp({ email, password });

	if (!result.success) {
		return fail(authActionHttpStatus(result.error.code), {
			authMessage: result.error.message,
			authEmail: email.trim()
		});
	}

	redirect(303, '/');
}

function readClientAddress(getClientAddress: () => string): string | undefined {
	try {
		const address = getClientAddress().trim();
		return address.length > 0 ? address : undefined;
	} catch {
		return undefined;
	}
}

function liveActionData(
	submittedRequest: ForgeRequest,
	storyStudio: StoryStudioResponse
): {
	submittedRequest: ForgeRequest;
	storyStudio: StoryStudioResponse;
	nextQuotaSubmissionId: string;
} {
	return {
		submittedRequest,
		storyStudio,
		nextQuotaSubmissionId: randomUUID()
	};
}
