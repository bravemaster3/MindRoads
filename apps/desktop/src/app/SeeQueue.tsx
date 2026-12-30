import { useSyncExternalStore } from "react";
import { useT } from "../i18n.tsx";

/** Whether the list of everything that waits is open. Any page can open it. */
let open = false;
const listeners = new Set<() => void>();
export const showQueue = (next: boolean) => {
  open = next;
  for (const listener of listeners) listener();
};
export const useQueueOpen = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open,
  );

/** Behind every sentence that says that something has to wait. */
export const SeeQueue = () => {
  const { t } = useT();
  return (
    <button type="button" className="mr-link" onClick={() => showQueue(true)}>
      {t("queue.see")}
    </button>
  );
};
