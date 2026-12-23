/**
 * Holding a keyboard shortcut makes Chrome fire chrome.commands.onCommand
 * once per key auto-repeat (about every 33 ms on macOS), with nothing that
 * tells a repeat from a fresh press. Without a gate, holding Alt+Shift+S
 * for a second and a half saved the same window 48 times.
 *
 * The gate lets a command through only after it has been quiet for
 * `quietMs`; every call, let through or not, restarts that quiet period.
 * A held key therefore runs its command once however long it is held,
 * and the window outlasts the slowest macOS "Delay until repeat".
 */
export const COMMAND_QUIET_MS = 2000;

export function createCommandGate(
	quietMs = COMMAND_QUIET_MS,
	now: () => number = Date.now,
): (command: string) => boolean {
	// In memory on purpose: a repeat burst reaches the same service worker
	// instance, and the check must be synchronous so two events 30 ms apart
	// cannot both read "quiet" before either writes. Losing it when the
	// worker stops only forgets presses that ended long ago.
	const lastSeen = new Map<string, number>();
	return (command) => {
		const at = now();
		const previous = lastSeen.get(command);
		lastSeen.set(command, at);
		return previous === undefined || at - previous >= quietMs;
	};
}
