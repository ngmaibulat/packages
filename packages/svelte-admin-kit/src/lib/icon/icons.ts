// Icon registry: a plain name -> raw inner-<svg> markup map. Icon.svelte
// injects the matched entry via {@html}, so entries must be static,
// developer-authored markup — never derived from user input.
export type IconRegistry = Record<string, string>;

// A small, deliberately generic set of UI-chrome icons — actions/affordances
// any admin UI is likely to need (menu toggle, dismiss, search, sort/scroll
// arrows, inline-help, delete, "press Enter" hint), not domain-specific
// concepts. Consumers extend this with their own app-specific icons by
// spreading it into a larger registry and passing that via the `registry`
// prop: `{ ...defaultIcons, sql: '...', sources: '...' }`.
//
// `satisfies` rather than a `: IconRegistry` annotation, deliberately: the
// annotation would widen the keys to `string`, so a consumer spreading this
// into its own registry could not derive a literal-union `IconName` from the
// result and would lose compile-time checking of every icon name it passes.
export const defaultIcons = {
	menu: `<path d="M3 6h18M3 12h18M3 18h18" />`,
	close: `<path d="M18 6 6 18M6 6l12 12" />`,
	search: `<circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />`,
	arrowUp: `<path d="M12 19V5M5 12l7-7 7 7" />`,
	arrowDown: `<path d="M12 5v14M19 12l-7 7-7-7" />`,
	chevronDown: `<path d="m6 9 6 6 6-6" />`,
	chevronRight: `<path d="m9 6 6 6-6 6" />`,
	folder: `<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" />`,
	folderOpen: `<path d="M3 18.5V6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h7.5A1.5 1.5 0 0 1 20 9v1.5" /><path d="M3 18.5 5.6 11.6a1.5 1.5 0 0 1 1.4-1h13.4a1 1 0 0 1 .95 1.3l-2.2 6.6a1.5 1.5 0 0 1-1.4 1H4.5A1.5 1.5 0 0 1 3 18.5z" />`,
	layers: `<path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" />`,
	more: `<circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" />`,
	file: `<path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" />`,
	copy: `<rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />`,
	cornerDownLeft: `<polyline points="9 10 4 15 9 20" /><path d="M20 4v7a4 4 0 0 1-4 4H4" />`,
	info: `<circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" />`,
	eye: `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />`,
	eyeOff: `<path d="M9.88 5.09A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.16 3.19M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20" />`,
	check: `<path d="M20 6 9 17l-5-5" />`,
	filter: `<path d="M4 6h16M7 12h10M10 18h4" />`,
	sidePanel: `<rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />`,
	lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
	alertCircle: `<circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" />`,
	trash: `<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6h16Z" />`
} satisfies IconRegistry;
