import adapter from '@sveltejs/adapter-vercel';

/** @type {import('@sveltejs/kit/vite').Config} */
const config = {
	compilerOptions: {
		// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
	},
	adapter: adapter({
		runtime: 'nodejs22.x',
		maxDuration: 300
	}),
	alias: {
		$lib: 'src/lib'
	}
};

export default config;
