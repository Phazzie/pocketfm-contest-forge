// Created: 2026-12-13

import { describe, expect, it } from 'vitest';
import { contestBriefs, contestBriefSeedVersionId } from '#lib/core/domain/contestResearch.js';
import {
	contestBriefModelFields,
	contestBriefModelInstruction
} from '#lib/core/domain/contestBriefModelInput.js';
import { createContestFreshnessFromBrief } from '#lib/core/contracts/storyStudioContract.js';

const afterStaleDate = new Date('2026-12-13T18:00:00.000Z');

describe('contest brief seed and model input', () => {
	it('keeps the May 29 briefs as seed data that is stale after June 5', () => {
		expect(contestBriefs).toHaveLength(5);

		for (const brief of contestBriefs) {
			expect(brief.versionId).toBe(contestBriefSeedVersionId);
			expect(brief.versionId).not.toBe(brief.formatSignal);
			expect(brief.freshness.retrievedAt).toMatch(/^2026-05-29T/);
			expect(brief.freshness.staleAfter).toMatch(/^2026-06-05T/);
			expect(createContestFreshnessFromBrief(brief, afterStaleDate).status).toBe('stale');
			expect(JSON.stringify(brief)).not.toMatch(/deadline/i);
		}
	});

	it('sends the version id, applicable rules, source confidence, and freshness to the model', () => {
		const brief = contestBriefs[0];
		expect(brief).toBeDefined();
		if (!brief) return;

		const fields = contestBriefModelFields(brief, afterStaleDate);

		expect(fields.contestBriefVersionId).toBe(contestBriefSeedVersionId);
		expect(fields.applicableRules.mandatoryElements).toEqual(brief.mandatoryElements);
		expect(fields.applicableRules.judgingSignals).toEqual(brief.judgingSignals);
		expect(fields.applicableRules.promptPressure).toBe(brief.promptPressure);
		expect(fields.applicableRules.prizeSignal).toBe(brief.prizeSignal);
		expect(fields.sourceConfidence).toEqual(
			brief.evidence.map((item) => ({
				sourceName: item.sourceName,
				confidence: item.confidence
			}))
		);
		expect(fields.freshness.status).toBe('stale');
		expect(fields.freshness.retrievedAt).toBe(brief.freshness.retrievedAt);
		expect(fields.freshness.staleAfter).toBe(brief.freshness.staleAfter);
		expect(fields.freshness.instruction).toBe(contestBriefModelInstruction);
		expect(objectKeys(fields)).not.toContain('deadline');
		expect(Object.keys(fields)).not.toContain('formatSignal');
	});
});

function objectKeys(value: unknown, found: string[] = []): string[] {
	if (Array.isArray(value)) {
		for (const item of value) objectKeys(item, found);
		return found;
	}

	if (value && typeof value === 'object') {
		for (const [key, child] of Object.entries(value)) {
			found.push(key);
			objectKeys(child, found);
		}
	}

	return found;
}
