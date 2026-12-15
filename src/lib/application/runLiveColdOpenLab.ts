// Created: 2026-05-28 05:44

import { LiveModuleExecutor } from '#lib/application/liveModuleExecutor.js';
import { toStoryModulePlanResult } from '#lib/application/storyModulePlanResult.js';
import type { LiveModuleExecutorConfig } from '#lib/application/liveModuleExecutor.js';
import type { ContestResearchPort } from '#lib/core/ports/contestResearchPort.js';
import type { StoryModuleProvider } from '#lib/core/ports/storyModuleProviderPort.js';
import type {
	ForgeRequest,
	LiveColdOpenResponse
} from '#lib/core/contracts/contestForgeContract.js';
import { validateForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
import { createStoryStateFromForgeRequest } from '#lib/core/story-state/storyStateValidation.js';
import { buildColdOpenLabInput } from '#lib/application/storyModuleInputs.js';
import { coldOpenLabModule } from '#lib/story-modules/modules/cold-open-lab/module.js';
import {
	buildColdOpenLabProviderInput,
	buildColdOpenLabProviderMessages
} from '#lib/story-modules/modules/cold-open-lab/prompts.js';
import type { ContestBriefPromptContext } from '#lib/story-modules/contestBriefPrompt.js';

export interface RunLiveColdOpenLabConfig {
	now?: () => Date;
	executorConfig?: LiveModuleExecutorConfig;
}

export class RunLiveColdOpenLab {
	private readonly now: () => Date;

	constructor(
		private readonly research: ContestResearchPort,
		private readonly provider: StoryModuleProvider,
		private readonly config: RunLiveColdOpenLabConfig = {}
	) {
		this.now = config.now ?? (() => new Date());
	}

	async run(request: ForgeRequest): Promise<LiveColdOpenResponse> {
		const issues = validateForgeRequest(request);
		const errors = issues.filter((issue) => issue.severity === 'error');

		if (errors.length > 0) {
			return {
				success: false,
				error: {
					code: 'CONTRACT_INVALID',
					message: 'Live cold open request failed contract validation.',
					issues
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

		const now = this.now();
		const input = buildColdOpenLabInput(request, brief);
		const promptContext: ContestBriefPromptContext = { brief, now };
		const storyState = createStoryStateFromForgeRequest(request, brief, undefined, {
			generationMode: 'live-ai'
		});
		const executor = new LiveModuleExecutor(this.provider, this.config.executorConfig);
		const moduleResult = await executor.run({
			module: coldOpenLabModule,
			context: {
				input,
				storyState,
				contestBrief: brief,
				mode: 'live',
				now
			},
			messages: buildColdOpenLabProviderMessages(input, promptContext),
			providerInput: buildColdOpenLabProviderInput(input, promptContext)
		});

		return {
			success: true,
			data: {
				generationMode: 'live-ai',
				brief,
				moduleResult: toStoryModulePlanResult(coldOpenLabModule, moduleResult),
				requestedAt: now.toISOString()
			}
		};
	}
}
