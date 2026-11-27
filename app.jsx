import { useEffect } from "react";

/** Global interaction wrapper for a site's existing React content.
 * Supported attributes: data-action="toggle" with aria-controls, data-action="open-modal"
 * with data-target, data-action="close-modal", data-tab/data-tabs/data-tab-panel,
 * data-accordion-trigger with aria-controls, and data-theme-toggle.
 */
export default function App({ children }) {
	useEffect(() => {
		const root = document.documentElement;

		const click = (event) => {
			const control = event.target.closest(
				"[data-action], [data-theme-toggle], [data-tab], [data-accordion-trigger]"
			);
			if (!control) return;

			if (control.matches("[data-theme-toggle]")) {
				const theme = root.dataset.theme === "dark" ? "light" : "dark";
				root.dataset.theme = theme;
				control.setAttribute("aria-pressed", String(theme === "dark"));
				try { localStorage.setItem("theme", theme); } catch {}
				return;
			}

			if (control.matches("[data-accordion-trigger]")) {
				const panel = document.getElementById(control.getAttribute("aria-controls"));
				if (panel) {
					panel.hidden = !panel.hidden;
					control.setAttribute("aria-expanded", String(!panel.hidden));
				}
				return;
			}

			if (control.matches("[data-tab]")) {
				const tabs = control.closest("[data-tabs]");
				if (!tabs) return;
				tabs.querySelectorAll("[data-tab]").forEach((tab) => {
					const selected = tab === control;
					tab.setAttribute("aria-selected", String(selected));
					tab.tabIndex = selected ? 0 : -1;
				});
				tabs.querySelectorAll("[data-tab-panel]").forEach((panel) => {
					panel.hidden = panel.dataset.tabPanel !== control.dataset.tab;
				});
				return;
			}

			if (control.dataset.action === "toggle") {
				const target = document.getElementById(control.getAttribute("aria-controls"));
				if (target) {
					target.hidden = !target.hidden;
					control.setAttribute("aria-expanded", String(!target.hidden));
				}
			} else if (control.dataset.action === "open-modal") {
				document.querySelector(control.dataset.target)?.showModal?.();
			} else if (control.dataset.action === "close-modal") {
				control.closest("dialog")?.close();
			}
		};

		const submit = (event) => {
			const form = event.target;
			if (form instanceof HTMLFormElement && !form.checkValidity()) {
				event.preventDefault();
				form.reportValidity();
			}
		};
		const keydown = (event) => {
			if (event.key === "Escape") {
				document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
			}
		};

		try {
			const theme = localStorage.getItem("theme");
			if (theme === "light" || theme === "dark") root.dataset.theme = theme;
		} catch {}

		document.addEventListener("click", click);
		document.addEventListener("submit", submit);
		document.addEventListener("keydown", keydown);
		return () => {
			document.removeEventListener("click", click);
			document.removeEventListener("submit", submit);
			document.removeEventListener("keydown", keydown);
		};
	}, []);

	return children ?? null;
}
