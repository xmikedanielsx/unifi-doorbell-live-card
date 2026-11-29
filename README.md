# UniFi Protect Doorbell Live Card

Lovelace card for the [UniFi Protect Doorbell Live](https://github.com/xmikedanielsx/unifi-doorbell-live) integration.

[![Open in Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=xmikedanielsx&repository=unifi-doorbell-live-card&category=plugin)

Features:

- doorbell modal at roughly `80vw x 80vh`
- notification deep links with `?doorbell=1` (`?ring=1` alias retained)
- auto-open only on explicitly registered client IDs
- Home Assistant camera stream with audio when available
- talkback through the companion HA integration
- audio and mic meters

## Install

### Home Assistant 2026.11+ Marketplace

1. Go to **Settings -> Marketplace**.
2. Select **Add from link**.
3. Enter `https://github.com/xmikedanielsx/unifi-doorbell-live-card`.
4. Select **Add**. If asked for a type, choose **Dashboard**/**Plugin**.
5. Install the repository.
6. Reload the browser.

### Older HACS

Add `xmikedanielsx/unifi-doorbell-live-card` as a custom **Dashboard** repository, then install it.

## Dashboard resource

If the Marketplace does not add the resource automatically, add this as a **JavaScript module**:

```text
/local/community/unifi-doorbell-live-card/doorbell-live-card.js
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
