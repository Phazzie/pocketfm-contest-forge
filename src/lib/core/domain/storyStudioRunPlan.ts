// Created: 2026-12-12

import type { MechanismId } from '#lib/core/contracts/contestForgeContract.js';
import {
	storyStudioArtifactLabels,
	type StoryStudioArtifact,
	type StoryStudioArtifactAvailability,
	type StoryStudioArtifactId
} from '#lib/core/contracts/storyStudioContract.js';

export type StoryStudioReadLimit = 'cold-open-minute' | 'cold-open-spoken-line';

export interface StoryStudioRunPlanStep {
	id: StoryStudioArtifactId;
	mechanismId: MechanismId | null;
	wave: 1 | 2 | 3 | 4 | 5;
	dependsOn: readonly StoryStudioArtifactId[];
	usesWhenAccepted: readonly StoryStudioArtifactId[];
	availability: StoryStudioArtifactAvailability;
	readLimit?: StoryStudioReadLimit;
}

export const storyStudioRunPlan: readonly StoryStudioRunPlanStep[] = [
	{
		id: 'cold-open-lab',
		mechanismId: 'cold-open-split-test',
		wave: 1,
		dependsOn: [],
		usesWhenAccepted: [],
		availability: 'live'
	},
	{
		id: 'obsession-graph',
		mechanismId: 'desire-lattice',
		wave: 1,
		dependsOn: [],
		usesWhenAccepted: [],
		availability: 'live'
	},
	{
		id: 'binge-debt-ledger',
		mechanismId: 'binge-debt-ledger',
		wave: 2,
		dependsOn: ['cold-open-lab'],
		usesWhenAccepted: [],
		availability: 'live'
	},
	{
		id: 'drop-off-simulator',
		mechanismId: 'retention-black-box',
		wave: 2,
		dependsOn: ['cold-open-lab'],
		usesWhenAccepted: [],
		availability: 'live',
		readLimit: 'cold-open-minute'
	},
	{
		id: 'ear-test',
		mechanismId: 'audio-mouthfeel',
		wave: 2,
		dependsOn: ['cold-open-lab'],
		usesWhenAccepted: [],
		availability: 'live',
		readLimit: 'cold-open-spoken-line'
	},
	{
		id: 'cliffhanger-futures',
		mechanismId: 'cliffhanger-futures',
		wave: 3,
		dependsOn: ['cold-open-lab', 'binge-debt-ledger'],
		usesWhenAccepted: [],
		availability: 'live'
	},
	{
		id: 'trope-mutation-lab',
		mechanismId: 'trope-mutation-lab',
		wave: 4,
		dependsOn: ['cold-open-lab', 'binge-debt-ledger', 'cliffhanger-futures'],
		usesWhenAccepted: [],
		availability: 'live'
	},
	{
		id: 'repeatable-ritual',
		mechanismId: 'serial-dna',
		wave: 4,
		dependsOn: ['cold-open-lab', 'cliffhanger-futures'],
		usesWhenAccepted: ['obsession-graph'],
		availability: 'live'
	},
	{
		id: 'council-review',
		mechanismId: null,
		wave: 5,
		dependsOn: ['cold-open-lab', 'binge-debt-ledger', 'cliffhanger-futures', 'trope-mutation-lab'],
		usesWhenAccepted: ['obsession-graph', 'drop-off-simulator', 'ear-test', 'repeatable-ritual'],
		availability: 'live'
	}
];

export function notShippedStoryStudioSummary(step: StoryStudioRunPlanStep): string {
	if (step.availability !== 'not-shipped') {
		throw new Error(`${step.id} is a live Story Studio step.`);
	}

	const label = storyStudioArtifactLabels[step.id];
	const writerLabel = `${label.charAt(0).toLowerCase()}${label.slice(1)}`;

	return `The live ${writerLabel} is not shipped yet.`;
}

export function assembleStoryStudioArtifacts(
	liveArtifacts: StoryStudioArtifact[]
): StoryStudioArtifact[] {
	const byId = new Map(liveArtifacts.map((artifact) => [artifact.id, artifact]));

	return storyStudioRunPlan.map((step) => {
		if (step.availability === 'not-shipped') {
			return notShippedStoryStudioArtifact(step);
		}

		const artifact = byId.get(step.id);

		if (!artifact) {
			throw new Error(`Live Story Studio step is missing an artifact: ${step.id}`);
		}

		return {
			...artifact,
			wave: step.wave,
			availability: 'live'
		};
	});
}

function notShippedStoryStudioArtifact(step: StoryStudioRunPlanStep): StoryStudioArtifact {
	return {
		id: step.id,
		label: storyStudioArtifactLabels[step.id],
		status: 'locked',
		summary: notShippedStoryStudioSummary(step),
		issues: [],
		wave: step.wave,
		availability: 'not-shipped',
		nextAction: {
			label: 'Live module not shipped',
			reason: 'This step stays in the Story Studio run order and does not generate yet.',
			retryable: false
		}
	};
}
