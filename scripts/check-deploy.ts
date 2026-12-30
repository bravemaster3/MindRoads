/**
 * Tries the deployment files as they are: builds the images, starts everything, shares a roadmap,
 * makes a backup, puts it into a second, empty set, and compares. Needs Docker. It uses its own
 * names and removes only what it made.
 */
import { spawnSync } from "node:child_process";
import { sameContent, writeRoadmapFile, type Content } from "../packages/format/src/index.ts";
import { examples } from "../apps/desktop/src/examples/index.ts";

const HUB = "http://localhost:4280";
const env = {
  ...process.env,
  HUB_URL: HUB,
  // Not the port of a hub that may run here.
  HUB_PORT: "4282",
  CONTACT_NAME: "Test",
  CONTACT_EMAIL: "test@example.org",
  SMTP_URL: "smtp://mail:1025",
  MAIL_FROM: "hub@example.org",
  EMAIL_SIGN_IN: "true",
  BACKUP_KEY: "only for this check",
  SERVICE_PASSWORD_64_POSTGRES: "onlyforthischeck",
  SERVICE_REALBASE64_64_SESSION: "only for this check, with 32 letters or more",
  // Git Bash must not turn paths inside the containers into Windows paths.
  MSYS_NO_PATHCONV: "1",
};
const docker = (args: string[], input?: Buffer) => {
  const done = spawnSync("docker", args, { env, input, maxBuffer: 1e9 });
  if (done.status !== 0)
    throw new Error(`docker ${args.join(" ")}\n${String(done.stdout)}\n${String(done.stderr)}`);
  return done.stdout;
};
const set = (name: string) => {
  const files = ["-p", name, "-f", "infra/compose.yaml", "-f", "infra/compose.test.yaml"];
  return (...args: string[]) => docker(["compose", ...files, ...args]);
};
const say = (text: string) => console.log(`${(performance.now() / 1000).toFixed(0)} s: ${text}`);
const must = (right: boolean, what: string) => {
  if (!right) throw new Error(`wrong: ${what}`);
  say(what);
};

/** As a proxy does: asks until the hub says that it is ready. */
const ready = async () => {
  for (let tries = 0; tries < 60; tries += 1) {
    if (
      await fetch(`${HUB}/readyz`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("the hub did not get ready");
};
const signIn = async (): Promise<string> => {
  const asked = await fetch(`${HUB}/sign-in`, {
    method: "POST",
    headers: { origin: HUB },
    body: new URLSearchParams({ email: "ada@example.org", age: "on" }),
  });
  must(asked.ok, "the link was asked for");
  const text = await (await fetch("http://localhost:4281/view/latest.txt")).text();
  const token = /token=([\w%-]+)/.exec(text)?.[1];
  const answer = await fetch(
    `${HUB}/api/auth/magic-link/verify?token=${token}&callbackURL=/account`,
    { redirect: "manual" },
  );
  const cookie = answer.headers.getSetCookie().map((c) => c.split(";")[0]);
  must(cookie.length > 0, "the mail came, and its link signs in");
  return cookie.join("; ");
};
const share = async (cookie: string, content: Content) => {
  const form = new FormData();
  form.set("file", new Blob([await writeRoadmapFile(content)]), "road.mindroad");
  for (const [k, v] of Object.entries({ name: "Ada", message: "First", agree: "on" }))
    form.set(k, v);
  const done = await fetch(`${HUB}/share`, {
    method: "POST",
    headers: { origin: HUB, cookie },
    body: form,
    redirect: "manual",
  });
  must(done.headers.get("location") === `/road/${content.roadmap.id}`, "a roadmap was shared");
};
const same = async (content: Content) => {
  const found = await fetch(`${HUB}/api/v1/roadmaps/${content.roadmap.id}`);
  const { content: got } = (await found.json()) as { content: Content };
  return sameContent(got, content);
};

const [first, second] = [set("mindroads-check-1"), set("mindroads-check-2")];
// Left over from a run that was stopped.
first("down", "-v");
second("down", "-v");
try {
  first("build");
  say("the images were built");
  first("up", "-d", "--wait", "hub", "mail");
  const content = await examples.piano();
  await share(await signIn(), content);
  must(await same(content), "it can be read again");
  first("restart", "hub");
  await ready();
  must(await same(content), "it is still there after a restart");
  first("run", "--rm", "migrate");
  say("the database can be prepared a second time");

  // "run" and not "up", so that no nightly one is made at the same moment.
  const made = String(first("run", "--rm", "backup", "backup.sh", "now"));
  const file = /backup made: (\S+)/.exec(made)![1]!;
  const bytes = first("run", "--rm", "-T", "backup", "cat", `/backups/${file}`);
  must(!bytes.includes("ada@example.org") && bytes.length > 10_000, "a backup was made, encrypted");
  let refused = false;
  try {
    first("run", "--rm", "backup", "restore.sh", `/backups/${file}`);
  } catch (error) {
    refused = String(error).includes("already something");
  }
  must(refused, "it is not put over a hub that is in use");
  first("stop");

  second("up", "-d", "--wait", "postgres");
  docker(
    [
      "run",
      "--rm",
      "-i",
      "-v",
      "mindroads-check-2_backups:/backups",
      "mindroads-check-1-backup",
      "bash",
      "-c",
      `cat > /backups/${file}`,
    ],
    bytes,
  );
  second("run", "--rm", "backup", "restore.sh", `/backups/${file}`);
  second("up", "-d", "--wait", "hub", "mail");
  await ready();
  must(await same(content), "everything is back on an empty server");
} finally {
  first("down", "-v", "--rmi", "local");
  second("down", "-v", "--rmi", "local");
}
