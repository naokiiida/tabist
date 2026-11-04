/// <reference types="vite/client" />

declare module "*.vue" {
	import type { DefineComponent } from "vue";

	// biome-ignore lint/suspicious/noExplicitAny: Standard Vue SFC type definition
	// biome-ignore lint/complexity/noBannedTypes: Standard Vue generic parameters
	const component: DefineComponent<{}, {}, any>;
	export default component;
}
