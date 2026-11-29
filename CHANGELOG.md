# Changelog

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
