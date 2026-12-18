import type { ObjectDirective } from "vue";
import type { HighlightPart } from "../../../utils/url";

/**
 * `v-highlight="parts"`: the element's whole content, the parts' text with
 * the matches in `<mark>`. Thousands of saved rows carry three labels each,
 * so the DOM is built here rather than by a template `v-for`, whose fragment
 * anchors added six empty text nodes per label: a label without a match is
 * one text node. The element must have no other children. `buildTabRows`
 * keeps a parts array while its text and marks hold, so an unchanged label
 * is not rebuilt.
 */
function render(el: HTMLElement, parts: readonly HighlightPart[]): void {
	if (parts.length <= 1 && !parts[0]?.match) {
		el.textContent = parts[0]?.text ?? "";
		return;
	}
	el.replaceChildren(
		...parts.map((part) => {
			if (!part.match) return part.text;
			const mark = document.createElement("mark");
			mark.textContent = part.text;
			return mark;
		}),
	);
}

export const vHighlight: ObjectDirective<
	HTMLElement,
	readonly HighlightPart[]
> = {
	beforeMount(el, { value }) {
		render(el, value);
	},
	beforeUpdate(el, { value, oldValue }) {
		if (value !== oldValue) render(el, value);
	},
};
