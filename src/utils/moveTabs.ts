import type { Session, TabGroupInfo, TabItem } from "../types/session";

/** A tab on its way to another session, with the group it was saved in */
export interface MovedTab {
	tab: TabItem;
	/** Its group's definition in the session it leaves, if it has one */
	group?: TabGroupInfo;
}

/**
 * `target`'s tabs and groups with `moved` added at the end, everything a tab
 * carries (note, star, pin, icon, group) included. A tab whose URL the target
 * already holds is not added again, unless it is starred or noted: that would
 * drop the annotation for good.
 *
 * Group ids are the browser's, so sessions saved on different days can use
 * one id for two groups: a moved group whose id the target uses for another
 * one gets a free id.
 */
export function addMovedTabs(
	target: Pick<Session, "tabs" | "groups">,
	moved: readonly MovedTab[],
): Required<Pick<Session, "tabs">> & Pick<Session, "groups"> {
	const urls = new Set(target.tabs.map((t) => t.url));
	const tabs = [...target.tabs];
	const groups = [...(target.groups ?? [])];
	const targetIds = new Map<TabGroupInfo, number>();

	const idInTarget = (group: TabGroupInfo): number => {
		let id = targetIds.get(group);
		if (id !== undefined) return id;
		id = group.id;
		const used = groups.find((g) => g.id === id);
		if (!used) {
			groups.push(group);
		} else if (used.title !== group.title || used.color !== group.color) {
			id = Math.max(...groups.map((g) => g.id)) + 1;
			groups.push({ ...group, id });
		}
		targetIds.set(group, id);
		return id;
	};

	for (const { tab, group } of moved) {
		if (urls.has(tab.url) && !tab.starred && !tab.note) continue;
		const groupId = group ? idInTarget(group) : tab.groupId;
		tabs.push(groupId === tab.groupId ? tab : { ...tab, groupId });
	}
	return { tabs, groups: groups.length > 0 ? groups : undefined };
}
