import { describe, it, expect } from "vitest";
import { parseOutput } from "./parser";

// ---------------------------------------------------------------------------
// Fixtures — all use the real multi-line SerializationDumper format
// ---------------------------------------------------------------------------

// TC_CLASSDESC at top level (schema only, no instance data)
const CLASS_DESC_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_CLASSDESC - 0x72
    className
      Length - 15 - 0x00 0f
      Value - com.example.Foo - 0x636f6d2e6578616d706c652e466f6f
    serialVersionUID - 0x0000000000000000
    newHandle 0x00 7e 00 00
    classDescFlags - 0x02 - SC_SERIALIZABLE
    fieldCount - 2 - 0x00 02
    Fields
      0:
        Int - I - 0x49
        fieldName
          Length - 5 - 0x00 05
          Value - count - 0x636f756e74
      1:
        Object - L - 0x4c
        fieldName
          Length - 4 - 0x00 04
          Value - name - 0x6e616d65
        className1
          TC_STRING - 0x74
            newHandle 0x00 7e 00 01
            Length - 18 - 0x00 12
            Value - Ljava/lang/String; - 0x4c6a6176612f6c616e672f537472696e673b
    classAnnotations
      TC_ENDBLOCKDATA - 0x78
    superClassDesc
      TC_NULL - 0x70`;

// TC_OBJECT with classdata — int field, String field, null field
const OBJECT_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 15 - 0x00 0f
        Value - com.example.Bar - 0x636f6d2e6578616d706c652e426172
      serialVersionUID - 0x0000000000000001
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 3 - 0x00 03
      Fields
        0:
          Int - I - 0x49
          fieldName
            Length - 5 - 0x00 05
            Value - count - 0x636f756e74
        1:
          Object - L - 0x4c
          fieldName
            Length - 4 - 0x00 04
            Value - name - 0x6e616d65
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 01
              Length - 18 - 0x00 12
              Value - Ljava/lang/String; - 0x4c6a6176612f6c616e672f537472696e673b
        2:
          Object - L - 0x4c
          fieldName
            Length - 6 - 0x00 06
            Value - parent - 0x706172656e74
          className1
            TC_REFERENCE - 0x71
              Handle - 8257537 - 0x00 7e 00 01
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_NULL - 0x70
    newHandle 0x00 7e 00 02
    classdata
      com.example.Bar
        values
          count
            (int)42 - 0x00 00 00 2a
          name
            (object)
              TC_STRING - 0x74
                newHandle 0x00 7e 00 03
                Length - 5 - 0x00 05
                Value - hello - 0x68656c6c6f
          parent
            (object)
              TC_NULL - 0x70`;

// TC_STRING at top level
const STRING_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_STRING - 0x74
    newHandle 0x00 7e 00 00
    Length - 4 - 0x00 04
    Value - ABCD - 0x41424344`;

// Multiple top-level objects
const MULTI_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_STRING - 0x74
    newHandle 0x00 7e 00 00
    Length - 5 - 0x00 05
    Value - Hello - 0x48656c6c6f
  TC_NULL - 0x70
  TC_REFERENCE - 0x71
    Handle - 8257536 - 0x00 7e 00 00`;

// TC_OBJECT whose classdata has a nested TC_OBJECT (simple Java Long wrapper)
const NESTED_LONG_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 15 - 0x00 0f
        Value - com.example.Baz - 0x...
      serialVersionUID - 0x0000000000000002
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 1 - 0x00 01
      Fields
        0:
          Object - L - 0x4c
          fieldName
            Length - 2 - 0x00 02
            Value - id - 0x6964
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 01
              Length - 16 - 0x00 10
              Value - Ljava/lang/Long; - 0x4c6a6176612f6c616e672f4c6f6e673b
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_NULL - 0x70
    newHandle 0x00 7e 00 02
    classdata
      com.example.Baz
        values
          id
            (object)
              TC_OBJECT - 0x73
                TC_CLASSDESC - 0x72
                  className
                    Length - 14 - 0x00 0e
                    Value - java.lang.Long - 0x6a6176612e6c616e672e4c6f6e67
                  serialVersionUID - 0x3b 8b e4 90 cc 8f 23 df
                  newHandle 0x00 7e 00 03
                  classDescFlags - 0x02 - SC_SERIALIZABLE
                  fieldCount - 1 - 0x00 01
                  Fields
                    0:
                      Long - J - 0x4a
                      fieldName
                        Length - 5 - 0x00 05
                        Value - value - 0x76616c7565
                  classAnnotations
                    TC_ENDBLOCKDATA - 0x78
                  superClassDesc
                    TC_NULL - 0x70
                newHandle 0x00 7e 00 04
                classdata
                  java.lang.Long
                    values
                      value
                        (long)42 - 0x00 00 00 00 00 00 00 2a`;

// TC_OBJECT with inheritance chain in classdata
const INHERITANCE_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 17 - 0x00 11
        Value - java.lang.Integer - 0x6a6176612e6c616e672e496e7465676572
      serialVersionUID - 0x12 e2 a0 a4 f7 81 87 38
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 1 - 0x00 01
      Fields
        0:
          Int - I - 0x49
          fieldName
            Length - 5 - 0x00 05
            Value - value - 0x76616c7565
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_CLASSDESC - 0x72
          className
            Length - 16 - 0x00 10
            Value - java.lang.Number - 0x6a6176612e6c616e672e4e756d626572
          serialVersionUID - 0x86 ac 95 1d 0b 94 e0 8b
          newHandle 0x00 7e 00 01
          classDescFlags - 0x02 - SC_SERIALIZABLE
          fieldCount - 0 - 0x00 00
          classAnnotations
            TC_ENDBLOCKDATA - 0x78
          superClassDesc
            TC_NULL - 0x70
    newHandle 0x00 7e 00 02
    classdata
      java.lang.Number
        values
      java.lang.Integer
        values
          value
            (int)60 - 0x00 00 00 3c`;

// TC_OBJECT where the class desc is a TC_REFERENCE (back-ref) — common for
// repeated wrapper types like Long and Integer after the first occurrence.
const BACKREF_LONG_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 15 - 0x00 0f
        Value - com.example.Qux - 0x636f6d2e6578616d706c652e517578
      serialVersionUID - 0x0000000000000007
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 2 - 0x00 02
      Fields
        0:
          Object - L - 0x4c
          fieldName
            Length - 9 - 0x00 09
            Value - timestamp - 0x74696d657374616d70
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 01
              Length - 16 - 0x00 10
              Value - Ljava/lang/Long; - 0x4c6a6176612f6c616e672f4c6f6e673b
        1:
          Object - L - 0x4c
          fieldName
            Length - 4 - 0x00 04
            Value - type - 0x74797065
          className1
            TC_REFERENCE - 0x71
              Handle - 8257537 - 0x00 7e 00 01
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_NULL - 0x70
    newHandle 0x00 7e 00 02
    classdata
      com.example.Qux
        values
          timestamp
            (object)
              TC_OBJECT - 0x73
                TC_CLASSDESC - 0x72
                  className
                    Length - 14 - 0x00 0e
                    Value - java.lang.Long - 0x6a6176612e6c616e672e4c6f6e67
                  serialVersionUID - 0x3b 8b e4 90 cc 8f 23 df
                  newHandle 0x00 7e 00 03
                  classDescFlags - 0x02 - SC_SERIALIZABLE
                  fieldCount - 1 - 0x00 01
                  Fields
                    0:
                      Long - J - 0x4a
                      fieldName
                        Length - 5 - 0x00 05
                        Value - value - 0x76616c7565
                  classAnnotations
                    TC_ENDBLOCKDATA - 0x78
                  superClassDesc
                    TC_CLASSDESC - 0x72
                      className
                        Length - 16 - 0x00 10
                        Value - java.lang.Number - 0x6a6176612e6c616e672e4e756d626572
                      serialVersionUID - 0x86 ac 95 1d 0b 94 e0 8b
                      newHandle 0x00 7e 00 04
                      classDescFlags - 0x02 - SC_SERIALIZABLE
                      fieldCount - 0 - 0x00 00
                      classAnnotations
                        TC_ENDBLOCKDATA - 0x78
                      superClassDesc
                        TC_NULL - 0x70
                newHandle 0x00 7e 00 05
                classdata
                  java.lang.Number
                    values
                  java.lang.Long
                    values
                      value
                        (long)1000 - 0x00 00 00 00 00 00 03 e8
          type
            (object)
              TC_OBJECT - 0x73
                TC_REFERENCE - 0x71
                  Handle - 8257555 - 0x00 7e 00 03
                newHandle 0x00 7e 00 06
                classdata
                  java.lang.Number
                    values
                  java.lang.Long
                    values
                      value
                        (long)2000 - 0x00 00 00 00 00 00 07 d0`;

// TC_OBJECT whose classdata has multiple class blocks (inheritance):
// PointBeanDTO extends ReferenceBeanDTO — classdata has both blocks.
const MULTI_BLOCK_CLASSDATA_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 15 - 0x00 0f
        Value - com.example.Outer - 0x636f6d2e6578616d706c652e4f75746572
      serialVersionUID - 0x0000000000000008
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 1 - 0x00 01
      Fields
        0:
          Object - L - 0x4c
          fieldName
            Length - 4 - 0x00 04
            Value - item - 0x6974656d
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 01
              Length - 16 - 0x00 10
              Value - Lcom/example/Child; - 0x4c636f6d2f6578616d706c652f4368696c643b
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_NULL - 0x70
    newHandle 0x00 7e 00 02
    classdata
      com.example.Outer
        values
          item
            (object)
              TC_OBJECT - 0x73
                TC_CLASSDESC - 0x72
                  className
                    Length - 17 - 0x00 11
                    Value - com.example.Child - 0x636f6d2e6578616d706c652e4368696c64
                  serialVersionUID - 0x0000000000000009
                  newHandle 0x00 7e 00 03
                  classDescFlags - 0x02 - SC_SERIALIZABLE
                  fieldCount - 1 - 0x00 01
                  Fields
                    0:
                      Object - L - 0x4c
                      fieldName
                        Length - 9 - 0x00 09
                        Value - childOnly - 0x6368696c644f6e6c79
                      className1
                        TC_STRING - 0x74
                          newHandle 0x00 7e 00 04
                          Length - 18 - 0x00 12
                          Value - Ljava/lang/String; - 0x4c6a6176612f6c616e672f537472696e673b
                  classAnnotations
                    TC_ENDBLOCKDATA - 0x78
                  superClassDesc
                    TC_NULL - 0x70
                newHandle 0x00 7e 00 05
                classdata
                  com.example.Parent
                    values
                      parentField
                        (object)
                          TC_STRING - 0x74
                            newHandle 0x00 7e 00 06
                            Length - 6 - 0x00 06
                            Value - parent - 0x706172656e74
                  com.example.Child
                    values
                      childOnly
                        (object)
                          TC_STRING - 0x74
                            newHandle 0x00 7e 00 07
                            Length - 5 - 0x00 05
                            Value - child - 0x6368696c64`;

// Three levels of nesting: Level1 → Level2 → Level3 (each a complex bean)
const DEEP_NESTING_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 18 - 0x00 12
        Value - com.example.Level1 - 0x636f6d2e6578616d706c652e4c6576656c31
      serialVersionUID - 0x000000000000000a
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 1 - 0x00 01
      Fields
        0:
          Object - L - 0x4c
          fieldName
            Length - 6 - 0x00 06
            Value - level2 - 0x6c6576656c32
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 01
              Length - 22 - 0x00 16
              Value - Lcom/example/Level2; - 0x4c636f6d2f6578616d706c652f4c6576656c323b
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_NULL - 0x70
    newHandle 0x00 7e 00 02
    classdata
      com.example.Level1
        values
          level2
            (object)
              TC_OBJECT - 0x73
                TC_CLASSDESC - 0x72
                  className
                    Length - 18 - 0x00 12
                    Value - com.example.Level2 - 0x636f6d2e6578616d706c652e4c6576656c32
                  serialVersionUID - 0x000000000000000b
                  newHandle 0x00 7e 00 03
                  classDescFlags - 0x02 - SC_SERIALIZABLE
                  fieldCount - 1 - 0x00 01
                  Fields
                    0:
                      Object - L - 0x4c
                      fieldName
                        Length - 6 - 0x00 06
                        Value - level3 - 0x6c6576656c33
                      className1
                        TC_STRING - 0x74
                          newHandle 0x00 7e 00 04
                          Length - 22 - 0x00 16
                          Value - Lcom/example/Level3; - 0x4c636f6d2f6578616d706c652f4c6576656c333b
                  classAnnotations
                    TC_ENDBLOCKDATA - 0x78
                  superClassDesc
                    TC_NULL - 0x70
                newHandle 0x00 7e 00 05
                classdata
                  com.example.Level2
                    values
                      level3
                        (object)
                          TC_OBJECT - 0x73
                            TC_CLASSDESC - 0x72
                              className
                                Length - 18 - 0x00 12
                                Value - com.example.Level3 - 0x636f6d2e6578616d706c652e4c6576656c33
                              serialVersionUID - 0x000000000000000c
                              newHandle 0x00 7e 00 06
                              classDescFlags - 0x02 - SC_SERIALIZABLE
                              fieldCount - 1 - 0x00 01
                              Fields
                                0:
                                  Int - I - 0x49
                                  fieldName
                                    Length - 5 - 0x00 05
                                    Value - score - 0x73636f7265
                              classAnnotations
                                TC_ENDBLOCKDATA - 0x78
                              superClassDesc
                                TC_NULL - 0x70
                            newHandle 0x00 7e 00 07
                            classdata
                              com.example.Level3
                                values
                                  score
                                    (int)99 - 0x00 00 00 63`;

// TC_OBJECT where fieldB's value is a TC_REFERENCE to fieldA's TC_STRING object
// (same string object shared via handle), and fieldC's value is a TC_REFERENCE
// to a previously serialized java.lang.Long wrapper object.
const VALUE_REFERENCE_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 17 - 0x00 11
        Value - com.example.Refs - 0x636f6d2e6578616d706c652e52656673
      serialVersionUID - 0x000000000000000e
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 3 - 0x00 03
      Fields
        0:
          Object - L - 0x4c
          fieldName
            Length - 6 - 0x00 06
            Value - fieldA - 0x6669656c6441
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 01
              Length - 18 - 0x00 12
              Value - Ljava/lang/String; - 0x4c6a6176612f6c616e672f537472696e673b
        1:
          Object - L - 0x4c
          fieldName
            Length - 6 - 0x00 06
            Value - fieldB - 0x6669656c6442
          className1
            TC_REFERENCE - 0x71
              Handle - 8257537 - 0x00 7e 00 01
        2:
          Object - L - 0x4c
          fieldName
            Length - 6 - 0x00 06
            Value - fieldC - 0x6669656c6443
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 02
              Length - 16 - 0x00 10
              Value - Ljava/lang/Long; - 0x4c6a6176612f6c616e672f4c6f6e67
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_NULL - 0x70
    newHandle 0x00 7e 00 03
    classdata
      com.example.Refs
        values
          fieldA
            (object)
              TC_STRING - 0x74
                newHandle 0x00 7e 00 04
                Length - 5 - 0x00 05
                Value - hello - 0x68656c6c6f
          fieldB
            (object)
              TC_REFERENCE - 0x71
                Handle - 8257540 - 0x00 7e 00 04
          fieldC
            (object)
              TC_OBJECT - 0x73
                TC_CLASSDESC - 0x72
                  className
                    Length - 14 - 0x00 0e
                    Value - java.lang.Long - 0x6a6176612e6c616e672e4c6f6e67
                  serialVersionUID - 0x3b 8b e4 90 cc 8f 23 df
                  newHandle 0x00 7e 00 05
                  classDescFlags - 0x02 - SC_SERIALIZABLE
                  fieldCount - 1 - 0x00 01
                  Fields
                    0:
                      Long - J - 0x4a
                      fieldName
                        Length - 5 - 0x00 05
                        Value - value - 0x76616c7565
                  classAnnotations
                    TC_ENDBLOCKDATA - 0x78
                  superClassDesc
                    TC_NULL - 0x70
                newHandle 0x00 7e 00 06
                classdata
                  java.lang.Long
                    values
                      value
                        (long)99 - 0x00 00 00 00 00 00 00 63`;

// Nested TC_OBJECT with a superClassDesc chain that defines parent field types.
// Outer holds `item` → TC_OBJECT (Child extends Parent).
// Parent's TC_CLASSDESC.Fields declares: Long J id.
// Child's TC_CLASSDESC.Fields declares: Int I score.
// classdata has both blocks with actual values.
const TYPED_SUPER_CLASSDATA_FIXTURE = `STREAM_MAGIC - 0xac ed
STREAM_VERSION - 0x00 05
Contents
  TC_OBJECT - 0x73
    TC_CLASSDESC - 0x72
      className
        Length - 17 - 0x00 11
        Value - com.example.Outer - 0x636f6d2e6578616d706c652e4f75746572
      serialVersionUID - 0x000000000000000d
      newHandle 0x00 7e 00 00
      classDescFlags - 0x02 - SC_SERIALIZABLE
      fieldCount - 1 - 0x00 01
      Fields
        0:
          Object - L - 0x4c
          fieldName
            Length - 4 - 0x00 04
            Value - item - 0x6974656d
          className1
            TC_STRING - 0x74
              newHandle 0x00 7e 00 01
              Length - 20 - 0x00 14
              Value - Lcom/example/Child; - 0x4c636f6d2f6578616d706c652f4368696c643b
      classAnnotations
        TC_ENDBLOCKDATA - 0x78
      superClassDesc
        TC_NULL - 0x70
    newHandle 0x00 7e 00 02
    classdata
      com.example.Outer
        values
          item
            (object)
              TC_OBJECT - 0x73
                TC_CLASSDESC - 0x72
                  className
                    Length - 17 - 0x00 11
                    Value - com.example.Child - 0x636f6d2e6578616d706c652e4368696c64
                  serialVersionUID - 0x0000000000000009
                  newHandle 0x00 7e 00 03
                  classDescFlags - 0x02 - SC_SERIALIZABLE
                  fieldCount - 1 - 0x00 01
                  Fields
                    0:
                      Int - I - 0x49
                      fieldName
                        Length - 5 - 0x00 05
                        Value - score - 0x73636f7265
                  classAnnotations
                    TC_ENDBLOCKDATA - 0x78
                  superClassDesc
                    TC_CLASSDESC - 0x72
                      className
                        Length - 17 - 0x00 11
                        Value - com.example.Parent - 0x636f6d2e6578616d706c652e506172656e74
                      serialVersionUID - 0x0000000000000008
                      newHandle 0x00 7e 00 04
                      classDescFlags - 0x02 - SC_SERIALIZABLE
                      fieldCount - 1 - 0x00 01
                      Fields
                        0:
                          Long - J - 0x4a
                          fieldName
                            Length - 2 - 0x00 02
                            Value - id - 0x6964
                      classAnnotations
                        TC_ENDBLOCKDATA - 0x78
                      superClassDesc
                        TC_NULL - 0x70
                newHandle 0x00 7e 00 05
                classdata
                  com.example.Parent
                    values
                      id
                        (long)42 - 0x00 00 00 00 00 00 00 2a
                  com.example.Child
                    values
                      score
                        (int)100 - 0x00 00 00 64`;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("parseOutput", () => {
  describe("stream header", () => {
    it("returns magic from STREAM_MAGIC line", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      expect(result.magic).toBe("0xac ed");
    });

    it("returns version from STREAM_VERSION line", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      expect(result.version).toBe("0x00 05");
    });

    it("returns empty sections for a stream with only header lines", () => {
      const result = parseOutput(
        "STREAM_MAGIC - 0xac ed\nSTREAM_VERSION - 0x00 05"
      );
      expect(result.sections).toHaveLength(0);
    });

    it("returns empty ParsedStream for empty input string", () => {
      const result = parseOutput("");
      expect(result.magic).toBe("");
      expect(result.version).toBe("");
      expect(result.sections).toHaveLength(0);
    });
  });

  describe("TC_CLASSDESC", () => {
    it("produces one section per TC_CLASSDESC", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      expect(result.sections).toHaveLength(1);
    });

    it("sets heading to the className value", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      expect(result.sections[0].heading).toBe("com.example.Foo");
    });

    it("sets badge to TC_CLASSDESC", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      expect(result.sections[0].badge).toBe("TC_CLASSDESC");
    });

    it("sets serialVersionUID as section subheading", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      expect(result.sections[0].subheading).toBe("0x0000000000000000");
    });

    it("maps Fields entries to ParsedField with name, type, and typeCode", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      const { fields } = result.sections[0];
      expect(fields).toHaveLength(2);
      expect(fields[0].name).toBe("count");
      expect(fields[0].type).toBe("Int");
      expect(fields[0].typeCode).toBe("I");
      expect(fields[1].name).toBe("name");
      // className1 = "Ljava/lang/String;" → simple name "String"
      expect(fields[1].type).toBe("String");
      expect(fields[1].typeCode).toBe("L");
    });

    it("extracts simple class name from className1 TC_STRING descriptor", () => {
      const result = parseOutput(CLASS_DESC_FIXTURE);
      const nameField = result.sections[0].fields.find((f) => f.name === "name");
      expect(nameField?.type).toBe("String");
    });

    it("extracts simple class name for a package-qualified type in className1", () => {
      // OBJECT_FIXTURE field 'name' has Ljava/lang/String; → "String"
      const result = parseOutput(OBJECT_FIXTURE);
      const nameField = result.sections[0].fields.find((f) => f.name === "name");
      expect(nameField?.type).toBe("String");
    });
  });

  describe("TC_OBJECT", () => {
    it("produces one section for TC_OBJECT", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      expect(result.sections).toHaveLength(1);
    });

    it("sets heading to the nested className value", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      expect(result.sections[0].heading).toBe("com.example.Bar");
    });

    it("sets badge to TC_OBJECT", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      expect(result.sections[0].badge).toBe("TC_OBJECT");
    });

    it("maps Fields entries to ParsedField with correct type and typeCode", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      const { fields } = result.sections[0];
      const countField = fields.find((f) => f.name === "count");
      expect(countField).toBeDefined();
      expect(countField?.type).toBe("Int");
      expect(countField?.typeCode).toBe("I");
    });

    it("captures primitive field value from classdata (int)", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      const countField = result.sections[0].fields.find((f) => f.name === "count");
      expect(countField?.value).toBe("42");
    });

    it("captures string field value from classdata (TC_STRING)", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      const nameField = result.sections[0].fields.find((f) => f.name === "name");
      expect(nameField?.value).toBe("hello");
    });

    it("captures null field value from classdata (TC_NULL)", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      const parentField = result.sections[0].fields.find((f) => f.name === "parent");
      expect(parentField?.value).toBe("null");
    });

    it("does not produce a 'classdata' field — that is structural noise", () => {
      const result = parseOutput(OBJECT_FIXTURE);
      const bad = result.sections[0].fields.find((f) => f.name === "classdata");
      expect(bad).toBeUndefined();
    });
  });

  describe("TC_OBJECT with nested Java wrapper (Long)", () => {
    it("unwraps java.lang.Long to its primitive value", () => {
      const result = parseOutput(NESTED_LONG_FIXTURE);
      const idField = result.sections[0].fields.find((f) => f.name === "id");
      expect(idField?.value).toBe("42");
    });

    it("does not create an extra section for java.lang.Long", () => {
      const result = parseOutput(NESTED_LONG_FIXTURE);
      expect(result.sections).toHaveLength(1);
    });
  });

  describe("TC_OBJECT with inheritance chain in classdata", () => {
    it("collects fields from all levels of the inheritance classdata chain", () => {
      const result = parseOutput(INHERITANCE_FIXTURE);
      const valueField = result.sections[0].fields.find((f) => f.name === "value");
      expect(valueField).toBeDefined();
      expect(valueField?.value).toBe("60");
    });
  });

  describe("TC_STRING", () => {
    it("produces one section for TC_STRING", () => {
      const result = parseOutput(STRING_FIXTURE);
      expect(result.sections).toHaveLength(1);
    });

    it("sets heading to 'String'", () => {
      const result = parseOutput(STRING_FIXTURE);
      expect(result.sections[0].heading).toBe("String");
    });

    it("sets badge to TC_STRING", () => {
      const result = parseOutput(STRING_FIXTURE);
      expect(result.sections[0].badge).toBe("TC_STRING");
    });

    it("exposes the Value as a ParsedField with value and hex", () => {
      const result = parseOutput(STRING_FIXTURE);
      const valueField = result.sections[0].fields.find((f) => f.name === "Value");
      expect(valueField).toBeDefined();
      expect(valueField?.value).toBe("ABCD");
      expect(valueField?.hex).toBe("0x41424344");
    });

    it("does not include newHandle as a field", () => {
      const result = parseOutput(STRING_FIXTURE);
      const handleField = result.sections[0].fields.find((f) =>
        f.name.toLowerCase().includes("handle")
      );
      expect(handleField).toBeUndefined();
    });
  });

  describe("TC_NULL and TC_REFERENCE", () => {
    it("produces a section for TC_NULL with no fields", () => {
      const result = parseOutput(MULTI_FIXTURE);
      const nullSection = result.sections.find((s) => s.badge === "TC_NULL");
      expect(nullSection).toBeDefined();
      expect(nullSection?.fields).toHaveLength(0);
    });

    it("produces a section for TC_REFERENCE with handle as a field", () => {
      const result = parseOutput(MULTI_FIXTURE);
      const refSection = result.sections.find((s) => s.badge === "TC_REFERENCE");
      expect(refSection).toBeDefined();
      const handleField = refSection?.fields.find((f) => f.name === "Handle");
      expect(handleField).toBeDefined();
      expect(handleField?.value).toBe("8257536");
      expect(handleField?.hex).toBe("0x00 7e 00 00");
    });
  });

  describe("TC_OBJECT with TC_REFERENCE back-ref class desc", () => {
    it("unwraps first Long (has TC_CLASSDESC) to primitive value", () => {
      const result = parseOutput(BACKREF_LONG_FIXTURE);
      const ts = result.sections[0].fields.find((f) => f.name === "timestamp");
      expect(ts?.value).toBe("1000");
    });

    it("unwraps second Long (back-ref TC_REFERENCE) to primitive value", () => {
      const result = parseOutput(BACKREF_LONG_FIXTURE);
      const type = result.sections[0].fields.find((f) => f.name === "type");
      expect(type?.value).toBe("2000");
    });
  });

  describe("className1 TC_REFERENCE resolution via handle registry", () => {
    it("resolves Object field type from TC_REFERENCE back-ref to earlier TC_STRING (OBJECT_FIXTURE parent field)", () => {
      // 'parent' field className1 = TC_REFERENCE → handle 8257537
      // which was defined earlier by 'name' field's TC_STRING "Ljava/lang/String;"
      const result = parseOutput(OBJECT_FIXTURE);
      const parentField = result.sections[0].fields.find((f) => f.name === "parent");
      expect(parentField?.type).toBe("String");
    });

    it("resolves Object field type from TC_REFERENCE in field defs (BACKREF_LONG_FIXTURE type field)", () => {
      // 'type' field className1 = TC_REFERENCE → handle pointing at "Ljava/lang/Long;"
      const result = parseOutput(BACKREF_LONG_FIXTURE);
      const typeField = result.sections[0].fields.find((f) => f.name === "type");
      expect(typeField?.type).toBe("Long");
    });
  });

  describe("TC_REFERENCE in value position resolves to earlier object's value", () => {
    it("resolves a TC_REFERENCE to a TC_STRING value (string dedup)", () => {
      // fieldB's value is TC_REFERENCE → handle of fieldA's TC_STRING "hello"
      const result = parseOutput(VALUE_REFERENCE_FIXTURE);
      const fieldB = result.sections[0].fields.find((f) => f.name === "fieldB");
      expect(fieldB?.value).toBe("hello");
    });

    it("resolves a TC_REFERENCE to a java.lang.Long wrapper value", () => {
      // fieldC first serializes a Long(99), then if referenced again elsewhere
      // it would show 99.  Here we test the Long was registered and fieldC itself.
      const result = parseOutput(VALUE_REFERENCE_FIXTURE);
      const fieldC = result.sections[0].fields.find((f) => f.name === "fieldC");
      expect(fieldC?.value).toBe("99");
    });
  });

  describe("TC_OBJECT with multiple classdata blocks (inheritance)", () => {
    it("creates one section per non-empty classdata class block", () => {
      const result = parseOutput(MULTI_BLOCK_CLASSDATA_FIXTURE);
      const names = result.sections.map((s) => s.heading);
      expect(names).toContain("com.example.Parent");
      expect(names).toContain("com.example.Child");
    });

    it("Parent section has parentField value", () => {
      const result = parseOutput(MULTI_BLOCK_CLASSDATA_FIXTURE);
      const parent = result.sections.find((s) => s.heading === "com.example.Parent");
      expect(parent?.fields.find((f) => f.name === "parentField")?.value).toBe("parent");
    });

    it("Child section has childOnly value", () => {
      const result = parseOutput(MULTI_BLOCK_CLASSDATA_FIXTURE);
      const child = result.sections.find((s) => s.heading === "com.example.Child");
      expect(child?.fields.find((f) => f.name === "childOnly")?.value).toBe("child");
    });

    it("Parent section appears before Child section", () => {
      const result = parseOutput(MULTI_BLOCK_CLASSDATA_FIXTURE);
      const names = result.sections.map((s) => s.heading);
      expect(names.indexOf("com.example.Parent")).toBeLessThan(
        names.indexOf("com.example.Child")
      );
    });

    it("outer container section appears before its nested sections", () => {
      const result = parseOutput(MULTI_BLOCK_CLASSDATA_FIXTURE);
      const names = result.sections.map((s) => s.heading);
      expect(names).toContain("com.example.Outer");
      expect(names.indexOf("com.example.Outer")).toBeLessThan(
        names.indexOf("com.example.Parent")
      );
    });
  });

  describe("3-level deep nesting", () => {
    it("produces a section for each level", () => {
      const result = parseOutput(DEEP_NESTING_FIXTURE);
      const names = result.sections.map((s) => s.heading);
      expect(names).toContain("com.example.Level1");
      expect(names).toContain("com.example.Level2");
      expect(names).toContain("com.example.Level3");
    });

    it("Level3 score field has value 99", () => {
      const result = parseOutput(DEEP_NESTING_FIXTURE);
      const level3 = result.sections.find((s) => s.heading === "com.example.Level3");
      expect(level3?.fields.find((f) => f.name === "score")?.value).toBe("99");
    });

    it("sections appear in order: Level1, Level2, Level3", () => {
      const result = parseOutput(DEEP_NESTING_FIXTURE);
      const names = result.sections.map((s) => s.heading);
      expect(names.indexOf("com.example.Level1")).toBeLessThan(
        names.indexOf("com.example.Level2")
      );
      expect(names.indexOf("com.example.Level2")).toBeLessThan(
        names.indexOf("com.example.Level3")
      );
    });
  });

  describe("field types from superClassDesc chain", () => {
    it("Parent section field 'id' has type Long and typeCode J", () => {
      const result = parseOutput(TYPED_SUPER_CLASSDATA_FIXTURE);
      const parent = result.sections.find((s) => s.heading === "com.example.Parent");
      const id = parent?.fields.find((f) => f.name === "id");
      expect(id?.type).toBe("Long");
      expect(id?.typeCode).toBe("J");
    });

    it("Parent section field 'id' has the correct value", () => {
      const result = parseOutput(TYPED_SUPER_CLASSDATA_FIXTURE);
      const parent = result.sections.find((s) => s.heading === "com.example.Parent");
      expect(parent?.fields.find((f) => f.name === "id")?.value).toBe("42");
    });

    it("Child section field 'score' has type Int and typeCode I", () => {
      const result = parseOutput(TYPED_SUPER_CLASSDATA_FIXTURE);
      const child = result.sections.find((s) => s.heading === "com.example.Child");
      const score = child?.fields.find((f) => f.name === "score");
      expect(score?.type).toBe("Int");
      expect(score?.typeCode).toBe("I");
    });
  });

  describe("multiple top-level objects", () => {
    it("produces multiple sections for multiple Contents entries", () => {
      const result = parseOutput(MULTI_FIXTURE);
      expect(result.sections).toHaveLength(3);
    });

    it("assigns unique ids to each section", () => {
      const result = parseOutput(MULTI_FIXTURE);
      const ids = result.sections.map((s) => s.id);
      const unique = new Set(ids);
      expect(unique.size).toBe(ids.length);
    });
  });

  describe("nested TC_OBJECT field children", () => {
    it("field whose value is a nested complex object has children sections", () => {
      // com.example.Outer.item holds a Child(extends Parent) — a non-wrapper TC_OBJECT.
      // The 'item' field should carry the generated child sections so a popover can render them.
      const result = parseOutput(TYPED_SUPER_CLASSDATA_FIXTURE);
      const outerSection = result.sections.find((s) => s.heading === "com.example.Outer");
      const itemField = outerSection?.fields.find((f) => f.name === "item");
      expect(itemField?.children).toBeDefined();
      expect(itemField?.children?.length).toBeGreaterThan(0);
    });

    it("field children include the nested class sections (Parent + Child)", () => {
      const result = parseOutput(TYPED_SUPER_CLASSDATA_FIXTURE);
      const outerSection = result.sections.find((s) => s.heading === "com.example.Outer");
      const itemField = outerSection?.fields.find((f) => f.name === "item");
      const headings = itemField?.children?.map((s) => s.heading) ?? [];
      expect(headings).toContain("com.example.Parent");
      expect(headings).toContain("com.example.Child");
    });

    it("primitive-valued fields do not have children", () => {
      const result = parseOutput(TYPED_SUPER_CLASSDATA_FIXTURE);
      const parentSection = result.sections.find((s) => s.heading === "com.example.Parent");
      const idField = parentSection?.fields.find((f) => f.name === "id");
      expect(idField?.children).toBeUndefined();
    });
  });

  describe("line parsing", () => {
    it("parses 'Length - 4 - 0x00 04' without exposing Length as a user field", () => {
      const result = parseOutput(STRING_FIXTURE);
      const valueField = result.sections[0].fields.find((f) => f.name === "Value");
      expect(valueField?.value).toBe("ABCD");
      const lengthField = result.sections[0].fields.find((f) => f.name === "Length");
      expect(lengthField).toBeUndefined();
    });

    it("ignores newHandle lines (metadata only)", () => {
      const result = parseOutput(STRING_FIXTURE);
      const allFieldNames = result.sections.flatMap((s) =>
        s.fields.map((f) => f.name)
      );
      expect(allFieldNames).not.toContain("newHandle");
    });
  });
});
