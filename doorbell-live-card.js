const DL_EVENT = "doorbell_live_unifi_doorbell";
const DL_TALK_STATE = "doorbell_live_talk_state";
const WS_CONFIG = "doorbell_live/config";
const WS_REGISTER_CLIENT = "doorbell_live/register_client";
const WS_TALK_START = "doorbell_live/talk_start";
const WS_TALK_CHUNK = "doorbell_live/talk_chunk";
const WS_TALK_STOP = "doorbell_live/talk_stop";

function dlClientId(config = {}) {
  if (config.target_id) return String(config.target_id);
  let id = null;
  try {
    id = localStorage.getItem("doorbell_live_client_id");
  } catch (_err) {
    id = null;
  }
  if (!id) {
    id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `browser-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      localStorage.setItem("doorbell_live_client_id", id);
    } catch (_err) {
      // Ignore private-mode storage failures.
    }
  }
  return id;
}

function dlBase64(int16) {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function dlResample(input, fromRate, toRate) {
  if (!Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate === toRate) {
    return input;
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, input.length - 1);
    const mix = position - left;
    output[i] = input[left] * (1 - mix) + input[right] * mix;
  }
  return output;
}

const DL_AUDIO_OUTPUT_KEY = "doorbell_live_audio_output_device";
const DL_MIC_INPUT_KEY = "doorbell_live_mic_input_device";

// Settings stay in each browser's localStorage, so a kitchen tablet and a
// MacBook never share choices. The target/client ID also scopes the keys when
// several doorbell dashboards are used in the same browser profile.
function dlDeviceScope(config) {
  const target = String(config?.target_id || "").trim();
  if (target) return target;
  try {
    const browserId = String(localStorage.getItem("browser_mod-browser-id") || "").trim();
    if (browserId) return `browser:${browserId}`;
  } catch (_err) {
    // Ignore private-mode storage failures.
  }
  return "default";
}

function dlSettingKey(base, config) {
  return `${base}:${encodeURIComponent(dlDeviceScope(config))}`;
}

function dlEscapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function dlLoadSetting(key) {
  if (!key) return "";
  try {
    return localStorage.getItem(key) || "";
  } catch (_err) {
    return "";
  }
}

function dlSaveSetting(key, value) {
  if (!key) return;
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch (_err) {
    // Ignore private-mode storage failures.
  }
}

function dlFindVideo(root) {
  if (!root) return null;
  const direct = root.querySelector?.("video");
  if (direct) return direct;
  const hosts = root.querySelectorAll?.("*") || [];
  for (const host of hosts) {
    if (host.shadowRoot) {
      const found = dlFindVideo(host.shadowRoot);
      if (found) return found;
    }
  }
  return null;
}

// HA 2026.8+ camera stream components consume Lit contexts from the app root.
// A modal appended to <body> is outside that provider tree, so place it inside
// <home-assistant> instead. Fall back to <body> for older/embedded frontends.
function dlModalHost() {
  const ha = document.querySelector("home-assistant");
  // The app root owns the Lit contexts. Its shadow root both inherits those
  // contexts and actually renders children (light-DOM children do not).
  if (ha?.shadowRoot) return ha.shadowRoot;
  return ha || document.body;
}

// On newer frontends ha-camera-stream only fetches capabilities during its
// first update. If contexts arrive after that first render (or the stream was
// mounted outside the provider tree), retry explicitly after contexts settle.
function dlPrimeCameraStream(stream) {
  if (!stream || stream._dlPrimed) return;
  const hasContexts = stream._api && stream._connection && stream._config;
  if (!hasContexts) {
    setTimeout(() => dlPrimeCameraStream(stream), 80);
    return;
  }
  stream._dlPrimed = true;
  Promise.resolve()
    .then(async () => {
      if (typeof stream._getCapabilities === "function" && !stream._capabilities) {
        await stream._getCapabilities();
      }
      if (typeof stream._getPosterUrl === "function" && stream.stateObj) {
        await stream._getPosterUrl();
      }
      stream.requestUpdate?.("_capabilities");
      stream.requestUpdate?.("_posterUrl");
    })
    .catch(() => {
      stream._dlPrimed = false;
    });
}

class DoorbellLiveModal extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._card = null;
    this._streamEl = null;
    this._videoEl = null;
    this._audioContext = null;
    this._audioAnalyser = null;
    this._audioMeterTimer = null;
    this._micStream = null;
    this._micContext = null;
    this._micAnalyser = null;
    this._micSource = null;
    this._micProcessor = null;
    this._micMeterTimer = null;
    this._talkSessionId = null;
    this._talkSending = false;
    this._talkRate = 24000;
    this._audioMuted = true;
    this._audioOutputKey = "";
    this._micInputKey = "";
    this._audioOutputDeviceId = "";
    this._micInputDeviceId = "";
    this._rendered = false;
    this._deviceChangeHandler = () => this._refreshDevices();
  }

  connectedCallback() {
    if (!this._rendered) this._render();
    navigator.mediaDevices?.addEventListener?.("devicechange", this._deviceChangeHandler);
  }

  disconnectedCallback() {
    navigator.mediaDevices?.removeEventListener?.("devicechange", this._deviceChangeHandler);
    this._stopTalk({ sendStop: false });
    this._stopMicMeter();
    this._stopAudioMeter();
    this._removeQueryFlag();
  }

  configure(card, hass, config) {
    this._card = card;
    this._hass = hass;
    this._config = config;
    this._audioMuted = config.default_muted !== false;
    this._loadDeviceSettings();
    this._render();
  }

  _loadDeviceSettings() {
    this._audioOutputKey = dlSettingKey(DL_AUDIO_OUTPUT_KEY, this._config);
    this._micInputKey = dlSettingKey(DL_MIC_INPUT_KEY, this._config);
    this._audioOutputDeviceId = dlLoadSetting(this._audioOutputKey);
    this._micInputDeviceId = dlLoadSetting(this._micInputKey);
  }

  updateHass(hass) {
    this._hass = hass;
    if (!this._streamEl) return;
    const entity = this._config.camera_entity;
    this._streamEl.hass = hass;
    this._streamEl.stateObj = hass.states?.[entity];
    dlPrimeCameraStream(this._streamEl);
  }

  // Opening from the preview always enables doorbell audio and leaves the mic
  // off until the user explicitly presses Talk or the mic meter.
  prepareCardOpen() {
    this._audioMuted = false;
    const audioButton = this.shadowRoot.querySelector("#audio");
    if (audioButton) {
      audioButton.textContent = "Audio: on";
      audioButton.classList.add("active");
    }
    if (this._streamEl) this._streamEl.muted = false;
    if (this._videoEl) this._videoEl.muted = false;
    if (this._talkSessionId) this._stopTalk({ sendStop: true });
    this._stopMicMeter();
    this._stopMicStream();
    const micButton = this.shadowRoot.querySelector("#mic-meter");
    if (micButton) {
      micButton.textContent = "Mic meter: off";
      micButton.classList.remove("active");
    }
  }

  open() {
    this.style.display = "block";
    document.body.style.overflow = "hidden";
    this._mountStream();
    this._startAudioMeter();
    this._refreshDevices();
    this._applyAudioOutput();
    requestAnimationFrame(() => this.shadowRoot.querySelector("#close")?.focus());
  }

  close() {
    this._stopTalk({ sendStop: true });
    this._stopMicMeter();
    this._stopMicStream();
    this._stopAudioMeter();
    if (this._streamEl) {
      this._streamEl.remove();
      this._streamEl = null;
    }
    this._videoEl = null;
    this.style.display = "none";
    document.body.style.overflow = "";
    this._removeQueryFlag();
  }

  _removeQueryFlag() {
    const url = new URL(window.location.href);
    let changed = false;
    // `ring` is accepted as a legacy alias for `doorbell`.
    for (const key of ["doorbell", "ring"]) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) history.replaceState(null, "", url.toString());
  }

  _render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          position: fixed;
          inset: 0;
          z-index: 9999;
          display: none;
          align-items: center;
          justify-content: center;
          background: rgba(0, 0, 0, 0.72);
          font-family: var(--ha-font-family-body, system-ui, sans-serif);
        }
        .dialog {
          position: relative;
          width: min(92vw, 1600px);
          height: min(86vh, 950px);
          background: #0b0e13;
          color: #fff;
          border-radius: 20px;
          box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55);
          overflow: hidden;
        }
        button {
          border: 1px solid var(--divider-color, rgba(255,255,255,0.2));
          border-radius: 10px;
          padding: 9px 14px;
          background: var(--secondary-background-color, rgba(255,255,255,0.08));
          color: inherit;
          cursor: pointer;
          font: inherit;
        }
        button:hover { filter: brightness(1.15); }
        button.active { background: #c62828; border-color: #ef5350; color: white; }
        .stage {
          position: absolute;
          inset: 0;
          background: #000;
        }
        .stream-wrap { position: absolute; inset: 0; }
        .stream-wrap > * { width: 100%; height: 100%; }
        .message {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          color: #bbb;
          font-size: 14px;
          text-align: center;
        }
        .top-overlay {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          z-index: 3;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 18px;
          padding: 18px 22px;
          background: linear-gradient(180deg, rgba(4,7,12,0.78), rgba(4,7,12,0));
          pointer-events: none;
        }
        .title-block { pointer-events: auto; }
        h2 {
          margin: 0;
          font-size: 26px;
          line-height: 1.15;
          font-weight: 700;
          letter-spacing: 0.01em;
          color: #fff;
          text-shadow: 0 2px 4px rgba(0,0,0,0.9), 0 4px 18px rgba(0,0,0,0.8);
        }
        .live-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          margin-top: 8px;
          padding: 4px 10px;
          border-radius: 999px;
          border: 1px solid rgba(255,255,255,0.18);
          background: rgba(0,0,0,0.58);
          color: #fff;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .live-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #4caf50;
          box-shadow: 0 0 8px rgba(76,175,80,0.8);
        }
        .device-controls {
          pointer-events: auto;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 10px;
          flex-wrap: wrap;
        }
        .device-pill {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 6px 10px;
          border-radius: 999px;
          border: 1px solid rgba(255,255,255,0.16);
          background: rgba(18,23,31,0.88);
          backdrop-filter: blur(8px);
          color: #fff;
          font-size: 13px;
        }
        .device-icon { font-size: 14px; color: #fff; }
        select {
          max-width: 180px;
          border: 0;
          outline: 0;
          padding: 2px 0;
          background: transparent;
          color: #fff;
          font: inherit;
          font-size: 13px;
          cursor: pointer;
        }
        select option { color: #111; background: #fff; }
        select option:checked { color: #fff; background: #e03131; }
        #close {
          width: 38px;
          height: 38px;
          padding: 0;
          border-radius: 50%;
          border-color: rgba(255,255,255,0.22);
          font-size: 22px;
          line-height: 1;
          color: #fff;
          background: rgba(18,23,31,0.86);
          backdrop-filter: blur(8px);
        }
        .meters {
          position: absolute;
          left: 18px;
          right: 18px;
          bottom: 88px;
          z-index: 2;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          pointer-events: none;
        }
        .meter {
          background: rgba(10,14,20,0.82);
          border: 1px solid rgba(255,255,255,0.18);
          border-radius: 12px;
          padding: 9px 11px;
          backdrop-filter: blur(10px);
          color: #fff;
        }
        .meter-label {
          font-size: 12px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.07em;
          display: flex;
          justify-content: space-between;
          margin-bottom: 6px;
        }
        .bar { height: 5px; border-radius: 5px; background: rgba(255,255,255,0.16); overflow: hidden; }
        .fill { height: 100%; width: 0%; background: #4caf50; transition: width 80ms linear; }
        .bottom-bar {
          position: absolute;
          left: 18px;
          right: 18px;
          bottom: 16px;
          z-index: 3;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          padding: 10px;
          border: 1px solid rgba(255,255,255,0.2);
          border-radius: 18px;
          background: rgba(10,14,20,0.88);
          box-shadow: 0 12px 32px rgba(0,0,0,0.5);
          backdrop-filter: blur(14px);
          color: #fff;
        }
        .bottom-bar button {
          min-width: 112px;
          min-height: 46px;
          padding: 10px 16px;
          border-radius: 14px;
          border-color: rgba(255,255,255,0.2);
          background: rgba(255,255,255,0.12);
          color: #fff;
          font-size: 14px;
          font-weight: 600;
          transition: background 140ms ease, transform 140ms ease;
        }
        .bottom-bar button:hover {
          background: rgba(255,255,255,0.22);
          transform: translateY(-1px);
        }
        .bottom-bar button.active {
          background: #e03131;
          border-color: #ff8787;
          color: #fff;
        }
        .status {
          min-width: 96px;
          padding: 0 12px;
          text-align: center;
          color: #fff;
          font-size: 13px;
          font-weight: 500;
        }
        @media (max-width: 700px) {
          .dialog { width: 100vw; height: 100vh; border-radius: 0; }
          .top-overlay { flex-direction: column; padding: 14px; }
          .device-controls { justify-content: flex-start; }
          select { max-width: 140px; }
          .meters { bottom: 150px; grid-template-columns: 1fr; }
          .bottom-bar { flex-wrap: wrap; }
          .status { margin-left: 0; width: 100%; }
        }
      </style>
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="title">
        <div class="stage">
          <div class="stream-wrap" id="stream"></div>
          <div class="message" id="message">Waiting for live stream…</div>
          <div class="top-overlay">
            <div class="title-block">
              <h2 id="title">Front Door</h2>
              <div class="live-chip"><span class="live-dot"></span>Live</div>
            </div>
            <div class="device-controls">
              <label class="device-pill" title="Microphone">
                <span class="device-icon" aria-hidden="true">🎙</span>
                <select id="mic-input" title="Microphone device" aria-label="Microphone device">
                  <option value="">Default Mic</option>
                </select>
              </label>
              <label class="device-pill" title="Audio output">
                <span class="device-icon" aria-hidden="true">🔊</span>
                <select id="audio-output" title="Speaker device" aria-label="Speaker device">
                  <option value="">Default Speaker</option>
                </select>
              </label>
              <button id="close" title="Close feed" aria-label="Close feed">×</button>
            </div>
          </div>
          <div class="meters" id="meters">
            <div class="meter">
              <div class="meter-label"><span>Audio</span><span id="audio-value">0</span></div>
              <div class="bar"><div class="fill" id="audio-meter-fill"></div></div>
            </div>
            <div class="meter">
              <div class="meter-label"><span>Mic</span><span id="mic-value">0</span></div>
              <div class="bar"><div class="fill" id="mic-meter-fill"></div></div>
            </div>
          </div>
          <div class="bottom-bar">
            <button id="audio">Audio: off</button>
            <button id="mic-meter">Mic meter: off</button>
            <button id="talk">Talk</button>
            <div class="status" id="status">Idle</div>
          </div>
        </div>
      </div>
    `;

    this._rendered = true;
    this.shadowRoot.querySelector("#close").addEventListener("click", () => this.close());
    this.shadowRoot.querySelector("#audio").addEventListener("click", () => this._toggleAudio());
    this.shadowRoot.querySelector("#mic-meter").addEventListener("click", () => this._toggleMicMeter());
    this.shadowRoot.querySelector("#talk").addEventListener("click", () => this._toggleTalk());
    this.shadowRoot.querySelector("#audio-output").addEventListener("change", (event) => {
      this._selectAudioOutput(event.target.value);
    });
    this.shadowRoot.querySelector("#mic-input").addEventListener("change", (event) => {
      this._selectMicInput(event.target.value);
    });
    this.shadowRoot.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.close();
    });
  }

  _mountStream() {
    const wrap = this.shadowRoot.querySelector("#stream");
    wrap.innerHTML = "";
    const message = this.shadowRoot.querySelector("#message");
    message.style.display = "grid";
    message.textContent = "Waiting for live stream…";

    if (!customElements.get("ha-camera-stream")) {
      message.textContent = "Home Assistant camera stream component is unavailable.";
      return;
    }

    const entity = this._config.camera_entity;
    const stream = document.createElement("ha-camera-stream");
    stream.hass = this._hass;
    stream.stateObj = this._hass.states?.[entity];
    stream.muted = this._audioMuted;
    stream.controls = true;
    wrap.appendChild(stream);
    this._streamEl = stream;
    dlPrimeCameraStream(stream);

    let attempts = 0;
    const startMeter = () => {
      if (this._streamEl !== stream) return;
      const video = dlFindVideo(stream.shadowRoot || stream);
      if (video) {
        this._videoEl = video;
        video.muted = this._audioMuted;
        video.controls = true;
        video.play?.().catch(() => {});
        message.style.display = "none";
        this._applyAudioOutput();
        this._startAudioMeter();
        return;
      }
      attempts += 1;
      if (attempts > 60) {
        message.textContent = "Live stream is unavailable for this camera.";
        return;
      }
      setTimeout(startMeter, 250);
    };
    setTimeout(startMeter, 250);
  }

  async _refreshDevices() {
    const media = navigator.mediaDevices;
    const outputSelect = this.shadowRoot?.querySelector("#audio-output");
    const inputSelect = this.shadowRoot?.querySelector("#mic-input");
    if (!outputSelect || !inputSelect) return;
    if (!media?.enumerateDevices) {
      outputSelect.disabled = true;
      inputSelect.disabled = true;
      outputSelect.innerHTML = '<option value="">Speaker selection unavailable</option>';
      inputSelect.innerHTML = '<option value="">Mic selection unavailable</option>';
      return;
    }
    try {
      const devices = await media.enumerateDevices();
      this._populateDeviceSelectors(devices);
    } catch (_err) {
      outputSelect.disabled = true;
      inputSelect.disabled = true;
    }
  }

  _populateDeviceSelectors(devices) {
    const outputSelect = this.shadowRoot?.querySelector("#audio-output");
    const inputSelect = this.shadowRoot?.querySelector("#mic-input");
    if (!outputSelect || !inputSelect) return;

    const fill = (select, list, selected, defaultLabel) => {
      const options = [`<option value="">${dlEscapeHtml(defaultLabel)}</option>`];
      for (const [index, device] of list.entries()) {
        const label = device.label || `Device ${index + 1}`;
        options.push(
          `<option value="${dlEscapeHtml(device.deviceId)}">${dlEscapeHtml(label)}</option>`
        );
      }
      if (selected && !list.some((device) => device.deviceId === selected)) {
        options.push(
          `<option value="${dlEscapeHtml(selected)}">Saved device (not available)</option>`
        );
      }
      select.innerHTML = options.join("");
      select.value = selected || "";
      select.disabled = false;
    };

    fill(
      outputSelect,
      (devices || []).filter((device) => device.kind === "audiooutput" && device.deviceId),
      this._audioOutputDeviceId,
      "Default Speaker"
    );
    fill(
      inputSelect,
      (devices || []).filter((device) => device.kind === "audioinput" && device.deviceId),
      this._micInputDeviceId,
      "Default Mic"
    );
  }

  async _applyAudioOutput() {
    const video = this._videoEl || dlFindVideo(this._streamEl?.shadowRoot || this._streamEl);
    if (!video || typeof video.setSinkId !== "function") return false;
    try {
      await video.setSinkId(this._audioOutputDeviceId || "");
      return true;
    } catch (err) {
      this._setStatus(`Audio output failed: ${err.message || err}`);
      return false;
    }
  }

  async _selectAudioOutput(deviceId) {
    this._audioOutputDeviceId = deviceId || "";
    dlSaveSetting(this._audioOutputKey, this._audioOutputDeviceId);
    if (await this._applyAudioOutput()) {
      this._setStatus(this._audioOutputDeviceId ? "Speaker changed" : "Default Speaker");
    }
  }

  async _selectMicInput(deviceId) {
    this._micInputDeviceId = deviceId || "";
    dlSaveSetting(this._micInputKey, this._micInputDeviceId);
    const meterWasActive = Boolean(this._micMeterTimer);
    const talkWasActive = Boolean(this._talkSessionId);
    if (!meterWasActive && !talkWasActive) {
      this._setStatus(this._micInputDeviceId ? "Mic selected" : "Default Mic");
      return;
    }
    try {
      await this._restartMicAudio({ meterWasActive, talkWasActive });
      this._setStatus("Microphone changed");
    } catch (err) {
      this._setStatus(`Microphone failed: ${err.message || err}`);
    }
  }

  async _restartMicAudio({ meterWasActive, talkWasActive }) {
    this._micProcessor?.disconnect?.();
    this._micProcessor = null;
    this._talkContext?.close?.().catch(() => {});
    this._talkContext = null;
    this._stopMicMeter();
    this._stopMicStream();
    const mic = await this._ensureMicStream();
    if (meterWasActive) this._startMicMeter();
    if (talkWasActive) await this._startTalkAudio(mic);
  }

  _toggleAudio() {
    this._audioMuted = !this._audioMuted;
    const button = this.shadowRoot.querySelector("#audio");
    button.textContent = this._audioMuted ? "Audio: off" : "Audio: on";
    button.classList.toggle("active", !this._audioMuted);
    if (this._streamEl) this._streamEl.muted = this._audioMuted;
    if (this._videoEl) this._videoEl.muted = this._audioMuted;
    this._setStatus(this._audioMuted ? "Audio off" : "Audio on");
  }

  _startAudioMeter() {
    this._stopAudioMeter();
    if (!this._config.show_meters || !this._videoEl) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || !this._videoEl.captureStream) return;

    try {
      const media = this._videoEl.captureStream();
      if (!media.getAudioTracks().length) {
        this._setMeter("audio", 0);
        return;
      }
      this._audioContext = new AudioCtx();
      const source = this._audioContext.createMediaStreamSource(media);
      this._audioAnalyser = this._audioContext.createAnalyser();
      this._audioAnalyser.fftSize = 512;
      source.connect(this._audioAnalyser);

      const data = new Uint8Array(this._audioAnalyser.frequencyBinCount);
      this._audioMeterTimer = setInterval(() => {
        this._audioAnalyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const value of data) {
          const sample = (value - 128) / 128;
          sum += sample * sample;
        }
        this._setMeter("audio", Math.sqrt(sum / data.length));
      }, 90);
    } catch (_err) {
      this._setMeter("audio", 0);
    }
  }

  _stopAudioMeter() {
    if (this._audioMeterTimer) clearInterval(this._audioMeterTimer);
    this._audioMeterTimer = null;
    this._audioAnalyser = null;
    this._audioContext?.close?.().catch(() => {});
    this._audioContext = null;
  }

  async _ensureMicStream() {
    if (this._micStream?.getAudioTracks().length) return this._micStream;
    const audio = {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    };
    if (this._micInputDeviceId) audio.deviceId = { exact: this._micInputDeviceId };
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    this._micStream = stream;
    return stream;
  }

  async _toggleMicMeter() {
    const button = this.shadowRoot.querySelector("#mic-meter");
    if (this._micMeterTimer) {
      this._stopMicMeter();
      if (!this._talkSessionId) this._stopMicStream();
      button.textContent = "Mic meter: off";
      button.classList.remove("active");
      return;
    }
    try {
      await this._ensureMicStream();
      this._startMicMeter();
      button.textContent = "Mic meter: on";
      button.classList.add("active");
      this._setStatus("Mic meter active");
    } catch (err) {
      this._setStatus(`Mic permission failed: ${err.message || err}`);
    }
  }

  _startMicMeter() {
    this._stopMicMeter();
    if (!this._config.show_meters || !this._micStream) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this._micContext = new AudioCtx();
    this._micSource = this._micContext.createMediaStreamSource(this._micStream);
    this._micAnalyser = this._micContext.createAnalyser();
    this._micAnalyser.fftSize = 512;
    this._micSource.connect(this._micAnalyser);

    const data = new Uint8Array(this._micAnalyser.frequencyBinCount);
    this._micMeterTimer = setInterval(() => {
      this._micAnalyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const value of data) {
        const sample = (value - 128) / 128;
        sum += sample * sample;
      }
      this._setMeter("mic", Math.sqrt(sum / data.length));
    }, 90);
  }

  _stopMicMeter() {
    if (this._micMeterTimer) clearInterval(this._micMeterTimer);
    this._micMeterTimer = null;
    this._micAnalyser = null;
    this._micSource?.disconnect?.();
    this._micSource = null;
    this._micContext?.close?.().catch(() => {});
    this._micContext = null;
    this._setMeter("mic", 0);
  }

  _stopMicStream() {
    this._micStream?.getTracks().forEach((track) => track.stop());
    this._micStream = null;
  }

  async _toggleTalk() {
    if (this._talkSessionId) {
      this._stopTalk({ sendStop: true });
      return;
    }

    try {
      this._setStatus("Starting talkback…");
      const result = await this._send(WS_TALK_START, {});
      this._talkRate = Number(result.sampling_rate) || 24000;
      const mic = await this._ensureMicStream();
      this._talkSessionId = result.session_id;
      const button = this.shadowRoot.querySelector("#talk");
      button.textContent = "Stop Talk";
      button.classList.add("active");
      this._setStatus("Speaking through doorbell");
      await this._startTalkAudio(mic);
      if (!this._micMeterTimer) this._startMicMeter();
    } catch (err) {
      this._setStatus(`Talkback failed: ${err.message || err}`);
      if (this._talkSessionId) this._stopTalk({ sendStop: true });
    }
  }

  async _startTalkAudio(mic) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this._talkContext = new AudioCtx();
    const source = this._talkContext.createMediaStreamSource(mic);
    const processor = this._talkContext.createScriptProcessor(4096, 1, 1);
    this._micProcessor = processor;
    const rate = this._talkRate;

    processor.onaudioprocess = (event) => {
      if (!this._talkSessionId || this._talkSending) return;
      const input = event.inputBuffer.getChannelData(0);
      const pcm = dlResample(input, this._talkContext.sampleRate, rate);
      const int16 = new Int16Array(pcm.length);
      for (let i = 0; i < pcm.length; i += 1) {
        const sample = Math.max(-1, Math.min(1, pcm[i]));
        int16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      }
      const payload = dlBase64(int16);
      this._talkSending = true;
      this._send(WS_TALK_CHUNK, {
        session_id: this._talkSessionId,
        chunk: payload,
      })
        .catch((err) => this._setStatus(`Talkback error: ${err.message || err}`))
        .finally(() => {
          this._talkSending = false;
        });
    };

    source.connect(processor);
    processor.connect(this._talkContext.destination);
    await this._talkContext.resume?.();
  }

  _stopTalk({ sendStop = true } = {}) {
    const hadSession = Boolean(this._talkSessionId);
    this._micProcessor?.disconnect?.();
    this._micProcessor = null;
    this._talkContext?.close?.().catch(() => {});
    this._talkContext = null;

    if (sendStop && this._talkSessionId && this._hass?.connection) {
      this._hass.connection
        .sendMessagePromise({
          type: WS_TALK_STOP,
          session_id: this._talkSessionId,
        })
        .catch(() => {});
    }
    this._talkSessionId = null;

    const button = this.shadowRoot?.querySelector("#talk");
    if (button) {
      button.textContent = "Talk";
      button.classList.remove("active");
    }
    if (hadSession) this._setStatus("Talkback stopped");
  }

  _setMeter(which, value) {
    const level = Math.max(0, Math.min(1, value * 2.6));
    const fill = this.shadowRoot.querySelector(`#${which}-meter-fill`);
    const text = this.shadowRoot.querySelector(`#${which}-value`);
    if (fill) fill.style.width = `${Math.round(level * 100)}%`;
    if (text) text.textContent = String(Math.round(level * 100));
  }

  _setStatus(text) {
    const status = this.shadowRoot.querySelector("#status");
    if (status) status.textContent = text;
  }

  _send(type, data = {}) {
    if (!this._hass?.connection?.sendMessagePromise) {
      return Promise.reject(new Error("Home Assistant WebSocket is unavailable"));
    }
    return this._hass.connection.sendMessagePromise({ type, ...data });
  }
}

if (!customElements.get("doorbell-live-modal")) {
  customElements.define("doorbell-live-modal", DoorbellLiveModal);
}

if (!window.doorbellLiveModal) {
  window.doorbellLiveModal = document.createElement("doorbell-live-modal");
  dlModalHost().appendChild(window.doorbellLiveModal);
}

class DoorbellLiveCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._subscribed = null;
    this._registered = false;
    this._configLoaded = false;
    this._queryHandled = false;
  }

  setConfig(config) {
    if (!config || !config.camera_entity) {
      throw new Error("doorbell-live-card requires camera_entity");
    }
    this._config = {
      title: "Doorbell",
      target_name: "This browser",
      modal_width: "80vw",
      modal_height: "80vh",
      default_muted: true,
      show_meters: true,
      ...config,
    };
    this._clientId = dlClientId(this._config);
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._connect();
    this._mountPreview();
    if (this._previewEl) {
      this._previewEl.hass = hass;
      this._previewEl.stateObj = hass.states?.[this._config.camera_entity];
      dlPrimeCameraStream(this._previewEl);
    }
    window.doorbellLiveModal?.updateHass(hass);
  }

  connectedCallback() {
    if (!this.shadowRoot.innerHTML) this._render();
  }

  disconnectedCallback() {
    this._subscribed?.();
    this._subscribed = null;
  }

  getCardSize() {
    return 4;
  }

  getGridOptions() {
    return { columns: 6, rows: 4 };
  }

  _mountPreview() {
    if (!this._hass || !this.shadowRoot || this._previewEl) return;
    const preview = this.shadowRoot.querySelector("#preview");
    if (!preview) return;
    if (!customElements.get("ha-camera-stream")) {
      setTimeout(() => this._mountPreview(), 250);
      return;
    }
    const stream = document.createElement("ha-camera-stream");
    stream.hass = this._hass;
    stream.stateObj = this._hass.states?.[this._config.camera_entity];
    stream.muted = true;
    stream.controls = false;
    preview.appendChild(stream);
    this._previewEl = stream;
    dlPrimeCameraStream(stream);
  }

  async _connect() {
    try {
      const remote = await this._send(WS_CONFIG);
      this._config = { ...this._config, ...remote, ...this._config };
      this._configLoaded = true;
    } catch (_err) {
      // The card still works with YAML config if the integration is not loaded.
    }

    try {
      await this._send(WS_REGISTER_CLIENT, {
        client_id: this._clientId,
        name: this._config.target_name || "This browser",
      });
      this._registered = true;
    } catch (_err) {
      // Registration is retried on page reload.
    }

    if (this._hass?.connection?.subscribeEvents) {
      const unsubs = [];
      unsubs.push(
        await this._hass.connection.subscribeEvents(
          (event) => this._handleUniFiDoorbell(event.data || {}),
          DL_EVENT
        )
      );
      unsubs.push(
        await this._hass.connection.subscribeEvents(
          (event) => this._handleTalkState(event.data || {}),
          DL_TALK_STATE
        )
      );
      this._subscribed = () => unsubs.forEach((unsub) => unsub?.());
    }

    if (!this._queryHandled) {
      this._queryHandled = true;
      const params = new URLSearchParams(window.location.search);
      if (params.get("ring") === "1" || params.get("doorbell") === "1") {
        setTimeout(() => this._open("notification"), 80);
      }
    }
  }

  _handleUniFiDoorbell(data) {
    const targets = Array.isArray(data.targets) ? data.targets.map(String) : [];
    if (!targets.length) return;
    const ids = [this._clientId, this._config.target_id, this._config.target_name]
      .filter(Boolean)
      .map(String);
    const match = targets.includes("*") || ids.some((id) => targets.includes(id));
    if (!match) return;
    this._open(data.source || "event");
  }

  _handleTalkState(data) {
    if (data.state === "talking" || data.state === "idle") return;
  }

  _open(reason) {
    window.doorbellLiveModal?.configure(window.doorbellLiveModal._card || this, this._hass, this._config);
    window.doorbellLiveModal._card = this;
    if (reason === "preview" || reason === "manual") {
      window.doorbellLiveModal?.prepareCardOpen();
    }
    window.doorbellLiveModal.open();
    this._setStatus(`Opened by ${reason}`);
  }

  _setStatus(text) {
    const status = this.shadowRoot.querySelector("#card-status");
    if (status) status.textContent = text;
  }

  _send(type, data = {}) {
    if (!this._hass?.connection?.sendMessagePromise) {
      return Promise.reject(new Error("Home Assistant WebSocket is unavailable"));
    }
    return this._hass.connection.sendMessagePromise({ type, ...data });
  }

  _render() {
    if (!this._config.camera_entity) return;
    this.shadowRoot.innerHTML = `
      <style>
        ha-card { position: relative; overflow: hidden; cursor: pointer; }
        .preview {
          position: relative;
          width: 100%;
          aspect-ratio: 16 / 9;
          background: #000;
          pointer-events: none;
        }
        .preview > * { width: 100%; height: 100%; }
        .overlay {
          position: absolute;
          inset: auto 0 0 0;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 18px 14px 10px;
          background: linear-gradient(0deg, rgba(4,7,12,0.8), rgba(4,7,12,0));
          pointer-events: none;
        }
        .dot { width: 9px; height: 9px; border-radius: 50%; background: #4caf50; box-shadow: 0 0 10px #4caf50; }
        .title { color: #fff; font-weight: 600; font-size: 15px; text-shadow: 0 2px 8px rgba(0,0,0,0.8); }
        .tap { color: #fff; font-size: 11px; opacity: 0.9; }
        .status { margin-left: auto; color: #fff; font-size: 11px; opacity: 0.9; }
        @media (max-width: 500px) {
          .tap { display: none; }
        }
      </style>
      <ha-card>
        <div class="preview" id="preview"></div>
        <div class="overlay">
          <div class="dot"></div>
          <div class="title">${dlEscapeHtml(this._config.title || "Doorbell")}</div>
          <div class="tap">Tap to open</div>
          <div class="status" id="card-status">Ready</div>
        </div>
      </ha-card>
    `;
    this._previewEl = null;
    this.shadowRoot.querySelector("ha-card").addEventListener("click", () => this._open("preview"));
    this._mountPreview();
  }
}

if (!customElements.get("doorbell-live-card")) {
  customElements.define("doorbell-live-card", DoorbellLiveCard);
}

class DoorbellLiveCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
  }

  connectedCallback() {
    if (!this.shadowRoot.innerHTML) this._render();
  }

  _changed(key, value) {
    const next = { ...this._config };
    if (value === "") delete next[key];
    else next[key] = value;
    this._config = next;
    this.dispatchEvent(
      new CustomEvent("config-changed", { detail: { config: next }, bubbles: true, composed: true })
    );
  }

  _render() {
    const config = this._config || {};
    this.shadowRoot.innerHTML = `
      <style>
        label { display: block; margin: 10px 0 4px; font-size: 12px; opacity: 0.85; }
        input { width: 100%; box-sizing: border-box; padding: 8px; border-radius: 8px; border: 1px solid #666; background: #222; color: #fff; }
      </style>
      <label>Title</label>
      <input data-key="title" value="${config.title || ""}">
      <label>Camera entity</label>
      <input data-key="camera_entity" value="${config.camera_entity || ""}">
      <label>Target ID</label>
      <input data-key="target_id" value="${config.target_id || ""}">
      <label>Target name</label>
      <input data-key="target_name" value="${config.target_name || ""}">
    `;
    this.shadowRoot.querySelectorAll("input").forEach((input) => {
      input.addEventListener("change", () => this._changed(input.dataset.key, input.value.trim()));
    });
  }
}

if (!customElements.get("doorbell-live-card-editor")) {
  customElements.define("doorbell-live-card-editor", DoorbellLiveCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "doorbell-live-card",
    name: "Doorbell Live Card",
    description: "HA-hosted inline doorbell video with a tap-to-open talkback modal.",
    preview: false,
  });
}
