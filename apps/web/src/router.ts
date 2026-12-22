import { useEffect, useState } from 'react';

export type AppRoute =
  | { kind: 'city'; initialStoreSlug: string | null }
  | { kind: 'stores' }
  | { kind: 'store'; slug: string };

const NAVIGATE_EVENT = 'saastown:navigate';

export function parseLocation(pathname: string, search: string): AppRoute {
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';

  if (normalizedPath === '/lojas') {
    return { kind: 'stores' };
  }

  const storeMatch = /^\/loja\/([^/]+)$/.exec(normalizedPath);
  if (storeMatch?.[1]) {
    try {
      return { kind: 'store', slug: decodeURIComponent(storeMatch[1]) };
    } catch {
      return { kind: 'store', slug: storeMatch[1] };
    }
  }

  const params = new URLSearchParams(search);
  const initialStoreSlug = params.get('loja')?.trim() || null;
  return { kind: 'city', initialStoreSlug };
}

export function getCurrentRoute(): AppRoute {
  if (typeof window === 'undefined') {
    return { kind: 'city', initialStoreSlug: null };
  }
  return parseLocation(window.location.pathname, window.location.search);
}

export function navigate(path: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  const current = `${window.location.pathname}${window.location.search}`;
  if (current !== path) {
    window.history.pushState(null, '', path);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function useAppRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() => getCurrentRoute());

  useEffect(() => {
    const syncRoute = (): void => {
      setRoute(getCurrentRoute());
    };

    window.addEventListener('popstate', syncRoute);
    window.addEventListener(NAVIGATE_EVENT, syncRoute);

    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener(NAVIGATE_EVENT, syncRoute);
    };
  }, []);

  return route;
}
