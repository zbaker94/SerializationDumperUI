# SerializationDumperUI

A desktop GUI for [SerializationDumper](https://github.com/NickstaDB/SerializationDumper) — a tool by [@NickstaDB](https://github.com/NickstaDB) that parses Java serialized object streams into a human-readable format.

This app wraps the SerializationDumper JAR in a native Tauri window, letting you inspect serialized Java data without touching the command line.

---

## What it does

Drop in a file or paste a hex string, click **Process**, and see the deserialized structure rendered as a flat page of field cards organized by class.

- **File input** — open a `.hex`, `.ser`, or raw binary file via the file picker or drag and drop
- **Hex string input** — paste a hex string directly into the text area
- **Structured viewer** — each serialized object becomes a section with a card per field showing name, Java type, value, and raw hex
- **Hover popover** — fields whose value is a nested object show a hover card with the nested fields for quick inspection
- **History** — the last 50 processed inputs are saved locally so you can reopen any previous result without reprocessing

---

## Requirements

- **Java** must be installed and on your `PATH`. Download from [adoptium.net](https://adoptium.net) if needed.

---

## Building from source

```bash
# Install frontend dependencies
npm install

# Run in development mode
npm run tauri dev

# Build a production binary
npm run tauri build
```

Rust and the [Tauri CLI](https://tauri.app/start/prerequisites/) are required to build. `SerializationDumper.jar` must be present at `src-tauri/resources/SerializationDumper.jar` before building.

---

## Credits

All parsing credit goes to [SerializationDumper](https://github.com/NickstaDB/SerializationDumper) by NickstaDB. This project is a graphical frontend only — it bundles the JAR and invokes it at runtime.
