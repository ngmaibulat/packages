<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import Icon from '../icon/Icon.svelte';
	import Button from '../controls/Button.svelte';
	import Menu from '../overlay/Menu.svelte';
	import { richtextIcons } from './icons.js';
	import type { RichtextLabels } from './labels.js';
	import { addProperty, propertyNames } from './properties.js';
	import { TABLE_TOOLS, type DisabledTools } from './tableActions.js';

	// The tools of the properties around the cursor, inside the line below the toolbar. Internal.

	let {
		editor,
		table,
		names,
		note,
		L,
		disabled
	}: {
		editor: Editor;
		table: Node;
		/** Names that the app proposes. */
		names: readonly string[];
		note?: Snippet;
		L: RichtextLabels;
		disabled: DisabledTools;
	} = $props();

	const same = (name: string) => name.trim().toLowerCase();
	const proposed = $derived.by(() => {
		const used = new Set(propertyNames(table).map(same));
		return names.filter((name) => name.trim() && !used.has(same(name)));
	});
	// The keys have a mark, so that no name can be taken for "New name".
	const items = $derived([
		...proposed.map((name) => ({ key: `=${name}`, label: name })),
		{ key: 'new', label: L.propertyNew, separator: true }
	]);
</script>

{#snippet plus()}
	<Icon name="rowBelow" registry={richtextIcons} />
	{L.propertyAdd}
{/snippet}

<span class="rt-table-name">{L.properties}</span>
{#if proposed.length}
	<Menu
		label={L.propertyAdd}
		trigger={plus}
		{items}
		variant="ghost"
		size="sm"
		disabledReason={disabled.properties}
		onselect={(key) => addProperty(editor, key === 'new' ? '' : key.slice(1))}
	/>
{:else}
	<Button
		variant="ghost"
		size="sm"
		disabledReason={disabled.properties}
		onclick={() => addProperty(editor)}
	>
		{@render plus()}
	</Button>
{/if}
{#each [['rowDelete', L.propertyDelete], ['tableDelete', L.propertiesDelete]] as const as [action, label] (action)}
	<Button
		variant="ghost"
		size="sm"
		shape="square"
		class="rt-tb-danger"
		disabledReason={disabled.properties}
		disabled={action === 'rowDelete' && table.childCount < 2}
		title={label}
		ariaLabel={label}
		onclick={() => TABLE_TOOLS[action].command(editor, false)}
	>
		<Icon name={TABLE_TOOLS[action].icon} registry={richtextIcons} />
	</Button>
{/each}
{@render note?.()}
{#if disabled.properties}<span class="rt-line-note">{disabled.properties}</span>{/if}
