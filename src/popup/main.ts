// Design tokens generated from src/theme/themes.ts
import "virtual:tabist-tokens.css";
import { createApp } from "vue";
import { uiLocale } from "../i18n";
import Popup from "./Popup.vue";

// Lets CSS (:lang) and the browser (line breaking, fonts) follow the UI language
document.documentElement.lang = uiLocale();

const app = createApp(Popup);
app.mount("#popup-app");
