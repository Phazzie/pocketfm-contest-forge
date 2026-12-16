// Created: 2026-05-29 11:25

import {
	evaluateModuleProseQuality,
	evaluateProseRubric,
	GENERIC_WRITING_ADVICE_PHRASES,
	type ProseQualityIssue,
	type ProseQualityResult,
	type ProseQualityReview
} from '#lib/core/domain/proseQuality.js';
import { bingeDebtLedgerOutputSchema } from '#lib/story-modules/modules/binge-debt-ledger/contract.js';
import {
	dropOffSimulatorInputSchema,
	dropOffSimulatorOutputSchema
} from '#lib/story-modules/modules/drop-off-simulator/contract.js';
import {
	earTestInputSchema,
	earTestOutputSchema
} from '#lib/story-modules/modules/ear-test/contract.js';
import {
	repeatableRitualInputSchema,
	repeatableRitualOutputSchema
} from '#lib/story-modules/modules/repeatable-ritual/contract.js';
import {
	obsessionGraphInputSchema,
	obsessionGraphOutputSchema
} from '#lib/story-modules/modules/obsession-graph/contract.js';
import { cliffhangerFuturesOutputSchema } from '#lib/story-modules/modules/cliffhanger-futures/contract.js';
import {
	tropeMutationLabInputSchema,
	tropeMutationLabOutputSchema
} from '#lib/story-modules/modules/trope-mutation-lab/contract.js';
import {
	councilReviewOutputSchema,
	councilRoleIds
} from '#lib/story-modules/modules/council-review/contract.js';

export type LiveModuleQualityGate = (review: ProseQualityReview) => ProseQualityResult;

export function evaluateLiveModuleQuality(
	review: ProseQualityReview,
	floor: LiveModuleQualityGate = evaluateModuleProseQuality
): ProseQualityResult {
	const floorResult = floor(review);
	const rubricResult = evaluateProseRubric(review);

	return {
		accepted: floorResult.accepted && rubricResult.accepted,
		issues: [...floorResult.issues, ...rubricResult.issues]
	};
}

export interface LiveModuleQualityReviewRequest {
	moduleId: string;
	input: unknown;
	output: unknown;
}

export type LiveModuleQualityReviewBuilder = (
	request: LiveModuleQualityReviewRequest
) => ProseQualityReview;

export interface LiveModuleQualityGateConfig {
	buildReview: LiveModuleQualityReviewBuilder;
	qualityGate?: LiveModuleQualityGate;
}

export type LiveModuleQualityGateRegistry = ReadonlyMap<string, LiveModuleQualityGateConfig>;

export const defaultLiveModuleQualityGateRegistry: LiveModuleQualityGateRegistry = new Map([
	[
		'cold-open-lab',
		{
			buildReview: buildColdOpenQualityReview
		}
	],
	[
		'obsession-graph',
		{
			buildReview: buildObsessionGraphQualityReview,
			qualityGate: evaluateObsessionGraphQuality
		}
	],
	[
		'drop-off-simulator',
		{
			buildReview: buildDropOffSimulatorQualityReview,
			qualityGate: evaluateDropOffSimulatorQuality
		}
	],
	[
		'ear-test',
		{
			buildReview: buildEarTestQualityReview,
			qualityGate: evaluateEarTestQuality
		}
	],
	[
		'binge-debt-ledger',
		{
			buildReview: buildBingeDebtLedgerQualityReview,
			qualityGate: evaluateBingeDebtLedgerQuality
		}
	],
	[
		'cliffhanger-futures',
		{
			buildReview: buildCliffhangerFuturesQualityReview,
			qualityGate: evaluateCliffhangerFuturesQuality
		}
	],
	[
		'trope-mutation-lab',
		{
			buildReview: buildTropeMutationLabQualityReview,
			qualityGate: evaluateTropeMutationLabQuality
		}
	],
	[
		'repeatable-ritual',
		{
			buildReview: buildRepeatableRitualQualityReview,
			qualityGate: evaluateRepeatableRitualQuality
		}
	],
	[
		'council-review',
		{
			buildReview: buildCouncilReviewQualityReview,
			qualityGate: evaluateCouncilReviewQuality
		}
	]
]);

function buildColdOpenQualityReview(request: LiveModuleQualityReviewRequest): ProseQualityReview {
	const protagonistName = readStringProperty(request.input, 'protagonistName');

	if (protagonistName) {
		return {
			moduleId: request.moduleId,
			protagonistName,
			output: request.output
		};
	}

	return {
		moduleId: request.moduleId,
		output: request.output
	};
}

function buildObsessionGraphQualityReview(
	request: LiveModuleQualityReviewRequest
): ProseQualityReview {
	const protagonistName = readStringProperty(request.input, 'protagonistName');

	return {
		moduleId: request.moduleId,
		...(protagonistName ? { protagonistName } : {}),
		input: request.input,
		output: request.output
	};
}

export function evaluateObsessionGraphQuality(review: ProseQualityReview): ProseQualityResult {
	const parsedOutput = obsessionGraphOutputSchema.safeParse(review.output);

	if (!parsedOutput.success) return evaluateModuleProseQuality(review);

	const floor = evaluateModuleProseQuality(
		proseReview(review, displayedGraphLines(parsedOutput.data))
	);
	const rubric = evaluateProseRubric(
		proseReview(review, displayedGraphLines(parsedOutput.data, { includeBargainText: false }))
	);
	const issues = [...floor.issues, ...rubric.issues];
	const parsedInput = obsessionGraphInputSchema.safeParse(review.input);

	if (!parsedInput.success) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.input`,
			message: 'Obsession graph needs the seed before it can check desire.',
			severity: 'error'
		});
	} else if (
		!namesSeedDesire(substantiveDesireProse(parsedOutput.data), desireTerms(parsedInput.data), [
			parsedInput.data.emotionalPromise,
			parsedInput.data.tabooLever
		])
	) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.output`,
			message: 'Obsession graph names no desire from the seed.',
			severity: 'error'
		});
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function proseReview(review: ProseQualityReview, lines: string[]): ProseQualityReview {
	return {
		...review,
		output: {
			variants: lines.map((text, index) => ({
				id: `shown-${index + 1}`,
				text
			}))
		}
	};
}

function displayedGraphLines(
	output: {
		nodes: { wants: string; punishedFor: string }[];
		variants: { text: string; desire: string; cost: string }[];
		winnerRationale: string;
	},
	options: { includeBargainText?: boolean } = {}
): string[] {
	const includeBargainText = options.includeBargainText ?? true;

	return [
		...output.nodes.flatMap((node) => [node.wants, node.punishedFor]),
		...output.variants.flatMap((variant) => [
			...(includeBargainText ? [variant.text] : []),
			variant.desire,
			variant.cost
		]),
		output.winnerRationale
	]
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

function substantiveDesireProse(output: {
	nodes: { wants: string }[];
	variants: { text: string; desire: string }[];
	winnerRationale: string;
}): string {
	return [
		...output.nodes.map((node) => node.wants),
		...output.variants.flatMap((variant) => [variant.text, variant.desire]),
		output.winnerRationale
	].join(' ');
}

function desireTerms(input: { emotionalPromise: string; tabooLever: string }): string[] {
	const terms = `${input.emotionalPromise} ${input.tabooLever}`
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((term) => term.length >= 3 && !desireStopWords.has(term));

	return [...new Set(terms)];
}

function namesSeedDesire(prose: string, terms: string[], faithfulPhrases: string[]): boolean {
	if (terms.length === 0) {
		const lowerProse = prose.toLowerCase();
		return faithfulPhrases.some((phrase) => {
			const normalized = phrase.trim().toLowerCase();
			return normalized.length > 0 && lowerProse.includes(normalized);
		});
	}

	return terms.some((term) => new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i').test(prose));
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDropOffSimulatorQualityReview(
	request: LiveModuleQualityReviewRequest
): ProseQualityReview {
	const protagonistName = readStringProperty(request.input, 'protagonistName');

	return {
		moduleId: request.moduleId,
		...(protagonistName ? { protagonistName } : {}),
		input: request.input,
		output: request.output
	};
}

export function evaluateDropOffSimulatorQuality(review: ProseQualityReview): ProseQualityResult {
	const parsedOutput = dropOffSimulatorOutputSchema.safeParse(review.output);

	if (!parsedOutput.success) return evaluateModuleProseQuality(review);

	const output = parsedOutput.data;
	const floor = evaluateModuleProseQuality(proseReview(review, displayedDropOffLines(output)));
	const rubric = evaluateProseRubric(
		proseReview(review, displayedDropOffLines(output, { includeReplacement: false }))
	);
	const issues = [...floor.issues, ...rubric.issues];
	const parsedInput = dropOffSimulatorInputSchema.safeParse(review.input);

	if (!parsedInput.success) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.input`,
			message: 'Drop-off simulator needs the accepted cold open before it can check the minute.',
			severity: 'error'
		});
	} else {
		if (!namesOpeningMinute(output.minute, parsedInput.data.opening)) {
			issues.push({
				code: 'MISSING_SPECIFIC_COST',
				field: `${review.moduleId}.minute`,
				message:
					'Drop-off simulator names a minute that does not appear in the accepted cold open.',
				severity: 'error'
			});
		}

		if (!precedingSentenceOccursInOpening(output.precedingSentence, parsedInput.data.opening)) {
			issues.push({
				code: 'MISSING_SPECIFIC_COST',
				field: `${review.moduleId}.precedingSentence`,
				message: 'Drop-off simulator preceding sentence does not occur in the accepted cold open.',
				severity: 'error'
			});
		}
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function displayedDropOffLines(
	output: {
		minute: string;
		precedingSentence: string;
		reason: string;
		variants: { text: string }[];
	},
	options: { includeReplacement?: boolean } = {}
): string[] {
	const includeReplacement = options.includeReplacement ?? true;

	return [
		output.minute,
		output.precedingSentence,
		output.reason,
		...(includeReplacement ? output.variants.map((variant) => variant.text) : [])
	]
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

function precedingSentenceOccursInOpening(sentence: string, opening: string): boolean {
	return quotedTextOccursInOpening(sentence, opening);
}

function buildEarTestQualityReview(request: LiveModuleQualityReviewRequest): ProseQualityReview {
	const protagonistName = readStringProperty(request.input, 'protagonistName');

	return {
		moduleId: request.moduleId,
		...(protagonistName ? { protagonistName } : {}),
		input: request.input,
		output: request.output
	};
}

export function evaluateEarTestQuality(review: ProseQualityReview): ProseQualityResult {
	const parsedOutput = earTestOutputSchema.safeParse(review.output);

	if (!parsedOutput.success) return evaluateModuleProseQuality(review);

	const output = parsedOutput.data;
	const floor = evaluateModuleProseQuality(proseReview(review, displayedEarTestLines(output)));
	const rubric = evaluateProseRubric(
		proseReview(review, displayedEarTestLines(output, { includeSpokenLine: false }))
	);
	const issues = [...floor.issues, ...rubric.issues];
	const parsedInput = earTestInputSchema.safeParse(review.input);

	if (!parsedInput.success) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.input`,
			message: 'Ear test needs the accepted cold open before it can check the quoted line.',
			severity: 'error'
		});
	} else if (!quotedTextOccursInOpening(output.quotedLine, parsedInput.data.opening)) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.quotedLine`,
			message: 'Ear test quoted line does not occur in the accepted cold open.',
			severity: 'error'
		});
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function displayedEarTestLines(
	output: {
		quotedLine: string;
		reason: string;
		variants: { text: string }[];
	},
	options: { includeSpokenLine?: boolean } = {}
): string[] {
	const includeSpokenLine = options.includeSpokenLine ?? true;

	return [
		output.quotedLine,
		output.reason,
		...(includeSpokenLine ? output.variants.map((variant) => variant.text) : [])
	]
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

function quotedTextOccursInOpening(quotedLine: string, opening: string): boolean {
	const quoted = normalizeQuotedText(quotedLine);
	const source = normalizeQuotedText(opening);

	return quoted.length > 0 && source.includes(quoted);
}

function normalizeQuotedText(value: string): string {
	return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function namesOpeningMinute(named: string, opening: string): boolean {
	const namedMinutes = minuteIdsIn(named);

	if (namedMinutes.length === 0) return false;

	const allowed = new Set(openingMinuteIds(opening));

	return namedMinutes.every((minute) => allowed.has(minute));
}

function openingMinuteIds(opening: string): string[] {
	const found = minuteIdsIn(opening);

	return found.length > 0 ? found : ['1'];
}

function minuteIdsIn(text: string): string[] {
	const ids: string[] = [];
	const pattern = new RegExp(minuteMention.source, 'gi');

	for (const match of text.matchAll(pattern)) {
		const token = (match[1] ?? match[2] ?? '').toLowerCase();
		const id = minuteWordToId[token] ?? token;

		if (id) ids.push(id);
	}

	return [...new Set(ids)];
}

const minuteWordToId: Record<string, string> = {
	one: '1',
	first: '1',
	two: '2',
	second: '2',
	three: '3',
	third: '3',
	four: '4',
	fourth: '4',
	five: '5',
	fifth: '5',
	six: '6',
	sixth: '6',
	seven: '7',
	seventh: '7',
	eight: '8',
	eighth: '8',
	nine: '9',
	ninth: '9',
	ten: '10',
	tenth: '10'
};

const minuteMention =
	/\b(?:minute\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)|(?:the\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+minute)\b/gi;

function buildRepeatableRitualQualityReview(
	request: LiveModuleQualityReviewRequest
): ProseQualityReview {
	const protagonistName = readStringProperty(request.input, 'protagonistName');

	return {
		moduleId: request.moduleId,
		...(protagonistName ? { protagonistName } : {}),
		input: request.input,
		output: request.output
	};
}

export function evaluateRepeatableRitualQuality(review: ProseQualityReview): ProseQualityResult {
	const parsedOutput = repeatableRitualOutputSchema.safeParse(review.output);

	if (!parsedOutput.success) return evaluateModuleProseQuality(review);

	const output = parsedOutput.data;
	const floor = evaluateModuleProseQuality(proseReview(review, displayedRitualLines(output)));
	const rubric = evaluateProseRubric(
		proseReview(review, displayedRitualLines(output, { includeCue: false }))
	);
	const issues = [...floor.issues, ...rubric.issues];
	const parsedInput = repeatableRitualInputSchema.safeParse(review.input);

	if (!parsedInput.success) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.input`,
			message:
				'Repeatable ritual needs the accepted cold open and the accepted endings before it can check the ritual.',
			severity: 'error'
		});
	} else if (
		parsedInput.data.graph &&
		!namesGraphPressure(displayedRitualLines(output).join(' '), parsedInput.data.graph)
	) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.output`,
			message: 'Repeatable ritual does not use the accepted obsession graph.',
			severity: 'error'
		});
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function displayedRitualLines(
	output: {
		ritual: string;
		forbiddenVariation: string;
		escalation: string;
		variants: { text: string }[];
	},
	options: { includeCue?: boolean } = {}
): string[] {
	const includeCue = options.includeCue ?? true;

	return [
		output.ritual,
		output.forbiddenVariation,
		output.escalation,
		...(includeCue ? output.variants.map((variant) => variant.text) : [])
	]
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

function namesGraphPressure(
	prose: string,
	graph: {
		desire: string;
		cost: string;
		nodes: { wants: string }[];
	}
): boolean {
	const source = [graph.desire, graph.cost, ...graph.nodes.map((node) => node.wants)];
	const terms = source
		.join(' ')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((term) => term.length >= 4 && !desireStopWords.has(term));
	const uniqueTerms = [...new Set(terms)];

	if (uniqueTerms.length === 0) {
		const lowerProse = prose.toLowerCase();
		return source.some((phrase) => {
			const normalized = phrase.trim().toLowerCase();
			return normalized.length > 0 && lowerProse.includes(normalized);
		});
	}

	return uniqueTerms.some((term) => new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i').test(prose));
}

function buildBingeDebtLedgerQualityReview(
	request: LiveModuleQualityReviewRequest
): ProseQualityReview {
	return {
		moduleId: request.moduleId,
		output: request.output
	};
}

function buildCliffhangerFuturesQualityReview(
	request: LiveModuleQualityReviewRequest
): ProseQualityReview {
	return {
		moduleId: request.moduleId,
		output: request.output
	};
}

function buildTropeMutationLabQualityReview(
	request: LiveModuleQualityReviewRequest
): ProseQualityReview {
	return {
		moduleId: request.moduleId,
		input: request.input,
		output: request.output
	};
}

function buildCouncilReviewQualityReview(
	request: LiveModuleQualityReviewRequest
): ProseQualityReview {
	return {
		moduleId: request.moduleId,
		input: request.input,
		output: request.output
	};
}

function evaluateBingeDebtLedgerQuality(review: ProseQualityReview): ProseQualityResult {
	const parsed = bingeDebtLedgerOutputSchema.safeParse(review.output);
	const issues: ProseQualityIssue[] = [];

	if (!parsed.success) {
		return evaluateModuleProseQuality(review);
	}

	const output = parsed.data;
	const collectibleDebts = [...output.openedDebts, ...output.staleDebts];
	const payoffDebtIds = new Set(output.payoffWindows.map((window) => window.debtId));
	const proseText = [
		...output.openedDebts.flatMap((debt) => [debt.label, debt.payoffWindow, debt.interest]),
		...output.paidDebts.flatMap((debt) => [debt.label, debt.payoffWindow, debt.interest]),
		...output.staleDebts.flatMap((debt) => [debt.label, debt.payoffWindow, debt.interest]),
		...output.payoffWindows.flatMap((window) => [
			window.debtId,
			window.episodeRange,
			window.requiredEscalation
		]),
		output.auditorNote
	].join(' ');
	const lowerProse = proseText.toLowerCase();

	if (collectibleDebts.length === 0) {
		issues.push({
			code: 'NO_PROSE_CANDIDATES',
			field: `${review.moduleId}.openedDebts`,
			message: 'Binge Debt Ledger must open or escalate at least one collectible debt.',
			severity: 'error'
		});
	}

	const debtsWithoutPayoff = collectibleDebts.filter((debt) => !payoffDebtIds.has(debt.id));

	if (debtsWithoutPayoff.length > 0) {
		issues.push({
			code: 'FAKE_CLIFFHANGER',
			field: `${review.moduleId}.payoffWindows`,
			message: `Every open or stale debt needs a matching payoff window: ${debtsWithoutPayoff
				.map((debt) => debt.id)
				.join(', ')}.`,
			severity: 'error'
		});
	}

	const genericPhrase = GENERIC_WRITING_ADVICE_PHRASES.find((phrase) =>
		lowerProse.includes(phrase)
	);

	if (genericPhrase) {
		issues.push({
			code: 'GENERIC_WRITING_ADVICE',
			field: `${review.moduleId}.output`,
			message: `Binge Debt Ledger used generic writing-advice phrasing: "${genericPhrase}".`,
			severity: 'error'
		});
	}

	if (!hasAny(lowerProse, debtCostTerms)) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.output`,
			message:
				'Binge Debt Ledger needs a relationship, public status, secret, trust, name, or price cost.',
			severity: 'error'
		});
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function evaluateCliffhangerFuturesQuality(review: ProseQualityReview): ProseQualityResult {
	const parsed = cliffhangerFuturesOutputSchema.safeParse(review.output);
	const issues: ProseQualityIssue[] = [];

	if (!parsed.success) {
		return evaluateModuleProseQuality(review);
	}

	const output = parsed.data;
	const recommendationIds = new Set(output.candidates.map((candidate) => candidate.id));
	const proseText = [
		...output.candidates.flatMap((candidate) => [
			candidate.text,
			candidate.unansweredQuestion,
			candidate.payoffPath,
			candidate.payoffWarning
		]),
		output.marketRationale
	].join(' ');
	const lowerProse = proseText.toLowerCase();

	if (!recommendationIds.has(output.recommendationId)) {
		issues.push({
			code: 'FAKE_CLIFFHANGER',
			field: `${review.moduleId}.recommendationId`,
			message: `Cliffhanger Futures recommendationId must match one candidate id: ${output.recommendationId}.`,
			severity: 'error'
		});
	}

	const genericPhrase = GENERIC_WRITING_ADVICE_PHRASES.find((phrase) =>
		lowerProse.includes(phrase)
	);

	if (genericPhrase) {
		issues.push({
			code: 'GENERIC_WRITING_ADVICE',
			field: `${review.moduleId}.output`,
			message: `Cliffhanger Futures used generic writing-advice phrasing: "${genericPhrase}".`,
			severity: 'error'
		});
	}

	if (!hasAny(lowerProse, debtCostTerms)) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.output`,
			message:
				'Cliffhanger Futures needs a relationship, public status, secret, trust, name, or price cost.',
			severity: 'error'
		});
	}

	for (const candidate of output.candidates) {
		const lowerPayoffPath = candidate.payoffPath.toLowerCase();
		const lowerWarning = candidate.payoffWarning.toLowerCase();

		if (!hasAny(lowerPayoffPath, cliffhangerPayoffTerms)) {
			issues.push({
				code: 'FAKE_CLIFFHANGER',
				field: `${review.moduleId}.candidates.${candidate.id}.payoffPath`,
				message: `Cliffhanger ${candidate.id} needs a playable next-episode payoff path, not only withheld information.`,
				severity: 'error'
			});
		}

		if (!hasAny(lowerPayoffPath, cliffhangerNextEpisodeTerms)) {
			issues.push({
				code: 'FAKE_CLIFFHANGER',
				field: `${review.moduleId}.candidates.${candidate.id}.payoffPath`,
				message: `Cliffhanger ${candidate.id} must name the next episode movement or consequence.`,
				severity: 'error'
			});
		}

		if (
			!startsWithAny(lowerWarning, cliffhangerWarningPrefixes) ||
			!hasAny(lowerWarning, cliffhangerWarningTerms)
		) {
			issues.push({
				code: 'FAKE_CLIFFHANGER',
				field: `${review.moduleId}.candidates.${candidate.id}.payoffWarning`,
				message: `Cliffhanger ${candidate.id} must name the audience-frustration risk if payoff is delayed.`,
				severity: 'error'
			});
		}
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function evaluateTropeMutationLabQuality(review: ProseQualityReview): ProseQualityResult {
	const parsedOutput = tropeMutationLabOutputSchema.safeParse(review.output);
	const parsedInput = tropeMutationLabInputSchema.safeParse(review.input);
	const issues: ProseQualityIssue[] = [];

	if (!parsedOutput.success) {
		return evaluateModuleProseQuality(review);
	}

	const output = parsedOutput.data;
	const proseText = [
		output.expectedTrope,
		output.mutationRule,
		output.preservedPromise,
		output.confusionGuardrail,
		output.serialEngine,
		output.sceneProof,
		...output.episodePressure,
		output.rejectionNote
	].join(' ');
	const lowerProse = proseText.toLowerCase();
	const lowerTrope = output.expectedTrope.toLowerCase();
	const lowerMutation = output.mutationRule.toLowerCase();

	const genericPhrase = GENERIC_WRITING_ADVICE_PHRASES.find((phrase) =>
		lowerProse.includes(phrase)
	);

	if (genericPhrase) {
		issues.push({
			code: 'GENERIC_WRITING_ADVICE',
			field: `${review.moduleId}.output`,
			message: `Trope Mutation Lab used generic writing-advice phrasing: "${genericPhrase}".`,
			severity: 'error'
		});
	}

	if (!hasAny(lowerTrope, familiarTropeTerms)) {
		issues.push({
			code: 'NO_PROSE_CANDIDATES',
			field: `${review.moduleId}.expectedTrope`,
			message: 'Trope Mutation Lab must start from a recognizable genre doorway.',
			severity: 'error'
		});
	}

	if (!hasAny(lowerMutation, mutationTerms) || lowerMutation === lowerTrope) {
		issues.push({
			code: 'ABSTRACT_SCENE_PRESSURE',
			field: `${review.moduleId}.mutationRule`,
			message: 'Trope Mutation Lab must name a specific inversion, subversion, or rule change.',
			severity: 'error'
		});
	}

	if (!hasAny(output.serialEngine.toLowerCase(), serialEngineTerms)) {
		issues.push({
			code: 'ABSTRACT_SCENE_PRESSURE',
			field: `${review.moduleId}.serialEngine`,
			message: 'Trope Mutation Lab must describe a repeatable episode engine.',
			severity: 'error'
		});
	}

	const sceneTerms = parsedInput.success
		? tropeSceneTermsForGenre(parsedInput.data.contestGenre)
		: tropeSceneTerms;

	if (
		!hasAny(output.sceneProof.toLowerCase(), sceneTerms) ||
		!hasAny(output.sceneProof.toLowerCase(), debtCostTerms)
	) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.sceneProof`,
			message:
				'Trope Mutation Lab needs one concrete scene proof with a place, action, and relationship or status cost.',
			severity: 'error'
		});
	}

	const contestTerms = parsedInput.success
		? contestPromiseTerms([
				parsedInput.data.contestGenre,
				parsedInput.data.contestName,
				...parsedInput.data.mandatoryElements,
				parsedInput.data.emotionalPromise,
				parsedInput.data.tabooLever
			])
		: [];

	if (contestTerms.length > 0 && !hasAny(lowerProse, contestTerms)) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.preservedPromise`,
			message:
				'Trope Mutation Lab must preserve at least one concrete contest lane or mandatory element.',
			severity: 'error'
		});
	}

	const weakEpisodePressure = output.episodePressure.filter(
		(pressure) =>
			!startsWithAny(pressure.toLowerCase(), tropeEpisodePressurePrefixes) ||
			!hasAny(pressure.toLowerCase(), serialEngineTerms) ||
			!hasAny(pressure.toLowerCase(), debtCostTerms)
	);

	if (weakEpisodePressure.length > 0) {
		issues.push({
			code: 'ABSTRACT_SCENE_PRESSURE',
			field: `${review.moduleId}.episodePressure`,
			message:
				'Trope Mutation Lab episode pressure must start with a repeat cue, be repeatable, and carry a concrete cost.',
			severity: 'error'
		});
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function evaluateCouncilReviewQuality(review: ProseQualityReview): ProseQualityResult {
	const parsed = councilReviewOutputSchema.safeParse(review.output);
	const issues: ProseQualityIssue[] = [];

	if (!parsed.success) {
		return evaluateModuleProseQuality(review);
	}

	const output = parsed.data;
	const roleIds = output.roles.map((role) => role.role);
	const uniqueRoleIds = new Set(roleIds);
	const proseText = [
		...output.roles.flatMap((role) => [
			role.finding,
			role.evidence,
			role.revisionMove,
			role.riskIfIgnored
		]),
		output.consensus,
		output.topRevisionMove
	].join(' ');
	const lowerProse = proseText.toLowerCase();

	if (uniqueRoleIds.size !== councilRoleIds.length) {
		issues.push({
			code: 'NO_PROSE_CANDIDATES',
			field: `${review.moduleId}.roles`,
			message: 'Council Review must return each required council role exactly once.',
			severity: 'error'
		});
	}

	for (const requiredRole of councilRoleIds) {
		if (!uniqueRoleIds.has(requiredRole)) {
			issues.push({
				code: 'NO_PROSE_CANDIDATES',
				field: `${review.moduleId}.roles`,
				message: `Council Review is missing required role ${requiredRole}.`,
				severity: 'error'
			});
		}
	}

	const genericPhrase = GENERIC_WRITING_ADVICE_PHRASES.find((phrase) =>
		lowerProse.includes(phrase)
	);

	if (genericPhrase) {
		issues.push({
			code: 'GENERIC_WRITING_ADVICE',
			field: `${review.moduleId}.output`,
			message: `Council Review used generic writing-advice phrasing: "${genericPhrase}".`,
			severity: 'error'
		});
	}

	for (const role of output.roles) {
		const lowerFinding = role.finding.toLowerCase();
		const lowerEvidence = role.evidence.toLowerCase();
		const lowerRevisionMove = role.revisionMove.toLowerCase();
		const lowerRisk = role.riskIfIgnored.toLowerCase();

		if (!hasAny(`${lowerFinding} ${lowerEvidence}`, councilEvidenceTerms)) {
			issues.push({
				code: 'ABSTRACT_SCENE_PRESSURE',
				field: `${review.moduleId}.roles.${role.role}.evidence`,
				message: `Council role ${role.role} must cite concrete story, contest, or artifact evidence.`,
				severity: 'error'
			});
		}

		if (
			!hasAny(lowerRevisionMove, revisionMoveTerms) ||
			!hasAny(lowerRevisionMove, debtCostTerms)
		) {
			issues.push({
				code: 'MISSING_SPECIFIC_COST',
				field: `${review.moduleId}.roles.${role.role}.revisionMove`,
				message: `Council role ${role.role} needs a playable revision move with a concrete cost.`,
				severity: 'error'
			});
		}

		if (!startsWithAny(lowerRisk, councilRiskPrefixes) || !hasAny(lowerRisk, councilRiskTerms)) {
			issues.push({
				code: 'MISSING_SPECIFIC_COST',
				field: `${review.moduleId}.roles.${role.role}.riskIfIgnored`,
				message: `Council role ${role.role} must name a specific risk if ignored.`,
				severity: 'error'
			});
		}

		if (role.confidence <= 0 || role.confidence >= 1) {
			issues.push({
				code: 'ABSTRACT_SCENE_PRESSURE',
				field: `${review.moduleId}.roles.${role.role}.confidence`,
				message: `Council role ${role.role} confidence must not be a fake absolute.`,
				severity: 'error'
			});
		}
	}

	if (!hasAny(output.topRevisionMove.toLowerCase(), revisionMoveTerms)) {
		issues.push({
			code: 'MISSING_SPECIFIC_COST',
			field: `${review.moduleId}.topRevisionMove`,
			message: 'Council Review must name one concrete top revision move.',
			severity: 'error'
		});
	}

	return {
		accepted: issues.every((issue) => issue.severity !== 'error'),
		issues
	};
}

function readStringProperty(value: unknown, key: string): string | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const property = (value as Record<string, unknown>)[key];
	return typeof property === 'string' && property.trim().length > 0 ? property : undefined;
}

function hasAny(text: string, terms: string[]): boolean {
	return terms.some((term) => text.includes(term));
}

function startsWithAny(text: string, prefixes: string[]): boolean {
	return prefixes.some((prefix) => text.trimStart().startsWith(prefix));
}

function contestPromiseTerms(values: string[]): string[] {
	const terms = values
		.flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/))
		.map((term) => term.trim())
		.filter((term) => term.length >= 4 && !contestStopWords.has(term));

	return [...new Set(terms)];
}

function tropeSceneTermsForGenre(genre: string): string[] {
	const terms = new Set([...tropeSceneTerms, ...(tropeSceneTermsByGenre[genre] ?? [])]);
	return [...terms];
}

const desireStopWords = new Set([
	'about',
	'again',
	'all',
	'and',
	'any',
	'are',
	'been',
	'being',
	'but',
	'can',
	'could',
	'every',
	'for',
	'from',
	'had',
	'has',
	'have',
	'her',
	'him',
	'his',
	'into',
	'its',
	'makes',
	'may',
	'not',
	'off',
	'other',
	'our',
	'out',
	'over',
	'person',
	'she',
	'should',
	'someone',
	'than',
	'that',
	'the',
	'their',
	'them',
	'then',
	'there',
	'these',
	'they',
	'this',
	'those',
	'was',
	'were',
	'what',
	'when',
	'which',
	'who',
	'with',
	'would',
	'you',
	'your'
]);

const debtCostTerms = [
	'betrayal',
	'cost',
	'court',
	'debt',
	'family',
	'lover',
	'name',
	'price',
	'public',
	'relationship',
	'reputation',
	'secret',
	'shame',
	'status',
	'trust'
];

const familiarTropeTerms = [
	'arranged',
	'betrayal',
	'chosen',
	'curse',
	'cursed',
	'enemies',
	'forbidden',
	'heir',
	'identity',
	'marriage',
	'power',
	'prophecy',
	'revenge',
	'rightful',
	'secret',
	'throne',
	'vampire',
	'werewolf'
];

const mutationTerms = [
	'except',
	'instead',
	'invert',
	'inverts',
	'mutation',
	'only',
	'reverse',
	'reverses',
	'rule',
	'subvert',
	'subverts',
	'twist'
];

const serialEngineTerms = [
	'each',
	'episode',
	'every',
	'payoff',
	'recur',
	'recurring',
	'repeat',
	'repeatable',
	'serial',
	'whenever'
];

const tropeEpisodePressurePrefixes = ['every episode', 'each episode', 'whenever'];

const tropeSceneTerms = [
	'accusation',
	'altar',
	'court',
	'crowd',
	'crown',
	'execution',
	'lover',
	'name',
	'public',
	'room',
	'throne',
	'trial',
	'witness'
];

const tropeSceneTermsByGenre: Record<string, string[]> = {
	'werewolf-saga': ['alpha', 'bond', 'border', 'den', 'forest', 'luna', 'pack', 'ritual'],
	romantasy: ['altar', 'bond', 'court', 'garden', 'magic', 'palace', 'ritual', 'tower'],
	'thriller-system': ['alley', 'countdown', 'elevator', 'hospital', 'lab', 'screen', 'station'],
	'dark-academy': ['archive', 'classroom', 'dorm', 'hall', 'library', 'office', 'ritual', 'school']
};

const contestStopWords = new Set([
	'and',
	'contest',
	'every',
	'from',
	'genre',
	'into',
	'makes',
	'promise',
	'story',
	'that',
	'with'
]);

const councilEvidenceTerms = [
	'accusation',
	'artifact',
	'brief',
	'contest',
	'court',
	'crown',
	'debt',
	'episode',
	'evidence',
	'lover',
	'mara',
	'name',
	'proof',
	'public',
	'throne',
	'witness'
];

const revisionMoveTerms = [
	'add',
	'cut',
	'delay',
	'force',
	'keep',
	'lock',
	'make',
	'mark',
	'move',
	'pay',
	'put',
	'rebuild',
	'reveal',
	'rewrite',
	'save',
	'track'
];

const councilRiskTerms = [
	'abstract',
	'confuse',
	'confusion',
	'drain',
	'drop',
	'fake',
	'frustrat',
	'generic',
	'lose',
	'loses',
	'miss',
	'rejection',
	'stale',
	'trust',
	'weak'
];

const councilRiskPrefixes = ['specific risk:', 'audience risk:'];

const cliffhangerPayoffTerms = [
	'because',
	'choice',
	'clue',
	'confession',
	'consequence',
	'cost',
	'debt',
	'episode',
	'forces',
	'learns',
	'moves',
	'pay',
	'payoff',
	'price',
	'proof',
	'reveal',
	'reveals',
	'witness'
];

const cliffhangerNextEpisodeTerms = [
	'episode',
	'next',
	'consequence',
	'clue',
	'proof',
	'reveal',
	'reveals',
	'witness'
];

const cliffhangerWarningTerms = [
	'audience',
	'abstract',
	'confuse',
	'delayed',
	'fake',
	'frustrate',
	'frustrating',
	'lore',
	'risks',
	'risk',
	'secondary',
	'trust',
	'withhold'
];

const cliffhangerWarningPrefixes = ['audience frustration risk:', 'audience trust risk:'];
