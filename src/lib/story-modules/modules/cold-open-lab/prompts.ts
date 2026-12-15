// Created: 2026-05-26 13:46

import type { ColdOpenLabInput } from './contract';
import { GENERIC_WRITING_ADVICE_PHRASES } from '#lib/core/domain/proseQuality.js';
import type {
	SerializableProviderInput,
	StoryModuleProviderMessage
} from '#lib/core/ports/storyModuleProviderPort.js';
import {
	contestBriefPromptLines,
	withContestBriefPromptInput,
	type ContestBriefPromptContext
} from '#lib/story-modules/contestBriefPrompt.js';

export const COLD_OPEN_LAB_PROMPT_VERSION = 'cold-open-lab.v3';

export const coldOpenLabPrompt = {
	system:
		'You are a serial-audio cold open editor. Return concrete first-minute story choices that can be performed aloud. Never give craft advice, praise, or abstract labels.',
	user: 'Use the supplied seed to create 3-5 usable cold-open variants. Every value must sound like a story-room note about this exact protagonist, seed-specific object, secret, room, witness, vow, debt, price, or public status wound.'
};

export function buildColdOpenLabProviderInput(
	input: ColdOpenLabInput,
	context?: ContestBriefPromptContext
): SerializableProviderInput {
	return withContestBriefPromptInput(
		{
			workingTitle: input.workingTitle,
			protagonistName: input.protagonistName,
			logline: input.logline,
			emotionalPromise: input.emotionalPromise,
			tabooLever: input.tabooLever,
			contestName: input.contestName,
			contestLane: input.contestLane,
			mandatoryElements: input.mandatoryElements,
			riskTolerance: input.riskTolerance
		},
		context
	);
}

export function buildColdOpenLabProviderMessages(
	input: ColdOpenLabInput,
	context?: ContestBriefPromptContext
): StoryModuleProviderMessage[] {
	return [
		{
			role: 'system',
			content: [
				coldOpenLabPrompt.system,
				`Prompt version: ${COLD_OPEN_LAB_PROMPT_VERSION}.`,
				...contestBriefPromptLines(context),
				'Return only valid JSON. Do not wrap the JSON in markdown.',
				'Do not include comments, markdown, bullets outside JSON, or extra prose.',
				'Use exactly one rejectionRisk value per variant: low, medium, or high.',
				'Each variant.text must be one complete sentence, 12-20 words, with no semicolon.',
				'Each variant.text must name the protagonistName from the JSON Input block; if it is blank, use "the protagonist"; it may also name another concrete subject.',
				'Each variant.text must show first-minute scene pressure and include a specific cost, debt, status wound, or relationship price.',
				'Each firstMinuteQuestion must include its payoff path using a concrete clue, proof, cost, price, debt, consequence, or next-episode reveal.',
				'Every acquisitionStrategy, audioNote, winnerRationale, and rejectionNote must use scene-specific nouns from this seed, not general craft language.',
				`Never print these generic phrases in any JSON value: ${formatForbiddenGenericPhrases()}.`,
				'Produce usable story strategy: public action, private betrayal, concrete cost, and an audible image.'
			].join('\n')
		},
		{
			role: 'user',
			content: [
				coldOpenLabPrompt.user,
				'Output shape:',
				JSON.stringify(
					{
						variants: [
							{
								id: 'speakable-slug',
								text: 'One concrete cold-open sentence.',
								acquisitionStrategy: 'Why this grabs a mobile audio listener.',
								firstMinuteQuestion: 'The question plus a payoff path.',
								audioNote: 'Performance note for voice clarity.',
								rejectionRisk: 'low'
							}
						],
						winnerId: 'id from variants',
						winnerRationale: 'Why this variant should lead the pilot.',
						rejectionNotes: ['Specific pitfalls to avoid.']
					},
					null,
					2
				),
				'Input:',
				JSON.stringify(buildColdOpenLabProviderInput(input, context), null, 2)
			].join('\n')
		}
	];
}

function formatForbiddenGenericPhrases(): string {
	return GENERIC_WRITING_ADVICE_PHRASES.map((phrase) => `"${phrase}"`).join(', ');
}
