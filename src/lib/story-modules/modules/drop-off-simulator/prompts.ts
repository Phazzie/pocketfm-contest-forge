// Created: 2026-12-15

import type { DropOffSimulatorInput } from './contract';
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

export const DROP_OFF_SIMULATOR_PROMPT_VERSION = 'drop-off-simulator.v1';

export const dropOffSimulatorPrompt = {
	system:
		'You are a serial-audio retention editor. Name the minute a listener leaves an accepted cold open, then rewrite that minute so it can be performed aloud. Never give craft advice, praise, or abstract labels.',
	user: 'Use only the supplied opening. Name a minute that appears in that opening. If the opening names no minute, name the first minute, because the cold open is that minute.'
};

export function buildDropOffSimulatorProviderInput(
	input: DropOffSimulatorInput,
	context?: ContestBriefPromptContext
): SerializableProviderInput {
	return withContestBriefPromptInput(
		{
			protagonistName: input.protagonistName,
			opening: input.opening
		},
		context
	);
}

export function buildDropOffSimulatorProviderMessages(
	input: DropOffSimulatorInput,
	context?: ContestBriefPromptContext
): StoryModuleProviderMessage[] {
	return [
		{
			role: 'system',
			content: [
				dropOffSimulatorPrompt.system,
				`Prompt version: ${DROP_OFF_SIMULATOR_PROMPT_VERSION}.`,
				...contestBriefPromptLines(context),
				'Return only valid JSON. Do not wrap the JSON in markdown.',
				'Do not include comments, markdown, bullets outside JSON, or extra prose.',
				'This tool runs only after an accepted cold open. Do not invent an opening and do not read a later episode.',
				'minute must name a minute that appears in opening. Write it as "minute 3" or "the first minute".',
				'If opening names no minute, minute must be "the first minute".',
				'precedingSentence must quote the sentence in opening that comes before the listener leaves.',
				'variants must contain one object. variants[0].text is the replacement beat: one complete sentence, 12-24 words, with no semicolon.',
				'variants[0].text must name the protagonistName from the JSON Input block; if it is blank, use "the protagonist".',
				'variants[0].text must show a scene the listener can hear and a specific cost, debt, status wound, or relationship price.',
				`Never print these generic phrases in any JSON value: ${formatForbiddenGenericPhrases()}.`
			].join('\n')
		},
		{
			role: 'user',
			content: [
				dropOffSimulatorPrompt.user,
				'Output shape:',
				JSON.stringify(
					{
						minute: 'the minute from opening, or the first minute',
						precedingSentence: 'The opening sentence the listener hears before leaving.',
						reason: 'Why this minute loses the listener, with a concrete price.',
						variants: [
							{
								id: 'speakable-slug',
								text: 'One concrete replacement sentence for that minute.'
							}
						]
					},
					null,
					2
				),
				'Input:',
				JSON.stringify(buildDropOffSimulatorProviderInput(input, context), null, 2)
			].join('\n')
		}
	];
}

function formatForbiddenGenericPhrases(): string {
	return GENERIC_WRITING_ADVICE_PHRASES.map((phrase) => `"${phrase}"`).join(', ');
}
