import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { useBlocker } from "react-router";

export function useDraftGuard({ snapshot, busy }) {
  const baselineRef = useRef(snapshot);
  const dirtyRef = useRef(false);
  const busyRef = useRef(busy);

  useLayoutEffect(() => {
    dirtyRef.current = snapshot !== baselineRef.current;
    busyRef.current = busy;
  }, [snapshot, busy]);

  const shouldBlock = useCallback(
    () => dirtyRef.current || busyRef.current,
    [],
  );

  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    function beforeUnload(event) {
      if (!dirtyRef.current && !busyRef.current) return;

      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", beforeUnload);

    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);

  const markSaved = useCallback((savedSnapshot) => {
    baselineRef.current = savedSnapshot;
    dirtyRef.current = false;
    busyRef.current = false;
  }, []);

  return { blocker, markSaved };
}