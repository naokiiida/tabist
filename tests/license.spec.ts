import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "..");
const dist =
	process.env.TABIST_DIST ?? path.resolve(import.meta.dirname, "../dist");

interface PackageJson {
	license?: string;
	dependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
}

function readPackageJson(file: string): PackageJson {
	return JSON.parse(readFileSync(file, "utf8")) as PackageJson;
}

// Node resolution from a package's real directory (pnpm keeps transitive
// dependencies next to the package that needs them, not in the root).
function packageDir(name: string, fromDir: string): string {
	for (let dir = fromDir; ; dir = path.dirname(dir)) {
		const candidate = path.join(dir, "node_modules", name);
		if (existsSync(path.join(candidate, "package.json"))) {
			return realpathSync(candidate);
		}
		if (path.dirname(dir) === dir) {
			throw new Error(`cannot resolve ${name} from ${fromDir}`);
		}
	}
}

// Packages that end up in the bundle: every runtime dependency and, through
// them, their own dependencies (the @url-sanitize rule catalogs come in via
// @url-sanitize/merged), plus the peers they import (vue is a peer of
// @lucide/vue, so it is bundled even though Tabist lists it under
// devDependencies). A peer's own dependencies are covered by its section.
function bundledPackages(): string[] {
	const pkg = readPackageJson(path.join(root, "package.json"));
	const names = new Set<string>();
	const queue = Object.keys(pkg.dependencies ?? {}).map((name) => ({
		name,
		from: root,
	}));
	for (let item = queue.shift(); item; item = queue.shift()) {
		if (names.has(item.name)) continue;
		names.add(item.name);
		const dir = packageDir(item.name, item.from);
		const depPkg = readPackageJson(path.join(dir, "package.json"));
		for (const dep of Object.keys(depPkg.dependencies ?? {})) {
			queue.push({ name: dep, from: dir });
		}
		for (const peer of Object.keys(depPkg.peerDependencies ?? {})) {
			names.add(peer);
		}
	}
	return [...names].sort();
}

test.describe("licensing", () => {
	test("Tabist is GPL-3.0-or-later with the verbatim GPL text", () => {
		const pkg = readPackageJson(path.join(root, "package.json"));
		expect(pkg.license).toBe("GPL-3.0-or-later");

		const license = readFileSync(path.join(root, "LICENSE"), "utf8");
		expect(license).toContain("GNU GENERAL PUBLIC LICENSE");
		expect(license).toContain("Version 3, 29 June 2007");
		expect(license).toContain("END OF TERMS AND CONDITIONS");
	});

	test("dist ships the GPL text as LICENSE.txt, identical to LICENSE", () => {
		const license = readFileSync(path.join(root, "LICENSE"));
		expect(
			readFileSync(path.join(root, "public", "LICENSE.txt")).equals(license),
			"public/LICENSE.txt differs from LICENSE",
		).toBe(true);

		const file = path.join(dist, "LICENSE.txt");
		expect(existsSync(file), `${file} is missing; run pnpm build`).toBe(true);
		expect(
			readFileSync(file).equals(license),
			`${file} differs from LICENSE`,
		).toBe(true);
	});

	test("dist ships THIRD_PARTY_LICENSES.txt naming every bundled package", () => {
		const file = path.join(dist, "THIRD_PARTY_LICENSES.txt");
		expect(existsSync(file), `${file} is missing; run pnpm build`).toBe(true);

		// Each section starts with a "<name> <version> (<licence>)" heading line.
		const headings = readFileSync(file, "utf8")
			.split("\n")
			.map((line) => line.split(" ")[0]);
		const packages = bundledPackages();
		expect(packages).toEqual(
			expect.arrayContaining([
				"@lucide/vue",
				"vue",
				"@url-sanitize/core",
				"@url-sanitize/merged",
				"@url-sanitize/clearurls",
				"@url-sanitize/brave",
				"@url-sanitize/firefox",
			]),
		);
		for (const name of packages) {
			expect(headings, `${name} has no section`).toContain(name);
		}
	});

	test("the rule-data licences ship in full", () => {
		const text = readFileSync(
			path.join(dist, "THIRD_PARTY_LICENSES.txt"),
			"utf8",
		);
		// ClearURLs data (LGPL-3.0; the GPL it builds on is LICENSE.txt)
		expect(text).toContain("GNU LESSER GENERAL PUBLIC LICENSE");
		expect(text).toContain("https://github.com/ClearURLs/Rules");
		// Brave and Firefox data (MPL-2.0)
		expect(text).toContain("Mozilla Public License Version 2.0");
		expect(text).toContain("https://github.com/brave/adblock-lists");
		expect(text).toContain("query-stripping");
	});
});
