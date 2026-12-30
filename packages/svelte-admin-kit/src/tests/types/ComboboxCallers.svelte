<script lang="ts">
	import { Combobox, type ComboboxItem } from '../../lib/controls';

	// Compiled only: a caller names no types, and `multiple` alone decides them.
	const items: ComboboxItem[] = [];
	const texts = { searchLabel: '', emptyLabel: '' };
	const remote = { ...texts, search: async () => items, loadingLabel: '', errorLabel: '' };
	let one = $state('');
	let many = $state<string[]>([]);
	let last = $state('');
</script>

<Combobox
	{items}
	{...texts}
	value={one}
	onchange={(id, item) => (last = id.trim() + item?.label)}
/>
<Combobox
	{items}
	searchLabel=""
	emptyLabel=""
	bind:value={one}
	onchange={(id) => (last = id.trim())}
/>
<Combobox {...remote} value={one} onchange={(id) => (last = id.trim())} />
<Combobox
	search={async () => items}
	searchLabel=""
	emptyLabel=""
	loadingLabel=""
	errorLabel=""
	value={one}
	data-x="1"
	onchange={(id) => (last = id.trim())}
/>
<Combobox
	multiple
	{items}
	{...texts}
	bind:value={many}
	removeLabel={(label) => label.trim()}
	onchange={(ids, chosen) => (last = ids.join() + chosen[0]?.label)}
/>
{last}
