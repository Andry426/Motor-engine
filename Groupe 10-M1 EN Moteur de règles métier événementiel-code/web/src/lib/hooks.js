import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, loading: Boolean(path), error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    let alive = true;
    setState((current) => ({ ...current, loading: true, error: null }));
    api(path, { signal: controller.signal })
      .then((data) => {
        if (alive) setState({ data, loading: false, error: null });
      })
      .catch((error) => {
        if (!alive || error.name === "AbortError") return;
        setState((current) => ({ ...current, loading: false, error }));
      });
    return () => {
      alive = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, nonce, ...deps]);

  const refresh = useCallback(() => setNonce((value) => value + 1), []);
  return { ...state, refresh, setData: (data) => setState({ data, loading: false, error: null }) };
}
