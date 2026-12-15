// Created: 2026-12-13

import type { ContestBrief } from '#lib/core/contracts/contestForgeContract.js';
import {
	contestBriefModelFields,
	contestBriefModelInstruction
} from '#lib/core/domain/contestBriefModelInput.js';
import type {
	SerializableProviderInput,
	SerializableProviderValue
} from '#lib/core/ports/storyModuleProviderPort.js';

export interface ContestBriefPromptContext {
	brief: ContestBrief;
	now?: Date;
}

export function contestBriefPromptLines(context?: ContestBriefPromptContext): string[] {
	return context ? [contestBriefModelInstruction] : [];
}

export function withContestBriefPromptInput(
	input: SerializableProviderInput,
	context?: ContestBriefPromptContext
): SerializableProviderInput {
	if (!context) return input;

	const fields = contestBriefModelFields(context.brief, context.now);
	const applicableRules: Record<string, SerializableProviderValue> = {
		formatSignal: fields.applicableRules.formatSignal,
		promptPressure: fields.applicableRules.promptPressure,
		mandatoryElements: fields.applicableRules.mandatoryElements,
		judgingSignals: fields.applicableRules.judgingSignals
	};

	if (fields.applicableRules.prizeSignal) {
		applicableRules.prizeSignal = fields.applicableRules.prizeSignal;
	}

	return {
		...input,
		contestBriefVersionId: fields.contestBriefVersionId,
		applicableRules,
		sourceConfidence: fields.sourceConfidence.map((item) => ({
			sourceName: item.sourceName,
			confidence: item.confidence
		})),
		freshness: {
			source: fields.freshness.source,
			status: fields.freshness.status,
			retrievedAt: fields.freshness.retrievedAt,
			staleAfter: fields.freshness.staleAfter,
			warning: fields.freshness.warning,
			instruction: fields.freshness.instruction
		}
	};
}
