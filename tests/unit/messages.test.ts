import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import hi from "../../messages/hi.json";

const flatten = (value: object, prefix = ""): [string, string][] =>
  Object.entries(value).flatMap(([key, child]) =>
    typeof child === "string" ? [[prefix + key, child] as [string, string]] : flatten(child, `${prefix}${key}.`),
  );
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort();

describe("Hindi covers everything English does", () => {
  const english = new Map(flatten(en));
  const hindi = new Map(flatten(hi));

  it("has the same keys", () => {
    expect([...hindi.keys()].sort()).toEqual([...english.keys()].sort());
  });

  it("uses the same placeholders and leaves nothing empty", () => {
    for (const [key, text] of english) {
      expect(placeholders(hindi.get(key) ?? ""), key).toEqual(placeholders(text));
      expect(hindi.get(key)?.trim(), key).toBeTruthy();
    }
  });
});
