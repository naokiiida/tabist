import { onMounted, onUnmounted, ref } from "vue";
import { getSettings, saveSettings } from "../storage/db";

export type ThemePreference = "system" | "light" | "dark";

const currentTheme = ref<ThemePreference>("system");
const resolvedTheme = ref<"light" | "dark">("dark");

function getSystemTheme(): "light" | "dark" {
	if (
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-color-scheme: light)").matches
	) {
		return "light";
	}
	return "dark";
}

function applyTheme(theme: ThemePreference) {
	currentTheme.value = theme;
	const resolved = theme === "system" ? getSystemTheme() : theme;
	resolvedTheme.value = resolved;
	if (typeof document !== "undefined") {
		document.documentElement.setAttribute("data-theme", resolved);
	}
}

export function useTheme() {
	let mediaListener: ((e: MediaQueryListEvent) => void) | null = null;

	onMounted(async () => {
		try {
			const settings = await getSettings();
			applyTheme(settings.theme || "system");
		} catch {
			applyTheme("system");
		}

		if (typeof window !== "undefined" && window.matchMedia) {
			const mq = window.matchMedia("(prefers-color-scheme: dark)");
			mediaListener = () => {
				if (currentTheme.value === "system") {
					applyTheme("system");
				}
			};
			mq.addEventListener?.("change", mediaListener);
		}
	});

	onUnmounted(() => {
		if (mediaListener && typeof window !== "undefined" && window.matchMedia) {
			const mq = window.matchMedia("(prefers-color-scheme: dark)");
			mq.removeEventListener?.("change", mediaListener);
		}
	});

	async function setTheme(theme: ThemePreference) {
		applyTheme(theme);
		try {
			const settings = await getSettings();
			await saveSettings({ ...settings, theme });
		} catch (err) {
			console.warn("[Tabist] Failed to save theme preference:", err);
		}
	}

	function toggleTheme() {
		const next = resolvedTheme.value === "dark" ? "light" : "dark";
		setTheme(next);
	}

	return {
		theme: currentTheme,
		resolvedTheme,
		setTheme,
		toggleTheme,
	};
}
