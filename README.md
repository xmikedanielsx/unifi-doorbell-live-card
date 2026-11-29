# UniFi Protect Doorbell Live Card

Lovelace card for the [UniFi Protect Doorbell Live](https://github.com/xmikedanielsx/unifi-doorbell-live) integration.

Features:

- inline 16:9 live video preview on the dashboard card
- tap the preview to open a `92vw x 86vh` modal with audio on and the mic off
- notification deep links with `?doorbell=1` (`?ring=1` alias retained)
- Browser Mod push to a hidden auto dashboard without a tap
- auto-open only on explicitly allowlisted Home Assistant device IDs
- auto-opened modals return to the previous page on close, with an optional no-interaction timeout
- uploaded target-sound MP3 playback on allowlisted auto-open browsers
- multi-doorbell event routing with `entry_id` or `camera_entity`
- Home Assistant camera stream with audio when available
- talkback through the companion HA integration
- live doorbell audio level shown as a thin ring around the speaker control
- mic ring follows the microphone while talkback is active
- iOS-style controls that fade out when idle; hover on desktop, tap the video on touch screens
- microphone and speaker selectors with per-device choices remembered in browser local storage

## Install

Follow the [step-by-step HACS install guide](https://github.com/xmikedanielsx/unifi-doorbell-live/blob/main/INSTALL.md). It covers both repositories, Browser Mod, both Simple and Standalone modes, and [clean uninstallation](https://github.com/xmikedanielsx/unifi-doorbell-live/blob/main/INSTALL.md#uninstall--clean-removal).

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
target_id: DEVICE_ID_FROM_HA
target_name: Doorbell browser
default_muted: true
auto_open_return_seconds: 30
```

Find `target_id` in Home Assistant under **Settings → Devices & services → Devices**. Search the device, click it, and copy the hex ID from the URL (`/config/devices/device/<device-id>`). The same ID must be in the integration's `auto_open_targets`. Use a placeholder like `DEVICE_ID_FROM_HA` only as documentation, never a real ID.

With multiple doorbells, add the hub ID so this card only reacts to its own events:

```yaml
type: custom:doorbell-live-card
entry_id: your-entry-id-here
camera_entity: camera.front_door
title: Front Door
target_id: DEVICE_ID_FROM_HA
default_muted: true
```

`auto_open_return_seconds` is optional. When a doorbell event auto-opens the card on an allowlisted target, no tap, key press, or scroll for that many seconds closes the modal and returns to the page it came from. Interaction cancels only the timeout; closing the auto-opened modal still returns. Set it to `0` to disable the timeout. Manual preview opens and notification taps keep their existing behavior. The integration can also set a hub-wide default.

## Push to a hidden auto dashboard with Browser Mod

If the target device is showing another dashboard, a normal card cannot receive the doorbell event. Browser Mod solves this by navigating that registered browser to the helper dashboard when a ring arrives. That dashboard, not a listener on every page, is the single place that needs the doorbell cards.

Create one dashboard named **UniFi Doorbells** with URL path `/unifi-doorbells` and `show_in_sidebar: false`. Put one `custom:doorbell-live-card` on it for each doorbell. This is the only dashboard auto targets require. Adding the card to personal dashboards is optional and entirely up to each user.

Browser Mod is only required for this no-tap push behavior. Install it from HACS. In current Browser Mod versions the **Register** switch in `/browser-mod` is available only to admin users. If the target device signs in with a non-admin user, open the Browser Mod integration settings as an admin and turn on **Auto-register**, then reload the target browser once. It will register itself without an admin login, and you can turn Auto-register off again afterward. The alternative is to temporarily sign in as admin on the target browser, enable **Register**, and then sign back in with the normal user. Find the resulting device under **Settings → Devices & services → Browser Mod** and use it as `browser_id` below. You can target several registered browsers by listing several device IDs.

Home Assistant only lets admin users subscribe to custom events. A non-admin tablet therefore cannot auto-open directly from a card sitting on its current dashboard, but the Browser Mod URL push below still works: the URL arguments open the matching card's modal without needing that event subscription.

```yaml
alias: Doorbell - push to auto dashboard
trigger:
  - platform: event
    event_type: doorbell_live_unifi_doorbell
action:
  - service: browser_mod.navigate
    data:
      browser_id:
        - YOUR_BROWSER_MOD_DEVICE_ID
      path: >-
        /unifi-doorbells/live?doorbell=1&auto_return=1&entry_id={{ trigger.event.data.entry_id }}&camera_entity={{ trigger.event.data.camera_entity | urlencode }}&event_id={{ trigger.event.data.event_id }}&target_sound_url={{ trigger.event.data.target_sound_url | urlencode }}&target_sound_volume={{ trigger.event.data.target_sound_volume }}
```

The card reads `doorbell=1` on arrival and opens the modal. `auto_return=1` makes this a timed push instead of an untimed notification tap. `entry_id` and `camera_entity` make only the matching card open when the dashboard contains several doorbells. The no-interaction timeout then returns the browser to the dashboard it was on before the ring. The helper dashboard stays hidden from the sidebar with `show_in_sidebar: false`; direct URL navigation still works.

The `event_id`, `target_sound_url`, and `target_sound_volume` arguments carry the uploaded target sound to a browser that was on another dashboard. Keep the device ID in the integration's `auto_open_targets` as well, so the integration includes the sound for that target. The Browser Mod automation itself does not use that allowlist.

The target sound is configured and uploaded in the integration options. Browsers may require one prior tap or click on the dashboard before they allow unmuted playback; if playback is blocked, the card retries on the first interaction.

Microphone and speaker selection needs a secure context. If the tablet opens Home Assistant over plain HTTP (for example a direct internal IP), `navigator.mediaDevices` is unavailable and the dropdowns show "unavailable". Use an HTTPS URL in the companion app for talkback.

The integration repository is required for WebSocket commands, talkback, and client registration.

Microphone and speaker selection is available in the doorbell modal. Choices are saved in that browser/device's local storage, so a kitchen tablet, a MacBook browser, and other registered clients keep separate settings. Storage keys are scoped by `target_id` (or the Browser Mod browser ID when `target_id` is absent), and device lists refresh automatically when devices are connected or removed.

The modal uses a full-bleed stream with the camera title and `Live` badge on the upper left, and the mic and speaker selectors on the upper right. Controls fade out like FaceTime: they appear on mouse movement on desktop, and the first tap on the video reveals them on touch screens (tap again to hide). The compact bottom bar has only a speaker button (speaker icon when on, crossed-out speaker when off), a mic button (white mic when talking, crossed-out red mic when idle), and a red close button. The speaker and mic controls have a thin ring; it fills green with the live doorbell audio level, and the mic ring follows talkback. Tapping the inline preview always opens the modal with audio on and the mic off; `default_muted` still applies to opens triggered by doorbell events or notification links.

See [CHANGELOG.md](CHANGELOG.md).
