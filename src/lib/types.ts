export interface ProcessRequest {
  /** Path to uploaded file — Rust will detect its type automatically */
  file_path?: string;
  /** Hex string from the text input — already validated client-side */
  text_hex?: string;
}

export interface ProcessResult {
  raw_output: string;
  output_file_path: string;
  success: boolean;
  error: string | null;
  detected_type: string | null;
}

export interface ParsedField {
  name: string;
  type: string | null;
  typeCode: string | null;
  value: string | null;
  hex: string | null;
  /** Nested sections produced when this field's value is a complex object. */
  children?: ParsedSection[];
}

export interface ParsedSection {
  id: string;
  heading: string;
  subheading: string | null;
  badge: string | null;
  fields: ParsedField[];
}

export interface ParsedStream {
  magic: string;
  version: string;
  sections: ParsedSection[];
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  detectedType: string;
  inputLabel: string;
  outputFilePath: string;
  rawOutput: string;
}
