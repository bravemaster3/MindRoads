import { expect, it } from "vitest";
import { proxies, visitorOf } from "./address.ts";

const isProxy = proxies(["10.0.0.0/8", "::1"]);

it("believes only our own proxy about who is asking", () => {
  expect(visitorOf("203.0.113.9", "198.51.100.1", isProxy)).toBe("203.0.113.9");
  expect(visitorOf("10.0.0.2", "198.51.100.1", isProxy)).toBe("198.51.100.1");
  expect(visitorOf("::ffff:10.0.0.2", "198.51.100.1, 10.0.0.9", isProxy)).toBe("198.51.100.1");
});
it("ignores what the visitor wrote in front", () => {
  expect(visitorOf("10.0.0.2", "1.2.3.4, 198.51.100.1", isProxy)).toBe("198.51.100.1");
  expect(visitorOf("10.0.0.2", "nonsense", isProxy)).toBe("10.0.0.2");
});
it("does not start with a list it cannot read", () => {
  expect(() => proxies(["the proxy"])).toThrow("TRUSTED_PROXIES");
});
