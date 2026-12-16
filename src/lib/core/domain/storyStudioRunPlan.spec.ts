// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import {
	createLockedStoryStudioArtifact,
	storyStudioArtifactIds,
	storyStudioArtifactLabels
} from '#lib/core/contracts/storyStudioContract.js';
import {
	assembleStoryStudioArtifacts,
	notShippedStoryStudioSummary,
	storyStudioRunPlan
} from './storyStudioRunPlan';

describe('story studio run plan', () => {
	it('declares the nine-step wave order, with the current chain still live', () => {
		expect(
			storyStudioRunPlan.map((step) => [step.id, step.wave, step.availability, step.mechanismId])
		).toEqual([
			['cold-open-lab', 1, 'live', 'cold-open-split-test'],
			['obsession-graph', 1, 'live', 'desire-lattice'],
			['binge-debt-ledger', 2, 'live', 'binge-debt-ledger'],
			['drop-off-simulator', 2, 'live', 'retention-black-box'],
			['ear-test', 2, 'not-shipped', 'audio-mouthfeel'],
			['cliffhanger-futures', 3, 'live', 'cliffhanger-futures'],
			['trope-mutation-lab', 4, 'live', 'trope-mutation-lab'],
			['repeatable-ritual', 4, 'not-shipped', 'serial-dna'],
			['council-review', 5, 'live', null]
		]);
		expect(storyStudioRunPlan.map((step) => step.id)).toEqual([...storyStudioArtifactIds]);
	});

	it('keeps the five live modules on their current dependencies', () => {
		expect(step('cold-open-lab').dependsOn).toEqual([]);
		expect(step('binge-debt-ledger').dependsOn).toEqual(['cold-open-lab']);
		expect(step('cliffhanger-futures').dependsOn).toEqual(['cold-open-lab', 'binge-debt-ledger']);
		expect(step('trope-mutation-lab').dependsOn).toEqual([
			'cold-open-lab',
			'binge-debt-ledger',
			'cliffhanger-futures'
		]);
		expect(step('council-review').dependsOn).toEqual([
			'cold-open-lab',
			'binge-debt-ledger',
			'cliffhanger-futures',
			'trope-mutation-lab'
		]);
		expect(
			storyStudioRunPlan.filter((item) => item.availability === 'live').map((item) => item.id)
		).toEqual([
			'cold-open-lab',
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'cliffhanger-futures',
			'trope-mutation-lab',
			'council-review'
		]);
	});

	it('puts the four unshipped tools beside the chain without letting them block council', () => {
		expect(step('obsession-graph').dependsOn).toEqual([]);
		expect(step('obsession-graph').usesWhenAccepted).toEqual([]);
		expect(step('drop-off-simulator').dependsOn).toEqual(['cold-open-lab']);
		expect(step('drop-off-simulator').readLimit).toBe('cold-open-minute');
		expect(step('ear-test').dependsOn).toEqual(['cold-open-lab']);
		expect(step('ear-test').readLimit).toBe('cold-open-spoken-line');
		expect(step('repeatable-ritual').dependsOn).toEqual(['cold-open-lab', 'cliffhanger-futures']);
		expect(step('repeatable-ritual').usesWhenAccepted).toEqual(['obsession-graph']);
		expect(step('council-review').dependsOn).not.toContain('obsession-graph');
		expect(step('council-review').dependsOn).not.toContain('drop-off-simulator');
		expect(step('council-review').dependsOn).not.toContain('ear-test');
		expect(step('council-review').dependsOn).not.toContain('repeatable-ritual');
	});

	it('gives each unshipped tool a card that says the live module is not shipped yet', () => {
		expect(() => notShippedStoryStudioSummary(step('drop-off-simulator'))).toThrow(
			'drop-off-simulator is a live Story Studio step.'
		);
		expect(() => notShippedStoryStudioSummary(step('obsession-graph'))).toThrow(
			'obsession-graph is a live Story Studio step.'
		);
		expect(notShippedStoryStudioSummary(step('ear-test'))).toBe(
			'The live ear test is not shipped yet.'
		);
		expect(notShippedStoryStudioSummary(step('repeatable-ritual'))).toBe(
			'The live repeatable ritual is not shipped yet.'
		);

		const artifacts = assembleStoryStudioArtifacts([
			waiting('cold-open-lab'),
			waiting('obsession-graph'),
			waiting('binge-debt-ledger'),
			waiting('drop-off-simulator'),
			waiting('cliffhanger-futures'),
			waiting('trope-mutation-lab'),
			waiting('council-review')
		]);
		const unshipped = artifacts.filter((artifact) => artifact.availability === 'not-shipped');

		expect(artifacts.map((artifact) => artifact.id)).toEqual([...storyStudioArtifactIds]);
		expect(unshipped.map((artifact) => artifact.summary)).toEqual([
			'The live ear test is not shipped yet.',
			'The live repeatable ritual is not shipped yet.'
		]);
		expect(unshipped.every((artifact) => artifact.status === 'locked')).toBe(true);
		expect(unshipped.every((artifact) => artifact.result === undefined)).toBe(true);
		expect(unshipped.every((artifact) => artifact.provenance === undefined)).toBe(true);
		expect(unshipped.every((artifact) => artifact.nextAction?.retryable === false)).toBe(true);
		expect(artifacts.find((artifact) => artifact.id === 'cold-open-lab')).toMatchObject({
			availability: 'live',
			wave: 1,
			summary: 'Cold open lab is waiting for a live Story Studio run.'
		});
	});
});

function step(id: (typeof storyStudioRunPlan)[number]['id']) {
	const found = storyStudioRunPlan.find((item) => item.id === id);

	if (!found) {
		throw new Error(`Missing plan step ${id}`);
	}

	return found;
}

function waiting(id: (typeof storyStudioRunPlan)[number]['id']) {
	return createLockedStoryStudioArtifact({
		id,
		summary: `${storyStudioArtifactLabels[id]} is waiting for a live Story Studio run.`,
		nextAction: {
			label: 'Run Story Studio',
			reason: 'This artifact is produced only by the live provider-backed Story Studio path.',
			retryable: true
		}
	});
}
