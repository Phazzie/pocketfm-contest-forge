// Created: 2026-12-12

import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import {
	isContestGenre,
	isMechanismId,
	type ForgeRequest,
	type RiskTolerance
} from '#lib/core/contracts/contestForgeContract.js';
import { defaultLiveModelId } from '#lib/core/domain/liveModelCatalog.js';

export interface StudioDraft {
	request: ForgeRequest;
	storyAiModel: string;
	accessCode: string;
}

export interface StudioDraftCookies {
	get(name: string): string | undefined;
	set(
		name: string,
		value: string,
		options: {
			path: string;
			httpOnly: boolean;
			sameSite: 'lax';
			maxAge: number;
			secure?: boolean;
		}
	): void;
	delete(name: string, options: { path: string }): void;
}

const cookieCountName = 'studio-draft-count';
const cookiePartPrefix = 'studio-draft-';
const chunkSize = 3000;
const maxChunks = 8;
const cookieMaxAgeSeconds = 120;

const writeOptions = {
	path: '/',
	httpOnly: true,
	sameSite: 'lax' as const,
	maxAge: cookieMaxAgeSeconds
};
const deleteOptions = { path: '/' };

export function readStudioDraft(formData: FormData): StudioDraft {
	const contestIdValue = stringValue(formData, 'contestId');
	const contestId = isContestGenre(contestIdValue) ? contestIdValue : defaultForgeRequest.contestId;
	const selectedMechanisms = formData
		.getAll('selectedMechanisms')
		.map((value) => String(value))
		.filter(isMechanismId);
	const storyAiModel = stringValue(formData, 'storyAiModel', defaultLiveModelId);

	return {
		request: {
			...defaultForgeRequest,
			contestId,
			riskTolerance: riskToleranceValue(formData),
			selectedMechanisms,
			seed: {
				...defaultForgeRequest.seed,
				workingTitle: stringValue(formData, 'workingTitle', defaultForgeRequest.seed.workingTitle),
				protagonistName: stringValue(
					formData,
					'protagonistName',
					defaultForgeRequest.seed.protagonistName
				),
				logline: stringValue(formData, 'logline', defaultForgeRequest.seed.logline),
				genre: contestId,
				emotionalPromise: stringValue(
					formData,
					'emotionalPromise',
					defaultForgeRequest.seed.emotionalPromise
				),
				tabooLever: stringValue(formData, 'tabooLever', defaultForgeRequest.seed.tabooLever),
				episodeCountTarget: numberValue(
					formData,
					'episodeCountTarget',
					defaultForgeRequest.seed.episodeCountTarget
				),
				minutesPerEpisode: numberValue(
					formData,
					'minutesPerEpisode',
					defaultForgeRequest.seed.minutesPerEpisode
				)
			}
		},
		storyAiModel: storyAiModel || defaultLiveModelId,
		accessCode: stringValue(formData, 'accessCode')
	};
}

export function rememberStudioDraft(cookies: StudioDraftCookies, draft: StudioDraft): boolean {
	clearStudioDraftCookies(cookies);
	const parts = chunk(JSON.stringify(draft));
	if (parts.length > maxChunks) return false;

	cookies.set(cookieCountName, String(parts.length), writeOptions);
	parts.forEach((part, index) => {
		cookies.set(`${cookiePartPrefix}${index}`, part, writeOptions);
	});
	return true;
}

export function takeStudioDraft(cookies: StudioDraftCookies): StudioDraft | undefined {
	const count = Number(cookies.get(cookieCountName));
	const parts: string[] = [];

	if (Number.isInteger(count) && count >= 1 && count <= maxChunks) {
		for (let index = 0; index < count; index += 1) {
			const part = cookies.get(`${cookiePartPrefix}${index}`);
			if (part === undefined) {
				parts.length = 0;
				break;
			}
			parts.push(part);
		}
	}

	clearStudioDraftCookies(cookies);
	if (parts.length === 0) return undefined;
	return parseStudioDraft(parts.join(''));
}

function parseStudioDraft(raw: string): StudioDraft | undefined {
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed) || !isRecord(parsed.request) || !isRecord(parsed.request.seed)) {
			return undefined;
		}

		const formData = new FormData();
		formData.set('contestId', stringField(parsed.request.contestId));
		formData.set('riskTolerance', stringField(parsed.request.riskTolerance));
		formData.set('workingTitle', stringField(parsed.request.seed.workingTitle));
		formData.set('protagonistName', stringField(parsed.request.seed.protagonistName));
		formData.set('logline', stringField(parsed.request.seed.logline));
		formData.set('emotionalPromise', stringField(parsed.request.seed.emotionalPromise));
		formData.set('tabooLever', stringField(parsed.request.seed.tabooLever));
		formData.set('episodeCountTarget', stringField(parsed.request.seed.episodeCountTarget));
		formData.set('minutesPerEpisode', stringField(parsed.request.seed.minutesPerEpisode));
		formData.set('storyAiModel', stringField(parsed.storyAiModel));
		formData.set('accessCode', stringField(parsed.accessCode));
		if (Array.isArray(parsed.request.selectedMechanisms)) {
			for (const mechanism of parsed.request.selectedMechanisms) {
				formData.append('selectedMechanisms', stringField(mechanism));
			}
		}

		return readStudioDraft(formData);
	} catch {
		return undefined;
	}
}

function clearStudioDraftCookies(cookies: StudioDraftCookies): void {
	cookies.delete(cookieCountName, deleteOptions);
	for (let index = 0; index < maxChunks; index += 1) {
		cookies.delete(`${cookiePartPrefix}${index}`, deleteOptions);
	}
}

function chunk(value: string): string[] {
	const parts: string[] = [];
	for (let index = 0; index < value.length; index += chunkSize) {
		parts.push(value.slice(index, index + chunkSize));
	}
	return parts.length > 0 ? parts : [''];
}

function stringValue(formData: FormData, name: string, fallback = ''): string {
	const value = formData.get(name);
	return typeof value === 'string' ? value : fallback;
}

function numberValue(formData: FormData, name: string, fallback: number): number {
	const parsed = Number(stringValue(formData, name));
	return Number.isFinite(parsed) ? parsed : fallback;
}

function riskToleranceValue(formData: FormData): RiskTolerance {
	const parsed = Math.round(
		numberValue(formData, 'riskTolerance', defaultForgeRequest.riskTolerance)
	);

	if (parsed === 1 || parsed === 2 || parsed === 3 || parsed === 4 || parsed === 5) {
		return parsed;
	}

	return defaultForgeRequest.riskTolerance;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function stringField(value: unknown): string {
	if (typeof value === 'string') return value;
	if (typeof value === 'number' && Number.isFinite(value)) return String(value);
	return '';
}
