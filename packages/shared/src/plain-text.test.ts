import { describe, expect, it } from "vitest";
import { toPlainText } from "./plain-text";

describe("toPlainText (owner rule: no * or other markdown marks, ever)", () => {
  it("removes bold and italic marks but keeps the words", () => {
    expect(toPlainText("**Aap ka decision:** Koi approval pending nahi hai (0).")).toBe("Aap ka decision: Koi approval pending nahi hai (0).");
    expect(toPlainText("*zaroori* baat aur __yeh__ bhi")).toBe("zaroori baat aur yeh bhi");
  });

  it("turns * and • bullets into dashes", () => {
    expect(toPlainText("* pehla\n  * doosra\n• teesra")).toBe("- pehla\n  - doosra\n- teesra");
  });

  it("drops heading marks, backticks and stray asterisks", () => {
    expect(toPlainText("## Clients\nID: `20ddf01d`\n***\nRate 5 * 3")).toBe("Clients\nID: 20ddf01d\n\nRate 5 x 3");
  });

  it("the real brief from 28 Nov comes out with no asterisk", () => {
    const brief = "Boss,\n\n**Dhyan dene wali baat: 2 errors aaye hain**\n- **[28 Nov 04:34] manager agent.error.** Usi minute";
    const out = toPlainText(brief);
    expect(out).not.toMatch(/[*`]/);
    expect(out).toBe("Boss,\n\nDhyan dene wali baat: 2 errors aaye hain\n- [28 Nov 04:34] manager agent.error. Usi minute");
  });

  it("leaves normal text, emoji and Urdu alone", () => {
    const t = "Ji bilkul, kaam ho jayega. 💛\nشکریہ";
    expect(toPlainText(t)).toBe(t);
  });
});
