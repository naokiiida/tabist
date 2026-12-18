import { computed, ref } from "vue";
import { t } from "../i18n";
import { toLocalDateKey } from "../utils/url";

export type DatePreset =
	| "all"
	| "today"
	| "yesterday"
	| "last7"
	| "thisMonth"
	| "lastMonth";

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
	{ id: "all", label: t("shared_datePresetAll") },
	{ id: "today", label: t("shared_today") },
	{ id: "yesterday", label: t("shared_yesterday") },
	{ id: "last7", label: t("shared_datePresetLast7") },
	{ id: "thisMonth", label: t("shared_datePresetThisMonth") },
	{ id: "lastMonth", label: t("shared_datePresetLastMonth") },
];

/**
 * Inclusive local-date range (YYYY-MM-DD) with presets and a chip label.
 * The popover that edits it keeps its own open state.
 */
export function useDateFilter() {
	// Empty strings mean unbounded
	const dateFrom = ref("");
	const dateTo = ref("");
	const presetLabel = ref("");

	const hasDateFilter = computed(() => !!(dateFrom.value || dateTo.value));
	const label = computed(() => {
		if (presetLabel.value) return presetLabel.value;
		if (dateFrom.value && dateFrom.value === dateTo.value)
			return dateFrom.value;
		if (dateFrom.value && dateTo.value)
			return t("shared_dateRange", dateFrom.value, dateTo.value);
		if (dateFrom.value) return t("shared_dateAfter", dateFrom.value);
		if (dateTo.value) return t("shared_dateBefore", dateTo.value);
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
		hasDateFilter,
		label,
		clear,
		setPreset,
		onCustomChange,
	};
}
