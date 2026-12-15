// Created: 2026-12-13

import {
	isContestGenre,
	type ContestBrief,
	type ContestBriefFreshness,
	type ContestBriefFreshnessSource,
	type ContestEvidence,
	type ContestGenre
} from '#lib/core/contracts/contestForgeContract.js';

export interface ContestBriefPin {
	requestId: string;
	lane: ContestGenre;
	versionId: string;
	brief: ContestBrief;
}

export interface ContestBriefPinRequest {
	requestId: string;
	lane: ContestGenre;
}

export type ContestBriefStoreFailureReason = 'store-not-configured' | 'store-unreachable';

export type ContestBriefStoreResult =
	| { status: 'pinned'; pin: ContestBriefPin }
	| { status: 'missing' }
	| {
			status: 'unavailable';
			reason: ContestBriefStoreFailureReason;
			cause?: unknown;
	  };

export interface ContestBriefModelRules {
	formatSignal: string;
	promptPressure: string;
	mandatoryElements: string[];
	judgingSignals: string[];
	prizeSignal?: string;
}

export interface ContestBriefSourceConfidence {
	sourceName: string;
	confidence: ContestEvidence['confidence'];
}

export interface ContestBriefModelFreshness {
	source: ContestBriefFreshnessSource;
	status: 'fresh' | 'stale' | 'unknown';
	retrievedAt: string | null;
	staleAfter: string | null;
	warning: string | null;
	instruction: string;
}

export interface ContestBriefModelFields {
	contestBriefVersionId: string;
	applicableRules: ContestBriefModelRules;
	sourceConfidence: ContestBriefSourceConfidence[];
	freshness: ContestBriefModelFreshness;
}

function isFreshnessSource(value: string): value is ContestBriefFreshnessSource {
	return value === 'curated' || value === 'live-research';
}

function isConfidence(value: string): value is ContestEvidence['confidence'] {
	return value === 'direct' || value === 'reported' || value === 'inferred';
}

export function parseContestBrief(value: unknown): ContestBrief | undefined {
	if (!isRecord(value)) return undefined;

	const id = nonEmptyString(value.id);
	const versionId = nonEmptyString(value.versionId);
	const contestName = nonEmptyString(value.contestName);
	const formatSignal = nonEmptyString(value.formatSignal);
	const prizeSignal = nonEmptyString(value.prizeSignal);
	const promptPressure = nonEmptyString(value.promptPressure);
	const mandatoryElements = stringList(value.mandatoryElements);
	const judgingSignals = stringList(value.judgingSignals);
	const evidence = evidenceList(value.evidence);
	const freshness = freshnessOf(value.freshness);

	if (
		!id ||
		!isContestGenre(id) ||
		!versionId ||
		!contestName ||
		!formatSignal ||
		!prizeSignal ||
		!promptPressure ||
		!mandatoryElements ||
		!judgingSignals ||
		!evidence ||
		!freshness
	) {
		return undefined;
	}

	return {
		id,
		versionId,
		contestName,
		formatSignal,
		prizeSignal,
		promptPressure,
		mandatoryElements,
		judgingSignals,
		evidence,
		freshness
	};
}

function evidenceList(value: unknown): ContestEvidence[] | undefined {
	if (!Array.isArray(value) || value.length === 0) return undefined;

	const evidence: ContestEvidence[] = [];

	for (const item of value) {
		if (!isRecord(item)) return undefined;
		const sourceName = nonEmptyString(item.sourceName);
		const url = nonEmptyString(item.url);
		const insight = nonEmptyString(item.insight);
		const confidence = nonEmptyString(item.confidence);
		if (!sourceName || !url || !insight || !confidence || !isConfidence(confidence)) {
			return undefined;
		}
		evidence.push({
			sourceName,
			url,
			insight,
			confidence
		});
	}

	return evidence;
}

function freshnessOf(value: unknown): ContestBriefFreshness | undefined {
	if (!isRecord(value)) return undefined;
	const source = nonEmptyString(value.source);
	const retrievedAt = nonEmptyString(value.retrievedAt);
	const staleAfter = nonEmptyString(value.staleAfter);
	if (!source || !isFreshnessSource(source) || !retrievedAt || !staleAfter) return undefined;

	const freshness: ContestBriefFreshness = {
		source,
		retrievedAt,
		staleAfter
	};
	const warning = nonEmptyString(value.warning);
	if (warning) freshness.warning = warning;
	return freshness;
}

function stringList(value: unknown): string[] | undefined {
	if (!Array.isArray(value) || value.length === 0) return undefined;
	const items: string[] = [];
	for (const item of value) {
		const text = nonEmptyString(item);
		if (!text) return undefined;
		items.push(text);
	}
	return items;
}

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
