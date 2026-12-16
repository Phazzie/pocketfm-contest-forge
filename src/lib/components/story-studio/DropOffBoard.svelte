<!-- Created: 2026-12-15 -->

<script lang="ts">
	import type { StoryStudioArtifact } from '#lib/core/contracts/storyStudioContract.js';
	import { dropOffSimulatorOutputSchema } from '#lib/story-modules/modules/drop-off-simulator/contract.js';

	interface Props {
		artifact: StoryStudioArtifact;
	}

	let { artifact }: Props = $props();
	const parsedOutput = $derived(
		artifact.result?.output ? dropOffSimulatorOutputSchema.safeParse(artifact.result.output) : null
	);
	const replacement = $derived(parsedOutput?.success ? parsedOutput.data.variants[0] : undefined);
</script>

{#if parsedOutput?.success}
	<p><strong>{parsedOutput.data.minute}</strong></p>
	<p>{parsedOutput.data.precedingSentence}</p>
	<p>{parsedOutput.data.reason}</p>
	{#if replacement}
		<p>{replacement.text}</p>
	{/if}
{/if}
