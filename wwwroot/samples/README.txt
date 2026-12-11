Public synthetic demo files; never put uploaded user files here.
RC2: application reads per-ID JSON payloads in /data/sample-files via FileProvider, not a direct PDF URL.
Each payload preserves original bytes and carries file ID, name, MIME type, byte length and SHA-256.
Regenerate with python scripts/build-sample-transport.py when demo files change.
The standalone sample-article.pdf is a test asset, not a fallback for missing records.
