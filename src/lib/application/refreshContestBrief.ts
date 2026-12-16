// Created: 2026-12-15

import { createHash } from 'node:crypto';
import type { ContestBrief, ContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import type {
	ContestBriefModelFields,
	ContestBriefRefreshAttempt,
	ContestBriefStoreFailureReason
} from '#lib/core/contracts/contestBriefStoreContract.js';
import {
	contestBriefPrizeFromSource,
	contestBriefRulesFromSource,
	contestBriefStaleAfter,
	contestPageContainsSentence,
	parseOfficialContestBriefUrl
} from '#lib/core/domain/contestBriefRefresh.js';
import { contestBriefModelFields } from '#lib/core/domain/contestBriefModelInput.js';
import type { ContestBriefStorePort } from '#lib/core/ports/contestBriefStorePort.js';

export type ContestBriefFetchedPage =
	| { status: 'fetched'; body: string }
	| { status: 'failed'; reason: string };

export type RefreshContestBriefResult =
	| {
			status: 'kept';
			brief: ContestBrief;
			attempt: ContestBriefRefreshAttempt;
			modelFields: ContestBriefModelFields;
	  }
	| {
			status: 'version-added';
			brief: ContestBrief;
			attempt: ContestBriefRefreshAttempt;
			modelFields: ContestBriefModelFields;
	  }
	| { status: 'missing' }
	| { status: 'invalid' }
	| { status: 'unavailable'; reason: ContestBriefStoreFailureReason };

export async function refreshContestBrief(input: {
	store: ContestBriefStorePort;
	lane: ContestGenre;
	url: string;
	sentence: string;
	fetchPage: (url: string) => Promise<ContestBriefFetchedPage>;
	now?: Date;
}): Promise<RefreshContestBriefResult> {
	const now = input.now ?? new Date();
	const current = await input.store.readCurrent(input.lane);
	if (current.status === 'unavailable') return { status: 'unavailable', reason: current.reason };
	if (current.status === 'missing') return { status: 'missing' };

	const trimmedUrl = input.url.trim();
	if (!trimmedUrl) return { status: 'invalid' };

	const officialUrl = parseOfficialContestBriefUrl(trimmedUrl);
	if (!officialUrl) {
		return keep(input.store, current.brief, now, {
			url: trimmedUrl,
			outcome: 'rejected',
			bodyHash: null,
			detail: 'url-not-allowlisted'
		});
	}

	let fetched: ContestBriefFetchedPage;
	try {
		fetched = await input.fetchPage(officialUrl);
	} catch (error) {
		const reason = error instanceof Error ? error.message : 'fetch-failed';
		fetched = { status: 'failed', reason };
	}

	if (fetched.status === 'failed') {
		return keep(input.store, current.brief, now, {
			url: officialUrl,
			outcome: 'failed',
			bodyHash: null,
			detail: fetched.reason.trim() || 'fetch-failed'
		});
	}

	const bodyHash = createHash('sha256').update(fetched.body, 'utf8').digest('hex');
	if (!contestPageContainsSentence(fetched.body, input.sentence)) {
		return keep(input.store, current.brief, now, {
			url: officialUrl,
			outcome: 'rejected',
			bodyHash,
			detail: 'quoted-sentence-missing'
		});
	}

	const retrievedAt = now.toISOString();
	const sentence = input.sentence.replace(/\s+/g, ' ').trim();
	const versionId = fetchVersionId(input.lane, officialUrl, sentence, bodyHash, retrievedAt);
	const rules = contestBriefRulesFromSource(sentence, current.brief);
	const next: ContestBrief = {
		id: current.brief.id,
		versionId,
		contestName: current.brief.contestName,
		formatSignal: rules.formatSignal,
		prizeSignal: contestBriefPrizeFromSource(sentence, current.brief.prizeSignal),
		promptPressure: rules.promptPressure,
		mandatoryElements: rules.mandatoryElements,
		judgingSignals: rules.judgingSignals,
		evidence: [
			{
				sourceName: 'Pocket FM official page',
				url: officialUrl,
				insight: sentence,
				confidence: 'direct'
			}
		],
		freshness: {
			source: 'live-research',
			retrievedAt,
			staleAfter: contestBriefStaleAfter(retrievedAt),
			warning:
				'Quoted text fetched from an official Pocket FM page. Rules that do not appear in that quote are not treated as current.'
		},
		acquisition: 'live-fetch'
	};

	const saved = await input.store.saveVersion(next);
	if (saved.status === 'unavailable') return { status: 'unavailable', reason: saved.reason };

	const recorded = await record(input.store, {
		lane: input.lane,
		url: officialUrl,
		outcome: saved.status === 'saved' ? 'version' : 'unchanged',
		keptVersionId: saved.brief.versionId,
		bodyHash,
		detail: saved.status === 'saved' ? 'quoted-sentence-fetched' : 'version-already-stored',
		recordedAt: retrievedAt
	});
	if (recorded.status === 'unavailable') return { status: 'unavailable', reason: recorded.reason };

	return {
		status: saved.status === 'saved' ? 'version-added' : 'kept',
		brief: saved.brief,
		attempt: recorded.attempt,
		modelFields: contestBriefModelFields(saved.brief, now)
	};
}

async function keep(
	store: ContestBriefStorePort,
	brief: ContestBrief,
	now: Date,
	attempt: Omit<
		ContestBriefRefreshAttempt,
		'attemptId' | 'lane' | 'keptVersionId' | 'recordedAt'
	> & {
		url: string;
	}
): Promise<RefreshContestBriefResult> {
	const recorded = await record(store, {
		lane: brief.id,
		url: attempt.url,
		outcome: attempt.outcome,
		keptVersionId: brief.versionId,
		bodyHash: attempt.bodyHash,
		detail: attempt.detail,
		recordedAt: now.toISOString()
	});
	if (recorded.status === 'unavailable') return { status: 'unavailable', reason: recorded.reason };

	return {
		status: 'kept',
		brief,
		attempt: recorded.attempt,
		modelFields: contestBriefModelFields(brief, now)
	};
}

async function record(
	store: ContestBriefStorePort,
	attempt: Omit<ContestBriefRefreshAttempt, 'attemptId'>
): Promise<
	| { status: 'recorded'; attempt: ContestBriefRefreshAttempt }
	| { status: 'unavailable'; reason: ContestBriefStoreFailureReason }
> {
	if (!attempt.url.trim()) return { status: 'unavailable', reason: 'store-unreachable' };

	const attemptId = createHash('sha256')
		.update(
			[
				attempt.lane,
				attempt.url,
				attempt.outcome,
				attempt.detail,
				attempt.recordedAt,
				attempt.bodyHash ?? ''
			].join('\n'),
			'utf8'
		)
		.digest('hex')
		.slice(0, 24);

	return store.recordRefreshAttempt({ ...attempt, attemptId });
}

function fetchVersionId(
	lane: ContestGenre,
	url: string,
	sentence: string,
	bodyHash: string,
	retrievedAt: string
): string {
	const hash = createHash('sha256')
		.update([lane, url, sentence, bodyHash, retrievedAt].join('\n'), 'utf8')
		.digest('hex')
		.slice(0, 12);
	return `fetch-${hash}`;
}
