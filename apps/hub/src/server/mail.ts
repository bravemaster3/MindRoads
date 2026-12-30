import { createTransport } from "nodemailer";
import { APP_NAME, createTranslator } from "@mindroads/i18n";
import { LINK_MINUTES } from "./auth.ts";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** The address that ends these mails with one press. */
  stop?: string;
}
export type Post = (mail: Mail) => Promise<void>;

export const mailer = (url: string, from: string): Post => {
  const post = createTransport(url);
  return async ({ to, subject, text, stop }) => {
    await post.sendMail({
      from,
      to,
      subject,
      text,
      ...(stop
        ? {
            headers: {
              "List-Unsubscribe": `<${stop}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          }
        : {}),
    });
  };
};

/** The mail with the link that signs in. Nobody is known yet, so it speaks both languages. */
export const linkMail = (to: string, link: string): Mail => {
  const [en, fr] = [createTranslator("en").t, createTranslator("fr").t];
  return {
    to,
    subject: en("hub.mail.subject", { name: APP_NAME }),
    text: [en, fr]
      .map((t) => t("hub.mail.text", { name: APP_NAME, link, minutes: LINK_MINUTES }))
      .join("\n\n---\n\n"),
  };
};
