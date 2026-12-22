import { Store } from "@tanstack/react-store";

export type UIState = {
	mobileMenuOpen: boolean;
	searchOpen: boolean;
};

export const uiStore = new Store<UIState>({
	mobileMenuOpen: false,
	searchOpen: false,
});

export function setMobileMenuOpen(open: boolean) {
	uiStore.setState((prev) => ({
		...prev,
		mobileMenuOpen: open,
		searchOpen: open ? false : prev.searchOpen,
	}));
}

export function setSearchOpen(open: boolean) {
	uiStore.setState((prev) => ({
		...prev,
		searchOpen: open,
		mobileMenuOpen: open ? false : prev.mobileMenuOpen,
	}));
}
