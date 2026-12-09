import { useCallback, type Dispatch, type SetStateAction } from "react";

interface UseShellNavArgs {
  setShellSection: Dispatch<SetStateAction<string>>;
  setActiveFolderId: Dispatch<SetStateAction<number | null>>;
  setNavOpen: Dispatch<SetStateAction<boolean>>;
}

/** Navigation handlers for the Drive shell sidebar/drawer. */
export function useShellNav({ setShellSection, setActiveFolderId, setNavOpen }: UseShellNavArgs) {
  const handleNavSelect = useCallback(
    (id: string) => {
      setShellSection(id);
      setActiveFolderId(null);
      setNavOpen(false);
    },
    [setShellSection, setActiveFolderId, setNavOpen]
  );

  return { handleNavSelect };
}
