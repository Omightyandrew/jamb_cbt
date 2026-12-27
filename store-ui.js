(function () {
  "use strict";

  // Store checkout remains disabled until sandbox verification and cutover approval.
  const STORE_CHECKOUT_ENABLED = true;
  // Wallet UI enabled for controlled sandbox testing (operational pause still governed by wallet_paused).
  const STORE_WALLET_ENABLED = true;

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
    {
      slug: "nabteb-pin",
      name: "NABTEB PIN",
      description: "Official NABTEB examination PIN.",
      category: "nabteb_pin",
      premium_plan_days: null,
      requires_profile_code: false,
    },
    {
      slug: "neco-pin",
      name: "NECO PIN",
      description: "NECO PIN availability is pending VTUGATE catalogue support.",
      category: "neco_pin",
      premium_plan_days: null,
      requires_profile_code: false,
    },
    {
      slug: "airtime-mtn",
      name: "MTN Airtime VTU",
      description: "Instant MTN Nigeria airtime top-up delivered directly to your phone number.",
      category: "airtime",
      premium_plan_days: null,
      requires_profile_code: false,
      min_naira: 5,
      max_naira: 200000,
    },
    {
      slug: "airtime-airtel",
      name: "Airtel Airtime VTU",
      description: "Instant Airtel Nigeria airtime top-up delivered directly to your phone number.",
      category: "airtime",
      premium_plan_days: null,
      requires_profile_code: false,
      min_naira: 50,
      max_naira: 50000,
    },
    {
      slug: "airtime-glo",
      name: "Glo Airtime VTU",
      description: "Instant Glo Nigeria airtime top-up delivered directly to your phone number.",
      category: "airtime",
      premium_plan_days: null,
      requires_profile_code: false,
      min_naira: 10,
      max_naira: 100000,
    },
    {
      slug: "airtime-9mobile",
      name: "9mobile Airtime VTU",
      description: "Instant 9mobile Nigeria airtime top-up delivered directly to your phone number.",
      category: "airtime",
      premium_plan_days: null,
      requires_profile_code: false,
      min_naira: 5,
      max_naira: 50000,
    },
    {
      slug: "data-bundle-mtn",
      name: "MTN Data Bundles",
      description: "MTN Nigeria data plans delivered directly to your phone number.",
      category: "data_bundle_network",
      data_network: "mtn",
      premium_plan_days: null,
      requires_profile_code: false,
    },
    {
      slug: "data-bundle-airtel",
      name: "Airtel Data Bundles",
      description: "Airtel Nigeria data plans delivered directly to your phone number.",
      category: "data_bundle_network",
      data_network: "airtel",
      premium_plan_days: null,
      requires_profile_code: false,
    },
    {
      slug: "data-bundle-glo",
      name: "Glo Data Bundles",
      description: "Glo Nigeria data plans (including SME & regular plans) delivered to your phone.",
      category: "data_bundle_network",
      data_network: "glo",
      premium_plan_days: null,
      requires_profile_code: false,
    },
    {
      slug: "data-bundle-etisalat",
      name: "9mobile Data Bundles",
      description: "9mobile Nigeria data plans delivered directly to your phone number.",
      category: "data_bundle_network",
      data_network: "etisalat",
      premium_plan_days: null,
      requires_profile_code: false,
    },
  ];

  let activeTab = "education";
  let activeServiceCategory = null;
  let historyReturnCategory = null;
  let activeHistoryFilter = "all";
  let storeSettings = null;
  let activeProductsBySlug = new Map();
  let activeProductsById = new Map();
  let airtimePricingBySlug = new Map();
  let airtimePricingLoadFailed = false;
  let dataBundlesByNetwork = new Map();
  let dataBundlePricingLoadFailed = false;
  let studentOrders = [];
  let studentWallet = null;
  let studentVirtualAccount = null;
  let studentWalletDeposits = [];
  let studentPaystackWalletIntents = [];
  let walletLoadError = null;
  let studentAuthEmail = "";
  let storeLoaded = false;
  let storeLoadInFlight = false;
  let storeLoadSeq = 0;
  let historyDataLoading = false;
  let airtimePricingLoading = false;
  let dataBundlePricingLoading = false;
  let checkoutInFlight = false;
  let walletPaystackInFlight = false;
  let checkoutStatusState = null;
  let storeToastTimer = null;

  function showStoreToast(message) {
    if (typeof document === "undefined" || !document.body || typeof document.createElement !== "function") {
      setCheckoutStatus(message, "error");
      return;
    }
    let toast = document.getElementById("epStoreToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "epStoreToast";
      toast.className = "ep-store-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = String(message || "");
    toast.classList.add("is-visible");
    if (storeToastTimer) clearTimeout(storeToastTimer);
    storeToastTimer = setTimeout(() => {
      toast.classList.remove("is-visible");
      storeToastTimer = null;
    }, 4000);
  }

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

  async function extractFunctionErrorPayload(error, data, fallback) {
    if (data && typeof data === "object") {
      return {
        payload: data,
        message: data.message ? String(data.message) : fallback,
      };
    }
    if (error?.context && typeof error.context.text === "function") {
      try {
        const rawText = await error.context.text();
        if (rawText) {
          try {
            const parsed = JSON.parse(rawText);
            if (parsed && typeof parsed === "object") {
              return {
                payload: parsed,
                message: parsed.message ? String(parsed.message) : fallback,
              };
            }
          } catch (_) {
            return { payload: null, message: rawText };
          }
        }
      } catch (_) {}
    }
    if (error?.message) return { payload: null, message: String(error.message) };
    return { payload: null, message: fallback };
  }

  async function extractFunctionErrorMessage(error, data, fallback) {
    const { message } = await extractFunctionErrorPayload(error, data, fallback);
    return message;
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

  const ICON_PHONE = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2.5"/><line x1="10" y1="18" x2="14" y2="18"/></svg>`;
  const ICON_WIFI = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M8.5 16.05a6 6 0 0 1 7 0"/><path d="M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/></svg>`;
  const ICON_TICKET = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V9z"/><line x1="12" y1="7" x2="12" y2="17" stroke-dasharray="2 2"/></svg>`;
  const ICON_GIFT = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>`;
  const ICON_SIM = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><rect x="8" y="11" width="8" height="6" rx="1"/></svg>`;
  const ICON_CAP = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12.5v4c0 1.5 2.7 3 6 3s6-1.5 6-3v-4"/></svg>`;
  const ICON_DOC = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
  const ICON_STAR = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;

  const SERVICE_CATEGORIES = [
    { id: "airtime", label: "Airtime", icon: ICON_PHONE },
    { id: "data", label: "Data", icon: ICON_WIFI },
    { id: "exam_pins", label: "Exam Pins", icon: ICON_TICKET },
    { id: "bundles", label: "Bundles", icon: ICON_GIFT },
  ];

  const SERVICE_TILE_META = {
    "airtime-mtn": { label: "MTN", icon: ICON_SIM },
    "airtime-airtel": { label: "Airtel", icon: ICON_SIM },
    "airtime-glo": { label: "Glo", icon: ICON_SIM },
    "airtime-9mobile": { label: "9mobile", icon: ICON_SIM },
    "data-bundle-mtn": { label: "MTN", icon: ICON_WIFI },
    "data-bundle-airtel": { label: "Airtel", icon: ICON_WIFI },
    "data-bundle-glo": { label: "Glo", icon: ICON_WIFI },
    "data-bundle-etisalat": { label: "9mobile", icon: ICON_WIFI },
    "jamb-utme-epin-no-mock": { label: "JAMB (No Mock)", icon: ICON_CAP },
    "jamb-utme-epin-with-mock": { label: "JAMB (With Mock)", icon: ICON_TICKET },
    "waec-result-checker-pin": { label: "WAEC PIN", icon: ICON_DOC },
    "jamb-epin-premium-30-days": { label: "JAMB + 30-Day Premium", icon: ICON_STAR },
    "jamb-epin-premium-365-days": { label: "JAMB + 365-Day Premium", icon: ICON_GIFT },
  };

  const DASHBOARD_SECTION_STORAGE_KEY = "ep_dashboard_section";
  const SERVICES_CATEGORY_STORAGE_KEY = "ep_services_category";
  const ALLOWED_DASHBOARD_SECTIONS = new Set(["education", "services"]);
  const ALLOWED_SERVICES_CATEGORIES = new Set(["airtime", "data", "exam_pins", "bundles", "history"]);

  function readSessionStorageSafe(key) {
    try {
      return typeof sessionStorage !== "undefined" ? sessionStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  function writeSessionStorageSafe(key, value) {
    try {
      if (typeof sessionStorage === "undefined") return;
      if (!value) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, String(value));
    } catch (_) {}
  }

  function setActiveDashboardSection(section, restoredCategory) {
    activeTab = section === "services" ? "services" : "education";
    const safeCategory =
      activeTab === "services" && restoredCategory && ALLOWED_SERVICES_CATEGORIES.has(restoredCategory)
        ? restoredCategory
        : null;
    activeServiceCategory = safeCategory;
    historyReturnCategory = null;
    activeHistoryFilter = "all";
    writeSessionStorageSafe(DASHBOARD_SECTION_STORAGE_KEY, activeTab);
    writeSessionStorageSafe(SERVICES_CATEGORY_STORAGE_KEY, activeTab === "services" ? (safeCategory || "") : "");
    const track = document.getElementById("dashboardPagerTrack");
    const eduPanel = document.getElementById("educationPanel");
    const svcPanel = document.getElementById("servicesPanel");
    const eduTab = document.getElementById("tabEducation");
    const svcTab = document.getElementById("tabServices");

    if (track) {
      track.classList.toggle("is-services", activeTab === "services");
    }
    if (typeof document !== "undefined") {
      document.body?.classList?.toggle("is-services-active", activeTab === "services");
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

    if (activeTab === "services") {
      if (!storeLoaded) {
        if (!storeLoadInFlight) {
          renderServicesPanel({ loading: true });
          loadExamStoreData();
        }
      } else {
        renderServicesPanel({});
      }
    }
  }

  function setActiveServiceCategory(category) {
    const normalizedCategory =
      category && ALLOWED_SERVICES_CATEGORIES.has(category) ? category : null;
    if (normalizedCategory === "history") {
      if (activeServiceCategory !== "history") {
        historyReturnCategory = activeServiceCategory;
        activeHistoryFilter = "all";
      }
      activeServiceCategory = "history";
    } else {
      activeServiceCategory = normalizedCategory;
    }
    writeSessionStorageSafe(SERVICES_CATEGORY_STORAGE_KEY, activeServiceCategory || "");
    renderServicesPanel({});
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
      storeLoadInFlight = false;
      renderServicesPanel({ offline: true });
      return;
    }

    const seq = ++storeLoadSeq;
    storeLoadInFlight = true;

    try {
      const { data: sessionData } = await client.auth.getSession();
      if (seq !== storeLoadSeq) return;
      if (!sessionData?.session) {
        studentAuthEmail = "";
        storeLoadInFlight = false;
        renderServicesPanel({ unauthenticated: true });
        return;
      }
      const authUserId = String(sessionData.session.user?.id || "").trim();
      studentAuthEmail = String(sessionData.session.user?.email || "").trim();

      // Critical path: fetch settings, products, and wallet balance in ONE parallel Promise.all
      const [settingsRes, productsRes, walletRes] = await Promise.all([
        client
          .from("exam_store_settings")
          .select("id, store_paused, pause_message, wallet_paused, wallet_pause_message, announcement_enabled, announcement_text")
          .eq("id", 1)
          .maybeSingle(),
        client
          .from("exam_store_products")
          .select("id, slug, name, description, category, selling_price_kobo, premium_plan_days, is_active, sort_order, data_network, data_size_label, data_validity_label")
          .order("sort_order", { ascending: true }),
        STORE_WALLET_ENABLED && authUserId
          ? client.functions.invoke("store-wallet-virtual-account", {
              body: { action: "get_status" },
            })
          : Promise.resolve({ data: { success: true, is_sandbox: null, wallet: null, virtual_account: null }, error: null }),
      ]);
      if (seq !== storeLoadSeq) return;
      if (settingsRes.error) throw settingsRes.error;
      if (productsRes.error) throw productsRes.error;

      storeSettings = settingsRes.data || null;
      activeProductsBySlug = new Map();
      activeProductsById = new Map();
      airtimePricingBySlug = new Map();
      airtimePricingLoadFailed = false;
      dataBundlesByNetwork = new Map();
      dataBundlePricingLoadFailed = false;
      let hasActiveAirtime = false;
      let hasActiveDataBundles = false;
      if (Array.isArray(productsRes.data)) {
        for (const p of productsRes.data) {
          activeProductsBySlug.set(p.slug, p);
          if (p.id) activeProductsById.set(p.id, p);
          if (p.category === "airtime" && p.is_active === true) {
            hasActiveAirtime = true;
          }
          if (p.category === "data_bundle" && p.is_active === true) {
            hasActiveDataBundles = true;
          }
        }
      }

      studentWallet = null;
      studentVirtualAccount = null;
      let walletIsSandbox = null;
      walletLoadError = null;
      if (STORE_WALLET_ENABLED) {
        if (!walletRes.error && walletRes.data?.success) {
          studentWallet = walletRes.data.wallet || null;
          studentVirtualAccount = walletRes.data.virtual_account || null;
          walletIsSandbox =
            typeof walletRes.data.is_sandbox === "boolean"
              ? walletRes.data.is_sandbox
              : null;
        } else {
          walletLoadError =
            walletRes.error?.message ||
            walletRes.data?.message ||
            "Unable to load wallet.";
        }
      }

      historyDataLoading = true;
      airtimePricingLoading = hasActiveAirtime;
      dataBundlePricingLoading = hasActiveDataBundles;
      storeLoaded = true;
      storeLoadInFlight = false;
      renderServicesPanel({});

      // Background loading: History, virtual account, and airtime/data pricing (non-blocking)
      (async () => {
        try {
          const walletTasks = STORE_WALLET_ENABLED && authUserId && typeof walletIsSandbox === "boolean"
            ? [
                client
                  .from("exam_store_wallet_deposits")
                  .select("id, provider_reference, gross_amount_kobo, provider_fee_kobo, net_amount_kobo, status, review_reason, is_test, credited_at, created_at")
                  .eq("user_id", authUserId)
                  .eq("is_test", walletIsSandbox)
                  .order("created_at", { ascending: false })
                  .limit(30),
                client
                  .from("exam_store_wallet_paystack_intents")
                  .select("id, reference, intended_amount_kobo, currency, status, paystack_transaction_id, verified_amount_kobo, paystack_fees_kobo, credited_amount_kobo, review_reason, is_test, credited_at, created_at")
                  .eq("user_id", authUserId)
                  .eq("is_test", walletIsSandbox)
                  .order("created_at", { ascending: false })
                  .limit(30),
              ]
            : [];
          const [ordersRes, ...walletBgRes] = await Promise.allSettled([
            authUserId
              ? client
                  .from("exam_store_orders")
                  .select("id, order_reference, product_id, product_name_snapshot, face_value_kobo, markup_kobo, product_amount_kobo, total_amount_charged_kobo, recipient_phone, delivery_email, payment_method, payment_status, wallet_refund_status, wallet_refunded_at, fulfilment_status, pin_delivery_status, premium_grant_status, created_at, fulfilled_at")
                  .eq("user_id", authUserId)
                  .order("created_at", { ascending: false })
                  .limit(20)
              : Promise.resolve({ data: [], error: null }),
            ...walletTasks,
          ]);
          if (seq !== storeLoadSeq) return;
          if (ordersRes.status === "fulfilled" && !ordersRes.value.error) {
            studentOrders = Array.isArray(ordersRes.value.data) ? ordersRes.value.data : [];
          }
          if (STORE_WALLET_ENABLED && typeof walletIsSandbox === "boolean") {
            const [depRes, psIntRes] = walletBgRes;
            if (depRes?.status === "fulfilled" && !depRes.value.error && Array.isArray(depRes.value.data)) {
              studentWalletDeposits = depRes.value.data;
            }
            if (psIntRes?.status === "fulfilled" && !psIntRes.value.error && Array.isArray(psIntRes.value.data)) {
              studentPaystackWalletIntents = psIntRes.value.data;
            }
          }
        } catch (_) {
          // Isolated background failure must not break home screen
        } finally {
          if (seq === storeLoadSeq) {
            historyDataLoading = false;
            if (activeServiceCategory === "history") {
              renderServicesPanel({});
            }
          }
        }
      })();

      if (hasActiveAirtime) {
        (async () => {
          try {
            const { data: pricingData, error: pricingErr } = await client.functions.invoke("store-create-order", {
              body: { action: "get_airtime_pricing" },
            });
            if (seq !== storeLoadSeq) return;
            if (pricingErr || !pricingData?.success || !Array.isArray(pricingData.pricing)) {
              airtimePricingLoadFailed = true;
            } else {
              for (const item of pricingData.pricing) {
                if (item && item.slug) {
                  airtimePricingBySlug.set(item.slug, item);
                }
              }
            }
          } catch (_) {
            if (seq === storeLoadSeq) airtimePricingLoadFailed = true;
          } finally {
            if (seq === storeLoadSeq) {
              airtimePricingLoading = false;
              if (activeServiceCategory === "airtime") {
                renderServicesPanel({});
              }
            }
          }
        })();
      }

      if (hasActiveDataBundles) {
        (async () => {
          try {
            const { data: dpData, error: dpErr } = await client.functions.invoke("store-create-order", {
              body: { action: "get_data_bundle_pricing" },
            });
            if (seq !== storeLoadSeq) return;
            if (dpErr || !dpData?.success || !Array.isArray(dpData.plans)) {
              dataBundlePricingLoadFailed = true;
            } else {
              for (const plan of dpData.plans) {
                if (
                  plan &&
                  plan.data_network &&
                  plan.is_active !== false &&
                  Number.isFinite(Number(plan.effective_price_kobo)) &&
                  Number(plan.effective_price_kobo) > 0
                ) {
                  const list = dataBundlesByNetwork.get(plan.data_network) || [];
                  list.push(plan);
                  dataBundlesByNetwork.set(plan.data_network, list);
                }
              }
            }
          } catch (_) {
            if (seq === storeLoadSeq) dataBundlePricingLoadFailed = true;
          } finally {
            if (seq === storeLoadSeq) {
              dataBundlePricingLoading = false;
              if (activeServiceCategory === "data") {
                renderServicesPanel({});
              }
            }
          }
        })();
      }
    } catch (err) {
      storeLoadInFlight = false;
      console.warn("Exam Store load error:", err);
      renderServicesPanel({ loadError: true });
    }
  }

  function computeAirtimeBreakdownKobo(faceValueKobo, pricingCfg) {
    if (!pricingCfg || !Number.isInteger(faceValueKobo) || faceValueKobo <= 0) {
      return null;
    }
    const markupType = pricingCfg.markup_type === "percent" ? "percent" : "fixed";
    const markupValue = Number(pricingCfg.markup_value ?? 0);
    if (!Number.isFinite(markupValue) || markupValue < 0) return null;
    const markupKobo =
      markupType === "percent"
        ? Math.round((faceValueKobo * markupValue) / 100)
        : Math.round(markupValue);
    return {
      faceValueKobo,
      markupKobo,
      totalKobo: faceValueKobo + markupKobo,
      markupType,
      markupValue,
    };
  }

  function mergeCatalogSlots() {
    const merged = [];
    const seenSlugs = new Set();

    for (const slot of STORE_CATALOG_SLOTS) {
      if (slot.category === "data_bundle_network") {
        const net = slot.data_network;
        const plans = (dataBundlesByNetwork.get(net) || []).filter(
          (pl) => pl && pl.is_active !== false && Number(pl.effective_price_kobo) > 0
        );
        let hasActiveDbForNet = false;
        for (const r of activeProductsBySlug.values()) {
          if (r.category === "data_bundle" && r.data_network === net && r.is_active === true) {
            hasActiveDbForNet = true;
            break;
          }
        }
        const pricingUnavailable = Boolean(
          hasActiveDbForNet && (dataBundlePricingLoadFailed || plans.length === 0)
        );
        const available = Boolean(plans.length > 0 && !dataBundlePricingLoadFailed);
        const minPlanKobo = available
          ? Math.min(...plans.map((pl) => Number(pl.effective_price_kobo || 0)).filter((v) => v > 0))
          : null;
        merged.push({
          ...slot,
          plans,
          min_plan_kobo: Number.isFinite(minPlanKobo) ? minPlanKobo : null,
          available,
          pricingUnavailable,
        });
        continue;
      }

      const dbRow = activeProductsBySlug.get(slot.slug);
      seenSlugs.add(slot.slug);
      const isAirtime = slot.category === "airtime";
      const pricing = isAirtime ? airtimePricingBySlug.get(slot.slug) || null : null;
      const pricingUnavailable = Boolean(
        isAirtime && dbRow && dbRow.is_active === true && (!pricing || airtimePricingLoadFailed)
      );
      const isRowAvailable = isAirtime
        ? Boolean(dbRow && dbRow.is_active === true && pricing && !airtimePricingLoadFailed)
        : Boolean(dbRow && dbRow.is_active === true && Number(dbRow.selling_price_kobo) > 0);
      if (isRowAvailable) {
        merged.push({
          ...slot,
          ...dbRow,
          ...(isAirtime && pricing
            ? {
                min_naira: Math.round(Number(pricing.min_amount_kobo) / 100),
                max_naira: Math.round(Number(pricing.max_amount_kobo) / 100),
                airtime_pricing: pricing,
              }
            : {}),
          available: true,
          pricingUnavailable: false,
        });
      } else {
        merged.push({
          ...slot,
          id: dbRow?.id || null,
          name: dbRow?.name || slot.name,
          description: dbRow?.description || slot.description,
          selling_price_kobo: null,
          available: false,
          pricingUnavailable,
        });
      }
    }

    for (const [slug, dbRow] of activeProductsBySlug.entries()) {
      if (dbRow.category === "data_bundle") continue;
      const isAirtime = dbRow.category === "airtime";
      const pricing = isAirtime ? airtimePricingBySlug.get(slug) || null : null;
      const isRowAvailable = isAirtime
        ? Boolean(dbRow.is_active === true && pricing && !airtimePricingLoadFailed)
        : dbRow.is_active === true && Number(dbRow.selling_price_kobo) > 0;
      if (!seenSlugs.has(slug) && isRowAvailable) {
        merged.push({
          ...dbRow,
          ...(isAirtime && pricing
            ? {
                min_naira: Math.round(Number(pricing.min_amount_kobo) / 100),
                max_naira: Math.round(Number(pricing.max_amount_kobo) / 100),
                airtime_pricing: pricing,
              }
            : {}),
          requires_profile_code: dbRow.category === "jamb_epin" || dbRow.category === "bundle",
          available: true,
          pricingUnavailable: false,
        });
      }
    }

    return merged;
  }

  function getCategoryProducts(category, products) {
    if (category === "airtime") {
      return products.filter((p) => p.category === "airtime");
    }
    if (category === "data") {
      return products.filter((p) => p.category === "data_bundle_network");
    }
    if (category === "exam_pins") {
      return products.filter((p) =>
        p.category === "jamb_epin" ||
        p.category === "waec_pin" ||
        p.category === "nabteb_pin" ||
        p.category === "neco_pin"
      );
    }
    if (category === "bundles") {
      return products.filter((p) => p.category === "bundle");
    }
    return [];
  }

  function renderServiceTile(product, isPaused) {
    const isAirtime = product.category === "airtime";
    const isDataBundle = product.category === "data_bundle_network";
    const isAvailable = product.available && !isPaused;
    const checkoutAllowed = isAvailable && STORE_CHECKOUT_ENABLED;
    const meta = SERVICE_TILE_META[product.slug] || {};
    const tileLabel = meta.label || product.name;
    const tileIcon = meta.icon || (isAirtime ? ICON_SIM : isDataBundle ? ICON_WIFI : product.category === "bundle" ? ICON_GIFT : ICON_TICKET);

    let statusText = "";
    if (isPaused) {
      statusText = "Paused";
    } else if (!product.available) {
      statusText = "Unavailable";
    }

    return `
      <button
        type="button"
        class="ep-service-tile ${isAvailable ? "" : "is-unavailable"}"
        data-store-buy="${escapeHtml(product.slug)}"
        ${checkoutAllowed ? "" : 'aria-disabled="true"'}
      >
        <span class="ep-service-tile-icon" aria-hidden="true">${tileIcon}</span>
        <span class="ep-service-tile-name">${escapeHtml(tileLabel)}</span>
        ${statusText ? `<span class="ep-tile-status">${escapeHtml(statusText)}</span>` : ""}
      </button>
    `;
  }

  function renderServiceCategoryGrid(products) {
    return `
      <div class="ep-services-home-head">
        <span class="ep-services-home-title">Services</span>
      </div>
      <div class="ep-opay-card">
        <div class="ep-service-categories" role="list" aria-label="Service categories">
          ${SERVICE_CATEGORIES.map((cat) => {
            const catItems = getCategoryProducts(cat.id, products || []);
            const isPricingLoading =
              (cat.id === "airtime" && airtimePricingLoading) ||
              (cat.id === "data" && dataBundlePricingLoading);
            const hasAvailable = isPricingLoading || catItems.some((p) => p.available);
            return `
              <button
                type="button"
                class="ep-service-cat-tile"
                data-service-category="${escapeHtml(cat.id)}"
              >
                <span class="ep-service-cat-icon" aria-hidden="true">${cat.icon}</span>
                <span class="ep-service-cat-label">${escapeHtml(cat.label)}</span>
                ${!hasAvailable ? `<span class="ep-tile-status">Unavailable</span>` : ""}
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  function renderServiceSubpage(category, products, isPaused) {
    const catMeta = SERVICE_CATEGORIES.find((c) => c.id === category) || {
      id: category,
      label: "Services",
    };

    const items = getCategoryProducts(category, products);
    const isSubpageLoading =
      (category === "airtime" && airtimePricingLoading) ||
      (category === "data" && dataBundlePricingLoading);

    return `
      <section class="ep-service-subpage" aria-label="${escapeHtml(catMeta.label)}">
        <div class="ep-subpage-head">
          <div class="ep-subpage-head-left">
            <button type="button" class="ep-back-btn" id="servicesBackBtn">← Back</button>
            <h3>${escapeHtml(catMeta.label)}</h3>
          </div>
          <button type="button" class="ep-history-link" data-open-history="true">History</button>
        </div>
        <div class="ep-opay-card">
          ${
            isSubpageLoading
              ? `<p class="ep-order-empty">Loading ${escapeHtml(catMeta.label)}...</p>`
              : `<div class="ep-service-tiles-grid">${items.map((p) => renderServiceTile(p, isPaused)).join("")}</div>`
          }
        </div>
      </section>
    `;
  }

  function formatOrderDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
  }

  function formatStudentOrderStatus(order) {
    const paymentStatus = String(order.payment_status || "").toLowerCase();
    const fulfilmentStatus = String(order.fulfilment_status || "").toLowerCase();
    const walletRefundStatus = String(order.wallet_refund_status || "").toLowerCase();
    const isAirtimeOrder =
      order.pin_delivery_status === "not_applicable" ||
      (order.face_value_kobo !== null &&
        order.face_value_kobo !== undefined &&
        Number(order.face_value_kobo) > 0);

    if (paymentStatus === "refunded" || walletRefundStatus === "refunded") {
      return "Order failed — Refunded to Store Wallet.";
    }
    if (walletRefundStatus === "processing") {
      return "Order failed — Refund Processing to your Store Wallet.";
    }
    if (walletRefundStatus.startsWith("manual_review_")) {
      return "Order failed — Refund Under Review. Please contact support with your Order Reference.";
    }

    if (isAirtimeOrder) {
      if (paymentStatus === "paid" && fulfilmentStatus === "fulfilled") {
        return "Successful";
      }
      if (
        paymentStatus === "failed" ||
        (paymentStatus === "paid" && fulfilmentStatus === "vending_failed")
      ) {
        return "Failed";
      }
      if (paymentStatus === "paid" && fulfilmentStatus === "manual_review") {
        return "Under Review — Please check back shortly or contact support.";
      }
      return "Processing";
    }

    if (paymentStatus === "paid" && fulfilmentStatus === "fulfilled") {
      return 'PIN Ready — Tap "View PIN" to see your code';
    }
    if (paymentStatus === "paid" && fulfilmentStatus === "manual_review") {
      return "Under Review — Please check back shortly or contact support.";
    }
    if (
      paymentStatus === "paid" &&
      ["pending", "vending", "vending_pending"].includes(fulfilmentStatus)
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

  function classifyOrderKind(order) {
    const prod = order?.product_id ? activeProductsById.get(order.product_id) || null : null;
    if (prod?.category === "data_bundle") return { kind: "data_bundle", product: prod };
    if (prod?.category === "airtime") return { kind: "airtime", product: prod };
    if (
      order.pin_delivery_status === "not_applicable" ||
      (order.face_value_kobo !== null &&
        order.face_value_kobo !== undefined &&
        Number(order.face_value_kobo) > 0)
    ) {
      const snap = String(order.product_name_snapshot || "").trim().toLowerCase();
      return {
        kind: snap.includes("airtime") ? "airtime" : "data_bundle",
        product: prod,
      };
    }
    return { kind: "pin", product: prod };
  }

  function formatDataBundleOrderMeta(order, prod) {
    const netMap = { mtn: "MTN", airtel: "Airtel", glo: "Glo", etisalat: "9mobile" };
    const snap = String(order.product_name_snapshot || "");
    const snapLower = snap.toLowerCase();
    let network = prod?.data_network ? netMap[String(prod.data_network).toLowerCase()] || "" : "";
    if (!network) {
      if (snapLower.includes("mtn")) network = "MTN";
      else if (snapLower.includes("airtel")) network = "Airtel";
      else if (snapLower.includes("glo")) network = "Glo";
      else if (snapLower.includes("9mobile") || snapLower.includes("etisalat")) network = "9mobile";
    }
    const sizeMatch = snap.match(
      /(\d+(?:\.\d+)?\s*(?:MB|GB|TB)(?:\s*\+\s*\d+(?:\.\d+)?\s*(?:MB|GB|TB)(?:\s*Night)?)?)/i
    );
    const validityMatch = snap.match(/(\d+\s*(?:hrs?|hours?|days?|weeks?|months?|yr|year))/i);
    return {
      network,
      dataSize: prod?.data_size_label || (sizeMatch ? sizeMatch[1].replace(/\s+/g, " ").trim() : ""),
      validity: prod?.data_validity_label || (validityMatch ? validityMatch[1].replace(/\s+/g, " ").trim() : ""),
    };
  }

  function formatOrderDateHeading(iso) {
    if (!iso) return "Other";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const now = new Date();
    const todayKey = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const orderKey = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((todayKey - orderKey) / 86400000);
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    return d.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
  }

  function formatOrderTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", hour12: true });
  }

  function getOrderAmountPaidKobo(order) {
    return order.total_amount_charged_kobo !== null &&
      order.total_amount_charged_kobo !== undefined &&
      Number(order.total_amount_charged_kobo) > 0
      ? order.total_amount_charged_kobo
      : order.product_amount_kobo;
  }

  function getShortOrderStatus(order) {
    const paymentStatus = String(order.payment_status || "").toLowerCase();
    const fulfilmentStatus = String(order.fulfilment_status || "").toLowerCase();
    const walletRefundStatus = String(order.wallet_refund_status || "").toLowerCase();
    const { kind } = classifyOrderKind(order);

    if (paymentStatus === "refunded" || walletRefundStatus === "refunded") {
      return { label: "Refunded to Store Wallet", cls: "is-pending" };
    }
    if (walletRefundStatus === "processing") {
      return { label: "Refund Processing", cls: "is-pending" };
    }
    if (walletRefundStatus.startsWith("manual_review_")) {
      return { label: "Refund Under Review", cls: "is-failed" };
    }
    if (paymentStatus === "paid" && fulfilmentStatus === "fulfilled") {
      return { label: kind === "pin" ? "PIN Ready" : "Successful", cls: "is-success" };
    }
    if (
      paymentStatus === "failed" ||
      (paymentStatus === "paid" && fulfilmentStatus === "vending_failed")
    ) {
      return { label: "Failed", cls: "is-failed" };
    }
    if (paymentStatus === "paid" && fulfilmentStatus === "manual_review") {
      return { label: "Under Review", cls: "is-pending" };
    }
    return { label: "Processing", cls: "is-pending" };
  }

  function getOrderFilterCategory(order) {
    const { kind } = classifyOrderKind(order);
    if (kind === "airtime") return "airtime";
    if (kind === "data_bundle") return "data";
    return "exam_pins";
  }

  function getOrderDisplayTitle(order, matchedProd, kind) {
    if (kind === "data_bundle") {
      const meta = formatDataBundleOrderMeta(order, matchedProd);
      if (
        meta.network &&
        !String(order.product_name_snapshot || "").toLowerCase().includes(meta.network.toLowerCase())
      ) {
        return `${meta.network} — ${order.product_name_snapshot}`;
      }
    }
    return order.product_name_snapshot;
  }

  function renderWalletDepositsBody() {
    const combined = [
      ...studentWalletDeposits.map((d) => ({ kind: "bank_transfer", created_at: d.created_at, row: d })),
      ...studentPaystackWalletIntents.map((pi) => ({ kind: "paystack", created_at: pi.created_at, row: pi })),
    ].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    if (!combined.length) {
      return `
        <div class="ep-opay-card">
          <p class="ep-order-empty">No wallet deposits recorded yet. Tap Fund Wallet to fund via Bank Transfer or Paystack.</p>
        </div>
      `;
    }
    return `
      <div class="ep-opay-card ep-history-card">
        <div class="ep-history-list">
          ${combined
            .map((entry) => {
              if (entry.kind === "paystack") {
                const pi = entry.row;
                const st = String(pi.status || "").toLowerCase();
                const statusMeta =
                  st === "credited"
                    ? { label: "Credited", cls: "is-success" }
                    : st === "manual_review"
                      ? { label: "Under Review", cls: "is-pending" }
                      : st === "pending"
                        ? { label: "Pending", cls: "is-pending" }
                        : st === "abandoned"
                          ? { label: "Abandoned", cls: "is-failed" }
                          : { label: "Failed", cls: "is-failed" };
                const primaryText =
                  st === "credited" && pi.credited_amount_kobo !== null && pi.credited_amount_kobo !== undefined
                    ? `+${formatKoboToNaira(pi.credited_amount_kobo)} Credited (Paystack)`
                    : `Intended: ${formatKoboToNaira(pi.intended_amount_kobo)} (Paystack)`;
                const hasVerified = pi.verified_amount_kobo !== null && pi.verified_amount_kobo !== undefined;
                const verifiedLine = hasVerified
                  ? `Verified: ${formatKoboToNaira(pi.verified_amount_kobo)} · Fee: ${formatKoboToNaira(pi.paystack_fees_kobo ?? 0)}`
                  : "Awaiting Paystack verification";
                return `
                  <div class="ep-history-row ep-wallet-dep-row">
                    <div class="ep-history-row-left">
                      <strong>${escapeHtml(primaryText)}</strong>
                      <span>${escapeHtml(verifiedLine)}</span>
                      <span>${escapeHtml(formatOrderTime(pi.created_at))}${pi.reference ? ` · ${escapeHtml(pi.reference)}` : ""}</span>
                    </div>
                    <div class="ep-history-row-right">
                      <span class="ep-history-status ${statusMeta.cls}">${escapeHtml(statusMeta.label)}</span>
                      ${st === "pending" && pi.reference ? `<button type="button" class="ep-store-btn secondary ep-wallet-verify-btn" data-verify-paystack-wallet-ref="${escapeHtml(pi.reference)}">Verify</button>` : ""}
                      ${st === "manual_review" && pi.review_reason ? `<small class="ep-wallet-review-note">${escapeHtml(pi.review_reason)}</small>` : ""}
                    </div>
                  </div>
                `;
              }

              const d = entry.row;
              const st = String(d.status || "").toLowerCase();
              const statusMeta =
                st === "credited"
                  ? { label: "Credited", cls: "is-success" }
                  : st === "manual_review"
                    ? { label: "Under Review", cls: "is-pending" }
                    : st === "reversed"
                      ? { label: "Reversed", cls: "is-failed" }
                      : { label: "Failed", cls: "is-failed" };
              return `
                <div class="ep-history-row ep-wallet-dep-row">
                  <div class="ep-history-row-left">
                    <strong>+${escapeHtml(formatKoboToNaira(d.net_amount_kobo))} Net</strong>
                    <span>Gross: ${escapeHtml(formatKoboToNaira(d.gross_amount_kobo))} · Fee: ${escapeHtml(formatKoboToNaira(d.provider_fee_kobo))}</span>
                    <span>${escapeHtml(formatOrderTime(d.created_at))}${d.provider_reference ? ` · ${escapeHtml(d.provider_reference)}` : ""}</span>
                  </div>
                  <div class="ep-history-row-right">
                    <span class="ep-history-status ${statusMeta.cls}">${escapeHtml(statusMeta.label)}</span>
                    ${st === "manual_review" && d.review_reason ? `<small class="ep-wallet-review-note">${escapeHtml(d.review_reason)}</small>` : ""}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function renderHistoryPage() {
    const chips = [
      { id: "all", label: "All" },
      { id: "airtime", label: "Airtime" },
      { id: "data", label: "Data" },
      { id: "exam_pins", label: "Exam Pins" },
      ...(STORE_WALLET_ENABLED ? [{ id: "deposits", label: "Wallet Deposits" }] : []),
    ];

    const filtered =
      activeHistoryFilter === "all"
        ? studentOrders
        : studentOrders.filter((o) => getOrderFilterCategory(o) === activeHistoryFilter);

    let listBodyHtml = "";
    if (historyDataLoading) {
      listBodyHtml = `
        <div class="ep-opay-card">
          <p class="ep-order-empty">Loading history...</p>
        </div>
      `;
    } else if (STORE_WALLET_ENABLED && activeHistoryFilter === "deposits") {
      listBodyHtml = renderWalletDepositsBody();
    } else if (!studentOrders.length) {
      listBodyHtml = `
        <div class="ep-opay-card">
          <p class="ep-order-empty">You have not made any Exam Store, Airtime, or Data purchases yet.</p>
        </div>
      `;
    } else if (!filtered.length) {
      listBodyHtml = `
        <div class="ep-opay-card">
          <p class="ep-order-empty">No orders found for this filter.</p>
        </div>
      `;
    } else {
      const groups = [];
      const groupsByHeading = new Map();
      for (const o of filtered) {
        const heading = formatOrderDateHeading(o.created_at);
        let list = groupsByHeading.get(heading);
        if (!list) {
          list = [];
          groupsByHeading.set(heading, list);
          groups.push({ heading, orders: list });
        }
        list.push(o);
      }

      listBodyHtml = `
        ${groups
          .map(
            (g) => `
              <div class="ep-history-date-group">
                <div class="ep-history-date-label">${escapeHtml(g.heading)}</div>
                <div class="ep-opay-card ep-history-card">
                  <div class="ep-history-list">
                    ${g.orders
                      .map((o) => {
                        const { kind, product: matchedProd } = classifyOrderKind(o);
                        const titleText = getOrderDisplayTitle(o, matchedProd, kind);
                        const amountPaidKobo = getOrderAmountPaidKobo(o);
                        const shortStatus = getShortOrderStatus(o);
                        const extraDataAttr =
                          kind === "data_bundle"
                            ? `data-data-order-ref="${escapeHtml(o.order_reference)}"`
                            : kind === "airtime"
                              ? `data-airtime-order-ref="${escapeHtml(o.order_reference)}"`
                              : "";
                        return `
                          <button
                            type="button"
                            class="ep-history-row"
                            data-order-details="${escapeHtml(o.id)}"
                            ${extraDataAttr}
                          >
                            <div class="ep-history-row-left">
                              <strong>${escapeHtml(titleText)}</strong>
                              <span>${escapeHtml(formatOrderTime(o.created_at))}</span>
                            </div>
                            <div class="ep-history-row-right">
                              <strong>${escapeHtml(formatKoboToNaira(amountPaidKobo))}</strong>
                              <span class="ep-history-status ${shortStatus.cls}">${escapeHtml(shortStatus.label)}</span>
                            </div>
                          </button>
                        `;
                      })
                      .join("")}
                  </div>
                </div>
              </div>
            `
          )
          .join("")}
        <p class="ep-history-note">Showing your last 20 orders.</p>
      `;
    }

    return `
      <section class="ep-service-subpage" aria-label="Order History">
        <div class="ep-subpage-head">
          <div class="ep-subpage-head-left">
            <button type="button" class="ep-back-btn" id="historyBackBtn">← Back</button>
            <h3>History</h3>
          </div>
          <button type="button" class="ep-icon-refresh-btn" id="refreshStoreOrdersBtn" aria-label="Refresh orders" title="Refresh">↻</button>
        </div>
        <div class="ep-history-chips" role="tablist" aria-label="Filter order history">
          ${chips
            .map((c) => {
              const isActive = activeHistoryFilter === c.id;
              return `
                <button
                  type="button"
                  class="ep-history-chip ${isActive ? "is-active" : ""}"
                  data-history-filter="${escapeHtml(c.id)}"
                  aria-pressed="${isActive ? "true" : "false"}"
                >${escapeHtml(c.label)}</button>
              `;
            })
            .join("")}
        </div>
        ${listBodyHtml}
      </section>
    `;
  }

  function closeOrderDetailsModal() {
    const modal = document.getElementById("storeOrderDetailsModal");
    if (!modal) return;
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
  }

  function openOrderDetailsModal(orderId) {
    const order = studentOrders.find((o) => String(o.id) === String(orderId));
    if (!order || typeof document === "undefined" || !document.body || typeof document.createElement !== "function") {
      return;
    }

    let modal = document.getElementById("storeOrderDetailsModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "storeOrderDetailsModal";
      modal.className = "dashboard-modal-backdrop";
      modal.setAttribute("aria-hidden", "true");
      modal.innerHTML = `
        <div class="dashboard-modal" role="dialog" aria-modal="true" aria-labelledby="storeOrderDetailsTitle">
          <div class="dashboard-modal-head">
            <div>
              <h2 id="storeOrderDetailsTitle">Order Details</h2>
              <p id="storeOrderDetailsSub"></p>
            </div>
            <button type="button" id="storeOrderDetailsCloseBtn" aria-label="Close">×</button>
          </div>
          <div id="storeOrderDetailsBody"></div>
          <div class="ep-checkout-actions" style="margin-top:14px;">
            <button type="button" class="ep-store-btn secondary" id="storeOrderDetailsDoneBtn">Close</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.addEventListener("click", (event) => {
        if (event.target === modal) closeOrderDetailsModal();
      });
      document.getElementById("storeOrderDetailsCloseBtn")?.addEventListener("click", closeOrderDetailsModal);
      document.getElementById("storeOrderDetailsDoneBtn")?.addEventListener("click", closeOrderDetailsModal);
    }

    const { kind, product: matchedProd } = classifyOrderKind(order);
    const titleText = getOrderDisplayTitle(order, matchedProd, kind);
    const amountPaidKobo = getOrderAmountPaidKobo(order);
    const fullStatus = formatStudentOrderStatus(order);
    const shortStatus = getShortOrderStatus(order);
    const isPaid = order.payment_status === "paid";
    const isFulfilled = isPaid && order.fulfilment_status === "fulfilled";

    const subEl = document.getElementById("storeOrderDetailsSub");
    const bodyEl = document.getElementById("storeOrderDetailsBody");
    if (subEl) subEl.textContent = titleText;

    if (bodyEl) {
      const rows = [
        { label: "Status", valueHtml: `<span class="ep-history-status ${shortStatus.cls}">${escapeHtml(fullStatus)}</span>` },
        { label: "Amount Paid", value: formatKoboToNaira(amountPaidKobo) },
        { label: "Date & Time", value: formatOrderDate(order.created_at) },
        { label: "Order Reference", value: order.order_reference },
      ];

      if (kind === "airtime") {
        rows.push({ label: "Recipient Phone", value: order.recipient_phone || "—" });
        rows.push({ label: "Face Value", value: formatKoboToNaira(order.face_value_kobo || 0) });
        rows.push({ label: "Service Markup", value: formatKoboToNaira(order.markup_kobo || 0) });
      } else if (kind === "data_bundle") {
        const meta = formatDataBundleOrderMeta(order, matchedProd);
        if (meta.network) rows.push({ label: "Network", value: meta.network });
        if (meta.dataSize) rows.push({ label: "Data Size", value: meta.dataSize });
        if (meta.validity) rows.push({ label: "Validity", value: meta.validity });
        rows.push({ label: "Recipient Phone", value: order.recipient_phone || "—" });
        rows.push({ label: "Plan Price", value: formatKoboToNaira(order.product_amount_kobo) });
      } else if (order.recipient_phone) {
        rows.push({ label: "Recipient Phone", value: order.recipient_phone });
      }

      if (order.delivery_email) {
        rows.push({ label: "Delivery Email", value: order.delivery_email });
      }

      const viewPinHtml =
        kind === "pin" && isFulfilled
          ? `<button type="button" class="ep-store-btn" id="orderDetailsViewPinBtn" data-store-view-pin="${escapeHtml(order.id)}" style="width:100%;margin-top:12px;">View PIN</button>`
          : "";

      bodyEl.innerHTML = `
        <div class="ep-order-detail-list">
          ${rows
            .map(
              (r) => `
                <div class="ep-order-detail-row">
                  <span>${escapeHtml(r.label)}</span>
                  <strong>${r.valueHtml || escapeHtml(r.value)}</strong>
                </div>
              `
            )
            .join("")}
        </div>
        ${viewPinHtml}
      `;

      document.getElementById("orderDetailsViewPinBtn")?.addEventListener("click", () => {
        closeOrderDetailsModal();
        openPinModal(order.id);
      });
    }

    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
  }

  function renderServicesPanel(state) {
    const root = document.getElementById("servicesStoreRoot");
    if (!root) return;

    if (state.loading) {
      root.innerHTML = `
        <div class="ep-services-wrap">
          <div class="ep-services-hero">
            <div>
              <h2>Exam Services Store</h2>
            </div>
            <span class="ep-services-pill">🔒 Secure ePIN Delivery</span>
          </div>
          <div class="ep-wallet-card ep-skeleton-card" aria-hidden="true">
            <div class="ep-wallet-card-main">
              <div>
                <div class="ep-skeleton-line ep-skeleton-sm"></div>
                <div class="ep-skeleton-line ep-skeleton-lg"></div>
              </div>
              <div class="ep-wallet-card-actions">
                <div class="ep-skeleton-btn"></div>
                <div class="ep-skeleton-btn"></div>
              </div>
            </div>
          </div>
          <div class="ep-opay-card" aria-hidden="true">
            <div class="ep-service-categories">
              <div class="ep-skeleton-tile"></div>
              <div class="ep-skeleton-tile"></div>
              <div class="ep-skeleton-tile"></div>
              <div class="ep-skeleton-tile"></div>
            </div>
          </div>
        </div>
      `;
      return;
    }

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

    const annText = String(storeSettings?.announcement_text || "").trim();
    const hasAnnouncement = Boolean(storeSettings?.announcement_enabled && annText);

    let bannersHtml = "";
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

    const balKobo = STORE_WALLET_ENABLED ? Number(studentWallet?.balance_kobo || 0) : 0;
    const isFrozen = STORE_WALLET_ENABLED && studentWallet?.status === "frozen";
    const walletOpPaused = storeSettings?.wallet_paused !== false;
    const walletUnavailable = !STORE_WALLET_ENABLED || walletOpPaused;
    const walletPauseNote = STORE_WALLET_ENABLED && walletOpPaused && storeSettings?.wallet_pause_message
      ? String(storeSettings.wallet_pause_message)
      : "";
    const walletCardHtml = `
      <div class="ep-wallet-card" id="epStoreWalletCard">
        <div class="ep-wallet-card-main">
          <div>
            <span class="ep-wallet-label">ExamPilot Wallet Balance</span>
            <strong class="ep-wallet-balance">${escapeHtml(formatKoboToNaira(balKobo))}</strong>
            ${walletUnavailable ? `<span class="ep-wallet-paused-tag">Temporarily unavailable</span>` : ""}
            ${walletPauseNote ? `<span class="ep-wallet-pause-note">${escapeHtml(walletPauseNote)}</span>` : ""}
            ${isFrozen ? `<span class="ep-wallet-frozen-tag">Wallet Frozen — Contact support</span>` : ""}
            ${STORE_WALLET_ENABLED && walletLoadError ? `<span class="ep-wallet-error-tag">${escapeHtml(walletLoadError)}</span>` : ""}
          </div>
          <div class="ep-wallet-card-right">
            <div class="ep-wallet-card-actions">
              <button type="button" class="ep-store-btn" id="openFundWalletBtn" ${(walletUnavailable || isFrozen) ? "disabled" : ""}>Fund Wallet</button>
              <button type="button" class="ep-store-btn secondary" id="openWalletDepositsBtn" ${(walletUnavailable || isFrozen) ? "disabled" : ""}>Deposits</button>
            </div>
            <button type="button" class="ep-history-link ep-wallet-history-link" data-open-history="true">History</button>
          </div>
        </div>
      </div>
    `;

    const heroHtml = hasAnnouncement
      ? `
        <div class="ep-services-hero is-announcement-mode">
          <span class="ep-hero-ann-icon" aria-hidden="true">📢</span>
          <div class="ep-hero-marquee-viewport" id="epHeroMarqueeViewport">
            <div class="ep-hero-marquee-track" id="epHeroMarqueeTrack">
              <span class="ep-hero-marquee-text" id="epHeroMarqueeText">${escapeHtml(annText)}</span>
              <span class="ep-hero-marquee-text ep-hero-marquee-dup" aria-hidden="true">${escapeHtml(annText)}</span>
            </div>
          </div>
        </div>
      `
      : `
        <div class="ep-services-hero">
          <div>
            <h2>Exam Services Store</h2>
          </div>
          <span class="ep-services-pill">🔒 Secure ePIN Delivery</span>
        </div>
      `;

    root.innerHTML = `
      <div class="ep-services-wrap${activeServiceCategory === "history" ? " is-history-view" : ""}">
        ${heroHtml}

        ${walletCardHtml}
        ${bannersHtml}

        <div id="storeCheckoutStatusBanner" class="ep-store-banner is-info" ${checkoutStatusState ? "" : "hidden"}>
          ${
            checkoutStatusState
              ? `<span>${checkoutStatusState.tone === "error" ? "⚠️" : checkoutStatusState.tone === "success" ? "✅" : "ℹ️"}</span><div>${escapeHtml(checkoutStatusState.message)}</div>`
              : ""
          }
        </div>

        ${
          activeServiceCategory === "history"
            ? renderHistoryPage()
            : activeServiceCategory
              ? renderServiceSubpage(activeServiceCategory, products, isPaused)
              : renderServiceCategoryGrid(products)
        }
      </div>
    `;

    if (hasAnnouncement) {
      const updateHeroMarqueeState = () => {
        const marqueeVp = document.getElementById("epHeroMarqueeViewport");
        const marqueeTxt = document.getElementById("epHeroMarqueeText");
        if (!marqueeVp || !marqueeTxt) return;
        marqueeVp.classList.remove("is-scrolling");
        if (marqueeTxt.scrollWidth > marqueeVp.clientWidth + 2) {
          marqueeVp.classList.add("is-scrolling");
        }
      };
      updateHeroMarqueeState();
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(updateHeroMarqueeState);
      }
      if (!window.__epHeroMarqueeResizeBound) {
        window.__epHeroMarqueeResizeBound = true;
        window.addEventListener("resize", updateHeroMarqueeState);
      }
    }

    document.getElementById("refreshStoreOrdersBtn")?.addEventListener("click", loadExamStoreData);
    document.getElementById("openFundWalletBtn")?.addEventListener("click", openFundWalletModal);
    document.getElementById("openWalletDepositsBtn")?.addEventListener("click", openFundWalletModal);
    document.getElementById("servicesBackBtn")?.addEventListener("click", () => setActiveServiceCategory(null));
    document.getElementById("historyBackBtn")?.addEventListener("click", () => setActiveServiceCategory(historyReturnCategory));

    root.querySelectorAll("[data-open-history]").forEach((btn) => {
      btn.addEventListener("click", () => setActiveServiceCategory("history"));
    });

    root.querySelectorAll("[data-history-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeHistoryFilter = btn.getAttribute("data-history-filter") || "all";
        renderServicesPanel({});
      });
    });

    root.querySelectorAll("[data-order-details]").forEach((btn) => {
      btn.addEventListener("click", () => openOrderDetailsModal(btn.getAttribute("data-order-details")));
    });

    root.querySelectorAll("[data-verify-paystack-wallet-ref]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ref = btn.getAttribute("data-verify-paystack-wallet-ref");
        if (!ref || btn.disabled) return;
        const client = getClient();
        if (!client) return;
        btn.disabled = true;
        btn.textContent = "Verifying...";
        try {
          const { data, error } = await client.functions.invoke("store-wallet-paystack-verify", {
            body: { reference: ref },
          });
          if (error || !data?.success) {
            const msg = await extractFunctionErrorMessage(error, data, "Verification did not complete.");
            showStoreToast(msg);
          } else if (data.credited) {
            showStoreToast(`Wallet credited! Balance: ${formatKoboToNaira(data.balance_kobo)}.`);
          } else if (data.status === "manual_review") {
            showStoreToast(`Payment placed under review (${data.review_reason || "manual_review"}).`);
          } else if (data.pending) {
            showStoreToast("Payment verification is still pending.");
          }
          await loadExamStoreData();
        } catch (err) {
          showStoreToast(err?.message || "Could not verify deposit right now.");
        } finally {
          if (btn.isConnected) {
            btn.disabled = false;
            btn.textContent = "Verify";
          }
        }
      });
    });

    root.querySelectorAll("[data-service-category]").forEach((btn) => {
      btn.addEventListener("click", () => setActiveServiceCategory(btn.getAttribute("data-service-category")));
    });

    root.querySelectorAll("[data-store-view-pin]").forEach((btn) => {
      btn.addEventListener("click", () => openPinModal(btn.getAttribute("data-store-view-pin")));
    });

    root.querySelectorAll("[data-store-buy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) {
          showStoreToast(
            isPaused
              ? "Store is paused. Please check back shortly."
              : "This service is temporarily unavailable."
          );
          return;
        }
        if (STORE_CHECKOUT_ENABLED) {
          startStoreOrderCheckout(btn.getAttribute("data-store-buy"));
        }
      });
    });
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
      const serialHtml = data.serial_number
        ? `<div><small>${escapeHtml(serialLabel)}</small><div><strong>${escapeHtml(data.serial_number)}</strong></div></div>`
        : isWaecProduct
          ? `<div><small>Serial Number</small><div><strong>Unavailable (VTUGATE sandbox)</strong></div></div>`
          : "";

      body.innerHTML = `
        <div class="ep-pin-box">
          <div><small>Product</small><div><strong>${escapeHtml(data.product_name)}</strong></div></div>
          <div><small>Order Reference (keep for support)</small><div>${escapeHtml(data.order_reference)}</div></div>
          <div><small>Your PIN</small><div class="ep-pin-value" id="storeDecryptedPin">${escapeHtml(data.pin)}</div></div>
          ${serialHtml}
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

  const NIGERIAN_MOBILE_PREFIXES_BY_NETWORK = {
    mtn: ["0803", "0806", "0810", "0813", "0814", "0816", "0703", "0704", "0706", "0903", "0906", "0913", "0916"],
    airtel: ["0802", "0808", "0812", "0701", "0708", "0901", "0902", "0904", "0907", "0912"],
    glo: ["0805", "0807", "0811", "0705", "0815", "0905", "0915"],
    "9mobile": ["0809", "0817", "0818", "0908", "0909"],
  };
  const CHECKOUT_TEST_PHONE_NUMBERS = ["08011111111", "201000000000", "300000000000", "400000000000", "500000000000"];

  function isValidNigerianPhone(raw) {
    const cleaned = String(raw || "").trim().replace(/[\s\-()]/g, "");
    if (!cleaned) return false;
    return (
      /^0[789][01]\d{8}$/.test(cleaned) ||
      /^(?:\+?234)[789][01]\d{8}$/.test(cleaned) ||
      CHECKOUT_TEST_PHONE_NUMBERS.includes(cleaned)
    );
  }

  function normalizeNigerianPhoneNumber(rawPhone) {
    const cleaned = String(rawPhone || "").trim().replace(/[\s\-()]/g, "");
    if (CHECKOUT_TEST_PHONE_NUMBERS.includes(cleaned)) return "";
    if (/^0\d{10}$/.test(cleaned)) return cleaned;
    const internationalMatch = /^\+?234(\d{10})$/.exec(cleaned);
    return internationalMatch ? `0${internationalMatch[1]}` : "";
  }

  function getNigerianNetworkFromPhone(rawPhone) {
    const normalized = normalizeNigerianPhoneNumber(rawPhone);
    if (!normalized) return "unknown";
    const prefix = normalized.slice(0, 4);
    return Object.entries(NIGERIAN_MOBILE_PREFIXES_BY_NETWORK).find(([, prefixes]) => prefixes.includes(prefix))?.[0] || "unknown";
  }

  function formatNigerianPhoneForConfirmation(rawPhone) {
    const cleaned = String(rawPhone || "").trim().replace(/[\s\-()]/g, "");
    const normalized = normalizeNigerianPhoneNumber(cleaned);
    const localNumber = normalized || (/^\d{11}$/.test(cleaned) ? cleaned : "");
    if (!localNumber) return String(rawPhone || "").trim();
    return `${localNumber.slice(0, 4)} ${localNumber.slice(4, 7)} ${localNumber.slice(7)}`;
  }

  function getCheckoutProductNetwork(product) {
    const slug = String(product.slug || "").toLowerCase();
    const network = String(
      product.category === "airtime"
        ? slug.replace(/^airtime-/, "")
        : product.data_network || slug.replace(/^data-bundle-/, "")
    ).toLowerCase();
    const canonicalNetwork = network === "etisalat" ? "9mobile" : network;
    return Object.prototype.hasOwnProperty.call(NIGERIAN_MOBILE_PREFIXES_BY_NETWORK, canonicalNetwork)
      ? canonicalNetwork
      : "unknown";
  }

  function getCheckoutNetworkLabel(network) {
    if (network === "mtn") return "MTN";
    if (network === "airtel") return "Airtel";
    if (network === "glo") return "Glo";
    return network === "9mobile" ? "9mobile" : "unknown";
  }

  function isWalletOperational() {
    return STORE_WALLET_ENABLED === true && storeSettings?.wallet_paused === false;
  }

  async function openFundWalletModal() {
    if (!isWalletOperational()) {
      setCheckoutStatus(
        storeSettings?.wallet_pause_message || "ExamPilot Wallet is temporarily unavailable.",
        "info"
      );
      return;
    }
    const client = getClient();
    if (!client) {
      setCheckoutStatus("Unable to connect to ExamPilot right now.", "error");
      return;
    }

    let modal = document.getElementById("storeFundWalletModal");
    if (!modal && typeof document !== "undefined" && document.body) {
      modal = document.createElement("div");
      modal.id = "storeFundWalletModal";
      modal.className = "dashboard-modal-backdrop ep-checkout-modal-backdrop";
      modal.setAttribute("aria-hidden", "true");
      modal.innerHTML = `
        <div class="dashboard-modal ep-checkout-modal" role="dialog" aria-modal="true" aria-labelledby="storeFundWalletTitle">
          <div class="dashboard-modal-head">
            <div>
              <h2 id="storeFundWalletTitle">Fund ExamPilot Wallet</h2>
              <p>Choose Bank Transfer or Paystack to fund your wallet</p>
            </div>
            <button type="button" id="storeFundWalletCloseBtn" aria-label="Close">×</button>
          </div>
          <div id="storeFundWalletBody" class="ep-fund-wallet-body"></div>
        </div>
      `;
      document.body.appendChild(modal);
    }
    if (!modal) return;

    const bodyEl = document.getElementById("storeFundWalletBody");
    const closeBtn = document.getElementById("storeFundWalletCloseBtn");
    const hideModal = () => {
      modal.classList.remove("show");
      modal.setAttribute("aria-hidden", "true");
    };
    if (closeBtn) closeBtn.onclick = hideModal;
    modal.onclick = (e) => {
      if (e.target === modal) hideModal();
    };

    let activeFundTab = "bank_transfer";

    const renderFundBody = (statusMsg = "", isErr = false) => {
      if (!bodyEl) return;
      const msgHtml = statusMsg
        ? `<div class="ep-store-banner ${isErr ? "is-paused" : "is-info"}" style="margin-bottom:10px;"><span>${isErr ? "⚠️" : "ℹ️"}</span><div>${escapeHtml(statusMsg)}</div></div>`
        : "";
      const tabsHtml = `
        <div class="ep-fund-tabs" role="tablist" aria-label="Wallet funding method">
          <button type="button" class="ep-fund-tab ${activeFundTab === "bank_transfer" ? "is-active" : ""}" data-fund-tab="bank_transfer" aria-selected="${activeFundTab === "bank_transfer" ? "true" : "false"}">Bank Transfer</button>
          <button type="button" class="ep-fund-tab ${activeFundTab === "paystack" ? "is-active" : ""}" data-fund-tab="paystack" aria-selected="${activeFundTab === "paystack" ? "true" : "false"}">Pay with Paystack</button>
        </div>
      `;
      const wireTabEvents = () => {
        bodyEl.querySelectorAll("[data-fund-tab]").forEach((tabBtn) => {
          tabBtn.addEventListener("click", () => {
            if (walletPaystackInFlight) return;
            const nextTab = tabBtn.getAttribute("data-fund-tab");
            if (nextTab === "bank_transfer" || nextTab === "paystack") {
              activeFundTab = nextTab;
              renderFundBody();
            }
          });
        });
      };

      if (activeFundTab === "paystack") {
        const currentBalKobo = Number(studentWallet?.balance_kobo ?? 0);
        const remainingCapKobo = Math.max(0, 5000000 - currentBalKobo);
        bodyEl.innerHTML = `
          ${tabsHtml}
          ${msgHtml}
          <div class="ep-checkout-field">
            <label for="epPaystackFundAmountNaira">Amount to Fund (₦100 – ₦20,000)</label>
            <input type="number" id="epPaystackFundAmountNaira" min="100" max="20000" step="1" inputmode="numeric" placeholder="Enter amount in Naira (e.g. 1000)" />
            <div class="ep-fund-quick-amounts">
              ${[500, 1000, 2000, 5000]
                .map((amt) => `<button type="button" class="ep-fund-quick-chip" data-quick-fund-naira="${amt}">₦${amt.toLocaleString()}</button>`)
                .join("")}
            </div>
          </div>
          <div class="ep-wallet-rules-box">
            <strong>Paystack Deposit Rules</strong>
            <ul>
              <li>Minimum deposit: ₦100 · Maximum single deposit: ₦20,000</li>
              <li>Maximum wallet balance: ₦50,000 (Remaining capacity: ${escapeHtml(formatKoboToNaira(remainingCapKobo))})</li>
              <li>Paystack transaction fees are borne by the student. Wallet credit is confirmed only after server verification.</li>
            </ul>
          </div>
          <div class="ep-checkout-actions" style="margin-top:12px;">
            <button type="button" class="ep-store-btn secondary" id="epCancelPaystackFundBtn">Cancel</button>
            <button type="button" class="ep-store-btn" id="epPaystackFundSubmitBtn"${walletPaystackInFlight ? " disabled" : ""}>${walletPaystackInFlight ? "Processing..." : "Pay with Paystack"}</button>
          </div>
        `;
        wireTabEvents();
        document.getElementById("epCancelPaystackFundBtn")?.addEventListener("click", hideModal);
        bodyEl.querySelectorAll("[data-quick-fund-naira]").forEach((chip) => {
          chip.addEventListener("click", () => {
            const input = document.getElementById("epPaystackFundAmountNaira");
            if (input) input.value = chip.getAttribute("data-quick-fund-naira") || "";
          });
        });
        document.getElementById("epPaystackFundSubmitBtn")?.addEventListener("click", async () => {
          if (walletPaystackInFlight) return;
          if (!isWalletOperational()) {
            renderFundBody(storeSettings?.wallet_pause_message || "ExamPilot Wallet is temporarily unavailable.", true);
            return;
          }
          const rawVal = String(document.getElementById("epPaystackFundAmountNaira")?.value || "").trim();
          const amountNaira = Number(rawVal);
          if (!/^\d+$/.test(rawVal) || !Number.isInteger(amountNaira) || amountNaira < 100 || amountNaira > 20000) {
            renderFundBody("Please enter a whole Naira amount between ₦100 and ₦20,000.", true);
            return;
          }
          if (studentWallet?.status === "frozen") {
            renderFundBody("Your wallet is currently frozen. Please contact support.", true);
            return;
          }
          if (currentBalKobo + amountNaira * 100 > 5000000) {
            renderFundBody("This deposit would exceed the ₦50,000 maximum wallet balance.", true);
            return;
          }

          const submitBtn = document.getElementById("epPaystackFundSubmitBtn");
          walletPaystackInFlight = true;
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Initializing...";
          }

          try {
            const { data: initData, error: initErr } = await client.functions.invoke("store-wallet-paystack-init", {
              body: { amount_naira: amountNaira },
            });
            if (initErr || !initData?.success || !initData?.reference || !initData?.paystack_public_key) {
              const errMsg = await extractFunctionErrorMessage(initErr, initData, "Could not initialize Paystack wallet funding.");
              walletPaystackInFlight = false;
              renderFundBody(errMsg, true);
              return;
            }

            const PaystackCtor = await loadPaystackPopup();
            const paystack = new PaystackCtor();
            let verifyStarted = false;

            paystack.newTransaction({
              key: initData.paystack_public_key,
              email: initData.email || studentAuthEmail,
              amount: Number(initData.amount_kobo),
              currency: initData.currency || "NGN",
              reference: initData.reference,
              metadata: initData.metadata || {
                flow: "exam_store_wallet_topup",
                intent_id: initData.intent_id,
                reference: initData.reference,
              },
              onSuccess: async (transaction) => {
                if (verifyStarted) return;
                verifyStarted = true;
                const verifiedRef = String(transaction?.reference || initData.reference || "").trim();
                renderFundBody("Payment received. Verifying with ExamPilot before crediting...", false);
                try {
                  const { data: verifyData, error: verifyErr } = await client.functions.invoke("store-wallet-paystack-verify", {
                    body: { reference: verifiedRef },
                  });
                  await loadExamStoreData();
                  if (verifyErr || !verifyData?.success) {
                    const errMsg = await extractFunctionErrorMessage(
                      verifyErr,
                      verifyData,
                      "Verification is still pending. Check Wallet Deposits in History to verify."
                    );
                    renderFundBody(errMsg, true);
                    return;
                  }
                  if (verifyData.credited) {
                    const creditedStr = formatKoboToNaira(verifyData.credited_amount_kobo ?? initData.amount_kobo);
                    const balStr = formatKoboToNaira(verifyData.balance_kobo ?? studentWallet?.balance_kobo ?? 0);
                    renderFundBody(`Wallet credited with ${creditedStr}. New balance: ${balStr}.`, false);
                  } else if (verifyData.status === "manual_review") {
                    renderFundBody(
                      `Payment received and placed under review (${verifyData.review_reason || "manual_review"}). Your wallet was not credited yet.`,
                      false
                    );
                  } else if (verifyData.pending) {
                    renderFundBody("Payment verification is still pending. Check Wallet Deposits in History shortly.", false);
                  } else {
                    renderFundBody("Payment verification did not credit the wallet.", true);
                  }
                } catch (vErr) {
                  renderFundBody(vErr?.message || "Could not verify payment right now. Check History to retry.", true);
                } finally {
                  walletPaystackInFlight = false;
                }
              },
              onCancel: async () => {
                walletPaystackInFlight = false;
                await loadExamStoreData();
                renderFundBody("Paystack payment window was closed before completion.", false);
              },
            });
          } catch (err) {
            walletPaystackInFlight = false;
            renderFundBody(err?.message || "Could not open Paystack checkout right now.", true);
          }
        });
        return;
      }

      const rulesHtml = `
        <div class="ep-wallet-rules-box">
          <strong>Deposit Rules &amp; Fees</strong>
          <ul>
            <li>Minimum deposit: ₦100 · Maximum single deposit: ₦20,000</li>
            <li>Maximum wallet balance: ₦50,000</li>
            <li>Provider fee: ₦50 flat (&lt; ₦5,000) or 1% (&ge; ₦5,000) — only net amount is credited</li>
          </ul>
        </div>
      `;

      if (studentVirtualAccount) {
        bodyEl.innerHTML = `
          ${tabsHtml}
          ${msgHtml}
          <div class="ep-va-details-card">
            <div class="ep-va-row"><span>Bank Name</span><strong>${escapeHtml(studentVirtualAccount.bank_name)}</strong></div>
            <div class="ep-va-row">
              <span>Account Number</span>
              <div class="ep-va-acct-copy">
                <strong id="epVaAccountNumber">${escapeHtml(studentVirtualAccount.account_number)}</strong>
                <button type="button" class="ep-store-btn secondary" id="epCopyVaBtn">Copy</button>
              </div>
            </div>
            <div class="ep-va-row"><span>Account Name</span><strong>${escapeHtml(studentVirtualAccount.account_name)}</strong></div>
          </div>
          ${rulesHtml}
          <div class="ep-checkout-actions" style="margin-top:12px;">
            <button type="button" class="ep-store-btn secondary" id="epReconcileWalletBtn">I've Transferred — Refresh</button>
            <button type="button" class="ep-store-btn" id="epFundDoneBtn">Done</button>
          </div>
        `;
        document.getElementById("epFundDoneBtn")?.addEventListener("click", hideModal);
        document.getElementById("epCopyVaBtn")?.addEventListener("click", async () => {
          try {
            await navigator.clipboard?.writeText(String(studentVirtualAccount.account_number || ""));
            showStoreToast("Account number copied.");
          } catch (_) {
            showStoreToast("Copy account number manually.");
          }
        });
        document.getElementById("epReconcileWalletBtn")?.addEventListener("click", async () => {
          const btn = document.getElementById("epReconcileWalletBtn");
          if (btn) { btn.disabled = true; btn.textContent = "Checking..."; }
          try {
            const { data, error } = await client.functions.invoke("store-wallet-reconcile", { body: {} });
            if (error || !data?.success) {
              const errMsg = await extractFunctionErrorMessage(error, data, "Could not refresh deposits.");
              renderFundBody(errMsg, true);
              return;
            }
            await loadExamStoreData();
            const summary =
              data.credited_count > 0
                ? `Credited ${data.credited_count} new deposit(s). Balance: ${formatKoboToNaira(data.balance_kobo)}.`
                : data.manual_review_count > 0
                  ? `${data.manual_review_count} deposit(s) require manual review.`
                  : "No new deposits found yet. If you just transferred, wait a moment and try again.";
            renderFundBody(summary, false);
          } catch (err) {
            renderFundBody(err?.message || "Could not refresh deposits. Please try again.", true);
          } finally {
            const rBtn = document.getElementById("epReconcileWalletBtn");
            if (rBtn) { rBtn.disabled = false; rBtn.textContent = "I've Transferred — Refresh"; }
          }
        });
        wireTabEvents();
        return;
      }

      bodyEl.innerHTML = `
        ${tabsHtml}
        ${msgHtml}
        <p class="ep-checkout-help" style="margin-bottom:10px;">
          Generate your permanent bank account number for wallet top-ups. Banks require your BVN or NIN once to open the account (never stored by ExamPilot).
        </p>
        <div class="ep-checkout-field" id="epKycFieldWrap">
          <label for="epFundKycType">Verification Type</label>
          <select id="epFundKycType">
            <option value="">Select BVN or NIN</option>
            <option value="bvn">BVN (11 digits)</option>
            <option value="nin">NIN (11 digits)</option>
          </select>
          <input type="text" id="epFundKycValue" inputmode="numeric" maxlength="11" placeholder="Enter your 11-digit BVN or NIN" style="margin-top:6px;" />
        </div>
        ${rulesHtml}
        <div class="ep-checkout-actions" style="margin-top:12px;">
          <button type="button" class="ep-store-btn secondary" id="epCancelCreateVaBtn">Cancel</button>
          <button type="button" class="ep-store-btn" id="epCreateVaBtn" disabled>Generate Account Number</button>
        </div>
      `;
      document.getElementById("epCancelCreateVaBtn")?.addEventListener("click", hideModal);
      wireTabEvents();
      const kycTypeEl = document.getElementById("epFundKycType");
      const kycValueEl = document.getElementById("epFundKycValue");
      const createVaBtn = document.getElementById("epCreateVaBtn");
      let vaCreateInFlight = false;
      const syncCreateVaBtnState = () => {
        if (!createVaBtn) return;
        const selectedType = String(kycTypeEl?.value || "").trim();
        const digitsOnly = String(kycValueEl?.value || "").replace(/\D/g, "").slice(0, 11);
        if (kycValueEl && kycValueEl.value !== digitsOnly) {
          kycValueEl.value = digitsOnly;
        }
        const valid = (selectedType === "bvn" || selectedType === "nin") && /^\d{11}$/.test(digitsOnly);
        createVaBtn.disabled = vaCreateInFlight || !valid;
      };
      kycTypeEl?.addEventListener("change", syncCreateVaBtnState);
      kycValueEl?.addEventListener("input", syncCreateVaBtnState);
      syncCreateVaBtnState();
      createVaBtn?.addEventListener("click", async () => {
        if (vaCreateInFlight) return;
        const kycType = String(kycTypeEl?.value || "").trim();
        const kycVal = String(kycValueEl?.value || "").replace(/\D/g, "").slice(0, 11);
        if (kycValueEl && kycValueEl.value !== kycVal) {
          kycValueEl.value = kycVal;
        }
        if ((kycType !== "bvn" && kycType !== "nin") || !/^\d{11}$/.test(kycVal)) {
          renderFundBody("Please select BVN or NIN and enter a valid 11-digit number.", true);
          return;
        }
        const reqBody = kycType === "bvn" ? { bvn: kycVal } : { nin: kycVal };
        vaCreateInFlight = true;
        createVaBtn.disabled = true;
        createVaBtn.textContent = "Generating...";
        try {
          const { data, error } = await client.functions.invoke("store-wallet-virtual-account", { body: reqBody });
          if (error || !data?.success || !data?.virtual_account) {
            const errMsg = await extractFunctionErrorMessage(error, data, "Could not generate virtual account.");
            vaCreateInFlight = false;
            renderFundBody(errMsg, true);
            return;
          }
          studentVirtualAccount = data.virtual_account;
          vaCreateInFlight = false;
          await loadExamStoreData();
          renderFundBody("Your permanent virtual account is ready.", false);
        } catch (err) {
          vaCreateInFlight = false;
          renderFundBody(err?.message || "Could not generate virtual account.", true);
        }
      });
    };

    renderFundBody();
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
  }

  function promptCheckoutDetailsInModal(product, defaultEmail, onContinue, onBusyChange) {
    const isAirtime = product.category === "airtime";
    const isDataBundle = product.category === "data_bundle_network";
    return new Promise((resolve) => {
      if (
        typeof document === "undefined" ||
        !document.body ||
        typeof document.createElement !== "function"
      ) {
        if (isAirtime || isDataBundle) {
          setCheckoutStatus("A browser window is required to confirm the recipient number before checkout.", "error");
          resolve({ cancelled: true });
          return;
        }
        const details = {
          cancelled: false,
          deliveryEmail: String(defaultEmail || "").trim().toLowerCase(),
          jambProfileCode: "",
          customerPhone: "",
          airtimeAmountNaira: null,
          dataPlanSlug: isDataBundle ? product.plans?.[0]?.slug || "" : "",
        };
        const fallbackControls = {
          paymentOpened() {
            resolve({ cancelled: false });
          },
          retry(message) {
            checkoutInFlight = false;
            if (typeof onBusyChange === "function") onBusyChange(false);
            setCheckoutStatus(message, "error");
            resolve({ cancelled: true });
          },
          finish() {
            checkoutInFlight = false;
            if (typeof onBusyChange === "function") onBusyChange(false);
            resolve({ cancelled: false });
          },
        };
        checkoutInFlight = true;
        if (typeof onBusyChange === "function") onBusyChange(true);
        Promise.resolve()
          .then(() => onContinue(details, fallbackControls))
          .catch((error) => {
            fallbackControls.retry(error?.message || "Could not start order checkout.");
          });
        return;
      }

      let modal = document.getElementById("storeCheckoutModal");
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "storeCheckoutModal";
        modal.className = "dashboard-modal-backdrop ep-checkout-modal-backdrop";
        modal.setAttribute("aria-hidden", "true");
        modal.innerHTML = `
          <div class="dashboard-modal ep-checkout-modal" role="dialog" aria-modal="true" aria-labelledby="storeCheckoutModalTitle">
            <div class="dashboard-modal-head">
              <div>
                <h2 id="storeCheckoutModalTitle">Confirm Order Details</h2>
                <p id="storeCheckoutModalSub"></p>
              </div>
              <button type="button" id="storeCheckoutCloseBtn" aria-label="Close">×</button>
            </div>
            <form id="storeCheckoutForm" novalidate>
              <div id="storeCheckoutDetailsView" class="ep-checkout-details">
              <div class="ep-checkout-field">
                <label for="storeCheckoutEmail" id="storeCheckoutEmailLabel">Email Address (PIN delivery)</label>
                <input type="email" id="storeCheckoutEmail" required autocomplete="email" placeholder="you@example.com" />
                <span class="ep-checkout-help" id="storeCheckoutEmailHelp">Your PIN/ePIN and order details will be sent to this email address.</span>
              </div>
              <div class="ep-checkout-field" id="storeCheckoutProfileWrap" hidden>
                <label for="storeCheckoutProfileCode">10-Digit JAMB Profile Code</label>
                <input type="text" id="storeCheckoutProfileCode" inputmode="numeric" maxlength="10" placeholder="e.g. 0123456789" />
              </div>
              <div class="ep-checkout-field" id="storeCheckoutPlanWrap" hidden>
                <label for="storeCheckoutPlanSelect">Select Data Plan</label>
                <div class="ep-data-type-tabs" id="storeDataTypeTabs" role="tablist" aria-label="Data plan category" hidden></div>
                <select id="storeCheckoutPlanSelect"></select>
                <div class="ep-checkout-breakdown" id="storeCheckoutDataSummary">
                  <div class="ep-checkout-breakdown-row"><span>Network / Category</span><strong id="storeDataPlanCategory">—</strong></div>
                  <div class="ep-checkout-breakdown-row"><span>Bundle / Validity</span><strong id="storeDataPlanMeta">—</strong></div>
                  <div class="ep-checkout-breakdown-row is-total"><span>Total to Pay</span><strong id="storeDataPlanTotal">—</strong></div>
                </div>
              </div>
              <div class="ep-checkout-field" id="storeCheckoutPhoneWrap" hidden>
                <label for="storeCheckoutPhone">Recipient Phone Number</label>
                <input type="tel" id="storeCheckoutPhone" inputmode="tel" maxlength="16" placeholder="e.g. 08031234567" />
              </div>
              <div class="ep-checkout-field" id="storeCheckoutAmountWrap" hidden>
                <label for="storeCheckoutAirtimeAmount" id="storeCheckoutAmountLabel">Airtime Amount (₦)</label>
                <input type="number" id="storeCheckoutAirtimeAmount" inputmode="numeric" min="5" step="1" placeholder="e.g. 500" />
                <div class="ep-checkout-breakdown" id="storeCheckoutBreakdown" hidden>
                  <div class="ep-checkout-breakdown-row"><span>Face Value</span><strong id="storeBreakdownFace">—</strong></div>
                  <div class="ep-checkout-breakdown-row"><span>Service Markup</span><strong id="storeBreakdownMarkup">—</strong></div>
                  <div class="ep-checkout-breakdown-row is-total"><span>Total to Pay</span><strong id="storeBreakdownTotal">—</strong></div>
                </div>
                <span class="ep-checkout-help" id="storeCheckoutAmountHelp">Enter a whole Naira amount. Server verifies final pricing before payment.</span>
              </div>
              <div class="ep-checkout-field" id="storeCheckoutPayMethodWrap" hidden>
                <label>Payment Method</label>
                <div class="ep-pay-method-group">
                  <label class="ep-pay-method-opt">
                    <input type="radio" name="storePayMethod" value="wallet" id="storePayMethodWallet" />
                    <span>ExamPilot Wallet (<strong id="storeCheckoutWalletBal">₦0</strong>)</span>
                  </label>
                  <label class="ep-pay-method-opt">
                    <input type="radio" name="storePayMethod" value="paystack" id="storePayMethodPaystack" checked />
                    <span>Paystack (Card / Bank / USSD)</span>
                  </label>
                </div>
                <span class="ep-checkout-help" id="storeCheckoutWalletNote" hidden></span>
              </div>
              <div id="storeCheckoutModalError" class="ep-checkout-error" hidden></div>
              <div class="ep-checkout-actions">
                <button type="button" class="ep-store-btn secondary" id="storeCheckoutCancelBtn">Cancel</button>
                <button type="submit" class="ep-store-btn" id="storeCheckoutSubmitBtn">Continue to Payment</button>
              </div>
              </div>
              <div id="storeCheckoutConfirmView" class="ep-checkout-confirm" role="group" aria-labelledby="storeCheckoutConfirmMessage" tabindex="-1" hidden>
                <div id="storeCheckoutNetworkWarning" class="ep-checkout-network-warning" role="status" aria-live="polite" hidden></div>
                <p id="storeCheckoutConfirmMessage" class="ep-checkout-confirm-message"></p>
                <div class="ep-checkout-actions">
                  <button type="button" class="ep-store-btn secondary" id="storeCheckoutConfirmEditBtn">Edit</button>
                  <button type="button" class="ep-store-btn" id="storeCheckoutConfirmContinueBtn">Yes, continue</button>
                </div>
              </div>
            </form>
          </div>
        `;
        document.body.appendChild(modal);
      }

      const subEl = document.getElementById("storeCheckoutModalSub");
      const emailLabel = document.getElementById("storeCheckoutEmailLabel");
      const emailHelp = document.getElementById("storeCheckoutEmailHelp");
      const emailInput = document.getElementById("storeCheckoutEmail");
      const profileWrap = document.getElementById("storeCheckoutProfileWrap");
      const profileInput = document.getElementById("storeCheckoutProfileCode");
      const planWrap = document.getElementById("storeCheckoutPlanWrap");
      const dataTypeTabs = document.getElementById("storeDataTypeTabs");
      const planSelect = document.getElementById("storeCheckoutPlanSelect");
      const dataCategoryEl = document.getElementById("storeDataPlanCategory");
      const dataMetaEl = document.getElementById("storeDataPlanMeta");
      const dataTotalEl = document.getElementById("storeDataPlanTotal");
      const phoneWrap = document.getElementById("storeCheckoutPhoneWrap");
      const phoneInput = document.getElementById("storeCheckoutPhone");
      const amountWrap = document.getElementById("storeCheckoutAmountWrap");
      const amountLabel = document.getElementById("storeCheckoutAmountLabel");
      const amountInput = document.getElementById("storeCheckoutAirtimeAmount");
      const breakdownEl = document.getElementById("storeCheckoutBreakdown");
      const faceEl = document.getElementById("storeBreakdownFace");
      const markupEl = document.getElementById("storeBreakdownMarkup");
      const totalEl = document.getElementById("storeBreakdownTotal");
      const errorEl = document.getElementById("storeCheckoutModalError");
      const form = document.getElementById("storeCheckoutForm");
      const detailsView = document.getElementById("storeCheckoutDetailsView");
      const confirmView = document.getElementById("storeCheckoutConfirmView");
      const confirmMessageEl = document.getElementById("storeCheckoutConfirmMessage");
      const networkWarningEl = document.getElementById("storeCheckoutNetworkWarning");
      const confirmEditBtn = document.getElementById("storeCheckoutConfirmEditBtn");
      const confirmContinueBtn = document.getElementById("storeCheckoutConfirmContinueBtn");
      const submitBtn = document.getElementById("storeCheckoutSubmitBtn");
      const closeBtn = document.getElementById("storeCheckoutCloseBtn");
      const cancelBtn = document.getElementById("storeCheckoutCancelBtn");

      modal.classList.add("ep-checkout-modal-backdrop");

      const minN = Number(product.min_naira || 5);
      const maxN = Number(product.max_naira || 200000);

      const updateAirtimeBreakdown = () => {
        if (!breakdownEl || !isAirtime) return;
        breakdownEl.hidden = false;
        const rawAmt = Number(amountInput?.value || "");
        if (!Number.isInteger(rawAmt) || rawAmt <= 0 || !product.airtime_pricing) {
          if (faceEl) faceEl.textContent = "—";
          if (markupEl) markupEl.textContent = "—";
          if (totalEl) totalEl.textContent = "—";
          return;
        }
        const b = computeAirtimeBreakdownKobo(rawAmt * 100, product.airtime_pricing);
        if (!b) return;
        if (faceEl) faceEl.textContent = formatKoboToNaira(b.faceValueKobo);
        if (markupEl) {
          markupEl.textContent =
            b.markupType === "percent" && b.markupValue > 0
              ? `${formatKoboToNaira(b.markupKobo)} (${b.markupValue}%)`
              : formatKoboToNaira(b.markupKobo);
        }
        if (totalEl) totalEl.textContent = formatKoboToNaira(b.totalKobo);
      };

      const formatDataTypeLabel = (rawType) => {
        const dt = String(rawType || "").trim().toLowerCase();
        if (dt === "sme") return "SME";
        if (dt === "corporate") return "Corporate";
        if (dt === "gifting") return "Gifting";
        return dt ? dt.toUpperCase() : "Standard";
      };

      const isEligibleDataPlan = (pl) =>
        Boolean(pl && pl.slug && pl.is_active !== false && Number(pl.effective_price_kobo) > 0);

      const allRawPlans = isDataBundle ? (product.plans || []) : [];
      const eligibleDataPlans = allRawPlans.filter(isEligibleDataPlan);

      const updateDataPlanSummary = () => {
        if (!isDataBundle || !planSelect) return;
        const chosen = eligibleDataPlans.find((pl) => pl.slug === planSelect.value) || null;
        if (dataCategoryEl) {
          const netLabel = getCheckoutNetworkLabel(chosen?.data_network || product.data_network);
          const catLabel = chosen ? formatDataTypeLabel(chosen.vtugate_data_type) : "—";
          dataCategoryEl.textContent = chosen ? `${netLabel} · ${catLabel}` : "—";
        }
        if (dataMetaEl) {
          const meta = chosen
            ? [chosen.data_size_label, chosen.data_validity_label].filter(Boolean).join(" · ") || chosen.name
            : "—";
          dataMetaEl.textContent = meta;
        }
        if (dataTotalEl) {
          dataTotalEl.textContent = chosen ? formatKoboToNaira(chosen.effective_price_kobo) : "—";
        }
      };

      if (subEl) {
        subEl.textContent = isAirtime
          ? `${product.name} (₦${minN.toLocaleString("en-NG")} – ₦${maxN.toLocaleString("en-NG")})`
          : isDataBundle
            ? `${product.name} — Choose a data plan`
            : `${product.name} — ${formatKoboToNaira(product.selling_price_kobo)}`;
      }
      if (emailLabel) {
        emailLabel.textContent = (isAirtime || isDataBundle)
          ? "Email Address (Checkout confirmation)"
          : "Email Address (PIN delivery)";
      }
      if (emailHelp) {
        emailHelp.textContent = (isAirtime || isDataBundle)
          ? "Used for Paystack checkout confirmation. Your transaction is saved in My Orders & Transaction History."
          : "Your PIN/ePIN and order details will be sent to this email address.";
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
      if (planWrap) {
        planWrap.hidden = !isDataBundle;
      }
      if (planSelect) {
        if (isDataBundle) {
          let activeDataType = "all";
          const dataCategories = [
            { id: "all", label: "All" },
            { id: "sme", label: "SME" },
            { id: "corporate", label: "Corporate" },
            { id: "gifting", label: "Gifting" },
          ];
          const matchesDataType = (pl, catId) => {
            if (catId === "all") return true;
            return String(pl?.vtugate_data_type || "").trim().toLowerCase() === catId;
          };
          const renderPlanSelectOptions = () => {
            const filteredAll = allRawPlans.filter((pl) => matchesDataType(pl, activeDataType));
            const filteredEligible = filteredAll.filter(isEligibleDataPlan);
            const filteredUnavailable = filteredAll.filter((pl) => !isEligibleDataPlan(pl));
            const optionsHtml = [
              ...filteredEligible.map((pl) => {
                const typeLabel = formatDataTypeLabel(pl.vtugate_data_type);
                const meta = [pl.data_size_label, pl.data_validity_label].filter(Boolean).join(" · ");
                const label = meta
                  ? `[${typeLabel}] ${pl.name} (${meta}) — ${formatKoboToNaira(pl.effective_price_kobo)}`
                  : `[${typeLabel}] ${pl.name} — ${formatKoboToNaira(pl.effective_price_kobo)}`;
                return `<option value="${escapeHtml(pl.slug)}">${escapeHtml(label)}</option>`;
              }),
              ...filteredUnavailable.map((pl) => {
                const typeLabel = formatDataTypeLabel(pl.vtugate_data_type);
                return `<option value="" disabled>[${escapeHtml(typeLabel)}] ${escapeHtml(pl.name || "Plan")} — Unavailable</option>`;
              }),
            ];
            planSelect.innerHTML = optionsHtml.length
              ? optionsHtml.join("")
              : `<option value="" disabled>No available plans in this category</option>`;
            planSelect.disabled = filteredEligible.length === 0;
            updateDataPlanSummary();
          };
          const renderDataTypeTabs = () => {
            if (!dataTypeTabs) return;
            dataTypeTabs.hidden = false;
            dataTypeTabs.innerHTML = dataCategories
              .map((cat) => {
                const count = eligibleDataPlans.filter((pl) => matchesDataType(pl, cat.id)).length;
                const isActive = activeDataType === cat.id;
                const isDisabled = cat.id !== "all" && count === 0;
                const badge = isDisabled ? "Unavailable" : String(count);
                return `
                  <button
                    type="button"
                    role="tab"
                    class="ep-data-type-tab ${isActive ? "is-active" : ""} ${isDisabled ? "is-unavailable" : ""}"
                    data-data-type="${escapeHtml(cat.id)}"
                    aria-selected="${isActive ? "true" : "false"}"
                    ${isDisabled ? "disabled" : ""}
                  >
                    <span>${escapeHtml(cat.label)}</span>
                    <span class="ep-data-type-count">${escapeHtml(badge)}</span>
                  </button>
                `;
              })
              .join("");
            dataTypeTabs.querySelectorAll("[data-data-type]").forEach((btn) => {
              btn.onclick = () => {
                const nextType = btn.getAttribute("data-data-type") || "all";
                if (btn.disabled) return;
                activeDataType = nextType;
                renderDataTypeTabs();
                renderPlanSelectOptions();
              };
            });
          };
          renderDataTypeTabs();
          renderPlanSelectOptions();
          planSelect.onchange = updateDataPlanSummary;
        } else {
          if (dataTypeTabs) {
            dataTypeTabs.hidden = true;
            dataTypeTabs.innerHTML = "";
          }
          planSelect.innerHTML = "";
          planSelect.disabled = false;
          planSelect.onchange = null;
        }
      }
      if (phoneWrap) {
        phoneWrap.hidden = !(isAirtime || isDataBundle);
      }
      if (phoneInput) {
        phoneInput.value = "";
      }
      if (amountWrap) {
        amountWrap.hidden = !isAirtime;
      }
      if (amountLabel) {
        amountLabel.textContent = `Airtime Amount (₦${minN.toLocaleString("en-NG")} – ₦${maxN.toLocaleString("en-NG")})`;
      }
      if (amountInput) {
        amountInput.min = String(minN);
        amountInput.max = String(maxN);
        amountInput.value = "";
        amountInput.oninput = isAirtime ? updateAirtimeBreakdown : null;
      }
      if (breakdownEl) {
        breakdownEl.hidden = !isAirtime;
      }
      updateAirtimeBreakdown();
      if (errorEl) {
        errorEl.hidden = true;
        errorEl.textContent = "";
      }

      let settled = false;
      let finished = false;
      let phase = "form";
      let pendingCheckoutDetails = null;
      const hideModal = () => {
        modal.classList.remove("show");
        modal.setAttribute("aria-hidden", "true");
      };
      const showFormError = (message) => {
        if (errorEl) {
          errorEl.textContent = message;
          errorEl.hidden = !message;
        }
      };
      const setFormProcessing = (processing) => {
        if (submitBtn) {
          submitBtn.disabled = processing;
          submitBtn.innerHTML = processing
            ? '<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 16 16" style="display:inline-block;vertical-align:-2px;margin-right:8px;"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="2"></circle><path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur=".8s" repeatCount="indefinite"></animateTransform></path></svg>Processing...'
            : "Continue to Payment";
        }
        if (closeBtn) closeBtn.disabled = processing;
        if (cancelBtn) cancelBtn.disabled = processing;
      };
      const clearHandlers = () => {
        form.onsubmit = null;
        form.onfocusin = null;
        if (closeBtn) closeBtn.onclick = null;
        if (cancelBtn) cancelBtn.onclick = null;
        if (confirmEditBtn) confirmEditBtn.onclick = null;
        if (confirmContinueBtn) confirmContinueBtn.onclick = null;
        modal.onclick = null;
      };
      const finish = (result) => {
        if (finished) return;
        finished = true;
        phase = "finished";
        checkoutInFlight = false;
        setFormProcessing(false);
        if (typeof onBusyChange === "function") onBusyChange(false);
        hideModal();
        clearHandlers();
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };
      const controls = {
        paymentOpened() {
          if (finished) return;
          hideModal();
          if (!settled) {
            settled = true;
            resolve({ cancelled: false });
          }
        },
        retry(message) {
          if (finished) return;
          phase = "form";
          pendingCheckoutDetails = null;
          checkoutInFlight = false;
          setFormProcessing(false);
          if (typeof onBusyChange === "function") onBusyChange(false);
          if (detailsView) detailsView.hidden = false;
          if (confirmView) confirmView.hidden = true;
          showFormError(message);
          modal.classList.add("show");
          modal.setAttribute("aria-hidden", "false");
        },
        finish,
      };
      const cleanupAndResolve = (result) => finish(result);
      const beginCheckout = async (details) => {
        if (checkoutInFlight || finished) return;
        phase = "processing";
        checkoutInFlight = true;
        if (detailsView) detailsView.hidden = false;
        if (confirmView) confirmView.hidden = true;
        setFormProcessing(true);
        if (typeof onBusyChange === "function") onBusyChange(true);
        try {
          await onContinue(details, controls);
        } catch (error) {
          controls.retry(error?.message || "Could not start order checkout.");
        }
      };
      const showCheckoutConfirmation = (details) => {
        const phoneNetwork = getNigerianNetworkFromPhone(details.customerPhone);
        const productNetwork = getCheckoutProductNetwork(product);
        const hasNetworkMismatch =
          phoneNetwork !== "unknown" &&
          productNetwork !== "unknown" &&
          phoneNetwork !== productNetwork;
        const formattedPhone = formatNigerianPhoneForConfirmation(details.customerPhone);
        let transferDescription = "";
        if (isAirtime) {
          transferDescription = `${formatKoboToNaira(Number(details.airtimeAmountNaira) * 100)} airtime`;
        } else {
          const selectedPlan = (product.plans || []).find((plan) => plan.slug === details.dataPlanSlug);
          transferDescription = selectedPlan
            ? `${selectedPlan.name} (${formatKoboToNaira(selectedPlan.effective_price_kobo)})`
            : "the selected data plan";
        }

        if (confirmMessageEl) {
          confirmMessageEl.textContent = `Sending ${transferDescription} to ${formattedPhone}. Is this correct?`;
        }
        if (networkWarningEl) {
          networkWarningEl.textContent = hasNetworkMismatch
            ? `This number looks like ${phoneNetwork === "airtel" ? "an" : "a"} ${getCheckoutNetworkLabel(phoneNetwork)} number, but you selected ${getCheckoutNetworkLabel(productNetwork)}. Numbers moved between networks can keep their old prefix. Continue anyway?`
            : "";
          networkWarningEl.hidden = !hasNetworkMismatch;
        }
        if (confirmContinueBtn) {
          confirmContinueBtn.textContent = hasNetworkMismatch ? "Continue anyway" : "Yes, continue";
        }
        if (confirmEditBtn) {
          confirmEditBtn.textContent = hasNetworkMismatch ? "Edit number" : "Edit";
        }
        if (detailsView) detailsView.hidden = true;
        if (confirmView) {
          confirmView.hidden = false;
          confirmView.focus();
        }
        phase = "confirm";
        pendingCheckoutDetails = details;
      };

      if (closeBtn) {
        closeBtn.onclick = () => {
          if (!checkoutInFlight) cleanupAndResolve({ cancelled: true });
        };
      }
      if (cancelBtn) {
        cancelBtn.onclick = () => {
          if (!checkoutInFlight) cleanupAndResolve({ cancelled: true });
        };
      }
      if (confirmEditBtn) {
        confirmEditBtn.onclick = () => {
          if (checkoutInFlight || finished || phase !== "confirm") return;
          phase = "form";
          pendingCheckoutDetails = null;
          if (confirmView) confirmView.hidden = true;
          if (detailsView) detailsView.hidden = false;
          showFormError("");
          phoneInput?.focus();
        };
      }
      if (confirmContinueBtn) {
        confirmContinueBtn.onclick = () => {
          if (checkoutInFlight || finished || phase !== "confirm" || !pendingCheckoutDetails) return;
          const details = pendingCheckoutDetails;
          pendingCheckoutDetails = null;
          beginCheckout(details);
        };
      }
      form.onfocusin = (event) => {
        const focusedField = event.target;
        if (typeof focusedField?.scrollIntoView !== "function") return;
        requestAnimationFrame(() => {
          focusedField.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
      };
      modal.onclick = (event) => {
        if (event.target === modal && !checkoutInFlight) {
          cleanupAndResolve({ cancelled: true });
        }
      };

      form.onsubmit = async (event) => {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (checkoutInFlight || finished || phase !== "form") return;

        const showValidationError = (message) => {
          showFormError(message);
        };
        const deliveryEmail = String(emailInput?.value || "").trim().toLowerCase();
        if (!isValidDeliveryEmail(deliveryEmail)) {
          showValidationError("Please enter a valid email address for PIN delivery.");
          return;
        }
        let jambProfileCode = "";
        if (product.requires_profile_code) {
          jambProfileCode = String(profileInput?.value || "").trim();
          if (!/^\d{10}$/.test(jambProfileCode)) {
            showValidationError("Please enter a valid 10-digit JAMB Profile Code.");
            return;
          }
        }
        let customerPhone = "";
        let airtimeAmountNaira = null;
        let dataPlanSlug = "";
        if (isAirtime || isDataBundle) {
          customerPhone = String(phoneInput?.value || "").trim();
          if (!isValidNigerianPhone(customerPhone)) {
            showValidationError("Please enter a valid Nigerian mobile phone number (e.g. 08031234567).");
            return;
          }
        }
        if (isAirtime) {
          const rawAmt = Number(amountInput?.value || "");
          if (!Number.isInteger(rawAmt) || rawAmt < minN || rawAmt > maxN) {
            showValidationError(
              `Please enter a whole Naira amount between ₦${minN.toLocaleString("en-NG")} and ₦${maxN.toLocaleString("en-NG")}.`
            );
            return;
          }
          airtimeAmountNaira = rawAmt;
        }
        if (isDataBundle) {
          dataPlanSlug = String(planSelect?.value || "").trim();
          const chosenPlan = eligibleDataPlans.find((pl) => pl.slug === dataPlanSlug);
          if (!dataPlanSlug || !chosenPlan) {
            showValidationError("Please select an available data bundle plan.");
            return;
          }
        }

        showFormError("");
        const selectedPaymentMethod =
          isWalletOperational() && document.getElementById("storePayMethodWallet")?.checked
            ? "wallet"
            : "paystack";

        if (selectedPaymentMethod === "wallet") {
          if (walletLoadError) {
            showValidationError("Could not verify your wallet balance right now. Please refresh or pay with Paystack.");
            return;
          }
          if (studentWallet?.status === "frozen") {
            showValidationError("Your wallet is currently frozen. Please pay with Paystack or contact support.");
            return;
          }
          let orderTotalKobo = 0;
          if (isAirtime) {
            orderTotalKobo = Number(
              computeAirtimeBreakdownKobo(airtimeAmountNaira * 100, product.airtime_pricing)?.totalKobo || 0
            );
          } else if (isDataBundle) {
            const matchedPlan = (product.plans || []).find((pl) => pl.slug === dataPlanSlug);
            orderTotalKobo = Number(matchedPlan?.effective_price_kobo || 0);
          } else {
            orderTotalKobo = Number(product.selling_price_kobo || 0);
          }
          const balKobo = Number(studentWallet?.balance_kobo || 0);
          if (orderTotalKobo > 0 && (!studentWallet || balKobo < orderTotalKobo)) {
            const shortfallKobo = Math.max(0, orderTotalKobo - balKobo);
            showValidationError(
              `Insufficient wallet balance (${formatKoboToNaira(balKobo)} available, ${formatKoboToNaira(orderTotalKobo)} required — short by ${formatKoboToNaira(shortfallKobo)}). Fund your wallet or select Paystack to continue.`
            );
            return;
          }
        }

        const checkoutDetails = {
          deliveryEmail,
          jambProfileCode,
          customerPhone,
          airtimeAmountNaira,
          dataPlanSlug,
          paymentMethod: selectedPaymentMethod,
        };
        if (isAirtime || isDataBundle) {
          showCheckoutConfirmation(checkoutDetails);
          return;
        }
        await beginCheckout(checkoutDetails);
      };

      const payMethodWrap = document.getElementById("storeCheckoutPayMethodWrap");
      const walletRadio = document.getElementById("storePayMethodWallet");
      const paystackRadio = document.getElementById("storePayMethodPaystack");
      const walletBalEl = document.getElementById("storeCheckoutWalletBal");
      const walletNoteEl = document.getElementById("storeCheckoutWalletNote");
      if (payMethodWrap) {
        if (STORE_WALLET_ENABLED) {
          payMethodWrap.hidden = false;
          const balKobo = Number(studentWallet?.balance_kobo || 0);
          const isFrozen = studentWallet?.status === "frozen";
          const walletOpPaused = storeSettings?.wallet_paused !== false;
          if (walletBalEl) walletBalEl.textContent = formatKoboToNaira(balKobo);
          if (walletRadio) walletRadio.disabled = isFrozen || walletOpPaused;
          if (paystackRadio) paystackRadio.checked = true;
          if (walletNoteEl) {
            if (walletOpPaused) {
              walletNoteEl.hidden = false;
              walletNoteEl.textContent =
                storeSettings?.wallet_pause_message ||
                "Wallet is temporarily unavailable. You can still pay with Paystack.";
            } else if (isFrozen) {
              walletNoteEl.hidden = false;
              walletNoteEl.textContent = "Your wallet is frozen. You can still pay with Paystack.";
            } else {
              walletNoteEl.hidden = true;
            }
          }
        } else {
          payMethodWrap.hidden = true;
          if (walletRadio) walletRadio.disabled = true;
          if (paystackRadio) paystackRadio.checked = true;
        }
      }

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
      setCheckoutStatus(
        airtimePricingLoadFailed || dataBundlePricingLoadFailed
          ? "Store pricing is currently unavailable. Please refresh and try again."
          : "This product is currently unavailable.",
        "error"
      );
      return;
    }
    if (product.category === "airtime" && !product.airtime_pricing) {
      setCheckoutStatus("Airtime pricing is currently unavailable. Please refresh and try again.", "error");
      return;
    }
    if (product.category === "data_bundle_network" && (dataBundlePricingLoadFailed || !Array.isArray(product.plans) || !product.plans.length)) {
      setCheckoutStatus("Data bundle pricing is currently unavailable. Please refresh and try again.", "error");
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

    const buyBtn = document.querySelector?.(`[data-store-buy="${CSS?.escape ? CSS.escape(productSlug) : productSlug}"]`) || null;
    const prevLabel = buyBtn ? buyBtn.textContent : "Buy Now";
    const setBuyButtonBusy = (busy) => {
      if (!buyBtn || !buyBtn.isConnected) return;
      buyBtn.disabled = busy;
      buyBtn.textContent = busy ? "Opening..." : prevLabel;
    };

    try {
      const checkoutResult = await promptCheckoutDetailsInModal(
        product,
        defaultEmail,
        async (checkoutDetails, modalControls) => {
          const deliveryEmail = String(checkoutDetails.deliveryEmail || "").trim().toLowerCase();
          if (!isValidDeliveryEmail(deliveryEmail)) {
            throw new Error("Please enter a valid email address for PIN delivery.");
          }

          const jambProfileCode = String(checkoutDetails.jambProfileCode || "").trim();
          if (product.requires_profile_code && !/^\d{10}$/.test(jambProfileCode)) {
            throw new Error("Please enter a valid 10-digit JAMB Profile Code.");
          }

          const isAirtime = product.category === "airtime";
          const isDataBundle = product.category === "data_bundle_network";
          const customerPhone = String(checkoutDetails.customerPhone || "").trim();
          const airtimeAmountNaira = checkoutDetails.airtimeAmountNaira;
          const dataPlanSlug = String(checkoutDetails.dataPlanSlug || "").trim();
          if ((isAirtime || isDataBundle) && !isValidNigerianPhone(customerPhone)) {
            throw new Error("Please enter a valid Nigerian mobile phone number.");
          }
          if (isAirtime && (!Number.isInteger(airtimeAmountNaira) || airtimeAmountNaira <= 0)) {
            throw new Error("Please enter a valid whole Naira airtime amount.");
          }
          if (isDataBundle && !dataPlanSlug) {
            throw new Error("Please select a data bundle plan.");
          }

          const selectedPaymentMethod =
            STORE_WALLET_ENABLED && checkoutDetails.paymentMethod === "wallet" ? "wallet" : "paystack";

          setCheckoutStatus(
            selectedPaymentMethod === "wallet"
              ? "Processing wallet payment..."
              : "Preparing your order...",
            "info"
          );
          const { data: orderData, error: orderErr } = await client.functions.invoke("store-create-order", {
            body: {
              product_slug: isDataBundle ? dataPlanSlug : product.slug,
              quantity: 1,
              delivery_email: deliveryEmail,
              payment_method: selectedPaymentMethod,
              ...(jambProfileCode ? { jamb_profile_code: jambProfileCode } : {}),
              ...(isAirtime ? { customer_phone: customerPhone, airtime_amount_naira: airtimeAmountNaira } : {}),
              ...(isDataBundle ? { customer_phone: customerPhone } : {}),
            },
          });

          if (selectedPaymentMethod === "wallet") {
            if (orderErr || (!orderData?.success && !orderData?.pending)) {
              const errInfo = await extractFunctionErrorPayload(
                orderErr,
                orderData,
                "Wallet checkout could not be completed."
              );
              const errPayload = errInfo.payload || {};
              const errMsg = errInfo.message;
              const refundNote = errPayload.wallet_refunded
                ? /refunded/i.test(errMsg)
                  ? ""
                  : " Your wallet has been refunded."
                : errPayload.wallet_manual_review_required
                  ? /manual review/i.test(errMsg)
                    ? ""
                    : " Refund requires Admin manual review — please contact support."
                  : "";
              await loadExamStoreData();
              throw new Error(`${errMsg}${refundNote}`);
            }

            if (orderData.fulfilment_status === "fulfilled") {
              setCheckoutStatus(
                isAirtime
                  ? `Airtime top-up Successful for ${orderData.order_reference}.`
                  : isDataBundle
                    ? `Data bundle Successful for ${orderData.order_reference}.`
                    : `Wallet purchase confirmed for ${orderData.order_reference}. Tap "View PIN" in History.`,
                "success"
              );
            } else {
              setCheckoutStatus(
                orderData.message ||
                  `Wallet payment confirmed for ${orderData.order_reference}. Delivery is pending; refresh History shortly.`,
                "info"
              );
            }
            await loadExamStoreData();
            modalControls.finish({ cancelled: false });
            return;
          }

          if (orderErr || !orderData?.success) {
            const msg = await extractFunctionErrorMessage(orderErr, orderData, "Could not start order checkout.");
            throw new Error(msg);
          }

          const publicKey = String(orderData.paystack_public_key || "").trim();
          const paystackEnv = String(orderData.paystack_environment || "").trim().toLowerCase();
          const isValidKeyForEnv =
            (paystackEnv === "production" && publicKey.startsWith("pk_live_")) ||
            (paystackEnv === "test" && publicKey.startsWith("pk_test_"));
          if (!isValidKeyForEnv) {
            throw new Error("Store checkout is temporarily unavailable.");
          }
          if (!orderData.email || !orderData.order_reference || !(Number(orderData.amount_kobo) > 0)) {
            throw new Error("Order details were incomplete. Please try again.");
          }

          const PaystackCtor = await loadPaystackPopup();
          const paystack = new PaystackCtor();
          let verifyStarted = false;
          let paymentSetupFailed = false;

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
              setCheckoutStatus(
                isAirtime
                  ? "Payment received. Delivering your airtime top-up..."
                  : isDataBundle
                    ? "Payment received. Delivering your data bundle..."
                    : "Payment received. Verifying and preparing your PIN...",
                "info"
              );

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
                    isAirtime
                      ? `Airtime top-up Successful for ${orderData.order_reference}. Recorded in My Orders & Transaction History below.`
                      : isDataBundle
                        ? `Data bundle Successful for ${orderData.order_reference}. Recorded in My Orders & Transaction History below.`
                        : `Payment confirmed for ${orderData.order_reference}. Tap "View PIN" in My Orders & PINs below.`,
                    "success"
                  );
                } else {
                  setCheckoutStatus(
                    isAirtime
                      ? `Payment received for ${orderData.order_reference} — Processing your airtime top-up. Refresh My Orders & Transaction History shortly.`
                      : isDataBundle
                        ? `Payment received for ${orderData.order_reference} — Processing your data bundle. Refresh My Orders & Transaction History shortly.`
                        : `Payment confirmed for ${orderData.order_reference} — Preparing your PIN. Refresh My Orders & PINs shortly.`,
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
                modalControls.finish({ cancelled: false });
              }
            },
            onCancel: async () => {
              paymentSetupFailed = true;
              const message = "Payment cancelled. Your details are kept; you can try again.";
              setCheckoutStatus("Checkout cancelled. No payment was completed.", "info");
              modalControls.retry(message);
              await loadExamStoreData();
            },
            onError: async (err) => {
              paymentSetupFailed = true;
              const message = err?.message
                ? `Payment could not be completed: ${err.message}`
                : "Payment failed or was interrupted.";
              setCheckoutStatus(message, "error");
              modalControls.retry(message);
              await loadExamStoreData();
            },
          });

          if (!paymentSetupFailed) modalControls.paymentOpened();
        },
        setBuyButtonBusy
      );

      if (checkoutResult?.cancelled) {
        setCheckoutStatus("Checkout cancelled. No payment was completed.", "info");
      }
    } finally {
      if (!checkoutInFlight) setBuyButtonBusy(false);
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
      const detailsModal = document.getElementById("storeOrderDetailsModal");
      if (detailsModal && detailsModal.classList.contains("show")) {
        closeOrderDetailsModal();
      }
    });
  }

  window.setDashboardSection = setActiveDashboardSection;

  document.addEventListener("DOMContentLoaded", () => {
    bindPagerEvents();
    bindPinModalCloseHandlers();
    const savedSection = readSessionStorageSafe(DASHBOARD_SECTION_STORAGE_KEY);
    const initialSection =
      savedSection && ALLOWED_DASHBOARD_SECTIONS.has(savedSection) ? savedSection : "education";
    const savedCategory = readSessionStorageSafe(SERVICES_CATEGORY_STORAGE_KEY);
    const initialCategory =
      initialSection === "services" && savedCategory && ALLOWED_SERVICES_CATEGORIES.has(savedCategory)
        ? savedCategory
        : null;
    setActiveDashboardSection(initialSection, initialCategory);
  });
})();
