# UniFi Protect Doorbell Live Card

Lovelace card for the [UniFi Protect Doorbell Live](https://github.com/xmikedanielsx/unifi-doorbell-live) integration.

Features:

- inline 16:9 live video preview on the dashboard card
- tap the preview to open a `92vw x 86vh` modal with audio on and the mic off
- notification deep links with `?doorbell=1` (`?ring=1` alias retained)
- auto-open only on explicitly registered client IDs
- Home Assistant camera stream with audio when available
- talkback through the companion HA integration
- audio and mic levels shown as green rings around the circular speaker and mic controls
- iOS-style controls that fade out when idle; hover on desktop, tap the video on touch screens
- microphone and speaker selectors with per-device choices remembered in browser local storage

## Install with HACS

1. In HACS, open **Frontend** (or **Dashboard**).
2. Use the three-dot menu and choose **Custom repositories**.
3. Add `xmikedanielsx/unifi-doorbell-live-card` with category **Dashboard/Plugin**.
4. Install the repository.
5. Reload the browser.

Newer Home Assistant versions may call HACS **Settings -> Marketplace** and offer **Add from link**. The same repository URL applies.

## Dashboard resource

If HACS does not add the resource automatically, add this as a **JavaScript module**:

```text
/local/community/unifi-doorbell-live-card/doorbell-live-card.js
```

Older HACS installs may also use:

```text
/hacsfiles/unifi-doorbell-live-card/doorbell-live-card.js
```

## Card example

```yaml
type: custom:doorbell-live-card
camera_entity: camera.front_door
title: Front Door
target_id: doorbell-browser
target_name: Doorbell browser
default_muted: true
```

The integration repository is required for WebSocket commands, talkback, and client registration.

Microphone and speaker selection is available in the doorbell modal. Choices are saved in that browser/device's local storage, so a kitchen tablet, a MacBook browser, and other registered clients keep separate settings. Storage keys are scoped by `target_id` (or the Browser Mod browser ID when `target_id` is absent), and device lists refresh automatically when devices are connected or removed.

The modal uses a full-bleed stream with the camera title, `Live` badge, and **Settings** link on the upper left, and the mic and speaker selectors on the upper right. Controls fade out like FaceTime: they appear on mouse movement on desktop, and the first tap on the video reveals them on touch screens (tap again to hide). The compact bottom bar has only a speaker button (speaker icon when on, crossed-out speaker when off), a mic button (white mic when talking, crossed-out red mic when idle), and a red close button, with no status text. The speaker and mic controls have a thin 2px border at all times; green level fill is off by default and can be enabled from the **Settings** link. Tapping the inline preview always opens the modal with audio on and the mic off; `default_muted` still applies to opens triggered by doorbell events or notification links.

## Compatibility

Use card release `v1.1.10` or newer with integration release `v1.1.0` or newer. Audio device switching requires a browser that supports `enumerateDevices()`, `getUserMedia()`, and `HTMLMediaElement.setSinkId()`.

See [CHANGELOG.md](CHANGELOG.md).
