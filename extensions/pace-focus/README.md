# Pace Focus browser extension

**Start focus** asks what you're working on and accepts up to eight study site addresses for that timer. With the extension installed, Pace opens one separate browser window containing those sites. Other websites are blocked in that window. The selected hosts and their subdomains are allowed. Add a site’s sign-in host to the list if it uses a separate sign-in page.

## Install on desktop Chrome, Edge, or Brave

1. From the [Pace edits branch](https://github.com/DarkStar541/Pace/tree/design/neutral-apple-inspired), choose **Code → Download ZIP** and unzip the download.
2. Open your browser’s extensions page. Use `chrome://extensions` in Chrome, `edge://extensions` in Edge, or `brave://extensions` in Brave.
3. Turn on **Developer mode**. Choose **Load unpacked** and select the `extensions/pace-focus` folder inside the unzipped repository.
4. Open the published [Pace Focus page](https://paces.lovable.app/focus). Add your study sites and choose **Start focus**.

## Try Pace Focus on macOS Safari

1. Download and unzip the edits branch as above. Install and open Xcode on your Mac.
2. In Terminal, open the unzipped repo folder and run `bash extensions/pace-focus/build-safari.sh`. The script creates a macOS Safari Web Extension project in `pace-safari-build`.
3. Open the generated Xcode project. Select the **Pace Focus** macOS app scheme, choose your signing team if Xcode asks, and click **Run**.
4. In **Safari → Settings → Extensions**, turn on **Pace Focus**. Give it access to Pace and **All Websites** so it can redirect other sites in the Focus window. Reload the published [Pace Focus page](https://paces.lovable.app/focus) and start a timer with study sites.

If a local build is missing in Safari, check **Safari → Settings → Advanced → Show features for web developers**, then **Settings → Developer → Allow unsigned extensions** for local testing. In older Safari versions this option is in the Develop menu. Safari resets this checkbox when Safari quits. Run the app again and open Settings manually. If the app button fails after editing bundle IDs, compare the identifier in the generated `ViewController.swift` with the extension target’s Bundle Identifier. They must match exactly and the extension identifier must begin with the app identifier plus a dot. [Apple’s Safari testing guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)

### Keep Pace Focus enabled after Safari quits

Safari requires a signed build to avoid the unsigned extension checkbox. If you already have access to an enrolled Apple Developer Program team, sign in to the team in **Xcode → Settings → Accounts**. Under **Signing & Capabilities**, enable **Automatically manage signing** and select that same team for both **Pace Focus** and **Pace Focus Extension**. Use matching bundle IDs, with the extension ID beginning with the app’s ID followed by a dot. Run the development build, enable it in Safari, then quit and reopen Safari to confirm it stays enabled.

For a build other people can install, archive the app and distribute it through the Mac App Store or export a Developer ID signed and notarized copy. The repository includes the source and packaging script. A signed download requires an Apple development or distribution identity. [Apple’s Safari distribution guide](https://developer.apple.com/documentation/safariservices/distributing-your-safari-web-extension)

Safari redirects off-list pages back to the Focus notice. Safari may start an off-list network request before the redirect. Its extension API lacks the per-tab network rules used in Chromium. [Browser support for per-tab rules](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/declarativeNetRequest/RuleCondition#browser_compatibility)

Blocking stays on while the timer is paused. It ends when the countdown reaches zero, you finish or discard the timer, or you close the window. You can also choose **End website blocking** from the extension’s toolbar menu. The extension uses browser tab permissions to look at addresses only when enforcing the current Focus window’s rules. It keeps the active list in local browser session storage.

The web-only experience opens a window of study links. The extensions cover desktop Chromium and macOS Safari. Browser settings, internal browser pages, existing windows, device apps, and network requests made inside an allowed page are outside the scope of this distraction filter.
