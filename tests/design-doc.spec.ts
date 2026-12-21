import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { generateDesignDoc } from "../src/theme/designDoc";

const DOC = path.resolve(import.meta.dirname, "../docs/DESIGN.md");

// docs/DESIGN.md is generated from src/theme/themes.ts; `pnpm design-doc`
// (UPDATE_DESIGN_DOC=1) rewrites it
test("docs/DESIGN.md matches src/theme/themes.ts", () => {
	const doc = generateDesignDoc();
	if (process.env.UPDATE_DESIGN_DOC === "1") writeFileSync(DOC, doc);
	expect(readFileSync(DOC, "utf8")).toBe(doc);
});
