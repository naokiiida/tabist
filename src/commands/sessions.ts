import { t as msg } from "../i18n";
import type { Session, TabItem } from "../types/session";
import { dispatchCardEdit, rowsViewOf, sessionCard } from "./cardEdit";
import { defineCommand } from "./define";
import type { CommandFactory, CommandTarget } from "./types";

/**
 * Commands on a saved session and its tabs. Each delegates to
 * `SessionCommands` (or the selection), which the session card's buttons
 * call too: one implementation per action. What a card shows (its matches
 * or the full session) is the card's own: that one asks the card
 * (`CARD_EDIT_EVENT`).
 */
export const sessionCommandFactory: CommandFactory = ({
	session: commands,
	selection,
	findSession,
}) => {
	const idOf = (t: CommandTarget) => ("sessionId" in t ? t.sessionId : "");
	const sessionOf = (t: CommandTarget): Session | undefined =>
		"sessionId" in t ? findSession(t.sessionId) : undefined;
	const tabOf = (t: CommandTarget): TabItem | undefined =>
		t.kind === "tab"
			? findSession(t.sessionId)?.tabs.find((x) => x.id === t.tabId)
			: undefined;
	const hasSession = (t: CommandTarget) => !!sessionOf(t);
	const hasTab = (t: CommandTarget) => !!tabOf(t);

	function openTab(t: CommandTarget, background: boolean) {
		const tab = tabOf(t);
		if (tab) commands.openTab(tab.url, background, idOf(t), tab.id);
	}

	return [
		defineCommand("session.restore", {
			when: hasSession,
			run: (t) => commands.restore(idOf(t)),
		}),
		defineCommand("session.toggle_full", {
			// Only while the search hides some of its rows
			when: (t) => !!rowsViewOf(idOf(t)),
			label: (t) =>
				rowsViewOf(idOf(t)) === "all"
					? msg("commands_showMatchesOnly")
					: msg("commands_showFullSession"),
			run: (t) => {
				const card = sessionCard(idOf(t));
				if (card) dispatchCardEdit(card, { kind: "rows" });
			},
		}),
		defineCommand("session.toggle_star", {
			when: hasSession,
			checked: (t) => !!sessionOf(t)?.starred,
			run: (t) => commands.toggleStarSession(idOf(t)),
		}),
		defineCommand("session.toggle_pin", {
			when: hasSession,
			checked: (t) => !!sessionOf(t)?.pinned,
			run: (t) => commands.togglePin(idOf(t)),
		}),
		defineCommand("session.select_all", {
			when: (t) => (sessionOf(t)?.tabs.length ?? 0) > 0,
			checked: (t) =>
				!!sessionOf(t)?.tabs.every((x) => selection.isSelected(idOf(t), x.id)),
			run: (t) => selection.toggleAll(idOf(t)),
		}),
		defineCommand("session.sync_karakeep", {
			when: hasSession,
			run: (t) => commands.syncKarakeep(idOf(t)),
		}),
		defineCommand("session.delete", {
			when: hasSession,
			run: (t) => commands.delete(idOf(t)),
		}),

		defineCommand("tab.open", {
			when: hasTab,
			run: (t) => openTab(t, true),
		}),
		defineCommand("tab.open_foreground", {
			when: hasTab,
			run: (t) => openTab(t, false),
		}),
		defineCommand("tab.toggle_select", {
			when: hasTab,
			checked: (t) =>
				t.kind === "tab" && selection.isSelected(t.sessionId, t.tabId),
			run: (t) => {
				if (t.kind === "tab") selection.toggle(t.sessionId, t.tabId);
			},
		}),
		defineCommand("tab.toggle_star", {
			when: hasTab,
			checked: (t) => !!tabOf(t)?.starred,
			run: (t) => {
				if (t.kind === "tab")
					return commands.toggleStarTab(t.sessionId, t.tabId);
			},
		}),
		defineCommand("tab.remove", {
			when: hasTab,
			run: (t) => {
				if (t.kind === "tab") return commands.removeTab(t.sessionId, t.tabId);
			},
		}),
	];
};
