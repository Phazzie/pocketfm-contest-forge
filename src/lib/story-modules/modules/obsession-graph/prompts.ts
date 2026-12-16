// Created: 2026-12-15

import type { ObsessionGraphInput } from './contract';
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

export const OBSESSION_GRAPH_PROMPT_VERSION = 'obsession-graph.v1';

export const obsessionGraphPrompt = {
	system:
		'You are a serial-audio desire editor. Return a desire graph of incompatible hungers that can be performed aloud. Never give craft advice, praise, or abstract labels.',
	user: 'Use only the supplied seed and pinned brief. Do not require a cold open. Every node and bargain must name a desire already present in emotionalPromise or tabooLever.'
};

export function buildObsessionGraphProviderInput(
	input: ObsessionGraphInput,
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

export function buildObsessionGraphProviderMessages(
	input: ObsessionGraphInput,
	context?: ContestBriefPromptContext
): StoryModuleProviderMessage[] {
	return [
		{
			role: 'system',
			content: [
				obsessionGraphPrompt.system,
				`Prompt version: ${OBSESSION_GRAPH_PROMPT_VERSION}.`,
				...contestBriefPromptLines(context),
				'Return only valid JSON. Do not wrap the JSON in markdown.',
				'Do not include comments, markdown, bullets outside JSON, or extra prose.',
				'This tool needs the seed and the pinned brief only. Do not ask for a cold open and do not invent one.',
				'Each variant.text must be one complete sentence, 12-24 words, with no semicolon.',
				'Each variant.text must name the protagonistName from the JSON Input block; if it is blank, use "the protagonist".',
				'Each variant.text must show a scene the listener can hear and a specific cost, debt, status wound, or relationship price.',
				'Each variant.desire must quote a hunger from emotionalPromise or tabooLever. Do not rename that hunger as generic power, control, or ambition.',
				'Each node.wants must name that same seed desire in the character own words.',
				'Use two to four nodes. Use only people the seed names or clearly implies.',
				'winnerId must match one variants id.',
				`Never print these generic phrases in any JSON value: ${formatForbiddenGenericPhrases()}.`
			].join('\n')
		},
		{
			role: 'user',
			content: [
				obsessionGraphPrompt.user,
				'Output shape:',
				JSON.stringify(
					{
						nodes: [
							{
								id: 'speakable-slug',
								name: 'A person the seed names or implies.',
								wants: 'The seed desire, in this person words.',
								hides: 'The secret that makes the desire costly.',
								punishedFor: 'The price of wanting it.'
							}
						],
						variants: [
							{
								id: 'speakable-slug',
								text: 'One concrete bargain sentence.',
								desire: 'The emotionalPromise or tabooLever hunger this bargain prices.',
								cost: 'The relationship, status, name, or debt price.'
							}
						],
						winnerId: 'id from variants',
						winnerRationale: 'Why this bargain should lead the serial.'
					},
					null,
					2
				),
				'Input:',
				JSON.stringify(buildObsessionGraphProviderInput(input, context), null, 2)
			].join('\n')
		}
	];
}

function formatForbiddenGenericPhrases(): string {
	return GENERIC_WRITING_ADVICE_PHRASES.map((phrase) => `"${phrase}"`).join(', ');
}
