import {
  Form,
  data,
  useActionData,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { allow, waiting } from "../../server/apps.ts";
import { hub } from "../../server/context.ts";
import { Metro } from "../layout.tsx";
import { signedIn, textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

/** The app on a computer asks to be connected. The person signs in first, then says yes. */
export const loader = async (asked: LoaderFunctionArgs) => {
  const { email } = await signedIn(asked);
  const code = new URL(asked.request.url).searchParams.get("code") ?? "";
  return { email, code, name: await waiting(asked.context.get(hub).db, code) };
};
export const action = async (asked: ActionFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const code = textOf(await asked.request.formData(), "code");
  const done = await allow(asked.context.get(hub).db, code, profile.id);
  return data({ done }, { status: done ? 200 : 410 });
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.connect"));

export default function Connect() {
  const { t } = useT();
  const { email, code, name } = useLoaderData<typeof loader>();
  const done = useActionData<typeof action>()?.done;
  return (
    <div className="hub-page hub-split">
      <div className="hub-split-art">
        <Metro />
      </div>
      <div className="hub-split-form">
        <h1>{t(done ? "hub.connected" : "hub.connect")}</h1>
        {done ? (
          <p role="status">{t("hub.connectedNote")}</p>
        ) : !name || done === false ? (
          <p role="alert" className="hub-note">
            {t("hub.connectLate")}
          </p>
        ) : (
          <>
            <p>{t("hub.connectNote", { name, email })}</p>
            <p className="hub-code">{code}</p>
            <p>{t("hub.connectCheck")}</p>
            <Form method="post">
              <input type="hidden" name="code" value={code} />
              <button className="mr-button" data-kind="primary">
                {t("hub.connectYes")}
              </button>
            </Form>
          </>
        )}
      </div>
    </div>
  );
}
