import { describe, expect, it } from "vitest";
import { bigScreenLink, parseCode, parseLocation, playerLink } from "./session";

const PAGE = "https://example.test/reveillon/";

describe("party links", () => {
  it("round-trips the big screen link, with the key outside the query", () => {
    const url = new URL(bigScreenLink(PAGE, "ABCDE", "k-1"));
    expect(url.search).not.toContain("k-1");
    expect(parseLocation(url.search, url.hash)).toEqual({
      code: "ABCDE",
      isBigScreen: true,
      hostKey: "k-1",
    });
  });

  it("gives players no host key", () => {
    const url = new URL(playerLink(PAGE, "ABCDE"));
    expect(parseLocation(url.search, url.hash)).toEqual({
      code: "ABCDE",
      isBigScreen: false,
      hostKey: null,
    });
  });

  it("accepts a code typed in lower case and rejects anything else", () => {
    expect(parseCode(" abcde ")).toBe("ABCDE");
    expect(parseCode("AB")).toBeNull();
    expect(parseCode(null)).toBeNull();
  });
});
