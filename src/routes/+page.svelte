<script lang="ts">
	import { untrack } from 'svelte';
	import LiveRunPanel from '#lib/components/story-studio/LiveRunPanel.svelte';
	import SeedPanel from '#lib/components/story-studio/SeedPanel.svelte';
	import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
	import { requestsMatch } from '#lib/application/forgeRequestEquality.js';
	import type { StudioDraft } from '#lib/application/studioDraft.js';
	import type {
		ContestGenre,
		ForgeRequest,
		MechanismId,
		RiskTolerance
	} from '#lib/core/contracts/contestForgeContract.js';
	import type { StoryStudioResponse } from '#lib/core/contracts/storyStudioContract.js';
	import type { ActionData, PageData } from './$types';
	import { defaultLiveModelId } from '#lib/core/domain/liveModelCatalog.js';
	import { chainAdvance } from './savedRunControls.js';
	let { data, form }: { data: PageData; form?: ActionData } = $props();

	const restoredDraft = untrack(() => data.studioDraft);
	const defaultRequest = untrack(
		() => data.currentRunRequest ?? restoredDraft?.request ?? defaultForgeRequest
	);
	let selectedGenre = $state<ContestGenre>(defaultRequest.contestId);
	let workingTitle = $state(defaultRequest.seed.workingTitle);
	let protagonistName = $state(defaultRequest.seed.protagonistName);
	let logline = $state(defaultRequest.seed.logline);
	let emotionalPromise = $state(defaultRequest.seed.emotionalPromise);
	let tabooLever = $state(defaultRequest.seed.tabooLever);
	let episodeCountTarget = $state(defaultRequest.seed.episodeCountTarget);
	let minutesPerEpisode = $state(defaultRequest.seed.minutesPerEpisode);
	let riskLevel = $state<number>(defaultRequest.riskTolerance);
	let selectedMechanisms = $state<MechanismId[]>([...defaultRequest.selectedMechanisms]);
	let selectedModel = $state(
		untrack(() => data.currentRunModel ?? restoredDraft?.storyAiModel ?? defaultLiveModelId)
	);
	let syncedRunId = $state(untrack(() => data.currentRunId ?? ''));
	let liveAccessCode = $state(restoredDraft?.accessCode ?? '');
	let isLiveSubmitting = $state(false);

	const request = $derived<ForgeRequest>({
		...defaultRequest,
		contestId: selectedGenre,
		riskTolerance: Math.round(riskLevel) as RiskTolerance,
		selectedMechanisms,
		seed: {
			...defaultRequest.seed,
			workingTitle,
			protagonistName,
			logline,
			genre: selectedGenre,
			emotionalPromise,
			tabooLever,
			episodeCountTarget: Number(episodeCountTarget),
			minutesPerEpisode: Number(minutesPerEpisode)
		}
	});

	const submittedRequest = $derived(
		form && 'submittedRequest' in form ? form.submittedRequest : undefined
	);
	const formStoryStudio = $derived(form && 'storyStudio' in form ? form.storyStudio : undefined);
	const nextQuotaSubmissionId = $derived(
		form && 'nextQuotaSubmissionId' in form ? form.nextQuotaSubmissionId : undefined
	);
	const authMessage = $derived(form && 'authMessage' in form ? form.authMessage : '');
	const submittedAuthEmail = $derived(form && 'authEmail' in form ? form.authEmail : '');
	const formStudioDraft = $derived(form && 'studioDraft' in form ? form.studioDraft : undefined);

	$effect(() => {
		if (formStudioDraft) {
			syncDraft(formStudioDraft);
			isLiveSubmitting = false;
			return;
		}
		if (submittedRequest) {
			syncRequest(submittedRequest);
			if (form && 'savedModel' in form && typeof form.savedModel === 'string') {
				selectedModel = form.savedModel;
			}
			isLiveSubmitting = false;
			return;
		}
		if (data.currentRunId && data.currentRunRequest && data.currentRunId !== syncedRunId) {
			syncedRunId = data.currentRunId;
			syncRequest(data.currentRunRequest);
			if (data.currentRunModel) selectedModel = data.currentRunModel;
		}
	});

	const storyStudio = $derived<StoryStudioResponse | null>(
		submittedRequest && requestsMatch(request, submittedRequest) ? (formStoryStudio ?? null) : null
	);
	const selectedInitialStudioRun = $derived(
		data.initialStudioRuns[selectedGenre] ?? data.initialStudioRun
	);
	const failureRun = $derived(
		form && 'savedRun' in form && form.savedRun && typeof form.savedRun === 'object'
			? form.savedRun
			: undefined
	);
	const savedStudio = $derived(
		storyStudio?.success ? storyStudio.data : (failureRun ?? data.currentRun)
	);
	const displayedRunId = $derived(
		form && 'runId' in form && typeof form.runId === 'string' ? form.runId : data.currentRunId
	);
	const studioRun = $derived(savedStudio ?? selectedInitialStudioRun);
	const studioError = $derived(
		storyStudio && !storyStudio.success
			? storyStudio.error
			: formStoryStudio && !formStoryStudio.success && failureRun
				? formStoryStudio.error
				: null
	);
	const quotaSubmissionId = $derived(nextQuotaSubmissionId ?? data.quotaSubmissionId);
	const canContinue = $derived(
		form && 'canContinue' in form ? form.canContinue === true : data.canContinue
	);
	const canDelete = $derived(
		form && 'canDelete' in form ? form.canDelete === true : data.canDelete
	);
	const chainTicket = $derived(
		form && 'chainAdvance' in form && form.chainAdvance === true && 'advanceTicket' in form
			? String(form.advanceTicket ?? '')
			: ''
	);

	function markLiveSubmit() {
		isLiveSubmitting = true;
	}

	function syncDraft(draft: StudioDraft) {
		syncRequest(draft.request);
		selectedModel = draft.storyAiModel;
		liveAccessCode = draft.accessCode;
	}

	function syncRequest(nextRequest: ForgeRequest) {
		selectedGenre = nextRequest.contestId;
		workingTitle = nextRequest.seed.workingTitle;
		protagonistName = nextRequest.seed.protagonistName;
		logline = nextRequest.seed.logline;
		emotionalPromise = nextRequest.seed.emotionalPromise;
		tabooLever = nextRequest.seed.tabooLever;
		episodeCountTarget = nextRequest.seed.episodeCountTarget;
		minutesPerEpisode = nextRequest.seed.minutesPerEpisode;
		riskLevel = nextRequest.riskTolerance;
		selectedMechanisms = [...nextRequest.selectedMechanisms];
	}
</script>

<main class="app-shell">
	<section class="workbench">
		<SeedPanel
			briefs={data.briefs}
			mechanisms={data.mechanisms}
			bind:selectedGenre
			bind:workingTitle
			bind:protagonistName
			bind:logline
			bind:emotionalPromise
			bind:tabooLever
			bind:episodeCountTarget
			bind:minutesPerEpisode
			bind:riskLevel
			bind:selectedMechanisms
			liveModels={data.liveModels}
			bind:selectedModel
			bind:liveAccessCode
			{quotaSubmissionId}
			identity={data.identity}
			{authMessage}
			{submittedAuthEmail}
			{isLiveSubmitting}
			onSubmit={markLiveSubmit}
		/>

		<div class="studio-column">
			{#if data.libraryStatus === 'unavailable' && data.libraryMessage}
				<p class="run-alert" role="alert">{data.libraryMessage}</p>
			{/if}
			{#if data.identity.status === 'signed-in' && data.savedRuns.length > 0}
				<nav class="saved-runs" aria-label="Saved runs">
					<h2>Saved runs</h2>
					<ul>
						{#each data.savedRuns as savedRun (savedRun.id)}
							<li>
								<a href={`?run=${savedRun.id}`}>{savedRun.workingTitle}</a>
								<span>{savedRun.pinnedBriefVersionId}</span>
							</li>
						{/each}
					</ul>
				</nav>
			{/if}
			{#if canContinue || canDelete}
				<div class="run-actions">
					{#if canContinue}
						<form
							method="POST"
							action="?/advanceStoryRun"
							{@attach chainAdvance(chainTicket)}
							onsubmit={markLiveSubmit}
						>
							<input type="hidden" name="runId" value={displayedRunId ?? ''} />
							<button type="submit" disabled={isLiveSubmitting}>Continue</button>
						</form>
					{/if}
					{#if canDelete}
						<form method="POST" action="?/deleteStoryRun">
							<input type="hidden" name="runId" value={displayedRunId ?? ''} />
							<button type="submit">Delete this run</button>
						</form>
					{/if}
				</div>
			{/if}
			<LiveRunPanel run={studioRun} {workingTitle} {logline} {isLiveSubmitting} {studioError} />
		</div>
	</section>
</main>

<style>
	:global(body) {
		margin: 0;
		background: #fff8ea;
		color: #191713;
		font-family:
			Inter,
			ui-sans-serif,
			system-ui,
			-apple-system,
			BlinkMacSystemFont,
			'Segoe UI',
			sans-serif;
	}

	:global(*) {
		box-sizing: border-box;
	}

	.app-shell {
		min-height: 100vh;
		background:
			linear-gradient(90deg, rgba(15, 143, 131, 0.08) 1px, transparent 1px),
			linear-gradient(180deg, rgba(111, 60, 123, 0.07) 1px, transparent 1px), #fff8ea;
		background-size: 42px 42px;
	}

	.workbench {
		display: grid;
		grid-template-columns: minmax(290px, 370px) minmax(0, 1fr);
		min-height: 100vh;
	}

	.studio-column {
		display: grid;
		align-content: start;
		gap: 16px;
		min-width: 0;
	}

	.run-alert {
		margin: 24px 24px 0;
		padding: 12px 14px;
		border: 1px solid #e9543f;
		border-radius: 6px;
		background: #fff1ec;
		color: #191713;
	}

	.saved-runs {
		margin: 24px 24px 0;
		color: #191713;
	}

	.saved-runs h2 {
		margin: 0 0 8px;
		font-size: 16px;
	}

	.saved-runs ul {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.saved-runs a {
		color: #0f8f83;
		font-weight: 800;
	}

	.saved-runs span {
		margin-left: 8px;
		color: #5c564c;
		font-size: 13px;
	}

	.run-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 0 24px;
	}

	.run-actions form {
		margin: 0;
	}

	.run-actions button {
		min-height: 42px;
		padding: 0 16px;
		border: 1px solid #0f8f83;
		border-radius: 6px;
		background: #fff8ea;
		color: #191713;
		cursor: pointer;
		font: inherit;
		font-size: 13px;
		font-weight: 800;
	}

	.run-actions button:disabled {
		cursor: wait;
		opacity: 0.66;
	}

	@media (max-width: 1040px) {
		.workbench {
			grid-template-columns: 1fr;
		}
	}
</style>
