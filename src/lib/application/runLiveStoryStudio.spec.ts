// Created: 2026-05-29 11:08

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from '#lib/adapters/persistence/inMemoryAccessQuota.js';
import { InMemoryContestBriefStore } from '#lib/adapters/persistence/inMemoryContestBriefStore.js';
import { InMemoryStoryRun } from '#lib/adapters/persistence/inMemoryStoryRun.js';
import { advanceStoryRun } from '#lib/application/advanceStoryRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { startStoryRun } from '#lib/application/startStoryRun.js';
import { RunLiveStoryStudio } from '#lib/application/runLiveStoryStudio.js';
import type { RunLiveStoryStudioConfig } from '#lib/application/runLiveStoryStudio.js';
import { InMemoryContestResearchRepository } from '#lib/adapters/research/inMemoryContestResearchRepository.js';
import type {
	StoryModuleProvider,
	StoryModuleProviderRequest,
	StoryModuleProviderResult
} from '#lib/core/ports/storyModuleProviderPort.js';
import type {
	StoryStudioArtifact,
	StoryStudioArtifactId
} from '#lib/core/contracts/storyStudioContract.js';
import {
	notShippedStoryStudioSummary,
	storyStudioRunPlan
} from '#lib/core/domain/storyStudioRunPlan.js';
import { createStoryModuleRegistry, defaultStoryModules } from '#lib/story-modules/registry.js';
import type { ColdOpenLabOutput } from '#lib/story-modules/modules/cold-open-lab/contract.js';
import { obsessionGraphFixtureOutput } from '#lib/story-modules/modules/obsession-graph/fixtures.js';
import {
	dropOffSimulatorFixtureOutput,
	minuteThreeDropOffOutput
} from '#lib/story-modules/modules/drop-off-simulator/fixtures.js';
import {
	earTestFixtureOutput,
	paraphrasedEarTestOutput
} from '#lib/story-modules/modules/ear-test/fixtures.js';
import {
	repeatableRitualFixtureOutput,
	repeatableRitualGraph,
	repeatableRitualOutputWithoutGraph
} from '#lib/story-modules/modules/repeatable-ritual/fixtures.js';
import type { ObsessionGraphOutput } from '#lib/story-modules/modules/obsession-graph/contract.js';
import type { BingeDebtLedgerOutput } from '#lib/story-modules/modules/binge-debt-ledger/contract.js';
import type { CliffhangerFuturesOutput } from '#lib/story-modules/modules/cliffhanger-futures/contract.js';
import type { CouncilReviewOutput } from '#lib/story-modules/modules/council-review/contract.js';
import type { TropeMutationLabOutput } from '#lib/story-modules/modules/trope-mutation-lab/contract.js';

const generatedAt = '2026-05-29T11:08:00.000Z';
const requestedAt = '2026-05-29T11:08:01.000Z';

class FakeStoryModuleProvider implements StoryModuleProvider {
	readonly requests: StoryModuleProviderRequest[] = [];
	private readonly results: StoryModuleProviderResult[];

	constructor(result: StoryModuleProviderResult | StoryModuleProviderResult[]) {
		this.results = Array.isArray(result) ? result : [result];
	}

	async generateModuleJson(
		request: StoryModuleProviderRequest
	): Promise<StoryModuleProviderResult> {
		const result = this.results[this.requests.length];
		this.requests.push(request);

		if (!result) {
			throw new Error(`No fake provider result configured for request ${this.requests.length}.`);
		}

		return result;
	}
}

describe('run live story studio', () => {
	it('returns accepted cold-open, debt-ledger, cliffhanger, and trope artifacts', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(earTestFixtureOutput)),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput)),
			providerSuccess(JSON.stringify(validTropeMutationLabOutput)),
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput)),
			providerSuccess(JSON.stringify(validCouncilReviewOutput))
		]);
		const result = await runUseCase(provider);

		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.generationMode).toBe('live-ai');
			expect(result.data.mode).toBe('production');
			expect(result.data.requestedAt).toBe(requestedAt);
			expect(result.data.artifacts.map((artifact) => artifact.id)).toEqual(
				storyStudioRunPlan.map((step) => step.id)
			);
			expect(artifactById(result.data.artifacts, 'cold-open-lab').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'cold-open-lab').result?.output).toMatchObject({
				winnerId: 'court-name-theft'
			});
			expect(artifactById(result.data.artifacts, 'obsession-graph').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'obsession-graph').result?.output).toMatchObject({
				winnerId: 'erasure-bargain'
			});
			expect(artifactById(result.data.artifacts, 'binge-debt-ledger').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'binge-debt-ledger').result?.output).toMatchObject(
				{
					openedDebts: expect.arrayContaining([expect.objectContaining({ id: 'debt-stolen-name' })])
				}
			);
			expect(artifactById(result.data.artifacts, 'drop-off-simulator').status).toBe('accepted');
			expect(
				artifactById(result.data.artifacts, 'drop-off-simulator').result?.output
			).toMatchObject({
				minute: 'the first minute'
			});
			expect(artifactById(result.data.artifacts, 'ear-test').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'ear-test').result?.output).toMatchObject({
				quotedLine: earTestFixtureOutput.quotedLine
			});
			expect(artifactById(result.data.artifacts, 'cliffhanger-futures').status).toBe('accepted');
			expect(
				artifactById(result.data.artifacts, 'cliffhanger-futures').result?.output
			).toMatchObject({
				recommendationId: 'enemy-knows-name'
			});
			expect(artifactById(result.data.artifacts, 'repeatable-ritual').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'repeatable-ritual').result?.output).toMatchObject(
				{
					ritual: repeatableRitualFixtureOutput.ritual
				}
			);
			expect(artifactById(result.data.artifacts, 'trope-mutation-lab').status).toBe('accepted');
			expect(
				artifactById(result.data.artifacts, 'trope-mutation-lab').result?.output
			).toMatchObject({
				sceneProof: expect.stringContaining('court trial')
			});
			expect(artifactById(result.data.artifacts, 'council-review').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'council-review').result?.output).toMatchObject({
				greenlight: 'ready-for-demo'
			});
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 9,
				failed: 0,
				locked: 0
			});
			expect(result.data.contestFreshness).toMatchObject({
				source: 'curated',
				status: 'fresh',
				retrievedAt: '2026-05-29T16:00:00.000Z',
				staleAfter: '2026-06-05T16:00:00.000Z'
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual(
			storyStudioRunPlan.filter((step) => step.availability === 'live').map((step) => step.id)
		);
		const councilRequest = provider.requests.find(
			(request) => request.moduleId === 'council-review'
		);
		const councilInput = JSON.stringify(councilRequest?.input);
		expect(councilInput).toContain('obsession-graph');
		expect(councilInput).toContain('loving the person who benefited from her erasure');
		expect(councilInput).toContain('drop-off-simulator');
		expect(councilInput).toContain(dropOffSimulatorFixtureOutput.reason);
		expect(councilInput).toContain('ear-test');
		expect(councilInput).toContain(earTestFixtureOutput.reason);
		expect(councilInput).toContain('repeatable-ritual');
		expect(councilInput).toContain(repeatableRitualFixtureOutput.ritual);
		expect(councilInput).not.toContain('not shipped yet');
	});

	it('rejects invalid forge requests before calling the provider', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(validColdOpenOutput))
		);
		const result = await runUseCase(provider, {
			...defaultForgeRequest,
			seed: {
				...defaultForgeRequest.seed,
				protagonistName: ''
			}
		});

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error.code).toBe('CONTRACT_INVALID');
			expect(result.error.issues?.map((issue) => issue.field)).toContain('seed.protagonistName');
		}
		expect(provider.requests).toHaveLength(0);
	});

	it('returns contest-not-found before calling the provider', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(validColdOpenOutput))
		);
		const result = await runUseCase(provider, {
			...defaultForgeRequest,
			contestId: 'missing-contest' as typeof defaultForgeRequest.contestId
		});

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error.code).toBe('CONTEST_NOT_FOUND');
		}
		expect(provider.requests).toHaveLength(0);
	});

	it('surfaces provider failure as a failed cold-open artifact without fixture fallback', async () => {
		const provider = new FakeStoryModuleProvider([
			providerFailure('PROVIDER_UNAVAILABLE', 'XAI_API_KEY is not configured.'),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput))
		]);
		const result = await runUseCase(provider);

		expect(result.success).toBe(true);
		if (result.success) {
			const coldOpen = artifactById(result.data.artifacts, 'cold-open-lab');

			expect(coldOpen.status).toBe('failed');
			expect(coldOpen.result?.output).toBeUndefined();
			expect(coldOpen.issues.map((issue) => issue.code)).toContain('PROVIDER_UNAVAILABLE');
			expect(artifactById(result.data.artifacts, 'obsession-graph').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'drop-off-simulator')).toMatchObject({
				status: 'locked',
				summary: 'Drop-off simulator is locked until a cold-open artifact is accepted.'
			});
			expect(artifactById(result.data.artifacts, 'ear-test')).toMatchObject({
				status: 'locked',
				summary: 'Ear test is locked until a cold-open artifact is accepted.'
			});
			expect(artifactById(result.data.artifacts, 'binge-debt-ledger').status).toBe('locked');
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 1,
				failed: 1,
				locked: 7
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph'
		]);
	});

	it('locks deselected live mechanisms before spending provider calls', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(earTestFixtureOutput))
		]);
		const result = await runUseCase(provider, {
			...defaultForgeRequest,
			selectedMechanisms: [
				'retention-black-box',
				'desire-lattice',
				'audio-mouthfeel',
				'cold-open-split-test'
			]
		});

		expect(result.success).toBe(true);
		if (result.success) {
			expect(artifactById(result.data.artifacts, 'cold-open-lab').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'obsession-graph').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'drop-off-simulator').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'ear-test').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'binge-debt-ledger').status).toBe('locked');
			expect(artifactById(result.data.artifacts, 'binge-debt-ledger').nextAction).toMatchObject({
				label: 'Select binge debt ledger'
			});
			expect(artifactById(result.data.artifacts, 'cliffhanger-futures').status).toBe('locked');
			expect(artifactById(result.data.artifacts, 'cliffhanger-futures').nextAction).toMatchObject({
				label: 'Select cliffhanger futures'
			});
			expect(artifactById(result.data.artifacts, 'trope-mutation-lab').status).toBe('locked');
			expect(artifactById(result.data.artifacts, 'trope-mutation-lab').nextAction).toMatchObject({
				label: 'Select trope mutation lab'
			});
			expect(artifactById(result.data.artifacts, 'council-review').status).toBe('locked');
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 4,
				failed: 0,
				locked: 5
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'drop-off-simulator',
			'ear-test'
		]);
	});

	it('does not call the provider when a saved step mechanism is deselected', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(validColdOpenOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const studio = new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{
				now: () => new Date(requestedAt)
			}
		);
		const artifact = await studio.runSavedStep({
			artifactId: 'cold-open-lab',
			request: {
				...defaultForgeRequest,
				selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
					(id) => id !== 'cold-open-split-test'
				)
			},
			brief,
			artifacts: []
		});

		expect(artifact.status).toBe('locked');
		expect(provider.requests).toHaveLength(0);
	});

	it('does not call a provider when the selected live module is still waiting on a cold open', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(validColdOpenOutput))
		);
		const result = await runUseCase(provider, {
			...defaultForgeRequest,
			selectedMechanisms: [
				'retention-black-box',
				'audio-mouthfeel',
				'serial-dna',
				'binge-debt-ledger'
			]
		});

		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.artifacts.every((artifact) => artifact.status === 'locked')).toBe(true);
			expect(artifactById(result.data.artifacts, 'cold-open-lab').nextAction).toMatchObject({
				label: 'Select cold-open split test'
			});
			expect(artifactById(result.data.artifacts, 'drop-off-simulator')).toMatchObject({
				status: 'locked',
				summary: 'Drop-off simulator is locked until a cold-open artifact is accepted.'
			});
			expect(artifactById(result.data.artifacts, 'ear-test')).toMatchObject({
				status: 'locked',
				summary: 'Ear test is locked until a cold-open artifact is accepted.'
			});
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 0,
				failed: 0,
				locked: 9
			});
		}
		expect(provider.requests).toHaveLength(0);
	});

	it('locks the next artifact before provider execution when request budget is low', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(validColdOpenOutput))
		);
		let clockCalls = 0;
		const result = await runUseCase(provider, defaultForgeRequest, {
			maxRunDurationMs: 285_000,
			minimumRemainingMsBeforeProviderCall: 70_000,
			nowMs: () => {
				clockCalls += 1;
				return clockCalls <= 2 ? 0 : 250_000;
			}
		});

		expect(result.success).toBe(true);
		if (result.success) {
			expect(artifactById(result.data.artifacts, 'cold-open-lab').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'binge-debt-ledger')).toMatchObject({
				id: 'binge-debt-ledger',
				status: 'locked',
				nextAction: {
					label: 'Retry Story Studio',
					retryable: true
				}
			});
			expect(artifactById(result.data.artifacts, 'binge-debt-ledger').summary).toContain(
				'live request budget'
			);
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 1,
				failed: 0,
				locked: 8
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual(['cold-open-lab']);
	});

	it('surfaces binge-debt provider failure as a failed artifact without fixture fallback', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerFailure('PROVIDER_TIMEOUT', 'The fake provider timed out.'),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(earTestFixtureOutput))
		]);
		const result = await runUseCase(provider);

		expect(result.success).toBe(true);
		if (result.success) {
			const bingeDebt = artifactById(result.data.artifacts, 'binge-debt-ledger');

			expect(bingeDebt.status).toBe('failed');
			expect(bingeDebt.result?.output).toBeUndefined();
			expect(bingeDebt.issues.map((issue) => issue.code)).toContain('PROVIDER_TIMEOUT');
			expect(artifactById(result.data.artifacts, 'drop-off-simulator').status).toBe('accepted');
			expect(artifactById(result.data.artifacts, 'ear-test').status).toBe('accepted');
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 4,
				failed: 1,
				locked: 4
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test'
		]);
	});

	it('surfaces cliffhanger provider failure as a failed artifact without fixture fallback', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(earTestFixtureOutput)),
			providerFailure('PROSE_QUALITY_REJECTION', 'The fake provider produced a fake cliffhanger.')
		]);
		const result = await runUseCase(provider);

		expect(result.success).toBe(true);
		if (result.success) {
			const cliffhanger = artifactById(result.data.artifacts, 'cliffhanger-futures');

			expect(cliffhanger.status).toBe('failed');
			expect(cliffhanger.result?.output).toBeUndefined();
			expect(cliffhanger.issues.map((issue) => issue.code)).toContain('PROSE_QUALITY_REJECTION');
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 5,
				failed: 1,
				locked: 3
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test',
			'cliffhanger-futures'
		]);
	});

	it('surfaces trope provider failure as a failed artifact without fixture fallback', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(earTestFixtureOutput)),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput)),
			providerFailure('SCHEMA_VALIDATION_FAILED', 'The fake provider returned a weak trope.'),
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput))
		]);
		const result = await runUseCase(provider);

		expect(result.success).toBe(true);
		if (result.success) {
			const trope = artifactById(result.data.artifacts, 'trope-mutation-lab');

			expect(trope.status).toBe('failed');
			expect(trope.result?.output).toBeUndefined();
			expect(trope.issues.map((issue) => issue.code)).toContain('SCHEMA_VALIDATION_FAILED');
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 7,
				failed: 1,
				locked: 1
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test',
			'cliffhanger-futures',
			'trope-mutation-lab',
			'repeatable-ritual'
		]);
	});

	it('surfaces council provider failure as a failed artifact without fixture fallback', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(earTestFixtureOutput)),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput)),
			providerSuccess(JSON.stringify(validTropeMutationLabOutput)),
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput)),
			providerFailure('PROVIDER_TIMEOUT', 'The fake council provider timed out.')
		]);
		const result = await runUseCase(provider);

		expect(result.success).toBe(true);
		if (result.success) {
			const council = artifactById(result.data.artifacts, 'council-review');

			expect(council.status).toBe('failed');
			expect(council.result?.output).toBeUndefined();
			expect(council.issues.map((issue) => issue.code)).toContain('PROVIDER_TIMEOUT');
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 8,
				failed: 1,
				locked: 0
			});
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test',
			'cliffhanger-futures',
			'trope-mutation-lab',
			'repeatable-ritual',
			'council-review'
		]);
	});

	it('surfaces a missing cold-open module as a failed artifact without provider calls', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(validColdOpenOutput))
		);
		const registry = createStoryModuleRegistry(
			defaultStoryModules.filter((module) => module.id !== 'cold-open-lab')
		);
		const result = await new RunLiveStoryStudio(
			new InMemoryContestResearchRepository(),
			provider,
			registry,
			{ now: () => new Date(requestedAt) }
		).run({
			...defaultForgeRequest,
			selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
				(id) => id !== 'desire-lattice'
			)
		});

		expect(result.success).toBe(true);
		if (result.success) {
			expect(artifactById(result.data.artifacts, 'cold-open-lab')).toMatchObject({
				id: 'cold-open-lab',
				status: 'failed',
				summary: 'Cold Open Lab is not registered, so Story Studio cannot run it.'
			});
			expect(
				artifactById(result.data.artifacts, 'cold-open-lab').issues.map((issue) => issue.code)
			).toContain('MODULE_NOT_REGISTERED');
			expectNotShippedCards(result.data.artifacts);
			expect(result.data.qualitySummary).toMatchObject({
				accepted: 0,
				failed: 1,
				locked: 8
			});
		}
		expect(provider.requests).toHaveLength(0);
	});

	it('sends the pinned brief version, rules, confidence, and freshness to the model', async () => {
		const provider = new FakeStoryModuleProvider(
			providerFailure('PROVIDER_UNAVAILABLE', 'Stopped before a second module.')
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		expect(brief).toBeDefined();
		if (!brief) return;
		const pinnedBrief = { ...brief, versionId: 'pin-under-test' };
		const result = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{
				now: () => new Date('2026-12-13T18:00:00.000Z')
			}
		).run(
			{
				...defaultForgeRequest,
				selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
					(id) => id !== 'desire-lattice'
				)
			},
			{
				requestId: 'submission-1',
				lane: pinnedBrief.id,
				versionId: pinnedBrief.versionId,
				brief: pinnedBrief
			}
		);

		expect(result.success).toBe(true);
		if (!result.success) return;
		expect(result.data.pinnedBriefVersionId).toBe('pin-under-test');
		expect(result.data.contestFreshness.status).toBe('stale');
		const request = provider.requests[0];
		const promptText = request?.messages.map((message) => message.content).join('\n') ?? '';
		expect(promptText).toContain('pin-under-test');
		expect(promptText).toContain('applicableRules');
		expect(promptText).toContain('sourceConfidence');
		expect(promptText).toContain('"status": "stale"');
		expect(promptText).toContain('Do not invent a deadline or a prize');
		expect(promptText).not.toMatch(/deadline":/i);
		expect(request?.input.contestBriefVersionId).toBe('pin-under-test');
		expect(
			artifactById(result.data.artifacts, 'cold-open-lab').provenance?.sourceContestBriefVersion
		).toBe('pin-under-test');
	});

	it('turns an obsession graph provider failure into a failed step and leaves the other steps pending', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerFailure('PROVIDER_UNAVAILABLE', 'The obsession graph provider failed.')
		]);
		const research = new InMemoryContestResearchRepository();
		const studio = new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{
				now: () => new Date(requestedAt),
				nowMs: () => new Date(requestedAt).getTime()
			}
		);
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
		const started = await startStoryRun({
			identity: { status: 'signed-in', userId },
			clientAddress: undefined,
			deniedAttemptKey: 'denied',
			verifyAccessCode: () => undefined,
			quota: { port: quota },
			briefs: { port: new InMemoryContestBriefStore() },
			runs: { port: runs },
			request: defaultForgeRequest,
			modelId: 'grok-4.7',
			provider: 'xai',
			submissionKey: randomUUID(),
			now: new Date(requestedAt)
		});
		if (!started.ok || !started.exposed) {
			throw new Error(started.ok ? 'missing stored run' : started.failure.error.message);
		}

		const advanced = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget: { maxRunDurationMs: 285_000, minimumRemainingMs: 70_000 },
			nowMs: () => new Date(requestedAt).getTime(),
			runStep: ({ run, stepId, budgetStartedAtMs }) =>
				studio.runSavedStep({
					artifactId: stepId,
					request: run.request,
					brief: run.brief,
					artifacts: run.steps.map((step) => step.artifact),
					budgetStartedAtMs
				})
		});

		expect(advanced.ok).toBe(true);
		if (!advanced.ok) return;
		const graph = advanced.run.steps.find((step) => step.id === 'obsession-graph');
		expect(graph?.status).toBe('failed');
		expect(graph?.artifact.result?.output).toBeUndefined();
		expect(graph?.artifact.summary).not.toContain('erasure');
		for (const id of [
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test',
			'cliffhanger-futures',
			'trope-mutation-lab',
			'council-review'
		] as const) {
			expect(advanced.run.steps.find((step) => step.id === id)?.status).toBe('pending');
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph'
		]);
		expect(provider.requests).toHaveLength(2);
		expect(JSON.stringify(provider.requests[1]?.input)).not.toContain('coldOpen');
		expect(provider.requests[1]?.input.emotionalPromise).toBe(
			defaultForgeRequest.seed.emotionalPromise
		);
		expect(provider.requests[1]?.input.tabooLever).toBe(defaultForgeRequest.seed.tabooLever);
	});

	it('keeps the drop-off simulator locked and makes no provider call without an accepted cold open', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'drop-off-simulator',
			request: defaultForgeRequest,
			brief,
			artifacts: []
		});

		expect(artifact).toMatchObject({
			status: 'locked',
			summary: 'Drop-off simulator is locked until a cold-open artifact is accepted.'
		});
		expect(artifact.result).toBeUndefined();
		expect(provider.requests).toHaveLength(0);
	});

	it('keeps the drop-off simulator locked when its mechanism is off', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'drop-off-simulator',
			request: {
				...defaultForgeRequest,
				selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
					(id) => id !== 'retention-black-box'
				)
			},
			brief,
			artifacts: [acceptedColdOpen(validColdOpenOutput)]
		});

		expect(artifact.status).toBe('locked');
		expect(artifact.summary).toContain('mechanism is not selected');
		expect(provider.requests).toHaveLength(0);
	});

	it('names a minute that appears in the accepted cold open', async () => {
		const spoken =
			'At minute three, Mara Vey loses her public name in court because her lover prices the stolen crown debt.';
		const coldOpen = {
			...validColdOpenOutput,
			variants: validColdOpenOutput.variants.map((variant, index) =>
				index === 0
					? {
							...variant,
							text: spoken
						}
					: variant
			)
		};
		const quotedDropOff = {
			...minuteThreeDropOffOutput,
			precedingSentence: spoken
		};
		const provider = new FakeStoryModuleProvider(providerSuccess(JSON.stringify(quotedDropOff)));
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'drop-off-simulator',
			request: defaultForgeRequest,
			brief,
			artifacts: [acceptedColdOpen(coldOpen)]
		});
		const output = artifact.result?.output;
		const minute =
			output &&
			typeof output === 'object' &&
			'minute' in output &&
			typeof output.minute === 'string'
				? output.minute
				: '';
		const precedingSentence =
			output &&
			typeof output === 'object' &&
			'precedingSentence' in output &&
			typeof output.precedingSentence === 'string'
				? output.precedingSentence
				: '';
		const opening = String(provider.requests[0]?.input.opening ?? '');

		expect(artifact.status).toBe('accepted');
		expect(opening.toLowerCase()).toContain('minute three');
		expect(minute.toLowerCase()).toContain('minute three');
		expect(opening.toLowerCase()).toContain(minute.toLowerCase());
		expect(precedingSentence).toBe(spoken);
		expect(opening).toContain(precedingSentence);
		expect(provider.requests).toHaveLength(1);
		expect(provider.requests[0]?.moduleId).toBe('drop-off-simulator');
	});

	it('turns a drop-off provider failure into a failed step and leaves the other steps pending', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerFailure('PROVIDER_UNAVAILABLE', 'The drop-off provider failed.')
		]);
		const research = new InMemoryContestResearchRepository();
		const studio = new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{
				now: () => new Date(requestedAt),
				nowMs: () => new Date(requestedAt).getTime()
			}
		);
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
		const started = await startStoryRun({
			identity: { status: 'signed-in', userId },
			clientAddress: undefined,
			deniedAttemptKey: 'denied',
			verifyAccessCode: () => undefined,
			quota: { port: quota },
			briefs: { port: new InMemoryContestBriefStore() },
			runs: { port: runs },
			request: defaultForgeRequest,
			modelId: 'grok-4.7',
			provider: 'xai',
			submissionKey: randomUUID(),
			now: new Date(requestedAt)
		});
		if (!started.ok || !started.exposed) {
			throw new Error(started.ok ? 'missing stored run' : started.failure.error.message);
		}

		const advance = () =>
			advanceStoryRun({
				runs,
				runId: started.run.id,
				userId,
				presentedToken: started.cookieToken ?? null,
				budget: { maxRunDurationMs: 285_000, minimumRemainingMs: 70_000 },
				nowMs: () => new Date(requestedAt).getTime(),
				runStep: ({ run, stepId, budgetStartedAtMs }) =>
					studio.runSavedStep({
						artifactId: stepId,
						request: run.request,
						brief: run.brief,
						artifacts: run.steps.map((step) => step.artifact),
						budgetStartedAtMs
					})
			});

		const first = await advance();
		expect(first.ok).toBe(true);
		const advanced = await advance();

		expect(advanced.ok).toBe(true);
		if (!advanced.ok) return;
		const dropOff = advanced.run.steps.find((step) => step.id === 'drop-off-simulator');
		expect(dropOff?.status).toBe('failed');
		expect(dropOff?.artifact.result?.output).toBeUndefined();
		expect(dropOff?.artifact.summary).not.toContain('stolen crown');
		expect(advanced.run.steps.find((step) => step.id === 'binge-debt-ledger')?.status).toBe(
			'accepted'
		);
		for (const id of [
			'ear-test',
			'cliffhanger-futures',
			'trope-mutation-lab',
			'council-review'
		] as const) {
			expect(advanced.run.steps.find((step) => step.id === id)?.status).toBe('pending');
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator'
		]);
		expect(provider.requests).toHaveLength(4);
	});

	it('keeps the ear test locked and makes no provider call without an accepted cold open', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(earTestFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'ear-test',
			request: defaultForgeRequest,
			brief,
			artifacts: []
		});

		expect(artifact).toMatchObject({
			status: 'locked',
			summary: 'Ear test is locked until a cold-open artifact is accepted.'
		});
		expect(artifact.result).toBeUndefined();
		expect(provider.requests).toHaveLength(0);
	});

	it('keeps the ear test locked when its mechanism is off', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(earTestFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'ear-test',
			request: {
				...defaultForgeRequest,
				selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
					(id) => id !== 'audio-mouthfeel'
				)
			},
			brief,
			artifacts: [acceptedColdOpen(validColdOpenOutput)]
		});

		expect(artifact.status).toBe('locked');
		expect(artifact.summary).toContain('mechanism is not selected');
		expect(provider.requests).toHaveLength(0);
	});

	it('quotes a line from the accepted cold open', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(earTestFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'ear-test',
			request: defaultForgeRequest,
			brief,
			artifacts: [acceptedColdOpen(validColdOpenOutput)]
		});
		const output = artifact.result?.output;
		const quotedLine =
			output &&
			typeof output === 'object' &&
			'quotedLine' in output &&
			typeof output.quotedLine === 'string'
				? output.quotedLine
				: '';
		const opening = String(provider.requests[0]?.input.opening ?? '');
		const spoken = validColdOpenOutput.variants[0]?.text ?? '';

		expect(artifact.status).toBe('accepted');
		expect(opening).toBe(spoken);
		expect(opening).not.toContain(validColdOpenOutput.variants[0]?.firstMinuteQuestion);
		expect(quotedLine).toBe(spoken);
		expect(opening).toContain(quotedLine);
		expect(provider.requests).toHaveLength(1);
		expect(provider.requests[0]?.moduleId).toBe('ear-test');
	});

	it('rejects a quoted line that is not in the accepted cold open', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(paraphrasedEarTestOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'ear-test',
			request: defaultForgeRequest,
			brief,
			artifacts: [acceptedColdOpen(validColdOpenOutput)]
		});

		expect(artifact.status).toBe('failed');
		expect(artifact.result?.output).toBeUndefined();
		expect(artifact.issues.map((issue) => issue.message).join(' ')).toContain(
			'quoted line does not occur in the accepted cold open'
		);
		expect(provider.requests).toHaveLength(1);
	});

	it('turns an ear-test provider failure into a failed step and leaves the other steps pending', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerFailure('PROVIDER_UNAVAILABLE', 'The ear test provider failed.'),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput))
		]);
		const research = new InMemoryContestResearchRepository();
		const studio = new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{
				now: () => new Date(requestedAt),
				nowMs: () => new Date(requestedAt).getTime()
			}
		);
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
		const started = await startStoryRun({
			identity: { status: 'signed-in', userId },
			clientAddress: undefined,
			deniedAttemptKey: 'denied',
			verifyAccessCode: () => undefined,
			quota: { port: quota },
			briefs: { port: new InMemoryContestBriefStore() },
			runs: { port: runs },
			request: defaultForgeRequest,
			modelId: 'grok-4.7',
			provider: 'xai',
			submissionKey: randomUUID(),
			now: new Date(requestedAt)
		});
		if (!started.ok || !started.exposed) {
			throw new Error(started.ok ? 'missing stored run' : started.failure.error.message);
		}

		const advance = () =>
			advanceStoryRun({
				runs,
				runId: started.run.id,
				userId,
				presentedToken: started.cookieToken ?? null,
				budget: { maxRunDurationMs: 285_000, minimumRemainingMs: 70_000 },
				nowMs: () => new Date(requestedAt).getTime(),
				runStep: ({ run, stepId, budgetStartedAtMs }) =>
					studio.runSavedStep({
						artifactId: stepId,
						request: run.request,
						brief: run.brief,
						artifacts: run.steps.map((step) => step.artifact),
						budgetStartedAtMs
					})
			});

		const first = await advance();
		expect(first.ok).toBe(true);
		const second = await advance();
		expect(second.ok).toBe(true);
		const advanced = await advance();

		expect(advanced.ok).toBe(true);
		if (!advanced.ok) return;
		const earTest = advanced.run.steps.find((step) => step.id === 'ear-test');
		expect(earTest?.status).toBe('failed');
		expect(earTest?.artifact.result?.output).toBeUndefined();
		expect(earTest?.artifact.summary).not.toContain('no breath left');
		expect(advanced.run.steps.find((step) => step.id === 'cliffhanger-futures')?.status).toBe(
			'accepted'
		);
		for (const id of ['trope-mutation-lab', 'repeatable-ritual', 'council-review'] as const) {
			expect(advanced.run.steps.find((step) => step.id === id)?.status).toBe('pending');
		}
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test',
			'cliffhanger-futures'
		]);
		expect(provider.requests).toHaveLength(6);
	});

	it('uses an accepted obsession graph in the repeatable ritual', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'repeatable-ritual',
			request: defaultForgeRequest,
			brief,
			artifacts: [
				acceptedColdOpen(validColdOpenOutput),
				acceptedEndings(validCliffhangerFuturesOutput),
				acceptedGraph(obsessionGraphFixtureOutput)
			]
		});
		const graph = provider.requests[0]?.input.graph;

		expect(artifact.status).toBe('accepted');
		expect(provider.requests).toHaveLength(1);
		expect(provider.requests[0]?.moduleId).toBe('repeatable-ritual');
		expect(provider.requests[0]?.input.opening).toBe(validColdOpenOutput.variants[0]?.text);
		expect(String(provider.requests[0]?.input.endings)).toContain(
			validCliffhangerFuturesOutput.candidates[0]?.text
		);
		expect(graph).toEqual({
			desire: repeatableRitualGraph.desire,
			cost: repeatableRitualGraph.cost,
			nodes: obsessionGraphFixtureOutput.nodes.map((node) => ({
				name: node.name,
				wants: node.wants,
				punishedFor: node.punishedFor
			}))
		});
	});

	it('runs the repeatable ritual from the cold open and the endings without inventing a graph', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(repeatableRitualOutputWithoutGraph))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'repeatable-ritual',
			request: defaultForgeRequest,
			brief,
			artifacts: [
				acceptedColdOpen(validColdOpenOutput),
				acceptedEndings(validCliffhangerFuturesOutput)
			]
		});
		const input = provider.requests[0]?.input;
		const serialized = JSON.stringify(input);

		expect(artifact.status).toBe('accepted');
		expect(provider.requests).toHaveLength(1);
		expect(input?.opening).toBe(validColdOpenOutput.variants[0]?.text);
		expect(String(input?.endings)).toContain(validCliffhangerFuturesOutput.candidates[0]?.text);
		expect(input && 'graph' in input).toBe(false);
		expect(serialized).not.toContain(repeatableRitualGraph.desire);
		expect(serialized).not.toContain('"nodes"');
	});

	it('keeps the repeatable ritual locked and makes no provider call without an accepted cold open', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'repeatable-ritual',
			request: defaultForgeRequest,
			brief,
			artifacts: [acceptedEndings(validCliffhangerFuturesOutput)]
		});

		expect(artifact).toMatchObject({
			status: 'locked',
			summary: 'Repeatable ritual is locked until a cold-open artifact is accepted.'
		});
		expect(artifact.result).toBeUndefined();
		expect(provider.requests).toHaveLength(0);
	});

	it('keeps the repeatable ritual locked and makes no provider call without accepted endings', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'repeatable-ritual',
			request: defaultForgeRequest,
			brief,
			artifacts: [acceptedColdOpen(validColdOpenOutput), acceptedGraph(obsessionGraphFixtureOutput)]
		});

		expect(artifact).toMatchObject({
			status: 'locked',
			summary: 'Repeatable ritual is locked until an endings artifact is accepted.'
		});
		expect(artifact.result).toBeUndefined();
		expect(provider.requests).toHaveLength(0);
	});

	it('keeps the repeatable ritual locked when its mechanism is off', async () => {
		const provider = new FakeStoryModuleProvider(
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput))
		);
		const research = new InMemoryContestResearchRepository();
		const brief = research.findById(defaultForgeRequest.contestId);
		if (!brief) throw new Error('missing brief');
		const artifact = await new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{ now: () => new Date(requestedAt) }
		).runSavedStep({
			artifactId: 'repeatable-ritual',
			request: {
				...defaultForgeRequest,
				selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
					(id) => id !== 'serial-dna'
				)
			},
			brief,
			artifacts: [
				acceptedColdOpen(validColdOpenOutput),
				acceptedEndings(validCliffhangerFuturesOutput),
				acceptedGraph(obsessionGraphFixtureOutput)
			]
		});

		expect(artifact.status).toBe('locked');
		expect(artifact.summary).toContain('mechanism is not selected');
		expect(provider.requests).toHaveLength(0);
	});

	it('turns a repeatable-ritual provider failure into a failed step and leaves the other steps pending', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(earTestFixtureOutput)),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput)),
			providerSuccess(JSON.stringify(validTropeMutationLabOutput)),
			providerFailure('PROVIDER_UNAVAILABLE', 'The repeatable ritual provider failed.')
		]);
		const research = new InMemoryContestResearchRepository();
		const studio = new RunLiveStoryStudio(
			research,
			provider,
			createStoryModuleRegistry(defaultStoryModules),
			{
				now: () => new Date(requestedAt),
				nowMs: () => new Date(requestedAt).getTime()
			}
		);
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
		const started = await startStoryRun({
			identity: { status: 'signed-in', userId },
			clientAddress: undefined,
			deniedAttemptKey: 'denied',
			verifyAccessCode: () => undefined,
			quota: { port: quota },
			briefs: { port: new InMemoryContestBriefStore() },
			runs: { port: runs },
			request: defaultForgeRequest,
			modelId: 'grok-4.7',
			provider: 'xai',
			submissionKey: randomUUID(),
			now: new Date(requestedAt)
		});
		if (!started.ok || !started.exposed) {
			throw new Error(started.ok ? 'missing stored run' : started.failure.error.message);
		}

		const advance = () =>
			advanceStoryRun({
				runs,
				runId: started.run.id,
				userId,
				presentedToken: started.cookieToken ?? null,
				budget: { maxRunDurationMs: 285_000, minimumRemainingMs: 70_000 },
				nowMs: () => new Date(requestedAt).getTime(),
				runStep: ({ run, stepId, budgetStartedAtMs }) =>
					studio.runSavedStep({
						artifactId: stepId,
						request: run.request,
						brief: run.brief,
						artifacts: run.steps.map((step) => step.artifact),
						budgetStartedAtMs
					})
			});

		expect((await advance()).ok).toBe(true);
		expect((await advance()).ok).toBe(true);
		expect((await advance()).ok).toBe(true);
		const advanced = await advance();

		expect(advanced.ok).toBe(true);
		if (!advanced.ok) return;
		const ritual = advanced.run.steps.find((step) => step.id === 'repeatable-ritual');
		expect(ritual?.status).toBe('failed');
		expect(ritual?.artifact.result?.output).toBeUndefined();
		expect(ritual?.artifact.summary).not.toContain('erasure debt');
		expect(advanced.run.steps.find((step) => step.id === 'trope-mutation-lab')?.status).toBe(
			'accepted'
		);
		expect(advanced.run.steps.find((step) => step.id === 'council-review')?.status).toBe('pending');
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test',
			'cliffhanger-futures',
			'trope-mutation-lab',
			'repeatable-ritual'
		]);
		expect(provider.requests).toHaveLength(8);
	});

	it('runs council from the original four artifacts when the four new tools are locked', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput)),
			providerSuccess(JSON.stringify(validTropeMutationLabOutput)),
			providerSuccess(JSON.stringify(validCouncilReviewOutput))
		]);
		const result = await runUseCase(provider, {
			...defaultForgeRequest,
			selectedMechanisms: [
				'cold-open-split-test',
				'binge-debt-ledger',
				'cliffhanger-futures',
				'trope-mutation-lab'
			]
		});

		expect(result.success).toBe(true);
		if (!result.success) return;
		expect(artifactById(result.data.artifacts, 'council-review').status).toBe('accepted');
		for (const id of [
			'obsession-graph',
			'drop-off-simulator',
			'ear-test',
			'repeatable-ritual'
		] as const) {
			const artifact = artifactById(result.data.artifacts, id);
			expect(artifact.status).toBe('locked');
			expect(artifact.result?.output).toBeUndefined();
			expect(artifact.summary).toContain('mechanism is not selected');
		}
		const councilRequest = provider.requests.find(
			(request) => request.moduleId === 'council-review'
		);
		const councilText = [
			JSON.stringify(councilRequest?.input),
			...(councilRequest?.messages.map((message) => message.content) ?? [])
		].join('\n');
		expect(councilText).toContain('cold-open-lab');
		expect(councilText).toContain('binge-debt-ledger');
		expect(councilText).toContain('cliffhanger-futures');
		expect(councilText).toContain('trope-mutation-lab');
		expect(councilText).not.toContain('obsession-graph');
		expect(councilText).not.toContain('drop-off-simulator');
		expect(councilText).not.toContain('ear-test');
		expect(councilText).not.toContain('repeatable-ritual');
		expect(councilText).not.toContain('mechanism is not selected');
		expect(councilText).not.toContain('loving the person who benefited from her erasure');
		expect(councilText).not.toContain(earTestFixtureOutput.reason);
		expect(councilText).not.toContain(dropOffSimulatorFixtureOutput.reason);
		expect(councilText).not.toContain(repeatableRitualFixtureOutput.ritual);
		expect(provider.requests.map((request) => request.moduleId)).toEqual([
			'cold-open-lab',
			'binge-debt-ledger',
			'cliffhanger-futures',
			'trope-mutation-lab',
			'council-review'
		]);
	});

	it('includes an accepted obsession desire in council input without requiring the ear test', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerSuccess(JSON.stringify(dropOffSimulatorFixtureOutput)),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput)),
			providerSuccess(JSON.stringify(validTropeMutationLabOutput)),
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput)),
			providerSuccess(JSON.stringify(validCouncilReviewOutput))
		]);
		const result = await runUseCase(provider, {
			...defaultForgeRequest,
			selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
				(id) => id !== 'audio-mouthfeel'
			)
		});

		expect(result.success).toBe(true);
		if (!result.success) return;
		expect(artifactById(result.data.artifacts, 'obsession-graph').status).toBe('accepted');
		expect(artifactById(result.data.artifacts, 'ear-test').status).toBe('locked');
		expect(artifactById(result.data.artifacts, 'council-review').status).toBe('accepted');
		const councilRequest = provider.requests.find(
			(request) => request.moduleId === 'council-review'
		);
		const councilText = JSON.stringify(councilRequest?.input);
		expect(councilText).toContain('loving the person who benefited from her erasure');
		expect(councilText).toContain('obsession-graph');
		expect(councilText).not.toContain('ear-test');
		expect(councilText).not.toContain(earTestFixtureOutput.reason);
		expect(provider.requests.map((request) => request.moduleId)).not.toContain('ear-test');
	});

	it('records a failed drop-off and still accepts council without that prose', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(validColdOpenOutput)),
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validBingeDebtLedgerOutput)),
			providerFailure('PROVIDER_UNAVAILABLE', 'The drop-off provider failed.'),
			providerSuccess(JSON.stringify(earTestFixtureOutput)),
			providerSuccess(JSON.stringify(validCliffhangerFuturesOutput)),
			providerSuccess(JSON.stringify(validTropeMutationLabOutput)),
			providerSuccess(JSON.stringify(repeatableRitualFixtureOutput)),
			providerSuccess(JSON.stringify(validCouncilReviewOutput))
		]);
		const result = await runUseCase(provider);

		expect(result.success).toBe(true);
		if (!result.success) return;
		const dropOff = artifactById(result.data.artifacts, 'drop-off-simulator');
		expect(dropOff.status).toBe('failed');
		expect(dropOff.result?.output).toBeUndefined();
		expect(dropOff.issues.map((issue) => issue.code)).toContain('PROVIDER_UNAVAILABLE');
		expect(dropOff.summary).not.toContain('stolen crown');
		expect(dropOff.summary).not.toContain(dropOffSimulatorFixtureOutput.reason);
		expect(artifactById(result.data.artifacts, 'council-review').status).toBe('accepted');
		const councilRequest = provider.requests.find(
			(request) => request.moduleId === 'council-review'
		);
		const councilText = [
			JSON.stringify(councilRequest?.input),
			...(councilRequest?.messages.map((message) => message.content) ?? [])
		].join('\n');
		expect(councilText).not.toContain('drop-off-simulator');
		expect(councilText).not.toContain('The drop-off provider failed.');
		expect(councilText).not.toContain(dropOffSimulatorFixtureOutput.reason);
		expect(
			provider.requests.filter((request) => request.moduleId === 'council-review')
		).toHaveLength(1);
	});

	it('keeps the ear test and the drop-off simulator out of council input when the cold open is off', async () => {
		const provider = new FakeStoryModuleProvider([
			providerSuccess(JSON.stringify(obsessionGraphFixtureOutput)),
			providerSuccess(JSON.stringify(validCouncilReviewOutput))
		]);
		const result = await runUseCase(provider, {
			...defaultForgeRequest,
			selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
				(id) => id !== 'cold-open-split-test'
			)
		});

		expect(result.success).toBe(true);
		if (!result.success) return;
		expect(artifactById(result.data.artifacts, 'cold-open-lab').status).toBe('locked');
		expect(artifactById(result.data.artifacts, 'drop-off-simulator')).toMatchObject({
			status: 'locked',
			summary: 'Drop-off simulator is locked until a cold-open artifact is accepted.'
		});
		expect(artifactById(result.data.artifacts, 'ear-test')).toMatchObject({
			status: 'locked',
			summary: 'Ear test is locked until a cold-open artifact is accepted.'
		});
		expect(
			artifactById(result.data.artifacts, 'drop-off-simulator').result?.output
		).toBeUndefined();
		expect(artifactById(result.data.artifacts, 'ear-test').result?.output).toBeUndefined();
		expect(artifactById(result.data.artifacts, 'council-review').status).toBe('locked');
		expect(provider.requests.map((request) => request.moduleId)).not.toContain('council-review');
		expect(provider.requests.map((request) => request.moduleId)).not.toContain('ear-test');
		expect(provider.requests.map((request) => request.moduleId)).not.toContain(
			'drop-off-simulator'
		);
		for (const request of provider.requests) {
			const serialized = JSON.stringify(request.input);
			expect(serialized).not.toContain('ear-test');
			expect(serialized).not.toContain('drop-off-simulator');
			expect(serialized).not.toContain(earTestFixtureOutput.reason);
			expect(serialized).not.toContain(dropOffSimulatorFixtureOutput.reason);
		}
	});
});

function acceptedEndings(output: CliffhangerFuturesOutput): StoryStudioArtifact {
	return {
		id: 'cliffhanger-futures',
		label: 'Cliffhanger futures',
		status: 'accepted',
		summary: 'Accepted endings.',
		issues: [],
		availability: 'live',
		result: {
			moduleId: 'cliffhanger-futures',
			label: 'Cliffhanger Futures',
			category: 'retention',
			status: 'success',
			summary: 'Accepted endings.',
			issues: [],
			provenance: {
				moduleId: 'cliffhanger-futures',
				moduleVersion: '1.0.0',
				promptVersion: 'cliffhanger-futures.v1',
				provider: 'xai',
				model: 'fake-grok-4.20',
				mode: 'live',
				latencyMs: 1,
				sourceContestBriefId: 'medieval-fantasy',
				sourceContestBriefVersion: 'seed-2026-05-29',
				generatedAt
			},
			trackingEvents: [],
			output
		}
	};
}

function acceptedGraph(output: ObsessionGraphOutput): StoryStudioArtifact {
	return {
		id: 'obsession-graph',
		label: 'Obsession graph',
		status: 'accepted',
		summary: 'Accepted obsession graph.',
		issues: [],
		availability: 'live',
		result: {
			moduleId: 'obsession-graph',
			label: 'Obsession Graph',
			category: 'retention',
			status: 'success',
			summary: 'Accepted obsession graph.',
			issues: [],
			provenance: {
				moduleId: 'obsession-graph',
				moduleVersion: '1.0.0',
				promptVersion: 'obsession-graph.v1',
				provider: 'xai',
				model: 'fake-grok-4.20',
				mode: 'live',
				latencyMs: 1,
				sourceContestBriefId: 'medieval-fantasy',
				sourceContestBriefVersion: 'seed-2026-05-29',
				generatedAt
			},
			trackingEvents: [],
			output
		}
	};
}

function acceptedColdOpen(output: ColdOpenLabOutput): StoryStudioArtifact {
	return {
		id: 'cold-open-lab',
		label: 'Cold open lab',
		status: 'accepted',
		summary: 'Accepted cold open.',
		issues: [],
		availability: 'live',
		result: {
			moduleId: 'cold-open-lab',
			label: 'Cold Open Lab',
			category: 'acquisition',
			status: 'success',
			summary: 'Accepted cold open.',
			issues: [],
			provenance: {
				moduleId: 'cold-open-lab',
				moduleVersion: '1.0.0',
				promptVersion: 'cold-open-lab.v3',
				provider: 'xai',
				model: 'fake-grok-4.20',
				mode: 'live',
				latencyMs: 1,
				sourceContestBriefId: 'medieval-fantasy',
				sourceContestBriefVersion: 'seed-2026-05-29',
				generatedAt
			},
			trackingEvents: [],
			output
		}
	};
}

function artifactById(
	artifacts: StoryStudioArtifact[],
	id: StoryStudioArtifactId
): StoryStudioArtifact {
	const found = artifacts.find((artifact) => artifact.id === id);

	if (!found) {
		throw new Error(`Missing artifact ${id}`);
	}

	return found;
}

function expectNotShippedCards(artifacts: StoryStudioArtifact[]) {
	for (const step of storyStudioRunPlan.filter((item) => item.availability === 'not-shipped')) {
		const card = artifactById(artifacts, step.id);

		expect(card).toMatchObject({
			status: 'locked',
			availability: 'not-shipped',
			wave: step.wave
		});
		expect(card.summary).toBe(notShippedStoryStudioSummary(step));
		expect(card.result).toBeUndefined();
		expect(card.provenance).toBeUndefined();
		expect(card.nextAction?.retryable).toBe(false);
	}
}

async function runUseCase(
	provider: StoryModuleProvider,
	request = defaultForgeRequest,
	config: RunLiveStoryStudioConfig = {}
): Promise<Awaited<ReturnType<RunLiveStoryStudio['run']>>> {
	return new RunLiveStoryStudio(
		new InMemoryContestResearchRepository(),
		provider,
		createStoryModuleRegistry(defaultStoryModules),
		{ now: () => new Date(requestedAt), ...config }
	).run(request);
}

function providerSuccess(rawText: string): StoryModuleProviderResult {
	return {
		success: true,
		rawText,
		provider: 'xai',
		model: 'fake-grok-4.20',
		latencyMs: 147,
		generatedAt
	};
}

function providerFailure(
	code: Exclude<StoryModuleProviderResult, { success: true }>['code'],
	message: string
): StoryModuleProviderResult {
	return {
		success: false,
		code,
		message,
		provider: 'xai',
		model: 'fake-grok-4.20',
		latencyMs: 3,
		generatedAt
	};
}

const validColdOpenOutput: ColdOpenLabOutput = {
	variants: [
		{
			id: 'court-name-theft',
			text: 'Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt.',
			acquisitionStrategy: 'Public status wound before crown rules.',
			firstMinuteQuestion: 'What proof can force Mara to pay a debt everyone hears?',
			audioNote: 'Lead with the court, the lover, and the name loss.',
			rejectionRisk: 'low'
		},
		{
			id: 'lover-sentence',
			text: 'Mara Vey hears her execution sentence in the lover voice that erased her from the throne.',
			acquisitionStrategy: 'Relationship betrayal before lore.',
			firstMinuteQuestion: 'What clue proves the lover saved Mara only to collect a price?',
			audioNote: 'Keep execution, lover, and throne in the first breath.',
			rejectionRisk: 'medium'
		},
		{
			id: 'witness-crown',
			text: 'Mara Vey touches the crown and every witness remembers the vow she paid to hide.',
			acquisitionStrategy: 'Magic rule revealed through public shame.',
			firstMinuteQuestion: 'Which vow becomes the next episode cost?',
			audioNote: 'The witness chorus makes the reveal playable by ear.',
			rejectionRisk: 'medium'
		}
	],
	winnerId: 'court-name-theft',
	winnerRationale: 'Mara, the public shame, and the relationship betrayal are audible at once.',
	rejectionNotes: ['Do not explain crown lore before the court hears the accusation.']
};

const validBingeDebtLedgerOutput: BingeDebtLedgerOutput = {
	openedDebts: [
		{
			id: 'debt-stolen-name',
			label: 'Who profits when Mara Vey public name is stolen in court?',
			status: 'open',
			openedInEpisode: 1,
			payoffWindow: 'episodes 2-4',
			interest: 'Each public ceremony lets the false heir spend Mara name as a crown debt.'
		},
		{
			id: 'debt-lover-proof',
			label: 'Why does the lover protect Mara Vey after betraying her name?',
			status: 'open',
			openedInEpisode: 1,
			payoffWindow: 'episodes 2-3',
			interest: 'The relationship cost rises whenever the lover hides proof from the court.'
		}
	],
	paidDebts: [],
	staleDebts: [],
	payoffWindows: [
		{
			debtId: 'debt-stolen-name',
			episodeRange: 'episodes 2-4',
			requiredEscalation: 'A court witness uses Mara stolen name to collect a public price.'
		},
		{
			debtId: 'debt-lover-proof',
			episodeRange: 'episodes 2-3',
			requiredEscalation: 'The lover must protect Mara in public while denying trust in private.'
		}
	],
	auditorNote:
		'The ledger works because every open debt carries a public status wound or relationship price.'
};

const validCliffhangerFuturesOutput: CliffhangerFuturesOutput = {
	candidates: [
		{
			id: 'enemy-knows-name',
			text: 'The antagonist speaks Mara Vey old name, and the stolen crown answers him like a bride.',
			unansweredQuestion: 'Why does the enemy know the erased name?',
			futuresScore: 88,
			volatility: 'medium',
			payoffPath:
				'Episode two reveals the antagonist bought a name clue from the lover witness at a public price.',
			payoffWarning:
				'Audience trust risk: withholding the name proof beyond the next court consequence makes the debt feel fake.'
		},
		{
			id: 'lover-signed-order',
			text: 'The lover witness signs the execution order with Mara Vey forgotten childhood signature.',
			unansweredQuestion: 'How did the lover get a signature only Mara should know?',
			futuresScore: 79,
			volatility: 'high',
			payoffPath:
				'The next episode forces a partial confession that prices the lover relationship debt.',
			payoffWarning:
				'Audience frustration risk: romantic volatility can make the crown consequence feel secondary.'
		},
		{
			id: 'crown-chose-wrong',
			text: 'The crown names Mara Vey heir, then drains the crowd memory of why they should care.',
			unansweredQuestion:
				'Can a rightful claim survive if no listener inside the story remembers it?',
			futuresScore: 74,
			volatility: 'medium',
			payoffPath:
				'Episode two creates one witness clue immune to the memory drain before the debt turns abstract.',
			payoffWarning:
				'Audience frustration risk: late witness proof turns the memory rule into abstract lore.'
		}
	],
	recommendationId: 'enemy-knows-name',
	marketRationale:
		'The winning cliffhanger reprices the public name debt and has a clean next-episode proof path.'
};

const validTropeMutationLabOutput: TropeMutationLabOutput = {
	expectedTrope: 'the rightful heir proves identity and reclaims the throne',
	mutationRule:
		'the crown only recognizes whoever can make the public believe the cruelest version of the truth',
	preservedPromise: 'the listener still gets court betrayal, cursed power, and public revenge.',
	confusionGuardrail:
		'State the rule through trial, punishment, and witness memory before adding royal history.',
	serialEngine:
		'Each episode forces Mara to win public belief while losing a witness, name, or private memory.',
	sceneProof:
		'Mara wins a court trial by making the crowd believe her lover lied, then the crown erases the witness name from every public record.',
	episodePressure: [
		'Every episode victory must cost Mara a witness, name, or intimate memory.',
		'Each episode public proof must create a private accusation and family debt.',
		'Whenever romantic advance helps Mara, it strengthens the antagonist claim and costs public trust.'
	],
	rejectionNote:
		'Do not invert the trope so far that the throne no longer matters; the familiar power fantasy must remain legible.'
};

const validCouncilReviewOutput: CouncilReviewOutput = {
	roles: [
		{
			role: 'listener-saboteur',
			finding:
				'The strongest listener pull is Mara losing her public name before the crown rule is explained.',
			evidence:
				'Cold-open evidence puts Mara, the court, the lover proof, and the stolen name debt in one audible event.',
			revisionMove:
				'Keep the first revision inside the court scene and make the lover hand over the proof before any lore.',
			riskIfIgnored:
				'Specific risk: if the opening moves into history first, listeners may miss the public status wound and drop before the debt appears.',
			confidence: 0.88
		},
		{
			role: 'trope-criminal',
			finding:
				'The rightful-heir trope stays familiar because the throne still matters, but public belief now crowns power.',
			evidence:
				'Trope mutation evidence keeps the crown, court betrayal, public belief, and Mara private cost visible.',
			revisionMove:
				'Add one public witness who changes allegiance after the crowd believes the crueler truth about Mara.',
			riskIfIgnored:
				'Audience risk: if the mutation becomes abstract philosophy, the audience loses the familiar throne revenge doorway.',
			confidence: 0.82
		},
		{
			role: 'debt-auditor',
			finding:
				'The name debt and lover-proof debt have useful early payoff windows but must not both pay in episode two.',
			evidence:
				'The ledger schedules stolen-name pressure for episodes 2-4 and lover-proof pressure for episodes 2-3.',
			revisionMove:
				'Pay only one public clue in episode two, then make the unpaid lover proof cost Mara trust in episode three.',
			riskIfIgnored:
				'Specific risk: paying both debts at once would drain the binge engine and leave the next court consequence weak.',
			confidence: 0.86
		},
		{
			role: 'voice-actor-ghost',
			finding:
				'The audio spine works when every scene names Mara, the court, the lover, and the crown price aloud.',
			evidence:
				'Accepted artifacts repeatedly use court, lover proof, public name loss, and crown response as spoken anchors.',
			revisionMove:
				'Rewrite the ending line so the antagonist says Mara old name once and the crowd repeats the wrong title.',
			riskIfIgnored:
				'Audience risk: if the magic rule is only visual, audio listeners may miss who paid the name price.',
			confidence: 0.8
		},
		{
			role: 'contest-judge',
			finding:
				'The concept fits the medieval fantasy power lane because the cursed crown changes public authority fast.',
			evidence:
				'The contest brief asks for cursed-object pressure before lore, and the accepted artifacts show court betrayal.',
			revisionMove:
				'Put the cursed crown consequence in the first two minutes and make the court price public before royal history.',
			riskIfIgnored:
				'Specific risk: if the submission waits too long on crown mechanics, it may read like generic palace intrigue.',
			confidence: 0.84
		},
		{
			role: 'continuity-keeper',
			finding:
				'Mara erased name, the lover witness, and the crown belief rule must stay locked as continuity facts.',
			evidence:
				'Cold-open, debt, cliffhanger, and trope artifacts all depend on the same name theft and witness proof.',
			revisionMove:
				'Track who knows Mara old name after every public ceremony and mark each witness memory as paid or stolen.',
			riskIfIgnored:
				'Specific risk: loose name continuity would make the antagonist proof feel fake and weaken every later payoff.',
			confidence: 0.9
		}
	],
	consensus:
		'The story is demo-ready as a concept if public name theft, lover proof, and cursed crown cost stay in one audible chain.',
	topRevisionMove:
		'Rebuild episode two around one court witness using Mara stolen name to collect a public price while the lover withholds proof.',
	greenlight: 'ready-for-demo'
};
