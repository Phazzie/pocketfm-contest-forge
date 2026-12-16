// Created: 2026-12-15

import type { RepeatableRitualInput } from './contract';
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

export const REPEATABLE_RITUAL_PROMPT_VERSION = 'repeatable-ritual.v1';

export const repeatableRitualPrompt = {
	system:
		'You are a serial-audio ritual writer. From an accepted cold open and accepted endings, install one tiny ritual listeners can anticipate. Never give craft advice, praise, or abstract labels.',
	user: 'Use only the supplied opening and endings. When graph is present, use that accepted obsession graph. When graph is absent, do not invent one.'
};

export function buildRepeatableRitualProviderInput(
	input: RepeatableRitualInput,
	context?: ContestBriefPromptContext
): SerializableProviderInput {
	return withContestBriefPromptInput(ritualProviderFields(input), context);
}

export function buildRepeatableRitualProviderMessages(
	input: RepeatableRitualInput,
	context?: ContestBriefPromptContext
): StoryModuleProviderMessage[] {
	return [
		{
			role: 'system',
			content: [
				repeatableRitualPrompt.system,
				`Prompt version: ${REPEATABLE_RITUAL_PROMPT_VERSION}.`,
				...contestBriefPromptLines(context),
				'Return only valid JSON. Do not wrap the JSON in markdown.',
				'Do not include comments, markdown, bullets outside JSON, or extra prose.',
				'This tool runs only after an accepted cold open and accepted endings. Do not invent an opening or an ending.',
				'opening is the accepted cold open spoken line. endings is the accepted ending line. Do not read a later episode.',
				'If graph is present, the ritual must use that graph: its desire, its cost, or a node want. Copy the pressure. Do not replace the graph.',
				'If graph is absent, do not invent an obsession graph, nodes, wants, a bargain, or a desire. Build the ritual only from opening and endings.',
				'An id or slug is not the ritual.',
				'variants must contain one object. variants[0].text is the repeatable cue: one complete sentence, 12-24 words, with no semicolon.',
				'ritual, forbiddenVariation, escalation, and variants[0].text must name the protagonistName from the JSON Input block; if it is blank, use "the protagonist".',
				'Each of those lines must show a scene the listener can hear and a specific cost, debt, status wound, or relationship price.',
				`Never print these generic phrases in any JSON value: ${formatForbiddenGenericPhrases()}.`
			].join('\n')
		},
		{
			role: 'user',
			content: [
				repeatableRitualPrompt.user,
				'Output shape:',
				JSON.stringify(
					{
						ritual: 'The signature ritual, one sentence.',
						forbiddenVariation: 'The variation the ritual must not take.',
						escalation: 'How the ritual costs more the next time.',
						variants: [
							{
								id: 'speakable-slug',
								text: 'One repeatable cue a listener can anticipate.'
							}
						]
					},
					null,
					2
				),
				'Input:',
				JSON.stringify(buildRepeatableRitualProviderInput(input, context), null, 2)
			].join('\n')
		}
	];
}

function ritualProviderFields(input: RepeatableRitualInput): SerializableProviderInput {
	const fields: SerializableProviderInput = {
		protagonistName: input.protagonistName,
		opening: input.opening,
		endings: input.endings
	};

	if (input.graph) {
		fields.graph = {
			desire: input.graph.desire,
			cost: input.graph.cost,
			nodes: input.graph.nodes.map((node) => ({
				name: node.name,
				wants: node.wants,
				punishedFor: node.punishedFor
			}))
		};
	}

	return fields;
}

function formatForbiddenGenericPhrases(): string {
	return GENERIC_WRITING_ADVICE_PHRASES.map((phrase) => `"${phrase}"`).join(', ');
}
