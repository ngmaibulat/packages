<script lang="ts">
	import Button from '../controls/Button.svelte';
	import { buildFolderTree, type FolderLike, type TreeNode } from '../folders/folderTree';
	import { defaultIcons, type IconRegistry } from '../icon/icons';
	import Icon from '../icon/Icon.svelte';
	import Dialog from './Dialog.svelte';
	import DialogBody from './DialogBody.svelte';

	// "Move to…": the tree of folders as a list of choices, the root first. A folder that cannot take
	// the thing stays in the list and cannot be chosen, so the tree reads the same for everybody.

	let {
		dialog = $bindable<HTMLDialogElement | undefined>(),
		title,
		folders,
		current,
		disabled = () => false,
		labels,
		busy = false,
		error = '',
		icons = defaultIcons,
		onpick
	}: {
		dialog?: HTMLDialogElement;
		title: string;
		folders: readonly FolderLike[];
		/** Where the thing is now; `null` = the root. */
		current: string | null;
		/** A folder that cannot be chosen; `null` = the root. */
		disabled?: (folderId: string | null) => boolean;
		labels: {
			root: string;
			move: string;
			cancel: string;
			/** Names the ✕. */
			close: string;
		};
		busy?: boolean;
		error?: string;
		/** Yours needs `folder` and `layers`. */
		icons?: IconRegistry;
		onpick: (folderId: string | null) => void;
	} = $props();

	// The choice starts at the current place and follows it when it changes.
	let chosen = $derived<string | null>(current);

	const uid = $props.id();
	const flat = $derived.by(() => {
		const out: { id: string; name: string; depth: number }[] = [];
		const walk = (nodes: TreeNode<FolderLike, never>[]) => {
			for (const n of nodes) {
				out.push({ id: n.folder.id, name: n.folder.name, depth: n.depth });
				walk(n.children);
			}
		};
		walk(buildFolderTree(folders, [] as never[], () => '').roots);
		return out;
	});
</script>

<Dialog bind:dialog {title} closeLabel={labels.close}>
	<DialogBody
		as="form"
		onsubmit={(e: SubmitEvent) => {
			e.preventDefault();
			onpick(chosen);
		}}
		class="sak-pick-folder"
	>
		<ul class="sak-pick-folder-list">
			{#each [{ id: null, name: labels.root, depth: 0 }, ...flat] as f (f.id ?? '')}
				{@const off = disabled(f.id) && f.id !== current}
				<li>
					<label
						class={['sak-pick-folder-row', off && 'sak-pick-folder-off']}
						style:padding-inline-start="{f.depth * 14 + 8}px"
					>
						<input
							type="radio"
							name="{uid}-folder"
							value={f.id ?? ''}
							disabled={off}
							checked={chosen === f.id}
							onchange={() => (chosen = f.id)}
						/>
						<Icon name={f.id === null ? 'layers' : 'folder'} registry={icons} size={16} />
						<span>{f.name}</span>
					</label>
				</li>
			{/each}
		</ul>
		{#if error}<p class="sak-pick-folder-error" role="alert">{error}</p>{/if}
		<div class="sak-pick-folder-foot">
			<Button variant="secondary" onclick={() => dialog?.close()}>{labels.cancel}</Button>
			<Button type="submit" variant="primary" loading={busy} disabled={chosen === current}>
				{labels.move}
			</Button>
		</div>
	</DialogBody>
</Dialog>

<style>
	:global(.sak-pick-folder) {
		display: grid;
		gap: 0.75rem;
	}

	.sak-pick-folder-list {
		display: grid;
		gap: 1px;
		max-height: 20rem;
		margin: 0;
		padding: 0.25rem;
		overflow: auto;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-sm, 0.5rem);
		list-style: none;
	}

	.sak-pick-folder-row {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		padding-block: 0.25rem;
		padding-inline-end: 0.5rem;
		border-radius: 0.25rem;
		font-size: var(--sak-font-size-md, 0.875rem);
		line-height: 1.25rem;
		cursor: pointer;
	}

	.sak-pick-folder-row:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-pick-folder-row :global(svg),
	.sak-pick-folder-row input {
		flex: none;
	}

	.sak-pick-folder-row span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sak-pick-folder-off {
		color: var(--sak-text-muted, #475569);
		opacity: 0.6;
		cursor: not-allowed;
	}

	.sak-pick-folder-off:hover {
		background: none;
	}

	.sak-pick-folder-error {
		margin: 0;
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-invalid-text, #b91c1c);
	}

	.sak-pick-folder-foot {
		display: flex;
		justify-content: flex-end;
		gap: var(--sak-gap, 0.5rem);
	}

	@media (pointer: coarse) {
		.sak-pick-folder-row {
			min-height: min(2.25rem, var(--sak-touch-size, 44px));
		}
	}
</style>
