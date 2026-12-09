# Sorlo website

A buildless, responsive project showcase inspired by the dark website concept. Plain HTML, CSS, and a small progressive enhancement for navigation; no frontend dependencies, remote fonts, analytics, or API credentials.

## Build and preview

From the repository root:

```sh
npm run website:build
npm run website:preview
```

Open http://127.0.0.1:4173. The build writes only to ignored `dist/website/`. Stop the preview server with Ctrl+C.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` builds and deploys **only** `dist/website/`. In the repository's Settings → Pages, choose **GitHub Actions** as the publishing source. Changes to the website or the canonical logo assets on `main` trigger deployment; the workflow also supports manual runs.

Expected project URL: https://KennedyASmith.github.io/final_project/

Relative asset paths support the `/final_project/` project prefix as well as a future custom domain. No custom domain is configured. No app installer or public release is advertised.

GitHub workflow reference: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages

## Positioning

The main product pillars are **Customizability**, **AI Functionality**, and **Automation**, in that order. Each appears in the hero and feature overview with a dedicated section. The appearance study offers three local theme previews with labeled toggle buttons; it changes only the illustration, not browser or app preferences. It is explicitly labeled as an illustration. Desktop/mobile rendering and all three selected theme states were verified on 9 December 2026. Task Flows still distinguishes its authoring prototype from future live automation.

## Assets

- `app/assets/sorlo-mark.svg` and `app/assets/sorlo-app-icon.svg` are canonical. Every build copies them into the website output; the local `website/assets/` copies also allow direct source preview.
- `website/assets/sorlo-explorer.png` is a **fresh capture of the current application on macOS, 9 December 2026**, not an image-generation mockup. The app was booted from current `app/main.js`, using a separate temporary Electron profile and a sample Studio folder containing purpose-made files. It used the supported Sorlo Dark theme, System font, and File details pane with Project notes.md selected. No provider request or filesystem operation was performed on user files. Software rendering was used because the native computer-control service was unavailable and hardware capture returned UnknownVizError. The native Electron page capture was resized to 1600 px wide. The website uses CSS crops of this same screenshot for feature details.
- The Chat conversation and Task Flow diagram are accessible HTML illustrations, explicitly labeled as examples rather than application screenshots. The chat content uses the same sample Project notes.md; the flow describes future AI execution and background automation without implying that the runtime exists. No model request or live file automation runs on this website.
- The older app screenshots and generated website concept images are not shipped with the website.

To refresh the screenshot, boot the current app with a dedicated sample folder/profile, select a representative file in File details, and capture its content. Preserve an honest screenshot; do not synthesize UI. Check for personal paths, files, credentials, or chat history before publishing.

## Verification

Validation on 9 December 2026: static build and JavaScript syntax passed; all local HTML references resolve in the deployment artifact; the local preview returned HTTP 200. Offscreen Chromium rendering at 1440 px and 390 px showed no horizontal page overflow, broken images, missing anchor targets, or renderer console errors. Desktop/mobile captures were visually inspected. Native browser automation was unavailable; Safari, Windows browsers, screen readers, and full app behavior were not tested. These website checks are separate from the desktop application's functionality. A website deployment does not establish Windows/macOS feature parity or advance the app's phase gates.
