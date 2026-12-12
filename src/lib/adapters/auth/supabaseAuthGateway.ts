// Created: 2026-12-12

import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { AuthCookieOptions, AuthCookieStore, AuthGateway } from './authGateway.js';
import { interpretAuthWrite, interpretSignOut, interpretUserRead } from './authResult.js';

export function createSupabaseAuthGateway(input: {
	supabaseUrl: string;
	supabaseAnonKey: string;
	cookies: AuthCookieStore;
}): AuthGateway {
	const client = createServerClient(input.supabaseUrl, input.supabaseAnonKey, {
		cookies: {
			getAll() {
				return input.cookies.getAll();
			},
			setAll(cookiesToSet, headers) {
				input.cookies.setAll(
					cookiesToSet.map((cookie) => ({
						name: cookie.name,
						value: cookie.value,
						options: toAuthCookieOptions(cookie.options)
					})),
					headers
				);
			}
		}
	});

	return {
		async readUser() {
			const { data, error } = await client.auth.getUser();
			return interpretUserRead({
				userId: data.user?.id,
				email: data.user?.email,
				...errorParts(error)
			});
		},
		async signIn(credentials) {
			const { data, error } = await client.auth.signInWithPassword(credentials);
			return interpretAuthWrite({
				userId: data.user?.id,
				email: data.user?.email,
				hasSession: data.session != null,
				...errorParts(error)
			});
		},
		async signUp(credentials) {
			const { data, error } = await client.auth.signUp(credentials);
			return interpretAuthWrite({
				userId: data.user?.id,
				email: data.user?.email,
				hasSession: data.session != null,
				...errorParts(error)
			});
		},
		async signOut() {
			const { error } = await client.auth.signOut();
			return interpretSignOut(error?.message);
		}
	};
}

function toAuthCookieOptions(options: CookieOptions): AuthCookieOptions {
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

function errorParts(error: { code: string | undefined; message: string } | null): {
	errorCode?: string | undefined;
	errorMessage?: string | undefined;
} {
	if (!error) return {};
	return {
		...(error.code === undefined ? {} : { errorCode: error.code }),
		errorMessage: error.message
	};
}
