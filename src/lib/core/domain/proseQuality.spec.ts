// Created: 2026-05-28 04:18

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { coldOpenLabFixtureInput } from '#lib/story-modules/modules/cold-open-lab/fixtures.js';
import { evaluateModuleProseQuality, evaluateProseRubric } from './proseQuality';

const proseQualityDoc = readFileSync(
	resolve(dirname(fileURLToPath(import.meta.url)), '../../../../docs/PROSE_QUALITY.md'),
	'utf8'
);
const specificityPhrase = 'names, stakes, objects, secrets, and costs are concrete';
const concreteStakePhrase = 'abstract stakes without scene pressure';
const spokenVoicePhrase = 'cannot be spoken cleanly';
const visualVoicePhrase = 'sentences can be understood without visual context';

describe('module prose quality', () => {
	it('accepts concrete, speakable output with named pressure and payoff path', () => {
		const review = {
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'court-name-theft',
						text: 'Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt.',
						firstMinuteQuestion: 'What proof can force Mara to pay a debt everyone hears?',
						audioNote: 'Lead with the court, the lover, and the name loss.',
						acquisitionStrategy: 'Public status wound before crown rules.'
					}
				],
				winnerRationale:
					'Mara, the public shame, and the relationship betrayal are audible at once.',
				rejectionNotes: ['Do not explain crown lore before the court hears the accusation.']
			}
		};
		const result = evaluateModuleProseQuality(review);

		expect(result.accepted).toBe(true);
		expect(result.issues).toEqual([]);
		expect(evaluateProseRubric(review)).toEqual({ accepted: true, issues: [] });
	});

	it('warns when sentences are too long for clean audio', () => {
		const review = {
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'long-court-breath',
						text: 'Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt while every witness chants the sentence she wrote in secret and the throne demands a price before anyone can breathe or understand which vow has turned the whole room against her.',
						firstMinuteQuestion:
							'What proof forces Mara to choose the lover or the throne before the next price lands?',
						audioNote:
							'The court, lover, witness, stolen crown, public shame, and relationship cost are concrete but the breath is overloaded.',
						acquisitionStrategy:
							'Public shame before rules, with the debt and lover betrayal audible in one crowded sentence.'
					}
				],
				winnerRationale: 'Mara has a public status wound and a relationship cost.',
				rejectionNotes: ['Keep the court pressure immediate.']
			}
		};
		const result = evaluateModuleProseQuality(review);

		expect(result.accepted).toBe(true);
		expect(result.issues.map((issue) => issue.code)).toContain('AUDIO_READABILITY_WARNING');

		const rubric = evaluateProseRubric(review);

		expect(proseQualityDoc).toContain(spokenVoicePhrase);
		expect(rubric.accepted).toBe(false);
		expect(rubric.issues.map((issue) => issue.code)).toEqual(['RUBRIC_VOICE']);
		expect(rubric.issues[0]?.message).toContain(spokenVoicePhrase);
	});

	it('rejects generic writing advice phrasing', () => {
		const result = evaluateModuleProseQuality({
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'advice',
						text: 'Mara Vey stands in court with a stolen crown and should raise the stakes for a strong hook.',
						firstMinuteQuestion: 'What proof exposes the debt?',
						audioNote: 'Keep the public shame audible.',
						acquisitionStrategy: 'Use betrayal.'
					}
				],
				winnerRationale: 'Mara faces public shame and relationship pressure.',
				rejectionNotes: ['Avoid abstract advice.']
			}
		});

		expect(result.accepted).toBe(false);
		expect(result.issues.map((issue) => issue.code)).toContain('GENERIC_WRITING_ADVICE');
	});

	it('rejects cliffhanger language without a payoff path', () => {
		const result = evaluateModuleProseQuality({
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'fake-question',
						text: 'Mara Vey loses her public name in court while her lover holds the stolen crown.',
						firstMinuteQuestion: 'Why is this mysterious?',
						audioNote: 'The public court pressure is audible.',
						acquisitionStrategy: 'Start with betrayal.'
					}
				],
				winnerRationale: 'Mara has public shame and lover betrayal.',
				rejectionNotes: ['Do not answer the question yet.']
			}
		});

		expect(result.accepted).toBe(false);
		expect(result.issues.map((issue) => issue.code)).toContain('FAKE_CLIFFHANGER');
	});

	it('rejects output whose spoken variants omit the named protagonist', () => {
		const result = evaluateModuleProseQuality({
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'mara-public-debt',
						text: 'The crown loses public trust in court because the debt exposes a stolen vow.',
						firstMinuteQuestion: 'What proof forces the price?',
						audioNote: 'Court pressure before rules.',
						acquisitionStrategy: 'Public shame first.'
					}
				],
				winnerRationale: 'Mara Vey has a public debt in the metadata, not the spoken variant.',
				rejectionNotes: ['Avoid lore first.']
			}
		});

		expect(result.accepted).toBe(false);
		expect(result.issues.map((issue) => issue.code)).toContain('MISSING_NAMED_SUBJECT');
	});

	it('accepts a single-word concrete subject when no protagonist name is supplied', () => {
		const review = {
			moduleId: 'cold-open-lab',
			output: {
				variants: [
					{
						id: 'single-name',
						text: 'Mara loses her public name in court because the lover brings proof of the stolen crown debt.',
						firstMinuteQuestion: 'What proof forces the debt into the next episode?',
						audioNote: 'Lead with Mara, the court, and the lover.',
						acquisitionStrategy: 'Public shame before crown rules.'
					}
				],
				winnerRationale: 'The public shame and relationship pressure are immediate.',
				rejectionNotes: ['Do not hide the cost in lore.']
			}
		};
		const result = evaluateModuleProseQuality(review);

		expect(result.accepted).toBe(true);
		expect(result.issues).toEqual([]);
		expect(evaluateProseRubric(review)).toEqual({ accepted: true, issues: [] });
	});

	it('rejects a generic line that names no person, place, or stake from the seed', () => {
		const genericLine = 'the story should raise the stakes and keep readers engaged.';
		const seedText = [
			coldOpenLabFixtureInput.protagonistName,
			coldOpenLabFixtureInput.logline,
			coldOpenLabFixtureInput.tabooLever,
			...coldOpenLabFixtureInput.mandatoryElements
		].join(' ');

		expect(genericLine.toLowerCase()).not.toContain(
			coldOpenLabFixtureInput.protagonistName.toLowerCase()
		);
		expect(genericLine.toLowerCase()).not.toContain('court');
		expect(genericLine.toLowerCase()).not.toContain('crown');
		expect(genericLine.toLowerCase()).not.toContain('lover');
		expect(seedText.toLowerCase()).toContain('mara vey');
		expect(seedText.toLowerCase()).toContain('court');
		expect(seedText.toLowerCase()).toContain('lover');

		const result = evaluateModuleProseQuality({
			moduleId: 'cold-open-lab',
			protagonistName: coldOpenLabFixtureInput.protagonistName,
			output: {
				variants: [
					{
						id: 'generic-line',
						text: genericLine,
						firstMinuteQuestion: 'What happens next in the story?',
						audioNote: 'Keep the opening generic for now.',
						acquisitionStrategy: 'Add tension here.'
					}
				],
				winnerRationale: 'This should hook the audience.',
				rejectionNotes: ['Make it compelling later.']
			}
		});

		expect(result.accepted).toBe(false);
		expect(result.issues.map((issue) => issue.code)).toEqual(
			expect.arrayContaining(['MISSING_NAMED_SUBJECT', 'GENERIC_WRITING_ADVICE'])
		);
	});

	it('fails the rubric when a line passes the floor without a concrete stake', () => {
		const review = {
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'padded-silence',
						text: 'Mara waits in silence.',
						firstMinuteQuestion: 'The court hears the debt.',
						audioNote: 'Public shame and a stolen price.',
						acquisitionStrategy: 'Accused in public.'
					}
				],
				winnerRationale: 'The lover brings proof.',
				rejectionNotes: ['Keep the accusation audible.']
			}
		};
		const floor = evaluateModuleProseQuality(review);
		const rubric = evaluateProseRubric(review);

		expect(proseQualityDoc).toContain(specificityPhrase);
		expect(proseQualityDoc).toContain(concreteStakePhrase);
		expect(floor.accepted).toBe(true);
		expect(floor.issues).toEqual([]);
		expect(rubric.accepted).toBe(false);
		expect(rubric.issues.map((issue) => issue.code)).toEqual([
			'RUBRIC_SPECIFICITY',
			'RUBRIC_CONCRETE_STAKE'
		]);
		expect(rubric.issues[0]?.message).toContain(specificityPhrase);
		expect(rubric.issues[1]?.message).toContain(concreteStakePhrase);
	});

	it('rejects promoted prose that depends on something the listener cannot hear', () => {
		const rubric = evaluateProseRubric({
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'seen-court',
						text: 'The image shows Mara losing her public name in court beside the stolen crown debt.',
						firstMinuteQuestion: 'What proof forces the debt?',
						audioNote: 'Lead with the court.',
						acquisitionStrategy: 'Public shame first.'
					}
				],
				winnerRationale: 'The lover brings proof.',
				rejectionNotes: ['Keep the accusation audible.']
			}
		});

		expect(proseQualityDoc).toContain(visualVoicePhrase);
		expect(rubric.accepted).toBe(false);
		expect(rubric.issues.map((issue) => issue.code)).toContain('RUBRIC_VOICE');
		expect(rubric.issues.map((issue) => issue.message).join(' ')).toContain(visualVoicePhrase);
	});

	it('accepts a concrete hospital scene that is not in the short place vocabulary', () => {
		const review = {
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'hospital-knife',
						text: 'Mara holds a knife to her lover\'s throat in the hospital. "Pay the price or your family dies."',
						firstMinuteQuestion: 'What proof forces the debt?',
						audioNote: 'Lead with the knife and the price.',
						acquisitionStrategy: 'Public shame first.'
					}
				],
				winnerRationale: 'The lover brings proof.',
				rejectionNotes: ['Keep the accusation audible.']
			}
		};
		const unlistedPlace = {
			...review,
			output: {
				...review.output,
				variants: [
					{
						...review.output.variants[0],
						id: 'warehouse-knife',
						text: 'Mara holds a knife to her lover\'s throat in the warehouse. "Pay the price or your family dies."'
					}
				]
			}
		};

		expect(evaluateModuleProseQuality(review).accepted).toBe(true);
		expect(evaluateProseRubric(review)).toEqual({ accepted: true, issues: [] });
		expect(evaluateModuleProseQuality(unlistedPlace).accepted).toBe(true);
		expect(evaluateProseRubric(unlistedPlace)).toEqual({ accepted: true, issues: [] });
	});

	it('accepts spoken dialogue that says look at or see the', () => {
		const review = {
			moduleId: 'cold-open-lab',
			protagonistName: 'Mara Vey',
			output: {
				variants: [
					{
						id: 'spoken-price',
						text: 'Mara slams the stolen crown onto the court floor. "Look at the price you paid," her lover says. "Your family is next."',
						firstMinuteQuestion: 'What proof forces the debt?',
						audioNote: 'Lead with the crown and the price.',
						acquisitionStrategy: 'Public shame first.'
					}
				],
				winnerRationale: 'The lover brings proof.',
				rejectionNotes: ['Keep the accusation audible.']
			}
		};

		expect(evaluateModuleProseQuality(review).accepted).toBe(true);
		expect(evaluateProseRubric(review)).toEqual({ accepted: true, issues: [] });
	});

	it('keeps council findings that mention look at or see the', () => {
		const rubric = evaluateProseRubric({
			moduleId: 'council-review',
			protagonistName: 'Mara Vey',
			output: {
				roles: [
					{
						finding: 'See the lover hand Mara the stolen proof in court before any lore.',
						evidence: 'The cold open already puts the name debt on the court floor.',
						revisionMove: 'Look at the price Mara pays and make the family debt public.',
						riskIfIgnored: 'Specific risk: listeners miss the court debt.'
					}
				],
				consensus: 'Keep the court, the lover, and the stolen name audible.',
				topRevisionMove: 'Make the lover pay a public price in court.'
			}
		});

		expect(rubric).toEqual({ accepted: true, issues: [] });
	});
});
