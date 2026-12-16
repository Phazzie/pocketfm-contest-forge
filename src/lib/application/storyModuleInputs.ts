// Created: 2026-05-29 11:03

import type {
	ContestBrief,
	EpisodeBlueprint,
	ForgeRequest
} from '#lib/core/contracts/contestForgeContract.js';
import type { StoryStudioArtifact } from '#lib/core/contracts/storyStudioContract.js';
import type { StoryState, StoryDebt } from '#lib/core/story-state/storyStateContract.js';
import type {
	BingeDebtLedgerInput,
	BingeDebtLedgerOutput,
	LedgerDebt
} from '#lib/story-modules/modules/binge-debt-ledger/contract.js';
import { bingeDebtLedgerOutputSchema } from '#lib/story-modules/modules/binge-debt-ledger/contract.js';
import type {
	CliffhangerFuturesInput,
	CliffhangerFuturesOutput
} from '#lib/story-modules/modules/cliffhanger-futures/contract.js';
import { cliffhangerFuturesOutputSchema } from '#lib/story-modules/modules/cliffhanger-futures/contract.js';
import type {
	ColdOpenLabInput,
	ColdOpenLabOutput
} from '#lib/story-modules/modules/cold-open-lab/contract.js';
import {
	dropOffSimulatorOutputSchema,
	type DropOffSimulatorInput
} from '#lib/story-modules/modules/drop-off-simulator/contract.js';
import {
	earTestOutputSchema,
	type EarTestInput
} from '#lib/story-modules/modules/ear-test/contract.js';
import {
	repeatableRitualOutputSchema,
	type RepeatableRitualGraph,
	type RepeatableRitualInput
} from '#lib/story-modules/modules/repeatable-ritual/contract.js';
import { coldOpenLabOutputSchema } from '#lib/story-modules/modules/cold-open-lab/contract.js';
import type {
	CouncilAcceptedArtifact,
	CouncilArtifactIssue,
	CouncilRejectedArtifact,
	CouncilReviewInput
} from '#lib/story-modules/modules/council-review/contract.js';
import { visibleCouncilReviewInput } from '#lib/story-modules/modules/council-review/prompts.js';
import {
	obsessionGraphOutputSchema,
	type ObsessionGraphInput,
	type ObsessionGraphOutput
} from '#lib/story-modules/modules/obsession-graph/contract.js';
import type { TropeMutationLabInput } from '#lib/story-modules/modules/trope-mutation-lab/contract.js';
import { tropeMutationLabOutputSchema } from '#lib/story-modules/modules/trope-mutation-lab/contract.js';

export function buildObsessionGraphInput(
	request: ForgeRequest,
	brief: ContestBrief
): ObsessionGraphInput {
	return {
		workingTitle: request.seed.workingTitle,
		protagonistName: request.seed.protagonistName,
		logline: request.seed.logline,
		emotionalPromise: request.seed.emotionalPromise,
		tabooLever: request.seed.tabooLever,
		contestName: brief.contestName,
		contestLane: brief.id,
		mandatoryElements: brief.mandatoryElements,
		riskTolerance: request.riskTolerance
	};
}

export function buildColdOpenLabInput(
	request: ForgeRequest,
	brief: ContestBrief
): ColdOpenLabInput {
	return {
		workingTitle: request.seed.workingTitle,
		protagonistName: request.seed.protagonistName,
		logline: request.seed.logline,
		emotionalPromise: request.seed.emotionalPromise,
		tabooLever: request.seed.tabooLever,
		contestName: brief.contestName,
		contestLane: brief.id,
		mandatoryElements: brief.mandatoryElements,
		riskTolerance: request.riskTolerance
	};
}

export function buildCliffhangerFuturesInput(
	request: ForgeRequest,
	brief: ContestBrief,
	pilot: EpisodeBlueprint
): CliffhangerFuturesInput {
	return {
		episodeNumber: pilot.episodeNumber,
		episodeTitle: pilot.title,
		beats: pilot.beats.map((beat) => ({
			id: beat.id,
			minute: beat.minute,
			function: beat.function,
			text: beat.text,
			unansweredQuestion: beat.unansweredQuestion
		})),
		unresolvedDebts: pilot.bingeDebtAdded,
		contestLane: brief.id,
		emotionalPromise: request.seed.emotionalPromise
	};
}

export function buildCliffhangerFuturesInputFromLiveArtifacts(
	request: ForgeRequest,
	brief: ContestBrief,
	coldOpenOutput: ColdOpenLabOutput,
	bingeDebtOutput: BingeDebtLedgerOutput
): CliffhangerFuturesInput {
	return {
		episodeNumber: 1,
		episodeTitle: `${request.seed.workingTitle}: Live Story Studio Pilot`,
		beats: coldOpenOutput.variants.map((variant, index) => ({
			id: variant.id,
			minute: index * 2,
			function: liveCliffhangerBeatFunction(index),
			text: variant.text,
			unansweredQuestion: variant.firstMinuteQuestion
		})),
		unresolvedDebts: [...bingeDebtOutput.openedDebts, ...bingeDebtOutput.staleDebts].map(
			(debt) => debt.label
		),
		contestLane: brief.id,
		emotionalPromise: request.seed.emotionalPromise
	};
}

export function buildDropOffSimulatorInput(
	protagonistName: string,
	coldOpenOutput: ColdOpenLabOutput
): DropOffSimulatorInput {
	const winner =
		coldOpenOutput.variants.find((variant) => variant.id === coldOpenOutput.winnerId) ??
		coldOpenOutput.variants[0];
	const opening = [winner?.text, winner?.firstMinuteQuestion].filter(isNonEmptyString).join(' ');

	return {
		protagonistName,
		opening
	};
}

export function buildEarTestInput(
	protagonistName: string,
	coldOpenOutput: ColdOpenLabOutput
): EarTestInput {
	const winner =
		coldOpenOutput.variants.find((variant) => variant.id === coldOpenOutput.winnerId) ??
		coldOpenOutput.variants[0];

	return {
		protagonistName,
		opening: winner?.text ?? ''
	};
}

export function buildRepeatableRitualInput(
	protagonistName: string,
	coldOpenOutput: ColdOpenLabOutput,
	cliffhangerOutput: CliffhangerFuturesOutput,
	graphOutput?: ObsessionGraphOutput
): RepeatableRitualInput {
	const winner =
		coldOpenOutput.variants.find((variant) => variant.id === coldOpenOutput.winnerId) ??
		coldOpenOutput.variants[0];
	const input: RepeatableRitualInput = {
		protagonistName,
		opening: winner?.text ?? '',
		endings: cliffhangerOutput.candidates
			.map((candidate) => candidate.text)
			.filter(isNonEmptyString)
			.join('\n')
	};
	const graph = graphOutput ? acceptedRitualGraph(graphOutput) : undefined;

	if (graph) input.graph = graph;

	return input;
}

function acceptedRitualGraph(graph: ObsessionGraphOutput): RepeatableRitualGraph | undefined {
	const bargain =
		graph.variants.find((variant) => variant.id === graph.winnerId) ?? graph.variants[0];

	if (!bargain || graph.nodes.length === 0) return undefined;

	return {
		desire: bargain.desire,
		cost: bargain.cost,
		nodes: graph.nodes.map((node) => ({
			name: node.name,
			wants: node.wants,
			punishedFor: node.punishedFor
		}))
	};
}

export function buildBingeDebtLedgerInput(
	storyState: StoryState,
	pilot: EpisodeBlueprint
): BingeDebtLedgerInput {
	return {
		episodeNumber: pilot.episodeNumber,
		episodeBeats: pilot.beats.map((beat) => beat.text),
		secrets: storyState.secrets.map((secret) => secret.description),
		promises: pilot.bingeDebtAdded,
		priorLedger: {
			open: storyState.debts.open.map(toLedgerDebt),
			paid: storyState.debts.paid.map(toLedgerDebt),
			stale: storyState.debts.stale.map(toLedgerDebt)
		}
	};
}

export function buildBingeDebtLedgerInputFromColdOpen(
	storyState: StoryState,
	coldOpenOutput: ColdOpenLabOutput
): BingeDebtLedgerInput {
	return {
		episodeNumber: 1,
		episodeBeats: coldOpenOutput.variants.map((variant) => variant.text),
		secrets: storyState.secrets.map((secret) => secret.description),
		promises: coldOpenOutput.variants.map((variant) => variant.firstMinuteQuestion),
		priorLedger: {
			open: storyState.debts.open.map(toLedgerDebt),
			paid: storyState.debts.paid.map(toLedgerDebt),
			stale: storyState.debts.stale.map(toLedgerDebt)
		}
	};
}

export function buildTropeMutationLabInput(
	request: ForgeRequest,
	brief: ContestBrief,
	premise: string
): TropeMutationLabInput {
	return {
		contestGenre: request.seed.genre,
		contestName: brief.contestName,
		mandatoryElements: brief.mandatoryElements,
		seedPremise: premise,
		emotionalPromise: request.seed.emotionalPromise,
		tabooLever: request.seed.tabooLever,
		riskTolerance: request.riskTolerance
	};
}

export function buildTropeMutationLabInputFromLiveArtifacts(
	request: ForgeRequest,
	brief: ContestBrief,
	coldOpenOutput: ColdOpenLabOutput,
	bingeDebtOutput: BingeDebtLedgerOutput,
	cliffhangerOutput: CliffhangerFuturesOutput
): TropeMutationLabInput {
	const winningColdOpen =
		coldOpenOutput.variants.find((variant) => variant.id === coldOpenOutput.winnerId) ??
		coldOpenOutput.variants[0];
	const recommendedCliffhanger =
		cliffhangerOutput.candidates.find(
			(candidate) => candidate.id === cliffhangerOutput.recommendationId
		) ?? cliffhangerOutput.candidates[0];
	const debtLabels = [...bingeDebtOutput.openedDebts, ...bingeDebtOutput.staleDebts].map(
		(debt) => debt.label
	);
	const livePremiseParts = [
		request.seed.logline,
		winningColdOpen ? `Accepted cold open: ${winningColdOpen.text}` : '',
		debtLabels.length > 0 ? `Accepted debts: ${debtLabels.join('; ')}` : '',
		recommendedCliffhanger
			? `Recommended cliffhanger: ${recommendedCliffhanger.text} Payoff path: ${recommendedCliffhanger.payoffPath}`
			: ''
	].filter((part) => part.trim().length > 0);

	return buildTropeMutationLabInput(request, brief, livePremiseParts.join(' '));
}

export function buildCouncilReviewInput(
	request: ForgeRequest,
	brief: ContestBrief,
	artifacts: StoryStudioArtifact[]
): CouncilReviewInput {
	return visibleCouncilReviewInput({
		seed: {
			workingTitle: request.seed.workingTitle,
			protagonistName: request.seed.protagonistName,
			genre: request.seed.genre,
			logline: request.seed.logline,
			emotionalPromise: request.seed.emotionalPromise,
			tabooLever: request.seed.tabooLever
		},
		contestBrief: {
			id: brief.id,
			contestName: brief.contestName,
			formatSignal: brief.formatSignal,
			promptPressure: brief.promptPressure,
			mandatoryElements: brief.mandatoryElements
		},
		acceptedArtifacts: artifacts
			.filter((artifact) => artifact.status === 'accepted')
			.map(toCouncilAcceptedArtifact),
		rejectedArtifacts: artifacts.flatMap(toCouncilRejectedArtifact),
		priorQualityIssues: artifacts.flatMap(toCouncilArtifactIssues)
	});
}

export function buildModuleInput(
	moduleId: string,
	request: ForgeRequest,
	brief: ContestBrief,
	pilot: EpisodeBlueprint,
	storyState: StoryState,
	premise: string
): unknown {
	switch (moduleId) {
		case 'cold-open-lab':
			return buildColdOpenLabInput(request, brief);
		case 'obsession-graph':
			return buildObsessionGraphInput(request, brief);
		case 'cliffhanger-futures':
			return buildCliffhangerFuturesInput(request, brief, pilot);
		case 'binge-debt-ledger':
			return buildBingeDebtLedgerInput(storyState, pilot);
		case 'trope-mutation-lab':
			return buildTropeMutationLabInput(request, brief, premise);
		default:
			return {};
	}
}

function toLedgerDebt(debt: StoryDebt): LedgerDebt {
	return {
		id: debt.id,
		label: debt.label,
		status: debt.status,
		openedInEpisode: debt.openedInEpisode,
		payoffWindow: debt.payoffWindow,
		interest: debt.notes ?? `Debt pressure carries into ${debt.payoffWindow}.`
	};
}

function liveCliffhangerBeatFunction(index: number): string {
	if (index === 0) return 'live-cold-open-pressure';
	if (index === 1) return 'listener-question-pressure';
	return 'unresolved-debt-pressure';
}

function toCouncilAcceptedArtifact(artifact: StoryStudioArtifact): CouncilAcceptedArtifact {
	return {
		artifactId: artifact.id,
		label: artifact.label,
		summary: artifact.summary,
		evidence: evidenceForArtifact(artifact)
	};
}

function toCouncilRejectedArtifact(artifact: StoryStudioArtifact): CouncilRejectedArtifact[] {
	if (!isCouncilRejectedStatus(artifact.status)) return [];

	return [
		{
			artifactId: artifact.id,
			label: artifact.label,
			status: artifact.status,
			summary: artifact.summary,
			issues: toCouncilArtifactIssues(artifact)
		}
	];
}

function toCouncilArtifactIssues(artifact: StoryStudioArtifact): CouncilArtifactIssue[] {
	return artifact.issues.map((issue) => ({
		artifactId: artifact.id,
		code: issue.code,
		message: issue.message,
		severity: issue.severity
	}));
}

function evidenceForArtifact(artifact: StoryStudioArtifact): string[] {
	switch (artifact.id) {
		case 'cold-open-lab':
			return coldOpenEvidence(artifact);
		case 'binge-debt-ledger':
			return bingeDebtEvidence(artifact);
		case 'cliffhanger-futures':
			return cliffhangerEvidence(artifact);
		case 'trope-mutation-lab':
			return tropeMutationEvidence(artifact);
		case 'council-review':
			return [artifact.summary];
		case 'obsession-graph':
			return obsessionGraphEvidence(artifact);
		case 'drop-off-simulator':
			return dropOffSimulatorEvidence(artifact);
		case 'ear-test':
			return earTestEvidence(artifact);
		case 'repeatable-ritual':
			return repeatableRitualEvidence(artifact);
	}
}

function obsessionGraphEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = obsessionGraphOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	const winner =
		parsed.data.variants.find((variant) => variant.id === parsed.data.winnerId) ??
		parsed.data.variants[0];

	return [
		winner?.desire,
		winner?.text,
		winner?.cost,
		...parsed.data.nodes.flatMap((node) => [node.name, node.wants, node.hides, node.punishedFor]),
		parsed.data.winnerRationale
	].filter(isNonEmptyString);
}

function dropOffSimulatorEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = dropOffSimulatorOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	return [
		parsed.data.minute,
		parsed.data.precedingSentence,
		parsed.data.reason,
		...parsed.data.variants.map((variant) => variant.text)
	].filter(isNonEmptyString);
}

function earTestEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = earTestOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	return [
		parsed.data.quotedLine,
		parsed.data.reason,
		...parsed.data.variants.map((variant) => variant.text)
	].filter(isNonEmptyString);
}

function repeatableRitualEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = repeatableRitualOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	return [
		parsed.data.ritual,
		parsed.data.forbiddenVariation,
		parsed.data.escalation,
		...parsed.data.variants.map((variant) => variant.text)
	].filter(isNonEmptyString);
}

function coldOpenEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = coldOpenLabOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	const winner =
		parsed.data.variants.find((variant) => variant.id === parsed.data.winnerId) ??
		parsed.data.variants[0];

	return [
		winner?.text,
		winner?.firstMinuteQuestion,
		winner?.acquisitionStrategy,
		parsed.data.winnerRationale,
		...parsed.data.rejectionNotes
	].filter(isNonEmptyString);
}

function bingeDebtEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = bingeDebtLedgerOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	return [
		...parsed.data.openedDebts.map((debt) => `${debt.label} ${debt.interest}`),
		...parsed.data.staleDebts.map((debt) => `${debt.label} ${debt.interest}`),
		...parsed.data.payoffWindows.map(
			(window) => `${window.debtId}: ${window.episodeRange} ${window.requiredEscalation}`
		),
		parsed.data.auditorNote
	].filter(isNonEmptyString);
}

function cliffhangerEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = cliffhangerFuturesOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	const recommendation =
		parsed.data.candidates.find((candidate) => candidate.id === parsed.data.recommendationId) ??
		parsed.data.candidates[0];

	return [
		recommendation?.text,
		recommendation?.unansweredQuestion,
		recommendation?.payoffPath,
		recommendation?.payoffWarning,
		parsed.data.marketRationale
	].filter(isNonEmptyString);
}

function tropeMutationEvidence(artifact: StoryStudioArtifact): string[] {
	const parsed = tropeMutationLabOutputSchema.safeParse(artifact.result?.output);

	if (!parsed.success) return [artifact.summary];

	return [
		parsed.data.expectedTrope,
		parsed.data.mutationRule,
		parsed.data.preservedPromise,
		parsed.data.serialEngine,
		parsed.data.sceneProof,
		...parsed.data.episodePressure,
		parsed.data.rejectionNote
	].filter(isNonEmptyString);
}

function isCouncilRejectedStatus(
	status: StoryStudioArtifact['status']
): status is CouncilRejectedArtifact['status'] {
	return status === 'rejected' || status === 'failed' || status === 'locked' || status === 'stale';
}

function isNonEmptyString(value: string | undefined): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}
