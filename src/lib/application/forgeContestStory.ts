// Created: 2026-05-26 01:22

import type { ContestResearchPort } from '#lib/core/ports/contestResearchPort.js';
import type { StoryIntelligencePort } from '#lib/core/ports/storyIntelligencePort.js';
import type {
	ForgePlan,
	ForgeRequest,
	UseCaseResponse
} from '#lib/core/contracts/contestForgeContract.js';
import { validateForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
import { createStoryStateFromForgeRequest } from '#lib/core/story-state/storyStateValidation.js';
import { ModuleRunner } from '#lib/application/moduleRunner.js';
import { toStoryModulePlanResult } from '#lib/application/storyModulePlanResult.js';
import { buildModuleInput } from '#lib/application/storyModuleInputs.js';
import type { StoryModuleRegistry } from '#lib/story-modules/registry.js';
import type { ModuleExecutionMode } from '#lib/story-modules/types.js';

export class ForgeContestStory {
	constructor(
		private readonly research: ContestResearchPort,
		private readonly intelligence: StoryIntelligencePort,
		private readonly moduleRegistry: StoryModuleRegistry,
		private readonly moduleRunner = new ModuleRunner()
	) {}

	async forge(
		request: ForgeRequest,
		mode: ModuleExecutionMode = 'demo'
	): Promise<UseCaseResponse<ForgePlan>> {
		const issues = validateForgeRequest(request);
		const errors = issues.filter((issue) => issue.severity === 'error');

		if (errors.length > 0) {
			return {
				success: false,
				error: {
					code: 'CONTRACT_INVALID',
					message: 'Forge request failed contract validation.',
					issues
				}
			};
		}

		if (mode === 'live') {
			return {
				success: false,
				error: {
					code: 'AI_PROVIDER_UNAVAILABLE',
					message:
						'Live AI generation is not wired yet. The forge will not substitute deterministic prose for production output.'
				}
			};
		}

		const brief = this.research.findById(request.contestId);

		if (!brief) {
			return {
				success: false,
				error: {
					code: 'CONTEST_NOT_FOUND',
					message: `No contest brief found for ${request.contestId}.`
				}
			};
		}

		const mechanisms = this.intelligence.mechanisms(request, brief);
		const pilot = this.intelligence.pilot(request, brief);
		const score = this.intelligence.score(request, pilot, mechanisms);
		const storyState = createStoryStateFromForgeRequest(request, brief, pilot);
		const premise = this.intelligence.premise(request, brief);
		const now = new Date();
		const moduleResults = await Promise.all(
			this.moduleRegistry
				.list()
				.filter(
					(module) =>
						module.id !== 'council-review' &&
						module.id !== 'drop-off-simulator' &&
						module.id !== 'ear-test' &&
						module.id !== 'repeatable-ritual'
				)
				.map(async (module) => {
					const result = await this.moduleRunner.run(module, {
						input: buildModuleInput(module.id, request, brief, pilot, storyState, premise),
						storyState,
						contestBrief: brief,
						mode,
						now
					});

					return toStoryModulePlanResult(module, result);
				})
		);

		return {
			success: true,
			data: {
				brief,
				generationMode: 'fixture-demo',
				oneSentencePremise: premise,
				strategicThesis: this.intelligence.thesis(request, brief),
				mechanisms,
				moduleResults,
				pilot,
				aiCouncil: [
					{
						role: 'Listener Saboteur',
						job: 'Attack the draft like a distracted audio listener with one thumb on skip.',
						prompt: `Find the exact minute where "${request.seed.workingTitle}" loses curiosity. Return the preceding sentence, the reason for drop-off, and a replacement beat that creates a question without adding lore.`,
						expectedArtifact: 'Minute-level abandonment memo'
					},
					{
						role: 'Trope Criminal',
						job: 'Break one genre trope while preserving the listener promise.',
						prompt: `For ${brief.contestName}, mutate one mandatory element from ${brief.mandatoryElements.join(', ')} into a rule that creates desire, status damage, and repeatable episode conflict.`,
						expectedArtifact: 'Trope mutation warrant'
					},
					{
						role: 'Debt Auditor',
						job: 'Price every unresolved promise and punish fake cliffhangers.',
						prompt: `Audit the binge debt in episode ${pilot.episodeNumber}. Mark each debt as collectible, stale, or fraudulent. Schedule the next three payoffs without resolving the central mystery.`,
						expectedArtifact: 'Three-episode payoff calendar'
					},
					{
						role: 'Voice Actor Ghost',
						job: 'Judge whether the script survives being heard with no visual context.',
						prompt:
							'Rewrite the cold open variants so a voice actor can perform them with clean breath, obvious stakes, and a repeatable sonic signature. Preserve the cliffhanger question.',
						expectedArtifact: 'Performed first-minute rewrite'
					}
				],
				seriesRules: [
					'Every episode must open with a status rupture before explanation.',
					'Every supernatural or system rule must cost a relationship, not just energy.',
					'Pay one small debt every episode while opening one larger debt.',
					'End scenes on a choice, accusation, or irreversible public reveal.',
					'Keep signature phrases short enough for listeners to repeat.'
				],
				score,
				submissionChecklist: [
					'First minute contains premise, wound, and question.',
					'Contest genre promise is obvious without reading the prompt.',
					'Pilot creates at least three unresolved binge debts.',
					'The serial engine can plausibly run past 50 episodes.',
					'Dialogue can be performed without visual context.',
					'One trope is familiar, one rule mutates it, and one consequence makes it hurt.'
				],
				selfReview: [
					'Core use case has no Svelte dependency.',
					'Research evidence is attached to each contest brief.',
					'AI behavior is behind StoryIntelligencePort and story modules are behind runtime schemas.',
					'The current implementation is explicitly fixture-demo mode; live AI generation fails closed until adapters exist.'
				]
			}
		};
	}
}
