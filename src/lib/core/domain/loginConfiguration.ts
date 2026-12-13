// Created: 2026-12-12

export type LoginConfiguration = 'unconfigured' | 'misconfigured' | 'configured';

export function classifyLoginConfiguration(input: {
	supabaseUrl?: string | undefined;
	supabaseAnonKey?: string | undefined;
}): LoginConfiguration {
	const url = present(input.supabaseUrl);
	const anonKey = present(input.supabaseAnonKey);

	if (!url && !anonKey) return 'unconfigured';
	if (!url || !anonKey) return 'misconfigured';
	return 'configured';
}

export function configuredLoginCredentials(input: {
	supabaseUrl?: string | undefined;
	supabaseAnonKey?: string | undefined;
}): { supabaseUrl: string; supabaseAnonKey: string } | undefined {
	if (classifyLoginConfiguration(input) !== 'configured') return undefined;

	const supabaseUrl = present(input.supabaseUrl);
	const supabaseAnonKey = present(input.supabaseAnonKey);
	if (!supabaseUrl || !supabaseAnonKey) return undefined;

	return { supabaseUrl, supabaseAnonKey };
}

function present(value: string | undefined): string | undefined {
	const normalized = value?.trim();
	return normalized ? normalized : undefined;
}
