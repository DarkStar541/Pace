import { useEffect, useRef } from "react";
import { useLocation } from "@tanstack/react-router";

export function useScrollToLoadedSection(loading: boolean) {
  const hash = useLocation({ select: (location) => location.hash });
  const wasLoading = useRef(loading);

  useEffect(() => {
    // The router already handles anchors rendered during navigation.
    if (wasLoading.current && !loading && hash) {
      document.getElementById(hash)?.scrollIntoView();
    }
    wasLoading.current = loading;
  }, [hash, loading]);
}
