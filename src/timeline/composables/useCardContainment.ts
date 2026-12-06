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
import { CARD_HEADER_HEIGHT, ROW_HEIGHT } from "../layout";

export interface CardContainmentOptions {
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
 */
export function useCardContainment(
	options: CardContainmentOptions,
): CardContainment {
	const { nearViewport, shownRowCount, isExpanded } = options;

	const cardHeight = computed(
		() =>
			`${CARD_HEADER_HEIGHT + (toValue(isExpanded) ? shownRowCount.value * ROW_HEIGHT : 0)}px`,
	);

	const relayoutList = shallowRef(false);
	watch(shownRowCount, () => {
		if (nearViewport.value) requestListRelayout(relayoutList);
	});
	onScopeDispose(() => cancelListRelayout(relayoutList));

	return { cardHeight, relayoutList };
}
