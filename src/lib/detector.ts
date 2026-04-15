export interface DetectionResult {
  /** True if input was non-empty and we made a determination */
  detected: boolean;
  /** True if input is valid and ready to send to SerializationDumper */
  ready: boolean;
  /** Input type, only set when ready === true */
  inputType: "hex_string" | null;
  /** Hex string with whitespace stripped and lowercased, ready to pass as arg */
  value: string;
  /** Number of bytes represented, only set when ready === true */
  byteCount: number | null;
  /** Human-readable error, only set when detected && !ready */
  error: string | null;
}

const JAVA_MAGIC = "aced";
const JAVA_MAGIC_BYTES: [number, number] = [0xac, 0xed];

type ParsedBytes = { bytes: Uint8Array } | { error: string };

/**
 * Parse a Python/C-style escaped binary string (\xNN + literal ASCII) into bytes.
 * Actual newline/carriage-return characters are stripped (word-wrap artifacts).
 * Supported escapes: \xNN  \n  \r  \t  \a  \b  \f  \v  \\  \'  \"
 */
export function parseEscapedBytes(raw: string): ParsedBytes {
  // Strip actual newline/CR — these are word-wrap artifacts, not data
  const s = raw.replace(/[\r\n]/g, "");

  const bytes: number[] = [];
  let i = 0;

  while (i < s.length) {
    if (s[i] !== "\\") {
      const code = s.charCodeAt(i);
      bytes.push(code);
      i++;
      continue;
    }

    // Backslash escape
    const next = s[i + 1];
    if (next === undefined) {
      return { error: "Trailing backslash at end of input." };
    }

    switch (next) {
      case "x": {
        const hex = s.slice(i + 2, i + 4);
        if (hex.length < 2 || !/^[0-9a-fA-F]{2}$/.test(hex)) {
          return { error: `Invalid hex escape '\\x${hex}' at position ${i}.` };
        }
        bytes.push(parseInt(hex, 16));
        i += 4;
        break;
      }
      case "n":  bytes.push(0x0a); i += 2; break;
      case "r":  bytes.push(0x0d); i += 2; break;
      case "t":  bytes.push(0x09); i += 2; break;
      case "a":  bytes.push(0x07); i += 2; break;
      case "b":  bytes.push(0x08); i += 2; break;
      case "f":  bytes.push(0x0c); i += 2; break;
      case "v":  bytes.push(0x0b); i += 2; break;
      case "\\":  bytes.push(0x5c); i += 2; break;
      case "'":  bytes.push(0x27); i += 2; break;
      case '"':  bytes.push(0x22); i += 2; break;
      default:
        return { error: `Unknown escape sequence '\\${next}' at position ${i}.` };
    }
  }

  return { bytes: new Uint8Array(bytes) };
}

export function detectTextInput(raw: string): DetectionResult {
  const empty: DetectionResult = {
    detected: false,
    ready: false,
    inputType: null,
    value: "",
    byteCount: null,
    error: null,
  };

  if (!raw.trim()) return empty;

  // --- Path 1: escaped binary format (\xNN + literal ASCII) ---
  if (raw.includes("\\x")) {
    const parsed = parseEscapedBytes(raw);
    if ("error" in parsed) {
      return { ...empty, detected: true, error: parsed.error };
    }
    const { bytes } = parsed;
    if (bytes.length < 2) {
      return {
        ...empty,
        detected: true,
        error: "Too short to be valid Java serialized data (minimum 2 bytes).",
      };
    }
    if (bytes[0] !== JAVA_MAGIC_BYTES[0] || bytes[1] !== JAVA_MAGIC_BYTES[1]) {
      const found = bytes[0].toString(16).padStart(2, "0") +
                    bytes[1].toString(16).padStart(2, "0");
      return {
        ...empty,
        detected: true,
        error: `Not Java serialized data. Data starts with '${found}' but Java serialization magic is '${JAVA_MAGIC}' (0xACED).`,
      };
    }
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return {
      detected: true,
      ready: true,
      inputType: "hex_string",
      value: hex,
      byteCount: bytes.length,
      error: null,
    };
  }

  // --- Path 2: plain hex string ---
  const hex = raw.replace(/\s/g, "").toLowerCase();

  if (hex.length < 4) {
    return {
      ...empty,
      detected: true,
      error: "Too short to be valid Java serialized data (minimum 4 hex chars / 2 bytes).",
    };
  }

  // Check for non-hex characters before checking length parity
  if (!/^[0-9a-f]+$/.test(hex)) {
    return {
      ...empty,
      detected: true,
      error: "Contains non-hex characters. Input must be a hexadecimal string (0–9, a–f).",
    };
  }

  // Odd number of hex chars = incomplete byte
  if (hex.length % 2 !== 0) {
    return {
      ...empty,
      detected: true,
      error: `Odd number of hex characters (${hex.length}). Each byte requires exactly 2 hex digits.`,
    };
  }

  // Must start with Java serialization magic bytes
  if (!hex.startsWith(JAVA_MAGIC)) {
    const found = hex.slice(0, 4);
    return {
      ...empty,
      detected: true,
      error: `Not Java serialized data. Hex stream starts with '${found}' but Java serialization magic is '${JAVA_MAGIC}' (0xACED).`,
    };
  }

  return {
    detected: true,
    ready: true,
    inputType: "hex_string",
    value: hex,
    byteCount: hex.length / 2,
    error: null,
  };
}
