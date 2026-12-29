import { createContext } from "react";
/** The state words the page already says once (pageState.tsx); a card leaves these out. Empty off the tab and from 640 px. */
export const PageStateSaid = createContext<readonly string[]>([]);
