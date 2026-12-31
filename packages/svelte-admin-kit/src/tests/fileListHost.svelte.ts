/** Props that a test can change after mounting. */
export function fileListHost(first: Record<string, unknown>) {
	const props = $state(first);
	return { props };
}
