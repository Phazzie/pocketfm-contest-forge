// Created: 2026-12-15

import { createHash } from 'node:crypto';
import type { ContestBrief, ContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import type {
	ContestBriefModelFields,
	ContestBriefStoreFailureReason
} from '#lib/core/contracts/contestBriefStoreContract.js';
import {
	contestBriefPrizeFromSource,
	contestBriefRulesFromSource,
	contestBriefStaleAfter,
	parseFiledContestDate,
	parseFiledContestUrl
} from '#lib/core/domain/contestBriefRefresh.js';
import { contestBriefModelFields } from '#lib/core/domain/contestBriefModelInput.js';
import type { ContestBriefStorePort } from '#lib/core/ports/contestBriefStorePort.js';

export type FileOfficialContestTextResult =
	| {
			status: 'filed';
			brief: ContestBrief;
			modelFields: ContestBriefModelFields;
	  }
	| { status: 'invalid' }
	| { status: 'missing' }
	| { status: 'unavailable'; reason: ContestBriefStoreFailureReason };

export async function fileOfficialContestText(input: {
	store: ContestBriefStorePort;
	lane: ContestGenre;
	officialText: string;
	url: string;
	filedOn: string;
	now?: Date;
}): Promise<FileOfficialContestTextResult> {
	const officialText = input.officialText.replace(/\s+/g, ' ').trim();
	const url = parseFiledContestUrl(input.url);
	const retrievedAt = parseFiledContestDate(input.filedOn);
	if (!officialText || !url || !retrievedAt) return { status: 'invalid' };

	const current = await input.store.readCurrent(input.lane);
	if (current.status === 'unavailable') return { status: 'unavailable', reason: current.reason };
	if (current.status === 'missing') return { status: 'missing' };

	const now = input.now ?? new Date();
	const versionId = filingVersionId(input.lane, input.filedOn.trim(), url, officialText);
	const rules = contestBriefRulesFromSource(officialText, current.brief);
	const brief: ContestBrief = {
		id: current.brief.id,
		versionId,
		contestName: current.brief.contestName,
		formatSignal: rules.formatSignal,
		prizeSignal: contestBriefPrizeFromSource(officialText, current.brief.prizeSignal),
		promptPressure: rules.promptPressure,
		mandatoryElements: rules.mandatoryElements,
		judgingSignals: rules.judgingSignals,
		evidence: [
			{
				sourceName: 'Filed official text',
				url,
				insight: officialText,
				confidence: 'reported'
			}
		],
		freshness: {
			source: 'filing',
			retrievedAt,
			staleAfter: contestBriefStaleAfter(retrievedAt),
			warning:
				'Filed official text from the supplied URL. This version is not a live fetch. Rules that do not appear in the filed text are not treated as current.'
		},
		acquisition: 'filing'
	};

	const saved = await input.store.saveVersion(brief);
	if (saved.status === 'unavailable') return { status: 'unavailable', reason: saved.reason };
	if (saved.brief.acquisition !== 'filing' || saved.brief.freshness.source === 'live-research') {
		return { status: 'unavailable', reason: 'store-unreachable' };
	}

	return {
		status: 'filed',
		brief: saved.brief,
		modelFields: contestBriefModelFields(saved.brief, now)
	};
}

function filingVersionId(
	lane: ContestGenre,
	filedOn: string,
	url: string,
	officialText: string
): string {
	const hash = createHash('sha256')
		.update([lane, filedOn, url, officialText].join('\n'), 'utf8')
		.digest('hex')
		.slice(0, 12);
	return `filing-${filedOn}-${hash}`;
}
