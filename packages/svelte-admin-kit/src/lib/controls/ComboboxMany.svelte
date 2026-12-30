<script lang="ts">
	import { flushSync, tick } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import { floating } from '../overlay/floating';
	import { serverSearch } from '../overlay/serverSearch.svelte';
	import { buildRows, moveRow, startRow, type ComboboxItem } from './combobox';
	import type { ComboboxManyProps } from './comboboxTypes';
	import Button from './Button.svelte';
	import Field from './Field.svelte';
	import './inputSurface.css';
	import '../styles/touch.css';
	import './combobox.css';

	// Combobox for SEVERAL items: what is chosen stands as chips in the field, and the search box
	// after them. The list stays open while choosing, and a chosen row keeps its place.
	//
	// One stop for Tab, the search box. From there Backspace or the left arrow goes to the chips.

	let {
		value = $bindable([]),
		items,
		search,
		filter,
		selectedItems = [],
		max = Infinity,
		maxNote,
		cap = 100,
		moreResults,
		option,
		searchLabel,
		emptyLabel,
		loadingLabel,
		errorLabel,
		removeLabel,
		label,
		help,
		error,
		placeholder,
		required = false,
		disabled = false,
		id,
		name,
		size = 'md',
		class: className = '',
		fieldClass = '',
		onchange,
		'aria-label': ariaLabel,
		retryLabel,
		...rest
	}: Omit<ComboboxManyProps, 'multiple'> & {
		retryLabel?: string;
		[key: string]: unknown;
	} = $props();

	const uid = $props.id();
	const listId = `${uid}-list`;
	const optionId = (index: number) => `${uid}-option-${index}`;

	let boxEl = $state<HTMLElement>();
	let panelEl = $state<HTMLElement>();
	let inputEl = $state<HTMLInputElement>();
	let listEl = $state<HTMLElement>();
	let open = $state(false);
	let query = $state('');
	/** Names of what was chosen here: the results it came from are gone by then. */
	let picked = $state.raw<Record<string, ComboboxItem>>({});
	/** The browser's own words for an empty required field. */
	let missing = $state('');

	const remote = serverSearch(() => ({ search, active: open, query }));
	const status = $derived(search ? remote.status : 'ready');
	const full = $derived(value.length >= max);

	const list = $derived(
		items
			? buildRows(items, query, { filter, cap })
			: buildRows(remote.found, query, { filter: () => true, cap })
	);
	const rows = $derived(list.rows);
	const note = $derived(
		status === 'failed'
			? errorLabel
			: rows.length === 0
				? status === 'loading'
					? loadingLabel
					: emptyLabel
				: list.hidden > 0
					? moreResults?.(list.hidden)
					: undefined
	);
	const chips = $derived(
		value.map((chosen): ComboboxItem & { locked?: boolean } => {
			const named = selectedItems.find((item) => item.id === chosen);
			const known = (items ?? remote.found).find((item) => item.id === chosen) ?? picked[chosen];
			return {
				id: chosen,
				label: known?.label ?? named?.label ?? chosen,
				locked: named?.locked
			};
		})
	);

	// New rows put the highlight back; choosing one leaves it where it is.
	let active = $derived(startRow(rows, query, ''));
	const nameOf = $derived(label ?? ariaLabel);

	$effect(() => {
		if (!panelEl) return;
		// A chip more can make the field a line higher.
		void value.length;
		return floating(panelEl, () => ({
			anchor: boxEl,
			minWidth: 256,
			maxHeight: 320,
			onclose: close
		}));
	});

	function show() {
		if (!disabled && !full) open = true;
	}
	function close() {
		open = false;
		query = '';
	}

	function change(next: string[], names = picked) {
		missing = '';
		picked = names;
		value = next;
		onchange?.(
			next,
			next.map((one) => names[one] ?? chips.find((c) => c.id === one) ?? { id: one, label: one })
		);
	}

	function toggle(item: ComboboxItem) {
		if (item.disabled || chips.find((chip) => chip.id === item.id)?.locked) return;
		if (value.includes(item.id)) return change(value.filter((one) => one !== item.id));
		change([...value, item.id], { ...picked, [item.id]: item });
		if (value.length >= max) close();
		// The next letter starts a new search; until then the list stays as it is.
		else inputEl?.select();
	}

	const crosses = () => [...(boxEl?.querySelectorAll<HTMLButtonElement>('button') ?? [])];

	async function remove(chosen: string) {
		const at = crosses().findIndex((button) => button.dataset.id === chosen);
		change(value.filter((one) => one !== chosen));
		await tick();
		const left = crosses();
		(left[Math.min(at, left.length - 1)] ?? inputEl)?.focus();
	}

	function onChipKeydown(event: KeyboardEvent, chosen: string) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const all = crosses();
		const at = all.indexOf(event.currentTarget as HTMLButtonElement);
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			const back = (event.key === 'ArrowLeft') !== (getComputedStyle(all[at]).direction === 'rtl');
			if (back) all[Math.max(0, at - 1)].focus();
			else (all[at + 1] ?? inputEl)?.focus();
		} else if (event.key === 'Backspace' || event.key === 'Delete') {
			event.preventDefault();
			void remove(chosen);
		} else if (event.key.length === 1 && event.key !== ' ') {
			// The letter itself then lands in the search box.
			inputEl?.focus();
		}
	}

	function onkeydown(event: KeyboardEvent) {
		// While an input method is composing, the keys are its own.
		if (event.isComposing) return;
		if (event.key === 'Tab') {
			// At once: a list that scrolls is itself a stop for Tab in some browsers.
			flushSync(close);
			return;
		}
		const last = crosses().at(-1);
		const atStart = inputEl?.selectionStart === 0 && inputEl.selectionEnd === 0;
		if (last && atStart && (event.key === 'ArrowLeft' || (event.key === 'Backspace' && !query))) {
			event.preventDefault();
			last.focus();
			return;
		}
		if (event.key === 'Enter') {
			// Never submits the form around it. While a search runs the rows still answer the
			// previous text, so Enter waits.
			event.preventDefault();
			if (!open) show();
			else if (status === 'failed') remote.retry();
			else if (status === 'ready' && rows[active]) toggle(rows[active].item);
			return;
		}
		if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
			event.preventDefault();
			show();
			return;
		}
		const to = open ? moveRow(event.key, event.ctrlKey, active, rows.length) : null;
		if (to === null) return;
		event.preventDefault();
		active = to;
		void tick().then(() =>
			listEl
				?.querySelector(`#${CSS.escape(optionId(active))}`)
				?.scrollIntoView?.({ block: 'nearest' })
		);
	}

	function onfocusout(event: FocusEvent) {
		const next = event.relatedTarget as Node | null;
		if (next && !boxEl?.contains(next) && !panelEl?.contains(next)) close();
	}

	function oninvalid(event: Event) {
		event.preventDefault();
		const input = event.currentTarget as HTMLInputElement;
		missing = input.validationMessage;
		const first = [...(input.form?.elements ?? [])].find(
			(el) => !(el instanceof HTMLFieldSetElement) && el.matches(':invalid')
		);
		if (!first || first === input) inputEl?.focus();
	}
</script>

<Field
	{label}
	{help}
	error={error || (value.length ? '' : missing)}
	{required}
	{id}
	class={fieldClass}
>
	{#snippet children({ id: controlId, describedBy, invalid })}
		<div class="sak-combo" {onfocusout}>
			{#if required}
				<input
					class="sak-combo-native"
					type="text"
					tabindex="-1"
					aria-hidden="true"
					autocomplete="off"
					value={value.length ? '1' : ''}
					required
					{disabled}
					{oninvalid}
					onfocus={() => inputEl?.focus()}
				/>
			{/if}
			{#if name}
				{#each value as chosen (chosen)}
					<input type="hidden" {name} value={chosen} {disabled} />
				{/each}
			{/if}
			<!-- A press on the empty part of the field is a press on its search box. -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div
				bind:this={boxEl}
				class={[
					'sak-input sak-multi',
					size === 'sm' && 'sak-input-sm',
					disabled && 'sak-multi-off',
					className
				]}
				aria-invalid={invalid ? 'true' : undefined}
				onclick={(event) => {
					if ((event.target as Element).closest('button')) return;
					inputEl?.focus();
					show();
				}}
			>
				{#each chips as chip (chip.id)}
					<span class="sak-multi-chip">
						{chip.label}
						{#if chip.locked}
							<Icon name="lock" size="0.75rem" />
						{:else}
							<button
								type="button"
								tabindex="-1"
								data-id={chip.id}
								aria-label={removeLabel(chip.label)}
								{disabled}
								onclick={() => remove(chip.id)}
								onkeydown={(event) => onChipKeydown(event, chip.id)}
							>
								<Icon name="close" size="0.75rem" />
							</button>
						{/if}
					</span>
				{/each}
				<input
					{...rest}
					bind:this={inputEl}
					bind:value={query}
					id={controlId}
					type="text"
					class="sak-multi-input"
					role="combobox"
					autocomplete="off"
					spellcheck="false"
					placeholder={value.length ? undefined : (placeholder ?? searchLabel)}
					aria-label={nameOf ? `${nameOf}: ${searchLabel}` : searchLabel}
					aria-expanded={open}
					aria-autocomplete="list"
					aria-controls={open ? listId : undefined}
					aria-activedescendant={open && rows[active] ? optionId(active) : undefined}
					aria-describedby={[describedBy, full && maxNote && `${uid}-max`]
						.filter(Boolean)
						.join(' ') || undefined}
					readonly={full}
					{disabled}
					oninput={show}
					{onkeydown}
				/>
			</div>
			{#if full && maxNote}<p class="sak-multi-note" id="{uid}-max">{maxNote}</p>{/if}

			{#if open}
				<div bind:this={panelEl} class="sak-float sak-combo-panel">
					<ul
						bind:this={listEl}
						id={listId}
						role="listbox"
						aria-multiselectable="true"
						class={['sak-combo-list', status === 'loading' && 'sak-combo-stale']}
						aria-label={nameOf ?? searchLabel}
						aria-busy={status === 'loading' ? 'true' : undefined}
					>
						{#each rows as row, index (row.item.id)}
							<!-- Mouse only: the keyboard works from the search box. -->
							<!-- svelte-ignore a11y_click_events_have_key_events -->
							<li
								id={optionId(index)}
								role="option"
								aria-selected={value.includes(row.item.id)}
								aria-disabled={row.item.disabled ? 'true' : undefined}
								class={[
									'sak-combo-option',
									index === active && 'sak-combo-active',
									row.item.disabled && 'sak-combo-disabled'
								]}
								onmousedown={(event) => event.preventDefault()}
								onmousemove={() => (active = index)}
								onclick={() => toggle(row.item)}
							>
								<span class="sak-combo-body">
									{#if option}{@render option(row.item)}{:else}
										<span class="sak-combo-label">{row.item.label}</span>
										{#if row.item.badge}<span class="sak-combo-badge">{row.item.badge}</span>{/if}
										{#if row.item.sublabel}
											<span class="sak-combo-sub">{row.item.sublabel}</span>
										{/if}
									{/if}
								</span>
								{#if value.includes(row.item.id)}<Icon name="check" size="1rem" />{/if}
							</li>
						{/each}
					</ul>
					<div class="sak-combo-foot">
						<!-- Always in the page: a live region is read when its text changes. -->
						<p class="sak-combo-note" role="status">{note ?? ''}</p>
						{#if status === 'failed' && retryLabel}
							<Button
								variant="link"
								size="sm"
								tabindex={-1}
								onmousedown={(event: MouseEvent) => event.preventDefault()}
								onclick={remote.retry}
							>
								{retryLabel}
							</Button>
						{/if}
					</div>
				</div>
			{/if}
		</div>
	{/snippet}
</Field>
