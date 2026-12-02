import { createContext, useCallback, useContext, useLayoutEffect, useRef, type MouseEvent } from "react";
import { matchPath, useLocation, useNavigate } from "react-router";

type ListPath = "/orders" | "/work" | "/products";
type ListPosition = { top: number; count: number };

export const ListNavigation = createContext<{
  shopID: number;
  positions: Map<string, ListPosition>;
}>(null!);

export function useListPosition(ready: boolean, count = 0) {
  const { shopID, positions } = useContext(ListNavigation);
  const location = useLocation();
  const entry = `${shopID}:${location.key}`;
  const restored = useRef<string>(null);

  useLayoutEffect(() => {
    if (!ready) return;
    if (restored.current !== entry) {
      const saved = positions.get(entry);
      if (saved) window.scrollTo(0, saved.top);
      restored.current = entry;
    }

    function save() {
      positions.set(entry, { top: window.scrollY, count });
    }
    save();
    window.addEventListener("scroll", save, { passive: true });
    // Capture link clicks before unmounting the list can clamp the scroll position.
    document.addEventListener("click", save, true);
    return () => {
      window.removeEventListener("scroll", save);
      document.removeEventListener("click", save, true);
    };
  }, [ready, count, entry, positions]);

  return useCallback(() => positions.get(entry)?.count ?? 0, [entry, positions]);
}

export function useListOrigin(path: ListPath) {
  const { shopID } = useContext(ListNavigation);
  const { search } = useLocation();
  return { listOrigin: { path, search, shopID } };
}

export function useListReturn() {
  const { shopID } = useContext(ListNavigation);
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const origin = state?.listOrigin;
  const orderDetail = matchPath("/orders/:orderID", pathname) && !["/orders/new", "/orders/import"].includes(pathname);
  const productForm = matchPath("/products/new", pathname) || matchPath("/products/:productID/edit", pathname);
  const path: ListPath | undefined = origin?.shopID === shopID
    ? orderDetail && (origin.path === "/orders" || origin.path === "/work") ? origin.path
      : productForm && origin.path === "/products" ? "/products" : undefined
    : undefined;
  const search = typeof origin?.search === "string" && origin.search.startsWith("?") ? origin.search : "";

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (path && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      navigate(-1);
    }
  }

  return { path, to: path ? path + search : undefined, onClick };
}
