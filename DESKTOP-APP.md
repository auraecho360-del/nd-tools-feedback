# ND TOOLS Admin for Windows

This desktop application opens the existing ND TOOLS Feedback Admin dashboard in a dedicated Windows window.

## Features
- Dedicated Windows desktop window
- Uses the existing Cloudflare Worker dashboard and admin login
- No separate database or password is created
- External links are opened outside the app
- Node integration is disabled; context isolation and sandboxing are enabled

## Build
GitHub Actions builds a Windows x64 NSIS installer when the app files change or when the workflow is manually started.

The installer is uploaded as the `ND-TOOLS-ADMIN-Windows` workflow artifact. It is not code-signed, so Windows may show a SmartScreen warning.
