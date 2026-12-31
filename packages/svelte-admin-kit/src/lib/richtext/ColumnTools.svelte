<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import Icon from '../icon/Icon.svelte';
	import Button from '../controls/Button.svelte';
	import {
		COLUMN_LAYOUT_NAMES,
		removeColumns,
		setColumnLayout,
		type ColumnLayout
	} from './columns.js';
	import { richtextIcons } from './icons.js';
	import type { RichtextLabels } from './labels.js';
	import type { DisabledTools } from './tableActions.js';

	// The tools of the columns around the cursor, inside the line below the toolbar. Internal.

	let {
		editor,
		layout,
		L,
		disabled
	}: { editor: Editor; layout: ColumnLayout; L: RichtextLabels; disabled: DisabledTools } =
		$props();

	const LAYOUTS = {
		two: 'columnsTwo',
		three: 'columnsThree',
		'narrow-left': 'columnsNarrowLeft',
		'narrow-right': 'columnsNarrowRight'
	} as const;
</script>

<span class="rt-table-name">{L.columns}</span>
<span class="rt-image-buttons" role="group" aria-label={L.columns}>
	{#each COLUMN_LAYOUT_NAMES as name (name)}
		<Button
			variant="ghost"
			size="sm"
			shape="square"
			class={name === layout ? 'rt-tb-active' : ''}
			disabledReason={disabled.columns}
			title={L[LAYOUTS[name]]}
			ariaLabel={L[LAYOUTS[name]]}
			ariaPressed={name === layout}
			onclick={() => setColumnLayout(editor, name)}
		>
			<Icon name={LAYOUTS[name]} registry={richtextIcons} />
		</Button>
	{/each}
</span>
<span class="rt-tb-sep"></span>
<Button
	variant="ghost"
	size="sm"
	disabledReason={disabled.columns}
	onclick={() => removeColumns(editor)}
>
	{L.columnsRemove}
</Button>
{#if disabled.columns}<span class="rt-line-note">{disabled.columns}</span>{/if}
