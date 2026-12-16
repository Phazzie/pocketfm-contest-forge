// Created: 2026-12-15

import type { EarTestInput } from './contract';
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

export const EAR_TEST_PROMPT_VERSION = 'ear-test.v1';

export const earTestPrompt = {
	system:
		'You are a serial-audio ear. Quote one spoken line from an accepted cold open, then rewrite that line so a voice actor can say it in one breath. Never give craft advice, praise, or abstract labels.',
	user: 'Use only the supplied opening. quotedLine must be a line that occurs in that opening. Do not paraphrase it and do not quote a later episode.'
};

export function buildEarTestProviderInput(
	input: EarTestInput,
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

export function buildEarTestProviderMessages(
	input: EarTestInput,
	context?: ContestBriefPromptContext
): StoryModuleProviderMessage[] {
	return [
		{
			role: 'system',
			content: [
				earTestPrompt.system,
				`Prompt version: ${EAR_TEST_PROMPT_VERSION}.`,
				...contestBriefPromptLines(context),
				'Return only valid JSON. Do not wrap the JSON in markdown.',
				'Do not include comments, markdown, bullets outside JSON, or extra prose.',
				'This tool runs only after an accepted cold open. Do not invent an opening and do not read a later episode.',
				'The opening you receive is only the accepted winner spoken line. Do not quote the first-minute question.',
				'quotedLine must occur in opening. Copy that line. Do not paraphrase it.',
				'An id or slug is not a quote.',
				'variants must contain one object. variants[0].text is the breath-aware line: one complete sentence, 12-24 words, with no semicolon.',
				'variants[0].text must name the protagonistName from the JSON Input block; if it is blank, use "the protagonist".',
				'variants[0].text must show a scene the listener can hear and a specific cost, debt, status wound, or relationship price.',
				`Never print these generic phrases in any JSON value: ${formatForbiddenGenericPhrases()}.`
			].join('\n')
		},
		{
			role: 'user',
			content: [
				earTestPrompt.user,
				'Output shape:',
				JSON.stringify(
					{
						quotedLine: 'The spoken line copied from opening.',
						reason: 'Why the ear holds or drops, with a concrete price.',
						variants: [
							{
								id: 'speakable-slug',
								text: 'One breath-aware sentence a voice actor can say.'
							}
						]
					},
					null,
					2
				),
				'Input:',
				JSON.stringify(buildEarTestProviderInput(input, context), null, 2)
			].join('\n')
		}
	];
}

function formatForbiddenGenericPhrases(): string {
	return GENERIC_WRITING_ADVICE_PHRASES.map((phrase) => `"${phrase}"`).join(', ');
}
