/** One colour of a fixed set. The colours are any CSS value, so `var(--mine)` follows the theme. */
export interface ColorOption {
	value: string;
	/** Its name: colour alone tells nothing. */
	label: string;
	background: string;
	foreground: string;
}
