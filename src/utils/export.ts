import { t } from "../i18n";
import type { ExportFormat, Session, TabItem } from "../types/session";
import { cleanUrl, getCleanOnCopy } from "./cleanPref";

/** One clipboard export format as menus list it. */
export interface ExportFormatInfo {
	id: ExportFormat;
	/** The session card's "Copy as" menu label */
	label: string;
	/** A compact name for tight spaces (toasts, chips) */
	short: string;
}

/**
 * Every export format, in menu order, with the labels the session card's
 * "Copy as" menu shows. The batch bar keeps its own shorter list and labels
 * (`BATCH_COPY_FORMATS`).
 */
export const EXPORT_FORMATS: readonly ExportFormatInfo[] = Object.freeze([
	{
		id: "markdown-list",
		label: t("shared_exportMarkdownList"),
		short: t("shared_exportMarkdownListShort"),
	},
	{
		id: "markdown-table",
		label: t("shared_exportMarkdownTable"),
		short: t("shared_exportMarkdownTableShort"),
	},
	{
		id: "text-list",
		label: t("shared_exportTextList"),
		short: t("shared_exportTextListShort"),
	},
	{
		id: "text-table",
		label: t("shared_exportTextTable"),
		short: t("shared_exportTextTableShort"),
	},
	{
		id: "html-list",
		label: t("shared_exportHtmlList"),
		short: t("shared_exportHtmlListShort"),
	},
	{
		id: "html-table",
		label: t("shared_exportHtmlTable"),
		short: t("shared_exportHtmlTableShort"),
	},
	{ id: "csv", label: t("shared_exportCsv"), short: "CSV" },
	{ id: "json", label: t("shared_exportJson"), short: "JSON" },
] satisfies ExportFormatInfo[]);

/** Options for `formatTabs` and `formatSession`. */
export interface FormatOptions {
	/**
	 * Strip tracking params and unwrap redirects in the output's URLs
	 * (`cleanUrl`). Defaults to the "Clean URLs when copying" setting
	 * (`getCleanOnCopy()`), read synchronously so a copy stays inside its
	 * user gesture. Titles and the tabs themselves are never changed.
	 */
	clean?: boolean;
}

export function formatTabs(
	allTabs: TabItem[],
	format: ExportFormat,
	title?: string,
	{ clean = getCleanOnCopy() }: FormatOptions = {},
): string {
	const tabs = clean
		? allTabs.map((t) => ({ ...t, url: cleanUrl(t.url) }))
		: allTabs;
	switch (format) {
		case "markdown-list": {
			const header = title ? `### ${title}\n\n` : "";
			const list = tabs
				.map((t) => `- [${escapeMarkdown(t.title || t.url)}](${t.url})`)
				.join("\n");
			return header + list;
		}
		case "markdown-table": {
			const header = title ? `### ${title}\n\n` : "";
			const rows = tabs.map(
				(t) => `| ${escapeMarkdown(t.title || "Untitled")} | ${t.url} |`,
			);
			return `${header}| Title | URL |\n| :--- | :--- |\n${rows.join("\n")}`;
		}
		case "text-list": {
			const header = title ? `${title}\n${"=".repeat(title.length)}\n` : "";
			return (
				header +
				tabs.map((t) => `${t.title || "Untitled"} - ${t.url}`).join("\n")
			);
		}
		case "text-table": {
			const maxTitleLen = Math.min(
				60,
				Math.max(5, ...tabs.map((t) => (t.title || "").length)),
			);
			const header = `${"Title".padEnd(maxTitleLen)} | URL\n${"-".repeat(maxTitleLen)}-+${"-".repeat(40)}\n`;
			const rows = tabs.map((t) => {
				const truncatedTitle = (t.title || "Untitled")
					.slice(0, maxTitleLen)
					.padEnd(maxTitleLen);
				return `${truncatedTitle} | ${t.url}`;
			});
			return header + rows.join("\n");
		}
		case "html-list": {
			const header = title ? `<h3>${escapeHtml(title)}</h3>\n` : "";
			const items = tabs
				.map(
					(t) =>
						`  <li><a href="${escapeHtml(t.url)}">${escapeHtml(t.title || t.url)}</a></li>`,
				)
				.join("\n");
			return `${header}<ul>\n${items}\n</ul>`;
		}
		case "html-table": {
			const header = title ? `<h3>${escapeHtml(title)}</h3>\n` : "";
			const rows = tabs
				.map(
					(t) =>
						`  <tr><td><a href="${escapeHtml(t.url)}">${escapeHtml(t.title || "Untitled")}</a></td><td>${escapeHtml(t.url)}</td></tr>`,
				)
				.join("\n");
			return `${header}<table border="1">\n  <thead><tr><th>Title</th><th>URL</th></tr></thead>\n  <tbody>\n${rows}\n  </tbody>\n</table>`;
		}
		case "csv": {
			const rows = tabs.map(
				(t) => `"${escapeCsv(t.title || "Untitled")}","${escapeCsv(t.url)}"`,
			);
			return `"Title","URL"\n${rows.join("\n")}`;
		}
		case "json": {
			return JSON.stringify(
				{
					title: title || "Tabist Export",
					exportedAt: new Date().toISOString(),
					count: tabs.length,
					tabs: tabs.map((t) => ({
						title: t.title,
						url: t.url,
						pinned: t.pinned,
					})),
				},
				null,
				2,
			);
		}
		default:
			return tabs.map((t) => t.url).join("\n");
	}
}

export function formatSession(
	session: Session,
	format: ExportFormat,
	options?: FormatOptions,
): string {
	const tagsStr =
		session.tags.length > 0 ? ` [Tags: ${session.tags.join(", ")}]` : "";
	return formatTabs(
		session.tabs,
		format,
		`${session.title}${tagsStr}`,
		options,
	);
}

export async function copyToClipboard(text: string): Promise<boolean> {
	// Attempt modern clipboard API first
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch (e) {
		console.warn(
			"navigator.clipboard.writeText failed, falling back to textarea:",
			e,
		);
	}

	// Synchronous textarea fallback (works within active user gesture even if document focus shifts)
	try {
		const textarea = document.createElement("textarea");
		textarea.value = text;
		textarea.setAttribute("readonly", "");
		textarea.style.position = "fixed";
		textarea.style.left = "-9999px";
		textarea.style.top = "-9999px";
		textarea.style.opacity = "0";
		textarea.style.pointerEvents = "none";
		document.body.appendChild(textarea);
		textarea.focus();
		textarea.select();
		const successful = document.execCommand("copy");
		document.body.removeChild(textarea);
		return successful;
	} catch (err) {
		console.error("Textarea fallback failed to copy:", err);
		return false;
	}
}

function escapeMarkdown(text: string): string {
	return text.replace(/([[\]])/g, "\\$1");
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function escapeCsv(text: string): string {
	return text.replace(/"/g, '""');
}
