(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ExamPilotUpdater = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MANIFEST_URL = "https://exampilot.com.ng/android-update.json";
  const ALLOWED_APK_HOSTS = new Set([
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "exampilot.com.ng",
  ]);
  // Replace with the base64-encoded SPKI RSA-2048 public key before publishing signed updates.
  const MANIFEST_PUBLIC_KEY_SPKI_BASE64 = "PLACEHOLDER_RSA_2048_PUBLIC_KEY_SPKI_BASE64";

  function isPlaceholderValue(val) {
    const s = String(val || "").trim();
    return !s || s.toUpperCase().includes("PLACEHOLDER");
  }

  function canonicalManifestPayload(manifest) {
    return [
      "exampilot-android-update-v1",
      `versionCode=${Number(manifest.versionCode)}`,
      `versionName=${String(manifest.versionName ?? "").trim()}`,
      `apkUrl=${String(manifest.apkUrl ?? "").trim()}`,
      `sha256=${String(manifest.sha256 ?? "").trim().toLowerCase()}`,
      `mandatory=${Boolean(manifest.mandatory)}`,
      `minSupportedVersionCode=${Number(manifest.minSupportedVersionCode ?? 0)}`,
      `releaseNotes=${String(manifest.releaseNotes ?? "").trim()}`,
    ].join("\n");
  }

  function validateManifestStructure(manifest, installedVersionCode) {
    if (!manifest || typeof manifest !== "object") {
      return { valid: false, reason: "Manifest must be a JSON object." };
    }
    const versionCode = Number(manifest.versionCode);
    if (!Number.isInteger(versionCode) || versionCode <= 0) {
      return { valid: false, reason: "Manifest versionCode must be a positive integer." };
    }
    const versionName = String(manifest.versionName ?? "").trim();
    if (!versionName) {
      return { valid: false, reason: "Manifest versionName is required." };
    }
    const apkUrl = String(manifest.apkUrl ?? "").trim();
    let parsedUrl;
    try {
      parsedUrl = new URL(apkUrl);
    } catch (_) {
      return { valid: false, reason: "Manifest apkUrl is invalid." };
    }
    if (parsedUrl.protocol !== "https:" || !ALLOWED_APK_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
      return { valid: false, reason: "Manifest apkUrl must use HTTPS on an approved ExamPilot host." };
    }
    const sha256 = String(manifest.sha256 ?? "").trim().toLowerCase();
    if (isPlaceholderValue(sha256) || !/^[a-f0-9]{64}$/.test(sha256)) {
      return { valid: false, reason: "Manifest sha256 checksum is missing or placeholder." };
    }
    const minSupported = Number(manifest.minSupportedVersionCode ?? 0);
    if (!Number.isInteger(minSupported) || minSupported < 0) {
      return { valid: false, reason: "Manifest minSupportedVersionCode is invalid." };
    }
    const signature = String(manifest.signature ?? "").trim();
    if (isPlaceholderValue(signature)) {
      return { valid: false, reason: "Manifest cryptographic signature is missing or placeholder." };
    }
    if (Number.isInteger(installedVersionCode) && versionCode <= installedVersionCode) {
      return {
        valid: false,
        upToDate: true,
        reason: "Installed app version is already up to date.",
      };
    }
    return {
      valid: true,
      isMandatory: Boolean(manifest.mandatory) || (Number.isInteger(installedVersionCode) && installedVersionCode < minSupported),
    };
  }

  function base64ToUint8Array(b64) {
    const clean = String(b64 || "")
      .replace(/-----BEGIN PUBLIC KEY-----/g, "")
      .replace(/-----END PUBLIC KEY-----/g, "")
      .replace(/\s+/g, "");
    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(clean, "base64"));
    }
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function verifyManifestSignature(manifest, publicKeyBase64 = MANIFEST_PUBLIC_KEY_SPKI_BASE64, subtle = globalThis?.crypto?.subtle) {
    if (isPlaceholderValue(publicKeyBase64)) {
      return { verified: false, reason: "Manifest public verification key is not configured." };
    }
    if (!subtle) {
      return { verified: false, reason: "WebCrypto subtle API unavailable." };
    }
    const sigB64 = String(manifest?.signature ?? "").trim();
    if (isPlaceholderValue(sigB64)) {
      return { verified: false, reason: "Manifest signature is missing or placeholder." };
    }
    try {
      const keyBytes = base64ToUint8Array(publicKeyBase64);
      const sigBytes = base64ToUint8Array(sigB64);
      const key = await subtle.importKey(
        "spki",
        keyBytes,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"]
      );
      const payloadBytes = new TextEncoder().encode(canonicalManifestPayload(manifest));
      const ok = await subtle.verify("RSASSA-PKCS1-v1_5", key, sigBytes, payloadBytes);
      return ok ? { verified: true } : { verified: false, reason: "Manifest signature verification failed." };
    } catch (_) {
      return { verified: false, reason: "Invalid manifest signature or public key format." };
    }
  }

  function isActiveExamSession(doc = globalThis?.document, loc = globalThis?.location, win = globalThis?.window) {
    if (win && win.__EXAMPILOT_EXAM_ACTIVE === true) return true;
    const pathname = String(loc?.pathname || "").toLowerCase();
    if (/\/?(cbt|mock-exam|utme-challenge)\.html$/.test(pathname)) {
      return true;
    }
    if (doc && typeof doc.getElementById === "function") {
      const cbtTimer = doc.getElementById("timer");
      const mockTimer = doc.getElementById("mockTimer");
      if (cbtTimer && !cbtTimer.hidden) return true;
      if (mockTimer && !mockTimer.hidden) return true;
    }
    return false;
  }

  function getNativeUpdaterPlugin() {
    const cap = globalThis?.Capacitor;
    if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) {
      return null;
    }
    return cap.Plugins?.AppUpdater || null;
  }

  function setSettingsStatus(msg, isError = false) {
    const el = document.getElementById("appUpdaterStatusMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color = isError ? "#b91c1c" : "#006b40";
  }

  function renderUpdatePanel(state) {
    const panel = document.getElementById("appUpdaterActionBox");
    if (!panel) return;
    panel.innerHTML = "";
    if (!state || !state.manifest) return;

    const info = document.createElement("p");
    info.style.margin = "0 0 8px";
    info.style.fontSize = "13px";
    info.textContent = `Version ${state.manifest.versionName} available: ${state.manifest.releaseNotes || ""}`;
    panel.appendChild(info);

    const progressEl = document.createElement("div");
    progressEl.id = "appUpdaterProgressText";
    progressEl.style.fontSize = "12px";
    progressEl.style.marginBottom = "8px";
    if (state.progressText) progressEl.textContent = state.progressText;
    panel.appendChild(progressEl);

    const btnRow = document.createElement("div");
    btnRow.style.display = "flex";
    btnRow.style.gap = "8px";
    btnRow.style.flexWrap = "wrap";

    if (!state.verifiedDownloaded) {
      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn primary";
      dlBtn.textContent = state.failed ? "Retry Download" : "Download Update";
      dlBtn.disabled = Boolean(state.downloading);
      dlBtn.onclick = () => startDownloadAndVerify(state.manifest);
      btnRow.appendChild(dlBtn);
    } else {
      const instBtn = document.createElement("button");
      instBtn.type = "button";
      instBtn.className = "btn primary";
      instBtn.textContent = "Install Update";
      instBtn.onclick = () => triggerInstall(state.manifest);
      btnRow.appendChild(instBtn);
    }
    panel.appendChild(btnRow);
  }

  let currentUpdateState = null;

  async function startDownloadAndVerify(manifest) {
    const plugin = getNativeUpdaterPlugin();
    if (!plugin) return;
    currentUpdateState = { manifest, downloading: true, progressText: "Starting download..." };
    renderUpdatePanel(currentUpdateState);
    let listener = null;
    try {
      if (typeof plugin.addListener === "function") {
        listener = await plugin.addListener("downloadProgress", (p) => {
          const pct = Number(p?.percent ?? -1);
          const text = pct >= 0 ? `Downloading update: ${pct}%` : `Downloaded ${Math.round(Number(p?.bytesReceived || 0) / 1024)} KB...`;
          currentUpdateState = { manifest, downloading: true, progressText: text };
          const pEl = document.getElementById("appUpdaterProgressText");
          if (pEl) pEl.textContent = text;
        });
      }
      await plugin.verifyAndDownloadUpdate({
        url: manifest.apkUrl,
        sha256: manifest.sha256,
        versionCode: manifest.versionCode,
      });
      currentUpdateState = {
        manifest,
        downloading: false,
        verifiedDownloaded: true,
        progressText: "SHA-256 verified. Ready to install.",
      };
      renderUpdatePanel(currentUpdateState);
      setSettingsStatus("Update downloaded and verified. Tap Install Update to continue.");
    } catch (err) {
      currentUpdateState = {
        manifest,
        downloading: false,
        failed: true,
        progressText: err?.message || "Download failed.",
      };
      renderUpdatePanel(currentUpdateState);
      setSettingsStatus(err?.message || "Update download failed.", true);
    } finally {
      if (listener && typeof listener.remove === "function") {
        listener.remove();
      }
    }
  }

  async function triggerInstall(manifest) {
    const plugin = getNativeUpdaterPlugin();
    if (!plugin) return;
    try {
      const perm = await plugin.canRequestPackageInstalls();
      if (!perm?.granted) {
        setSettingsStatus(
          "Android requires permission to install updates from ExamPilot. Opening Android settings—allow ExamPilot, then return and tap Install Update again.",
          true
        );
        await plugin.openUnknownAppSourcesSettings();
        return;
      }
      await plugin.installDownloadedApk({ sha256: manifest.sha256 });
    } catch (err) {
      setSettingsStatus(err?.message || "Could not open Android installer.", true);
    }
  }

  function showDashboardUpdateBanner(manifest, isMandatory) {
    if (isActiveExamSession()) return;
    if (document.getElementById("exampilotUpdateBanner")) return;
    if (!isMandatory) {
      try {
        if (sessionStorage.getItem(`ep_update_dismissed_${manifest.versionCode}`) === "1") return;
      } catch (_) {}
    }
    const banner = document.createElement("div");
    banner.id = "exampilotUpdateBanner";
    banner.style.cssText =
      "position:fixed;bottom:16px;left:16px;right:16px;z-index:9999;background:#14213d;color:#fff;padding:14px 16px;border-radius:12px;box-shadow:0 12px 30px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;";
    const textWrap = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = isMandatory
      ? `Required ExamPilot Update (${manifest.versionName})`
      : `ExamPilot Update Available (${manifest.versionName})`;
    const desc = document.createElement("div");
    desc.style.fontSize = "12px";
    desc.style.opacity = "0.9";
    desc.textContent = manifest.releaseNotes || "A newer Android version is available.";
    textWrap.appendChild(title);
    textWrap.appendChild(desc);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "8px";
    const goBtn = document.createElement("a");
    goBtn.href = "settings.html?view=settings#aboutExamPilotSection";
    goBtn.textContent = "Update Now";
    goBtn.style.cssText = "background:#16a566;color:#fff;padding:8px 12px;border-radius:8px;font-weight:700;text-decoration:none;font-size:13px;";
    actions.appendChild(goBtn);

    if (!isMandatory) {
      const dismissBtn = document.createElement("button");
      dismissBtn.type = "button";
      dismissBtn.textContent = "Later";
      dismissBtn.style.cssText = "background:transparent;color:#cbd5e1;border:1px solid #475569;padding:7px 10px;border-radius:8px;font-size:12px;cursor:pointer;";
      dismissBtn.onclick = () => {
        try {
          sessionStorage.setItem(`ep_update_dismissed_${manifest.versionCode}`, "1");
        } catch (_) {}
        banner.remove();
      };
      actions.appendChild(dismissBtn);
    }
    banner.appendChild(textWrap);
    banner.appendChild(actions);
    document.body?.appendChild(banner);
  }

  async function checkForUpdates(opts = {}) {
    const interactive = Boolean(opts.interactive);
    if (isActiveExamSession()) {
      return { suppressed: true, reason: "active_exam_session" };
    }

    const plugin = getNativeUpdaterPlugin();
    if (!plugin) {
      if (interactive) {
        setSettingsStatus("In-app APK updates are only available inside the ExamPilot Android app.");
      }
      return { supported: false };
    }

    if (interactive) setSettingsStatus("Checking for updates...");
    let installed;
    try {
      installed = await plugin.getAppVersion();
      const verEl = document.getElementById("appUpdaterInstalledVersion");
      if (verEl) verEl.textContent = `${installed.versionName} (build ${installed.versionCode})`;
    } catch (err) {
      if (interactive) setSettingsStatus("Unable to read installed app version.", true);
      return { error: true };
    }

    let manifest;
    try {
      const res = await fetch(MANIFEST_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      manifest = await res.json();
    } catch (err) {
      if (interactive) setSettingsStatus("Could not check for updates. Check your internet connection.", true);
      return { error: true };
    }

    const check = validateManifestStructure(manifest, Number(installed.versionCode));
    if (!check.valid) {
      if (interactive) {
        setSettingsStatus(
          check.upToDate ? `You are already on the latest version (${installed.versionName}).` : check.reason,
          !check.upToDate
        );
      }
      return check;
    }

    const sig = await verifyManifestSignature(manifest);
    if (!sig.verified) {
      if (interactive) setSettingsStatus(sig.reason, true);
      return { valid: false, reason: sig.reason };
    }

    if (interactive) {
      setSettingsStatus(`Update ${manifest.versionName} is available.`);
      renderUpdatePanel({ manifest });
    } else {
      showDashboardUpdateBanner(manifest, check.isMandatory);
    }
    return { valid: true, updateAvailable: true, isMandatory: check.isMandatory, manifest };
  }

  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", () => {
      if (isActiveExamSession()) return;
      const pathname = String(globalThis?.location?.pathname || "").toLowerCase();
      const plugin = getNativeUpdaterPlugin();
      if (plugin && document.getElementById("appUpdaterInstalledVersion")) {
        plugin.getAppVersion().then((v) => {
          const el = document.getElementById("appUpdaterInstalledVersion");
          if (el && v) el.textContent = `${v.versionName} (build ${v.versionCode})`;
        }).catch(() => {});
      }
      if (/dashboard\.html$/.test(pathname)) {
        setTimeout(() => { checkForUpdates({ interactive: false }); }, 1500);
      }
    });
  }

  return {
    MANIFEST_URL,
    canonicalManifestPayload,
    validateManifestStructure,
    verifyManifestSignature,
    isActiveExamSession,
    checkForUpdates,
  };
});
