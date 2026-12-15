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
import { resolveLiveRunAccess } from '#lib/application/resolveLiveRunAccess.js';
import { advanceStoryRun } from '#lib/application/advanceStoryRun.js';
import {
	deleteSavedStoryRun,
	listOwnedStoryRuns,
	presentStoryRunLibrary,
	parseStoryRunCredentials,
	readSavedStoryRun,
	startStoryRun,
	storyRunCookieName,
	storyRunCookieOptions,
	storyRunCredentialCookie,
	storyRunCredentialCookieWithout,
	storyRunDeleteOutcome,
	storyRunTokenCookieName,
	writerRunFailure
} from '#lib/application/startStoryRun.js';
import {
	readStudioDraft,
	rememberStudioDraft,
	takeStudioDraft,
	type StudioDraftCookies
} from '#lib/application/studioDraft.js';
import { createInitialStoryStudioRun } from '#lib/application/createInitialStoryStudioRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { RunLiveStoryStudio } from '#lib/application/runLiveStoryStudio.js';
import { createStoryModuleProviderFromEnv } from '#lib/adapters/ai/storyModuleProviderFactory.js';
import { postgresAccessQuotaFromEnv } from '#lib/adapters/persistence/postgresAccessQuota.js';
import { postgresContestBriefStoreFromEnv } from '#lib/adapters/persistence/postgresContestBriefStore.js';
import { postgresStoryRunFromEnv } from '#lib/adapters/persistence/postgresStoryRun.js';
import { InMemoryContestResearchRepository } from '#lib/adapters/research/inMemoryContestResearchRepository.js';
import {
	storyRunHasReadyStep,
	toStoryRunSummary,
	toStoryStudioRun
} from '#lib/core/contracts/storyRunContract.js';
import { storyStudioRunPlan } from '#lib/core/domain/storyStudioRunPlan.js';
import type { ForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
import { validateForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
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

export async function load({
	locals,
	cookies,
	url
}: {
	locals: App.Locals;
	cookies: StudioDraftCookies;
	url?: URL;
}) {
	const identity = await locals.identity.currentIdentity();
	const studioDraft = takeStudioDraft(cookies);
	const research = new InMemoryContestResearchRepository();
	const brief = research.findById(defaultForgeRequest.contestId);
	const initialStudioRuns = Object.fromEntries(
		research.list().map((candidate) => [candidate.id, createInitialStoryStudioRun(candidate)])
	);

	if (!brief) {
		throw new Error(`Default contest brief missing: ${defaultForgeRequest.contestId}.`);
	}

	const userId = identity.status === 'signed-in' ? identity.userId : null;
	const openedRuns = postgresStoryRunFromEnv(DATABASE_URL);
	const listed = await listOwnedStoryRuns(openedRuns, userId);
	const library = presentStoryRunLibrary(openedRuns, 'port' in openedRuns ? listed : undefined);
	const savedRun = await savedRunForPage({
		opened: openedRuns,
		userId,
		cookies,
		requestedRunId: url?.searchParams.get('run')?.trim()
	});
	const anonymousLibrary = await anonymousSavedRuns(openedRuns, cookies, userId);

	return {
		initialStudioRun: createInitialStoryStudioRun(brief),
		initialStudioRuns,
		defaultRequest: defaultForgeRequest,
		briefs: research.list(),
		mechanisms: mechanismCatalog,
		liveModels: liveModelChoices,
		quotaSubmissionId: randomUUID(),
		identity,
		studioDraft,
		currentRun: savedRun?.studio ?? null,
		currentRunId: savedRun?.runId ?? null,
		currentRunRequest: savedRun?.request ?? null,
		currentRunModel: savedRun?.modelId ?? null,
		savedRuns:
			anonymousLibrary?.status === 'ready'
				? anonymousLibrary.runs
				: library.status === 'ready'
					? library.runs
					: [],
		libraryStatus: anonymousLibrary?.status === 'unavailable' ? 'unavailable' : library.status,
		libraryMessage:
			anonymousLibrary?.status === 'unavailable'
				? anonymousLibrary.message
				: library.status === 'unavailable'
					? library.message
					: '',
		canContinue: savedRun?.canContinue ?? false,
		canDelete: savedRun?.canDelete ?? false
	};
}

export const actions: Actions = {
	runLiveStudio: async ({ request, getClientAddress, locals, cookies, url }) => {
		const formData = await request.formData();
		const submittedRequest = parseForgeRequest(formData);
		const clientAddress = readClientAddress(getClientAddress);
		const identity = await locals.identity.currentIdentity();
		const access = resolveLiveRunAccess({
			identity,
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

		const started = await startStoryRun({
			identity,
			clientAddress,
			deniedAttemptKey: clientAddress ?? `unaddressed-${randomUUID()}`,
			verifyAccessCode(clientKey) {
				return verifyLiveAiAccessCode({
					configuredAccessCode: STORY_AI_ACCESS_CODE,
					submittedAccessCode: stringValue(formData, 'accessCode'),
					clientKey
				});
			},
			quota: postgresAccessQuotaFromEnv(DATABASE_URL),
			briefs: postgresContestBriefStoreFromEnv(DATABASE_URL),
			runs: postgresStoryRunFromEnv(DATABASE_URL),
			request: submittedRequest,
			modelId: modelChoice.id,
			provider: modelChoice.provider,
			submissionKey: stringValue(formData, 'quotaSubmissionId')
		});

		if (!started.ok) {
			return fail(
				statusForStoryStudioFailure(started.failure),
				liveActionData(submittedRequest, started.failure)
			);
		}

		if (started.cookieToken) {
			rememberStoryRunCookie(cookies, url.protocol, started.runId, started.cookieToken);
		}
		if (!started.exposed) {
			return {
				submittedRequest,
				runId: started.runId,
				canContinue: false,
				canDelete: false,
				chainAdvance: false,
				advanceTicket: ''
			};
		}
		const canContinue = storyRunHasReadyStep(started.run, storyStudioRunPlan);
		return liveActionData(
			submittedRequest,
			{ success: true, data: started.studio },
			{
				canContinue,
				canDelete: true,
				chainAdvance: canContinue,
				advanceTicket: randomUUID(),
				runId: started.runId,
				savedModel: started.run.modelId
			}
		);
	},
	advanceStoryRun: async ({ request, cookies, locals }) => {
		const formData = await request.formData();
		const runId = stringValue(formData, 'runId');
		const identity = await locals.identity.currentIdentity();
		const userId = identity.status === 'signed-in' ? identity.userId : null;
		const presentedToken = tokenForDisplayedRun(cookies, runId);
		const opened = postgresStoryRunFromEnv(DATABASE_URL);
		if (!('port' in opened)) {
			return fail(503, {
				storyStudio: writerRunFailure(opened.reason),
				canContinue: false,
				canDelete: false,
				chainAdvance: false,
				advanceTicket: ''
			});
		}

		if (!runId) {
			return fail(404, {
				storyStudio: {
					success: false as const,
					error: {
						code: 'CONTEST_NOT_FOUND' as const,
						message: 'That saved run could not be found.'
					}
				},
				canContinue: false,
				canDelete: false,
				chainAdvance: false,
				advanceTicket: ''
			});
		}

		const current = await readSavedStoryRun(opened.port, { runId, userId, presentedToken });
		if (current.status !== 'stored') {
			return fail(current.status === 'unavailable' ? 503 : 404, {
				storyStudio:
					current.status === 'unavailable'
						? writerRunFailure(current.reason)
						: {
								success: false as const,
								error: {
									code: 'CONTEST_NOT_FOUND' as const,
									message: 'That saved run could not be found.'
								}
							},
				canContinue: false,
				canDelete: false,
				chainAdvance: false,
				advanceTicket: ''
			});
		}

		const modelChoice = findLiveModelChoice(current.run.modelId);
		if (!modelChoice) {
			return fail(400, {
				submittedRequest: current.run.request,
				storyStudio: {
					success: false as const,
					error: {
						code: 'CONTRACT_INVALID' as const,
						message: 'Choose a supported live model.'
					}
				},
				canContinue: false,
				canDelete: true,
				chainAdvance: false,
				advanceTicket: ''
			});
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
		const studio = new RunLiveStoryStudio(
			new InMemoryContestResearchRepository(),
			provider,
			defaultStoryModuleRegistry,
			{
				maxRunDurationMs: LIVE_STORY_STUDIO_MAX_RUN_DURATION_MS,
				minimumRemainingMsBeforeProviderCall: LIVE_STORY_STUDIO_MIN_REMAINING_MS,
				executorConfig: {
					providerTimeoutMs: LIVE_STORY_STUDIO_EXECUTOR_TIMEOUT_MS
				}
			}
		);
		const advanced = await advanceStoryRun({
			runs: opened.port,
			runId,
			userId,
			presentedToken,
			budget: {
				maxRunDurationMs: LIVE_STORY_STUDIO_MAX_RUN_DURATION_MS,
				minimumRemainingMs: LIVE_STORY_STUDIO_MIN_REMAINING_MS
			},
			runStep: ({ run, stepId, budgetStartedAtMs }) =>
				studio.runSavedStep({
					artifactId: stepId,
					request: run.request,
					brief: run.brief,
					artifacts: run.steps.map((step) => step.artifact),
					budgetStartedAtMs
				})
		});

		if (!advanced.ok) {
			const saved = advanced.run ?? current.run;
			return fail(statusForStoryStudioFailure(advanced.failure), {
				submittedRequest: saved.request,
				storyStudio: advanced.failure,
				savedRun: toStoryStudioRun(saved),
				runId: saved.id,
				savedModel: saved.modelId,
				canContinue: storyRunHasReadyStep(saved, storyStudioRunPlan),
				canDelete: true,
				chainAdvance: false,
				advanceTicket: ''
			});
		}

		return {
			submittedRequest: advanced.run.request,
			storyStudio: { success: true as const, data: advanced.studio },
			nextQuotaSubmissionId: randomUUID(),
			savedRun: advanced.studio,
			runId: advanced.run.id,
			savedModel: advanced.run.modelId,
			canContinue: advanced.canContinue,
			canDelete: true,
			chainAdvance: advanced.chain,
			advanceTicket: advanced.chain ? randomUUID() : ''
		};
	},
	deleteStoryRun: async ({ request, cookies, locals, url }) => {
		const formData = await request.formData();
		const runId = stringValue(formData, 'runId');
		const identity = await locals.identity.currentIdentity();
		const userId = identity.status === 'signed-in' ? identity.userId : null;
		const opened = postgresStoryRunFromEnv(DATABASE_URL);
		if (!runId) {
			return fail(404, {
				storyStudio: {
					success: false as const,
					error: {
						code: 'CONTEST_NOT_FOUND' as const,
						message: 'That saved run could not be found.'
					}
				}
			});
		}
		if (!('port' in opened)) {
			return fail(503, { storyStudio: writerRunFailure(opened.reason) });
		}

		const deleted = await deleteSavedStoryRun(opened.port, {
			runId,
			userId,
			presentedToken: tokenForDisplayedRun(cookies, runId)
		});
		const outcome = storyRunDeleteOutcome(deleted);
		if (!outcome.ok) {
			return fail(outcome.httpStatus, { storyStudio: outcome.failure, runId });
		}

		const remaining = storyRunCredentialCookieWithout(
			cookies.get(storyRunCookieName),
			cookies.get(storyRunTokenCookieName),
			runId
		);
		if (remaining) {
			cookies.set(storyRunCookieName, remaining, storyRunCookieOptions(url.protocol));
		} else {
			cookies.delete(storyRunCookieName, { path: '/' });
		}
		cookies.delete(storyRunTokenCookieName, { path: '/' });
		redirect(303, '/');
	},
	signIn: async (event) => authenticate(event, 'sign-in'),
	signUp: async (event) => authenticate(event, 'sign-up'),
	signOut: async ({ locals, request, cookies }) => {
		const formData = await request.formData();
		const studioDraft = readStudioDraft(formData);
		const result = await locals.identity.signOut();
		rememberStudioDraft(cookies, studioDraft);

		if (!result.success) {
			return fail(authActionHttpStatus(result.error.code), {
				authMessage: result.error.message,
				authEmail: '',
				studioDraft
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
	return readStudioDraft(formData).request;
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
		case 'BRIEF_STORE_UNAVAILABLE':
			return 503;
		case 'RUN_STORE_UNAVAILABLE':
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

async function authenticate(
	event: { locals: App.Locals; request: Request; cookies: StudioDraftCookies },
	mode: 'sign-in' | 'sign-up'
) {
	const formData = await event.request.formData();
	const studioDraft = readStudioDraft(formData);
	const email = stringValue(formData, 'email');
	const password = stringValue(formData, 'password');
	const result =
		mode === 'sign-in'
			? await event.locals.identity.signIn({ email, password })
			: await event.locals.identity.signUp({ email, password });
	rememberStudioDraft(event.cookies, studioDraft);

	if (!result.success) {
		return fail(authActionHttpStatus(result.error.code), {
			authMessage: result.error.message,
			authEmail: email.trim(),
			studioDraft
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
	storyStudio: StoryStudioResponse,
	run: {
		canContinue?: boolean;
		canDelete?: boolean;
		chainAdvance?: boolean;
		advanceTicket?: string;
		runId?: string;
		savedModel?: string;
	} = {}
): {
	submittedRequest: ForgeRequest;
	storyStudio: StoryStudioResponse;
	nextQuotaSubmissionId: string;
	canContinue: boolean;
	canDelete: boolean;
	chainAdvance: boolean;
	advanceTicket: string;
} {
	return {
		submittedRequest,
		storyStudio,
		nextQuotaSubmissionId: randomUUID(),
		canContinue: run.canContinue ?? false,
		canDelete: run.canDelete ?? false,
		chainAdvance: run.chainAdvance ?? false,
		advanceTicket: run.advanceTicket ?? '',
		...(run.runId ? { runId: run.runId } : {}),
		...(run.savedModel ? { savedModel: run.savedModel } : {})
	};
}

async function anonymousSavedRuns(
	opened: ReturnType<typeof postgresStoryRunFromEnv>,
	cookies: StudioDraftCookies,
	userId: string | null
): Promise<
	| { status: 'ready'; runs: ReturnType<typeof toStoryRunSummary>[] }
	| { status: 'unavailable'; message: string }
	| undefined
> {
	if (userId || !('port' in opened)) return undefined;
	const credentials = parseStoryRunCredentials(
		cookies.get(storyRunCookieName),
		cookies.get(storyRunTokenCookieName)
	);
	const runs = [];
	for (const credential of credentials) {
		const stored = await readSavedStoryRun(opened.port, {
			runId: credential.runId,
			userId: null,
			presentedToken: credential.token
		});
		if (stored.status === 'unavailable') {
			return { status: 'unavailable', message: writerRunFailure(stored.reason).error.message };
		}
		if (stored.status === 'stored') runs.push(toStoryRunSummary(stored.run));
	}
	return { status: 'ready', runs };
}

function tokenForDisplayedRun(cookies: StudioDraftCookies, runId: string): string | null {
	return (
		parseStoryRunCredentials(
			cookies.get(storyRunCookieName),
			cookies.get(storyRunTokenCookieName)
		).find((credential) => credential.runId === runId)?.token ?? null
	);
}

function rememberStoryRunCookie(
	cookies: StudioDraftCookies,
	protocol: string,
	runId: string,
	cookieToken: string
) {
	const options = storyRunCookieOptions(protocol);
	cookies.set(
		storyRunCookieName,
		storyRunCredentialCookie(
			cookies.get(storyRunCookieName),
			cookies.get(storyRunTokenCookieName),
			runId,
			cookieToken
		),
		options
	);
	cookies.delete(storyRunTokenCookieName, { path: '/' });
}

async function savedRunForPage(input: {
	opened: ReturnType<typeof postgresStoryRunFromEnv>;
	userId: string | null;
	cookies: StudioDraftCookies;
	requestedRunId: string | undefined;
}) {
	if (!('port' in input.opened)) return undefined;
	const credentials = parseStoryRunCredentials(
		input.cookies.get(storyRunCookieName),
		input.cookies.get(storyRunTokenCookieName)
	);
	if (
		input.requestedRunId &&
		!input.userId &&
		!credentials.some((credential) => credential.runId === input.requestedRunId)
	) {
		return undefined;
	}
	const runId = input.requestedRunId ?? credentials.at(-1)?.runId;
	if (!runId) return undefined;
	const stored = await readSavedStoryRun(input.opened.port, {
		runId,
		userId: input.userId,
		presentedToken: credentials.find((credential) => credential.runId === runId)?.token ?? null
	});
	if (stored.status !== 'stored') return undefined;

	return {
		studio: toStoryStudioRun(stored.run),
		request: stored.run.request,
		modelId: stored.run.modelId,
		runId: stored.run.id,
		canContinue: storyRunHasReadyStep(stored.run, storyStudioRunPlan),
		canDelete: true
	};
}
