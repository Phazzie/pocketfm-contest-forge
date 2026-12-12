import { defineEnvVars } from '@sveltejs/kit/env';

function optionalString(value: string | undefined): string | undefined {
	return value;
}

export const variables = defineEnvVars({
	ANTHROPIC_API_KEY: {
		schema: optionalString
	},
	DATABASE_URL: {
		schema: optionalString
	},
	STORY_AI_ACCESS_CODE: {
		schema: optionalString
	},
	STORY_AI_MODEL: {
		schema: optionalString
	},
	STORY_AI_PROVIDER: {
		schema: optionalString
	},
	STORY_AI_REASONING_EFFORT: {
		schema: optionalString
	},
	XAI_API_KEY: {
		schema: optionalString
	}
});
