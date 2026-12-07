import { useCallback, type Dispatch, type SetStateAction } from "react";

interface UseShellNavArgs {
  setShellSection: Dispatch<SetStateAction<string>>;
  setActiveFolderId: Dispatch<SetStateAction<number | null>>;
  setNavOpen: Dispatch<SetStateAction<boolean>>;
  triggerToast: (message: string, type?: "success" | "error" | "info") => void;
}

/** Navigation handlers for the Drive shell sidebar/drawer. */
export function useShellNav({ setShellSection, setActiveFolderId, setNavOpen, triggerToast }: UseShellNavArgs) {
  const handleNavSelect = useCallback(
    (id: string) => {
      setShellSection(id);
      setActiveFolderId(null);
      setNavOpen(false);
    },
    [setShellSection, setActiveFolderId, setNavOpen]
  );

  const handleNavUnavailable = useCallback(
    (label: string) => {
      setNavOpen(false);
      triggerToast(`${label} is not available yet — that section needs a backend that does not exist yet.`, "info");
    },
    [setNavOpen, triggerToast]
  );

  return { handleNavSelect, handleNavUnavailable };
}
