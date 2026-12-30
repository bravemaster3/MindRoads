import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("pages/home.tsx"),
  route("road/:id", "pages/road.tsx"),
  route("road/:id/report", "pages/report.tsx"),
  route("road/:id/file", "pages/file.ts"),
  route("road/:id/changes", "pages/changes.tsx"),
  route("road/:id/suggest", "pages/suggest.tsx"),
  route("road/:id/suggestions/:suggestion", "pages/suggestion.tsx"),
  route("road/:id/:step", "pages/lesson.tsx"),
  route("sign-in", "pages/sign-in.tsx"),
  route("sign-in/confirm", "pages/confirm.tsx"),
  route("share", "pages/share.tsx"),
  route("account", "pages/account.tsx"),
  route("account/data", "pages/data.ts"),
  route("messages", "pages/messages.tsx"),
  route("moderate", "pages/moderate.tsx"),
  route("mail/stop", "pages/stop.tsx"),
  route("rules", "pages/rules.tsx"),
  route("privacy", "pages/privacy.tsx"),
  route("terms", "pages/terms.tsx"),
  route("*", "pages/missing.tsx"),
] satisfies RouteConfig;
