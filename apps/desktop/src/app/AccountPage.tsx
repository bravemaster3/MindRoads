import { Button, Notice } from "@mindroads/ui";
import { useId, useState } from "react";
import { hubLink } from "../host.ts";
import { useT } from "../i18n.tsx";
import {
  chooseHub,
  chooseOnline,
  lookWho,
  signIn,
  signOut,
  stopSignIn,
  useAccount,
} from "./account.ts";

export const AccountProblem = () => {
  const { t } = useT();
  const { problem } = useAccount();
  if (!problem) return null;
  return (
    <Notice tone="error">
      <p>{problem === "late" ? t("account.late") : t("account.problem", { reason: problem })}</p>
    </Notice>
  );
};

/** Signing in happens in the browser. Here is only the code to compare. */
export const SignIn = () => {
  const { t } = useT();
  const { code } = useAccount();
  if (!code)
    return (
      <Button kind="primary" onClick={() => void signIn()}>
        {t("account.in")}
      </Button>
    );
  return (
    <div role="status" className="mr-account-code">
      <p>{t("account.waiting")}</p>
      <strong>{code}</strong>
      <Button onClick={stopSignIn}>{t("account.stop")}</Button>
    </div>
  );
};

const Online = () => {
  const { t } = useT();
  const { hub, online, keeping } = useAccount();
  return (
    <section className="mr-card-plain mr-account">
      <h2>{t("account.online")}</h2>
      <p>{t("account.onlineWhat")}</p>
      {online === null ? (
        <div className="mr-account-row">
          <Button kind="primary" onClick={() => chooseOnline(true)}>
            {t("account.onlineYes")}
          </Button>
          <Button onClick={() => chooseOnline(false)}>{t("account.onlineNo")}</Button>
        </div>
      ) : (
        <>
          <label className="mr-account-check">
            <input
              type="checkbox"
              checked={online}
              onChange={(e) => chooseOnline(e.target.checked)}
            />
            {t("account.onlineKeep")}
          </label>
          <p role="status">
            {t(!online ? "account.offNote" : keeping ? "account.keeping" : "account.kept")}
          </p>
          <Button onClick={() => void hubLink.open(hub, "/mine")}>{t("account.look")}</Button>
        </>
      )}
    </section>
  );
};

const Address = () => {
  const { t } = useT();
  const id = useId();
  const { hub } = useAccount();
  const [typed, setTyped] = useState(hub);
  const [wrong, setWrong] = useState(false);
  return (
    <details>
      <summary>{t("account.other")}</summary>
      <form
        className="mr-account"
        onSubmit={(e) => {
          e.preventDefault();
          setWrong(!chooseHub(typed));
        }}
      >
        <p>{t("account.otherWhat")}</p>
        <label htmlFor={id}>{t("share.hub")}</label>
        <input
          id={id}
          value={typed}
          inputMode="url"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
        />
        <Button type="submit">{t("account.use")}</Button>
        {wrong && <Notice tone="error">{t("share.address")}</Notice>}
      </form>
    </details>
  );
};

export const AccountPage = () => {
  const { t } = useT();
  const { hub, person, problem } = useAccount();
  return (
    <main className="mr-page">
      <h1 className="mr-display">{t("account.title")}</h1>
      <AccountProblem />
      {person ? (
        <div className="mr-pair">
          <section className="mr-card-plain mr-account">
            <h2>{person.name ?? person.email}</h2>
            {person.name && <p>{person.email}</p>}
            {person.news > 0 && <p>{t("account.news", { count: person.news })}</p>}
            <div className="mr-account-row">
              {person.news > 0 && (
                <Button kind="primary" onClick={() => void hubLink.open(hub, "/messages")}>
                  {t("account.readNews")}
                </Button>
              )}
              <Button onClick={() => void hubLink.open(hub, "/account")}>
                {t("account.manage")}
              </Button>
              <Button onClick={() => void signOut()}>{t("account.out")}</Button>
            </div>
          </section>
          <Online />
        </div>
      ) : (
        <section className="mr-card-plain mr-account">
          <h2>{t("account.why")}</h2>
          <ul>
            <li>{t("account.whyRead")}</li>
            <li>{t("account.whyShare")}</li>
            <li>{t("account.whyTogether")}</li>
          </ul>
          <p>{t("account.note")}</p>
          {person === undefined && problem ? (
            <Button onClick={() => void lookWho()}>{t("account.again")}</Button>
          ) : (
            <SignIn />
          )}
        </section>
      )}
      <Address key={hub} />
    </main>
  );
};
