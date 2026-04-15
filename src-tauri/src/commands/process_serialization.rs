use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Command;
use tauri::{AppHandle, Manager};

const JAVA_MAGIC: [u8; 2] = [0xAC, 0xED];
const JAVA_MAGIC_HEX: &str = "aced";

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub enum DetectedType {
    RawBinary,
    HexEncoded,
}

/// Detect what kind of Java serialized data is in `bytes`.
/// Returns Ok(DetectedType) or Err(human-readable message).
pub fn detect_content(bytes: &[u8]) -> Result<DetectedType, String> {
    if bytes.len() < 2 {
        return Err("Input is too short to be valid Java serialized data.".to_string());
    }

    // Raw binary: starts with the two Java serialization magic bytes
    if bytes[0] == JAVA_MAGIC[0] && bytes[1] == JAVA_MAGIC[1] {
        return Ok(DetectedType::RawBinary);
    }

    // Hex-encoded text: content is valid ASCII hex
    if let Ok(text) = std::str::from_utf8(bytes) {
        let hex: String = text
            .chars()
            .filter(|c| !c.is_ascii_whitespace())
            .collect::<String>()
            .to_lowercase();

        if hex.len() < 4 {
            return Err("Input is too short to be valid Java serialized data.".to_string());
        }

        // Check for non-hex characters
        if !hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(
                "File contains non-hex characters and does not appear to be raw binary Java \
                 serialized data either. Expected either raw binary (starting with bytes 0xAC \
                 0xED) or hex-encoded text (starting with 'aced')."
                    .to_string(),
            );
        }

        // Odd number of hex chars
        if hex.len() % 2 != 0 {
            return Err(format!(
                "File has an odd number of hex characters ({}) — each byte requires exactly 2 \
                 hex digits.",
                hex.len()
            ));
        }

        // Must start with Java magic in hex
        if !hex.starts_with(JAVA_MAGIC_HEX) {
            let found = &hex[..4.min(hex.len())];
            return Err(format!(
                "Hex-encoded content does not start with Java serialization magic 'aced' \
                 (found '{found}'). This does not appear to be Java serialized data."
            ));
        }

        return Ok(DetectedType::HexEncoded);
    }

    Err(
        "File is not valid UTF-8 text and does not begin with Java serialization magic bytes \
         (0xAC 0xED). This does not appear to be Java serialized data."
            .to_string(),
    )
}

/// Build java -jar args for the detected type and path/value.
pub fn build_args_for_type(detected: &DetectedType, path_or_value: &str) -> Vec<String> {
    match detected {
        DetectedType::RawBinary => vec!["-r".to_string(), path_or_value.to_string()],
        DetectedType::HexEncoded => vec!["-f".to_string(), path_or_value.to_string()],
    }
}

/// Build args when the input is a hex string passed directly (no file).
pub fn build_args_hex_string(hex: &str) -> Vec<String> {
    vec![hex.to_string()]
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ProcessRequest {
    /// Path to an uploaded file (Rust will detect its type).
    pub file_path: Option<String>,
    /// Hex string pasted/typed by the user (already validated client-side).
    pub text_hex: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ProcessResult {
    pub raw_output: String,
    pub output_file_path: String,
    pub success: bool,
    pub error: Option<String>,
    /// The detected input type, for display in the UI
    pub detected_type: Option<String>,
}

#[tauri::command]
pub fn process_serialization(
    app: AppHandle,
    request: ProcessRequest,
) -> Result<ProcessResult, String> {
    // 1. Resolve JAR
    let resource_dir = app
        .path()
        .resource_dir()
        .map_err(|e| format!("Failed to get resource dir: {e}"))?;

    let jar_path: PathBuf = resource_dir.join("SerializationDumper.jar");
    if !jar_path.exists() {
        return Err(format!(
            "SerializationDumper.jar not found at: {}",
            jar_path.display()
        ));
    }

    // 2. Check Java
    match Command::new("java").arg("-version").output() {
        Err(_) => {
            return Ok(ProcessResult {
                raw_output: String::new(),
                output_file_path: String::new(),
                success: false,
                error: Some(
                    "Java is not installed or not found in PATH. \
                     Please install Java 8+ and restart the application."
                        .to_string(),
                ),
                detected_type: None,
            });
        }
        Ok(ref out) if !out.status.success() && out.stdout.is_empty() && out.stderr.is_empty() => {
            return Ok(ProcessResult {
                raw_output: String::new(),
                output_file_path: String::new(),
                success: false,
                error: Some("Java version check failed.".to_string()),
                detected_type: None,
            });
        }
        _ => {}
    }

    // 3. Determine args based on input source
    let (extra_args, detected_type_label) = if let Some(ref hex) = request.text_hex {
        // Text input: already validated hex by the frontend, pass directly
        (build_args_hex_string(hex), "Hex String".to_string())
    } else if let Some(ref path) = request.file_path {
        // File input: read content and auto-detect type
        let content = std::fs::read(path)
            .map_err(|e| format!("Failed to read file '{}': {e}", path))?;

        match detect_content(&content) {
            Ok(detected) => {
                let label = match detected {
                    DetectedType::RawBinary => "Raw Binary",
                    DetectedType::HexEncoded => "Hex File",
                }
                .to_string();
                (build_args_for_type(&detected, path), label)
            }
            Err(msg) => {
                return Ok(ProcessResult {
                    raw_output: String::new(),
                    output_file_path: String::new(),
                    success: false,
                    error: Some(msg),
                    detected_type: None,
                });
            }
        }
    } else {
        return Err("Either file_path or text_hex must be provided.".to_string());
    };

    // 4. Execute
    let output = Command::new("java")
        .arg("-jar")
        .arg(&jar_path)
        .args(&extra_args)
        .output()
        .map_err(|e| format!("Failed to execute java: {e}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    if !output.status.success() {
        return Ok(ProcessResult {
            raw_output: stdout,
            output_file_path: String::new(),
            success: false,
            error: Some(if stderr.is_empty() {
                format!("Process exited with code: {:?}", output.status.code())
            } else {
                stderr
            }),
            detected_type: Some(detected_type_label),
        });
    }

    // 5. Persist output
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data dir: {e}"))?;

    std::fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("Failed to create app data dir: {e}"))?;

    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let output_path = app_data_dir.join(format!("output_{timestamp}.txt"));
    std::fs::write(&output_path, &stdout)
        .map_err(|e| format!("Failed to write output file: {e}"))?;

    Ok(ProcessResult {
        raw_output: stdout,
        output_file_path: output_path.to_string_lossy().to_string(),
        success: true,
        error: None,
        detected_type: Some(detected_type_label),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // --- detect_content tests (written before implementation) ---

    #[test]
    fn detects_raw_binary_from_magic_bytes() {
        let data = vec![0xAC, 0xED, 0x00, 0x05, 0x74];
        assert_eq!(detect_content(&data).unwrap(), DetectedType::RawBinary);
    }

    #[test]
    fn detects_hex_encoded_starting_with_aced() {
        let data = b"aced0005740004abcd".to_vec();
        assert_eq!(detect_content(&data).unwrap(), DetectedType::HexEncoded);
    }

    #[test]
    fn detects_hex_encoded_with_uppercase() {
        let data = b"ACED0005".to_vec();
        assert_eq!(detect_content(&data).unwrap(), DetectedType::HexEncoded);
    }

    #[test]
    fn detects_hex_encoded_with_spaces() {
        let data = b"ac ed 00 05".to_vec();
        assert_eq!(detect_content(&data).unwrap(), DetectedType::HexEncoded);
    }

    #[test]
    fn error_on_too_short_input() {
        let result = detect_content(&[0xAC]);
        assert!(result.is_err());
        assert!(result.unwrap_err().to_lowercase().contains("too short"));
    }

    #[test]
    fn error_on_hex_not_starting_with_aced() {
        let data = b"deadbeef".to_vec();
        let err = detect_content(&data).unwrap_err();
        assert!(err.contains("aced") || err.contains("dead"));
    }

    #[test]
    fn error_on_non_hex_non_binary_content() {
        let data = b"Hello, World! This is not serialized data.".to_vec();
        assert!(detect_content(&data).is_err());
    }

    #[test]
    fn error_on_odd_length_hex() {
        let data = b"aced0".to_vec();
        let err = detect_content(&data).unwrap_err();
        assert!(err.to_lowercase().contains("odd"));
    }

    // --- build_args_for_type tests ---

    #[test]
    fn raw_binary_args_use_dash_r() {
        let args = build_args_for_type(&DetectedType::RawBinary, "/tmp/data.bin");
        assert_eq!(args, vec!["-r", "/tmp/data.bin"]);
    }

    #[test]
    fn hex_encoded_args_use_dash_f() {
        let args = build_args_for_type(&DetectedType::HexEncoded, "/tmp/data.hex");
        assert_eq!(args, vec!["-f", "/tmp/data.hex"]);
    }

    #[test]
    fn hex_string_args_pass_value_directly() {
        let args = build_args_hex_string("aced0005");
        assert_eq!(args, vec!["aced0005"]);
        assert_eq!(args.len(), 1);
    }
}
