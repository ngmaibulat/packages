<script lang="ts">
	import RichTextEditor from '../lib/richtext/RichTextEditor.svelte';

	// A parent that takes the editor away, like a form that closes.
	let open = $state(true);

	export function close(): void {
		open = false;
	}
</script>

{#if open}
	<RichTextEditor value="" onChange={() => {}} />
{/if}
