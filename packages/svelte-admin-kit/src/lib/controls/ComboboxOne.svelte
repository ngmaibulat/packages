<script lang="ts">
	import { flushSync, tick } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import { floating, type CloseReason } from '../overlay/floating';
	import {
		buildRows,
		moveRow,
		startRow,
		withSelected,
		type ComboboxItem,
		type ComboboxRow
	} from './combobox';
	import type { ComboboxOneProps } from './comboboxTypes';
	import Field from './Field.svelte';
	import './inputSurface.css';
	import '../styles/touch.css';
	import './combobox.css';

	// Combobox for ONE item: a button that
	// states the value, and a panel with a search box over the matches.
	//
	// The search box keeps the focus the whole time the panel is open; the
	// highlighted row is told to a screen reader by `aria-activedescendant`.

	let {
		value = $bindable(''),
		items,
		search,
		filter,
		selectedLabel,
		noneLabel,
		cap = 100,
		moreResults,
		option,
		selectedOption,
		searchLabel,
		emptyLabel,
		loadingLabel,
		errorLabel,
		label,
		help,
		error,
		placeholder,
		required = false,
		disabled = false,
		id,
		name,
		size = 'md',
		variant = 'field',
		class: className = '',
		fieldClass = '',
		onchange,
		'aria-label': ariaLabel,
		...rest
	}: Omit<ComboboxOneProps, 'multiple'> & { [key: string]: unknown } = $props();

	const uid = $props.id();
	const listId = `${uid}-list`;
	const optionId = (index: number) => `${uid}-option-${index}`;

	let rootEl = $state<HTMLElement>();
	let triggerEl = $state<HTMLButtonElement>();
	let panelEl = $state<HTMLElement>();
	let inputEl = $state<HTMLInputElement>();
	let listEl = $state<HTMLElement>();

	let open = $state(false);
	let query = $state('');
	let found = $state.raw<readonly ComboboxItem[]>([]);
	let status = $state<'ready' | 'loading' | 'failed'>('ready');
	/** What was chosen here, for its label: search results are gone by then. */
	let picked = $state.raw<ComboboxItem | null>(null);
	/** The browser's own words for an empty required field. */
	let missing = $state('');

	const current = $derived(value ?? '');
	const known = $derived(selectedLabel ?? undefined);
	const chosen = $derived.by((): ComboboxItem | null => {
		if (!current) return null;
		const listed = (items ?? found).find((item) => item.id === current);
		if (listed) return listed;
		if (picked?.id === current) return picked;
		return { id: current, label: known || current };
	});

	const list = $derived(
		items
			? buildRows(withSelected(items, current, known), query, { filter, cap, noneLabel })
			: // The answer is already filtered, by whoever found it.
				buildRows(status === 'failed' ? [] : found, query, { filter: () => true, cap, noneLabel })
	);
	const rows = $derived(list.rows);
	const matches = $derived(rows.filter((row) => !row.none).length);
	const note = $derived(
		status === 'failed'
			? errorLabel
			: matches === 0
				? status === 'loading'
					? loadingLabel
					: emptyLabel
				: list.hidden > 0
					? moreResults?.(list.hidden)
					: undefined
	);

	// Typing, new rows and opening all put the highlight back where it belongs;
	// the arrow keys and the mouse move it from there.
	let active = $derived(startRow(rows, query, current));

	const text = $derived(chosen?.label ?? noneLabel ?? placeholder ?? '');
	const isPlaceholder = $derived(!chosen && noneLabel === undefined);

	const nameOf = $derived(label ?? ariaLabel);

	async function show(seed = '') {
		if (disabled || open) return;
		query = seed;
		status = search ? 'loading' : 'ready';
		found = [];
		open = true;
		await tick();
		inputEl?.focus();
		scrollToActive();
	}

	function close(refocus: boolean) {
		open = false;
		query = '';
		if (refocus) triggerEl?.focus({ preventScroll: true });
	}

	$effect(() => {
		if (!panelEl) return;
		return floating(panelEl, () => ({
			anchor: triggerEl,
			minWidth: 256,
			maxHeight: 320,
			onclose: (reason: CloseReason) => close(reason === 'escape')
		}));
	});

	// One search at a time: the cleanup stops the timer or the request, and an
	// answer that arrives anyway is dropped.
	let opening = true;
	$effect(() => {
		if (!open || !search) {
			opening = true;
			return;
		}
		const find = search;
		const wanted = query;
		const controller = new AbortController();
		status = 'loading';
		const run = async () => {
			try {
				const answer = await find(wanted, controller.signal);
				if (controller.signal.aborted) return;
				found = answer;
				status = 'ready';
			} catch {
				if (!controller.signal.aborted) status = 'failed';
			}
		};
		const timer = setTimeout(() => void run(), opening ? 0 : 200);
		opening = false;
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	// A caller that saves at once disables the field meanwhile, and a disabled
	// button loses the focus. It gets it back when the save is over.
	let refocusPending = $state(false);
	$effect(() => {
		if (disabled || !refocusPending) return;
		refocusPending = false;
		const focused = document.activeElement;
		if (!focused || focused === document.body) triggerEl?.focus();
	});

	async function choose(row: ComboboxRow) {
		if (row.item.disabled) return;
		close(true);
		missing = '';
		if (row.item.id === current) return;
		picked = row.none ? null : row.item;
		value = row.item.id;
		await tick();
		refocusPending = true;
		onchange?.(row.item.id, picked);
		await tick();
		if (!disabled) refocusPending = false;
	}

	function scrollToActive() {
		listEl?.querySelector(`#${CSS.escape(optionId(active))}`)?.scrollIntoView?.({
			block: 'nearest'
		});
	}

	function onTriggerKeydown(event: KeyboardEvent) {
		if (open || disabled) return;
		const types =
			event.key.length === 1 &&
			!event.ctrlKey &&
			!event.metaKey &&
			!event.altKey &&
			event.key !== ' ';
		if (types || ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
			event.preventDefault();
			void show(types ? event.key : '');
		}
	}

	function onSearchKeydown(event: KeyboardEvent) {
		// While an input method is composing, the keys are its own.
		if (event.isComposing) return;
		const to = moveRow(event.key, event.ctrlKey, active, rows.length);
		if (to !== null) {
			event.preventDefault();
			active = to;
			void tick().then(scrollToActive);
		} else if (event.key === 'Enter') {
			// Never submits the form around it. While a search runs the rows still
			// answer the previous query, so Enter waits.
			event.preventDefault();
			if (status !== 'loading' && rows[active]) void choose(rows[active]);
		} else if (event.key === 'Tab') {
			// From the button, the browser moves on to the next field.
			if (event.shiftKey) event.preventDefault();
			// At once: Firefox would still find the search box after the button, go
			// there, and lose the focus with it.
			flushSync(() => close(true));
		}
	}

	// The browser cannot put its message on a hidden input, so its text is shown
	// as the field's error, and the first invalid field of the form gets the focus.
	function oninvalid(event: Event) {
		event.preventDefault();
		const input = event.currentTarget as HTMLInputElement;
		missing = input.validationMessage;
		const first = [...(input.form?.elements ?? [])].find(
			(el) => !(el instanceof HTMLFieldSetElement) && el.matches(':invalid')
		);
		if (!first || first === input) triggerEl?.focus();
	}
</script>

{#snippet content(item: ComboboxItem)}
	<span class="sak-combo-label">{item.label}</span>
	{#if item.badge}<span class="sak-combo-badge">{item.badge}</span>{/if}
	{#if item.sublabel}<span class="sak-combo-sub">{item.sublabel}</span>{/if}
{/snippet}

<Field {label} {help} error={error || (current ? '' : missing)} {required} {id} class={fieldClass}>
	{#snippet children({ id: controlId, describedBy, invalid })}
		<div bind:this={rootEl} class="sak-combo">
			{#if name || required}
				<!-- Not type="hidden": the browser never validates those. -->
				<input
					class="sak-combo-native"
					type="text"
					tabindex="-1"
					aria-hidden="true"
					autocomplete="off"
					{name}
					value={current}
					{required}
					{disabled}
					{oninvalid}
					onfocus={() => triggerEl?.focus()}
				/>
			{/if}
			<!-- `aria-invalid` is what `.sak-input` draws the red border from. A button
			     has no such state for a screen reader, which reads the error through
			     `aria-describedby` instead. -->
			<!-- svelte-ignore a11y_role_supports_aria_props_implicit -->
			<button
				bind:this={triggerEl}
				type="button"
				id={controlId}
				class={[
					'sak-combo-trigger',
					variant === 'field' && 'sak-input sak-input-select',
					variant === 'field' && size === 'sm' && 'sak-input-sm',
					className
				]}
				{disabled}
				aria-label={nameOf ? `${nameOf}: ${text}` : undefined}
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-controls={open ? listId : undefined}
				aria-describedby={describedBy}
				aria-invalid={invalid ? 'true' : undefined}
				{...rest}
				onclick={() => (open ? close(true) : show())}
				onkeydown={onTriggerKeydown}
			>
				<span class={['sak-combo-value', isPlaceholder && 'sak-combo-placeholder']}>
					{#if chosen && selectedOption}{@render selectedOption(chosen)}{:else}{text}{/if}
				</span>
				{#if variant === 'bare'}<Icon name="chevronDown" size="0.75rem" />{/if}
			</button>

			{#if open}
				<div bind:this={panelEl} class="sak-float sak-combo-panel">
					<input
						bind:this={inputEl}
						bind:value={query}
						type="text"
						class="sak-input sak-input-sm sak-combo-search"
						role="combobox"
						autocomplete="off"
						spellcheck="false"
						placeholder={searchLabel}
						aria-label={nameOf ? `${nameOf}: ${searchLabel}` : searchLabel}
						aria-expanded="true"
						aria-autocomplete="list"
						aria-controls={listId}
						aria-activedescendant={rows[active] ? optionId(active) : undefined}
						onkeydown={onSearchKeydown}
					/>
					<ul
						bind:this={listEl}
						id={listId}
						role="listbox"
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
								aria-selected={row.item.id === current}
								aria-disabled={row.item.disabled ? 'true' : undefined}
								class={[
									'sak-combo-option',
									index === active && 'sak-combo-active',
									row.none && 'sak-combo-none',
									row.item.disabled && 'sak-combo-disabled'
								]}
								onmousedown={(event) => event.preventDefault()}
								onmousemove={() => (active = index)}
								onclick={() => choose(row)}
							>
								<span class="sak-combo-body">
									{#if option && !row.none}{@render option(row.item)}{:else}{@render content(
											row.item
										)}{/if}
								</span>
								{#if row.item.id === current}<Icon name="check" size="1rem" />{/if}
							</li>
						{/each}
					</ul>
					<!-- Always in the page: a live region is read when its text changes. -->
					<p class="sak-combo-note" role="status">{note ?? ''}</p>
				</div>
			{/if}
		</div>
	{/snippet}
</Field>
