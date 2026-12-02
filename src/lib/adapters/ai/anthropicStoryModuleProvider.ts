// Created: 2026-12-01

import { z } from 'zod';
import type {
	StoryModuleProvider,
	StoryModuleProviderFailure,
	StoryModuleProviderRequest,
	StoryModuleProviderResult
} from '#lib/core/ports/storyModuleProviderPort.js';
import { findLiveModelChoice } from '#lib/core/domain/liveModelCatalog.js';
import { isStoryAiProviderName, normalizeStoryAiToken } from './storyAiEnv.js';

export const ANTHROPIC_MESSAGES_ENDPOINT = 'https://api.anthropic.com/v1/messages';
export const ANTHROPIC_VERSION = '2026-10-21';
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 8_192;
export const ANTHROPIC_DEFAULT_TIMEOUT_MS = 120_000;
export const ANTHROPIC_UNCONFIGURED_MODEL = 'unconfigured';

const anthropicContentBlockSchema = z
	.object({
		type: z.string().optional(),
		text: z.string().optional()
	})
	.passthrough();

const anthropicMessageSchema = z
	.object({
		content: z.array(anthropicContentBlockSchema).optional(),
		stop_reason: z.string().nullable().optional()
	})
	.passthrough();

export type AnthropicFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface AnthropicStoryModuleProviderConfig {
	apiKey?: string | undefined;
	model?: string | undefined;
	maxTokens?: number | undefined;
	endpoint?: string | undefined;
	timeoutMs?: number | undefined;
	fetch?: AnthropicFetch | undefined;
	now?: (() => Date) | undefined;
	configurationIssues?: string[] | undefined;
}

type AnthropicMessagePayload = z.infer<typeof anthropicMessageSchema>;

interface AnthropicMessagesRequestBody {
	model: string;
	max_tokens: number;
	system?: string;
	messages: {
		role: 'user' | 'assistant';
		content: string;
	}[];
}

export class AnthropicStoryModuleProvider implements StoryModuleProvider {
	private readonly apiKey: string | undefined;
	private readonly model: string;
	private readonly maxTokens: number;
	private readonly endpoint: string;
	private readonly timeoutMs: number;
	private readonly fetchImpl: AnthropicFetch | undefined;
	private readonly now: () => Date;
	private readonly configurationIssues: string[];

	constructor(config: AnthropicStoryModuleProviderConfig = {}) {
		this.apiKey = normalizeOptionalString(config.apiKey);
		this.model = normalizeOptionalString(config.model) ?? ANTHROPIC_UNCONFIGURED_MODEL;
		this.maxTokens = Math.max(1, config.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS);
		this.endpoint = normalizeOptionalString(config.endpoint) ?? ANTHROPIC_MESSAGES_ENDPOINT;
		this.timeoutMs = Math.max(1, config.timeoutMs ?? ANTHROPIC_DEFAULT_TIMEOUT_MS);
		this.fetchImpl = config.fetch ?? globalThis.fetch?.bind(globalThis);
		this.now = config.now ?? (() => new Date());
		this.configurationIssues = config.configurationIssues ?? [];
	}

	async generateModuleJson(
		request: StoryModuleProviderRequest
	): Promise<StoryModuleProviderResult> {
		const startedAt = performance.now();

		if (this.configurationIssues.length > 0) {
			return this.failure(
				'PROVIDER_UNAVAILABLE',
				`Anthropic provider configuration is invalid: ${this.configurationIssues.join('; ')}`,
				startedAt
			);
		}

		if (!this.apiKey) {
			return this.failure(
				'PROVIDER_UNAVAILABLE',
				'ANTHROPIC_API_KEY is not configured.',
				startedAt
			);
		}

		if (this.model === ANTHROPIC_UNCONFIGURED_MODEL) {
			return this.failure(
				'PROVIDER_UNAVAILABLE',
				'STORY_AI_MODEL is required when STORY_AI_PROVIDER is "anthropic".',
				startedAt
			);
		}

		const requestBody = buildAnthropicRequestBody(request, this.model, this.maxTokens);

		if (!requestBody.success) {
			return this.failure('PROVIDER_UNAVAILABLE', requestBody.message, startedAt);
		}

		if (!this.fetchImpl) {
			return this.failure(
				'PROVIDER_UNAVAILABLE',
				'Fetch is unavailable in this runtime.',
				startedAt
			);
		}

		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

		try {
			const response = await this.fetchImpl(this.endpoint, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'x-api-key': this.apiKey,
					'anthropic-version': ANTHROPIC_VERSION
				},
				body: JSON.stringify(requestBody.body),
				signal: controller.signal
			});
			const bodyText = await safeResponseText(response);

			if (!response.ok) {
				const failure = httpFailure(response.status, bodyText);

				return this.failure(failure.code, failure.message, startedAt);
			}

			const bodyJson = parseJson(bodyText);

			if (!bodyJson.success) {
				return this.failure(
					'SCHEMA_VALIDATION_FAILED',
					'Anthropic Messages API returned non-JSON content.',
					startedAt
				);
			}

			const parsed = anthropicMessageSchema.safeParse(bodyJson.value);

			if (!parsed.success) {
				return this.failure(
					'SCHEMA_VALIDATION_FAILED',
					`Anthropic Messages API shape was invalid: ${parsed.error.issues
						.map((issue) => issue.message)
						.join('; ')}`,
					startedAt
				);
			}

			const rawText = extractResponseText(parsed.data);

			if (parsed.data.stop_reason === 'max_tokens') {
				return this.failure(
					'PARTIAL_MODULE_RESULT',
					`Anthropic stopped because the ${this.maxTokens}-token output budget was exhausted. The module result is incomplete.`,
					startedAt,
					rawText
				);
			}

			if (!rawText) {
				return this.failure(
					'SCHEMA_VALIDATION_FAILED',
					'Anthropic Messages API did not include output text.',
					startedAt
				);
			}

			return {
				success: true,
				rawText,
				provider: 'anthropic',
				model: this.model,
				latencyMs: elapsedMs(startedAt),
				generatedAt: this.now().toISOString()
			};
		} catch (error) {
			if (isAbortError(error)) {
				return this.failure(
					'PROVIDER_TIMEOUT',
					`Anthropic Messages API timed out after ${this.timeoutMs}ms.`,
					startedAt
				);
			}

			return this.failure(
				'UNEXPECTED_EXCEPTION',
				error instanceof Error ? error.message : 'Anthropic Messages API request failed.',
				startedAt
			);
		} finally {
			clearTimeout(timeout);
		}
	}

	private failure(
		code: StoryModuleProviderFailure['code'],
		message: string,
		startedAt: number,
		rawText?: string
	): StoryModuleProviderFailure {
		return {
			success: false,
			code,
			message,
			provider: 'anthropic',
			model: this.model,
			latencyMs: elapsedMs(startedAt),
			generatedAt: this.now().toISOString(),
			...(rawText ? { rawText } : {})
		};
	}
}

export function createAnthropicStoryModuleProviderFromEnv(
	env: Record<string, string | undefined>,
	overrides: Omit<AnthropicStoryModuleProviderConfig, 'apiKey' | 'model'> = {}
): AnthropicStoryModuleProvider {
	return new AnthropicStoryModuleProvider({
		...resolveAnthropicStoryModuleProviderEnv(env),
		...overrides
	});
}

export function resolveAnthropicStoryModuleProviderEnv(
	env: Record<string, string | undefined>
): Pick<AnthropicStoryModuleProviderConfig, 'apiKey' | 'model' | 'configurationIssues'> {
	const configurationIssues: string[] = [];
	const provider = normalizeStoryAiToken(env['STORY_AI_PROVIDER']);
	const submittedModel = normalizeStoryAiToken(env['STORY_AI_MODEL']);
	const recognizedModel = submittedModel ? findLiveModelChoice(submittedModel) : undefined;
	const model = recognizedModel?.provider === 'anthropic' ? recognizedModel.id : submittedModel;

	if (provider && provider !== 'anthropic') {
		configurationIssues.push(
			'STORY_AI_PROVIDER must be "anthropic" when using the Anthropic adapter.'
		);
	}

	if (!model) {
		configurationIssues.push('STORY_AI_MODEL is required when STORY_AI_PROVIDER is "anthropic".');
	} else if (isStoryAiProviderName(model)) {
		configurationIssues.push(
			`STORY_AI_MODEL must be a Claude model id such as claude-sonnet-5-5 or claude-opus-5-5, or the short name "sonnet" or "opus". "${model}" is a provider name and belongs in STORY_AI_PROVIDER.`
		);
	}

	return {
		apiKey: normalizeOptionalString(env['ANTHROPIC_API_KEY']),
		model,
		configurationIssues
	};
}

function buildAnthropicRequestBody(
	request: StoryModuleProviderRequest,
	model: string,
	maxTokens: number
): { success: true; body: AnthropicMessagesRequestBody } | { success: false; message: string } {
	const system = request.messages
		.filter((message) => message.role === 'system')
		.map((message) => message.content.trim())
		.filter((content) => content.length > 0)
		.join('\n\n');
	const messages = request.messages
		.filter((message) => message.role === 'user' || message.role === 'assistant')
		.map((message) => ({
			role: message.role as 'user' | 'assistant',
			content: message.content
		}));

	if (messages.length === 0) {
		return {
			success: false,
			message: 'Anthropic Messages API requires a user or assistant message.'
		};
	}

	return {
		success: true,
		body: {
			model,
			max_tokens: maxTokens,
			...(system.length > 0 ? { system } : {}),
			messages
		}
	};
}

function extractResponseText(payload: AnthropicMessagePayload): string | undefined {
	const outputText = payload.content
		?.filter((block) => block.type === 'text')
		.map((block) => normalizeOptionalString(block.text))
		.filter((text): text is string => Boolean(text))
		.join('\n')
		.trim();

	return outputText && outputText.length > 0 ? outputText : undefined;
}

async function safeResponseText(response: Response): Promise<string> {
	try {
		return await response.text();
	} catch {
		return '';
	}
}

function parseJson(text: string): { success: true; value: unknown } | { success: false } {
	try {
		return {
			success: true,
			value: JSON.parse(text)
		};
	} catch {
		return {
			success: false
		};
	}
}

function elapsedMs(startedAt: number): number {
	return Math.max(0, Math.round(performance.now() - startedAt));
}

function normalizeOptionalString(value: string | undefined): string | undefined {
	const normalized = value?.trim();
	return normalized && normalized.length > 0 ? normalized : undefined;
}

function truncate(value: string): string {
	const normalized = value.trim().replace(/\s+/g, ' ');
	return normalized.length > 300 ? `${normalized.slice(0, 300)}...` : normalized;
}

function httpFailure(
	status: number,
	bodyText: string
): Pick<StoryModuleProviderFailure, 'code' | 'message'> {
	const providerMessage = providerMessageSuffix(bodyText);

	if (status === 401) {
		return {
			code: 'PROVIDER_UNAVAILABLE',
			message: `Anthropic rejected authentication with HTTP 401. Check ANTHROPIC_API_KEY.${providerMessage}`
		};
	}

	if (isQuotaOrBillingFailure(status, bodyText)) {
		return {
			code: 'PROVIDER_QUOTA_EXCEEDED',
			message: `Anthropic provider quota or billing limit blocked generation with HTTP ${status}. Restore Anthropic credits, billing, or monthly spend, then retry.${providerMessage}`
		};
	}

	if (status === 403) {
		return {
			code: 'PROVIDER_UNAVAILABLE',
			message: `Anthropic rejected the request with HTTP 403. Check API key permissions and account access.${providerMessage}`
		};
	}

	return {
		code: 'UNEXPECTED_EXCEPTION',
		message: `Anthropic Messages API returned HTTP ${status}.${providerMessage}`
	};
}

function providerMessageSuffix(bodyText: string): string {
	const message = truncate(extractProviderErrorMessage(bodyText) ?? bodyText);
	return message ? ` Provider said: ${message}` : '';
}

function extractProviderErrorMessage(bodyText: string): string | undefined {
	const parsed = parseJson(bodyText);

	if (!parsed.success) return undefined;

	return (
		readStringPath(parsed.value, ['error', 'message']) ?? readStringPath(parsed.value, ['message'])
	);
}

function readStringPath(value: unknown, path: string[]): string | undefined {
	let current = value;

	for (const key of path) {
		if (!current || typeof current !== 'object') return undefined;
		current = (current as Record<string, unknown>)[key];
	}

	return typeof current === 'string' && current.trim().length > 0 ? current : undefined;
}

function isQuotaOrBillingFailure(status: number, bodyText: string): boolean {
	if (status === 402 || status === 429) return true;
	if (status !== 403) return false;

	const normalizedBodyText = bodyText.replace(/[-_]+/g, ' ');

	return /\b(billing|credit|credits|quota|rate limit|spend|spending|usage limit)\b/i.test(
		normalizedBodyText
	);
}

function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === 'AbortError';
}
