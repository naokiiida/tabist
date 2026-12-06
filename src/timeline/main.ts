import "./prefetch";
import "../styles/url-parts.css";
import { createApp } from "vue";
import { PERF_ENABLED } from "../utils/perf";
import App from "./App.vue";

const app = createApp(App);
// Per-component render/patch measures; Vue only records them in dev builds
if (import.meta.env.DEV) app.config.performance = true;
app.mount("#app");
if (PERF_ENABLED) import("./perfHud").then((m) => m.startPerfHud());
