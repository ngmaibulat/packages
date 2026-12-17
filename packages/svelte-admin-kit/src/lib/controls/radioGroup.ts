import { getContext, setContext } from 'svelte';

// What a RadioGroup hands to the Radios rendered inside it. Getters rather than
// values, so a Radio reads the group's CURRENT selection and name instead of
// whatever they were when it mounted.
export type RadioGroupContext = {
	readonly name: string;
	readonly value: unknown;
	readonly disabled: boolean;
	readonly required: boolean;
	readonly invalid: boolean;
	select(value: unknown): void;
};

const KEY = Symbol('sak-radio-group');

export function setRadioGroup(context: RadioGroupContext): void {
	setContext(KEY, context);
}

export function getRadioGroup(): RadioGroupContext | undefined {
	return getContext<RadioGroupContext | undefined>(KEY);
}
