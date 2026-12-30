<script module lang="ts">
	export type Person = {
		id: string;
		name: string;
		/** Any CSS colour. White letters must be readable on it when `filled`. */
		color?: string;
		/** Drawn as a full disc instead of a ring: the people who do more than look. */
		filled?: boolean;
		/** What is said about the person, name included. Default: the name. */
		title?: string;
		/** A short sign at the corner, such as a place in a queue. Say it in `title` too. */
		mark?: string;
	};

	/** The first letters of the first two words. */
	export function initials(name: string): string {
		return name
			.split(/[\s@.]+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((word) => [...word][0].toLocaleUpperCase())
			.join('');
	}
</script>

<script lang="ts">
	// Who is here, as a row of initials.

	let {
		people,
		label,
		max = 6,
		class: className = ''
	}: {
		people: readonly Person[];
		/** Names the list. */
		label: string;
		/** More people than this become "+3", with their names in its title. */
		max?: number;
		class?: string;
	} = $props();

	const said = (person: Person) => person.title ?? person.name;
	const rest = $derived(people.slice(max).map(said).join(', '));
</script>

<ul class={['sak-people', className]} aria-label={label}>
	{#each people.slice(0, max) as person (person.id)}
		<li class={{ filled: person.filled }} style:--color={person.color} title={said(person)}>
			<span aria-hidden="true">{initials(person.name)}</span>
			<span class="hidden-text">{said(person)}</span>
			{#if person.mark}<span class="mark" aria-hidden="true">{person.mark}</span>{/if}
		</li>
	{/each}
	{#if people.length > max}
		<li class="more" title={rest}>
			<span aria-hidden="true">+{people.length - max}</span>
			<span class="hidden-text">{rest}</span>
		</li>
	{/if}
</ul>

<style>
	.sak-people {
		display: flex;
		gap: var(--sak-gap, 0.5rem);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		position: relative;
		display: grid;
		flex: none;
		place-items: center;
		width: 1.875rem;
		height: 1.875rem;
		border: 2px solid var(--color, var(--sak-border-strong, #cbd5e1));
		border-radius: 50%;
		background: var(--sak-surface, #ffffff);
		color: var(--sak-foreground, #020617);
		font-size: var(--sak-font-size-2xs, 0.6875rem);
		font-weight: 600;
	}

	.filled {
		background: var(--color, var(--sak-neutral-bg, #0f172a));
		color: #ffffff;
	}

	.more {
		border-color: transparent;
		background: transparent;
		color: var(--sak-text-muted, #475569);
	}

	.mark {
		position: absolute;
		top: -0.4375rem;
		inset-inline-end: -0.4375rem;
		display: grid;
		place-items: center;
		min-width: 1.125rem;
		height: 1.125rem;
		padding: 0 0.1875rem;
		border: 1px solid currentColor;
		border-radius: var(--sak-radius-pill, 9999px);
		background: var(--sak-alert-warning-bg, #fffbeb);
		color: var(--sak-alert-warning-text, #92400e);
	}

	.hidden-text {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
