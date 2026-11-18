import { computed, ref } from "vue";
import { toLocalDateKey } from "../utils/url";

export type DatePreset =
	| "all"
	| "today"
	| "yesterday"
	| "last7"
	| "thisMonth"
	| "lastMonth";

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
	{ id: "all", label: "All dates" },
	{ id: "today", label: "Today" },
	{ id: "yesterday", label: "Yesterday" },
	{ id: "last7", label: "Last 7 days" },
	{ id: "thisMonth", label: "This month" },
	{ id: "lastMonth", label: "Last month" },
];

/** Inclusive local-date range (YYYY-MM-DD) with presets and a chip label. */
export function useDateFilter() {
	// Empty strings mean unbounded
	const dateFrom = ref("");
	const dateTo = ref("");
	const presetLabel = ref("");
	const showPicker = ref(false);

	const hasDateFilter = computed(() => !!(dateFrom.value || dateTo.value));
	const label = computed(() => {
		if (presetLabel.value) return presetLabel.value;
		if (dateFrom.value && dateFrom.value === dateTo.value)
			return dateFrom.value;
		if (dateFrom.value && dateTo.value)
			return `${dateFrom.value} – ${dateTo.value}`;
		if (dateFrom.value) return `after ${dateFrom.value}`;
		if (dateTo.value) return `before ${dateTo.value}`;
		return "";
	});

	function clear() {
		dateFrom.value = "";
		dateTo.value = "";
		presetLabel.value = "";
	}

	function setPreset(preset: DatePreset) {
		const now = new Date();
		const day = (offset: number) =>
			toLocalDateKey(
				new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset),
			);
		switch (preset) {
			case "all":
				clear();
				break;
			case "today":
				dateFrom.value = dateTo.value = day(0);
				break;
			case "yesterday":
				dateFrom.value = dateTo.value = day(-1);
				break;
			case "last7":
				dateFrom.value = day(-6);
				dateTo.value = day(0);
				break;
			case "thisMonth":
				dateFrom.value = toLocalDateKey(
					new Date(now.getFullYear(), now.getMonth(), 1),
				);
				dateTo.value = day(0);
				break;
			case "lastMonth":
				dateFrom.value = toLocalDateKey(
					new Date(now.getFullYear(), now.getMonth() - 1, 1),
				);
				dateTo.value = toLocalDateKey(
					new Date(now.getFullYear(), now.getMonth(), 0),
				);
				break;
		}
		presetLabel.value =
			preset === "all"
				? ""
				: (DATE_PRESETS.find((p) => p.id === preset)?.label ?? "");
		showPicker.value = false;
	}

	/** Custom From/To edits drop the preset label and keep From ≤ To */
	function onCustomChange() {
		presetLabel.value = "";
		if (dateFrom.value && dateTo.value && dateFrom.value > dateTo.value) {
			[dateFrom.value, dateTo.value] = [dateTo.value, dateFrom.value];
		}
	}

	return {
		dateFrom,
		dateTo,
		presetLabel,
		showPicker,
		hasDateFilter,
		label,
		clear,
		setPreset,
		onCustomChange,
	};
}
