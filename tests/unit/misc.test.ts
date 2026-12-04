import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, getKey, safeEqual } from "@/lib/crypto";
import { noteDownloadName } from "@/lib/pdf/note-file";
import { storagePaths } from "@/lib/storage/types";
import { pickDefaultModel } from "@/lib/ai/gemini";
import { fieldAnchorId } from "@/lib/schema/labels";

describe("crypto", () => {
  it("round-trips secrets with AES-GCM and detects tampering", () => {
    const enc = encryptSecret("AIzaSecretKey1234");
    expect(enc).not.toContain("AIza");
    expect(decryptSecret(enc)).toBe("AIzaSecretKey1234");
    const parts = enc.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join(":"))).toThrow();
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });

  it("accepts a base64 32-byte key or any long passphrase as ENCRYPTION_KEY", () => {
    const b64 = Buffer.alloc(32, 7).toString("base64");
    expect(getKey(b64).equals(Buffer.alloc(32, 7))).toBe(true);
    const pass = "Xk9#mPq2vL8$wRt5nB3@hJ6&cF1!dG4*";
    expect(getKey(pass)).toHaveLength(32);
    expect(getKey(pass).equals(getKey(pass))).toBe(true);
    expect(() => getKey("too-short")).toThrow(/at least 32/);
    expect(() => getKey("")).toThrow(/not set/);
  });
});

describe("file naming", () => {
  it("uses the spec's download name and storage path", () => {
    const s = { child: { firstName: "Dina", lastName: "O'Rosen" }, sessionDate: new Date("2026-11-02T00:00:00Z"), startTime: "09:05", version: 1 };
    expect(noteDownloadName(s)).toBe("ORosen_Dina_SEIT_Note_2026-11-02_0905.pdf");
    expect(noteDownloadName({ ...s, version: 2 })).toBe("ORosen_Dina_SEIT_Note_2026-11-02_0905_v2.pdf");
    const folder = storagePaths.sessionFolder("c1", "2026-11-02", "09:05", "s1");
    expect(storagePaths.pdfForSession(folder, 3)).toBe("children/c1/sessions/2026-11-02_0905_s1/note_v3.pdf");
  });
});

describe("model selection", () => {
  it("prefers the newest stable Flash model", () => {
    expect(pickDefaultModel(["gemini-2.0-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"])).toBe("gemini-2.5-flash");
    expect(pickDefaultModel(["gemini-flash-latest", "gemini-2.5-pro"])).toBe("gemini-flash-latest");
  });
});

describe("checklist anchors", () => {
  it("maps AI field paths to form anchors", () => {
    expect(fieldAnchorId("support_given.degree")).toBe("field-support_given-degree");
    expect(fieldAnchorId("goals_addressed[1].progress")).toBe("field-goals_addressed-1-progress");
    expect(fieldAnchorId("child_outcome.foo")).toBe("field-child_outcome");
  });
});
