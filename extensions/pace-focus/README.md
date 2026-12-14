# Pace Focus browser extension

**Start focus** asks what you're working on and accepts up to eight study site addresses for that timer. With the extension installed, Pace opens one separate browser window containing those sites. Other websites are blocked in that window. The selected hosts and their subdomains are allowed. Add a site’s sign-in host to the list if it uses a separate sign-in page.

## Install on desktop Chrome, Edge, or Brave

1. From the [Pace edits branch](https://github.com/DarkStar541/Pace/tree/design/neutral-apple-inspired), choose **Code → Download ZIP** and unzip the download.
2. Open your browser’s extensions page. Use `chrome://extensions` in Chrome, `edge://extensions` in Edge, or `brave://extensions` in Brave.
3. Turn on **Developer mode**. Choose **Load unpacked** and select the `extensions/pace-focus` folder inside the unzipped repository.
4. Open the published [Pace Focus page](https://paces.lovable.app/focus). Add your study sites and choose **Start focus**.

Blocking stays on while the timer is paused. It ends when the countdown reaches zero, you finish or discard the timer, or you close the window. You can also choose **End website blocking** from the extension’s toolbar menu. The extension uses browser tab permissions to look at addresses only when enforcing the current Focus window’s rules. It keeps the active list in local browser session storage.

The web-only experience in Safari, Firefox, and other browsers opens a window of study links. Website blocking requires an extension supported by that browser. This build is for desktop Chromium browsers. Browser settings, internal browser pages, existing windows, device apps, and network requests made inside an allowed page are outside the scope of this distraction filter.
