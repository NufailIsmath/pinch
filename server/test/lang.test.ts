import { describe, expect, it } from "vitest";
import { heuristicIntent } from "../src/ai/intent.js";
import { scriptOf, withEnglish } from "../src/lib/lang.js";

describe("Sinhala and Tamil requests", () => {
  it("tells the scripts apart", () => {
    expect(scriptOf("පීසා ඕන")).toBe("si");
    expect(scriptOf("பீட்சா வேண்டும்")).toBe("ta");
    expect(scriptOf("pizza 2000")).toBeNull();
  });

  it("understands common searches without an AI key", () => {
    expect(heuristicIntent(withEnglish("පීසා දීමනා"), 5)).toMatchObject({ categories: ["restaurants"], keywords: ["pizza"] });
    expect(heuristicIntent(withEnglish("மளிகை சலுகைகள்"), 5).categories).toEqual(["groceries"]);
    expect(heuristicIntent(withEnglish("කෝපි"), 5).categories).toEqual(["cafes"]);
    expect(withEnglish("pizza")).toBe("pizza");
  });
});
