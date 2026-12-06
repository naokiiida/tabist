import { existsSync, readFileSync } from "node:fs";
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

// Packages that end up in the bundle: every runtime dependency plus the peers
// those dependencies import (vue is a peer of @lucide/vue, so it is bundled
// even though Tabist lists it under devDependencies).
function bundledPackages(): string[] {
	const pkg = readPackageJson(path.join(root, "package.json"));
	const names = new Set(Object.keys(pkg.dependencies ?? {}));
	for (const dep of [...names]) {
		const depPkg = readPackageJson(
			path.join(root, "node_modules", dep, "package.json"),
		);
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
		expect(packages).toEqual(expect.arrayContaining(["@lucide/vue", "vue"]));
		for (const name of packages) {
			expect(headings, `${name} has no section`).toContain(name);
		}
	});
});
