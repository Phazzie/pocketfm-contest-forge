<!-- Created: 2026-05-29 15:42 -->

<script lang="ts">
	import type {
		ContestBrief,
		ContestGenre,
		MechanismId
	} from '#lib/core/contracts/contestForgeContract.js';
	import { identityMessages, type IdentitySession } from '#lib/core/contracts/identityContract.js';
	import type { mechanismCatalog } from '#lib/core/domain/mechanisms.js';
	import type { liveModelChoices } from '#lib/core/domain/liveModelCatalog.js';

	interface Props {
		briefs: ContestBrief[];
		mechanisms: typeof mechanismCatalog;
		liveModels: typeof liveModelChoices;
		selectedGenre: ContestGenre;
		workingTitle: string;
		protagonistName: string;
		logline: string;
		emotionalPromise: string;
		tabooLever: string;
		episodeCountTarget: number;
		minutesPerEpisode: number;
		riskLevel: number;
		selectedMechanisms: MechanismId[];
		selectedModel: string;
		liveAccessCode: string;
		quotaSubmissionId: string;
		identity: IdentitySession;
		authMessage: string;
		submittedAuthEmail: string;
		isLiveSubmitting: boolean;
		onSubmit: () => void;
	}

	let {
		briefs,
		mechanisms,
		selectedGenre = $bindable(),
		workingTitle = $bindable(),
		protagonistName = $bindable(),
		logline = $bindable(),
		emotionalPromise = $bindable(),
		tabooLever = $bindable(),
		episodeCountTarget = $bindable(),
		minutesPerEpisode = $bindable(),
		riskLevel = $bindable(),
		selectedMechanisms = $bindable(),
		liveModels,
		selectedModel = $bindable(),
		liveAccessCode = $bindable(),
		quotaSubmissionId,
		identity,
		authMessage,
		submittedAuthEmail,
		isLiveSubmitting,
		onSubmit
	}: Props = $props();

	function toggleMechanism(id: MechanismId) {
		selectedMechanisms = selectedMechanisms.includes(id)
			? selectedMechanisms.filter((mechanism) => mechanism !== id)
			: [...selectedMechanisms, id];
	}
</script>

<div class="control-rail">
	<div class="brand-lockup">
		<div class="mark">PF</div>
		<div>
			<p class="eyebrow">Serial Story Studio</p>
			<h1>Pocket FM Contest Forge</h1>
		</div>
	</div>

	{#if identity.status === 'signed-in'}
		<form method="POST" action="?/signOut" class="account-form">
			{@render studioDraftFields()}
			{#if authMessage}
				<p class="account-alert" role="alert">{authMessage}</p>
			{/if}
			<p class="account-status">Signed in{identity.email ? ` as ${identity.email}` : ''}.</p>
			<button type="submit">Sign out</button>
		</form>
	{:else if identity.status === 'signed-out'}
		<form method="POST" action="?/signIn" class="account-form">
			{@render studioDraftFields()}
			{#if authMessage}
				<p class="account-alert" role="alert">{authMessage}</p>
			{/if}
			{#key submittedAuthEmail}
				<label>
					<span>Email</span>
					<input
						name="email"
						type="email"
						autocomplete="email"
						required
						value={submittedAuthEmail}
					/>
				</label>
			{/key}
			<label>
				<span>Password</span>
				<input
					name="password"
					type="password"
					autocomplete="current-password"
					minlength="8"
					required
				/>
			</label>
			<div class="account-actions">
				<button class="primary" type="submit">Sign in</button>
				<button type="submit" formaction="?/signUp">Create account</button>
			</div>
		</form>
	{:else if identity.status === 'misconfigured'}
		<p class="account-alert" role="status">{identityMessages.loginMisconfigured}</p>
	{:else if identity.status === 'unavailable'}
		<p class="account-alert" role="status">{identityMessages.authUnavailable}</p>
	{/if}

	{#snippet studioDraftFields()}
		<input type="hidden" name="workingTitle" value={workingTitle} />
		<input type="hidden" name="protagonistName" value={protagonistName} />
		<input type="hidden" name="logline" value={logline} />
		<input type="hidden" name="emotionalPromise" value={emotionalPromise} />
		<input type="hidden" name="tabooLever" value={tabooLever} />
		<input type="hidden" name="contestId" value={selectedGenre} />
		<input type="hidden" name="riskTolerance" value={riskLevel} />
		{#each selectedMechanisms as mechanism (mechanism)}
			<input type="hidden" name="selectedMechanisms" value={mechanism} />
		{/each}
		<input type="hidden" name="storyAiModel" value={selectedModel} />
		<input type="hidden" name="episodeCountTarget" value={episodeCountTarget} />
		<input type="hidden" name="minutesPerEpisode" value={minutesPerEpisode} />
		<input type="hidden" name="accessCode" value={liveAccessCode} />
	{/snippet}

	<form method="POST" action="?/runLiveStudio" onsubmit={onSubmit}>
		<input type="hidden" name="quotaSubmissionId" value={quotaSubmissionId} />

		<details class="control-section" open>
			<summary>Story</summary>
			<label>
				<span>Working title</span>
				<input name="workingTitle" bind:value={workingTitle} />
			</label>

			<label>
				<span>Protagonist</span>
				<input name="protagonistName" bind:value={protagonistName} />
			</label>

			<label>
				<span>Logline</span>
				<textarea name="logline" rows="5" bind:value={logline}></textarea>
			</label>

			<label>
				<span>Emotional promise</span>
				<textarea name="emotionalPromise" rows="2" bind:value={emotionalPromise}></textarea>
			</label>

			<label>
				<span>Taboo lever</span>
				<textarea name="tabooLever" rows="2" bind:value={tabooLever}></textarea>
			</label>
		</details>

		<details class="control-section" open>
			<summary>Contest</summary>
			<label>
				<span>Contest lane</span>
				<select name="contestId" bind:value={selectedGenre}>
					{#each briefs as brief (brief.id)}
						<option value={brief.id}>{brief.contestName}</option>
					{/each}
				</select>
			</label>

			<label class="risk-control">
				<span>Risk tolerance {Math.round(riskLevel)}</span>
				<input name="riskTolerance" type="range" min="1" max="5" step="1" bind:value={riskLevel} />
			</label>

			<div class="mechanism-picker">
				<p>Mechanisms</p>
				{#each mechanisms as mechanism (mechanism.id)}
					<button
						type="button"
						class={{ active: selectedMechanisms.includes(mechanism.id) }}
						aria-pressed={selectedMechanisms.includes(mechanism.id)}
						onclick={() => toggleMechanism(mechanism.id)}
					>
						<span>{mechanism.shortLabel}</span>
					</button>
				{/each}
			</div>
		</details>

		{#each selectedMechanisms as mechanism (mechanism)}
			<input type="hidden" name="selectedMechanisms" value={mechanism} />
		{/each}

		<details class="control-section" open>
			<summary>Runtime</summary>
			<label>
				<span>Model</span>
				<select name="storyAiModel" bind:value={selectedModel}>
					{#each liveModels as model (model.id)}
						<option value={model.id}>{model.label}</option>
					{/each}
				</select>
			</label>

			<div class="number-grid">
				<label>
					<span>Episodes</span>
					<input
						name="episodeCountTarget"
						type="number"
						min="30"
						max="300"
						bind:value={episodeCountTarget}
					/>
				</label>

				<label>
					<span>Minutes</span>
					<input
						name="minutesPerEpisode"
						type="number"
						min="5"
						max="15"
						bind:value={minutesPerEpisode}
					/>
				</label>
			</div>

			{#if identity.status === 'unconfigured'}
				<label>
					<span>Live access code</span>
					<input
						type="password"
						name="accessCode"
						autocomplete="one-time-code"
						bind:value={liveAccessCode}
					/>
				</label>
			{:else if identity.status === 'signed-in'}
				<p class="account-status">This run counts for your account.</p>
			{:else}
				<p class="account-alert">Sign in before running Story Studio.</p>
			{/if}

			<div class="live-action">
				<button type="submit" disabled={isLiveSubmitting}>
					{isLiveSubmitting ? 'Running Story Studio' : 'Run Story Studio'}
				</button>
			</div>
		</details>
	</form>
</div>

<style>
	.control-rail {
		position: sticky;
		top: 0;
		align-self: start;
		min-height: 100vh;
		padding: 24px;
		background: #191713;
		color: #fff8ea;
		border-right: 1px solid rgba(255, 255, 255, 0.12);
	}

	.brand-lockup {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 22px;
	}

	.mark {
		display: grid;
		width: 44px;
		height: 44px;
		place-items: center;
		background: #e9543f;
		color: #fff8ea;
		font-weight: 900;
	}

	.eyebrow {
		margin: 0 0 8px;
		color: #8bd8cf;
		font-size: 12px;
		font-weight: 800;
		text-transform: uppercase;
	}

	h1 {
		margin: 0;
		font-size: 22px;
		line-height: 1.05;
	}

	.control-section {
		padding: 16px 0 18px;
		border-top: 1px solid rgba(255, 255, 255, 0.14);
	}

	.control-section:last-of-type {
		border-bottom: 1px solid rgba(255, 255, 255, 0.14);
	}

	summary {
		min-height: 32px;
		color: #fff8ea;
		cursor: pointer;
		font-size: 13px;
		font-weight: 900;
		text-transform: uppercase;
	}

	summary::marker {
		color: #d89b27;
	}

	label,
	.mechanism-picker {
		display: grid;
		gap: 8px;
		margin: 12px 0;
	}

	label span,
	.mechanism-picker p {
		margin: 0;
		color: rgba(255, 248, 234, 0.72);
		font-size: 12px;
		font-weight: 800;
		text-transform: uppercase;
	}

	input,
	select,
	textarea {
		width: 100%;
		border: 1px solid rgba(255, 255, 255, 0.18);
		border-radius: 6px;
		background: rgba(255, 255, 255, 0.08);
		color: inherit;
		font: inherit;
		padding: 10px 11px;
	}

	input:focus-visible,
	select:focus-visible,
	textarea:focus-visible,
	button:focus-visible,
	summary:focus-visible {
		outline: 3px solid rgba(216, 155, 39, 0.7);
		outline-offset: 2px;
	}

	select option {
		color: #191713;
	}

	textarea {
		resize: vertical;
	}

	.risk-control {
		overflow: hidden;
	}

	input[type='range'] {
		min-width: 0;
		width: calc(100% - 4px);
		justify-self: center;
		padding-right: 0;
		padding-left: 0;
	}

	.number-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}

	.mechanism-picker {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.mechanism-picker p {
		grid-column: 1 / -1;
	}

	button {
		min-height: 42px;
		border: 1px solid rgba(255, 255, 255, 0.18);
		border-radius: 6px;
		background: rgba(255, 255, 255, 0.06);
		color: #fff8ea;
		cursor: pointer;
		font: inherit;
		font-size: 13px;
		font-weight: 800;
	}

	button.active {
		background: #0f8f83;
		border-color: #8bd8cf;
	}

	button:disabled {
		cursor: wait;
		opacity: 0.66;
	}

	.live-action {
		display: grid;
		margin-top: 12px;
	}

	.live-action button {
		width: 100%;
		background: #e9543f;
		border-color: #e9543f;
	}

	.account-form {
		display: grid;
		margin: 0 0 8px;
	}

	.account-alert,
	.account-status {
		margin: 0 0 8px;
		font-size: 14px;
		font-weight: 700;
	}

	.account-alert {
		color: #e9543f;
	}

	.account-status {
		color: #8bd8cf;
	}

	.account-actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	.account-actions button.primary {
		background: #0f8f83;
		border-color: #8bd8cf;
	}

	@media (max-width: 1040px) {
		.control-rail {
			position: relative;
			min-height: auto;
		}
	}

	@media (max-width: 620px) {
		.control-rail {
			padding: 16px;
		}

		.number-grid,
		.live-action,
		.mechanism-picker,
		.account-actions {
			grid-template-columns: 1fr;
		}
	}
</style>
