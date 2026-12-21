// Design tokens generated from src/theme/themes.ts
import "virtual:tabist-tokens.css";
import { createApp } from "vue";
import { t, uiLocale } from "../i18n";
import Options from "./Options.vue";

document.documentElement.lang = uiLocale();
document.title = t("options_pageTitle");
createApp(Options).mount("#app");
