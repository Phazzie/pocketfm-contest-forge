<!-- Created: 2026-12-15 -->

<script lang="ts">
	import type { StoryStudioArtifact } from '#lib/core/contracts/storyStudioContract.js';
	import { repeatableRitualOutputSchema } from '#lib/story-modules/modules/repeatable-ritual/contract.js';

	interface Props {
		artifact: StoryStudioArtifact;
	}

	let { artifact }: Props = $props();
	const parsedOutput = $derived(
		artifact.result?.output ? repeatableRitualOutputSchema.safeParse(artifact.result.output) : null
	);
	const cue = $derived(parsedOutput?.success ? parsedOutput.data.variants[0] : undefined);
</script>

{#if parsedOutput?.success}
	<p>{parsedOutput.data.ritual}</p>
	<p>{parsedOutput.data.forbiddenVariation}</p>
	<p>{parsedOutput.data.escalation}</p>
	{#if cue}
		<p>{cue.text}</p>
	{/if}
{/if}
