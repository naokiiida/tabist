// Design tokens generated from src/theme/themes.ts
import "virtual:tabist-tokens.css";
import { createApp } from "vue";
import { uiLocale } from "../i18n";
import SidePanel from "./SidePanel.vue";

// Lets CSS (:lang) and the browser (line breaking, fonts) follow the UI language
document.documentElement.lang = uiLocale();

createApp(SidePanel).mount("#app");
