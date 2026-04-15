import { describe, it, expect } from "vitest";
import { detectTextInput, parseEscapedBytes } from "./detector";

describe("detectTextInput", () => {
  describe("empty / too short", () => {
    it("returns no-op result for empty string", () => {
      const r = detectTextInput("");
      expect(r.detected).toBe(false);
      expect(r.ready).toBe(false);
      expect(r.error).toBeNull();
    });

    it("returns error for input shorter than 4 hex chars", () => {
      const r = detectTextInput("ac");
      expect(r.ready).toBe(false);
      expect(r.error).toMatch(/too short/i);
    });
  });

  describe("valid hex input", () => {
    it("detects valid hex starting with aced", () => {
      const r = detectTextInput("aced0005");
      expect(r.ready).toBe(true);
      expect(r.inputType).toBe("hex_string");
      expect(r.error).toBeNull();
    });

    it("accepts uppercase hex", () => {
      const r = detectTextInput("ACED0005");
      expect(r.ready).toBe(true);
      expect(r.inputType).toBe("hex_string");
    });

    it("accepts mixed case hex", () => {
      const r = detectTextInput("AcEd0005");
      expect(r.ready).toBe(true);
      expect(r.inputType).toBe("hex_string");
    });

    it("strips whitespace before validating", () => {
      const r = detectTextInput("ac ed 00 05");
      expect(r.ready).toBe(true);
      expect(r.inputType).toBe("hex_string");
    });

    it("strips newlines before validating", () => {
      const r = detectTextInput("aced\n0005\n7400\n04");
      expect(r.ready).toBe(true);
      expect(r.inputType).toBe("hex_string");
    });

    it("reports correct byte count", () => {
      const r = detectTextInput("aced0005");
      expect(r.byteCount).toBe(4);
    });

    it("reports correct byte count for longer input", () => {
      const r = detectTextInput("aced000574000441424344");
      expect(r.byteCount).toBe(11);
    });
  });

  describe("invalid hex input", () => {
    it("returns error when hex doesn't start with Java magic aced", () => {
      const r = detectTextInput("deadbeef");
      expect(r.ready).toBe(false);
      expect(r.error).toMatch(/aced/i);
      expect(r.error).toMatch(/dead/i);
    });

    it("returns error for non-hex characters", () => {
      const r = detectTextInput("aced zzzz");
      expect(r.ready).toBe(false);
      expect(r.error).toMatch(/non-hex/i);
    });

    it("returns error for odd-length hex string", () => {
      const r = detectTextInput("aced0");
      expect(r.ready).toBe(false);
      expect(r.error).toMatch(/odd/i);
    });

    it("distinguishes non-hex characters from odd-length error", () => {
      const non_hex = detectTextInput("aced00zz");
      const odd_len = detectTextInput("aced0");
      expect(non_hex.error).not.toBe(odd_len.error);
    });
  });

  describe("output value (hex string for the JAR)", () => {
    it("returns hex string with whitespace stripped", () => {
      const r = detectTextInput("ac ed 00 05");
      expect(r.value).toBe("aced0005");
    });

    it("returns lowercase hex string", () => {
      const r = detectTextInput("ACED0005");
      expect(r.value).toBe("aced0005");
    });
  });

  describe("escaped binary format (\\xNN + literal ASCII)", () => {
    it("detects valid escaped input starting with \\xac\\xed", () => {
      const r = detectTextInput("\\xac\\xed\\x00\\x05");
      expect(r.detected).toBe(true);
      expect(r.ready).toBe(true);
      expect(r.inputType).toBe("hex_string");
      expect(r.error).toBeNull();
    });

    it("converts escaped input to a hex string", () => {
      const r = detectTextInput("\\xac\\xed\\x00\\x05");
      expect(r.value).toBe("aced0005");
    });

    it("handles mixed \\xNN and literal ASCII characters", () => {
      // \xac\xed\x00\x05sr  →  [0xAC,0xED,0x00,0x05,0x73,0x72]
      const r = detectTextInput("\\xac\\xed\\x00\\x05sr");
      expect(r.ready).toBe(true);
      expect(r.value).toBe("aced000573 72".replace(/\s/g, ""));
      expect(r.byteCount).toBe(6);
    });

    it("returns correct byte count for escaped input", () => {
      const r = detectTextInput("\\xac\\xed\\x00\\x05");
      expect(r.byteCount).toBe(4);
    });

    it("returns error when escaped input doesn't start with Java magic", () => {
      const r = detectTextInput("\\xde\\xad\\xbe\\xef");
      expect(r.ready).toBe(false);
      expect(r.error).toMatch(/aced/i);
    });

    it("strips actual newlines from escaped input (word-wrap artifacts)", () => {
      const r = detectTextInput("\\xac\\xed\n\\x00\\x05");
      expect(r.ready).toBe(true);
      expect(r.value).toBe("aced0005");
    });

    it("handles \\n escape sequence as byte 0x0A", () => {
      const r = detectTextInput("\\xac\\xed\\x00\\x05\\n");
      expect(r.ready).toBe(true);
      expect(r.value).toBe("aced00050a");
    });

    it("handles \\\\ escape sequence as byte 0x5C", () => {
      const r = detectTextInput("\\xac\\xed\\x00\\x05\\\\");
      expect(r.ready).toBe(true);
      expect(r.value).toBe("aced00055c");
    });

    it("returns error for invalid \\x escape (non-hex digits)", () => {
      const r = detectTextInput("\\xac\\xed\\xgg");
      expect(r.ready).toBe(false);
      expect(r.error).toMatch(/invalid.*escape|\\xgg/i);
    });

    it("accepts the real-world sample LogInstanceBeanDTO prefix", () => {
      // First 8 bytes of the sample: \xac\xed\x00\x05sr\x00*
      const sample = "\\xac\\xed\\x00\\x05sr\\x00*";
      const r = detectTextInput(sample);
      expect(r.ready).toBe(true);
      expect(r.value.startsWith("aced0005")).toBe(true);
      expect(r.byteCount).toBe(8);
    });
  });
});

describe("parseEscapedBytes", () => {
  it("returns empty array for empty string", () => {
    const r = parseEscapedBytes("");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) expect(r.bytes.length).toBe(0);
  });

  it("parses \\xNN hex escapes", () => {
    const r = parseEscapedBytes("\\xac\\xed");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) {
      expect(r.bytes[0]).toBe(0xac);
      expect(r.bytes[1]).toBe(0xed);
    }
  });

  it("parses literal ASCII characters", () => {
    const r = parseEscapedBytes("sr");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) {
      expect(r.bytes[0]).toBe(0x73); // 's'
      expect(r.bytes[1]).toBe(0x72); // 'r'
    }
  });

  it("parses mixed \\xNN and literal ASCII", () => {
    const r = parseEscapedBytes("\\xac\\xed\\x00\\x05sr");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) {
      expect(Array.from(r.bytes)).toEqual([0xac, 0xed, 0x00, 0x05, 0x73, 0x72]);
    }
  });

  it("parses \\n as 0x0A", () => {
    const r = parseEscapedBytes("\\n");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) expect(r.bytes[0]).toBe(0x0a);
  });

  it("parses \\r as 0x0D", () => {
    const r = parseEscapedBytes("\\r");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) expect(r.bytes[0]).toBe(0x0d);
  });

  it("parses \\t as 0x09", () => {
    const r = parseEscapedBytes("\\t");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) expect(r.bytes[0]).toBe(0x09);
  });

  it("parses \\\\ as 0x5C", () => {
    const r = parseEscapedBytes("\\\\");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) expect(r.bytes[0]).toBe(0x5c);
  });

  it("strips actual newline characters (word-wrap artifacts)", () => {
    const r = parseEscapedBytes("\\xac\n\\xed");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) expect(Array.from(r.bytes)).toEqual([0xac, 0xed]);
  });

  it("returns error for invalid \\x escape", () => {
    const r = parseEscapedBytes("\\xgg");
    expect("error" in r).toBe(true);
  });

  it("returns error for truncated \\x escape at end of string", () => {
    const r = parseEscapedBytes("\\x");
    expect("error" in r).toBe(true);
  });

  it("returns error for unknown escape sequence", () => {
    const r = parseEscapedBytes("\\q");
    expect("error" in r).toBe(true);
  });

  it("accepts the * character (0x2A) as literal ASCII", () => {
    const r = parseEscapedBytes("\\x00*");
    expect("bytes" in r).toBe(true);
    if ("bytes" in r) expect(Array.from(r.bytes)).toEqual([0x00, 0x2a]);
  });
});
