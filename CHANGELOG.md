# Changelog

## 1.3.0

- Browser Mod push URLs now carry `event_id`, `target_sound_url`, and `target_sound_volume`, so uploaded target sounds play on the pushed browser too.
- Corrected the Browser Mod automation event trigger to `doorbell_live_unifi_doorbell` (the event the integration actually fires).
- Documented that microphone and speaker selection requires HTTPS.

## 1.2.9

- URL arguments (`doorbell`, `entry_id`, `camera_entity`, `auto_return`) are now handled before event subscriptions, so Browser Mod push opens the modal on non-admin browsers too.
- Custom-event subscription failures no longer stop URL opens or manual previews.

## 1.2.8

- Documented current Browser Mod registration: the Register switch is admin-only, so non-admin target users need temporary Auto-register or a temporary admin login.
- Corrected the push automation path to `/unifi-doorbells/live`.

## 1.2.7

- Browser Mod push cleanup and documentation refinements.

## 1.2.6

- Browser Mod pushes now return to the dashboard the browser came from instead of landing back on the doorbell dashboard after the timeout.

## 1.2.5

- Browser Mod pushes now use `auto_return=1` so the modal follows the no-interaction timeout and returns the browser to the previous dashboard.
- `entry_id`, `camera_entity`, and `auto_return` are removed from the URL after the modal closes.

## 1.2.4

- Added Browser Mod push support: `?doorbell=1` now accepts optional `entry_id` and `camera_entity` URL parameters so one hidden dashboard can hold several doorbells and only the matching card opens.
- Documented the Browser Mod automation that navigates a registered browser to the auto dashboard and returns after the no-interaction timeout.

## 1.2.3

- Card editor and documentation now label `target_id` as the Home Assistant device ID.
- Documented how to find a device ID under Devices/Entities and use the same value in the integration allowlist.

## 1.2.2

- Auto-opened modals on allowlisted targets now return to the previous page when closed, whether or not the user interacted.
- Added an interaction-aware timeout: with no tap, key press, or scroll, the modal closes and returns automatically. The hub default is 30 seconds, and cards can override it with `auto_open_return_seconds`.
- Manual previews and notification taps keep their existing behavior.

## 1.2.1

- Fixed the opened modal being pinned to the upper left: the overlay now uses flex centering, so the video dialog is centered in the viewport.

## 1.2.0

- Added browser playback for the integration's uploaded target-sound MP3 on allowlisted auto-open targets.
- Added doorbell event filtering by `entry_id` or `camera_entity` for multiple doorbells.
- Routed WebSocket config, registration, and talkback commands by `entry_id`/`camera_entity`.
- Optional `entry_id` field in the card editor.
- Deduplicated target-sound playback when several cards share one dashboard.

## 1.1.12

- Keep retrying the audio meter when HA starts with a silent HLS video and swaps to the WebRTC player with audio, so the speaker ring always attaches to the live audio track.

## 1.1.11

- Removed the Settings link and panel; meters are always on.
- Halved the meter ring thickness.
- Fixed the audio meter following the live WebRTC video player instead of a stale HLS player, so the green ring now tracks doorbell audio.
- Mic ring follows talkback; speaker ring follows live doorbell audio.

## 1.1.10

- The meter border is now always visible as a thin 2px ring around the speaker and mic controls, even before audio meters are enabled.
- Green fill still follows the audio and mic levels when meters are enabled in Settings.

## 1.1.9

- Removed the settings gear; settings now opens from a small **Settings** text link beside the Live badge.
- Removed status text from both the card and the modal for a cleaner FaceTime-style call.
- Kept the mic and speaker selectors in the upper right of the modal.
- Made the green audio/mic rings much thinner and spaced the speaker, mic, and close controls farther apart.

## 1.1.8

- Controls now fade out when idle like FaceTime: mouse movement reveals them on desktop, and the first tap on the video reveals them on touch screens (tap again to hide).
- Replaced the wide button bar with small circular speaker, mic, settings, and red close buttons.
- Speaker icon shows sound on, crossed-out speaker when muted; mic shows a white active mic and a crossed-out red idle mic.
- Meters are off by default and now render as green level rings around the speaker and mic buttons, enabled from Settings.
- Closing the feed pauses and disposes of the stream, stops talkback, stops the mic, and releases all audio contexts.

## 1.1.7

- Keep native microphone and speaker dropdown options readable in dark themes by giving the option list an explicit light background and dark text.

## 1.1.6

- Keep modal text, selectors, buttons, and status readable in both light and dark Home Assistant themes.
- Enlarge the live badge and bottom controls with iOS-style rounded, frosted buttons and min 46px touch targets.
- Add hover treatments to the bottom controls while keeping them visible for touch devices.

## 1.1.5

- Show a muted live camera preview directly on the dashboard card.
- Tap the preview to open the modal with audio on and the mic off.
- Stop the mic stream when the modal closes.
- Avoid routing the captured audio meter back to the speakers, which could double the doorbell audio.

## 1.1.4

- Scope saved mic and speaker choices to the registered client/device so each browser keeps its own settings.
- Restyle the modal with a full-bleed stream, title and `Live` badge, top-right mic/speaker pills, and a compact bottom control bar.
- Fix duplicate meter/control IDs that prevented the mic meter button from receiving its click handler.

## 1.1.3

- Add audio output and microphone selectors to the doorbell modal.
- Persist the last audio output and microphone choice in browser local storage.
- Apply the saved output device to the live video with `setSinkId()`.
- Use the selected microphone for the mic meter and talkback audio.
- Refresh device lists when browser devices change.

## 1.1.2

- Render the modal inside the Home Assistant shadow root so it inherits frontend contexts on HA 2026.

## 1.1.1

- Prime the Home Assistant camera stream context so live video renders on HA 2026 frontends.

## 1.1.0

- Card code is unchanged.
- Tagged to match integration release 1.1.0, which added simple UniFi Protect mode.
- Documentation now uses HACS custom repository instructions.

## 1.0.0

- Initial UniFi Protect Doorbell Live card.
