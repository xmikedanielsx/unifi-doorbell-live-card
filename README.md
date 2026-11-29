# UniFi Protect Doorbell Live Card

Lovelace card for the [UniFi Protect Doorbell Live](https://github.com/xmikedanielsx/unifi-doorbell-live) integration.

Features:

- doorbell modal at roughly `80vw x 80vh`
- notification deep links with `?doorbell=1` (`?ring=1` alias retained)
- auto-open only on explicitly registered client IDs
- Home Assistant camera stream with audio when available
- talkback through the companion HA integration
- audio and mic meters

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
camera_entity: camera.front_door_high
title: Front Door
target_id: front-door-main
target_name: Main doorbell browser
default_muted: true
show_meters: true
```

The integration repository is required for WebSocket commands, talkback, and client registration.

## Compatibility

Use card release `v1.1.0` with integration release `v1.1.0` or newer. The card code is unchanged from `v1.0.0`; the new tag tracks the integration release that added simple UniFi Protect mode.

See [CHANGELOG.md](CHANGELOG.md).
