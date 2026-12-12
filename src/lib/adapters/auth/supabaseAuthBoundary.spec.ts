// Created: 2026-12-12

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSupabaseAuthGateway } from './supabaseAuthGateway';

const sourceRoot = join(process.cwd(), 'src');
const gatewayPath = join(sourceRoot, 'lib', 'adapters', 'auth', 'supabaseAuthGateway.ts');
const supabaseModule = ['@', 'supabase/'].join('');

describe('supabase auth boundary', () => {
	it('lets only the auth gateway import Supabase, and only for auth', () => {
		const offenders: string[] = [];

		for (const file of listSourceFiles(sourceRoot)) {
			const source = readFileSync(file, 'utf8');
			const importsSupabase =
				source.includes(`from '${supabaseModule}`) || source.includes(`import('${supabaseModule}`);
			if (importsSupabase && file !== gatewayPath) offenders.push(file);
		}

		expect(offenders).toEqual([]);

		const gateway = readFileSync(gatewayPath, 'utf8');
		expect(gateway).toContain(`from '${supabaseModule}ssr'`);
		expect(gateway).toContain('.auth.getUser(');
		expect(gateway).toContain('.auth.signInWithPassword(');
		expect(gateway).toContain('.auth.signUp(');
		expect(gateway).toContain('.auth.signOut(');
		expect(gateway).not.toContain('get' + 'Session');
		expect(gateway).not.toContain('.storage');
		expect(gateway).not.toContain('CREATE TABLE');
		expect(gateway).not.toContain('story_run');
		expect(gateway).not.toContain('service_role');
	});

	it('does not contact Supabase while constructing the auth gateway', () => {
		const calls: string[] = [];
		const original = globalThis.fetch;
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			calls.push(String(input));
			throw new Error('network');
		}) as typeof fetch;

		try {
			const gateway = createSupabaseAuthGateway({
				supabaseUrl: 'https://example.supabase.co',
				supabaseAnonKey: 'test-anon-key',
				cookies: {
					getAll: () => [],
					setAll: () => undefined
				}
			});

			expect(typeof gateway.readUser).toBe('function');
			expect(calls).toEqual([]);
		} finally {
			globalThis.fetch = original;
		}
	});
});

function listSourceFiles(directory: string): string[] {
	const files: string[] = [];

	for (const entry of readdirSync(directory)) {
		const fullPath = join(directory, entry);
		if (statSync(fullPath).isDirectory()) {
			files.push(...listSourceFiles(fullPath));
			continue;
		}
		if (/\.(ts|svelte|js|mjs)$/.test(entry)) files.push(fullPath);
	}

	return files;
}
