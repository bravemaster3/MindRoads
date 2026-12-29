import { createContext } from "react-router";
import type { Accounts } from "./auth.ts";
import type { Settings } from "./config.ts";
import type { Database } from "./db.ts";
import type { Meaning } from "./meaning.ts";
import type { Post } from "./mail.ts";
import type { Store } from "./store.ts";

/** What the pages can use on the server. */
export interface Hub {
  settings: Settings;
  db: Database;
  store: Store;
  accounts: Accounts;
  /** Missing when the hub cannot send mail. */
  post: Post | undefined;
  /** Missing when its files are not there. Search then goes by words only. */
  meaning: Meaning | undefined;
}
export const hub = createContext<Hub>();
