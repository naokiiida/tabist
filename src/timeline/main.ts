// Design tokens generated from src/theme/themes.ts
import "virtual:tabist-tokens.css";
import "./prefetch";
import "../styles/url-parts.css";
import { createApp } from "vue";
import { t, uiLocale } from "../i18n";
import { sessionsPrefetchRequested } from "../storage/db";
import { PERF_ENABLED } from "../utils/perf";
import App from "./App.vue";

// The read is a few short hops (lock, schema, index) and then one large
// get. Mounting first would hold each hop behind the mount's long task; let
// the hops through, so the browser serves the get while the shell mounts.
// Bounded, in case storage is slow to answer.
await Promise.race([
	sessionsPrefetchRequested(),
	new Promise((resolve) => setTimeout(resolve, 50)),
]);

document.documentElement.lang = uiLocale();
document.title = t("timeline_pageTitle");

const app = createApp(App);
// Per-component render/patch measures; Vue only records them in dev builds
if (import.meta.env.DEV) app.config.performance = true;
app.mount("#app");
if (PERF_ENABLED) import("./perfHud").then((m) => m.startPerfHud());
