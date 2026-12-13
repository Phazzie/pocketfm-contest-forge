// Created: 2026-12-12

import { SUPABASE_ANON_KEY, SUPABASE_URL } from '$app/env/private';
import type { Handle } from '@sveltejs/kit/hooks';
import { createRequestIdentity } from '#lib/adapters/auth/supabaseIdentity.js';
import { svelteKitAuthCookies } from '#lib/server/authCookies.js';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.identity = createRequestIdentity({
		supabaseUrl: SUPABASE_URL,
		supabaseAnonKey: SUPABASE_ANON_KEY,
		cookies: svelteKitAuthCookies(event)
	});

	if (event.route.id !== null) {
		await event.locals.identity.currentIdentity();
	}

	return resolve(event);
};
