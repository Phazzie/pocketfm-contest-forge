// Created: 2026-12-15

const officialContestBriefHosts = new Set([
	'pocketfm.com',
	'www.pocketfm.com',
	'writers.pocketfm.com',
	'pocket-fm-writers.com',
	'www.pocket-fm-writers.com'
]);

const contestBriefFreshnessWindowMs = 7 * 24 * 60 * 60 * 1000;

export const contestBriefUnstatedPrize = 'The source text did not state a prize.';
export const contestBriefUnstatedFormat = 'The source text did not state a format.';
export const contestBriefUnstatedJudging = 'The source text did not state judging signals.';

export function parseOfficialContestBriefUrl(value: string): string | undefined {
	const url = httpsUrl(value);
	if (!url) return undefined;
	const host = url.hostname.toLowerCase().replace(/\.$/, '');
	if (!officialContestBriefHosts.has(host)) return undefined;
	url.hash = '';
	return url.href;
}

export function parseFiledContestUrl(value: string): string | undefined {
	const url = httpsUrl(value);
	if (!url) return undefined;
	const host = url.hostname.toLowerCase().replace(/\.$/, '');
	if (host === 'localhost' || host.endsWith('.localhost')) return undefined;
	url.hash = '';
	return url.href;
}

export function parseFiledContestDate(value: string): string | undefined {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
	if (!match) return undefined;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const instant = new Date(Date.UTC(year, month - 1, day));
	if (
		instant.getUTCFullYear() !== year ||
		instant.getUTCMonth() !== month - 1 ||
		instant.getUTCDate() !== day
	) {
		return undefined;
	}
	return instant.toISOString();
}

export function contestPageContainsSentence(page: string, sentence: string): boolean {
	const claim = normalizeContestText(sentence);
	if (!claim) return false;
	return normalizeContestText(page).includes(claim);
}

export function contestBriefPrizeFromSource(sourceText: string, previousPrize: string): string {
	const text = normalizeContestText(sourceText);
	if (!text) return contestBriefUnstatedPrize;

	const previous = previousPrize.trim();
	if (previous && text.includes(previous)) return previous;

	const sentence = text
		.split(/(?<=[.!?])\s+/)
		.find((part) => /\bprize\b|\$\s?\d|\bUSD\b|\bINR\b/i.test(part));
	if (!sentence) return contestBriefUnstatedPrize;

	const quoted = sentence.trim();
	return quoted.length <= 280 ? quoted : contestBriefUnstatedPrize;
}

export function contestBriefRulesFromSource(
	sourceText: string,
	previous: {
		formatSignal: string;
		mandatoryElements: readonly string[];
		judgingSignals: readonly string[];
	}
): {
	formatSignal: string;
	promptPressure: string;
	mandatoryElements: string[];
	judgingSignals: string[];
} {
	const text = normalizeContestText(sourceText);
	const quoted = (value: string) => {
		const trimmed = value.trim();
		return trimmed.length > 0 && text.includes(trimmed);
	};
	const mandatoryElements = previous.mandatoryElements.filter(quoted);
	if (text && !mandatoryElements.includes(text)) mandatoryElements.unshift(text);
	const judgingSignals = previous.judgingSignals.filter(quoted);

	return {
		formatSignal: quoted(previous.formatSignal)
			? previous.formatSignal
			: text.length > 0 && text.length <= 280
				? text
				: contestBriefUnstatedFormat,
		promptPressure: text,
		mandatoryElements: mandatoryElements.length > 0 ? mandatoryElements : [text],
		judgingSignals: judgingSignals.length > 0 ? judgingSignals : [contestBriefUnstatedJudging]
	};
}

export function contestBriefStaleAfter(retrievedAt: string): string {
	const retrieved = new Date(retrievedAt);
	return new Date(retrieved.getTime() + contestBriefFreshnessWindowMs).toISOString();
}

function httpsUrl(value: string): URL | undefined {
	let url: URL;
	try {
		url = new URL(value.trim());
	} catch {
		return undefined;
	}
	if (url.protocol !== 'https:') return undefined;
	if (url.username || url.password) return undefined;
	if (!url.hostname) return undefined;
	return url;
}

function normalizeContestText(value: string): string {
	return value.replace(/\s+/g, ' ').trim();
}
