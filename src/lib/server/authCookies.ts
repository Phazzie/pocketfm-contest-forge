// Created: 2026-12-12

import type { Cookies } from '@sveltejs/kit';
import type { AuthCookieOptions, AuthCookieStore } from '#lib/adapters/auth/authGateway.js';

type KitCookieOptions = NonNullable<Parameters<Cookies['set']>[2]>;

export function svelteKitAuthCookies(event: {
	cookies: Pick<Cookies, 'getAll' | 'set'>;
	setHeaders: (headers: Record<string, string>) => void;
}): AuthCookieStore {
	return {
		getAll: () => event.cookies.getAll(),
		setAll(cookies, headers) {
			for (const cookie of cookies) {
				event.cookies.set(cookie.name, cookie.value, toKitCookieOptions(cookie.options));
			}
			if (Object.keys(headers).length > 0) event.setHeaders(headers);
		}
	};
}

export function toKitCookieOptions(options: AuthCookieOptions): KitCookieOptions {
	return {
		path: options.path ?? '/',
		...(options.domain === undefined ? {} : { domain: options.domain }),
		...(options.expires === undefined ? {} : { expires: options.expires }),
		...(options.httpOnly === undefined ? {} : { httpOnly: options.httpOnly }),
		...(options.maxAge === undefined ? {} : { maxAge: options.maxAge }),
		...(options.priority === undefined ? {} : { priority: options.priority }),
		...(options.sameSite === undefined ? {} : { sameSite: options.sameSite }),
		...(options.secure === undefined ? {} : { secure: options.secure }),
		...(options.partitioned === undefined ? {} : { partitioned: options.partitioned })
	};
}
