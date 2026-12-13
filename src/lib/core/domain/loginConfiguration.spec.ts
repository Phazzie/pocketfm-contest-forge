// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { classifyLoginConfiguration, configuredLoginCredentials } from './loginConfiguration';

describe('login configuration', () => {
	it('stays unconfigured when both Supabase values are missing or blank', () => {
		expect(classifyLoginConfiguration({})).toBe('unconfigured');
		expect(classifyLoginConfiguration({ supabaseUrl: '  ', supabaseAnonKey: '\n' })).toBe(
			'unconfigured'
		);
		expect(configuredLoginCredentials({ supabaseUrl: '  ' })).toBeUndefined();
	});

	it('is misconfigured when only one Supabase value is set', () => {
		expect(classifyLoginConfiguration({ supabaseUrl: ' https://example.supabase.co ' })).toBe(
			'misconfigured'
		);
		expect(classifyLoginConfiguration({ supabaseAnonKey: 'anon-key' })).toBe('misconfigured');
	});

	it('is configured only when both values are present', () => {
		expect(
			configuredLoginCredentials({
				supabaseUrl: ' https://example.supabase.co ',
				supabaseAnonKey: ' anon-key '
			})
		).toEqual({
			supabaseUrl: 'https://example.supabase.co',
			supabaseAnonKey: 'anon-key'
		});
	});
});
