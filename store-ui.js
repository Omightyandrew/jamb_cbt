(function () {
  "use strict";

  // Keep actual Paystack checkout and VTpass vending disabled until webhook routing
  // and Sandbox E2E verification are completed in a later phase.
  const STORE_CHECKOUT_ENABLED = true;

  // Canonical product catalog slots (names/descriptions only; prices & availability come strictly from DB)
  const STORE_CATALOG_SLOTS = [
    {
      slug: "jamb-utme-epin-no-mock",
      name: "JAMB UTME ePIN (Without Mock)",
      description: "Official JAMB UTME registration ePIN without Mock examination.",
      category: "jamb_epin",
      premium_plan_days: null,
      requires_profile_code: true,
    },
    {
      slug: "jamb-utme-epin-with-mock",
      name: "JAMB UTME ePIN (With Mock)",
      description: "Official JAMB UTME registration ePIN including Mock examination.",
      category: "jamb_epin",
      premium_plan_days: null,
      requires_profile_code: true,
    },
    {
      slug: "jamb-epin-premium-30-days",
      name: "JAMB ePIN + 30-Day ExamPilot Premium",
      description: "JAMB UTME ePIN bundled with 30 days of ExamPilot Premium access.",
      category: "bundle",
      premium_plan_days: 30,
      requires_profile_code: true,
    },
    {
      slug: "jamb-epin-premium-365-days",
      name: "JAMB ePIN + 365-Day ExamPilot Premium",
      description: "JAMB UTME ePIN bundled with 365 days of ExamPilot Premium access.",
      category: "bundle",
      premium_plan_days: 365,
      requires_profile_code: true,
    },
    {
      slug: "waec-result-checker-pin",
      name: "WAEC Result Checker PIN",
      description: "Official WAEC Result Checker scratch card PIN and serial number.",
      category: "waec_pin",
      premium_plan_days: null,
      requires_profile_code: false,
    },
  ];

  let activeTab = "education";
  let storeSettings = null;
  let activeProductsBySlug = new Map();
  let studentOrders = [];
  let studentAuthEmail = "";
  let storeLoaded = false;
  let checkoutInFlight = false;
  let checkoutStatusState = null;

  function setCheckoutStatus(message, tone = "info") {
    checkoutStatusState = message ? { message, tone } : null;
    const banner = document.getElementById("storeCheckoutStatusBanner");
    if (!banner) return;
    if (!checkoutStatusState) {
      banner.hidden = true;
      banner.className = "ep-store-banner is-info";
      banner.innerHTML = "";
      return;
    }
    const cls = tone === "error" ? "is-paused" : "is-info";
    const icon = tone === "error" ? "⚠️" : tone === "success" ? "✅" : "ℹ️";
    banner.hidden = false;
    banner.className = `ep-store-banner ${cls}`;
    banner.innerHTML = `<span>${icon}</span><div>${escapeHtml(message)}</div>`;
  }

  async function extractFunctionErrorMessage(error, data, fallback) {
    if (data?.message) return String(data.message);
    if (error?.context && typeof error.context.text === "function") {
      try {
        const rawText = await error.context.text();
        if (rawText) {
          try {
            const parsed = JSON.parse(rawText);
            if (parsed?.message) return String(parsed.message);
          } catch (_) {
            return rawText;
          }
        }
      } catch (_) {}
    }
    if (error?.message) return String(error.message);
    return fallback;
  }

  async function loadPaystackPopup() {
    if (typeof PaystackPop !== "undefined") return PaystackPop;
    if (typeof window.ensurePaystackScript === "function") {
      await window.ensurePaystackScript();
      if (typeof PaystackPop !== "undefined") return PaystackPop;
    }
    if (typeof document !== "undefined" && document.head && typeof document.createElement === "function") {
      await new Promise((resolve, reject) => {
        const existing = document.querySelector?.('script[src*="paystack.co"]');
        if (existing) {
          existing.addEventListener("load", resolve, { once: true });
          existing.addEventListener("error", () => reject(new Error("Paystack failed to load.")), { once: true });
          return;
        }
        const script = document.createElement("script");
        script.src = "https://js.paystack.co/v2/inline.js";
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error("Paystack failed to load."));
        document.head.appendChild(script);
      });
      if (typeof PaystackPop !== "undefined") return PaystackPop;
    }
    throw new Error("Paystack checkout library is unavailable.");
  }

  function formatKoboToNaira(kobo) {
    const amount = Number(kobo || 0) / 100;
    return "₦" + amount.toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getClient() {
    return window.supabaseClient || null;
  }

  function setActiveDashboardSection(section) {
    activeTab = section === "services" ? "services" : "education";
    const track = document.getElementById("dashboardPagerTrack");
    const eduPanel = document.getElementById("educationPanel");
    const svcPanel = document.getElementById("servicesPanel");
    const eduTab = document.getElementById("tabEducation");
    const svcTab = document.getElementById("tabServices");

    if (track) {
      track.classList.toggle("is-services", activeTab === "services");
    }
    if (eduPanel) {
      eduPanel.classList.toggle("is-inactive", activeTab !== "education");
      eduPanel.setAttribute("aria-hidden", activeTab !== "education" ? "true" : "false");
    }
    if (svcPanel) {
      svcPanel.classList.toggle("is-inactive", activeTab !== "services");
      svcPanel.setAttribute("aria-hidden", activeTab !== "services" ? "true" : "false");
    }
    if (eduTab) eduTab.setAttribute("aria-selected", activeTab === "education" ? "true" : "false");
    if (svcTab) svcTab.setAttribute("aria-selected", activeTab === "services" ? "true" : "false");

    if (activeTab === "services" && !storeLoaded) {
      loadExamStoreData();
    }
  }

  function bindPagerEvents() {
    const eduTab = document.getElementById("tabEducation");
    const svcTab = document.getElementById("tabServices");
    const viewport = document.getElementById("dashboardPagerViewport");

    if (eduTab) {
      eduTab.addEventListener("click", () => setActiveDashboardSection("education"));
    }
    if (svcTab) {
      svcTab.addEventListener("click", () => setActiveDashboardSection("services"));
    }

    if (viewport && !viewport.dataset.swipeBound) {
      viewport.dataset.swipeBound = "true";
      let startX = 0;
      let startY = 0;
      let tracking = false;

      viewport.addEventListener(
        "touchstart",
        (e) => {
          if (e.touches.length !== 1) return;
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
          tracking = true;
        },
        { passive: true }
      );

      viewport.addEventListener(
        "touchend",
        (e) => {
          if (!tracking || e.changedTouches.length !== 1) return;
          tracking = false;
          const dx = e.changedTouches[0].clientX - startX;
          const dy = e.changedTouches[0].clientY - startY;

          // Require deliberate horizontal swipe to avoid conflicting with vertical scroll
          if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.5) {
            return;
          }
          if (dx < 0 && activeTab === "education") {
            setActiveDashboardSection("services");
          } else if (dx > 0 && activeTab === "services") {
            setActiveDashboardSection("education");
          }
        },
        { passive: true }
      );
    }
  }

  async function loadExamStoreData() {
    const client = getClient();
    const isOffline = Boolean(localStorage.getItem("examPilotOfflineSession")) && !navigator.onLine;

    if (!client || isOffline) {
      renderServicesPanel({ offline: true });
      return;
    }

    try {
      const { data: sessionData } = await client.auth.getSession();
      if (!sessionData?.session) {
        studentAuthEmail = "";
        renderServicesPanel({ unauthenticated: true });
        return;
      }
      studentAuthEmail = String(sessionData.session.user?.email || "").trim();

      const [settingsRes, productsRes, ordersRes] = await Promise.all([
        client
          .from("exam_store_settings")
          .select("id, store_paused, pause_message, announcement_enabled, announcement_text")
          .eq("id", 1)
          .maybeSingle(),
        client
          .from("exam_store_products")
          .select("id, slug, name, description, category, selling_price_kobo, premium_plan_days, is_active, sort_order")
          .order("sort_order", { ascending: true }),
        client
          .from("exam_store_orders")
          .select("id, order_reference, product_name_snapshot, product_amount_kobo, delivery_email, payment_status, fulfilment_status, pin_delivery_status, premium_grant_status, created_at, fulfilled_at")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

      storeSettings = settingsRes.data || null;
      activeProductsBySlug = new Map();
      if (Array.isArray(productsRes.data)) {
        for (const p of productsRes.data) {
          activeProductsBySlug.set(p.slug, p);
        }
      }
      studentOrders = Array.isArray(ordersRes.data) ? ordersRes.data : [];
      storeLoaded = true;
      renderServicesPanel({});
    } catch (err) {
      console.warn("Exam Store load error:", err);
      renderServicesPanel({ loadError: true });
    }
  }

  function mergeCatalogSlots() {
    const merged = [];
    const seenSlugs = new Set();

    for (const slot of STORE_CATALOG_SLOTS) {
      const dbRow = activeProductsBySlug.get(slot.slug);
      seenSlugs.add(slot.slug);
      if (dbRow && dbRow.is_active === true && Number(dbRow.selling_price_kobo) > 0) {
        merged.push({
          ...slot,
          ...dbRow,
          available: true,
        });
      } else {
        merged.push({
          ...slot,
          id: dbRow?.id || null,
          name: dbRow?.name || slot.name,
          description: dbRow?.description || slot.description,
          selling_price_kobo: null,
          available: false,
        });
      }
    }

    for (const [slug, dbRow] of activeProductsBySlug.entries()) {
      if (!seenSlugs.has(slug) && dbRow.is_active === true && Number(dbRow.selling_price_kobo) > 0) {
        merged.push({
          ...dbRow,
          requires_profile_code: dbRow.category === "jamb_epin" || dbRow.category === "bundle",
          available: true,
        });
      }
    }

    return merged;
  }

  function renderProductCard(product, isPaused) {
    const isBundle = product.category === "bundle" && product.premium_plan_days;
    const isAvailable = product.available && !isPaused;
    const checkoutAllowed = isAvailable && STORE_CHECKOUT_ENABLED;

    let priceHtml = "";
    if (product.available) {
      priceHtml = `<span class="ep-store-price">${escapeHtml(formatKoboToNaira(product.selling_price_kobo))}</span>`;
    }

    let badgeHtml = isAvailable
      ? `<span class="ep-store-badge is-available">Available</span>`
      : `<span class="ep-store-badge is-unavailable">Temporarily unavailable</span>`;

    if (isBundle) {
      badgeHtml += `<span class="ep-store-badge is-bundle">+${Number(product.premium_plan_days)} Days Premium</span>`;
    }

    const buttonLabel = !product.available
      ? "Unavailable"
      : isPaused
        ? "Store Paused"
        : !STORE_CHECKOUT_ENABLED
          ? "Coming Soon"
          : "Buy Now";

    return `
      <article class="ep-store-card ${isAvailable ? "" : "is-unavailable"}">
        <div class="ep-store-card-top">
          <div class="ep-store-badges">${badgeHtml}</div>
          <h4>${escapeHtml(product.name)}</h4>
          <p>${escapeHtml(product.description)}</p>
        </div>
        <div class="ep-store-card-foot">
          ${priceHtml}
          <button
            type="button"
            class="ep-store-btn"
            data-store-buy="${escapeHtml(product.slug)}"
            ${checkoutAllowed ? "" : "disabled"}
          >${escapeHtml(buttonLabel)}</button>
        </div>
      </article>
    `;
  }

  function formatStudentOrderStatus(order) {
    const paymentStatus = String(order.payment_status || "").toLowerCase();
    const fulfilmentStatus = String(order.fulfilment_status || "").toLowerCase();

    if (paymentStatus === "paid" && fulfilmentStatus === "fulfilled") {
      return 'PIN Ready — Tap "View PIN" to see your code';
    }
    if (
      paymentStatus === "paid" &&
      ["pending", "vending", "vending_pending", "manual_review"].includes(fulfilmentStatus)
    ) {
      return "Payment confirmed — Preparing your PIN. Refresh this page to check your PIN delivery status.";
    }
    if (paymentStatus === "paid" && fulfilmentStatus === "vending_failed") {
      return "Payment confirmed — Your PIN could not be issued automatically. Please contact support with your Order Reference.";
    }
    if (paymentStatus === "failed") {
      return "Payment failed — No PIN was issued.";
    }
    if (paymentStatus === "pending") {
      return "Waiting for payment confirmation.";
    }
    return "Order status is being updated. Please refresh or contact support if needed.";
  }

  function renderOrdersSection() {
    if (!studentOrders.length) {
      return `<p class="ep-order-empty">You have not bought any JAMB ePIN or WAEC PIN yet.</p>`;
    }

    return `
      <div class="ep-orders-list">
        ${studentOrders
          .map((o) => {
            const isPaid = o.payment_status === "paid";
            const isFulfilled = isPaid && o.fulfilment_status === "fulfilled";
            const statusLabel = formatStudentOrderStatus(o);

            const actionHtml = isFulfilled
              ? `<button type="button" class="ep-store-btn" data-store-view-pin="${escapeHtml(o.id)}">View PIN</button>`
              : "";

            return `
              <div class="ep-order-row">
                <div class="ep-order-meta">
                  <strong>${escapeHtml(o.product_name_snapshot)}</strong>
                  <span>Order Ref: ${escapeHtml(o.order_reference)} · ${escapeHtml(formatKoboToNaira(o.product_amount_kobo))}${o.delivery_email ? ` · Email: ${escapeHtml(o.delivery_email)}` : ""}</span>
                  <span>${escapeHtml(statusLabel)}</span>
                </div>
                ${actionHtml}
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderServicesPanel(state) {
    const root = document.getElementById("servicesStoreRoot");
    if (!root) return;

    if (state.offline) {
      root.innerHTML = `
        <div class="ep-store-banner is-info">
          <span>📡</span>
          <div><strong>You are offline.</strong> Connect to the internet to check ePIN availability or view your purchased PINs.</div>
        </div>
      `;
      return;
    }

    if (state.unauthenticated) {
      root.innerHTML = `
        <div class="ep-store-banner is-info">
          <span>🔒</span>
          <div><strong>Please sign in.</strong> Sign in to your ExamPilot account to view available PINs and your purchases.</div>
        </div>
      `;
      return;
    }

    if (state.loadError) {
      root.innerHTML = `
        <div class="ep-store-banner is-paused">
          <span>⚠️</span>
          <div>We could not load Exam Services right now. Please check your connection and tap Retry. <button type="button" class="ep-store-btn secondary" id="retryStoreLoadBtn" style="margin-left:8px;">Retry</button></div>
        </div>
      `;
      document.getElementById("retryStoreLoadBtn")?.addEventListener("click", loadExamStoreData);
      return;
    }

    const isPaused = storeSettings?.store_paused === true;
    const products = mergeCatalogSlots();
    const jambProducts = products.filter((p) => p.category === "jamb_epin" || p.category === "bundle");
    const waecProducts = products.filter((p) => p.category === "waec_pin");

    let bannersHtml = "";
    if (storeSettings?.announcement_enabled && storeSettings?.announcement_text) {
      bannersHtml += `
        <div class="ep-store-banner is-announcement">
          <span>📢</span>
          <div>${escapeHtml(storeSettings.announcement_text)}</div>
        </div>
      `;
    }
    if (isPaused) {
      bannersHtml += `
        <div class="ep-store-banner is-paused">
          <span>⏸️</span>
          <div><strong>Store Paused:</strong> ${escapeHtml(storeSettings.pause_message || "Purchases are temporarily paused.")}</div>
        </div>
      `;
    }
    if (!STORE_CHECKOUT_ENABLED) {
      bannersHtml += `
        <div class="ep-store-banner is-info">
          <span>🛡️</span>
          <div><strong>Coming Soon:</strong> JAMB ePIN and WAEC PIN purchases are not open yet. Check back soon.</div>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="ep-services-wrap">
        <div class="ep-services-hero">
          <div>
            <h2>Exam Services Store</h2>
            <p>Official JAMB ePINs, WAEC Result Checker PINs, and ExamPilot Premium bundles.</p>
          </div>
          <span class="ep-services-pill">🔒 Secure ePIN Delivery</span>
        </div>

        ${bannersHtml}

        <div id="storeCheckoutStatusBanner" class="ep-store-banner is-info" ${checkoutStatusState ? "" : "hidden"}>
          ${
            checkoutStatusState
              ? `<span>${checkoutStatusState.tone === "error" ? "⚠️" : checkoutStatusState.tone === "success" ? "✅" : "ℹ️"}</span><div>${escapeHtml(checkoutStatusState.message)}</div>`
              : ""
          }
        </div>

        <section class="ep-store-group" aria-label="JAMB Services">
          <div class="ep-store-group-head">
            <h3>JAMB Services</h3>
            <span>You will need your 10-digit JAMB Profile Code</span>
          </div>
          <div class="ep-store-grid">
            ${jambProducts.map((p) => renderProductCard(p, isPaused)).join("")}
          </div>
        </section>

        <section class="ep-store-group" aria-label="WAEC Services">
          <div class="ep-store-group-head">
            <h3>WAEC Services</h3>
            <span>WAEC Result Checker PIN and Serial Number</span>
          </div>
          <div class="ep-store-grid">
            ${waecProducts.map((p) => renderProductCard(p, isPaused)).join("")}
          </div>
        </section>

        <section class="ep-orders-card" aria-label="My Orders and PINs">
          <div class="ep-orders-head">
            <h3>My Orders &amp; PINs</h3>
            <button type="button" class="ep-store-btn secondary" id="refreshStoreOrdersBtn">↻ Refresh</button>
          </div>
          ${renderOrdersSection()}
        </section>
      </div>
    `;

    document.getElementById("refreshStoreOrdersBtn")?.addEventListener("click", loadExamStoreData);

    root.querySelectorAll("[data-store-view-pin]").forEach((btn) => {
      btn.addEventListener("click", () => openPinModal(btn.getAttribute("data-store-view-pin")));
    });

    if (STORE_CHECKOUT_ENABLED) {
      root.querySelectorAll("[data-store-buy]").forEach((btn) => {
        btn.addEventListener("click", () => startStoreOrderCheckout(btn.getAttribute("data-store-buy")));
      });
    }
  }

  async function openPinModal(orderId) {
    const client = getClient();
    const modal = document.getElementById("storePinModal");
    const body = document.getElementById("storePinModalBody");
    if (!client || !modal || !body || !orderId) return;

    body.innerHTML = `<p class="ep-order-empty">Loading your PIN securely...</p>`;
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");

    try {
      const { data, error } = await client.functions.invoke("store-get-pin", {
        body: { order_id: orderId },
      });

      if (error || !data?.success) {
        body.innerHTML = `<p class="ep-order-empty">${escapeHtml(data?.message || error?.message || "Could not open your PIN right now. Please refresh and try again, or contact support with your Order Reference.")}</p>`;
        return;
      }

      const isWaecProduct = String(data.product_name || "").toLowerCase().includes("waec");
      const serialLabel = isWaecProduct
        ? "Serial Number (required for WAEC result checking)"
        : "Serial Number";

      body.innerHTML = `
        <div class="ep-pin-box">
          <div><small>Product</small><div><strong>${escapeHtml(data.product_name)}</strong></div></div>
          <div><small>Order Reference (keep for support)</small><div>${escapeHtml(data.order_reference)}</div></div>
          <div><small>Your PIN</small><div class="ep-pin-value" id="storeDecryptedPin">${escapeHtml(data.pin)}</div></div>
          ${data.serial_number ? `<div><small>${escapeHtml(serialLabel)}</small><div><strong>${escapeHtml(data.serial_number)}</strong></div></div>` : ""}
        </div>
        <button type="button" class="ep-store-btn" id="copyStorePinBtn" style="width:100%;">Copy PIN</button>
      `;

      document.getElementById("copyStorePinBtn")?.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(String(data.pin || ""));
          const b = document.getElementById("copyStorePinBtn");
          if (b) b.textContent = "Copied!";
        } catch (_) {}
      });
    } catch (err) {
      body.innerHTML = `<p class="ep-order-empty">Could not open your PIN right now. Please refresh and try again, or contact support with your Order Reference.</p>`;
    }
  }

  function isValidDeliveryEmail(email) {
    if (!email || email.length > 254 || /[\r\n\s]/.test(email)) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function promptCheckoutDetailsInModal(product, defaultEmail) {
    return new Promise((resolve) => {
      if (
        typeof document === "undefined" ||
        !document.body ||
        typeof document.createElement !== "function"
      ) {
        resolve({
          cancelled: false,
          deliveryEmail: String(defaultEmail || "").trim().toLowerCase(),
          jambProfileCode: "",
        });
        return;
      }

      let modal = document.getElementById("storeCheckoutModal");
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "storeCheckoutModal";
        modal.className = "dashboard-modal-backdrop";
        modal.setAttribute("aria-hidden", "true");
        modal.innerHTML = `
          <div class="dashboard-modal" role="dialog" aria-modal="true" aria-labelledby="storeCheckoutModalTitle">
            <div class="dashboard-modal-head">
              <div>
                <h2 id="storeCheckoutModalTitle">Confirm Order Details</h2>
                <p id="storeCheckoutModalSub"></p>
              </div>
              <button type="button" id="storeCheckoutCloseBtn" aria-label="Close">×</button>
            </div>
            <form id="storeCheckoutForm" novalidate>
              <div class="ep-checkout-field">
                <label for="storeCheckoutEmail">Email Address (PIN delivery)</label>
                <input type="email" id="storeCheckoutEmail" required autocomplete="email" placeholder="you@example.com" />
                <span class="ep-checkout-help">Your PIN/ePIN and order details will be sent to this email address.</span>
              </div>
              <div class="ep-checkout-field" id="storeCheckoutProfileWrap" hidden>
                <label for="storeCheckoutProfileCode">10-Digit JAMB Profile Code</label>
                <input type="text" id="storeCheckoutProfileCode" inputmode="numeric" maxlength="10" placeholder="e.g. 0123456789" />
              </div>
              <div id="storeCheckoutModalError" class="ep-checkout-error" hidden></div>
              <div class="ep-checkout-actions">
                <button type="button" class="ep-store-btn secondary" id="storeCheckoutCancelBtn">Cancel</button>
                <button type="submit" class="ep-store-btn" id="storeCheckoutSubmitBtn">Continue to Payment</button>
              </div>
            </form>
          </div>
        `;
        document.body.appendChild(modal);
      }

      const subEl = document.getElementById("storeCheckoutModalSub");
      const emailInput = document.getElementById("storeCheckoutEmail");
      const profileWrap = document.getElementById("storeCheckoutProfileWrap");
      const profileInput = document.getElementById("storeCheckoutProfileCode");
      const errorEl = document.getElementById("storeCheckoutModalError");
      const form = document.getElementById("storeCheckoutForm");
      const closeBtn = document.getElementById("storeCheckoutCloseBtn");
      const cancelBtn = document.getElementById("storeCheckoutCancelBtn");

      if (subEl) {
        subEl.textContent = `${product.name} — ${formatKoboToNaira(product.selling_price_kobo)}`;
      }
      if (emailInput) {
        emailInput.value = String(defaultEmail || "").trim();
      }
      if (profileWrap) {
        profileWrap.hidden = !product.requires_profile_code;
      }
      if (profileInput) {
        profileInput.value = "";
      }
      if (errorEl) {
        errorEl.hidden = true;
        errorEl.textContent = "";
      }

      const cleanupAndResolve = (result) => {
        modal.classList.remove("show");
        modal.setAttribute("aria-hidden", "true");
        form.onsubmit = null;
        if (closeBtn) closeBtn.onclick = null;
        if (cancelBtn) cancelBtn.onclick = null;
        modal.onclick = null;
        resolve(result);
      };

      if (closeBtn) closeBtn.onclick = () => cleanupAndResolve({ cancelled: true });
      if (cancelBtn) cancelBtn.onclick = () => cleanupAndResolve({ cancelled: true });
      modal.onclick = (event) => {
        if (event.target === modal) cleanupAndResolve({ cancelled: true });
      };

      form.onsubmit = (event) => {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        const deliveryEmail = String(emailInput?.value || "").trim().toLowerCase();
        if (!isValidDeliveryEmail(deliveryEmail)) {
          if (errorEl) {
            errorEl.textContent = "Please enter a valid email address for PIN delivery.";
            errorEl.hidden = false;
          }
          return;
        }
        let jambProfileCode = "";
        if (product.requires_profile_code) {
          jambProfileCode = String(profileInput?.value || "").trim();
          if (!/^\d{10}$/.test(jambProfileCode)) {
            if (errorEl) {
              errorEl.textContent = "Please enter a valid 10-digit JAMB Profile Code.";
              errorEl.hidden = false;
            }
            return;
          }
        }
        cleanupAndResolve({
          cancelled: false,
          deliveryEmail,
          jambProfileCode,
        });
      };

      modal.classList.add("show");
      modal.setAttribute("aria-hidden", "false");
    });
  }

  async function startStoreOrderCheckout(productSlug) {
    if (!STORE_CHECKOUT_ENABLED) {
      setCheckoutStatus("Exam Services Store checkout is currently disabled pending final provider activation.", "info");
      return;
    }
    if (checkoutInFlight) {
      setCheckoutStatus("A Store checkout is already in progress. Please wait.", "info");
      return;
    }

    const client = getClient();
    if (!client) {
      setCheckoutStatus("Unable to connect to ExamPilot right now. Please refresh and try again.", "error");
      return;
    }

    const isPaused = storeSettings?.store_paused === true;
    if (isPaused) {
      setCheckoutStatus(storeSettings?.pause_message || "Purchases are temporarily paused.", "error");
      return;
    }

    const product = mergeCatalogSlots().find((p) => p.slug === productSlug && p.available);
    if (!product) {
      setCheckoutStatus("This product is currently unavailable.", "error");
      return;
    }

    let defaultEmail = studentAuthEmail;
    if (!defaultEmail && client.auth && typeof client.auth.getSession === "function") {
      try {
        const { data: sessData } = await client.auth.getSession();
        defaultEmail = String(sessData?.session?.user?.email || "").trim();
        studentAuthEmail = defaultEmail;
      } catch (_) {}
    }

    const checkoutDetails = await promptCheckoutDetailsInModal(product, defaultEmail);
    if (!checkoutDetails || checkoutDetails.cancelled) {
      setCheckoutStatus("Checkout cancelled. No payment was completed.", "info");
      return;
    }

    const deliveryEmail = String(checkoutDetails.deliveryEmail || "").trim().toLowerCase();
    if (!isValidDeliveryEmail(deliveryEmail)) {
      setCheckoutStatus("Please enter a valid email address for PIN delivery.", "error");
      return;
    }

    const jambProfileCode = String(checkoutDetails.jambProfileCode || "").trim();
    if (product.requires_profile_code && !/^\d{10}$/.test(jambProfileCode)) {
      setCheckoutStatus("Please enter a valid 10-digit JAMB Profile Code.", "error");
      return;
    }

    const buyBtn = document.querySelector?.(`[data-store-buy="${CSS?.escape ? CSS.escape(productSlug) : productSlug}"]`) || null;
    const prevLabel = buyBtn ? buyBtn.textContent : "Buy Now";
    checkoutInFlight = true;
    if (buyBtn) {
      buyBtn.disabled = true;
      buyBtn.textContent = "Opening...";
    }
    setCheckoutStatus("Preparing your order...", "info");

    try {
      const { data: orderData, error: orderErr } = await client.functions.invoke("store-create-order", {
        body: {
          product_slug: product.slug,
          quantity: 1,
          delivery_email: deliveryEmail,
          ...(jambProfileCode ? { jamb_profile_code: jambProfileCode } : {}),
        },
      });

      if (orderErr || !orderData?.success) {
        const msg = await extractFunctionErrorMessage(orderErr, orderData, "Could not start order checkout.");
        setCheckoutStatus(msg, "error");
        checkoutInFlight = false;
        return;
      }

      const publicKey = String(orderData.paystack_public_key || "").trim();
      if (!publicKey || !publicKey.startsWith("pk_test_")) {
        setCheckoutStatus("Store checkout is not configured for Test Mode.", "error");
        checkoutInFlight = false;
        return;
      }
      if (!orderData.email || !orderData.order_reference || !(Number(orderData.amount_kobo) > 0)) {
        setCheckoutStatus("Order details were incomplete. Please try again.", "error");
        checkoutInFlight = false;
        return;
      }

      const PaystackCtor = await loadPaystackPopup();
      const paystack = new PaystackCtor();
      let verifyStarted = false;

      paystack.newTransaction({
        key: publicKey,
        email: orderData.email,
        amount: Number(orderData.amount_kobo),
        currency: orderData.currency || "NGN",
        reference: orderData.paystack_reference || orderData.order_reference,
        metadata: orderData.metadata || {
          order_type: "exam_store",
          order_id: orderData.order_id,
          order_reference: orderData.order_reference,
        },
        onSuccess: async (transaction) => {
          if (verifyStarted) return;
          verifyStarted = true;
          const verifiedRef = String(transaction?.reference || orderData.order_reference || "").trim();
          setCheckoutStatus("Payment received. Verifying and preparing your PIN...", "info");

          try {
            const { data: verifyData, error: verifyErr } = await client.functions.invoke("store-verify-and-fulfill", {
              body: { reference: verifiedRef },
            });

            if (verifyErr || !verifyData?.success) {
              const msg = await extractFunctionErrorMessage(
                verifyErr,
                verifyData,
                "Payment verification is still pending. Please refresh My Orders & PINs."
              );
              setCheckoutStatus(msg, "error");
              await loadExamStoreData();
              return;
            }

            if (verifyData.fulfilment_status === "fulfilled") {
              setCheckoutStatus(
                `Payment confirmed for ${orderData.order_reference}. Tap "View PIN" in My Orders & PINs below.`,
                "success"
              );
            } else {
              setCheckoutStatus(
                `Payment confirmed for ${orderData.order_reference} — Preparing your PIN. Refresh My Orders & PINs shortly.`,
                "info"
              );
            }
            await loadExamStoreData();
          } catch (_) {
            setCheckoutStatus(
              "Could not confirm PIN delivery right now. Please tap Refresh in My Orders & PINs.",
              "error"
            );
            await loadExamStoreData();
          } finally {
            checkoutInFlight = false;
          }
        },
        onCancel: async () => {
          setCheckoutStatus("Checkout cancelled. No payment was completed.", "info");
          checkoutInFlight = false;
          await loadExamStoreData();
        },
        onError: async (err) => {
          setCheckoutStatus(
            err?.message ? `Payment could not be completed: ${err.message}` : "Payment failed or was interrupted.",
            "error"
          );
          checkoutInFlight = false;
          await loadExamStoreData();
        },
      });
    } catch (err) {
      setCheckoutStatus(err?.message || "Could not open Paystack checkout.", "error");
      checkoutInFlight = false;
    } finally {
      if (buyBtn && buyBtn.isConnected && !checkoutInFlight) {
        buyBtn.disabled = false;
        buyBtn.textContent = prevLabel;
      }
    }
  }

  window.closeStorePinModal = function () {
    const modal = document.getElementById("storePinModal");
    if (!modal) return;
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
  };

  function bindPinModalCloseHandlers() {
    const modal = document.getElementById("storePinModal");
    if (modal && !modal.dataset.closeBound) {
      modal.dataset.closeBound = "true";
      modal.addEventListener("click", (event) => {
        if (event.target === modal) {
          window.closeStorePinModal();
        }
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const pinModal = document.getElementById("storePinModal");
      if (pinModal && pinModal.classList.contains("show")) {
        window.closeStorePinModal();
      }
    });
  }

  window.setDashboardSection = setActiveDashboardSection;

  document.addEventListener("DOMContentLoaded", () => {
    bindPagerEvents();
    bindPinModalCloseHandlers();
    setActiveDashboardSection("education");
  });
})();
