import type { ActionFunctionArgs } from "react-router";
import { hub } from "../server/context.ts";
import type { Profile } from "../server/sharing.ts";
import { closeWish, dropWish, wish } from "../server/wishes.ts";
import { named, textOf } from "./server.ts";

/** What the buttons under a lesson do with a comment. False when it was another button. */
export const actOnWish = async (
  asked: ActionFunctionArgs,
  form: FormData,
  profile: Profile,
  about: { keeper: string; roadmap: string; step: string; path: string },
): Promise<boolean> => {
  const { db } = asked.context.get(hub);
  const id = textOf(form, "wish");
  switch (textOf(form, "do")) {
    case "wish":
      await wish(db, await named(asked, profile, form), { ...about, body: textOf(form, "body") });
      return true;
    case "wishDrop":
      await dropWish(db, profile.id, id);
      return true;
    case "wishDone":
      await closeWish(db, profile.id, id, "done");
      return true;
    case "wishDeclined":
      await closeWish(db, profile.id, id, "declined");
      return true;
    default:
      return false;
  }
};
