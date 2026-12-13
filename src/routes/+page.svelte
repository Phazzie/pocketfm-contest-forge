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
	let { data, form }: { data: PageData; form?: ActionData } = $props();

	const restoredDraft = untrack(() => data.studioDraft);
	const defaultRequest = restoredDraft?.request ?? defaultForgeRequest;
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
	let selectedModel = $state(restoredDraft?.storyAiModel ?? defaultLiveModelId);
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
		} else if (submittedRequest) {
			syncRequest(submittedRequest);
			isLiveSubmitting = false;
		}
	});

	const storyStudio = $derived<StoryStudioResponse | null>(
		submittedRequest && requestsMatch(request, submittedRequest) ? (formStoryStudio ?? null) : null
	);
	const selectedInitialStudioRun = $derived(
		data.initialStudioRuns[selectedGenre] ?? data.initialStudioRun
	);
	const studioRun = $derived(storyStudio?.success ? storyStudio.data : selectedInitialStudioRun);
	const studioError = $derived(storyStudio && !storyStudio.success ? storyStudio.error : null);
	const quotaSubmissionId = $derived(nextQuotaSubmissionId ?? data.quotaSubmissionId);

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

		<LiveRunPanel run={studioRun} {workingTitle} {logline} {isLiveSubmitting} {studioError} />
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

	@media (max-width: 1040px) {
		.workbench {
			grid-template-columns: 1fr;
		}
	}
</style>
