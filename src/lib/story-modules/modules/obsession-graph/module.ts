// Created: 2026-12-15

import {
	obsessionGraphInputSchema,
	obsessionGraphOutputSchema,
	type ObsessionGraphInput,
	type ObsessionGraphOutput
} from './contract';
import { obsessionGraphFixtureOutput } from './fixtures';
import { OBSESSION_GRAPH_PROMPT_VERSION } from './prompts';
import type { StoryModule } from '#lib/story-modules/types.js';
import { createFixtureProvenance, moduleCompletedEvent } from '#lib/story-modules/types.js';

export const obsessionGraphModule: StoryModule<ObsessionGraphInput, ObsessionGraphOutput> = {
	id: 'obsession-graph',
	version: '1.0.0',
	label: 'Obsession Graph',
	category: 'strategy',
	inputSchema: obsessionGraphInputSchema,
	outputSchema: obsessionGraphOutputSchema,
	requiredState: ['protagonist', 'desireTaboo', 'contestBrief'],
	promptVersion: OBSESSION_GRAPH_PROMPT_VERSION,
	qualityGates: ['seed-desire'],
	async run(context) {
		if (context.mode === 'live') {
			return {
				status: 'failed',
				summary: 'Obsession Graph requires a live AI provider before production generation.',
				issues: [
					{
						code: 'PROVIDER_UNAVAILABLE',
						message: 'No live AI adapter is wired for Obsession Graph.',
						severity: 'error'
					}
				],
				provenance: createFixtureProvenance(obsessionGraphModule, context),
				trackingEvents: [
					{
						type: 'quality-rejection',
						moduleId: 'obsession-graph',
						subjectId: 'obsession-graph',
						summary: 'Failed closed instead of substituting a deterministic desire graph.'
					}
				]
			};
		}

		return {
			status: 'success',
			output: personalizeOutput(obsessionGraphFixtureOutput, context.input.protagonistName),
			summary: 'Priced the seed desire as an incompatible bargain.',
			issues: [],
			provenance: createFixtureProvenance(obsessionGraphModule, context),
			trackingEvents: [
				{
					type: 'promise-created',
					moduleId: 'obsession-graph',
					subjectId: 'erasure-bargain',
					summary: 'The graph prices loving the witness who benefited from the erasure.'
				},
				moduleCompletedEvent(
					'obsession-graph',
					'Obsession graph fixture output accepted in demo mode.'
				)
			]
		};
	}
};

function personalizeOutput(
	output: ObsessionGraphOutput,
	protagonistName: string
): ObsessionGraphOutput {
	if (protagonistName === 'Mara Vey') return output;

	const replaceName = (value: string) => value.replaceAll('Mara Vey', protagonistName);

	return {
		...output,
		nodes: output.nodes.map((node) => ({
			...node,
			name: replaceName(node.name),
			wants: replaceName(node.wants),
			hides: replaceName(node.hides),
			punishedFor: replaceName(node.punishedFor)
		})),
		variants: output.variants.map((variant) => ({
			...variant,
			text: replaceName(variant.text)
		})),
		winnerRationale: replaceName(output.winnerRationale)
	};
}
