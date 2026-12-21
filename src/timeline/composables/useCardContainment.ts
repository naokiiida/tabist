import {
	type ComputedRef,
	computed,
	type MaybeRefOrGetter,
	onScopeDispose,
	type Ref,
	shallowRef,
	toValue,
	watch,
} from "vue";
import {
	cancelListRelayout,
	requestListRelayout,
} from "../../composables/useListRelayout";
import { useWithinViewport } from "../../composables/useNearViewport";

/**
 * How far from the screen a lifted card stays lifted: the 50% margin
 * Chromium itself uses to decide what `content-visibility: auto` skips, so
 * a card drops back to `auto` only where it would be skipped anyway.
 */
export const NEAR_SCREEN_MARGIN = "50% 0px";

export interface CardContainmentOptions {
	/** The card, observed against the viewport */
	cardEl: Readonly<Ref<HTMLElement | null>>;
	/** Whether the card's list has come near the viewport (so may have been rendered) */
	nearViewport: Readonly<Ref<boolean>>;
	/** Rows the card shows */
	shownRowCount: Readonly<Ref<number>>;
	isExpanded: MaybeRefOrGetter<boolean>;
}

export interface CardContainment {
	/** The card's predicted height, for `contain-intrinsic-block-size` */
	cardHeight: ComputedRef<string>;
	/** True for a couple of frames while the card is rendered to catch up its height */
	relayoutList: Readonly<Ref<boolean>>;
	/**
	 * True once something reached past the card (see `lift`) and until it
	 * moves `NEAR_SCREEN_MARGIN` away from the screen: render it whole
	 * (`content-visibility: visible`)
	 */
	lifted: ComputedRef<boolean>;
	/**
	 * Lifts the card while it is near the screen: the pointer reached a part
	 * whose tooltips can leave it, a press or focus landed in it, or a drag
	 * entered it
	 */
	lift: () => void;
}

/**
 * Sizing for a card that skips style, layout and paint off-screen
 * (`content-visibility: auto`).
 *
 * The header and every row have fixed heights, so the card's height is
 * known without laying it out (its bottom padding comes on top of the
 * content size): the page, scrollbar and scrobbler stay exact. A card that
 * has been rendered keeps its last rendered height while off-screen, even
 * after its rows change, and ignores the estimate; cards that came near the
 * screen are rendered once more in idle time when their row count changes.
 *
 * Containment clips the card's tooltips, menus, focus rings and drop
 * markers, so interacting with a card lifts it, and a lifted card stays so
 * until it is off-screen. It must not drop back to `auto` on screen:
 * Chromium skips a newly `auto` element's contents until its next rendering
 * update finds it on screen, so a press hit-tested in between (input queued
 * behind a long task is dispatched before that update) would land on the
 * card itself and the row under the pointer would lose its click.
 */
export function useCardContainment(
	options: CardContainmentOptions,
): CardContainment {
	const { cardEl, nearViewport, shownRowCount, isExpanded } = options;

	// In CSS units, so it follows the density (`--row-h`) without a re-render
	const cardHeight = computed(() =>
		toValue(isExpanded)
			? `calc(var(--card-header-h) + ${shownRowCount.value} * var(--row-h))`
			: "var(--card-header-h)",
	);

	const nearScreen = useWithinViewport(cardEl, NEAR_SCREEN_MARGIN);
	const touched = shallowRef(false);
	// Only cards that were lifted re-render as they cross the margin
	const lifted = computed(() => touched.value && nearScreen.value);
	watch(nearScreen, (near) => {
		if (!near) touched.value = false;
	});
	function lift() {
		touched.value = true;
	}

	const relayoutList = shallowRef(false);
	watch(shownRowCount, () => {
		if (nearViewport.value) requestListRelayout(relayoutList);
	});
	// A relayout pass renders the card whole anyway: on screen, keep it so,
	// including when the card scrolls near the screen mid-pass
	watch([relayoutList, nearScreen], ([on, near]) => {
		if (on && near) lift();
	});
	onScopeDispose(() => cancelListRelayout(relayoutList));

	return { cardHeight, relayoutList, lifted, lift };
}
