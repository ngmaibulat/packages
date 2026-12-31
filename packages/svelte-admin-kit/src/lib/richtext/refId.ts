/**
 * The id that a reference in the text points to. The app writes it at the first reference; a
 * table or a picture that nobody refers to has none.
 */
export const REF_ID = /^[A-Za-z0-9_-]{1,40}$/;

export const refId = {
	default: null as string | null,
	parseHTML: (element: HTMLElement): string | null => {
		const holder = element.hasAttribute('data-ref-id')
			? element
			: element.tagName === 'FIGURE'
				? element.querySelector('[data-ref-id]')
				: null;
		const id = holder?.getAttribute('data-ref-id') ?? '';
		return REF_ID.test(id) ? id : null;
	},
	renderHTML: (attributes: Record<string, unknown>): Record<string, string> =>
		typeof attributes.refId === 'string' && REF_ID.test(attributes.refId)
			? { 'data-ref-id': attributes.refId }
			: {}
};
