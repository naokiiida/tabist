import { onUnmounted, type Ref, ref, watch } from "vue";

// One observer per margin, shared by every caller
const observers = new Map<string, IntersectionObserver>();
const callbacks = new WeakMap<Element, () => void>();

function observerFor(rootMargin: string): IntersectionObserver {
	let io = observers.get(rootMargin);
	if (!io) {
		io = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (e.isIntersecting) callbacks.get(e.target)?.();
				}
			},
			{ rootMargin },
		);
		observers.set(rootMargin, io);
	}
	return io;
}

/**
 * Becomes true (and stays true) once `el` comes within `rootMargin` of the
 * viewport. Lets long lists defer work for content far off-screen, e.g.
 * hover-only controls that are invisible until the pointer reaches them.
 */
export function useNearViewport(
	el: Ref<Element | null>,
	rootMargin = "1500px 0px",
): Ref<boolean> {
	const near = ref(typeof IntersectionObserver === "undefined");
	let observed: Element | null = null;

	function stop() {
		if (!observed) return;
		observerFor(rootMargin).unobserve(observed);
		callbacks.delete(observed);
		observed = null;
	}

	const stopWatch = watch(
		el,
		(target) => {
			stop();
			if (near.value || !target) return;
			callbacks.set(target, () => {
				near.value = true;
				stop();
				stopWatch();
			});
			observerFor(rootMargin).observe(target);
			observed = target;
		},
		{ immediate: true, flush: "post" },
	);

	onUnmounted(() => {
		stop();
		stopWatch();
	});

	return near;
}
