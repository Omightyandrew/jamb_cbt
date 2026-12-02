(function () {
  "use strict";

  var PREFERENCE_KEY = "exampilotNotificationsPreference";
  var NATIVE_TOKEN_KEY = "exampilotNativeFcmToken";
  var NATIVE_PROMPTED_KEY = "exampilotNativePushPrompted";
  var NATIVE_CHANNEL_ID = "exampilot_notifications";
  var DEFAULT_ENABLED_TEXT = "Receive Daily Challenge reminders and important exam alerts.";
  var DEFAULT_DISABLED_TEXT = "Notifications are turned off.";
  var nativeListenersBound = false;
  var nativeFcmToken = null;
  var lastNotificationTap = null;
  var lastForegroundNotification = null;

  function isNativeCapacitor() {
    return Boolean(
      window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === "function" &&
      window.Capacitor.isNativePlatform()
    );
  }

  function getNativePushPlugin() {
    return window.Capacitor &&
      window.Capacitor.Plugins &&
      window.Capacitor.Plugins.PushNotifications
      ? window.Capacitor.Plugins.PushNotifications
      : null;
  }

  function base64ToUint8Array(value) {
    var padding = "=".repeat((4 - value.length % 4) % 4);
    var base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(base64);
    return Uint8Array.from(raw, function (character) {
      return character.charCodeAt(0);
    });
  }

  function getButtons() {
    return Array.from(document.querySelectorAll("#enableNotificationsButton, .enable-notifications-btn"));
  }

  function setButtonState(state, detail) {
    var buttons = getButtons();
    var labels = Array.from(document.querySelectorAll("#notificationSettingLabel, .notification-setting-label"));
    var descriptions = Array.from(document.querySelectorAll("#notificationSettingDescription, .notification-setting-description"));
    var isOn = state === "on" && (isNativeCapacitor() || ("Notification" in window && Notification.permission === "granted"));
    var isBusy = state === "loading";

    buttons.forEach(function (button) {
      button.setAttribute("aria-pressed", isOn ? "true" : "false");
      button.disabled = isBusy;
    });

    labels.forEach(function (label) {
      label.textContent = "Notifications — " + (isOn ? "ON" : "OFF");
    });

    descriptions.forEach(function (description) {
      description.textContent = detail || (isOn ? DEFAULT_ENABLED_TEXT : DEFAULT_DISABLED_TEXT);
    });
  }

  function supportsWebPush() {
    return Boolean(
      window.isSecureContext &&
      "Notification" in window &&
      "PushManager" in window &&
      "serviceWorker" in navigator &&
      "ServiceWorkerRegistration" in window &&
      "pushManager" in ServiceWorkerRegistration.prototype
    );
  }

  async function getCurrentSubscription() {
    var registration = await navigator.serviceWorker.ready;
    if (!registration.pushManager) {
      throw new Error("This browser does not expose push support on its service worker.");
    }
    return {
      registration: registration,
      subscription: await registration.pushManager.getSubscription()
    };
  }

  async function saveSubscription(subscription, userId) {
    var json = subscription.toJSON();
    var result = await window.supabaseClient.from("push_subscriptions").upsert({
      endpoint: subscription.endpoint,
      user_id: userId,
      p256dh: json.keys && json.keys.p256dh,
      auth: json.keys && json.keys.auth,
      user_agent: navigator.userAgent,
      last_seen_at: new Date().toISOString()
    }, { onConflict: "endpoint" });
    if (result.error) throw result.error;
  }

  async function ensureNativeChannel(plugin) {
    if (!plugin || typeof plugin.createChannel !== "function") return;
    try {
      await plugin.createChannel({
        id: NATIVE_CHANNEL_ID,
        name: "ExamPilot Notifications",
        description: "Daily Challenge reminders and important ExamPilot updates.",
        importance: 3,
        visibility: 1
      });
    } catch (error) {
      console.warn("ExamPilot Android notification channel setup notice.", error);
    }
  }

  async function saveNativeSubscription(token, userId) {
    if (!token || !userId || !window.supabaseClient) return;
    var previousToken = null;
    try {
      previousToken = nativeFcmToken || localStorage.getItem(NATIVE_TOKEN_KEY);
    } catch (_) {}

    if (previousToken && previousToken !== token) {
      try {
        await window.supabaseClient
          .from("push_subscriptions")
          .delete()
          .eq("endpoint", "fcm:" + previousToken);
      } catch (cleanupErr) {
        console.warn("ExamPilot stale FCM token cleanup notice.", cleanupErr);
      }
    }

    var result = await window.supabaseClient.from("push_subscriptions").upsert({
      endpoint: "fcm:" + token,
      user_id: userId,
      fcm_token: token,
      platform: "android",
      p256dh: null,
      auth: null,
      user_agent: navigator.userAgent,
      last_seen_at: new Date().toISOString()
    }, { onConflict: "endpoint" });
    if (result.error) throw result.error;
  }

  function resolveNotificationTargetUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return "";
    var trimmed = rawUrl.trim();
    if (!trimmed) return "";
    try {
      var resolved = new URL(trimmed, window.location.href);
      if (resolved.origin === window.location.origin) {
        return resolved.href;
      }
    } catch (_) {}
    return "";
  }

  function bindNativePushListeners(plugin) {
    if (!plugin || nativeListenersBound) return;
    nativeListenersBound = true;

    plugin.addListener("registration", async function (token) {
      var value = token && token.value ? String(token.value).trim() : "";
      if (!value) return;
      try {
        var sessionResult = window.supabaseClient
          ? await window.supabaseClient.auth.getSession()
          : null;
        var userId = sessionResult && sessionResult.data && sessionResult.data.session
          ? sessionResult.data.session.user.id
          : null;
        if (userId) {
          await saveNativeSubscription(value, userId);
        }
        nativeFcmToken = value;
        localStorage.setItem(NATIVE_TOKEN_KEY, value);
        localStorage.setItem(PREFERENCE_KEY, "on");
        setButtonState("on", DEFAULT_ENABLED_TEXT);
        window.dispatchEvent(new CustomEvent("exampilot:fcm-token", { detail: { token: value } }));
      } catch (error) {
        console.error("ExamPilot FCM subscription save failed.", error);
        setButtonState("off", "Notifications could not be enabled. Tap to try again.");
      }
    });

    plugin.addListener("registrationError", function (error) {
      console.error("ExamPilot FCM registration failed.", error);
      setButtonState("off", "Notifications could not be enabled. Tap to try again.");
    });

    plugin.addListener("pushNotificationReceived", function (notification) {
      lastForegroundNotification = notification || null;
      window.dispatchEvent(new CustomEvent("exampilot:push-received", { detail: notification || null }));
    });

    plugin.addListener("pushNotificationActionPerformed", function (action) {
      lastNotificationTap = action || null;
      var data = action && action.notification ? action.notification.data : null;
      var rawUrl = data && (data.url || data.destination_url);
      var targetHref = resolveNotificationTargetUrl(rawUrl);
      try {
        if (targetHref) {
          sessionStorage.setItem("exampilotPendingNotificationUrl", targetHref);
        }
      } catch (_) {}
      window.dispatchEvent(new CustomEvent("exampilot:push-action", { detail: action || null }));
      if (targetHref && window.location.href !== targetHref) {
        window.location.href = targetHref;
      }
    });
  }

  async function enableNativeNotifications(options) {
    options = options || {};
    var plugin = getNativePushPlugin();
    if (!plugin) {
      setButtonState("off", "Native push notifications are unavailable.");
      return false;
    }

    bindNativePushListeners(plugin);
    await ensureNativeChannel(plugin);

    try {
      var perm = await plugin.checkPermissions();
      if (perm.receive === "denied") {
        setButtonState("off", "Permission blocked. Enable notifications in Android app settings to turn them on.");
        if (options.interactive) {
          alert("Notifications are blocked for ExamPilot. Please enable notifications in your Android app settings.");
        }
        return false;
      }

      if (perm.receive !== "granted") {
        if (!options.interactive) {
          setButtonState("off", "Tap Toggle Notifications to enable alerts on this device.");
          return false;
        }
        perm = await plugin.requestPermissions();
        if (perm.receive !== "granted") {
          setButtonState("off", perm.receive === "denied"
            ? "Permission blocked. Enable notifications in Android app settings to turn them on."
            : "Tap Toggle Notifications to enable alerts on this device.");
          return false;
        }
      }

      setButtonState("loading", "Enabling notifications...");
      var sessionResult = window.supabaseClient
        ? await window.supabaseClient.auth.getSession()
        : null;
      var userId = sessionResult && sessionResult.data && sessionResult.data.session
        ? sessionResult.data.session.user.id
        : null;
      var cachedToken = nativeFcmToken || localStorage.getItem(NATIVE_TOKEN_KEY);
      if (userId && cachedToken) {
        await saveNativeSubscription(cachedToken, userId);
      }
      await plugin.register();
      localStorage.setItem(PREFERENCE_KEY, "on");
      setButtonState("on", DEFAULT_ENABLED_TEXT);
      return true;
    } catch (error) {
      console.error("ExamPilot native notification opt-in failed.", error);
      setButtonState("off", "Notifications could not be enabled. Tap to try again.");
      if (options.interactive) {
        alert("Notifications could not be enabled: " + (error.message || "Please try again."));
      }
      return false;
    }
  }

  async function disableNativeNotifications() {
    var buttons = getButtons();
    buttons.forEach(function (button) { button.disabled = true; });
    var token = null;
    try {
      token = nativeFcmToken || localStorage.getItem(NATIVE_TOKEN_KEY);
      var plugin = getNativePushPlugin();
      if (plugin && typeof plugin.unregister === "function") {
        await plugin.unregister();
      }
      if (token && window.supabaseClient) {
        var result = await window.supabaseClient
          .from("push_subscriptions")
          .delete()
          .eq("endpoint", "fcm:" + token);
        if (result.error) {
          localStorage.setItem(PREFERENCE_KEY, "off");
          setButtonState("off", DEFAULT_DISABLED_TEXT);
          alert("Notifications are disabled on this device, but removing the server record could not be confirmed: " + (result.error.message || "Network error") + ".");
          return;
        }
      }
      nativeFcmToken = null;
      localStorage.removeItem(NATIVE_TOKEN_KEY);
      localStorage.setItem(PREFERENCE_KEY, "off");
      setButtonState("off", DEFAULT_DISABLED_TEXT);
    } catch (error) {
      console.error("ExamPilot native notification opt-out failed.", error);
      setButtonState("on", "Could not turn notifications off. Tap to try again.");
      alert("Notifications could not be turned off: " + (error.message || "Please try again."));
    }
  }

  async function enableNotifications(options) {
    if (isNativeCapacitor()) {
      return enableNativeNotifications(options);
    }
    options = options || {};
    var publicKey = String(window.EXAMPILOT_VAPID_PUBLIC_KEY || "").trim();

    if (!publicKey) {
      setButtonState("off", "Notifications are not configured yet.");
      return false;
    }
    if (!supportsWebPush()) {
      setButtonState("off", "Web Push is unavailable in this browser or context.");
      return false;
    }
    if (Notification.permission === "denied") {
      setButtonState("off", "Permission blocked. Enable notifications in your browser or site settings to turn them on.");
      if (options.interactive) {
        alert("Notifications are blocked by your browser. Please enable notifications in your browser site settings to turn them on.");
      }
      return false;
    }

    setButtonState("loading", "Enabling notifications...");
    try {
      var sessionResult = await window.supabaseClient.auth.getSession();
      if (sessionResult.error || !sessionResult.data.session) {
        throw new Error("Please sign in again before enabling notifications.");
      }

      if (Notification.permission === "default") {
        if (!options.interactive) {
          setButtonState("off", "Tap Toggle Notifications to enable alerts on this device.");
          return false;
        }
        var permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setButtonState("off", permission === "denied"
            ? "Permission blocked. Enable notifications in your browser or site settings to turn them on."
            : "Tap Toggle Notifications to enable alerts on this device.");
          return false;
        }
      }

      var current = await getCurrentSubscription();
      var subscription = current.subscription;
      if (!subscription) {
        subscription = await current.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64ToUint8Array(publicKey)
        });
      }

      await saveSubscription(subscription, sessionResult.data.session.user.id);
      localStorage.setItem(PREFERENCE_KEY, "on");
      setButtonState("on", DEFAULT_ENABLED_TEXT);
      return true;
    } catch (error) {
      console.error("ExamPilot notification opt-in failed.", error);
      setButtonState("off", "Notifications could not be enabled. Tap to try again.");
      if (options.interactive) {
        alert("Notifications could not be enabled: " + (error.message || "Please try again."));
      }
      return false;
    }
  }

  async function disableNotifications() {
    if (isNativeCapacitor()) {
      return disableNativeNotifications();
    }
    var buttons = getButtons();
    buttons.forEach(function (button) { button.disabled = true; });

    var unsubscribedLocally = false;
    try {
      if (supportsWebPush()) {
        var current = await getCurrentSubscription();
        if (current.subscription) {
          var endpoint = current.subscription.endpoint;
          var unsubscribed = await current.subscription.unsubscribe();
          if (!unsubscribed) {
            throw new Error("Browser PushManager could not unsubscribe.");
          }
          unsubscribedLocally = true;

          var result = await window.supabaseClient
            .from("push_subscriptions")
            .delete()
            .eq("endpoint", endpoint);
          if (result.error) {
            localStorage.setItem(PREFERENCE_KEY, "off");
            setButtonState("off", DEFAULT_DISABLED_TEXT);
            alert("Notifications are disabled on this device, but removing the server record could not be confirmed: " + (result.error.message || "Network error") + ".");
            return;
          }
        }
      }
      localStorage.setItem(PREFERENCE_KEY, "off");
      setButtonState("off", DEFAULT_DISABLED_TEXT);
    } catch (error) {
      console.error("ExamPilot notification opt-out failed.", error);
      if (unsubscribedLocally) {
        localStorage.setItem(PREFERENCE_KEY, "off");
        setButtonState("off", DEFAULT_DISABLED_TEXT);
        alert("Notifications are disabled on this device, but removing the server record could not be confirmed: " + (error.message || "Network error") + ".");
      } else {
        localStorage.setItem(PREFERENCE_KEY, "on");
        setButtonState("on", "Could not turn notifications off. Tap to try again.");
        alert("Notifications could not be turned off in your browser: " + (error.message || "Please try again."));
      }
    }
  }

  async function toggleNotifications() {
    if (isNativeCapacitor()) {
      var plugin = getNativePushPlugin();
      var perm = plugin ? await plugin.checkPermissions() : { receive: "prompt" };
      if (perm.receive === "granted" && localStorage.getItem(PREFERENCE_KEY) === "on") {
        await disableNotifications();
      } else {
        await enableNotifications({ interactive: true });
      }
      return;
    }
    if (
      "Notification" in window &&
      Notification.permission === "granted" &&
      localStorage.getItem(PREFERENCE_KEY) === "on"
    ) {
      await disableNotifications();
    } else {
      await enableNotifications({ interactive: true });
    }
  }

  async function initializeNotifications() {
    if (localStorage.getItem(PREFERENCE_KEY) === "off") {
      setButtonState("off", DEFAULT_DISABLED_TEXT);
      return;
    }
    if (isNativeCapacitor()) {
      var plugin = getNativePushPlugin();
      if (!plugin) {
        setButtonState("off", "Native push notifications are unavailable.");
        return;
      }
      bindNativePushListeners(plugin);
      await ensureNativeChannel(plugin);
      var perm = await plugin.checkPermissions();
      if (perm.receive === "denied") {
        setButtonState("off", "Permission blocked. Enable notifications in Android app settings to turn them on.");
        return;
      }
      if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") {
        var alreadyPrompted = false;
        try {
          alreadyPrompted = localStorage.getItem(NATIVE_PROMPTED_KEY) === "true";
        } catch (_) {}
        if (!alreadyPrompted) {
          try {
            localStorage.setItem(NATIVE_PROMPTED_KEY, "true");
          } catch (_) {}
          await enableNotifications({ interactive: true });
          return;
        }
        setButtonState("off", "Tap Toggle Notifications to enable alerts on this device.");
        return;
      }
      if (perm.receive !== "granted") {
        setButtonState("off", "Tap Toggle Notifications to enable alerts on this device.");
        return;
      }
      await enableNotifications({ interactive: false });
      return;
    }
    if (!supportsWebPush()) {
      setButtonState("off", "Web Push is unavailable in this browser or context.");
      return;
    }
    if (Notification.permission === "denied") {
      setButtonState("off", "Permission blocked. Enable notifications in your browser or site settings to turn them on.");
      return;
    }
    if (Notification.permission === "default") {
      setButtonState("off", "Tap Toggle Notifications to enable alerts on this device.");
      return;
    }
    // Existing permission granted: automatically register or restore subscription
    await enableNotifications({ interactive: false });
  }

  window.enableExamPilotNotifications = toggleNotifications;
  window.ExamPilotPush = {
    enableNotifications: enableNotifications,
    isNative: isNativeCapacitor,
    getNativeToken: function () {
      return nativeFcmToken || localStorage.getItem(NATIVE_TOKEN_KEY);
    },
    getLastNotificationTap: function () {
      return lastNotificationTap;
    },
    getLastForegroundNotification: function () {
      return lastForegroundNotification;
    }
  };

  function init() {
    var buttons = getButtons();
    if (!buttons.length) return;
    buttons.forEach(function (button) {
      button.addEventListener("click", toggleNotifications);
    });
    initializeNotifications().catch(function (error) {
      console.error("ExamPilot notification initialization failed.", error);
      setButtonState("off", "Tap Toggle Notifications to enable alerts on this device.");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
}());
