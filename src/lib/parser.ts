import type { ParsedField, ParsedSection, ParsedStream } from "./types";

interface Token {
  indent: number;
  label: string;
  value: string | null;
  hex: string | null;
}

function parseLine(raw: string): Token {
  const stripped = raw.replace(/\r$/, "");
  const trimmed = stripped.trimStart();
  if (!trimmed) return { indent: 0, label: "", value: null, hex: null };

  const indent = Math.floor((stripped.length - trimmed.length) / 2);

  // "newHandle 0x..."
  if (trimmed.startsWith("newHandle ")) {
    return { indent, label: "newHandle", value: trimmed.slice(10), hex: null };
  }

  const parts = trimmed.split(" - ");

  if (parts.length === 1) {
    return { indent, label: parts[0], value: null, hex: null };
  }

  if (parts.length === 2) {
    return { indent, label: parts[0], value: parts[1], hex: null };
  }

  // 3+ parts: last is hex, middle is semantic value
  const label = parts[0];
  const hex = parts[parts.length - 1];
  const value = parts.slice(1, parts.length - 1).join(" - ");
  return { indent, label, value, hex };
}

function tokenize(raw: string): Token[] {
  return raw
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map(parseLine);
}

let sectionCounter = 0;
// handle number (decimal string) → type descriptor (e.g. "Ljava/lang/Long;")
// Built by a pre-scan of all tokens before parsing begins; reset each call.
let handleRegistry = new Map<string, string>();
// handle number (decimal string) → resolved string value of a serialized object.
// Populated at runtime as resolveValue encounters TC_STRING / TC_OBJECT wrappers
// that have a newHandle.  TC_REFERENCE in value position looks up this registry
// to return the real value instead of a "ref #N" placeholder.
let objectValueRegistry = new Map<string, string>();

function makeId(): string {
  return `section-${++sectionCounter}`;
}

/**
 * Pre-scan tokens to populate handleRegistry.
 * For every TC_STRING that (a) has a newHandle child and (b) contains a Value
 * that looks like a Java type descriptor, record handle → descriptor.
 * This lets className1 TC_REFERENCE back-refs be resolved to their class name.
 */
function buildHandleRegistry(tokens: Token[]): void {
  handleRegistry = new Map();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].label !== "TC_STRING") continue;
    const tsIndent = tokens[i].indent;
    let handle: string | null = null;
    let descriptor: string | null = null;
    let j = i + 1;
    while (j < tokens.length && tokens[j].indent > tsIndent) {
      if (tokens[j].label === "newHandle" && tokens[j].value != null) {
        const hex = tokens[j].value!.replace(/\s+/g, "").replace(/^0x/i, "");
        if (hex) handle = String(parseInt(hex, 16));
      }
      if (tokens[j].label === "Value" && tokens[j].value != null) {
        const v = tokens[j].value!;
        if (v.startsWith("L") || v.startsWith("[")) descriptor = v;
      }
      j++;
    }
    if (handle && descriptor) handleRegistry.set(handle, descriptor);
  }
}

// Java simple wrapper class names — resolved to their primitive value
const JAVA_WRAPPERS = new Set([
  "java.lang.Long",
  "java.lang.Integer",
  "java.lang.Short",
  "java.lang.Byte",
  "java.lang.Boolean",
  "java.lang.Float",
  "java.lang.Double",
  "java.lang.Character",
  "java.lang.String",
  "java.lang.Number",
]);

// ---------------------------------------------------------------------------
// Low-level helpers
// ---------------------------------------------------------------------------

/**
 * Consume all tokens strictly inside a block (indent > baseIndent).
 */
function skipBlock(tokens: Token[], i: number, baseIndent: number): number {
  while (i < tokens.length && tokens[i].indent > baseIndent) i++;
  return i;
}

/**
 * Read the className block and return the class name string.
 * Caller passes i pointing AT the "className" token.
 */
function readClassNameBlock(
  tokens: Token[],
  i: number, // index of "className" token
  baseIndent: number
): { name: string; nextI: number } {
  i++; // skip "className"
  let name = "";
  while (i < tokens.length && tokens[i].indent > baseIndent) {
    if (tokens[i].label === "Value") {
      name = tokens[i].value ?? "";
    }
    i++;
  }
  return { name, nextI: i };
}

interface FieldDef {
  name: string;
  type: string | null;
  typeCode: string | null;
}

/**
 * Read the Fields block (multi-line real format) and return field definitions.
 * Caller passes i pointing AT the "Fields" token.
 *
 * Real format per field:
 *   N:
 *     TypeName - TypeCode - 0xhex     ← e.g. "Object - L - 0x4c"
 *     fieldName
 *       Length - N - 0xhex
 *       Value - actualName - 0xhex
 *     className1                       ← optional, for Object types
 *       TC_STRING / TC_REFERENCE / ...
 */
function readFieldDefs(
  tokens: Token[],
  i: number,
  baseIndent: number
): { defs: FieldDef[]; nextI: number } {
  const defs: FieldDef[] = [];
  i++; // skip "Fields"

  while (i < tokens.length && tokens[i].indent > baseIndent) {
    const t = tokens[i];

    // Indexed entry: label matches /^\d+:$/
    if (/^\d+:$/.test(t.label) && t.indent === baseIndent + 1) {
      const entryIndent = t.indent;
      i++;

      let typeName: string | null = null;
      let typeCode: string | null = null;
      let fieldName: string | null = null;

      while (i < tokens.length && tokens[i].indent > entryIndent) {
        const c = tokens[i];

        if (c.label === "fieldName" && c.indent === entryIndent + 1) {
          i++;
          while (i < tokens.length && tokens[i].indent > entryIndent + 1) {
            if (tokens[i].label === "Value") {
              fieldName = tokens[i].value ?? null;
            }
            i++;
          }
          continue;
        }

        if (c.label === "newHandle" && c.indent === entryIndent + 1) {
          i++;
          continue;
        }

        if (c.label === "className1" && c.indent === entryIndent + 1) {
          // Parse the type descriptor from the nested TC_STRING to get the
          // actual class name (e.g. "Ljava/lang/Long;" → "Long").
          // TC_REFERENCE back-refs are resolved via the pre-built handle registry.
          const cn1Indent = c.indent;
          i++;
          while (i < tokens.length && tokens[i].indent > cn1Indent) {
            if (tokens[i].label === "TC_STRING") {
              const tsIndent = tokens[i].indent;
              i++;
              while (i < tokens.length && tokens[i].indent > tsIndent) {
                if (tokens[i].label === "Value" && tokens[i].value != null) {
                  typeName = descriptorToTypeName(tokens[i].value!);
                }
                i++;
              }
              continue;
            }
            if (tokens[i].label === "TC_REFERENCE") {
              const refIndent = tokens[i].indent;
              i++;
              while (i < tokens.length && tokens[i].indent > refIndent) {
                if (tokens[i].label === "Handle" && tokens[i].value != null) {
                  const descriptor = handleRegistry.get(tokens[i].value!);
                  if (descriptor) typeName = descriptorToTypeName(descriptor);
                }
                i++;
              }
              continue;
            }
            i = skipBlock(tokens, i + 1, cn1Indent + 1);
          }
          continue;
        }

        // First non-special direct child is the type line: "Object - L - 0x4c"
        if (c.indent === entryIndent + 1 && typeName === null) {
          typeName = c.label; // e.g. "Object", "Int", "Long"
          typeCode = c.value ?? null; // e.g. "L", "I", "J"
          i++;
          continue;
        }

        i++;
      }

      if (fieldName) {
        defs.push({ name: fieldName, type: typeName, typeCode });
      }
      continue;
    }

    i++;
  }

  return { defs, nextI: i };
}

// Maps single-char primitive type descriptors to Java type names
const PRIMITIVE_DESCRIPTORS: Record<string, string> = {
  B: "byte",
  C: "char",
  D: "double",
  F: "float",
  I: "int",
  J: "long",
  S: "short",
  Z: "boolean",
};

/**
 * Convert a Java type descriptor string to a human-readable type name.
 *   "Ljava/lang/Long;"    → "Long"
 *   "Lcom/example/Foo;"   → "Foo"
 *   "[I"                  → "int[]"
 *   "[Ljava/lang/String;" → "String[]"
 *   "J"                   → "long"
 */
function descriptorToTypeName(descriptor: string): string {
  if (PRIMITIVE_DESCRIPTORS[descriptor]) {
    return PRIMITIVE_DESCRIPTORS[descriptor];
  }
  if (descriptor.startsWith("[")) {
    const depth = descriptor.search(/[^[]/);
    const elementName = descriptorToTypeName(descriptor.slice(depth));
    return elementName + "[]".repeat(depth);
  }
  if (descriptor.startsWith("L") && descriptor.endsWith(";")) {
    const fqn = descriptor.slice(1, -1).replace(/\//g, ".");
    const parts = fqn.split(".");
    return parts[parts.length - 1];
  }
  return descriptor;
}

/**
 * Walk a TC_CLASSDESC block and its superClassDesc chain recursively,
 * collecting { className → FieldDef[] } into `out`.
 * tokens[i] must point AT the TC_CLASSDESC token.
 * Returns the direct class name (the class at i) and the next token index.
 */
function collectClassDescChain(
  tokens: Token[],
  i: number,
  out: Map<string, FieldDef[]>
): { directClassName: string; nextI: number } {
  const descIndent = tokens[i].indent;
  i++; // skip TC_CLASSDESC

  let className = "";
  let fields: FieldDef[] = [];

  while (i < tokens.length && tokens[i].indent > descIndent) {
    const t = tokens[i];

    if (t.label === "className" && t.indent === descIndent + 1) {
      const r = readClassNameBlock(tokens, i, descIndent + 1);
      className = r.name;
      i = r.nextI;
      continue;
    }

    if (t.label === "Fields" && t.indent === descIndent + 1) {
      const r = readFieldDefs(tokens, i, descIndent + 1);
      fields = r.defs;
      i = r.nextI;
      continue;
    }

    if (t.label === "superClassDesc" && t.indent === descIndent + 1) {
      i++; // skip "superClassDesc" label token
      if (i < tokens.length && tokens[i].label === "TC_CLASSDESC") {
        const r = collectClassDescChain(tokens, i, out);
        i = r.nextI;
      } else {
        // TC_NULL or unknown — skip anything nested here
        i = skipBlock(tokens, i, descIndent + 1);
      }
      continue;
    }

    i++;
  }

  if (className) {
    out.set(className, fields);
  }

  return { directClassName: className, nextI: i };
}

// ---------------------------------------------------------------------------
// Value resolution
// ---------------------------------------------------------------------------

/**
 * Resolve any value node at tokens[i] to a human-readable string.
 * Returns the string value and advances past the node.
 *
 * Handles:
 *  - (object)     → recurse into child
 *  - (int)N       → "N"
 *  - (long)N      → "N"
 *  - (float)N     → "N"
 *  - (boolean)N   → "N"
 *  - etc.
 *  - TC_NULL      → "null"
 *  - TC_STRING    → string value
 *  - TC_REFERENCE → "ref #handle"
 *  - TC_OBJECT    → unwrap if Java wrapper, otherwise class name
 */
function resolveValue(
  tokens: Token[],
  i: number,
  allSections: ParsedSection[]
): { value: string | null; hex: string | null; nextI: number; children?: ParsedSection[] } {
  if (i >= tokens.length) {
    return { value: null, hex: null, nextI: i };
  }

  const t = tokens[i];
  const nodeIndent = t.indent;

  // (object) wrapper — recurse
  if (t.label === "(object)") {
    i++;
    if (i < tokens.length && tokens[i].indent > nodeIndent) {
      return resolveValue(tokens, i, allSections);
    }
    return { value: null, hex: null, nextI: i };
  }

  // Primitive type annotation: "(int)42", "(long)72...", "(float)0.75", etc.
  const primMatch = t.label.match(
    /^\((int|long|float|double|boolean|byte|short|char)\)(.+)$/
  );
  if (primMatch) {
    const value = primMatch[2].trim();
    // For 2-part lines the hex lands in t.value (split by " - ")
    const hex = t.value ?? null;
    i = skipBlock(tokens, i + 1, nodeIndent);
    return { value, hex, nextI: i };
  }

  // TC_NULL
  if (t.label === "TC_NULL") {
    i = skipBlock(tokens, i + 1, nodeIndent);
    return { value: "null", hex: null, nextI: i };
  }

  // TC_STRING
  if (t.label === "TC_STRING") {
    i++;
    let value: string | null = null;
    let hex: string | null = null;
    let stringHandle: string | null = null;
    while (i < tokens.length && tokens[i].indent > nodeIndent) {
      if (tokens[i].label === "Value") {
        value = tokens[i].value ?? null;
        hex = tokens[i].hex ?? null;
      }
      if (tokens[i].label === "newHandle" && tokens[i].value != null) {
        const hexStr = tokens[i].value!.replace(/\s+/g, "").replace(/^0x/i, "");
        if (hexStr) stringHandle = String(parseInt(hexStr, 16));
      }
      i++;
    }
    if (stringHandle != null && value != null) {
      objectValueRegistry.set(stringHandle, value);
    }
    return { value, hex, nextI: i };
  }

  // TC_REFERENCE
  if (t.label === "TC_REFERENCE") {
    i++;
    let handle: string | null = null;
    while (i < tokens.length && tokens[i].indent > nodeIndent) {
      if (tokens[i].label === "Handle") {
        handle = tokens[i].value ?? null;
      }
      i++;
    }
    // Resolve to the actual value if this handle was previously registered.
    if (handle != null && objectValueRegistry.has(handle)) {
      return { value: objectValueRegistry.get(handle)!, hex: null, nextI: i };
    }
    return {
      value: handle != null ? `ref #${handle}` : "ref",
      hex: null,
      nextI: i,
    };
  }

  // TC_OBJECT — parse inline and either unwrap (Java wrapper) or create section
  if (t.label === "TC_OBJECT") {
    i++;
    let className: string | null = null;
    let classdataI = -1;
    let objectHandle: string | null = null;
    const fieldMap = new Map<string, FieldDef[]>();

    while (i < tokens.length && tokens[i].indent > nodeIndent) {
      const c = tokens[i];

      // Extract class name and full classdesc chain (including superClassDesc)
      if (c.label === "TC_CLASSDESC" && c.indent === nodeIndent + 1) {
        const r = collectClassDescChain(tokens, i, fieldMap);
        className = r.directClassName || null;
        i = r.nextI;
        continue;
      }

      if (c.label === "classdata" && c.indent === nodeIndent + 1) {
        classdataI = i;
        i = skipBlock(tokens, i + 1, nodeIndent + 1);
        continue;
      }

      if (c.label === "newHandle" && c.indent === nodeIndent + 1 && c.value != null) {
        const hexStr = c.value.replace(/\s+/g, "").replace(/^0x/i, "");
        if (hexStr) objectHandle = String(parseInt(hexStr, 16));
      }

      i++;
    }

    // When a TC_REFERENCE was used instead of TC_CLASSDESC (back-ref to a
    // previously-seen class descriptor), className is null.  Recover it by
    // reading the class-block names from classdata — the last one is the most
    // derived class.
    if (className === null && classdataI >= 0) {
      let j = classdataI + 1;
      while (j < tokens.length && tokens[j].indent > nodeIndent + 1) {
        if (tokens[j].indent === nodeIndent + 2) {
          className = tokens[j].label;
        }
        j++;
      }
    }

    // Java wrapper type — unwrap the primitive value from classdata
    if (className && JAVA_WRAPPERS.has(className) && classdataI >= 0) {
      const inner: ParsedField[] = [];
      parseClassDataBlock(tokens, classdataI, nodeIndent + 1, [], inner);
      const valueField = inner.find(
        (f) => f.name === "value" || f.name === "Value"
      );
      if (valueField?.value != null) {
        if (objectHandle != null) {
          objectValueRegistry.set(objectHandle, valueField.value);
        }
        return { value: valueField.value, hex: valueField.hex, nextI: i };
      }
    }

    // Complex bean — create one section per classdata class block so every
    // class in the inheritance chain is visible as its own section.
    // We capture the newly-added sections so they can also be attached to the
    // parent field as `children` for the hover-popover in the UI.
    let children: ParsedSection[] | undefined;
    if (classdataI >= 0) {
      const prevLen = allSections.length;
      parseClassDataIntoSections(tokens, classdataI, nodeIndent + 1, allSections, fieldMap);
      const added = allSections.slice(prevLen);
      if (added.length > 0) children = added;
    }

    return { value: className ?? "object", hex: null, nextI: i, children };
  }

  // Fallback: skip unknown node
  i = skipBlock(tokens, i + 1, nodeIndent);
  return { value: null, hex: null, nextI: i };
}

// ---------------------------------------------------------------------------
// classdata block parser
// ---------------------------------------------------------------------------

/**
 * Parse a `classdata` block.
 * Caller passes i pointing AT the "classdata" token.
 * Pushes extracted fields into `out`.
 * May also push new sections into `allSections` for nested complex objects.
 */
function parseClassDataBlock(
  tokens: Token[],
  i: number,
  baseIndent: number,
  allSections: ParsedSection[],
  out: ParsedField[]
): number {
  i++; // skip "classdata"

  while (i < tokens.length && tokens[i].indent > baseIndent) {
    const t = tokens[i];

    // A class-level block (class name at baseIndent+1)
    if (t.indent === baseIndent + 1 && t.label !== "newHandle") {
      const classBlockIndent = t.indent;
      i++;

      while (i < tokens.length && tokens[i].indent > classBlockIndent) {
        const cv = tokens[i];

        // `values` block
        if (cv.label === "values" && cv.indent === classBlockIndent + 1) {
          const valuesIndent = cv.indent;
          i++;

          while (i < tokens.length && tokens[i].indent > valuesIndent) {
            const fv = tokens[i];

            // Field name at valuesIndent+1
            if (fv.indent === valuesIndent + 1) {
              const fieldName = fv.label;
              i++;
              if (i < tokens.length && tokens[i].indent > valuesIndent + 1) {
                const { value, hex, nextI, children } = resolveValue(
                  tokens,
                  i,
                  allSections
                );
                i = nextI;
                // Merge with existing field def if present (preserves type/typeCode)
                const existing = out.find((f) => f.name === fieldName);
                if (existing) {
                  existing.value = value;
                  existing.hex = hex;
                  if (children) existing.children = children;
                } else {
                  out.push({
                    name: fieldName,
                    type: null,
                    typeCode: null,
                    value,
                    hex,
                    children,
                  });
                }
              }
              continue;
            }

            i++;
          }
          continue;
        }

        // `objectAnnotation` and other structural blocks — skip
        i = skipBlock(tokens, i + 1, classBlockIndent + 1);
        // Note: skipBlock skips from i+1 but we already incremented i in the loop body
        // Actually this is wrong: cv is at tokens[i], we need to skip cv's children
        // Fix: re-skip from cv.indent
      }
      continue;
    }

    i++;
  }

  return i;
}

// ---------------------------------------------------------------------------
// Per-class-block section builder
// ---------------------------------------------------------------------------

/**
 * Walk a `classdata` block and emit one ParsedSection per class block that has
 * at least one field value.  This makes every class in an inheritance chain
 * visible as its own flat section in the viewer.
 *
 * Caller passes i pointing AT the "classdata" token.
 */
function parseClassDataIntoSections(
  tokens: Token[],
  i: number,
  baseIndent: number,
  allSections: ParsedSection[],
  fieldMap: Map<string, FieldDef[]> = new Map()
): void {
  i++; // skip "classdata"

  while (i < tokens.length && tokens[i].indent > baseIndent) {
    const t = tokens[i];

    // Each direct child is a class-level block (class name line)
    if (t.indent === baseIndent + 1 && t.label !== "newHandle") {
      const blockClassName = t.label;
      const classBlockIndent = t.indent;
      const blockFields: ParsedField[] = [];
      // Field defs for this class from the classdesc chain (may be empty)
      const fieldDefs = fieldMap.get(blockClassName) ?? [];
      // Capture before resolveValue may append nested sections
      const insertAt = allSections.length;
      i++;

      while (i < tokens.length && tokens[i].indent > classBlockIndent) {
        const cv = tokens[i];

        if (cv.label === "values" && cv.indent === classBlockIndent + 1) {
          const valuesIndent = cv.indent;
          i++;

          while (i < tokens.length && tokens[i].indent > valuesIndent) {
            const fv = tokens[i];

            if (fv.indent === valuesIndent + 1) {
              const fieldName = fv.label;
              i++;
              if (i < tokens.length && tokens[i].indent > valuesIndent + 1) {
                const { value, hex, nextI, children } = resolveValue(tokens, i, allSections);
                i = nextI;
                const def = fieldDefs.find((d) => d.name === fieldName);
                blockFields.push({
                  name: fieldName,
                  type: def?.type ?? null,
                  typeCode: def?.typeCode ?? null,
                  value,
                  hex,
                  children,
                });
              }
              continue;
            }

            i++;
          }
          continue;
        }

        // objectAnnotation, TC_BLOCKDATA, etc. — skip the whole child block
        i = skipBlock(tokens, i + 1, classBlockIndent + 1);
      }

      // Insert this class block's section at the position captured before value
      // resolution so it appears BEFORE any nested sections that were appended
      // to allSections during resolveValue recursion.
      if (blockFields.length > 0) {
        allSections.splice(insertAt, 0, {
          id: makeId(),
          heading: blockClassName,
          subheading: null,
          badge: "TC_OBJECT",
          fields: blockFields,
        });
      }
      continue;
    }

    i++;
  }
}

// ---------------------------------------------------------------------------
// Section parsers
// ---------------------------------------------------------------------------

interface SectionResult {
  section: ParsedSection;
  nextIndex: number;
}

function parseTcString(tokens: Token[], startIndex: number): SectionResult {
  const opener = tokens[startIndex];
  const baseIndent = opener.indent;

  const section: ParsedSection = {
    id: makeId(),
    heading: "String",
    subheading: null,
    badge: "TC_STRING",
    fields: [],
  };

  let i = startIndex + 1;
  while (i < tokens.length && tokens[i].indent > baseIndent) {
    const t = tokens[i];
    if (t.label === "Value" && t.indent === baseIndent + 1) {
      section.fields.push({
        name: "Value",
        type: null,
        typeCode: null,
        value: t.value,
        hex: t.hex,
      });
    }
    i++;
  }

  return { section, nextIndex: i };
}

function parseTcReference(tokens: Token[], startIndex: number): SectionResult {
  const opener = tokens[startIndex];
  const baseIndent = opener.indent;

  const section: ParsedSection = {
    id: makeId(),
    heading: "Reference",
    subheading: null,
    badge: "TC_REFERENCE",
    fields: [],
  };

  let i = startIndex + 1;
  while (i < tokens.length && tokens[i].indent > baseIndent) {
    const t = tokens[i];
    if (t.label === "Handle" && t.indent === baseIndent + 1) {
      section.fields.push({
        name: "Handle",
        type: null,
        typeCode: null,
        value: t.value,
        hex: t.hex,
      });
    }
    i++;
  }

  return { section, nextIndex: i };
}

function parseTcNull(tokens: Token[], startIndex: number): SectionResult {
  const opener = tokens[startIndex];
  const baseIndent = opener.indent;
  const section: ParsedSection = {
    id: makeId(),
    heading: "TC_NULL",
    subheading: null,
    badge: "TC_NULL",
    fields: [],
  };
  let i = skipBlock(tokens, startIndex + 1, baseIndent);
  return { section, nextIndex: i };
}

/**
 * Parse a TC_CLASSDESC as a top-level section.
 * Shows the schema (field names + types) — no instance values.
 */
function parseTcClassDesc(tokens: Token[], startIndex: number): SectionResult {
  const opener = tokens[startIndex];
  const baseIndent = opener.indent;

  const section: ParsedSection = {
    id: makeId(),
    heading: "TC_CLASSDESC",
    subheading: null,
    badge: "TC_CLASSDESC",
    fields: [],
  };

  let i = startIndex + 1;

  while (i < tokens.length && tokens[i].indent > baseIndent) {
    const t = tokens[i];

    if (t.label === "className" && t.indent === baseIndent + 1) {
      const { name, nextI } = readClassNameBlock(tokens, i, baseIndent + 1);
      section.heading = name || section.heading;
      i = nextI;
      continue;
    }

    if (t.label === "serialVersionUID" && t.indent === baseIndent + 1) {
      section.subheading = t.value ?? null;
      i++;
      continue;
    }

    if (t.label === "Fields" && t.indent === baseIndent + 1) {
      const { defs, nextI } = readFieldDefs(tokens, i, baseIndent + 1);
      section.fields = defs.map((d) => ({
        name: d.name,
        type: d.type,
        typeCode: d.typeCode,
        value: null,
        hex: null,
      }));
      i = nextI;
      continue;
    }

    i++;
  }

  return { section, nextIndex: i };
}

/**
 * Parse a TC_OBJECT as a top-level section.
 * Combines field definitions (from TC_CLASSDESC.Fields) with actual values
 * (from the classdata block).
 */
function parseTcObject(
  tokens: Token[],
  startIndex: number,
  allSections: ParsedSection[]
): SectionResult {
  const opener = tokens[startIndex];
  const baseIndent = opener.indent;

  const section: ParsedSection = {
    id: makeId(),
    heading: "TC_OBJECT",
    subheading: null,
    badge: "TC_OBJECT",
    fields: [],
  };

  let classdataI = -1;
  let i = startIndex + 1;

  while (i < tokens.length && tokens[i].indent > baseIndent) {
    const t = tokens[i];

    // TC_CLASSDESC child: provides class name, serialVersionUID, and field defs
    if (t.label === "TC_CLASSDESC" && t.indent === baseIndent + 1) {
      const descIndent = t.indent;
      i++;

      while (i < tokens.length && tokens[i].indent > descIndent) {
        const inner = tokens[i];

        if (inner.label === "className" && inner.indent === descIndent + 1) {
          const { name, nextI } = readClassNameBlock(tokens, i, descIndent + 1);
          if (name) section.heading = name;
          i = nextI;
          continue;
        }

        if (
          inner.label === "serialVersionUID" &&
          inner.indent === descIndent + 1
        ) {
          section.subheading = inner.value ?? null;
          i++;
          continue;
        }

        if (inner.label === "Fields" && inner.indent === descIndent + 1) {
          const { defs, nextI } = readFieldDefs(tokens, i, descIndent + 1);
          // Pre-populate fields with name/type/typeCode (values filled in below)
          for (const d of defs) {
            section.fields.push({
              name: d.name,
              type: d.type,
              typeCode: d.typeCode,
              value: null,
              hex: null,
            });
          }
          i = nextI;
          continue;
        }

        i++;
      }
      continue;
    }

    // TC_REFERENCE instead of TC_CLASSDESC (back-ref to previously seen class)
    if (t.label === "TC_REFERENCE" && t.indent === baseIndent + 1) {
      i = skipBlock(tokens, i + 1, baseIndent + 1);
      continue;
    }

    // classdata block: provides actual field values
    if (t.label === "classdata" && t.indent === baseIndent + 1) {
      classdataI = i;
      i = skipBlock(tokens, i + 1, baseIndent + 1);
      continue;
    }

    if (t.label === "newHandle") {
      i++;
      continue;
    }

    i++;
  }

  // Now fill in values from classdata
  if (classdataI >= 0) {
    parseClassDataBlock(
      tokens,
      classdataI,
      baseIndent + 1,
      allSections,
      section.fields
    );
  }

  return { section, nextIndex: i };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function parseOutput(raw: string): ParsedStream {
  sectionCounter = 0;
  objectValueRegistry = new Map();

  if (!raw.trim()) {
    return { magic: "", version: "", sections: [] };
  }

  const tokens = tokenize(raw);
  buildHandleRegistry(tokens);
  const stream: ParsedStream = { magic: "", version: "", sections: [] };

  let i = 0;

  // --- Header ---
  while (i < tokens.length) {
    const t = tokens[i];
    if (t.label === "STREAM_MAGIC") {
      stream.magic = t.value ?? "";
      i++;
    } else if (t.label === "STREAM_VERSION") {
      stream.version = t.value ?? "";
      i++;
    } else if (t.label === "Contents") {
      i++;
      break;
    } else {
      i++;
    }
  }

  // --- Contents: direct TC_* children at indent 1 ---
  while (i < tokens.length) {
    const t = tokens[i];
    if (!t.label.startsWith("TC_") || t.indent !== 1) {
      i++;
      continue;
    }

    // Capture insertion point BEFORE parsing — parseTcObject may push nested
    // sections into stream.sections during resolution; we want the parent
    // section to appear BEFORE those nested sections.
    const insertAt = stream.sections.length;

    let result: SectionResult;

    if (t.label === "TC_OBJECT") {
      result = parseTcObject(tokens, i, stream.sections);
    } else if (t.label === "TC_CLASSDESC") {
      result = parseTcClassDesc(tokens, i);
    } else if (t.label === "TC_STRING") {
      result = parseTcString(tokens, i);
    } else if (t.label === "TC_REFERENCE") {
      result = parseTcReference(tokens, i);
    } else if (t.label === "TC_NULL") {
      result = parseTcNull(tokens, i);
    } else {
      const section: ParsedSection = {
        id: makeId(),
        heading: t.label,
        subheading: null,
        badge: t.label,
        fields: [],
      };
      const nextIndex = skipBlock(tokens, i + 1, t.indent);
      result = { section, nextIndex };
    }

    // Insert parent section at insertAt so it precedes any nested sections
    // that were appended during parsing.
    stream.sections.splice(insertAt, 0, result.section);
    i = result.nextIndex;
  }

  return stream;
}
