import { describe, expect, it } from "vitest";
import { extractJsonObject } from "../src/vision";

describe("extractJsonObject", () => {
  const json = '{"merchantName":"Cafe","items":[]}';
  
  it("skips a stray brace in surrounding prose", () => {
    expect(extractJsonObject(`Here it is {as requested}: ${json}`)).toEqual(JSON.parse(json));
  });

});