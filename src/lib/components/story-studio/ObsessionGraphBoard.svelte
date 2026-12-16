<!-- Created: 2026-12-15 -->

<script lang="ts">
	import type { StoryStudioArtifact } from '#lib/core/contracts/storyStudioContract.js';
	import { obsessionGraphOutputSchema } from '#lib/story-modules/modules/obsession-graph/contract.js';

	interface Props {
		artifact: StoryStudioArtifact;
	}

	let { artifact }: Props = $props();
	const parsedOutput = $derived(
		artifact.result?.output ? obsessionGraphOutputSchema.safeParse(artifact.result.output) : null
	);
</script>

{#if parsedOutput?.success}
	<ul class="clean-list">
		{#each parsedOutput.data.nodes as node (node.id)}
			<li>
				<strong>{node.name}</strong>
				<span>{node.wants}</span>
				<em>{node.punishedFor}</em>
			</li>
		{/each}
	</ul>
	<ul class="clean-list">
		{#each parsedOutput.data.variants as variant (variant.id)}
			<li class:winner={variant.id === parsedOutput.data.winnerId}>
				<strong>{variant.text}</strong>
				<span>{variant.desire}</span>
				<em>{variant.cost}</em>
			</li>
		{/each}
	</ul>
	<p>{parsedOutput.data.winnerRationale}</p>
{/if}
