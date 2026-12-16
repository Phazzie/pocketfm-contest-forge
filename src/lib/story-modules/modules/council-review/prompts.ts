// Created: 2026-05-26 14:50

import {
	councilColdOpenReaderArtifactIds,
	councilOptionalArtifactIds,
	councilRoleIds,
	councilRoleLabels,
	type CouncilReviewInput
} from './contract';
import type {
	SerializableProviderInput,
	SerializableProviderValue,
	StoryModuleProviderMessage
} from '#lib/core/ports/storyModuleProviderPort.js';
import {
	contestBriefPromptLines,
	withContestBriefPromptInput,
	type ContestBriefPromptContext
} from '#lib/story-modules/contestBriefPrompt.js';

export const COUNCIL_REVIEW_PROMPT_VERSION = 'council-review.v4';

export const councilReviewPrompt = {
	system:
		'Run a six-role serial story council. Critique accepted artifacts with evidence and concrete revision moves. Do not invent missing artifacts.',
	user: 'Given the story seed, contest brief, accepted artifacts, rejected artifact summaries, and prior quality issues, return one finding for each required council role.'
};

export function buildCouncilReviewProviderInput(
	input: CouncilReviewInput,
	context?: ContestBriefPromptContext
): SerializableProviderInput {
	const visible = visibleCouncilReviewInput(input);

	return withContestBriefPromptInput(
		{
			seed: {
				workingTitle: visible.seed.workingTitle,
				protagonistName: visible.seed.protagonistName,
				genre: visible.seed.genre,
				logline: visible.seed.logline,
				emotionalPromise: visible.seed.emotionalPromise,
				tabooLever: visible.seed.tabooLever
			},
			contestBrief: {
				id: visible.contestBrief.id,
				contestName: visible.contestBrief.contestName,
				formatSignal: visible.contestBrief.formatSignal,
				promptPressure: visible.contestBrief.promptPressure,
				mandatoryElements: visible.contestBrief.mandatoryElements
			},
			acceptedArtifacts: visible.acceptedArtifacts.map((artifact) => ({
				artifactId: artifact.artifactId,
				label: artifact.label,
				summary: artifact.summary,
				evidence: artifact.evidence
			})),
			rejectedArtifacts: visible.rejectedArtifacts.map((artifact) => ({
				artifactId: artifact.artifactId,
				label: artifact.label,
				status: artifact.status,
				summary: artifact.summary,
				issues: artifact.issues.map(issueToProviderValue)
			})),
			priorQualityIssues: visible.priorQualityIssues.map(issueToProviderValue)
		},
		context
	);
}

export function visibleCouncilReviewInput(input: CouncilReviewInput): CouncilReviewInput {
	const optionalIds = new Set<string>(councilOptionalArtifactIds);
	const coldOpenReaders = new Set<string>(councilColdOpenReaderArtifactIds);
	const coldOpenAccepted = input.acceptedArtifacts.some(
		(artifact) => artifact.artifactId === 'cold-open-lab'
	);
	const acceptedArtifacts = input.acceptedArtifacts.filter((artifact) => {
		if (coldOpenReaders.has(artifact.artifactId) && !coldOpenAccepted) return false;
		return true;
	});
	const acceptedIds = new Set(acceptedArtifacts.map((artifact) => artifact.artifactId));

	return {
		...input,
		acceptedArtifacts,
		rejectedArtifacts: input.rejectedArtifacts.filter(
			(artifact) => !optionalIds.has(artifact.artifactId)
		),
		priorQualityIssues: input.priorQualityIssues.filter((issue) => {
			if (!optionalIds.has(issue.artifactId)) return true;
			return acceptedIds.has(issue.artifactId);
		})
	};
}

export function buildCouncilReviewProviderMessages(
	input: CouncilReviewInput,
	context?: ContestBriefPromptContext
): StoryModuleProviderMessage[] {
	return [
		{
			role: 'system',
			content: [
				councilReviewPrompt.system,
				`Prompt version: ${COUNCIL_REVIEW_PROMPT_VERSION}.`,
				...contestBriefPromptLines(context),
				'Return only valid JSON. Do not wrap the JSON in markdown.',
				'Do not include comments, markdown, bullets outside JSON, or extra prose.',
				`Return exactly these roles once each: ${councilRoleIds
					.map((role) => `${role} (${councilRoleLabels[role]})`)
					.join(', ')}.`,
				'Each role must include finding, evidence, revisionMove, riskIfIgnored, and confidence.',
				'Evidence must cite a concrete accepted artifact, rejected artifact issue, contest requirement, or seed detail.',
				'Every revisionMove must include at least one action cue: add, cut, delay, force, keep, lock, make, mark, move, pay, put, rebuild, reveal, rewrite, save, or track.',
				'Every revisionMove must include at least one concrete cost word: betrayal, cost, court, debt, family, lover, name, price, public, relationship, reputation, secret, shame, status, or trust.',
				'Every riskIfIgnored must start with "Specific risk:" or "Audience risk:" and name a concrete drop, trust, confusion, fake-payoff, stale-debt, generic-lane, or rejection risk.',
				'Revision moves must be playable story changes, not abstract writing advice.',
				'Do not use generic craft phrases such as strong hook, raise the stakes, emotional stakes, or build suspense.',
				'If a prior artifact is missing or rejected, critique that absence directly instead of inventing the missing artifact.',
				'If a tool is absent from the input, it did not produce prose. Do not invent that prose and do not describe the missing tool as if it had.'
			].join('\n')
		},
		{
			role: 'user',
			content: [
				councilReviewPrompt.user,
				'Output shape:',
				JSON.stringify(
					{
						roles: councilRoleIds.map((role) => ({
							role,
							finding: 'Specific role finding grounded in the provided artifacts.',
							evidence: 'Concrete artifact, issue, contest, or seed evidence.',
							revisionMove:
								'Add one public witness choice, then make that choice cost the protagonist a lover trust debt.',
							riskIfIgnored:
								'Specific risk: listeners lose trust because the unpaid name debt feels fake.',
							confidence: 0.82
						})),
						consensus: 'The shared council judgment across roles.',
						topRevisionMove:
							'Rebuild the next public scene around one name debt that costs status and relationship trust.',
						greenlight: 'revise-before-submitting'
					},
					null,
					2
				),
				'Input:',
				JSON.stringify(buildCouncilReviewProviderInput(input, context), null, 2)
			].join('\n')
		}
	];
}

function issueToProviderValue(issue: {
	artifactId: string;
	code: string;
	message: string;
	severity: 'warning' | 'error';
}): Record<string, SerializableProviderValue> {
	return {
		artifactId: issue.artifactId,
		code: issue.code,
		message: issue.message,
		severity: issue.severity
	};
}
