// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { svelteKitAuthCookies } from './authCookies';

describe('auth cookies', () => {
	it('writes auth cookies and the no-store headers from the auth gateway', () => {
		const written: { name: string; value: string; path?: string; httpOnly?: boolean }[] = [];
		const headers: Record<string, string>[] = [];
		const store = svelteKitAuthCookies({
			cookies: {
				getAll: () => [{ name: 'sb-session', value: 'existing' }],
				set(name, value, options) {
					written.push({
						name,
						value,
						...(options?.path === undefined ? {} : { path: options.path }),
						...(options?.httpOnly === undefined ? {} : { httpOnly: options.httpOnly })
					});
				}
			},
			setHeaders(next) {
				headers.push(next);
			}
		});

		expect(store.getAll()).toEqual([{ name: 'sb-session', value: 'existing' }]);
		store.setAll([{ name: 'sb-session', value: 'next', options: { httpOnly: true } }], {
			'cache-control': 'private, no-store'
		});

		expect(written).toEqual([{ name: 'sb-session', value: 'next', path: '/', httpOnly: true }]);
		expect(headers).toEqual([{ 'cache-control': 'private, no-store' }]);
	});
});
