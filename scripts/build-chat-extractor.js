'use strict';

// Build the existing PDFKit/Vision adapter before user-initiated macOS launches.
// This script never starts Sorlo or opens windows.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
if (process.platform === 'darwin') {
  const root = path.resolve(__dirname, '..');
  const source = path.join(root, 'app', 'ask-sorlo-apple-text.swift');
  const output = path.join(root, 'build', 'ask-sorlo-apple-text');
  if (!fs.existsSync(output) || fs.statSync(output).mtimeMs < fs.statSync(source).mtimeMs) {
    try {
      fs.mkdirSync(path.dirname(output), { recursive: true });
      execFileSync('/usr/bin/swiftc', ['-module-cache-path', path.join(root, 'build', 'swift-cache'), '-O', source, '-o', output], { stdio: 'pipe', timeout: 300000 });
      console.log('Sorlo PDF and image text extractor built.');
    } catch (error) {
      console.warn(error.code === 'ETIMEDOUT' ? 'Building the PDF/image extractor timed out. Run npm run build:ask-sorlo-mac to finish setup.' : 'The PDF/image extractor could not be built. Check Apple Command Line Tools and run npm run build:ask-sorlo-mac for compiler details. Other supported file types remain readable.');
    }
  }
}
