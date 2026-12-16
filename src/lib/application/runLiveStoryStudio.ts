// Created: 2026-05-29 11:08

import { LiveModuleExecutor } from '#lib/application/liveModuleExecutor.js';
import { toStoryModulePlanResult } from '#lib/application/storyModulePlanResult.js';
import {
	buildBingeDebtLedgerInputFromColdOpen,
	buildCouncilReviewInput,
	buildDropOffSimulatorInput,
	buildEarTestInput,
	buildRepeatableRitualInput,
	buildObsessionGraphInput,
	buildCliffhangerFuturesInputFromLiveArtifacts,
	buildColdOpenLabInput,
	buildTropeMutationLabInputFromLiveArtifacts
} from '#lib/application/storyModuleInputs.js';
import type { LiveModuleExecutorConfig } from '#lib/application/liveModuleExecutor.js';
import type {
	ContestBrief,
	ForgeRequest,
	MechanismId
} from '#lib/core/contracts/contestForgeContract.js';
import {
	createContestFreshnessFromBrief,
	createLockedStoryStudioArtifact,
	storyStudioArtifactLabels,
	storyModuleResultToStudioArtifact,
	summarizeStoryStudioArtifacts,
	type StoryStudioArtifact,
	type StoryStudioArtifactId,
	type StoryStudioResponse
} from '#lib/core/contracts/storyStudioContract.js';
import { validateForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
import type { ContestBriefPin } from '#lib/core/contracts/contestBriefStoreContract.js';
import type { ContestResearchPort } from '#lib/core/ports/contestResearchPort.js';
import type { StoryModuleProvider } from '#lib/core/ports/storyModuleProviderPort.js';
import { assembleStoryStudioArtifacts } from '#lib/core/domain/storyStudioRunPlan.js';
import {
	createStoryStateFromForgeRequest,
	storyStateWithAcceptedDebts
} from '#lib/core/story-state/storyStateValidation.js';
import type { StoryDebt } from '#lib/core/story-state/storyStateContract.js';
import type { ContestBriefPromptContext } from '#lib/story-modules/contestBriefPrompt.js';
import type { StoryModuleRegistry } from '#lib/story-modules/registry.js';
import {
	buildColdOpenLabProviderInput,
	buildColdOpenLabProviderMessages
} from '#lib/story-modules/modules/cold-open-lab/prompts.js';
import {
	buildObsessionGraphProviderInput,
	buildObsessionGraphProviderMessages
} from '#lib/story-modules/modules/obsession-graph/prompts.js';
import { coldOpenLabOutputSchema } from '#lib/story-modules/modules/cold-open-lab/contract.js';
import {
	buildDropOffSimulatorProviderInput,
	buildDropOffSimulatorProviderMessages
} from '#lib/story-modules/modules/drop-off-simulator/prompts.js';
import {
	buildEarTestProviderInput,
	buildEarTestProviderMessages
} from '#lib/story-modules/modules/ear-test/prompts.js';
import {
	buildRepeatableRitualProviderInput,
	buildRepeatableRitualProviderMessages
} from '#lib/story-modules/modules/repeatable-ritual/prompts.js';
import {
	buildBingeDebtLedgerProviderInput,
	buildBingeDebtLedgerProviderMessages
} from '#lib/story-modules/modules/binge-debt-ledger/prompts.js';
import { bingeDebtLedgerOutputSchema } from '#lib/story-modules/modules/binge-debt-ledger/contract.js';
import {
	buildCliffhangerFuturesProviderInput,
	buildCliffhangerFuturesProviderMessages
} from '#lib/story-modules/modules/cliffhanger-futures/prompts.js';
import { cliffhangerFuturesOutputSchema } from '#lib/story-modules/modules/cliffhanger-futures/contract.js';
import { obsessionGraphOutputSchema } from '#lib/story-modules/modules/obsession-graph/contract.js';
import {
	buildTropeMutationLabProviderInput,
	buildTropeMutationLabProviderMessages
} from '#lib/story-modules/modules/trope-mutation-lab/prompts.js';
import { councilRequiredArtifactIds } from '#lib/story-modules/modules/council-review/contract.js';
import {
	buildCouncilReviewProviderInput,
	buildCouncilReviewProviderMessages
} from '#lib/story-modules/modules/council-review/prompts.js';

export interface RunLiveStoryStudioConfig {
	now?: () => Date;
	nowMs?: () => number;
	maxRunDurationMs?: number;
	minimumRemainingMsBeforeProviderCall?: number;
	executorConfig?: LiveModuleExecutorConfig;
}

interface RunLiveStoryStudioBudget {
	startedAtMs: number;
	maxRunDurationMs: number;
	minimumRemainingMsBeforeProviderCall: number;
}

export class RunLiveStoryStudio {
	private readonly now: () => Date;
	private readonly nowMs: () => number;

	constructor(
		private readonly research: ContestResearchPort,
		private readonly provider: StoryModuleProvider,
		private readonly moduleRegistry: StoryModuleRegistry,
		private readonly config: RunLiveStoryStudioConfig = {}
	) {
		this.now = config.now ?? (() => new Date());
		this.nowMs = config.nowMs ?? (() => Date.now());
	}

	async run(request: ForgeRequest, pin?: ContestBriefPin): Promise<StoryStudioResponse> {
		const issues = validateForgeRequest(request);
		const errors = issues.filter((issue) => issue.severity === 'error');

		if (errors.length > 0) {
			return {
				success: false,
				error: {
					code: 'CONTRACT_INVALID',
					message: 'Story Studio request failed contract validation.',
					issues
				}
			};
		}

		if (
			pin &&
			(pin.lane !== request.contestId ||
				pin.brief.id !== request.contestId ||
				pin.versionId !== pin.brief.versionId)
		) {
			return {
				success: false,
				error: {
					code: 'CONTEST_NOT_FOUND',
					message: `No contest brief found for ${request.contestId}.`
				}
			};
		}

		const brief = pin?.brief ?? this.research.findById(request.contestId);

		if (!brief) {
			return {
				success: false,
				error: {
					code: 'CONTEST_NOT_FOUND',
					message: `No contest brief found for ${request.contestId}.`
				}
			};
		}

		const requestedAt = this.now();
		const budget = this.createBudget();
		let storyState = createStoryStateFromForgeRequest(request, brief, undefined, {
			generationMode: 'live-ai'
		});
		const executor = new LiveModuleExecutor(this.provider, this.config.executorConfig);
		const coldOpenArtifact = await this.runColdOpenLab({
			request,
			executor,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const obsessionArtifact = await this.runObsessionGraph({
			request,
			executor,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const bingeDebtArtifact = await this.runBingeDebtLedger({
			request,
			executor,
			coldOpenArtifact,
			storyState,
			brief,
			requestedAt,
			budget
		});
		storyState = acceptBingeDebtIntoStoryState(storyState, bingeDebtArtifact);
		const dropOffArtifact = await this.runDropOffSimulator({
			request,
			executor,
			coldOpenArtifact,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const earTestArtifact = await this.runEarTest({
			request,
			executor,
			coldOpenArtifact,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const cliffhangerArtifact = await this.runCliffhangerFutures({
			request,
			executor,
			coldOpenArtifact,
			bingeDebtArtifact,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const tropeArtifact = await this.runTropeMutationLab({
			request,
			executor,
			coldOpenArtifact,
			bingeDebtArtifact,
			cliffhangerArtifact,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const ritualArtifact = await this.runRepeatableRitual({
			request,
			executor,
			coldOpenArtifact,
			cliffhangerArtifact,
			obsessionArtifact,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const priorArtifacts: StoryStudioArtifact[] = [
			coldOpenArtifact,
			bingeDebtArtifact,
			cliffhangerArtifact,
			tropeArtifact,
			obsessionArtifact,
			dropOffArtifact,
			earTestArtifact,
			ritualArtifact
		];
		const councilArtifact = await this.runCouncilReview({
			request,
			executor,
			priorArtifacts,
			storyState,
			brief,
			requestedAt,
			budget
		});
		const artifacts = assembleStoryStudioArtifacts([...priorArtifacts, councilArtifact]);

		return {
			success: true,
			data: {
				generationMode: 'live-ai',
				mode: 'production',
				brief,
				pinnedBriefVersionId: brief.versionId,
				requestedAt: requestedAt.toISOString(),
				artifacts,
				qualitySummary: summarizeStoryStudioArtifacts(artifacts),
				contestFreshness: createContestFreshnessFromBrief(brief, requestedAt),
				trackingEvents: artifacts.flatMap((artifact) => artifact.result?.trackingEvents ?? [])
			}
		};
	}

	async runSavedStep(input: {
		artifactId: StoryStudioArtifactId;
		request: ForgeRequest;
		brief: ContestBrief;
		artifacts: StoryStudioArtifact[];
		budgetStartedAtMs?: number;
	}): Promise<StoryStudioArtifact> {
		const requestedAt = this.now();
		const budget = this.createBudget();
		if (input.budgetStartedAtMs !== undefined) budget.startedAtMs = input.budgetStartedAtMs;
		const storyState = storyStateForSavedArtifacts(input.request, input.brief, input.artifacts);
		const executor = new LiveModuleExecutor(this.provider, this.config.executorConfig);
		const stored = (id: StoryStudioArtifactId) =>
			input.artifacts.find((artifact) => artifact.id === id) ??
			createLockedStoryStudioArtifact({
				id,
				summary: `${storyStudioArtifactLabels[id]} is not on this saved run.`,
				nextAction: {
					label: 'Missing saved step',
					reason: 'This advance cannot critique an artifact the run does not store.',
					retryable: false
				}
			});

		switch (input.artifactId) {
			case 'cold-open-lab':
				return this.runColdOpenLab({
					request: input.request,
					executor,
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'obsession-graph':
				return this.runObsessionGraph({
					request: input.request,
					executor,
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'binge-debt-ledger':
				return this.runBingeDebtLedger({
					request: input.request,
					executor,
					coldOpenArtifact: stored('cold-open-lab'),
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'cliffhanger-futures':
				return this.runCliffhangerFutures({
					request: input.request,
					executor,
					coldOpenArtifact: stored('cold-open-lab'),
					bingeDebtArtifact: stored('binge-debt-ledger'),
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'trope-mutation-lab':
				return this.runTropeMutationLab({
					request: input.request,
					executor,
					coldOpenArtifact: stored('cold-open-lab'),
					bingeDebtArtifact: stored('binge-debt-ledger'),
					cliffhangerArtifact: stored('cliffhanger-futures'),
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'council-review':
				return this.runCouncilReview({
					request: input.request,
					executor,
					priorArtifacts: [
						stored('cold-open-lab'),
						stored('binge-debt-ledger'),
						stored('cliffhanger-futures'),
						stored('trope-mutation-lab'),
						stored('obsession-graph'),
						stored('drop-off-simulator'),
						stored('ear-test'),
						stored('repeatable-ritual')
					],
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'drop-off-simulator':
				return this.runDropOffSimulator({
					request: input.request,
					executor,
					coldOpenArtifact: stored('cold-open-lab'),
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'ear-test':
				return this.runEarTest({
					request: input.request,
					executor,
					coldOpenArtifact: stored('cold-open-lab'),
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
			case 'repeatable-ritual':
				return this.runRepeatableRitual({
					request: input.request,
					executor,
					coldOpenArtifact: stored('cold-open-lab'),
					cliffhangerArtifact: stored('cliffhanger-futures'),
					obsessionArtifact: stored('obsession-graph'),
					storyState,
					brief: input.brief,
					requestedAt,
					budget
				});
		}
	}

	private async runColdOpenLab(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'cold-open-split-test')) {
			return lockedForUnselectedMechanism({
				id: 'cold-open-lab',
				label: 'Select cold-open split test',
				reason: 'Cold Open Lab only runs when the Cold Open Split Test mechanism is selected.'
			});
		}

		const module = this.moduleRegistry.find('cold-open-lab');

		if (!module) {
			return {
				id: 'cold-open-lab',
				label: 'Cold open lab',
				status: 'failed',
				summary: 'Cold Open Lab is not registered, so Story Studio cannot run it.',
				issues: [
					{
						code: 'MODULE_NOT_REGISTERED',
						message: 'Cold Open Lab is not registered in the story module registry.',
						severity: 'error'
					}
				]
			};
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('cold-open-lab');
		}

		const coldOpenInput = buildColdOpenLabInput(input.request, input.brief);
		const result = await input.executor.run({
			module,
			context: {
				input: coldOpenInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildColdOpenLabProviderMessages(coldOpenInput, promptContext(input)),
			providerInput: buildColdOpenLabProviderInput(coldOpenInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'cold-open-lab',
			toStoryModulePlanResult(module, result)
		);
	}

	private async runObsessionGraph(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'desire-lattice')) {
			return lockedForUnselectedMechanism({
				id: 'obsession-graph',
				label: 'Select desire lattice',
				reason: 'Obsession graph only runs when the Desire Lattice mechanism is selected.'
			});
		}

		const module = this.moduleRegistry.find('obsession-graph');

		if (!module) {
			return {
				id: 'obsession-graph',
				label: 'Obsession graph',
				status: 'failed',
				summary: 'Obsession graph is not registered, so Story Studio cannot run it.',
				issues: [
					{
						code: 'MODULE_NOT_REGISTERED',
						message: 'Obsession graph is not registered in the story module registry.',
						severity: 'error'
					}
				]
			};
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('obsession-graph');
		}

		const graphInput = buildObsessionGraphInput(input.request, input.brief);
		const result = await input.executor.run({
			module,
			context: {
				input: graphInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildObsessionGraphProviderMessages(graphInput, promptContext(input)),
			providerInput: buildObsessionGraphProviderInput(graphInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'obsession-graph',
			toStoryModulePlanResult(module, result)
		);
	}

	private async runBingeDebtLedger(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		coldOpenArtifact: StoryStudioArtifact;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'binge-debt-ledger')) {
			return lockedForUnselectedMechanism({
				id: 'binge-debt-ledger',
				label: 'Select binge debt ledger',
				reason: 'Binge Debt Ledger only runs when the Binge Debt Ledger mechanism is selected.'
			});
		}

		const parsedColdOpen = coldOpenLabOutputSchema.safeParse(input.coldOpenArtifact.result?.output);

		if (input.coldOpenArtifact.status !== 'accepted' || !parsedColdOpen.success) {
			return createLockedStoryStudioArtifact({
				id: 'binge-debt-ledger',
				summary: 'Binge debt ledger is locked until a cold-open artifact is accepted.',
				nextAction: {
					label: 'Accept cold open first',
					reason:
						'Binge debt ledger needs accepted live cold-open variants so it can price actual listener promises.',
					retryable: true
				}
			});
		}

		const module = this.moduleRegistry.find('binge-debt-ledger');

		if (!module) {
			return createLockedStoryStudioArtifact({
				id: 'binge-debt-ledger',
				nextAction: {
					label: 'Register binge-debt-ledger',
					reason: 'Binge Debt Ledger is not registered in the story module registry.',
					retryable: false
				}
			});
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('binge-debt-ledger');
		}

		const ledgerInput = buildBingeDebtLedgerInputFromColdOpen(
			input.storyState,
			parsedColdOpen.data
		);
		const result = await input.executor.run({
			module,
			context: {
				input: ledgerInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildBingeDebtLedgerProviderMessages(ledgerInput, promptContext(input)),
			providerInput: buildBingeDebtLedgerProviderInput(ledgerInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'binge-debt-ledger',
			toStoryModulePlanResult(module, result)
		);
	}

	private async runDropOffSimulator(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		coldOpenArtifact: StoryStudioArtifact;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'retention-black-box')) {
			return lockedForUnselectedMechanism({
				id: 'drop-off-simulator',
				label: 'Select retention black box',
				reason: 'Drop-off simulator only runs when the Retention Black Box mechanism is selected.'
			});
		}

		const parsedColdOpen = coldOpenLabOutputSchema.safeParse(input.coldOpenArtifact.result?.output);

		if (input.coldOpenArtifact.status !== 'accepted' || !parsedColdOpen.success) {
			return createLockedStoryStudioArtifact({
				id: 'drop-off-simulator',
				summary: 'Drop-off simulator is locked until a cold-open artifact is accepted.',
				nextAction: {
					label: 'Accept cold open first',
					reason:
						'Drop-off simulator needs an accepted cold open so it can name a minute in that opening.',
					retryable: true
				}
			});
		}

		const module = this.moduleRegistry.find('drop-off-simulator');

		if (!module) {
			return createLockedStoryStudioArtifact({
				id: 'drop-off-simulator',
				nextAction: {
					label: 'Register drop-off-simulator',
					reason: 'Drop-off simulator is not registered in the story module registry.',
					retryable: false
				}
			});
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('drop-off-simulator');
		}

		const dropOffInput = buildDropOffSimulatorInput(
			input.request.seed.protagonistName,
			parsedColdOpen.data
		);
		const result = await input.executor.run({
			module,
			context: {
				input: dropOffInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildDropOffSimulatorProviderMessages(dropOffInput, promptContext(input)),
			providerInput: buildDropOffSimulatorProviderInput(dropOffInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'drop-off-simulator',
			toStoryModulePlanResult(module, result)
		);
	}

	private async runEarTest(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		coldOpenArtifact: StoryStudioArtifact;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'audio-mouthfeel')) {
			return lockedForUnselectedMechanism({
				id: 'ear-test',
				label: 'Select audio mouthfeel',
				reason: 'Ear test only runs when the Audio Mouthfeel mechanism is selected.'
			});
		}

		const parsedColdOpen = coldOpenLabOutputSchema.safeParse(input.coldOpenArtifact.result?.output);

		if (input.coldOpenArtifact.status !== 'accepted' || !parsedColdOpen.success) {
			return createLockedStoryStudioArtifact({
				id: 'ear-test',
				summary: 'Ear test is locked until a cold-open artifact is accepted.',
				nextAction: {
					label: 'Accept cold open first',
					reason:
						'Ear test needs an accepted cold open so it can quote a spoken line from that opening.',
					retryable: true
				}
			});
		}

		const module = this.moduleRegistry.find('ear-test');

		if (!module) {
			return createLockedStoryStudioArtifact({
				id: 'ear-test',
				nextAction: {
					label: 'Register ear-test',
					reason: 'Ear test is not registered in the story module registry.',
					retryable: false
				}
			});
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('ear-test');
		}

		const earTestInput = buildEarTestInput(input.request.seed.protagonistName, parsedColdOpen.data);
		const result = await input.executor.run({
			module,
			context: {
				input: earTestInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildEarTestProviderMessages(earTestInput, promptContext(input)),
			providerInput: buildEarTestProviderInput(earTestInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact('ear-test', toStoryModulePlanResult(module, result));
	}

	private async runRepeatableRitual(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		coldOpenArtifact: StoryStudioArtifact;
		cliffhangerArtifact: StoryStudioArtifact;
		obsessionArtifact: StoryStudioArtifact;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'serial-dna')) {
			return lockedForUnselectedMechanism({
				id: 'repeatable-ritual',
				label: 'Select serial dna',
				reason: 'Repeatable ritual only runs when the Serial DNA mechanism is selected.'
			});
		}

		const parsedColdOpen = coldOpenLabOutputSchema.safeParse(input.coldOpenArtifact.result?.output);
		const parsedEndings = cliffhangerFuturesOutputSchema.safeParse(
			input.cliffhangerArtifact.result?.output
		);

		if (input.coldOpenArtifact.status !== 'accepted' || !parsedColdOpen.success) {
			return createLockedStoryStudioArtifact({
				id: 'repeatable-ritual',
				summary: 'Repeatable ritual is locked until a cold-open artifact is accepted.',
				nextAction: {
					label: 'Accept cold open first',
					reason:
						'Repeatable ritual needs an accepted cold open so the ritual can start from that opening.',
					retryable: true
				}
			});
		}

		if (input.cliffhangerArtifact.status !== 'accepted' || !parsedEndings.success) {
			return createLockedStoryStudioArtifact({
				id: 'repeatable-ritual',
				summary: 'Repeatable ritual is locked until an endings artifact is accepted.',
				nextAction: {
					label: 'Accept endings first',
					reason:
						'Repeatable ritual needs accepted endings so the ritual can return to that close.',
					retryable: true
				}
			});
		}

		const module = this.moduleRegistry.find('repeatable-ritual');

		if (!module) {
			return createLockedStoryStudioArtifact({
				id: 'repeatable-ritual',
				nextAction: {
					label: 'Register repeatable-ritual',
					reason: 'Repeatable ritual is not registered in the story module registry.',
					retryable: false
				}
			});
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('repeatable-ritual');
		}

		const parsedGraph = obsessionGraphOutputSchema.safeParse(
			input.obsessionArtifact.result?.output
		);
		const ritualInput = buildRepeatableRitualInput(
			input.request.seed.protagonistName,
			parsedColdOpen.data,
			parsedEndings.data,
			input.obsessionArtifact.status === 'accepted' && parsedGraph.success
				? parsedGraph.data
				: undefined
		);
		const result = await input.executor.run({
			module,
			context: {
				input: ritualInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildRepeatableRitualProviderMessages(ritualInput, promptContext(input)),
			providerInput: buildRepeatableRitualProviderInput(ritualInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'repeatable-ritual',
			toStoryModulePlanResult(module, result)
		);
	}

	private async runCliffhangerFutures(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		coldOpenArtifact: StoryStudioArtifact;
		bingeDebtArtifact: StoryStudioArtifact;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'cliffhanger-futures')) {
			return lockedForUnselectedMechanism({
				id: 'cliffhanger-futures',
				label: 'Select cliffhanger futures',
				reason:
					'Cliffhanger Futures only runs when the Cliffhanger Futures Market mechanism is selected.'
			});
		}

		const parsedColdOpen = coldOpenLabOutputSchema.safeParse(input.coldOpenArtifact.result?.output);
		const parsedBingeDebt = bingeDebtLedgerOutputSchema.safeParse(
			input.bingeDebtArtifact.result?.output
		);

		if (input.coldOpenArtifact.status !== 'accepted' || !parsedColdOpen.success) {
			return createLockedStoryStudioArtifact({
				id: 'cliffhanger-futures',
				summary: 'Cliffhanger futures is locked until a cold-open artifact is accepted.',
				nextAction: {
					label: 'Accept cold open first',
					reason:
						'Cliffhanger Futures needs accepted live cold-open variants before it can price episode-ending listener questions.',
					retryable: true
				}
			});
		}

		if (input.bingeDebtArtifact.status !== 'accepted' || !parsedBingeDebt.success) {
			return createLockedStoryStudioArtifact({
				id: 'cliffhanger-futures',
				summary: 'Cliffhanger futures is locked until the debt ledger is accepted.',
				nextAction: {
					label: 'Accept debt ledger first',
					reason:
						'Cliffhanger Futures needs accepted live debts and payoff windows so it can reject fake unanswered questions.',
					retryable: true
				}
			});
		}

		const module = this.moduleRegistry.find('cliffhanger-futures');

		if (!module) {
			return createLockedStoryStudioArtifact({
				id: 'cliffhanger-futures',
				nextAction: {
					label: 'Register cliffhanger-futures',
					reason: 'Cliffhanger Futures is not registered in the story module registry.',
					retryable: false
				}
			});
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('cliffhanger-futures');
		}

		const cliffhangerInput = buildCliffhangerFuturesInputFromLiveArtifacts(
			input.request,
			input.brief,
			parsedColdOpen.data,
			parsedBingeDebt.data
		);
		const result = await input.executor.run({
			module,
			context: {
				input: cliffhangerInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildCliffhangerFuturesProviderMessages(cliffhangerInput, promptContext(input)),
			providerInput: buildCliffhangerFuturesProviderInput(cliffhangerInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'cliffhanger-futures',
			toStoryModulePlanResult(module, result)
		);
	}

	private async runTropeMutationLab(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		coldOpenArtifact: StoryStudioArtifact;
		bingeDebtArtifact: StoryStudioArtifact;
		cliffhangerArtifact: StoryStudioArtifact;
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		if (!hasSelectedMechanism(input.request, 'trope-mutation-lab')) {
			return lockedForUnselectedMechanism({
				id: 'trope-mutation-lab',
				label: 'Select trope mutation lab',
				reason: 'Trope Mutation Lab only runs when the Trope Mutation Lab mechanism is selected.'
			});
		}

		const parsedColdOpen = coldOpenLabOutputSchema.safeParse(input.coldOpenArtifact.result?.output);
		const parsedBingeDebt = bingeDebtLedgerOutputSchema.safeParse(
			input.bingeDebtArtifact.result?.output
		);
		const parsedCliffhanger = cliffhangerFuturesOutputSchema.safeParse(
			input.cliffhangerArtifact.result?.output
		);

		if (
			input.coldOpenArtifact.status !== 'accepted' ||
			!parsedColdOpen.success ||
			input.bingeDebtArtifact.status !== 'accepted' ||
			!parsedBingeDebt.success ||
			input.cliffhangerArtifact.status !== 'accepted' ||
			!parsedCliffhanger.success
		) {
			return createLockedStoryStudioArtifact({
				id: 'trope-mutation-lab',
				summary:
					'Trope mutation lab is locked until cold-open, debt-ledger, and cliffhanger artifacts are accepted.',
				nextAction: {
					label: 'Accept prior artifacts first',
					reason:
						'Trope Mutation Lab needs accepted live story artifacts so it can mutate the actual contest premise instead of generic genre advice.',
					retryable: true
				}
			});
		}

		const module = this.moduleRegistry.find('trope-mutation-lab');

		if (!module) {
			return createLockedStoryStudioArtifact({
				id: 'trope-mutation-lab',
				nextAction: {
					label: 'Register trope-mutation-lab',
					reason: 'Trope Mutation Lab is not registered in the story module registry.',
					retryable: false
				}
			});
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('trope-mutation-lab');
		}

		const tropeInput = buildTropeMutationLabInputFromLiveArtifacts(
			input.request,
			input.brief,
			parsedColdOpen.data,
			parsedBingeDebt.data,
			parsedCliffhanger.data
		);
		const result = await input.executor.run({
			module,
			context: {
				input: tropeInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildTropeMutationLabProviderMessages(tropeInput, promptContext(input)),
			providerInput: buildTropeMutationLabProviderInput(tropeInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'trope-mutation-lab',
			toStoryModulePlanResult(module, result)
		);
	}

	private async runCouncilReview(input: {
		request: ForgeRequest;
		executor: LiveModuleExecutor;
		priorArtifacts: StoryStudioArtifact[];
		storyState: ReturnType<typeof createStoryStateFromForgeRequest>;
		brief: ContestBrief;
		requestedAt: Date;
		budget: RunLiveStoryStudioBudget;
	}): Promise<StoryStudioArtifact> {
		const requiredAccepted = councilRequiredArtifactIds.every((id) =>
			input.priorArtifacts.some((artifact) => artifact.id === id && artifact.status === 'accepted')
		);

		if (!requiredAccepted) {
			return lockedCouncilArtifact({
				label: 'Accept prior artifacts first',
				reason:
					'Council Review needs accepted live story artifacts before it can critique the full production Story Studio chain.',
				retryable: true
			});
		}

		const module = this.moduleRegistry.find('council-review');

		if (!module) {
			return lockedCouncilArtifact({
				label: 'Register council-review',
				reason: 'Council Review is not registered in the story module registry.',
				retryable: false
			});
		}

		if (!this.hasBudgetForProviderCall(input.budget)) {
			return lockedForInsufficientRunBudget('council-review');
		}

		const councilInput = buildCouncilReviewInput(input.request, input.brief, input.priorArtifacts);
		const result = await input.executor.run({
			module,
			context: {
				input: councilInput,
				storyState: input.storyState,
				contestBrief: input.brief,
				mode: 'live',
				now: input.requestedAt
			},
			messages: buildCouncilReviewProviderMessages(councilInput, promptContext(input)),
			providerInput: buildCouncilReviewProviderInput(councilInput, promptContext(input))
		});

		return storyModuleResultToStudioArtifact(
			'council-review',
			toStoryModulePlanResult(module, result)
		);
	}

	private createBudget(): RunLiveStoryStudioBudget {
		return {
			startedAtMs: this.nowMs(),
			maxRunDurationMs: Math.max(1, this.config.maxRunDurationMs ?? 285_000),
			minimumRemainingMsBeforeProviderCall: Math.max(
				1,
				this.config.minimumRemainingMsBeforeProviderCall ?? 70_000
			)
		};
	}

	private hasBudgetForProviderCall(budget: RunLiveStoryStudioBudget): boolean {
		const elapsedMs = Math.max(0, this.nowMs() - budget.startedAtMs);
		const remainingMs = budget.maxRunDurationMs - elapsedMs;
		return remainingMs >= budget.minimumRemainingMsBeforeProviderCall;
	}
}

function lockedCouncilArtifact(nextAction: {
	label: string;
	reason: string;
	retryable: boolean;
}): StoryStudioArtifact {
	return createLockedStoryStudioArtifact({
		id: 'council-review',
		summary: 'Council review is locked until live story artifacts exist for critique.',
		nextAction
	});
}

function promptContext(input: {
	brief: ContestBrief;
	requestedAt: Date;
}): ContestBriefPromptContext {
	return { brief: input.brief, now: input.requestedAt };
}

function storyStateForSavedArtifacts(
	request: ForgeRequest,
	brief: ContestBrief,
	artifacts: StoryStudioArtifact[]
) {
	const state = createStoryStateFromForgeRequest(request, brief, undefined, {
		generationMode: 'live-ai'
	});
	const bingeDebt = artifacts.find((artifact) => artifact.id === 'binge-debt-ledger');
	return bingeDebt ? acceptBingeDebtIntoStoryState(state, bingeDebt) : state;
}

function acceptBingeDebtIntoStoryState(
	state: ReturnType<typeof createStoryStateFromForgeRequest>,
	artifact: StoryStudioArtifact
) {
	const parsed = bingeDebtLedgerOutputSchema.safeParse(artifact.result?.output);
	if (artifact.status !== 'accepted' || !parsed.success) return state;

	return storyStateWithAcceptedDebts(state, {
		open: parsed.data.openedDebts.map(toStoryDebt),
		paid: parsed.data.paidDebts.map(toStoryDebt),
		stale: parsed.data.staleDebts.map(toStoryDebt)
	});
}

function toStoryDebt(debt: {
	id: string;
	label: string;
	status: StoryDebt['status'];
	openedInEpisode: number;
	payoffWindow: string;
	interest: string;
}): StoryDebt {
	return {
		id: debt.id,
		label: debt.label,
		status: debt.status,
		openedInEpisode: debt.openedInEpisode,
		payoffWindow: debt.payoffWindow,
		sourceModuleId: 'binge-debt-ledger',
		notes: debt.interest
	};
}

function hasSelectedMechanism(request: ForgeRequest, mechanismId: MechanismId): boolean {
	return request.selectedMechanisms.includes(mechanismId);
}

function lockedForUnselectedMechanism(input: {
	id: StoryStudioArtifactId;
	label: string;
	reason: string;
}): StoryStudioArtifact {
	return createLockedStoryStudioArtifact({
		id: input.id,
		summary: `${input.label} is locked because its mechanism is not selected.`,
		nextAction: {
			label: input.label,
			reason: input.reason,
			retryable: true
		}
	});
}

function lockedForInsufficientRunBudget(id: StoryStudioArtifactId): StoryStudioArtifact {
	return createLockedStoryStudioArtifact({
		id,
		summary: `${storyStudioArtifactLabels[id]} is locked because the live request budget is nearly exhausted.`,
		nextAction: {
			label: 'Retry Story Studio',
			reason:
				'Story Studio stopped before starting this provider call so Vercel can return a controlled locked state instead of a platform timeout.',
			retryable: true
		}
	});
}
