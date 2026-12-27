(function () {
  "use strict";

  let storeState = {
    products: [],
    conflicts: [],
    orders: [],
    searchOrders: null,
    summary: null,
    balanceNaira: null,
    settings: null,
    adminSettings: null,
    vtugateCachedServices: [],
    auditLogs: [],
    errors: {
      products: null,
      conflicts: null,
      orders: null,
      summary: null,
      balance: null,
    },
  };
  let orderSearchTimer = null;
  let orderSearchSeq = 0;
  let walletFreezeInFlight = false;
  let walletAdjustInFlight = false;
  let walletPauseToggleInFlight = false;
  let reviewActionInFlight = false;
  let conflictActionInFlight = false;
  let pendingWalletAdjustment = null;

  const LOG_TAB_STATUS_OPTIONS = {
    all_activity: [
      { value: "", label: "All statuses" },
      { value: "fulfilled", label: "Fulfilled" },
      { value: "vending_failed", label: "Vending Failed" },
      { value: "manual_review", label: "Manual Review" },
      { value: "credited", label: "Deposit Credited" },
      { value: "failed", label: "Failed" },
      { value: "refunded", label: "Refunded" },
      { value: "reversed", label: "Reversed" },
    ],
    orders_fulfilment: [
      { value: "", label: "All statuses" },
      { value: "paid", label: "Paid" },
      { value: "fulfilled", label: "Fulfilled" },
      { value: "pending", label: "Pending" },
      { value: "vending_pending", label: "Vending Pending" },
      { value: "vending_failed", label: "Vending Failed" },
      { value: "manual_review", label: "Manual Review" },
      { value: "failed", label: "Failed" },
    ],
    payments_wallet: [
      { value: "", label: "All statuses" },
      { value: "paid", label: "Paystack Paid" },
      { value: "deposit_credit", label: "Deposit Credit" },
      { value: "order_debit", label: "Order Debit" },
      { value: "order_refund", label: "Order Refund" },
      { value: "admin_credit", label: "Admin Credit" },
      { value: "admin_debit", label: "Admin Debit" },
      { value: "reversal_recovery_debit", label: "Reversal Recovery" },
      { value: "manual_review", label: "Manual Review" },
      { value: "pending", label: "Pending" },
      { value: "abandoned", label: "Abandoned" },
      { value: "failed", label: "Failed" },
      { value: "reversed", label: "Reversed" },
    ],
    admin_activity: [
      { value: "", label: "All actions" },
      { value: "wallet_frozen", label: "Wallet Frozen" },
      { value: "wallet_unfrozen", label: "Wallet Unfrozen" },
      { value: "wallet_admin_credit", label: "Admin Credit" },
      { value: "wallet_admin_debit", label: "Admin Debit" },
      { value: "wallet_admin_reconcile", label: "Admin Reconcile" },
      { value: "wallet_admin_refund_retry", label: "Refund Retry" },
      { value: "store_technical_error", label: "Technical Error" },
    ],
    technical_logs: [
      { value: "", label: "All statuses" },
      { value: "processed", label: "Webhook Processed" },
      { value: "ignored", label: "Webhook Ignored" },
      { value: "manual_review", label: "Manual Review" },
      { value: "failed", label: "Failed" },
      { value: "vending_failed", label: "Vending Failed" },
      { value: "vending_pending", label: "Vending Pending" },
      { value: "provider_api_error", label: "Provider API Error" },
      { value: "provider_network_error", label: "Provider Network Error" },
    ],
  };

  const storeLogsState = {
    tab: "all_activity",
    cursorStack: [],
    currentCursor: null,
    nextCursor: null,
    hasMore: false,
    loading: false,
    requestSeq: 0,
    items: [],
  };

  function getAdminClient() {
    if (typeof initAdminSupabase === "function") {
      return initAdminSupabase();
    }
    return window.adminSupabaseClient || null;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatKobo(kobo) {
    const naira = Number(kobo || 0) / 100;
    return "₦" + naira.toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function koboToInputNaira(kobo) {
    return String(Math.round(Number(kobo || 0) / 100));
  }

  function koboToDecimalNaira(kobo) {
    const n = Number(kobo || 0) / 100;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
  }

  function inputNairaToKobo(val) {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.round(num * 100);
  }

  async function invokeAdminAction(body) {
    const client = getAdminClient();
    if (!client) throw new Error("Admin Supabase client unavailable.");
    const { data, error } = await client.functions.invoke("store-admin-actions", { body });
    if (error) {
      let detail = error.message || "Admin action request failed.";
      try {
        if (error.context && typeof error.context.text === "function") {
          const rawText = await error.context.text();
          if (rawText) {
            try {
              const ctx = JSON.parse(rawText);
              if (ctx?.message) detail = ctx.message;
              else if (ctx?.error) detail = ctx.error;
              else detail = rawText;
            } catch (_) {
              detail = rawText;
            }
          }
        }
      } catch (_) {}
      throw new Error(detail);
    }
    if (!data || data.success === false) {
      throw new Error(data?.message || "Admin action failed.");
    }
    return data;
  }

  function setStatusMessage(msg, isError = false) {
    const el = document.getElementById("examStoreStatusMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color = isError ? "#b91c1c" : "#006b40";
  }

  function setProductStatusMessage(msg, isError = false) {
    setStatusMessage(msg, isError);
    const el = document.getElementById("examStoreProductStatusMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color = isError ? "#b91c1c" : "#006b40";
  }

  async function loadExamStoreAdmin() {
    const client = getAdminClient();
    if (!client) {
      storeState.orders = [];
      storeState.searchOrders = null;
      storeState.errors.orders = "Admin Supabase client unavailable.";
      setStatusMessage("Admin Supabase client unavailable.", true);
      renderOrdersTable();
      return;
    }

    const activeSearch = String(document.getElementById("storeOrderSearch")?.value || "").trim();
    setStatusMessage("Loading Exam Store data...");
    try {
      const [
        productsRes,
        conflictsRes,
        ordersRes,
        summaryRes,
        balanceRes,
        settingsRes,
        adminSettingsRes,
        walletSummaryRes,
        walletsListRes,
      ] = await Promise.allSettled([
        invokeAdminAction({ action: "list_products" }),
        client
          .from("exam_store_vtugate_plan_conflicts")
          .select("*")
          .order("last_seen_at", { ascending: false })
          .limit(200),
        invokeAdminAction({
          action: "list_orders",
          limit: 100,
          ...(activeSearch ? { search: activeSearch } : {}),
        }),
        invokeAdminAction({ action: "sales_summary" }),
        invokeAdminAction({ action: "get_balance" }),
        client.from("exam_store_settings").select("*").eq("id", 1).maybeSingle(),
        client.from("exam_store_admin_settings").select("*").eq("id", 1).maybeSingle(),
        invokeAdminAction({ action: "wallet_summary" }),
        invokeAdminAction({ action: "list_wallets", limit: 100 }),
      ]);

      storeState.errors = { products: null, conflicts: null, orders: null, summary: null, balance: null };
      storeState.searchOrders = null;
      storeState.walletSummary = walletSummaryRes.status === "fulfilled" ? walletSummaryRes.value?.summary || null : null;
      storeState.wallets = walletsListRes.status === "fulfilled" ? walletsListRes.value?.wallets || [] : [];
      storeState.walletDeposits = [];

      if (productsRes.status === "fulfilled") {
        storeState.products = productsRes.value.products || [];
      } else {
        storeState.errors.products = productsRes.reason?.message || "Failed to load products.";
      }

      if (conflictsRes.status === "fulfilled" && !conflictsRes.value?.error) {
        storeState.conflicts = Array.isArray(conflictsRes.value?.data) ? conflictsRes.value.data : [];
      } else {
        storeState.conflicts = [];
        storeState.errors.conflicts =
          conflictsRes.status === "rejected"
            ? (conflictsRes.reason?.message || "Failed to load conflicts.")
            : (conflictsRes.value?.error?.message || "Failed to load conflicts.");
      }

      if (ordersRes.status === "fulfilled") {
        const loadedOrders = Array.isArray(ordersRes.value?.orders) ? ordersRes.value.orders : [];
        if (activeSearch) {
          storeState.searchOrders = loadedOrders;
        } else {
          storeState.orders = loadedOrders;
        }
      } else {
        storeState.errors.orders = ordersRes.reason?.message || "Failed to load orders.";
      }

      if (summaryRes.status === "fulfilled") {
        storeState.summary = summaryRes.value.summary || null;
      } else {
        storeState.errors.summary = summaryRes.reason?.message || "Failed to load sales summary.";
      }

      if (balanceRes.status === "fulfilled") {
        storeState.balanceNaira = balanceRes.value.balance_naira;
      } else {
        storeState.balanceNaira = null;
        storeState.errors.balance = balanceRes.reason?.message || "VTUGATE balance unavailable.";
      }

      if (settingsRes.status === "fulfilled") storeState.settings = settingsRes.value.data || null;
      if (adminSettingsRes.status === "fulfilled") storeState.adminSettings = adminSettingsRes.value.data || null;

      renderAll();

      const errorParts = [];
      if (storeState.errors.products) errorParts.push("Products: " + storeState.errors.products);
      if (storeState.errors.orders) errorParts.push("Orders: " + storeState.errors.orders);
      if (storeState.errors.summary) errorParts.push("Summary: " + storeState.errors.summary);
      if (storeState.errors.balance) errorParts.push("VTUGATE balance: " + storeState.errors.balance);

      if (errorParts.length > 0) {
        setStatusMessage(errorParts.join(" | "), true);
      } else {
        setStatusMessage("Exam Store data up to date.");
      }
    } catch (err) {
      setStatusMessage(err?.message || "Failed to load Exam Store.", true);
    }
  }

  function renderSummary() {
    const s = storeState.summary || {};
    const feesKobo =
      s.total_paystack_fee_kobo !== undefined && s.total_paystack_fee_kobo !== null
        ? Number(s.total_paystack_fee_kobo || 0)
        : storeState.orders.reduce(
            (acc, o) =>
              acc +
              (o.payment_status === "paid" && o.env_classification === "PRODUCTION_VERIFIED"
                ? Number(o.customer_paystack_fee_kobo || 0)
                : 0),
            0
          );

    const setEl = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const balEl = document.getElementById("storeStatBalance");
    const balNoteEl = document.getElementById("storeStatBalanceWarn");
    if (balEl) {
      balEl.textContent =
        storeState.balanceNaira !== null && storeState.balanceNaira !== undefined
          ? "₦" + Number(storeState.balanceNaira).toLocaleString("en-NG")
          : "Unavailable";
    }
    if (balNoteEl) {
      const threshNaira = Number(storeState.adminSettings?.low_balance_threshold_kobo || 0) / 100;
      const isLow =
        storeState.balanceNaira !== null &&
        threshNaira > 0 &&
        Number(storeState.balanceNaira) < threshNaira;
      balNoteEl.textContent = isLow
        ? "⚠️ Wallet below alert threshold — top up VTUGATE before enabling sales"
        : "VTUGATE production balance";
      balNoteEl.style.color = isLow ? "#b91c1c" : "";
    }

    setEl("storeStatRevenue", formatKobo(s.fulfilled_revenue_kobo ?? s.total_revenue_kobo ?? 0));
    setEl("storeStatCosts", formatKobo(s.total_provider_cost_kobo || 0));
    setEl("storeStatFees", formatKobo(feesKobo));
    setEl("storeStatProfit", formatKobo(s.estimated_profit_kobo || 0));
    const sb = s.sandbox_summary;
    const hist = s.historical_summary;
    const unk = s.unknown_summary;
    const extraParts = [];
    if (Number(s.total_vtugate_commission_kobo || 0) > 0) {
      extraParts.push(`VTUGATE Commission: ${formatKobo(s.total_vtugate_commission_kobo)}`);
    }
    if (Number(s.unfulfilled_paid_kobo || 0) > 0) {
      extraParts.push(`Unfulfilled Paid: ${formatKobo(s.unfulfilled_paid_kobo)}`);
    }
    if (Number(s.refunded_orders || 0) > 0) {
      extraParts.push(`Refunded: ${Number(s.refunded_orders)} (${formatKobo(s.refunded_amount_kobo || 0)})`);
    }
    if (sb && Number(sb.paid_orders || 0) > 0) {
      extraParts.push(`Sandbox: ${Number(sb.paid_orders)} paid (${formatKobo(sb.cash_collected_kobo ?? sb.total_revenue_kobo ?? 0)})`);
    }
    if (hist && Number(hist.paid_orders || 0) > 0) {
      extraParts.push(`Historical / Unverified: ${Number(hist.paid_orders)} paid (${formatKobo(hist.cash_collected_kobo ?? hist.total_revenue_kobo ?? 0)})`);
    }
    if (unk && Number(unk.total_orders || 0) > 0) {
      extraParts.push(`Unknown: ${Number(unk.total_orders)} (${Number(unk.paid_orders || 0)} paid)`);
    }
    const extraText = extraParts.length ? ` · ${extraParts.join(" · ")}` : "";
    setEl(
      "storeStatOrders",
      `${Number(s.fulfilled_orders || 0)} fulfilled / ${Number(s.paid_orders || 0)} paid${extraText}`
    );
  }

  function renderSettingsForm() {
    const s = storeState.settings || {};
    const adm = storeState.adminSettings || {};
    const pausedEl = document.getElementById("storeCfgPaused");
    const pauseMsgEl = document.getElementById("storeCfgPauseMsg");
    const annEnabledEl = document.getElementById("storeCfgAnnEnabled");
    const annTextEl = document.getElementById("storeCfgAnnText");
    const threshEl = document.getElementById("storeCfgLowBal");

    if (pausedEl) pausedEl.checked = Boolean(s.store_paused);
    if (pauseMsgEl) pauseMsgEl.value = s.pause_message || "";
    if (annEnabledEl) annEnabledEl.checked = Boolean(s.announcement_enabled);
    if (annTextEl) annTextEl.value = s.announcement_text || "";
    if (threshEl) threshEl.value = koboToInputNaira(adm.low_balance_threshold_kobo || 0);

    const walletPaused = s.wallet_paused !== false;
    const walletBadgeEl = document.getElementById("storeWalletPauseBadge");
    const walletPauseMsgEl = document.getElementById("storeCfgWalletPauseMsg");
    const walletToggleBtn = document.getElementById("storeWalletPauseToggleBtn");
    if (walletBadgeEl) {
      walletBadgeEl.textContent = walletPaused ? "Wallet: Paused" : "Wallet: Active";
      walletBadgeEl.className = `payment-badge ${walletPaused ? "pending" : "active"}`;
    }
    if (walletPauseMsgEl) {
      walletPauseMsgEl.value = s.wallet_pause_message || "";
    }
    if (walletToggleBtn && !walletPauseToggleInFlight) {
      walletToggleBtn.textContent = walletPaused ? "Resume Wallet" : "Pause Wallet";
    }
  }

  function isDataBundleProduct(p) {
    if (!p) return false;
    const cat = String(p.category || "").trim().toLowerCase();
    if (cat === "data_bundle") return true;
    const slug = String(p.slug || "").trim().toLowerCase();
    if (slug.startsWith("data-")) return true;
    const serviceId = Number(p.admin_config?.vtugate_service_id || 0);
    return [62, 63, 158, 64].includes(serviceId);
  }

  function isAirtimeProduct(p) {
    if (!p || isDataBundleProduct(p)) return false;
    const cat = String(p.category || "").trim().toLowerCase();
    if (cat === "airtime") return true;
    const slug = String(p.slug || "").trim().toLowerCase();
    if (slug.startsWith("airtime-")) return true;
    const serviceId = Number(p.admin_config?.vtugate_service_id || 0);
    const dynamicAirtimeIds = Array.isArray(storeState.vtugateCachedServices)
      ? storeState.vtugateCachedServices
          .filter((s) => String(s?.service_type || "").toLowerCase() === "airtime")
          .map((s) => Number(s.service_id))
      : [];
    if (serviceId > 0 && dynamicAirtimeIds.includes(serviceId)) return true;
    const name = String(p.name || "").trim().toLowerCase();
    return name.includes("airtime");
  }

  function defaultAirtimeBoundsNaira(p) {
    const slug = String(p?.slug || "").trim().toLowerCase();
    if (slug.includes("airtel")) return { min: 50, max: 5000 };
    if (slug.includes("glo")) return { min: 10, max: 5000 };
    if (slug.includes("9mobile")) return { min: 5, max: 5000 };
    return { min: 5, max: 5000 };
  }

  function getDataBundleActivationGuard(product, cfg, effectivePriceKobo) {
    const status = String(cfg?.vtugate_plan_status || "").trim().toLowerCase();
    const verifiedSid = Number(cfg?.vtugate_service_id || 0);
    const planCode = String(cfg?.vtugate_plan_code || "").trim();
    const costKobo = Number(cfg?.provider_cost_kobo || 0);
    const retailKobo = Number(effectivePriceKobo || 0);

    if (status !== "available") {
      return { allowed: false, reason: `Review status is "${status || "unreviewed"}" (must be available).` };
    }
    if (!Number.isInteger(verifiedSid) || verifiedSid <= 0) {
      return { allowed: false, reason: "Verified purchase service ID is missing." };
    }
    if (!planCode) {
      return { allowed: false, reason: "VTUGATE plan code is missing." };
    }
    if (!Number.isInteger(costKobo) || costKobo <= 0) {
      return { allowed: false, reason: "Provider cost must be greater than ₦0." };
    }
    if (!Number.isFinite(retailKobo) || retailKobo < costKobo) {
      return { allowed: false, reason: "Selling price cannot be below provider cost." };
    }
    return { allowed: true, reason: "" };
  }

  function formatPlanStatusBadge(status) {
    const s = String(status || "").trim().toLowerCase();
    if (s === "available") {
      return { label: "available", style: "background:#dcfce7;color:#15803d;" };
    }
    if (s === "excluded") {
      return { label: "excluded", style: "background:#fee2e2;color:#b91c1c;" };
    }
    if (s === "legacy_unreviewed") {
      return { label: "legacy_unreviewed", style: "background:#fef3c7;color:#92400e;" };
    }
    return { label: s || "needs_review", style: "background:#ffedd5;color:#c2410c;" };
  }

  function classifyProductEnvironment(p, cfg) {
    const syncEnv = String(cfg?.vtugate_sync_metadata?.environment || cfg?.vtugate_approved_sync_metadata?.environment || "").trim().toLowerCase();
    const isConfirmedSandbox =
      syncEnv === "sandbox" ||
      cfg?.vtugate_sync_metadata?.is_sandbox === true ||
      cfg?.vtugate_approved_sync_metadata?.is_sandbox === true ||
      /sandbox/i.test(String(p?.slug || "")) ||
      /sandbox/i.test(String(cfg?.vtugate_plan_code || ""));
    if (isConfirmedSandbox) return "sandbox";

    const status = String(cfg?.vtugate_plan_status || "").trim().toLowerCase();
    const isUnmappedLegacy =
      isDataBundleProduct(p) &&
      !cfg?.vtugate_service_id &&
      !cfg?.vtugate_parent_service_id &&
      !String(cfg?.vtugate_plan_code || "").trim();
    if (status === "legacy_unreviewed" || isUnmappedLegacy) {
      return "historical";
    }
    return "production";
  }

  function renderProductsTable() {
    const tbody = document.getElementById("storeProductsBody");
    if (!tbody) return;
    if (storeState.errors.products) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-payments" style="color:#b91c1c;">Unable to load products: ${escapeHtml(storeState.errors.products)}</td></tr>`;
      return;
    }
    if (!storeState.products.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-payments">No store products found.</td></tr>`;
      return;
    }

    const envFilterEl = document.getElementById("storeProductEnvFilter");
    const envFilter = envFilterEl ? String(envFilterEl.value || "production").trim().toLowerCase() : "all";
    const filterVal = String(document.getElementById("storeProductFilter")?.value || "").trim();
    const dataTypeFilter = String(document.getElementById("storeDataTypeFilter")?.value || "").trim().toLowerCase();
    const planStatusFilter = String(document.getElementById("storePlanStatusFilter")?.value || "").trim().toLowerCase();
    const visibleProducts = storeState.products.filter((p) => {
      const prodEnv = classifyProductEnvironment(p, p.admin_config || {});
      if (envFilter === "production" && prodEnv !== "production") return false;
      if (envFilter === "historical" && prodEnv === "production") return false;
      if (dataTypeFilter) {
        if (!isDataBundleProduct(p)) return false;
        const rowType = String(p.admin_config?.vtugate_data_type || "").trim().toLowerCase();
        if (dataTypeFilter === "unclassified") {
          if (rowType) return false;
        } else if (rowType !== dataTypeFilter) {
          return false;
        }
      }
      if (planStatusFilter) {
        if (!isDataBundleProduct(p)) return false;
        const rowStatus = String(p.admin_config?.vtugate_plan_status || "needs_review").trim().toLowerCase();
        if (rowStatus !== planStatusFilter) return false;
      }
      if (!filterVal) return true;
      if (filterVal === "exam") {
        return !isAirtimeProduct(p) && !isDataBundleProduct(p);
      }
      if (filterVal === "airtime") return isAirtimeProduct(p);
      if (filterVal === "data_bundle") return isDataBundleProduct(p);
      if (filterVal.startsWith("data:")) {
        const net = filterVal.slice(5);
        return isDataBundleProduct(p) && String(p.data_network || "").toLowerCase() === net;
      }
      return true;
    });

    if (!visibleProducts.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-payments">No products match the selected filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = visibleProducts
      .map((p) => {
        const cfg = p.admin_config || {};
        const isAirtime = isAirtimeProduct(p);
        const isDataBundle = isDataBundleProduct(p);
        const durationLabel = p.premium_plan_days ? `${p.premium_plan_days} days` : "None";

        if (isDataBundle) {
          const markupType = cfg.markup_type === "percent" ? "percent" : "fixed";
          const rawMarkupVal = Number(cfg.markup_value || 0);
          const displayMarkupVal =
            markupType === "percent" ? rawMarkupVal : koboToDecimalNaira(rawMarkupVal);
          const costKobo = Number(cfg.provider_cost_kobo || 0);
          const overrideKobo = Number(cfg.vtugate_manual_override_kobo || 0);
          const autoKobo =
            overrideKobo > 0
              ? overrideKobo
              : costKobo +
                (markupType === "percent"
                  ? Math.round((costKobo * rawMarkupVal) / 100)
                  : Math.round(rawMarkupVal));
          const marginKobo = autoKobo - costKobo;
          const marginColor = marginKobo < 0 ? "#b91c1c" : "#047857";
          const netLabel = p.data_network
            ? (String(p.data_network).toLowerCase() === "etisalat" ? "9MOBILE" : String(p.data_network).toUpperCase())
            : "";
          const rawDataType = String(cfg.vtugate_data_type || "").trim().toLowerCase();
          const dataTypeLabel =
            rawDataType === "sme"
              ? "SME"
              : rawDataType === "corporate"
                ? "Corporate"
                : rawDataType === "gifting"
                  ? "Gifting"
                  : rawDataType
                    ? rawDataType.toUpperCase()
                    : "Unclassified";
          const dataTypeStyle =
            rawDataType === "sme"
              ? "background:#dbeafe;color:#1d4ed8;"
              : rawDataType === "corporate"
                ? "background:#ede9fe;color:#6d28d9;"
                : rawDataType === "gifting"
                  ? "background:#dcfce7;color:#15803d;"
                  : "background:#f1f5f9;color:#475569;";
          const metaParts = [netLabel, p.data_size_label, p.data_validity_label].filter(Boolean);
          const statusBadge = formatPlanStatusBadge(cfg.vtugate_plan_status);
          const prodEnv = classifyProductEnvironment(p, cfg);
          const envBadgeHtml =
            prodEnv === "sandbox"
              ? '<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;background:#fef2f2;color:#b91c1c;">Sandbox / Historical</span>'
              : prodEnv === "historical"
                ? '<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;background:#fef3c7;color:#92400e;">Historical / Unverified</span>'
                : "";
          const reviewReason = cfg.vtugate_review_reason ? String(cfg.vtugate_review_reason) : "";
          const approvedAtText = cfg.vtugate_approved_at
            ? new Date(cfg.vtugate_approved_at).toLocaleString()
            : "";
          const guard = getDataBundleActivationGuard(p, cfg, autoKobo);
          const disableResume = !p.is_active && !guard.allowed;
          const suggestedVerifiedSid = cfg.vtugate_service_id || cfg.vtugate_candidate_service_id || "";
          return `
            <tr data-product-row="${escapeHtml(p.id)}" data-product-category="data_bundle">
              <td>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${escapeHtml(p.name)}</strong>
                  <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;${dataTypeStyle}">${escapeHtml(dataTypeLabel)}</span>
                  <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;${statusBadge.style}">${escapeHtml(statusBadge.label)}</span>
                  ${envBadgeHtml}
                </div>
                <div style="font-size:11px;color:#637169;">${escapeHtml(p.slug)}${metaParts.length ? " · " + escapeHtml(metaParts.join(" · ")) : ""}</div>
                ${reviewReason ? `<div style="font-size:11px;color:#b45309;margin-top:2px;">Reason: ${escapeHtml(reviewReason)}</div>` : ""}
                ${approvedAtText ? `<div style="font-size:10px;color:#15803d;margin-top:2px;">Approved: ${escapeHtml(approvedAtText)}</div>` : ""}
              </td>
              <td>
                <div style="display:grid;gap:4px;">
                  <label style="font-size:10px;color:#475569;margin:0;">Override ₦ (0=Auto)
                    <input type="number" min="0" step="0.01" class="store-inp-price" value="${escapeHtml(koboToDecimalNaira(overrideKobo))}" style="width:82px;">
                  </label>
                  <div style="display:flex;gap:4px;align-items:center;">
                    <select class="store-inp-markup-type" style="width:74px;">
                      <option value="fixed" ${markupType === "fixed" ? "selected" : ""}>₦ Fixed</option>
                      <option value="percent" ${markupType === "percent" ? "selected" : ""}>% Pct</option>
                    </select>
                    <input type="number" min="0" step="0.01" class="store-inp-markup-val" value="${escapeHtml(String(displayMarkupVal))}" style="width:68px;">
                  </div>
                  <div style="font-size:10px;color:#006b40;font-weight:700;">Student Total: ${escapeHtml(formatKobo(autoKobo))}</div>
                  <div style="font-size:10px;color:${marginColor};font-weight:700;">Expected Margin: ${escapeHtml(formatKobo(marginKobo))}</div>
                </div>
              </td>
              <td><input type="number" min="0" step="0.01" class="store-inp-cost" value="${escapeHtml(koboToDecimalNaira(costKobo))}" style="width:88px;"></td>
              <td>
                <div style="display:grid;gap:3px;font-size:11px;">
                  <div><strong>Verified Purchase ID:</strong> ${cfg.vtugate_service_id ? escapeHtml(String(cfg.vtugate_service_id)) : '<span style="color:#b45309;">None</span>'}</div>
                  <div><strong>Candidate ID:</strong> ${cfg.vtugate_candidate_service_id ? escapeHtml(String(cfg.vtugate_candidate_service_id)) : "—"}</div>
                  <div><strong>Parent ID:</strong> ${cfg.vtugate_parent_service_id ? escapeHtml(String(cfg.vtugate_parent_service_id)) : "—"}</div>
                  <div><strong>Raw Plan ID:</strong> ${cfg.vtugate_plan_service_id ? escapeHtml(String(cfg.vtugate_plan_service_id)) : "—"}</div>
                  <input type="hidden" class="store-inp-sid" value="${escapeHtml(cfg.vtugate_service_id || "")}">
                </div>
              </td>
              <td><input type="text" class="store-inp-vid" value="${escapeHtml(cfg.vtugate_plan_code || "")}" disabled style="width:115px;background:#f1f5f9;"></td>
              <td>
                <label style="display:flex;align-items:center;gap:6px;margin:0;font-weight:600;">
                  <input type="checkbox" class="store-inp-active" ${p.is_active ? "checked" : ""} ${disableResume ? "disabled" : ""} style="width:auto;">
                  <span class="payment-badge ${p.is_active ? "active" : "pending"}">${p.is_active ? "On Sale" : "Paused"}</span>
                </label>
                ${disableResume ? `<div style="font-size:10px;color:#b45309;margin-top:4px;">${escapeHtml(guard.reason)}</div>` : ""}
              </td>
              <td style="display:grid;gap:5px;">
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="payment-action" data-toggle-product-active="${escapeHtml(p.id)}" data-next-active="${p.is_active ? "false" : "true"}" ${disableResume ? "disabled" : ""} style="background:${p.is_active ? "#b45309" : "#008751"}!important;${disableResume ? "opacity:0.5;cursor:not-allowed;" : ""}">${p.is_active ? "Pause Sales" : "Resume Sales"}</button>
                  <button type="button" class="payment-action" data-save-product="${escapeHtml(p.id)}">Save Changes</button>
                </div>
                <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;padding-top:4px;border-top:1px solid #e2e8f0;">
                  <input type="number" min="1" step="1" class="store-inp-verified-sid" placeholder="Verified ID" value="${escapeHtml(String(suggestedVerifiedSid))}" style="width:82px;font-size:11px;">
                  <input type="text" class="store-inp-review-note" placeholder="Review / eligibility note" value="" style="width:125px;font-size:11px;">
                  <button type="button" class="payment-action" data-review-plan="${escapeHtml(p.id)}" data-review-action="approve" style="background:#0f766e!important;">Approve</button>
                  <button type="button" class="payment-action" data-review-plan="${escapeHtml(p.id)}" data-review-action="exclude" style="background:#b91c1c!important;">Exclude</button>
                  <button type="button" class="payment-action" data-review-plan="${escapeHtml(p.id)}" data-review-action="reset_review" style="background:#475569!important;">Reset Review</button>
                </div>
              </td>
            </tr>
          `;
        }

        if (isAirtime) {
          const markupType = cfg.markup_type === "percent" ? "percent" : "fixed";
          const rawMarkupVal = Number(cfg.markup_value || 0);
          const displayMarkupVal =
            markupType === "percent" ? rawMarkupVal : Math.round(rawMarkupVal) / 100;
          const defaults = defaultAirtimeBoundsNaira(p);
          const minNaira =
            Number(cfg.min_amount_kobo) > 0
              ? Math.round(Number(cfg.min_amount_kobo) / 100)
              : defaults.min;
          const maxNaira =
            Number(cfg.max_amount_kobo) > 0
              ? Math.round(Number(cfg.max_amount_kobo) / 100)
              : defaults.max;
          return `
            <tr data-product-row="${escapeHtml(p.id)}" data-product-category="airtime">
              <td>
                <strong>${escapeHtml(p.name)}</strong>
                <div style="font-size:11px;color:#637169;">${escapeHtml(p.slug)} · Flexible Airtime VTU</div>
              </td>
              <td>
                <div style="display:flex;gap:4px;align-items:center;">
                  <select class="store-inp-markup-type" style="width:76px;">
                    <option value="fixed" ${markupType === "fixed" ? "selected" : ""}>₦ Fixed</option>
                    <option value="percent" ${markupType === "percent" ? "selected" : ""}>% Pct</option>
                  </select>
                  <input type="number" min="0" step="0.01" class="store-inp-markup-val" value="${escapeHtml(String(displayMarkupVal))}" style="width:72px;">
                </div>
              </td>
              <td>
                <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
                  <label style="font-size:10px;color:#475569;margin:0;">Min ₦ <input type="number" min="1" step="1" class="store-inp-min-naira" value="${escapeHtml(String(minNaira))}" style="width:74px;"></label>
                  <label style="font-size:10px;color:#475569;margin:0;">Max ₦ <input type="number" min="1" step="1" class="store-inp-max-naira" value="${escapeHtml(String(maxNaira))}" style="width:88px;"></label>
                </div>
                <div style="font-size:10px;color:#637169;margin-top:2px;">Actual VTUGATE deduction recorded per order</div>
              </td>
              <td><input type="text" class="store-inp-sid" placeholder="e.g. 58" value="${escapeHtml(cfg.vtugate_service_id || "")}" style="width:95px;"></td>
              <td><input type="text" class="store-inp-vid" placeholder="N/A (Airtime)" value="" disabled style="width:115px;background:#f1f5f9;"></td>
              <td>
                <label style="display:flex;align-items:center;gap:6px;margin:0;font-weight:600;">
                  <input type="checkbox" class="store-inp-active" ${p.is_active ? "checked" : ""} style="width:auto;">
                  <span class="payment-badge ${p.is_active ? "active" : "pending"}">${p.is_active ? "On Sale" : "Paused"}</span>
                </label>
              </td>
              <td style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="payment-action" data-toggle-product-active="${escapeHtml(p.id)}" data-next-active="${p.is_active ? "false" : "true"}" style="background:${p.is_active ? "#b45309" : "#008751"}!important;">${p.is_active ? "Pause Sales" : "Resume Sales"}</button>
                <button type="button" class="payment-action" data-save-product="${escapeHtml(p.id)}">Save Changes</button>
              </td>
            </tr>
          `;
        }

        return `
          <tr data-product-row="${escapeHtml(p.id)}">
            <td>
              <strong>${escapeHtml(p.name)}</strong>
              <div style="font-size:11px;color:#637169;">${escapeHtml(p.slug)} · Premium: ${escapeHtml(durationLabel)}</div>
            </td>
            <td><input type="number" min="0" step="1" class="store-inp-price" value="${escapeHtml(koboToInputNaira(p.selling_price_kobo))}" style="width:95px;"></td>
            <td><input type="number" min="0" step="1" class="store-inp-cost" value="${escapeHtml(koboToInputNaira(cfg.provider_cost_kobo))}" style="width:95px;"></td>
            <td><input type="text" class="store-inp-sid" placeholder="service ID" value="${escapeHtml(cfg.vtugate_service_id || "")}" style="width:95px;"></td>
            <td><input type="text" class="store-inp-vid" placeholder="plan or product code" value="${escapeHtml(cfg.vtugate_plan_code || cfg.vtugate_product_code || "")}" style="width:115px;"></td>
            <td>
              <label style="display:flex;align-items:center;gap:6px;margin:0;font-weight:600;">
                <input type="checkbox" class="store-inp-active" ${p.is_active ? "checked" : ""} style="width:auto;">
                <span class="payment-badge ${p.is_active ? "active" : "pending"}">${p.is_active ? "On Sale" : "Paused"}</span>
              </label>
            </td>
            <td style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="payment-action" data-toggle-product-active="${escapeHtml(p.id)}" data-next-active="${p.is_active ? "false" : "true"}" style="background:${p.is_active ? "#b45309" : "#008751"}!important;">${p.is_active ? "Pause Sales" : "Resume Sales"}</button>
              <button type="button" class="payment-action" data-save-product="${escapeHtml(p.id)}">Save Changes</button>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-toggle-product-active]").forEach((btn) => {
      btn.addEventListener("click", () =>
        toggleProductAvailability(
          btn.getAttribute("data-toggle-product-active"),
          btn.getAttribute("data-next-active") === "true"
        )
      );
    });
    tbody.querySelectorAll("[data-save-product]").forEach((btn) => {
      btn.addEventListener("click", () => saveProductRow(btn.getAttribute("data-save-product")));
    });
    tbody.querySelectorAll("[data-review-plan]").forEach((btn) => {
      btn.addEventListener("click", () =>
        reviewVtugateDataPlan(
          btn.getAttribute("data-review-plan"),
          btn.getAttribute("data-review-action")
        )
      );
    });
  }

  async function searchOrdersFromBackend(searchTerm) {
    const seq = ++orderSearchSeq;
    const trimmed = String(searchTerm || "").trim();
    if (!trimmed) {
      storeState.searchOrders = null;
      storeState.errors.orders = null;
      renderOrdersTable();
      return;
    }

    try {
      const res = await invokeAdminAction({
        action: "list_orders",
        limit: 100,
        search: trimmed,
      });
      if (seq !== orderSearchSeq) return;
      storeState.errors.orders = null;
      storeState.searchOrders = Array.isArray(res?.orders) ? res.orders : [];
      renderOrdersTable();
    } catch (err) {
      if (seq !== orderSearchSeq) return;
      storeState.errors.orders = err?.message || "Failed to search orders.";
      renderOrdersTable();
    }
  }

  function onOrderSearchInput() {
    const search = String(document.getElementById("storeOrderSearch")?.value || "").trim();
    if (!search) {
      orderSearchSeq++;
      if (orderSearchTimer) {
        clearTimeout(orderSearchTimer);
        orderSearchTimer = null;
      }
      storeState.searchOrders = null;
      renderOrdersTable();
      return;
    }

    renderOrdersTable();
    if (orderSearchTimer) clearTimeout(orderSearchTimer);
    orderSearchTimer = setTimeout(() => {
      orderSearchTimer = null;
      searchOrdersFromBackend(search);
    }, 250);
  }

  function renderOrdersTable() {
    const tbody = document.getElementById("storeOrdersBody");
    if (!tbody) return;
    if (storeState.errors.orders) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-payments" style="color:#b91c1c;">Unable to load orders: ${escapeHtml(storeState.errors.orders)}</td></tr>`;
      return;
    }

    const search = String(document.getElementById("storeOrderSearch")?.value || "").trim().toLowerCase();
    const statusFilter = String(document.getElementById("storeOrderFilter")?.value || "").trim().toLowerCase();
    const sourceOrders = storeState.searchOrders !== null ? storeState.searchOrders : storeState.orders;

    const filtered = sourceOrders.filter((o) => {
      if (search) {
        const hay = `${o.order_reference} ${o.product_name_snapshot} ${o.user_id} ${o.delivery_email || ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (statusFilter === "pending_attention") {
        const needsRequery =
          o.payment_status !== "failed" &&
          ["pending", "vending", "vending_pending", "vending_failed", "manual_review"].includes(o.fulfilment_status);
        const needsWalletRefundRetry =
          (o.payment_method === "wallet" &&
            String(o.wallet_refund_status || "").startsWith("manual_review_")) ||
          (o.payment_method === "paystack" &&
            o.payment_status === "paid" &&
            o.fulfilment_status === "vending_failed" &&
            typeof o.is_test === "boolean" &&
            (String(o.wallet_refund_status || "").startsWith("manual_review_") ||
              o.wallet_refund_status === "not_applicable"));
        const needsEmailAction =
          o.payment_status === "paid" &&
          o.fulfilment_status === "fulfilled" &&
          ["failed", "sending"].includes(o.email_delivery_status);
        return needsRequery || needsWalletRefundRetry || needsEmailAction;
      }
      if (statusFilter && o.fulfilment_status !== statusFilter && o.payment_status !== statusFilter) {
        return false;
      }
      return true;
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-payments">No matching store orders.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((o) => {
        const canRequery =
          o.payment_status === "paid" &&
          ["vending_pending", "vending_failed", "manual_review"].includes(o.fulfilment_status);
        const canResendEmail =
          o.payment_status === "paid" &&
          o.fulfilment_status === "fulfilled" &&
          o.email_delivery_status === "failed";
        const canRecoverEmail =
          o.payment_status === "paid" &&
          o.fulfilment_status === "fulfilled" &&
          o.email_delivery_status === "sending";
        const attemptMs = o.email_last_attempt_at ? Date.parse(String(o.email_last_attempt_at)) : NaN;
        const isStaleSending =
          canRecoverEmail && Number.isFinite(attemptMs) && Date.now() - attemptMs >= 2 * 60 * 1000;
        const fulfilmentBadgeClass =
          o.fulfilment_status === "fulfilled"
            ? "active"
            : o.fulfilment_status === "vending_failed"
              ? "failed"
              : "pending";
        const emailStatusRaw = String(o.email_delivery_status || "pending").toLowerCase();
        const emailStatusLabel =
          emailStatusRaw === "sent"
            ? "Sent"
            : emailStatusRaw === "sending"
              ? isStaleSending
                ? "Sending (Stale)"
                : "Sending"
              : emailStatusRaw === "failed"
                ? "Failed"
                : "Pending";
        const emailBadgeClass =
          emailStatusRaw === "sent"
            ? "active"
            : emailStatusRaw === "failed" || isStaleSending
              ? "failed"
              : "pending";
        const emailErrorHtml = o.email_last_error
          ? `<div style="font-size:10px;color:#b91c1c;margin-top:2px;">${escapeHtml(String(o.email_last_error).slice(0, 140))}</div>`
          : "";
        const canRetryWalletRefund =
          (o.payment_method === "wallet" &&
            String(o.wallet_refund_status || "").startsWith("manual_review_")) ||
          (o.payment_method === "paystack" &&
            o.payment_status === "paid" &&
            o.fulfilment_status === "vending_failed" &&
            typeof o.is_test === "boolean" &&
            (String(o.wallet_refund_status || "").startsWith("manual_review_") ||
              o.wallet_refund_status === "not_applicable"));
        const actionBtnHtml = canRequery
          ? `<button type="button" class="payment-action" data-requery-order="${escapeHtml(o.id)}">Check Provider Delivery Status</button>`
          : canRetryWalletRefund
            ? `<button type="button" class="payment-action" data-retry-wallet-refund="${escapeHtml(o.id)}">${o.payment_method === "paystack" ? "Credit Store Wallet Refund" : "Retry Wallet Refund"}</button>`
            : canResendEmail
              ? `<button type="button" class="payment-action" data-resend-email="${escapeHtml(o.id)}">Retry Email</button>`
              : canRecoverEmail
                ? `<button type="button" class="payment-action" data-recover-email="${escapeHtml(o.id)}">Check Email Status</button>`
                : "—";
        const isAirtimeOrder =
          o.pin_delivery_status === "not_applicable" ||
          (o.face_value_kobo !== null && o.face_value_kobo !== undefined && Number(o.face_value_kobo) > 0);
        const deliveryLine = isAirtimeOrder
          ? `<div>In-Dashboard History</div>`
          : `<div>PIN: ${escapeHtml(o.pin_delivery_status)}</div>`;
        const emailBadgeHtml = isAirtimeOrder
          ? `<div style="margin-top:4px;"><span class="payment-badge">Email: N/A</span></div>`
          : `<div style="margin-top:4px;"><span class="payment-badge ${emailBadgeClass}">Email: ${escapeHtml(emailStatusLabel)}</span></div>`;
        const phoneLine = o.customer_phone
          ? `<div style="font-size:10px;color:#334155;">Phone: ${escapeHtml(o.customer_phone)}</div>`
          : "";
        const faceMarkupLine = isAirtimeOrder
          ? `<div style="font-size:10px;color:#637169;">Face: ${escapeHtml(formatKobo(o.face_value_kobo || 0))} · Markup: ${escapeHtml(formatKobo(o.markup_kobo || 0))}</div>`
          : "";
        const costProfitLine =
          o.payment_status === "paid" && o.provider_cost_kobo !== null && o.provider_cost_kobo !== undefined
            ? `<div style="font-size:10px;color:#0f172a;">Provider Cost: ${escapeHtml(formatKobo(o.provider_cost_kobo))} · Profit: ${escapeHtml(formatKobo(Number(o.product_amount_kobo || 0) - Number(o.provider_cost_kobo || 0)))}</div>`
            : "";
        const envClass = String(o.env_classification || "").trim().toUpperCase();
        const sandboxBadge =
          envClass === "SANDBOX_VERIFIED" || o.is_sandbox === true || o.wallet_is_test === true
            ? ' <span class="payment-badge pending" title="Confirmed sandbox/test record">Sandbox / Historical</span>'
            : envClass === "HISTORICAL_UNVERIFIED"
              ? ' <span class="payment-badge" style="background:#fef3c7;color:#92400e;" title="Historical order without environment flag">Historical / Unverified</span>'
              : envClass === "UNKNOWN"
                ? ' <span class="payment-badge" style="background:#f1f5f9;color:#475569;" title="Environment unknown">Unknown</span>'
                : "";

        return `
          <tr>
            <td><strong>${escapeHtml(o.order_reference)}</strong>${sandboxBadge}<div style="font-size:10px;color:#637169;">${escapeHtml(o.created_at)}</div></td>
            <td>
              ${escapeHtml(o.product_name_snapshot)}
              ${phoneLine}
              <div style="font-size:10px;color:#637169;">User: ${escapeHtml(o.user_id)}</div>
              <div style="font-size:10px;color:#334155;">Email: ${escapeHtml(o.delivery_email || "Account email (legacy)")}</div>
            </td>
            <td>${escapeHtml(formatKobo(o.product_amount_kobo))}${faceMarkupLine}<div style="font-size:10px;color:#637169;">Fee: ${escapeHtml(formatKobo(o.customer_paystack_fee_kobo))}</div>${costProfitLine}</td>
            <td>
              <span class="payment-badge ${escapeHtml(o.payment_status)}">${escapeHtml((o.payment_method || "paystack").toUpperCase())}: ${escapeHtml(o.payment_status)}</span>
              ${o.paystack_reference ? `<div style="font-size:10px;color:#637169;margin-top:2px;">Ref: ${escapeHtml(o.paystack_reference)}</div>` : ""}
              ${o.wallet_refund_status && o.wallet_refund_status !== "not_applicable" ? `<div style="font-size:10px;color:#92400e;margin-top:3px;">Refund: ${escapeHtml(o.wallet_refund_status)} · Destination: ExamPilot Store Wallet · Amount: ${escapeHtml(formatKobo(o.product_amount_kobo || 0))}${o.wallet_refunded_at ? ` · At: ${escapeHtml(o.wallet_refunded_at)}` : ""}${o.wallet_refund_review_reason ? ` · Reason: ${escapeHtml(String(o.wallet_refund_review_reason).slice(0, 120))}` : ""}</div>` : ""}
            </td>
            <td><span class="payment-badge ${fulfilmentBadgeClass}">Fulfil: ${escapeHtml(o.fulfilment_status)}</span></td>
            <td>
              ${deliveryLine}
              ${emailBadgeHtml}
              ${emailErrorHtml}
            </td>
            <td>${actionBtnHtml}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-requery-order]").forEach((btn) => {
      btn.addEventListener("click", () => requeryOrder(btn.getAttribute("data-requery-order"), btn));
    });
    tbody.querySelectorAll("[data-retry-wallet-refund]").forEach((btn) => {
      btn.addEventListener("click", () => retryWalletRefundOrder(btn.getAttribute("data-retry-wallet-refund"), btn));
    });
    tbody.querySelectorAll("[data-resend-email]").forEach((btn) => {
      btn.addEventListener("click", () => resendPinEmail(btn.getAttribute("data-resend-email"), btn));
    });
    tbody.querySelectorAll("[data-recover-email]").forEach((btn) => {
      btn.addEventListener("click", () => recoverPinEmail(btn.getAttribute("data-recover-email"), btn));
    });
  }

  function setLogsStatusMessage(msg, isError = false) {
    const el = document.getElementById("storeLogsStatusMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color = isError ? "#b91c1c" : "#15803d";
  }

  function syncStoreLogsFilterControls() {
    const tab = storeLogsState.tab;
    const statusEl = document.getElementById("storeLogsStatus");
    const catEl = document.getElementById("storeLogsCategory");
    const actEl = document.getElementById("storeLogsActionFilter");

    document.querySelectorAll("[data-store-log-tab]").forEach((btn) => {
      const isActive = btn.getAttribute("data-store-log-tab") === tab;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.style.background = isActive ? "#0e3b25" : "";
      btn.style.color = isActive ? "#ffffff" : "";
    });

    if (statusEl) {
      const prev = statusEl.value;
      const opts = LOG_TAB_STATUS_OPTIONS[tab] || [{ value: "", label: "All statuses" }];
      statusEl.innerHTML = opts
        .map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
        .join("");
      statusEl.value = opts.some((o) => o.value === prev) ? prev : "";
    }
    if (catEl) catEl.style.display = tab === "orders_fulfilment" ? "" : "none";
    if (actEl) actEl.style.display = tab === "admin_activity" ? "" : "none";
  }

  function renderStoreLogsTable() {
    const thead = document.getElementById("storeLogsThead");
    const tbody = document.getElementById("storeLogsBody");
    const pageInfo = document.getElementById("storeLogsPageInfo");
    const prevBtn = document.getElementById("storeLogsPrevBtn");
    const nextBtn = document.getElementById("storeLogsNextBtn");
    if (!thead || !tbody) return;

    const tab = storeLogsState.tab;
    const colsByTab = {
      all_activity: ["Timestamp", "Type", "Reference", "User / Actor", "Status", "Amount", "Summary"],
      orders_fulfilment: ["Timestamp", "Order Ref", "Product / Category", "Payment", "Fulfilment", "Email / PIN", "Amount"],
      payments_wallet: ["Timestamp", "Source", "Reference", "User ID", "Gross / Fee / Net", "Status", "Detail"],
      admin_activity: ["Timestamp", "Actor ID", "Action", "Target", "Details"],
      technical_logs: ["Timestamp", "Source", "Event", "Reference", "Status", "Summary"],
    };
    const headers = colsByTab[tab] || colsByTab.all_activity;
    thead.innerHTML = `<tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>`;

    if (storeLogsState.loading) {
      tbody.innerHTML = `<tr><td colspan="${headers.length}" class="empty-payments">Loading logs...</td></tr>`;
    } else if (!storeLogsState.items.length) {
      tbody.innerHTML = `<tr><td colspan="${headers.length}" class="empty-payments">No matching log records found.</td></tr>`;
    } else {
      tbody.innerHTML = storeLogsState.items
        .map((item) => {
          const sandboxBadge = item.is_sandbox === true || item.is_test === true
            ? ' <span style="display:inline-block;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:#fef2f2;color:#b91c1c;">Sandbox / Historical</span>'
            : "";
          if (tab === "orders_fulfilment") {
            return `
              <tr>
                <td style="font-size:11px;">${escapeHtml(item.timestamp)}</td>
                <td><strong>${escapeHtml(item.order_reference)}</strong>${sandboxBadge}<div style="font-size:10px;color:#637169;">${escapeHtml(item.user_id)}</div></td>
                <td>${escapeHtml(item.product_name)}<div style="font-size:10px;color:#637169;">${escapeHtml(item.category)}</div></td>
                <td><span class="payment-badge ${escapeHtml(item.payment_status)}">${escapeHtml(String(item.payment_method || "paystack").toUpperCase())}: ${escapeHtml(item.payment_status)}</span></td>
                <td><span class="payment-badge">${escapeHtml(item.fulfilment_status)}</span>${item.wallet_refund_status && item.wallet_refund_status !== "not_applicable" ? `<div style="font-size:10px;color:#92400e;">Refund: ${escapeHtml(item.wallet_refund_status)}</div>` : ""}</td>
                <td style="font-size:11px;">Email: ${escapeHtml(item.email_delivery_status)}<br>PIN: ${escapeHtml(item.pin_delivery_status)}</td>
                <td>${escapeHtml(formatKobo(item.amount_kobo || 0))}</td>
              </tr>
            `;
          }
          if (tab === "payments_wallet") {
            const retryHtml =
              item.source === "wallet_paystack_intent" && item.status === "manual_review" && item.reference
                ? ` <button type="button" class="btn-outline" style="padding:2px 8px;font-size:11px;margin-left:6px;" data-retry-paystack-intent-ref="${escapeHtml(item.reference)}">Retry Credit</button>`
                : "";
            return `
              <tr>
                <td style="font-size:11px;">${escapeHtml(item.timestamp)}</td>
                <td>${escapeHtml(item.source)}</td>
                <td><strong>${escapeHtml(item.reference || "—")}</strong>${sandboxBadge}${item.provider_id ? `<div style="font-size:10px;color:#637169;">${escapeHtml(item.provider_id)}</div>` : ""}</td>
                <td style="font-size:11px;">${escapeHtml(item.user_id || "—")}</td>
                <td style="font-size:11px;">Gross: ${escapeHtml(formatKobo(item.gross_amount_kobo || 0))}<br>Fee: ${escapeHtml(formatKobo(item.fee_kobo || 0))} · Net: ${escapeHtml(formatKobo(item.net_amount_kobo || 0))}</td>
                <td><span class="payment-badge">${escapeHtml(item.status)}</span></td>
                <td style="font-size:11px;">${escapeHtml(item.detail || "—")}${retryHtml}</td>
              </tr>
            `;
          }
          if (tab === "admin_activity") {
            const detailText = item.new_state ? JSON.stringify(item.new_state).slice(0, 140) : "—";
            return `
              <tr>
                <td style="font-size:11px;">${escapeHtml(item.timestamp)}</td>
                <td style="font-size:11px;">${escapeHtml(item.actor_user_id || "system")}</td>
                <td><strong>${escapeHtml(item.action)}</strong>${sandboxBadge}</td>
                <td style="font-size:11px;">${escapeHtml(item.entity_type)} (${escapeHtml(item.entity_id)})</td>
                <td style="font-size:11px;color:#637169;">${escapeHtml(detailText)}</td>
              </tr>
            `;
          }
          if (tab === "technical_logs") {
            return `
              <tr>
                <td style="font-size:11px;">${escapeHtml(item.timestamp)}</td>
                <td>${escapeHtml(item.source)}</td>
                <td>${escapeHtml(item.event_type)}</td>
                <td style="font-size:11px;">${escapeHtml(item.reference || "—")}</td>
                <td><span class="payment-badge">${escapeHtml(item.status)}</span></td>
                <td style="font-size:11px;">${escapeHtml(item.summary || "—")}</td>
              </tr>
            `;
          }
          const allRetryHtml =
            item.activity_type === "wallet_paystack_intent" && item.status === "manual_review" && item.reference
              ? ` <button type="button" class="btn-outline" style="padding:2px 8px;font-size:11px;margin-left:6px;" data-retry-paystack-intent-ref="${escapeHtml(item.reference)}">Retry Credit</button>`
              : "";
          return `
            <tr>
              <td style="font-size:11px;">${escapeHtml(item.timestamp)}</td>
              <td>${escapeHtml(item.activity_type)}</td>
              <td style="font-size:11px;"><strong>${escapeHtml(item.reference || "—")}</strong>${sandboxBadge}</td>
              <td style="font-size:11px;">${escapeHtml(item.user_id || "system")}</td>
              <td><span class="payment-badge">${escapeHtml(item.status)}</span></td>
              <td>${item.amount_kobo !== null && item.amount_kobo !== undefined ? escapeHtml(formatKobo(item.amount_kobo)) : "—"}</td>
              <td style="font-size:11px;">${escapeHtml(item.summary || "—")}${allRetryHtml}</td>
            </tr>
          `;
        })
        .join("");
    }

    if (pageInfo) {
      const pageNum = storeLogsState.cursorStack.length + 1;
      const moreTxt = storeLogsState.hasMore ? "More records available" : "End of results";
      pageInfo.textContent = `Page ${pageNum} · ${storeLogsState.items.length} item(s) · ${moreTxt}`;
    }
    if (prevBtn) prevBtn.disabled = storeLogsState.loading || storeLogsState.cursorStack.length === 0;
    if (nextBtn) nextBtn.disabled = storeLogsState.loading || !storeLogsState.hasMore || !storeLogsState.nextCursor;
  }

  async function fetchStoreLogsPage(cursor = null) {
    const seq = ++storeLogsState.requestSeq;
    storeLogsState.loading = true;
    setLogsStatusMessage("");
    renderStoreLogsTable();
    try {
      const search = String(document.getElementById("storeLogsSearch")?.value || "").trim();
      const dateFrom = String(document.getElementById("storeLogsDateFrom")?.value || "").trim();
      const dateToRaw = String(document.getElementById("storeLogsDateTo")?.value || "").trim();
      const dateTo = dateToRaw ? `${dateToRaw}T23:59:59.999Z` : "";
      const status = String(document.getElementById("storeLogsStatus")?.value || "").trim();
      const category = String(document.getElementById("storeLogsCategory")?.value || "").trim();
      const actionFilter = String(document.getElementById("storeLogsActionFilter")?.value || "").trim();

      const payload = {
        action: "list_store_logs",
        tab: storeLogsState.tab,
        limit: 25,
        ...(cursor ? { cursor } : {}),
        ...(search ? { search } : {}),
        ...(dateFrom ? { date_from: dateFrom } : {}),
        ...(dateTo ? { date_to: dateTo } : {}),
        ...(status ? { status } : {}),
        ...(storeLogsState.tab === "orders_fulfilment" && category ? { category } : {}),
        ...(storeLogsState.tab === "admin_activity" && actionFilter ? { action_filter: actionFilter } : {}),
      };

      const res = await invokeAdminAction(payload);
      if (seq !== storeLogsState.requestSeq) return;
      storeLogsState.currentCursor = cursor;
      storeLogsState.items = Array.isArray(res.items) ? res.items : [];
      storeLogsState.hasMore = Boolean(res.pagination?.has_more);
      storeLogsState.nextCursor = res.pagination?.next_cursor || null;
    } catch (err) {
      if (seq !== storeLogsState.requestSeq) return;
      storeLogsState.items = [];
      storeLogsState.hasMore = false;
      storeLogsState.nextCursor = null;
      setLogsStatusMessage(err?.message || "Failed to load Store logs.", true);
    } finally {
      if (seq === storeLogsState.requestSeq) {
        storeLogsState.loading = false;
        renderStoreLogsTable();
      }
    }
  }

  function openLogsModal() {
    const modal = document.getElementById("storeLogsModal");
    if (!modal) return;
    if (!modal.dataset.boundTabs) {
      modal.dataset.boundTabs = "1";
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeLogsModal();
        const retryBtn = e.target?.closest?.("[data-retry-paystack-intent-ref]");
        if (retryBtn && !retryBtn.disabled) {
          const ref = retryBtn.getAttribute("data-retry-paystack-intent-ref");
          if (ref) retryPaystackWalletIntent(ref, retryBtn);
        }
      });
      modal.querySelectorAll("[data-store-log-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const nextTab = btn.getAttribute("data-store-log-tab") || "all_activity";
          if (storeLogsState.loading) return;
          storeLogsState.tab = nextTab;
          storeLogsState.cursorStack = [];
          storeLogsState.currentCursor = null;
          storeLogsState.nextCursor = null;
          syncStoreLogsFilterControls();
          fetchStoreLogsPage(null);
        });
      });
    }
    storeLogsState.cursorStack = [];
    storeLogsState.currentCursor = null;
    storeLogsState.nextCursor = null;
    syncStoreLogsFilterControls();
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
    fetchStoreLogsPage(null);
  }

  function closeLogsModal() {
    const modal = document.getElementById("storeLogsModal");
    if (!modal) return;
    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");
  }

  function applyLogsFilters() {
    if (storeLogsState.loading) return;
    storeLogsState.cursorStack = [];
    storeLogsState.currentCursor = null;
    storeLogsState.nextCursor = null;
    fetchStoreLogsPage(null);
  }

  function resetLogsFilters() {
    if (storeLogsState.loading) return;
    ["storeLogsSearch", "storeLogsDateFrom", "storeLogsDateTo", "storeLogsStatus", "storeLogsCategory", "storeLogsActionFilter"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    applyLogsFilters();
  }

  function refreshLogs() {
    if (storeLogsState.loading) return;
    fetchStoreLogsPage(storeLogsState.currentCursor);
  }

  function nextLogsPage() {
    if (storeLogsState.loading || !storeLogsState.hasMore || !storeLogsState.nextCursor) return;
    storeLogsState.cursorStack.push(storeLogsState.currentCursor);
    fetchStoreLogsPage(storeLogsState.nextCursor);
  }

  function prevLogsPage() {
    if (storeLogsState.loading || storeLogsState.cursorStack.length === 0) return;
    const prevCursor = storeLogsState.cursorStack.pop() || null;
    fetchStoreLogsPage(prevCursor);
  }

  function setWalletStatusMessage(msg, isError = false) {
    const el = document.getElementById("examStoreWalletStatusMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color = isError ? "#b91c1c" : "#15803d";
  }

  function renderWalletSummary() {
    const s = storeState.walletSummary || {};
    const sb = s.sandbox_summary || {};
    const set = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    set("walletStatLiability", formatKobo(s.total_balance_kobo || 0));
    const sbWalletCount = Number(sb.active_wallets || 0) + Number(sb.frozen_wallets || 0);
    const sbWalletNote =
      sbWalletCount > 0 || Number(sb.total_balance_kobo || 0) > 0
        ? ` · Sandbox / Historical: ${sbWalletCount} (${formatKobo(sb.total_balance_kobo || 0)})`
        : "";
    set("walletStatActiveCount", `${Number(s.active_wallets || 0)} active${sbWalletNote}`);
    set("walletStatCredited", formatKobo(s.total_net_credited_kobo || 0));
    const sbDepNote =
      Number(sb.credited_deposits || 0) > 0 || Number(sb.paystack_credited_intents || 0) > 0
        ? ` · Sandbox: ${Number(sb.credited_deposits || 0)} bank (${formatKobo(sb.total_net_credited_kobo || 0)}), ${Number(sb.paystack_credited_intents || 0)} Paystack (${formatKobo(sb.paystack_credited_kobo || 0)})`
        : "";
    set("walletStatCreditedCount", `${Number(s.credited_deposits || 0)} deposits${sbDepNote}`);
    set("walletStatReview", String(Number(s.manual_review_deposits || 0)));
    set("walletStatFrozen", String(Number(s.frozen_wallets || 0)));
    set("walletStatRefunds", String(Number(s.pending_refund_obligations || 0)));
    set("walletStatRecovery", formatKobo(s.total_outstanding_recovery_kobo || 0));
  }

  function renderWalletsTable() {
    const tbody = document.getElementById("storeWalletsBody");
    if (!tbody) return;
    const search = String(document.getElementById("storeWalletSearch")?.value || "").trim().toLowerCase();
    const rows = (storeState.wallets || []).filter((w) => {
      if (!search) return true;
      const va = w.virtual_account || {};
      return `${w.user_id} ${va.account_number || ""} ${va.bank_name || ""}`.toLowerCase().includes(search);
    });
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-payments">No matching student wallets.</td></tr>`;
      return;
    }
    tbody.innerHTML = rows
      .map((w) => {
        const va = w.virtual_account;
        const vaHtml = va
          ? `<strong>${escapeHtml(va.account_number)}</strong><div style="font-size:11px;color:#637169;">${escapeHtml(va.bank_name)}${va.is_test ? " (Test)" : ""}</div>`
          : `<span style="font-size:11px;color:#637169;">Not created</span>`;
        const isFrozen = w.status === "frozen";
        return `
          <tr>
            <td style="font-size:11px;"><strong>${escapeHtml(w.user_id)}</strong></td>
            <td>
              <strong>${escapeHtml(formatKobo(w.balance_kobo))}</strong>
              <span style="font-size:10px;color:#637169;margin-left:4px;">${w.is_test === true ? "(Sandbox / Historical)" : w.is_test === false ? "(Live)" : "(Unknown)"}</span>
              ${Number(w.outstanding_recovery_kobo || 0) > 0 ? `<div style="font-size:10px;color:#b91c1c;">Recovery: ${escapeHtml(formatKobo(w.outstanding_recovery_kobo))}</div>` : ""}
            </td>
            <td>${vaHtml}</td>
            <td>
              <span class="payment-badge ${isFrozen ? "failed" : "active"}">${escapeHtml(w.status)}</span>
              ${w.frozen_reason ? `<div style="font-size:10px;color:#b91c1c;">${escapeHtml(w.frozen_reason)}</div>` : ""}
            </td>
            <td>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${va ? `<button type="button" class="payment-action" data-reconcile-wallet="${escapeHtml(w.user_id)}">Reconcile</button>` : ""}
                <button type="button" class="payment-action" data-toggle-freeze="${escapeHtml(w.user_id)}" data-next-freeze="${isFrozen ? "unfreeze" : "freeze"}">${isFrozen ? "Unfreeze" : "Freeze"}</button>
                <button type="button" class="payment-action" data-adjust-wallet="${escapeHtml(w.user_id)}">Adjust</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-reconcile-wallet]").forEach((btn) => {
      btn.addEventListener("click", () => reconcileStudentWallet(btn.getAttribute("data-reconcile-wallet"), btn));
    });
    tbody.querySelectorAll("[data-toggle-freeze]").forEach((btn) => {
      btn.addEventListener("click", () =>
        toggleFreezeWallet(btn.getAttribute("data-toggle-freeze"), btn.getAttribute("data-next-freeze") === "freeze", btn)
      );
    });
    tbody.querySelectorAll("[data-adjust-wallet]").forEach((btn) => {
      btn.addEventListener("click", () => adjustStudentWallet(btn.getAttribute("data-adjust-wallet"), btn));
    });
  }

  function renderDepositsTable() {
    const tbody = document.getElementById("storeDepositsBody");
    if (!tbody) return;
    const search = String(document.getElementById("storeDepositSearch")?.value || "").trim().toLowerCase();
    const filter = String(document.getElementById("storeDepositFilter")?.value || "").trim().toLowerCase();
    const rows = (storeState.walletDeposits || []).filter((d) => {
      if (filter && d.status !== filter) return false;
      if (search) {
        const hay = `${d.provider_reference} ${d.provider_payment_id} ${d.user_id}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-payments">No matching wallet deposits.</td></tr>`;
      return;
    }
    tbody.innerHTML = rows
      .map((d) => {
        const envBadge =
          d.is_test === true || d.is_sandbox === true
            ? ' <span class="payment-badge pending" title="Confirmed sandbox/test deposit">Sandbox / Historical</span>'
            : d.is_test === false
              ? ' <span class="payment-badge active" title="Production deposit">Production</span>'
              : ' <span class="payment-badge" title="Environment unknown">Unknown</span>';
        return `
        <tr>
          <td><strong>${escapeHtml(d.provider_reference)}</strong>${envBadge}<div style="font-size:10px;color:#637169;">${escapeHtml(d.provider_payment_id)}</div></td>
          <td style="font-size:11px;">${escapeHtml(d.user_id)}</td>
          <td>
            <strong>Net: ${escapeHtml(formatKobo(d.net_amount_kobo))}</strong>
            <div style="font-size:10px;color:#637169;">Gross: ${escapeHtml(formatKobo(d.gross_amount_kobo))} · Fee: ${escapeHtml(formatKobo(d.provider_fee_kobo))}</div>
          </td>
          <td><span class="payment-badge ${d.status === "credited" ? "active" : d.status === "manual_review" ? "pending" : "failed"}">${escapeHtml(d.status)}</span></td>
          <td style="font-size:11px;">${escapeHtml(d.review_reason || d.created_at)}</td>
        </tr>
      `;
      })
      .join("");
  }

  async function reconcileStudentWallet(userId, btn) {
    if (!userId) return;
    if (btn) btn.disabled = true;
    setWalletStatusMessage(`Reconciling deposits for ${userId}...`);
    try {
      const res = await invokeAdminAction({ action: "reconcile_wallet_account", user_id: userId });
      await loadExamStoreAdmin();
      setWalletStatusMessage(
        `Reconciled ${Number(res.checked || 0)} payment(s): ${Number(res.credited_count || 0)} credited, ${Number(res.manual_review_count || 0)} manual review.`
      );
    } catch (err) {
      setWalletStatusMessage(err?.message || "Reconciliation failed.", true);
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function toggleFreezeWallet(userId, shouldFreeze, btn) {
    if (walletFreezeInFlight) return;
    const reason = window.prompt(
      shouldFreeze ? "Enter mandatory reason to freeze this wallet:" : "Enter mandatory reason to unfreeze this wallet:"
    );
    if (!reason || !reason.trim()) return;
    walletFreezeInFlight = true;
    if (btn) btn.disabled = true;
    setWalletStatusMessage(shouldFreeze ? "Freezing wallet..." : "Unfreezing wallet...");
    try {
      await invokeAdminAction({
        action: shouldFreeze ? "freeze_wallet" : "unfreeze_wallet",
        user_id: userId,
        reason: reason.trim(),
      });
      await loadExamStoreAdmin();
      setWalletStatusMessage(`Wallet ${shouldFreeze ? "frozen" : "unfrozen"} successfully.`);
    } catch (err) {
      setWalletStatusMessage(err?.message || "Could not update wallet status.", true);
    } finally {
      walletFreezeInFlight = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function adjustStudentWallet(userId, btn) {
    if (walletAdjustInFlight) return;
    const dir = String(window.prompt("Direction ('credit' or 'debit'):", "credit") || "").trim().toLowerCase();
    if (dir !== "credit" && dir !== "debit") return;
    const naira = Number(window.prompt("Amount in Naira (e.g. 500):") || "");
    if (!Number.isFinite(naira) || naira <= 0) {
      setWalletStatusMessage("Invalid adjustment amount.", true);
      return;
    }
    const reason = String(window.prompt("Mandatory adjustment reason:") || "").trim();
    if (!reason) {
      setWalletStatusMessage("Adjustment reason is mandatory.", true);
      return;
    }
    const amountKobo = Math.round(naira * 100);
    const signature = `${userId}|${dir}|${amountKobo}|${reason}`;
    if (!pendingWalletAdjustment || pendingWalletAdjustment.signature !== signature) {
      pendingWalletAdjustment = {
        signature,
        idempotencyKey: `adm_${userId}_${Date.now()}`,
      };
    }
    const idempotencyKey = pendingWalletAdjustment.idempotencyKey;

    walletAdjustInFlight = true;
    if (btn) btn.disabled = true;
    setWalletStatusMessage("Applying wallet adjustment...");
    try {
      const res = await invokeAdminAction({
        action: "adjust_wallet",
        user_id: userId,
        direction: dir,
        amount_kobo: amountKobo,
        reason,
        idempotency_key: idempotencyKey,
      });
      pendingWalletAdjustment = null;
      await loadExamStoreAdmin();
      setWalletStatusMessage(`Adjustment applied. New balance: ${formatKobo(res.balance_kobo || 0)}.`);
    } catch (err) {
      setWalletStatusMessage(err?.message || "Wallet adjustment failed.", true);
    } finally {
      walletAdjustInFlight = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function retryPaystackWalletIntent(reference, btn) {
    const reason = String(window.prompt(`Enter reason for retrying Paystack wallet intent (${reference}):`) || "").trim();
    if (!reason) return;
    if (btn) btn.disabled = true;
    setStoreLogsStatus("Re-verifying Paystack payment and retrying credit...");
    try {
      const res = await invokeAdminAction({
        action: "retry_paystack_wallet_intent",
        reference,
        reason,
      });
      await fetchStoreLogsPage(storeLogsState.currentCursor);
      await loadExamStoreAdmin();
      setStoreLogsStatus(
        res.credited
          ? `Paystack deposit credited (${formatKobo(res.credited_amount_kobo || 0)}).`
          : `Retry completed with status: ${res.status || res.code || "manual_review"}${res.review_reason ? ` (${res.review_reason})` : ""}.`,
        !res.credited && res.status !== "manual_review"
      );
    } catch (err) {
      setStoreLogsStatus(err?.message || "Paystack intent retry failed.", true);
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function retryWalletRefundOrder(orderId, btn) {
    const reason = String(window.prompt("Enter reason for retrying wallet refund:") || "").trim();
    if (!reason) return;
    if (btn) btn.disabled = true;
    setWalletStatusMessage("Retrying wallet refund...");
    try {
      const res = await invokeAdminAction({ action: "retry_wallet_refund", order_id: orderId, reason });
      await loadExamStoreAdmin();
      setWalletStatusMessage(
        res.success ? "Wallet refund completed." : `Refund requires attention: ${res.code || res.wallet_refund_status}`,
        !res.success
      );
    } catch (err) {
      setWalletStatusMessage(err?.message || "Refund retry failed.", true);
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  function renderAll() {
    renderSummary();
    renderSettingsForm();
    renderProductsTable();
    renderConflictsTable();
    renderOrdersTable();
    renderWalletSummary();
    renderWalletsTable();
    renderDepositsTable();
  }

  function setConflictStatusMessage(msg, isError = false) {
    const el = document.getElementById("examStoreConflictStatusMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color = isError ? "#b91c1c" : "#006b40";
  }

  function renderConflictsTable() {
    const tbody = document.getElementById("storeConflictsBody");
    if (!tbody) return;
    if (storeState.errors.conflicts) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-payments" style="color:#b91c1c;">Unable to load conflicts: ${escapeHtml(storeState.errors.conflicts)}</td></tr>`;
      return;
    }
    const statusFilter = String(document.getElementById("storeConflictStatusFilter")?.value ?? "open").trim().toLowerCase();
    const rows = (storeState.conflicts || []).filter((c) =>
      statusFilter ? String(c.resolution_status || "").toLowerCase() === statusFilter : true
    );
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-payments">No VTUGATE plan conflicts match the selected filter.</td></tr>`;
      return;
    }

    const prodById = new Map((storeState.products || []).map((p) => [String(p.id), p]));
    tbody.innerHTML = rows
      .map((c) => {
        const existing = c.existing_product_id ? prodById.get(String(c.existing_product_id)) : null;
        const eCfg = existing?.admin_config || {};
        const isOpen = String(c.resolution_status || "") === "open";
        const netLabel = String(c.conflicting_network || "").toLowerCase() === "etisalat"
          ? "9MOBILE"
          : String(c.conflicting_network || "").toUpperCase();
        const firstSeen = c.first_seen_at ? new Date(c.first_seen_at).toLocaleString() : "—";
        const lastSeen = c.last_seen_at ? new Date(c.last_seen_at).toLocaleString() : "—";
        const resolvedAt = c.resolved_at ? new Date(c.resolved_at).toLocaleString() : "";
        return `
          <tr data-conflict-row="${escapeHtml(c.id)}">
            <td>
              <div style="font-weight:700;">${escapeHtml(c.conflict_reason || "cross_parent_purchase_identity_conflict")}</div>
              <div style="font-size:11px;color:#475569;">Code: ${escapeHtml(c.plan_code || "")}</div>
              <div style="font-size:10px;color:#64748b;">FP: ${escapeHtml(String(c.conflict_fingerprint || "").slice(0, 12))}</div>
            </td>
            <td>
              <div style="font-weight:600;">${escapeHtml(existing?.name || c.existing_product_slug_snapshot || "(Deleted product)")}</div>
              <div style="font-size:11px;color:#475569;">
                Parent: ${escapeHtml(String(eCfg.vtugate_parent_service_id ?? "—"))} ·
                Plan: ${escapeHtml(String(eCfg.vtugate_plan_service_id ?? "—"))} ·
                Cand: ${escapeHtml(String(eCfg.vtugate_candidate_service_id ?? "—"))} ·
                Verified: ${escapeHtml(String(eCfg.vtugate_service_id ?? "—"))}
              </div>
            </td>
            <td>
              <div style="font-weight:600;">${escapeHtml(c.conflicting_catalog_name || "")}</div>
              <div style="font-size:11px;color:#475569;">
                ${escapeHtml(netLabel)} · ${escapeHtml(String(c.conflicting_data_type || ""))} ·
                Parent: ${escapeHtml(String(c.conflicting_parent_service_id ?? "—"))} ·
                Plan: ${escapeHtml(String(c.conflicting_plan_service_id ?? "—"))} ·
                Cand: ${escapeHtml(String(c.candidate_service_id ?? "—"))}
              </div>
            </td>
            <td>
              <div>Cost: <strong>${escapeHtml(formatKobo(Number(c.conflicting_provider_cost_kobo || 0)))}</strong></div>
              <div style="font-size:11px;color:#475569;">Size: ${escapeHtml(c.conflicting_size_label || "—")} · Validity: ${escapeHtml(c.conflicting_validity_label || "—")}</div>
            </td>
            <td>
              <span class="payment-badge ${isOpen ? "pending" : "active"}">${escapeHtml(c.resolution_status || "open")}</span>
              <div style="font-size:10px;color:#64748b;margin-top:3px;">First: ${escapeHtml(firstSeen)}<br>Last: ${escapeHtml(lastSeen)}${resolvedAt ? `<br>Resolved: ${escapeHtml(resolvedAt)}` : ""}</div>
            </td>
            <td>
              ${
                isOpen
                  ? `<div style="display:flex;gap:4px;flex-wrap:wrap;">
                      <button type="button" class="payment-action" data-resolve-conflict="${escapeHtml(c.id)}" data-resolution-action="keep_existing" style="background:#0f766e!important;">Keep Existing</button>
                      <button type="button" class="payment-action" data-resolve-conflict="${escapeHtml(c.id)}" data-resolution-action="replace" style="background:#b45309!important;">Replace</button>
                      <button type="button" class="payment-action" data-resolve-conflict="${escapeHtml(c.id)}" data-resolution-action="ignore" style="background:#475569!important;">Ignore</button>
                    </div>`
                  : `<span style="font-size:11px;color:#64748b;">Resolved</span>`
              }
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-resolve-conflict]").forEach((btn) => {
      btn.addEventListener("click", () =>
        resolveVtugateConflict(
          btn.getAttribute("data-resolve-conflict"),
          btn.getAttribute("data-resolution-action")
        )
      );
    });
  }

  async function reviewVtugateDataPlan(productId, reviewAction) {
    if (!productId || !reviewAction || reviewActionInFlight) return;
    const row = document.querySelector(`[data-product-row="${CSS.escape(productId)}"]`);
    const note = String(row?.querySelector(".store-inp-review-note")?.value || "").trim();
    const payload = {
      action: "review_vtugate_data_plan",
      product_id: productId,
      review_action: reviewAction,
    };
    if (reviewAction === "approve") {
      const verifiedSid = Number(row?.querySelector(".store-inp-verified-sid")?.value || 0);
      if (!Number.isInteger(verifiedSid) || verifiedSid <= 0) {
        setProductStatusMessage("Enter a positive integer Verified Purchase Service ID before approving.", true);
        return;
      }
      payload.verified_service_id = verifiedSid;
    }
    if (note) {
      payload.review_reason = note;
      payload.eligibility_metadata = { note };
    }

    reviewActionInFlight = true;
    const buttons = row ? Array.from(row.querySelectorAll("[data-review-plan]")) : [];
    buttons.forEach((b) => { b.disabled = true; });
    setProductStatusMessage(`Submitting ${reviewAction} review...`);
    try {
      const res = await invokeAdminAction(payload);
      await loadExamStoreAdmin();
      setProductStatusMessage(
        `Plan ${escapeHtml(reviewAction)} completed (${res?.new_state?.vtugate_plan_status || reviewAction}). Product remains inactive until explicitly enabled.`
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Failed to review VTUGATE data plan.", true);
    } finally {
      reviewActionInFlight = false;
      buttons.forEach((b) => { if (b.isConnected) b.disabled = false; });
    }
  }

  async function resolveVtugateConflict(conflictId, resolutionAction) {
    if (!conflictId || !resolutionAction || conflictActionInFlight) return;
    const row = document.querySelector(`[data-conflict-row="${CSS.escape(conflictId)}"]`);
    const buttons = row ? Array.from(row.querySelectorAll("[data-resolve-conflict]")) : [];
    conflictActionInFlight = true;
    buttons.forEach((b) => { b.disabled = true; });
    setConflictStatusMessage(`Resolving conflict (${resolutionAction})...`);
    try {
      const res = await invokeAdminAction({
        action: "resolve_vtugate_conflict",
        conflict_id: conflictId,
        resolution_action: resolutionAction,
      });
      await loadExamStoreAdmin();
      setConflictStatusMessage(
        `Conflict resolved (${res?.new_state?.resolution_status || resolutionAction}).`
      );
    } catch (err) {
      setConflictStatusMessage(err?.message || "Failed to resolve VTUGATE conflict.", true);
    } finally {
      conflictActionInFlight = false;
      buttons.forEach((b) => { if (b.isConnected) b.disabled = false; });
    }
  }

  async function toggleProductAvailability(productId, nextActive) {
    if (!productId) return;
    const row = document.querySelector(`[data-product-row="${CSS.escape(productId)}"]`);
    const toggleBtn = row?.querySelector("[data-toggle-product-active]");
    const prevLabel = toggleBtn ? toggleBtn.textContent : "";

    if (nextActive) {
      const product = storeState.products.find((p) => String(p.id) === String(productId));
      if (isDataBundleProduct(product)) {
        const cfg = product?.admin_config || {};
        const costKobo = Number(cfg.provider_cost_kobo || 0);
        const overrideKobo = Number(cfg.vtugate_manual_override_kobo || 0);
        const markupType = cfg.markup_type === "percent" ? "percent" : "fixed";
        const markupVal = Number(cfg.markup_value || 0);
        const effectiveKobo =
          overrideKobo > 0
            ? overrideKobo
            : costKobo + (markupType === "percent" ? Math.round((costKobo * markupVal) / 100) : Math.round(markupVal));
        const guard = getDataBundleActivationGuard(product, cfg, effectiveKobo);
        if (!guard.allowed) {
          setProductStatusMessage(guard.reason, true);
          return;
        }
      } else if (!isAirtimeProduct(product)) {
        const savedPriceKobo = Number(product?.selling_price_kobo);
        const priceInputEl = row?.querySelector(".store-inp-price");
        const inputPriceKobo = priceInputEl ? inputNairaToKobo(priceInputEl.value) : savedPriceKobo;

        if (
          !Number.isFinite(savedPriceKobo) ||
          savedPriceKobo <= 0 ||
          inputPriceKobo === null ||
          inputPriceKobo <= 0
        ) {
          setProductStatusMessage(
            "Set a Student Price greater than ₦0 and save changes before resuming sales.",
            true
          );
          return;
        }
      }
    }

    if (toggleBtn) {
      toggleBtn.disabled = true;
      toggleBtn.textContent = "Saving...";
    }
    setProductStatusMessage(nextActive ? "Enabling product sales..." : "Pausing product sales...");

    try {
      await invokeAdminAction({
        action: "update_product",
        product_id: productId,
        is_active: Boolean(nextActive),
      });
      await loadExamStoreAdmin();
      setProductStatusMessage(
        nextActive
          ? "Product sales resumed and recorded in the audit log."
          : "Product sales paused and recorded in the audit log."
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not update product sales status. Please try again.", true);
    } finally {
      if (toggleBtn && toggleBtn.isConnected) {
        toggleBtn.disabled = false;
        toggleBtn.textContent = prevLabel;
      }
    }
  }

  async function saveProductRow(productId) {
    const row = document.querySelector(`[data-product-row="${CSS.escape(productId)}"]`);
    if (!row) return;

    const saveBtn = row.querySelector("[data-save-product]");
    const prevLabel = saveBtn ? saveBtn.textContent : "Save Changes";

    const product = storeState.products.find((p) => String(p.id) === String(productId));
    const rowCat = row.getAttribute("data-product-category");
    const isAirtime = rowCat === "airtime" || isAirtimeProduct(product);
    const isDataBundle = rowCat === "data_bundle" || isDataBundleProduct(product);
    const vtugateServiceIdRaw = String(row.querySelector(".store-inp-sid")?.value || "").trim();
    const vtugateServiceId = vtugateServiceIdRaw ? Number(vtugateServiceIdRaw) : null;
    const isActive = Boolean(row.querySelector(".store-inp-active")?.checked);

    let updatePayload;
    if (isDataBundle) {
      const sellingPriceKobo = inputNairaToKobo(row.querySelector(".store-inp-price")?.value ?? 0);
      const providerCostKobo = inputNairaToKobo(row.querySelector(".store-inp-cost")?.value ?? 0);
      const markupType = row.querySelector(".store-inp-markup-type")?.value === "percent" ? "percent" : "fixed";
      const rawMarkup = Number(row.querySelector(".store-inp-markup-val")?.value ?? 0);

      if (sellingPriceKobo === null || providerCostKobo === null || providerCostKobo <= 0) {
        setProductStatusMessage("Provider cost must be greater than ₦0, and override price must be ₦0 or higher.", true);
        return;
      }
      if (!Number.isFinite(rawMarkup) || rawMarkup < 0) {
        setProductStatusMessage("Please enter a valid markup value (0 or higher).", true);
        return;
      }
      if (sellingPriceKobo > 0 && sellingPriceKobo < providerCostKobo) {
        setProductStatusMessage("Manual selling price cannot be below provider cost.", true);
        return;
      }
      const markupValue = markupType === "percent" ? rawMarkup : Math.round(rawMarkup * 100);
      updatePayload = {
        action: "update_product",
        product_id: productId,
        selling_price_kobo: sellingPriceKobo,
        provider_cost_kobo: providerCostKobo,
        markup_type: markupType,
        markup_value: markupValue,
        vtugate_manual_override_kobo: sellingPriceKobo > 0 ? sellingPriceKobo : null,
        is_active: isActive,
      };
    } else if (isAirtime) {
      const markupType = row.querySelector(".store-inp-markup-type")?.value === "percent" ? "percent" : "fixed";
      const rawMarkup = Number(row.querySelector(".store-inp-markup-val")?.value ?? 0);
      if (!Number.isFinite(rawMarkup) || rawMarkup < 0) {
        setProductStatusMessage("Please enter a valid markup value (0 or higher).", true);
        return;
      }
      const minNaira = Number(row.querySelector(".store-inp-min-naira")?.value ?? "");
      const maxNaira = Number(row.querySelector(".store-inp-max-naira")?.value ?? "");
      if (!Number.isInteger(minNaira) || minNaira < 1 || !Number.isInteger(maxNaira) || maxNaira < 1) {
        setProductStatusMessage("Minimum and maximum airtime amounts must be positive whole Naira values.", true);
        return;
      }
      if (minNaira > maxNaira) {
        setProductStatusMessage("Minimum airtime amount cannot exceed maximum airtime amount.", true);
        return;
      }
      if (maxNaira > 5000) {
        setProductStatusMessage("Maximum airtime amount cannot exceed VTUGATE's ₦5,000 per-request limit.", true);
        return;
      }
      const markupValue = markupType === "percent" ? rawMarkup : Math.round(rawMarkup * 100);
      updatePayload = {
        action: "update_product",
        product_id: productId,
        markup_type: markupType,
        markup_value: markupValue,
        min_amount_kobo: minNaira * 100,
        max_amount_kobo: maxNaira * 100,
        vtugate_service_id: vtugateServiceId,
        vtugate_plan_code: null,
        is_active: isActive,
      };
    } else {
      const sellingPriceKobo = inputNairaToKobo(row.querySelector(".store-inp-price")?.value);
      const providerCostKobo = inputNairaToKobo(row.querySelector(".store-inp-cost")?.value);
      const vtugatePlanCode = String(row.querySelector(".store-inp-vid")?.value || "").trim() || null;

      if (sellingPriceKobo === null || providerCostKobo === null) {
        setProductStatusMessage("Please enter valid amounts (₦0 or higher) for Student Price and VTUGATE Cost.", true);
        return;
      }
      updatePayload = {
        action: "update_product",
        product_id: productId,
        selling_price_kobo: sellingPriceKobo,
        provider_cost_kobo: providerCostKobo,
        vtugate_service_id: vtugateServiceId,
        vtugate_plan_code: vtugatePlanCode,
        is_active: isActive,
      };
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }
    setProductStatusMessage("Saving product changes...");

    try {
      await invokeAdminAction(updatePayload);
      await loadExamStoreAdmin();
      setProductStatusMessage("Product pricing and settings saved and recorded in the audit log.");
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not save product changes. Please check your entries and try again.", true);
    } finally {
      if (saveBtn && saveBtn.isConnected) {
        saveBtn.disabled = false;
        saveBtn.textContent = prevLabel;
      }
    }
  }

  async function saveStoreSettings() {
    const thresholdKobo = inputNairaToKobo(document.getElementById("storeCfgLowBal")?.value || "0");
    if (thresholdKobo === null) {
      setStatusMessage("Please enter a valid Low VTUGATE Wallet Alert Threshold (₦0 or higher).", true);
      return;
    }

    setStatusMessage("Saving store settings...");
    try {
      await invokeAdminAction({
        action: "update_settings",
        store_paused: Boolean(document.getElementById("storeCfgPaused")?.checked),
        pause_message: String(document.getElementById("storeCfgPauseMsg")?.value || ""),
        announcement_enabled: Boolean(document.getElementById("storeCfgAnnEnabled")?.checked),
        announcement_text: String(document.getElementById("storeCfgAnnText")?.value || ""),
        low_balance_threshold_kobo: thresholdKobo,
      });
      await loadExamStoreAdmin();
      setStatusMessage("Store settings saved and recorded in the audit log.");
    } catch (err) {
      setStatusMessage(err?.message || "Could not save store settings. Please try again.", true);
    }
  }

  async function recoverPinEmail(orderId, btn) {
    if (!orderId) return;
    const prevLabel = btn ? btn.textContent : "Check Email Status";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Checking...";
    }
    setStatusMessage("Checking Resend email delivery status...");
    try {
      const res = await invokeAdminAction({ action: "recover_pin_email", order_id: orderId });
      await loadExamStoreAdmin();
      setStatusMessage(res?.message || "Email status check complete.");
    } catch (err) {
      await loadExamStoreAdmin();
      setStatusMessage(err?.message || "Could not check email delivery status.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function resendPinEmail(orderId, btn) {
    if (!orderId) return;
    const prevLabel = btn ? btn.textContent : "Retry Email";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Sending...";
    }
    setStatusMessage("Retrying PIN email delivery...");
    try {
      await invokeAdminAction({ action: "resend_pin_email", order_id: orderId });
      await loadExamStoreAdmin();
      setStatusMessage("PIN email sent successfully.");
    } catch (err) {
      await loadExamStoreAdmin();
      setStatusMessage(err?.message || "Could not resend PIN email. Please try again.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  function setRequeryStatusMessage(msg, outcome) {
    const el = document.getElementById("examStoreStatusMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color =
      outcome === "failure" ? "#b91c1c" : outcome === "pending" ? "#a16207" : "#006b40";
  }

  async function requeryOrder(orderId, btn) {
    if (!orderId) {
      setRequeryStatusMessage("Could not check provider delivery status: order ID is missing.", "failure");
      return;
    }

    const prevLabel = btn ? btn.textContent : "Check Provider Delivery Status";
    const prevDisabled = btn ? btn.disabled : false;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Checking...";
    }
    setRequeryStatusMessage("Checking provider delivery status...", "pending");

    try {
      const res = await invokeAdminAction({ action: "requery_order", order_id: orderId });
      await loadExamStoreAdmin();
      const fulfilmentStatus = String(res.fulfilment_status || "").toLowerCase();

      if (fulfilmentStatus === "fulfilled") {
        const emailStatus = String(res.email_delivery_status || "").toLowerCase();
        const emailMessage = emailStatus ? ` PIN email status: ${emailStatus}.` : "";
        setRequeryStatusMessage(
          `Provider confirmed delivery; PIN is available.${emailMessage}`,
          "success"
        );
      } else if (
        res.pending === true ||
        ["pending", "vending", "vending_pending"].includes(fulfilmentStatus)
      ) {
        setRequeryStatusMessage(
          res.message || "Provider status is still pending. No new purchase was made.",
          "pending"
        );
      } else {
        setRequeryStatusMessage(
          res.message ||
            (fulfilmentStatus === "manual_review"
              ? "Provider check requires manual review."
              : fulfilmentStatus === "vending_failed"
                ? "Provider confirmed that delivery failed."
                : `Provider check returned an unexpected status: ${fulfilmentStatus || "unknown"}.`),
          "failure"
        );
      }
    } catch (err) {
      await loadExamStoreAdmin();
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Could not check provider delivery status. Please try again.";
      setRequeryStatusMessage(message, "failure");
    } finally {
      if (btn) {
        btn.disabled = prevDisabled;
        btn.textContent = prevLabel;
      }
    }
  }

  let lastCatalogueDiagnostic = null;

  function renderDataSyncSummary(res) {
    const box = document.getElementById("storeDataSyncSummary");
    if (!box) return;
    const synced = Array.isArray(res?.synced_services) ? res.synced_services : [];
    const unsupported = Array.isArray(res?.unsupported_services) ? res.unsupported_services : [];
    const ambiguous = Array.isArray(res?.ambiguous_services) ? res.ambiguous_services : [];
    const unmatched = Array.isArray(res?.unmatched_categories) ? res.unmatched_categories : [];
    const errors = Array.isArray(res?.network_errors) ? res.network_errors : [];
    const syncTime = res?.synced_at || new Date().toISOString();
    try {
      if (errors.length === 0) {
        localStorage.setItem("exampilot_vtugate_last_success_sync", JSON.stringify({
          at: syncTime,
          environment: res?.environment || null,
          inserted: Number(res?.inserted_count || 0),
          updated: Number(res?.updated_count || 0),
          conflicts: Number(res?.conflict_count || 0),
        }));
      } else {
        localStorage.setItem("exampilot_vtugate_last_failed_sync", JSON.stringify({
          at: syncTime,
          environment: res?.environment || null,
          errors: errors.slice(0, 5),
        }));
      }
    } catch (_) { /* ignore storage errors */ }

    const formatSyncEnvLabel = (env) => {
      const normalized = String(env || "").trim().toLowerCase();
      if (normalized === "production") return "[PRODUCTION]";
      if (normalized === "sandbox") return "[SANDBOX]";
      return "[Unknown / Historical]";
    };

    const parts = [];
    try {
      const lastOk = JSON.parse(localStorage.getItem("exampilot_vtugate_last_success_sync") || "null");
      const lastErr = JSON.parse(localStorage.getItem("exampilot_vtugate_last_failed_sync") || "null");
      if (lastOk?.at) {
        parts.push(`<div style="color:#15803d;"><strong>Last successful sync: ${escapeHtml(formatSyncEnvLabel(lastOk.environment))}</strong> ${escapeHtml(String(lastOk.at))} (${Number(lastOk.inserted || 0)} inserted, ${Number(lastOk.updated || 0)} updated)</div>`);
      }
      if (lastErr?.at) {
        parts.push(`<div style="color:#b91c1c;"><strong>Last failed/partial sync: ${escapeHtml(formatSyncEnvLabel(lastErr.environment))}</strong> ${escapeHtml(String(lastErr.at))} — ${escapeHtml((lastErr.errors || []).join("; "))}</div>`);
      }
    } catch (_) { /* ignore storage errors */ }
    const insertedCount = Number(res?.inserted_count || 0);
    const updatedCount = Number(res?.updated_count || 0);
    const conflictCount = Number(res?.conflict_count || 0);
    const deactivatedCount = Number(res?.deactivated_count || 0);
    parts.push(
      `<div><strong>Sync Summary:</strong> ${insertedCount} inserted · ${updatedCount} updated · <span style="color:${conflictCount > 0 ? "#b45309" : "inherit"};">${conflictCount} conflicts</span> · ${deactivatedCount} deactivated</div>`
    );
    if (synced.length) {
      const items = synced
        .map((s) => `${escapeHtml(String(s.network || "").toUpperCase())} ${escapeHtml(String(s.data_type || ""))} (#${escapeHtml(String(s.service_id))}: ${escapeHtml(String(s.plan_count))} plans)`)
        .join(", ");
      parts.push(`<div><strong>Synced services:</strong> ${items}</div>`);
    }
    if (unmatched.length) {
      const items = unmatched
        .map((u) => `${escapeHtml(String(u.network || "").toUpperCase())} ${escapeHtml(String(u.data_type || ""))}`)
        .join(", ");
      parts.push(`<div style="color:#475569;"><strong>Unavailable categories at provider:</strong> ${items}</div>`);
    }
    if (ambiguous.length) {
      const items = ambiguous
        .map((a) => `${escapeHtml(String(a.network || "").toUpperCase())} ${escapeHtml(String(a.data_type || ""))} (services: ${escapeHtml((a.service_ids || []).join(", "))})`)
        .join("; ");
      parts.push(`<div style="color:#b45309;"><strong>Ambiguous services (skipped):</strong> ${items}</div>`);
    }
    if (unsupported.length) {
      parts.push(`<div style="color:#b45309;"><strong>Unsupported / unrecognized entries:</strong> ${unsupported.map((e) => escapeHtml(String(e))).join("; ")}</div>`);
    }
    if (errors.length) {
      parts.push(`<div style="color:#b91c1c;"><strong>Sync errors:</strong> ${errors.map((e) => escapeHtml(String(e))).join("; ")}</div>`);
    }

    if (!parts.length) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }
    box.style.display = "block";
    box.innerHTML = parts.join("");
  }

  function renderCatalogueInspector(res) {
    const box = document.getElementById("storeDataCatalogueInspector");
    if (!box) return;
    const services = Array.isArray(res?.services) ? res.services : [];
    const totalPlans = services.reduce(
      (sum, svc) => sum + (Array.isArray(svc?.plans) ? svc.plans.length : Number(svc?.plan_count || 0)),
      0
    );

    const servicesHtml = services.length
      ? services
          .map((svc) => {
            const rawType = svc?.metadata?.data_type ?? svc?.metadata?.bundle_type ?? svc?.metadata?.type ?? "(none)";
            const net = svc?.metadata?.network_name ?? svc?.network ?? "(unknown)";
            const plans = Array.isArray(svc?.plans) ? svc.plans : [];
            const metaJson = escapeHtml(JSON.stringify(svc?.metadata || {}));
            const errHtml = svc?.fetch_ok === false
              ? `<div style="color:#b91c1c;margin-top:4px;"><strong>Fetch error (HTTP ${escapeHtml(String(svc?.upstream_status ?? "?"))}):</strong> ${escapeHtml(String(svc?.error_message || "Failed to fetch plans"))}</div>`
              : "";
            const plansRows = plans.length
              ? plans
                  .map(
                    (pl) => `
                    <tr>
                      <td><code>${escapeHtml(String(pl?.code ?? ""))}</code></td>
                      <td>${escapeHtml(String(pl?.name ?? ""))}</td>
                      <td>${escapeHtml(String(pl?.price ?? ""))}</td>
                      <td>${escapeHtml(String(pl?.category ?? "—"))}</td>
                      <td>${escapeHtml(String(pl?.validity ?? "—"))}</td>
                      <td>${escapeHtml(String(pl?.status ?? "—"))}</td>
                    </tr>`
                  )
                  .join("")
              : `<tr><td colspan="6" style="color:#64748b;">No plans returned for this service.</td></tr>`;

            return `
              <details style="border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin-top:8px;background:#f8fafc;">
                <summary style="cursor:pointer;font-weight:700;color:#0f172a;">
                  Service #${escapeHtml(String(svc?.service_id ?? "?"))} · ${escapeHtml(String(net))} · data_type: <code>${escapeHtml(String(rawType))}</code> · ${escapeHtml(String(plans.length))} plans
                  ${svc?.service_name ? ` — ${escapeHtml(String(svc.service_name))}` : ""}
                </summary>
                <div style="margin-top:6px;font-size:11px;color:#475569;word-break:break-word;">
                  <strong>Metadata:</strong> <code>${metaJson}</code>
                </div>
                ${errHtml}
                <div class="payment-table-wrap" style="margin-top:8px;max-height:320px;overflow:auto;">
                  <table class="payment-table" style="font-size:11px;">
                    <thead>
                      <tr>
                        <th>Plan Code</th>
                        <th>Plan Name</th>
                        <th>Provider Price</th>
                        <th>Category</th>
                        <th>Validity</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>${plansRows}</tbody>
                  </table>
                </div>
              </details>
            `;
          })
          .join("")
      : `<div style="color:#64748b;margin-top:6px;">No Data services returned.</div>`;

    box.style.display = "block";
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div>
          <strong>Live VTUGATE Catalogue Diagnostic (Read-Only)</strong>
          <span style="color:#475569;"> · ${escapeHtml(String(services.length))} services · ${escapeHtml(String(totalPlans))} total plans</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="payment-action" id="copyCatalogueDiagnosticBtn" onclick="window.examStoreAdmin?.copyCatalogueDiagnosticJson?.()">Copy JSON</button>
          <button type="button" class="payment-action" style="background:#475569!important;" onclick="document.getElementById('storeDataCatalogueInspector').style.display='none'">Close</button>
        </div>
      </div>
      ${servicesHtml}
    `;
  }

  async function copyCatalogueDiagnosticJson() {
    if (!lastCatalogueDiagnostic) {
      setProductStatusMessage("Run Inspect VTUGATE Catalogue first.", true);
      return;
    }
    const text = JSON.stringify(lastCatalogueDiagnostic, null, 2);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      setProductStatusMessage("Copied VTUGATE diagnostic JSON to clipboard.");
    } catch (_) {
      setProductStatusMessage("Could not copy diagnostic JSON automatically.", true);
    }
  }

  function renderEducationCatalogueInspector(res) {
    const target = document.getElementById("storeDataCatalogueInspector");
    if (!target) return;
    const services = Array.isArray(res?.services) ? res.services : [];
    const examProducts = Array.isArray(res?.exampilot_products) ? res.exampilot_products : [];
    const rowsHtml = services
      .map((svc) => {
        const entries = Array.isArray(svc?.entries) ? svc.entries : [];
        const mappingStatus = String(svc?.exampilot_mapping_status || "unmapped_unsupported");
        const mappingBadge =
          mappingStatus === "mapped"
            ? '<span class="store-badge ok">Mapped</span>'
            : mappingStatus === "unavailable_on_exampilot"
              ? '<span class="store-badge warn">Unavailable on ExamPilot</span>'
              : '<span class="store-badge warn">Unmapped / Unsupported</span>';
        if (entries.length === 0) {
          return `
            <tr>
              <td>${escapeHtml(svc?.service_name || "Unknown")}</td>
              <td><code>${escapeHtml(String(svc?.service_id ?? "—"))}</code></td>
              <td>—</td>
              <td>—</td>
              <td>${mappingBadge} · ${escapeHtml(String(svc?.status || "error"))}: ${escapeHtml(svc?.error || "No entries")}</td>
              <td>${escapeHtml(svc?.checked_at || "—")}</td>
            </tr>
          `;
        }
        return entries
          .map((entry) => {
            const fieldsSummary = Object.entries(entry?.price_fields_present || {})
              .map(([k, v]) => `${k}: ${v}`)
              .join(", ");
            const priceDisplay = entry?.price_verified && entry?.identified_cost_naira != null
              ? `₦${Number(entry.identified_cost_naira).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} (${escapeHtml(entry.identified_cost_field || "field")})`
              : `<span class="store-badge warn">Unverified</span>${fieldsSummary ? ` (${escapeHtml(fieldsSummary)})` : ""}`;
            return `
            <tr>
              <td>${escapeHtml(entry?.name || svc?.service_name || "Unknown")}</td>
              <td><code>${escapeHtml(String(entry?.service_id ?? svc?.service_id ?? "—"))}</code></td>
              <td><code>${escapeHtml(String(entry?.product_code || entry?.variation_code || "—"))}</code></td>
              <td>${priceDisplay}</td>
              <td>${mappingBadge} · <span class="store-badge ok">${escapeHtml(String(svc?.status || "ok"))}</span></td>
              <td>${escapeHtml(svc?.checked_at || "—")}</td>
            </tr>
          `;
          })
          .join("");
      })
      .join("");

    const epHtml = examProducts
      .map((p) => {
        const adminRow = Array.isArray(p?.exam_store_product_admin) ? p.exam_store_product_admin[0] : p?.exam_store_product_admin;
        return `<li><strong>${escapeHtml(p?.name || p?.slug)}</strong> (${escapeHtml(p?.category)}) — Service ID: <code>${escapeHtml(String(adminRow?.vtugate_service_id ?? "null"))}</code>, Code: <code>${escapeHtml(String(adminRow?.vtugate_product_code ?? "null"))}</code>, Current Sell: ${escapeHtml(formatKobo(p?.selling_price_kobo || 0))}</li>`;
      })
      .join("");

    target.style.display = "block";
    target.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <strong>VTUGATE Live Exam PIN Prices (${escapeHtml(String(res?.environment || "unknown").toUpperCase())})</strong>
        <button type="button" onclick="window.examStoreAdmin?.copyCatalogueDiagnosticJson?.()" style="padding:4px 10px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;cursor:pointer;font-size:12px;">Copy Raw JSON</button>
      </div>
      <div style="font-size:11px;color:#475569;margin-bottom:8px;">Checked at: ${escapeHtml(res?.checked_at || "—")} · Services returned: ${services.length}</div>
      <div class="payment-table-wrap" style="margin-bottom:10px;">
        <table class="payment-table">
          <thead>
            <tr>
              <th>Exam / Variant</th>
              <th>Service ID</th>
              <th>Product / Variation Code</th>
              <th>Exact Provider Price</th>
              <th>Status</th>
              <th>Verified At</th>
            </tr>
          </thead>
          <tbody>${rowsHtml || '<tr><td colspan="6">No education services returned.</td></tr>'}</tbody>
        </table>
      </div>
      <div style="font-size:12px;margin-bottom:8px;"><strong>Existing ExamPilot Exam PIN Products:</strong><ul style="margin:4px 0 0 18px;">${epHtml}</ul></div>
      <details>
        <summary style="cursor:pointer;font-weight:700;">Raw Provider Response</summary>
        <pre style="max-height:260px;overflow:auto;background:#0f172a;color:#e2e8f0;padding:10px;border-radius:8px;font-size:11px;margin-top:6px;">${escapeHtml(JSON.stringify(res, null, 2))}</pre>
      </details>
    `;
  }

  async function checkEducationCatalogue() {
    const btn = document.getElementById("checkEducationCatalogBtn");
    const prevLabel = btn ? btn.textContent : "Inspect Exam PIN Prices";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Inspecting...";
    }
    setProductStatusMessage("Inspecting live VTUGATE Education / Exam PIN prices (read-only)...");
    try {
      const res = await invokeAdminAction({ action: "check_education_catalogue" });
      lastCatalogueDiagnostic = res;
      renderEducationCatalogueInspector(res);
      const svcCount = Array.isArray(res?.services) ? res.services.length : 0;
      setProductStatusMessage(`Read-only Exam PIN inspection complete (${res?.environment || "unknown"}): ${svcCount} services returned.`);
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not inspect VTUGATE Exam PIN prices.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function checkDataCatalogue() {
    const btn = document.getElementById("checkDataCatalogBtn");
    const prevLabel = btn ? btn.textContent : "Inspect VTUGATE Catalogue";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Inspecting...";
    }
    setProductStatusMessage("Inspecting VTUGATE Data Catalogue (read-only)...");
    try {
      const res = await invokeAdminAction({ action: "check_data_catalogue" });
      lastCatalogueDiagnostic = res;
      renderCatalogueInspector(res);
      const svcCount = Array.isArray(res?.services) ? res.services.length : 0;
      const planCount = Array.isArray(res?.services)
        ? res.services.reduce((sum, s) => sum + (Array.isArray(s?.plans) ? s.plans.length : 0), 0)
        : 0;
      setProductStatusMessage(`Read-only inspection complete: ${svcCount} services, ${planCount} plans returned.`);
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not inspect VTUGATE Data Catalogue.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function previewVtugateBulkActivation() {
    const btn = document.getElementById("previewVtugateBulkBtn");
    const prevLabel = btn ? btn.textContent : "Preview Production Bulk Activation";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Previewing...";
    }
    setProductStatusMessage("Re-fetching the authenticated production VTUGATE catalogue for a zero-markup preview...");
    try {
      const res = await invokeAdminAction({ action: "preview_vtugate_bulk_activation" });
      const plans = Array.isArray(res?.plans) ? res.plans : [];
      const eligible = plans.filter((plan) => plan?.eligible === true);
      const manualReview = plans.filter((plan) => plan?.eligible !== true && (plan?.requires_manual_review === true || plan?.classification === "manual_review"));
      const rejected = plans.filter((plan) => plan?.eligible !== true && !(plan?.requires_manual_review === true || plan?.classification === "manual_review"));
      const existingNonCompliant = Array.isArray(res?.existing_active_non_compliant) ? res.existing_active_non_compliant : [];
      const beforeCounts = res?.before_counts || {};
      const afterCounts = res?.after_counts || {};
      const target = document.getElementById("storeDataCatalogueInspector");
      if (target) {
        const planKey = (plan) => `${String(plan.network || "")}:${String(plan.verified_service_id || "")}:${String(plan.plan_code || "")}`;
        const renderSelectableRows = (list, includeReason, checkboxClass) => list.slice(0, 300).map((plan) => {
          const key = planKey(plan);
          const cost = Number(plan.provider_cost_kobo || 0);
          return `
          <tr>
            <td><input type="checkbox" class="${checkboxClass}" data-bulk-plan-key="${escapeHtml(key)}" data-bulk-plan-cost="${cost}" /></td>
            <td>${escapeHtml(String(plan.network || ""))}</td>
            <td>${escapeHtml(String(plan.data_type || ""))}</td>
            <td>${escapeHtml(String(plan.verified_service_id || ""))}</td>
            <td>${escapeHtml(String(plan.plan_code || ""))}</td>
            <td>${escapeHtml(String(plan.name || ""))}</td>
            <td>${escapeHtml(formatKobo(cost))}</td>
            <td>${escapeHtml(formatKobo(Number(plan.selling_price_kobo || 0)))}</td>
            ${includeReason ? `<td>${escapeHtml(String(plan.reason || ""))}</td>` : ""}
          </tr>
        `;
        }).join("");
        const renderRejectedRows = (list) => list.slice(0, 200).map((plan) => `
          <tr>
            <td>${escapeHtml(String(plan.network || ""))}</td>
            <td>${escapeHtml(String(plan.data_type || ""))}</td>
            <td>${escapeHtml(String(plan.verified_service_id || ""))}</td>
            <td>${escapeHtml(String(plan.plan_code || ""))}</td>
            <td>${escapeHtml(String(plan.name || ""))}</td>
            <td>${escapeHtml(formatKobo(Number(plan.provider_cost_kobo || 0)))}</td>
            <td>${escapeHtml(formatKobo(Number(plan.selling_price_kobo || 0)))}</td>
            <td>${escapeHtml(String(plan.reason || ""))}</td>
          </tr>
        `).join("");
        const nonCompliantRows = existingNonCompliant.slice(0, 100).map((row) => `
          <tr>
            <td>${escapeHtml(String(row.network || ""))}</td>
            <td>${escapeHtml(String(row.vtugate_service_id || ""))}</td>
            <td>${escapeHtml(String(row.vtugate_plan_code || ""))}</td>
            <td>${escapeHtml(String(row.name || ""))}</td>
            <td>${escapeHtml(formatKobo(Number(row.provider_cost_kobo || 0)))}</td>
            <td>${escapeHtml(formatKobo(Number(row.selling_price_kobo || 0)))}</td>
            <td>${escapeHtml(Array.isArray(row.reasons) ? row.reasons.join(", ") : String(row.reasons || ""))}</td>
          </tr>
        `).join("");
        target.style.display = "block";
        target.innerHTML = `
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
            <strong>Production Zero-Markup Bulk Approval Preview</strong>
            <span>${plans.length} inspected · ${eligible.length} ready · ${manualReview.length} manual review · ${rejected.length} rejected · ${existingNonCompliant.length} active non-compliant</span>
          </div>
          <div style="font-size:11px;margin-top:6px;">
            Before: ${Number(beforeCounts.active_data_bundle_products || 0)} active / ${Number(beforeCounts.inactive_data_bundle_products || 0)} inactive
            · After (projected): ${Number(afterCounts.active_data_bundle_products || 0)} active / ${Number(afterCounts.inactive_data_bundle_products || 0)} inactive
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0;padding:8px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
            <button type="button" id="selectAllQualifyingVtugateBtn" class="payment-action">Select All Qualifying Plans</button>
            <button type="button" id="deselectAllVtugateBtn" class="payment-action" style="background:#475569!important;">Deselect All</button>
            <span id="vtugateBulkSelectionSummary" style="font-size:12px;font-weight:600;">0 ready selected · Total: ₦0.00</span>
            <button type="button" id="approveSelectedVtugatePlansBtn" class="payment-action" style="background:#15803d!important;margin-left:auto;" disabled>Approve and Activate Selected Plans</button>
          </div>
          <h4 style="margin:10px 0 4px;">Ready for bulk approval (${eligible.length})</h4>
          <div style="overflow:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:11px;">
              <thead><tr>
                <th>Select</th><th>Network</th><th>Type</th><th>Verified SID</th><th>Plan Code</th>
                <th>Plan</th><th>Provider Price</th><th>Proposed Selling Price</th>
              </tr></thead>
              <tbody>${renderSelectableRows(eligible, false, "vtugate-ready-select-cb") || '<tr><td colspan="8">No plans with confirmed provider availability.</td></tr>'}</tbody>
            </table>
          </div>
          <h4 style="margin:14px 0 4px;">Manual review required (${manualReview.length})</h4>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0;padding:8px;border:1px solid #f59e0b;border-radius:6px;background:#fffbeb;">
            <span id="vtugateManualSelectionSummary" style="font-size:12px;font-weight:600;">0 manual-review selected · Total: ₦0.00</span>
            <input type="text" id="vtugateManualApprovalNoteInput" placeholder="Required Admin approval note (e.g. Verified live on VTUGATE)" style="flex:1;min-width:220px;padding:4px 8px;font-size:12px;border:1px solid #cbd5e1;border-radius:4px;" />
            <button type="button" id="approveManualReviewVtugatePlansBtn" class="payment-action" style="background:#b45309!important;" disabled>Approve Selected Manual-Review Plans</button>
          </div>
          <div style="overflow:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:11px;">
              <thead><tr>
                <th>Select</th><th>Network</th><th>Type</th><th>Verified SID</th><th>Plan Code</th>
                <th>Plan</th><th>Provider Price</th><th>Proposed Selling Price</th><th>Reason</th>
              </tr></thead>
              <tbody>${renderSelectableRows(manualReview, true, "vtugate-manual-select-cb") || '<tr><td colspan="9">None</td></tr>'}</tbody>
            </table>
          </div>
          <h4 style="margin:10px 0 4px;">Rejected (${rejected.length})</h4>
          <div style="overflow:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:11px;">
              <thead><tr>
                <th>Network</th><th>Type</th><th>Verified SID</th><th>Plan Code</th>
                <th>Plan</th><th>Provider Price</th><th>Proposed Selling Price</th><th>Reason</th>
              </tr></thead>
              <tbody>${renderRejectedRows(rejected) || '<tr><td colspan="8">None</td></tr>'}</tbody>
            </table>
          </div>
          <h4 style="margin:10px 0 4px;">Already active but non-compliant (${existingNonCompliant.length})</h4>
          <div style="overflow:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:11px;">
              <thead><tr>
                <th>Network</th><th>Service ID</th><th>Plan Code</th>
                <th>Plan</th><th>Provider Price</th><th>Current Selling Price</th><th>Reasons</th>
              </tr></thead>
              <tbody>${nonCompliantRows || '<tr><td colspan="7">None</td></tr>'}</tbody>
            </table>
          </div>
        `;

        const updateSelectionSummary = () => {
          const readyChecked = Array.from(target.querySelectorAll(".vtugate-ready-select-cb:checked"));
          const readyTotal = readyChecked.reduce((sum, cb) => sum + Number(cb.dataset.bulkPlanCost || 0), 0);
          const summaryEl = document.getElementById("vtugateBulkSelectionSummary");
          const approveBtn = document.getElementById("approveSelectedVtugatePlansBtn");
          if (summaryEl) {
            summaryEl.textContent = `${readyChecked.length} ready selected · Total: ${formatKobo(readyTotal)}`;
          }
          if (approveBtn) {
            approveBtn.disabled = readyChecked.length === 0;
          }

          const manualChecked = Array.from(target.querySelectorAll(".vtugate-manual-select-cb:checked"));
          const manualTotal = manualChecked.reduce((sum, cb) => sum + Number(cb.dataset.bulkPlanCost || 0), 0);
          const manualSummaryEl = document.getElementById("vtugateManualSelectionSummary");
          const manualBtn = document.getElementById("approveManualReviewVtugatePlansBtn");
          if (manualSummaryEl) {
            manualSummaryEl.textContent = `${manualChecked.length} manual-review selected · Total: ${formatKobo(manualTotal)}`;
          }
          if (manualBtn) {
            manualBtn.disabled = manualChecked.length === 0;
          }
        };

        target.querySelectorAll(".vtugate-ready-select-cb, .vtugate-manual-select-cb").forEach((cb) => {
          cb.addEventListener("change", updateSelectionSummary);
        });
        document.getElementById("selectAllQualifyingVtugateBtn")?.addEventListener("click", () => {
          target.querySelectorAll(".vtugate-ready-select-cb").forEach((cb) => { cb.checked = true; });
          updateSelectionSummary();
        });
        document.getElementById("deselectAllVtugateBtn")?.addEventListener("click", () => {
          target.querySelectorAll(".vtugate-ready-select-cb, .vtugate-manual-select-cb").forEach((cb) => { cb.checked = false; });
          updateSelectionSummary();
        });
        document.getElementById("approveSelectedVtugatePlansBtn")?.addEventListener("click", () => {
          approveSelectedVtugatePlans(target);
        });
        document.getElementById("approveManualReviewVtugatePlansBtn")?.addEventListener("click", () => {
          approveSelectedManualReviewVtugatePlans(target);
        });
      }
      setProductStatusMessage(
        `Live production preview: ${eligible.length} eligible, ${manualReview.length} manual review, ${rejected.length} rejected, ${existingNonCompliant.length} existing active non-compliant. No records were changed.`,
        manualReview.length > 0 || rejected.length > 0 || existingNonCompliant.length > 0
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not preview the live VTUGATE catalogue.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function approveSelectedVtugatePlans(container) {
    const checkboxes = Array.from((container || document).querySelectorAll(".vtugate-ready-select-cb:checked"));
    const selectedKeys = checkboxes.map((cb) => String(cb.dataset.bulkPlanKey || "").trim()).filter(Boolean);
    if (selectedKeys.length === 0) {
      setProductStatusMessage("Select at least one qualifying ready plan before approving.", true);
      return;
    }
    const totalKobo = checkboxes.reduce((sum, cb) => sum + Number(cb.dataset.bulkPlanCost || 0), 0);
    if (!window.confirm(
      `Approve and activate ${selectedKeys.length} selected Ready Data Bundle plans?\n\nTotal of selected plan prices: ${formatKobo(totalKobo)} (zero markup).\n\nThe server will re-fetch the live VTUGATE production catalogue and revalidate every plan before activation.`
    )) {
      setProductStatusMessage("Bulk approval cancelled.");
      return;
    }

    const btn = document.getElementById("approveSelectedVtugatePlansBtn");
    const prevLabel = btn ? btn.textContent : "Approve and Activate Selected Plans";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Approving & Activating...";
    }
    setProductStatusMessage(`Revalidating and approving ${selectedKeys.length} selected ready plans against live VTUGATE...`);
    try {
      const res = await invokeAdminAction({
        action: "bulk_approve_vtugate_data",
        selected_keys: selectedKeys,
      });
      await loadExamStoreAdmin();
      const activated = Number(res?.activated_count || 0);
      const inserted = Number(res?.inserted_count || 0);
      const updated = Number(res?.updated_count || 0);
      const alreadyActive = Number(res?.already_active_count || 0);
      const rejected = Number(res?.rejected_count || 0);
      const rejectedItems = Array.isArray(res?.rejected_items) ? res.rejected_items : [];
      const rejectedPreview = rejectedItems.slice(0, 5).map((r) => `${r.key || r.plan_code || "unknown"} (${r.reason || "rejected"})`).join("; ");
      setProductStatusMessage(
        `${res?.partial_failure ? "Bulk approval finished with partial failures" : "Bulk approval complete"} (Batch ${String(res?.batch_id || "").slice(0, 8)}): ${activated} activated (${inserted} inserted, ${updated} updated, ${alreadyActive} already active), ${rejected} rejected.${rejectedPreview ? ` Rejected: ${rejectedPreview}` : ""}`,
        rejected > 0 || Boolean(res?.partial_failure)
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not complete bulk approval.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function approveSelectedManualReviewVtugatePlans(container) {
    const checkboxes = Array.from((container || document).querySelectorAll(".vtugate-manual-select-cb:checked"));
    const selectedKeys = checkboxes.map((cb) => String(cb.dataset.bulkPlanKey || "").trim()).filter(Boolean);
    if (selectedKeys.length === 0) {
      setProductStatusMessage("Select at least one manual-review plan before approving.", true);
      return;
    }
    const approvalNote = String(document.getElementById("vtugateManualApprovalNoteInput")?.value || "").trim();
    if (!approvalNote) {
      setProductStatusMessage("An Admin approval note is required before approving manual-review plans.", true);
      document.getElementById("vtugateManualApprovalNoteInput")?.focus();
      return;
    }
    const totalKobo = checkboxes.reduce((sum, cb) => sum + Number(cb.dataset.bulkPlanCost || 0), 0);
    if (!window.confirm(
      `MANUAL-REVIEW CONFIRMATION:\n\nYou are explicitly approving ${selectedKeys.length} manual-review Data Bundle plans whose provider availability is not auto-confirmed.\nTotal of selected plan prices: ${formatKobo(totalKobo)} (zero markup).\nApproval note: "${approvalNote}"\n\nThe server will re-fetch the live VTUGATE production catalogue and revalidate every plan before activation.`
    )) {
      setProductStatusMessage("Manual-review bulk approval cancelled.");
      return;
    }

    const btn = document.getElementById("approveManualReviewVtugatePlansBtn");
    const prevLabel = btn ? btn.textContent : "Approve Selected Manual-Review Plans";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Approving Manual-Review Plans...";
    }
    setProductStatusMessage(`Revalidating and approving ${selectedKeys.length} manual-review plans against live VTUGATE...`);
    try {
      const res = await invokeAdminAction({
        action: "bulk_approve_vtugate_manual_review",
        selected_keys: selectedKeys,
        approval_note: approvalNote,
      });
      await loadExamStoreAdmin();
      const activated = Number(res?.activated_count || 0);
      const inserted = Number(res?.inserted_count || 0);
      const updated = Number(res?.updated_count || 0);
      const alreadyActive = Number(res?.already_active_count || 0);
      const rejected = Number(res?.rejected_count || 0);
      const rejectedItems = Array.isArray(res?.rejected_items) ? res.rejected_items : [];
      const rejectedPreview = rejectedItems.slice(0, 5).map((r) => `${r.key || r.plan_code || "unknown"} (${r.reason || "rejected"})`).join("; ");
      setProductStatusMessage(
        `${res?.partial_failure ? "Manual-review bulk approval finished with partial failures" : "Manual-review bulk approval complete"} (Batch ${String(res?.batch_id || "").slice(0, 8)}): ${activated} activated (${inserted} inserted, ${updated} updated, ${alreadyActive} already active), ${rejected} rejected.${rejectedPreview ? ` Rejected: ${rejectedPreview}` : ""}`,
        rejected > 0 || Boolean(res?.partial_failure)
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not complete manual-review bulk approval.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function repriceVtugateZeroMarkupPreview() {
    setProductStatusMessage("Fetching live VTUGATE production catalogue for zero-markup reprice & activation preview...");
    try {
      const res = await invokeAdminAction({ action: "reprice_vtugate_zero_markup", apply: false });
      const plans = Array.isArray(res?.plans) ? res.plans : [];
      const eligibleAuto = plans.filter((p) => p?.outcome === "eligible_auto_activate");
      const rejected = plans.filter((p) => p?.outcome === "rejected");
      const existingNonCompliant = Array.isArray(res?.existing_active_non_compliant) ? res.existing_active_non_compliant : [];
      const target = document.getElementById("storeDataCatalogueInspector");
      if (target) {
        const renderRows = (list) => list.slice(0, 200).map((p) => `
          <tr>
            <td>${escapeHtml(String(p.network || ""))}</td>
            <td>${escapeHtml(String(p.data_type || ""))}</td>
            <td>${escapeHtml(String(p.verified_service_id || ""))}</td>
            <td>${escapeHtml(String(p.plan_code || ""))}</td>
            <td>${escapeHtml(String(p.name || ""))}</td>
            <td>${escapeHtml(formatKobo(Number(p.live_provider_cost_kobo || 0)))}</td>
            <td>${escapeHtml(formatKobo(Number(p.proposed_selling_price_kobo || 0)))}</td>
            <td>${escapeHtml(String(p.outcome || ""))}</td>
            <td>${escapeHtml(String(p.reason || ""))}</td>
          </tr>
        `).join("");
        const nonCompliantRows = existingNonCompliant.slice(0, 100).map((row) => `
          <tr>
            <td>${escapeHtml(String(row.network || ""))}</td>
            <td>${escapeHtml(String(row.vtugate_service_id || ""))}</td>
            <td>${escapeHtml(String(row.vtugate_plan_code || ""))}</td>
            <td>${escapeHtml(String(row.name || ""))}</td>
            <td>${escapeHtml(formatKobo(Number(row.provider_cost_kobo || 0)))}</td>
            <td>${escapeHtml(formatKobo(Number(row.selling_price_kobo || 0)))}</td>
            <td>${escapeHtml(Array.isArray(row.reasons) ? row.reasons.join(", ") : String(row.reasons || ""))}</td>
          </tr>
        `).join("");
        target.style.display = "block";
        target.innerHTML = `
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
            <strong>VTUGATE Zero-Markup Reprice &amp; Activation Preview</strong>
            <span>${Number(res?.total_inspected || plans.length)} inspected · ${eligibleAuto.length} eligible · ${rejected.length} rejected · ${existingNonCompliant.length} active non-compliant</span>
          </div>
          <div style="margin:8px 0;">
            <button type="button" id="applyVtugateZeroMarkupRepriceBtn" class="payment-action" style="background:#15803d!important;" ${eligibleAuto.length === 0 ? "disabled" : ""}>Reprice &amp; Activate ${eligibleAuto.length} Eligible Plans</button>
          </div>
          <h4 style="margin:8px 0 4px;">Eligible for Automatic Activation (${eligibleAuto.length})</h4>
          <div style="overflow:auto;"><table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr><th>Network</th><th>Type</th><th>SID</th><th>Code</th><th>Plan</th><th>Provider Cost</th><th>Proposed Selling Price</th><th>Status</th><th>Reason</th></tr></thead><tbody>${renderRows(eligibleAuto) || '<tr><td colspan="9">None</td></tr>'}</tbody></table></div>
          <h4 style="margin:8px 0 4px;">Rejected (${rejected.length})</h4>
          <div style="overflow:auto;"><table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr><th>Network</th><th>Type</th><th>SID</th><th>Code</th><th>Plan</th><th>Provider Cost</th><th>Proposed Selling Price</th><th>Status</th><th>Reason</th></tr></thead><tbody>${renderRows(rejected) || '<tr><td colspan="9">None</td></tr>'}</tbody></table></div>
          <h4 style="margin:8px 0 4px;">Existing Active but Non-Compliant (${existingNonCompliant.length})</h4>
          <div style="overflow:auto;"><table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr><th>Network</th><th>Service ID</th><th>Plan Code</th><th>Plan</th><th>Provider Cost</th><th>Current Selling Price</th><th>Reasons</th></tr></thead><tbody>${nonCompliantRows || '<tr><td colspan="7">None</td></tr>'}</tbody></table></div>
        `;
        document.getElementById("applyVtugateZeroMarkupRepriceBtn")?.addEventListener("click", () => {
          applyVtugateZeroMarkupReprice();
        });
      }
      setProductStatusMessage(
        `Zero-markup preview: ${Number(res?.total_inspected || plans.length)} inspected, ${eligibleAuto.length} eligible for automatic activation, ${rejected.length} rejected, ${existingNonCompliant.length} active non-compliant. No records were changed.`,
        rejected.length > 0 || existingNonCompliant.length > 0
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not preview zero-markup reprice.", true);
    }
  }

  async function applyVtugateZeroMarkupReprice() {
    if (!window.confirm(
      "Reprice and automatically activate all verified VTUGATE Data Bundle plans at exact live provider cost (zero markup)?\n\nRejected, stale, conflicted, legacy, excluded, and conflicting manual-override plans will remain untouched."
    )) {
      setProductStatusMessage("Zero-markup reprice & activation cancelled.");
      return;
    }
    setProductStatusMessage("Re-fetching live VTUGATE catalogue and activating verified plans...");
    try {
      const res = await invokeAdminAction({ action: "reprice_vtugate_zero_markup", apply: true });
      await loadExamStoreAdmin();
      const activated = Number(res?.activated_count || 0);
      const skipped = Number(res?.skipped_count || 0);
      const failed = Number(res?.failed_count || 0);
      const failures = (Array.isArray(res?.plans) ? res.plans : [])
        .filter((p) => p?.outcome === "failed")
        .slice(0, 5)
        .map((p) => `${p.plan_code || p.product_id}: ${p.reason || "failed"}`)
        .join("; ");
      setProductStatusMessage(
        `${failed > 0 ? "Zero-markup activation finished with failures" : "Zero-markup activation complete"} (Batch ${String(res?.batch_id || "").slice(0, 8)}): ${activated} activated, ${skipped} skipped, ${failed} failed.${failures ? ` Failures: ${failures}` : ""}`,
        skipped > 0 || failed > 0
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not apply zero-markup reprice.", true);
    }
  }

  async function applyVtugateBulkActivation() {
    if (!window.confirm(
      `Activate all valid production VTUGATE Data Bundle plans at exact provider prices?\n\nThis will set markup to zero for all eligible plans and leave invalid plans inactive.`
    )) {
      setProductStatusMessage("Production bulk activation cancelled.");
      return;
    }

    const btn = document.getElementById("applyVtugateBulkBtn");
    const prevLabel = btn ? btn.textContent : "Activate Verified Production Plans";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Activating...";
    }
    setProductStatusMessage("Re-fetching production VTUGATE and activating only freshly verified eligible plans...");
    try {
      const res = await invokeAdminAction({ action: "bulk_activate_vtugate_data" });
      await loadExamStoreAdmin();
      const activated = Number(res?.activated_count || 0);
      const inserted = Number(res?.inserted_count || 0);
      const repriced = Number(res?.repriced_count || 0);
      const retained = Number(res?.already_active_count || 0);
      const skipped = Number(res?.skipped_count || 0);
      setProductStatusMessage(
        `Production bulk activation complete: ${activated} eligible, ${inserted} inserted, ${repriced} repriced, ${retained} already active and retained, ${skipped} skipped.`,
        skipped > 0
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not complete production bulk activation.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function syncDataCatalog() {
    const btn = document.getElementById("syncDataCatalogBtn");
    const prevLabel = btn ? btn.textContent : "↻ Sync VTUGATE Data Catalogue";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Syncing...";
    }
    setProductStatusMessage("Discovering VTUGATE Data Bundle services...");
    try {
      const discovery = await invokeAdminAction({ action: "sync_data_catalog", discover_only: true });
      const servicesToSync = Array.isArray(discovery?.services_to_sync) ? discovery.services_to_sync : [];
      const aggregated = {
        synced_at: new Date().toISOString(),
        inserted_count: 0,
        updated_count: 0,
        conflict_count: 0,
        deactivated_count: 0,
        synced_services: [],
        unsupported_services: Array.isArray(discovery?.unsupported_services) ? discovery.unsupported_services : [],
        ambiguous_services: Array.isArray(discovery?.ambiguous_services) ? discovery.ambiguous_services : [],
        unmatched_categories: Array.isArray(discovery?.unmatched_categories) ? discovery.unmatched_categories : [],
        network_errors: Array.isArray(discovery?.network_errors) ? [...discovery.network_errors] : [],
      };

      for (let idx = 0; idx < servicesToSync.length; idx++) {
        const svc = servicesToSync[idx];
        const label = `${String(svc?.network || "").toUpperCase()} ${String(svc?.data_type || "")} (#${svc?.service_id})`;
        if (btn) {
          btn.textContent = `Syncing ${idx + 1}/${servicesToSync.length}...`;
        }
        setProductStatusMessage(`Syncing service ${idx + 1} of ${servicesToSync.length}: ${label}...`);
        try {
          const stepRes = await invokeAdminAction({
            action: "sync_data_catalog",
            target_service_id: Number(svc.service_id),
          });
          aggregated.inserted_count += Number(stepRes?.inserted_count || 0);
          aggregated.updated_count += Number(stepRes?.updated_count || 0);
          aggregated.conflict_count += Number(stepRes?.conflict_count || 0);
          aggregated.deactivated_count += Number(stepRes?.deactivated_count || 0);
          if (Array.isArray(stepRes?.synced_services)) {
            aggregated.synced_services.push(...stepRes.synced_services);
          }
          if (Array.isArray(stepRes?.network_errors) && stepRes.network_errors.length > 0) {
            aggregated.network_errors.push(...stepRes.network_errors);
          }
          if (stepRes?.synced_at) {
            aggregated.synced_at = stepRes.synced_at;
          }
        } catch (svcErr) {
          aggregated.network_errors.push(`${label}: ${svcErr?.message || "sync failed"}`);
        }
      }

      await loadExamStoreAdmin();
      renderDataSyncSummary(aggregated);
      const insertedCount = aggregated.inserted_count;
      const updatedCount = aggregated.updated_count;
      const conflictCount = aggregated.conflict_count;
      const deactivatedCount = aggregated.deactivated_count;
      const errCount = aggregated.network_errors.length;
      const ambiguousCount = aggregated.ambiguous_services.length;
      const unsupportedCount = aggregated.unsupported_services.length;
      const hasIssues = errCount > 0 || conflictCount > 0 || ambiguousCount > 0;
      setProductStatusMessage(
        `${hasIssues ? "Sync finished with warnings/errors" : "Sync complete"} (${aggregated.synced_services.length}/${servicesToSync.length} services): ${insertedCount} inserted, ${updatedCount} updated, ${conflictCount} conflicts, ${deactivatedCount} deactivated${unsupportedCount ? `, ${unsupportedCount} unsupported` : ""}${errCount ? `, ${errCount} errors` : ""}.`,
        hasIssues
      );
    } catch (err) {
      setProductStatusMessage(err?.message || "Could not sync VTUGATE Data Catalogue.", true);
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  async function toggleWalletPause() {
    if (walletPauseToggleInFlight) return;
    const currentPaused = storeState.settings?.wallet_paused !== false;
    const nextPaused = !currentPaused;
    const pauseMsg = String(document.getElementById("storeCfgWalletPauseMsg")?.value || "").trim();
    if (pauseMsg.length > 300) {
      setWalletStatusMessage("Wallet pause message must be 300 characters or fewer.", true);
      return;
    }
    const btn = document.getElementById("storeWalletPauseToggleBtn");
    const prevText = btn ? btn.textContent : "";
    walletPauseToggleInFlight = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = nextPaused ? "Pausing..." : "Resuming...";
    }
    setWalletStatusMessage(nextPaused ? "Pausing wallet..." : "Resuming wallet...");
    try {
      await invokeAdminAction({
        action: "update_settings",
        wallet_paused: nextPaused,
        wallet_pause_message: pauseMsg,
      });
      await loadExamStoreAdmin();
      setWalletStatusMessage(
        nextPaused ? "Wallet paused and recorded in audit log." : "Wallet resumed and recorded in audit log."
      );
    } catch (err) {
      setWalletStatusMessage(err?.message || "Could not update wallet pause status.", true);
    } finally {
      walletPauseToggleInFlight = false;
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent =
          storeState.settings?.wallet_paused !== false ? "Resume Wallet" : "Pause Wallet";
      } else if (btn) {
        btn.textContent = prevText;
      }
    }
  }

  function renderVtugateServiceMonitor(data) {
    const box = el("storeVtugateServiceMonitor");
    if (!box) return;
    box.style.display = "block";
    if (!data || data.success !== true) {
      box.innerHTML = `<div style="color:#b91c1c;font-weight:700;">${escapeHtml(data?.message || "Could not load VTUGATE service monitor.")}</div>`;
      return;
    }
    const s = data.summary || {};
    const services = Array.isArray(data.services) ? data.services : [];
    const staleWarn = s.is_stale
      ? `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:700;margin-left:8px;">Stale Catalogue Warning</span>`
      : `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#dcfce7;color:#15803d;font-weight:700;margin-left:8px;">Fresh</span>`;

    const rowsHtml = services
      .map((svc) => {
        const badge = svc.is_available
          ? `<span class="payment-badge active">Available (${escapeHtml(svc.provider_status || "active")})</span>`
          : `<span class="payment-badge failed">Unavailable (${escapeHtml(svc.provider_status || "inactive")})</span>`;
        const newTag = svc.is_newly_discovered
          ? ` <span class="payment-badge pending">New</span>`
          : "";
        return `
          <tr>
            <td><strong>${escapeHtml(svc.service_id)}</strong>${newTag}</td>
            <td>${escapeHtml(svc.service_type || "other")}</td>
            <td>${escapeHtml(svc.network || "—")}</td>
            <td>${escapeHtml(svc.service_name || "—")}</td>
            <td>${badge}</td>
            <td>${escapeHtml(svc.last_checked_at || "—")}</td>
            <td>${escapeHtml(svc.last_available_at || "—")}</td>
          </tr>
        `;
      })
      .join("");

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <div><strong>VTUGATE Service Monitor</strong>${staleWarn}</div>
        <div style="font-size:11px;color:#475569;">
          Status: <strong>${escapeHtml(s.current_sync_status || "never_run")}</strong> ·
          Last Success: <strong>${escapeHtml(s.last_successful_sync_at || "Never")}</strong> ·
          Last Attempt: <strong>${escapeHtml(s.last_attempted_sync_at || "Never")}</strong>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:8px;">
        <span>Discovered: <strong>${Number(s.total_services || 0)}</strong></span>
        <span>Available: <strong style="color:#15803d;">${Number(s.available_services || 0)}</strong></span>
        <span>Unavailable: <strong style="color:#b91c1c;">${Number(s.unavailable_services || 0)}</strong></span>
        <span>Newly Discovered: <strong>${Number(s.newly_discovered_services || 0)}</strong></span>
        <span>Changed (24h): <strong>${Number(s.changed_services || 0)}</strong></span>
      </div>
      ${s.most_recent_error ? `<div style="color:#b91c1c;margin-bottom:8px;"><strong>Most Recent Error:</strong> ${escapeHtml(s.most_recent_error)}</div>` : ""}
      <div class="payment-table-wrap" style="max-height:260px;overflow:auto;">
        <table class="payment-table">
          <thead>
            <tr>
              <th>Service ID</th>
              <th>Category</th>
              <th>Network</th>
              <th>Name</th>
              <th>Provider Status</th>
              <th>Last Checked</th>
              <th>Last Available</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="7" class="empty-payments">No cached VTUGATE services yet. Click Refresh VTUGATE Services.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  async function loadVtugateServiceMonitor() {
    const box = el("storeVtugateServiceMonitor");
    if (box) {
      box.style.display = "block";
      box.textContent = "Loading VTUGATE service monitor...";
    }
    try {
      const data = await callStoreAdmin("get_vtugate_service_monitor", {});
      renderVtugateServiceMonitor(data);
    } catch (err) {
      renderVtugateServiceMonitor({ success: false, message: err?.message || "Failed to load service monitor." });
    }
  }

  async function refreshVtugateServices() {
    const btn = el("refreshVtugateServicesBtn");
    const box = el("storeVtugateServiceMonitor");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Refreshing Services...";
    }
    if (box) {
      box.style.display = "block";
      box.textContent = "Refreshing VTUGATE service catalogue...";
    }
    try {
      await callStoreAdmin("refresh_vtugate_services", {});
      await loadVtugateServiceMonitor();
    } catch (err) {
      renderVtugateServiceMonitor({ success: false, message: err?.message || "Service refresh failed." });
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Refresh VTUGATE Services";
      }
    }
  }

  function renderVtugateMappingManager(payload) {
    const el = document.getElementById("storeVtugateMappingManager");
    if (!el) return;
    const mappings = Array.isArray(payload?.mappings) ? payload.mappings : [];
    const history = Array.isArray(payload?.history) ? payload.history : [];
    const cachedServices = Array.isArray(payload?.cached_services) ? payload.cached_services : [];
    storeState.vtugateCachedServices = cachedServices;

    const serviceOptions = cachedServices
      .filter((s) => s.is_available === true)
      .map(
        (s) =>
          `<option value="${escapeHtml(String(s.service_id))}">${escapeHtml(String(s.service_id))} — ${escapeHtml(s.service_name || "Service " + s.service_id)} (${escapeHtml(s.service_type)}${s.raw_payload?.network_name ? " / " + escapeHtml(String(s.raw_payload.network_name)) : ""})</option>`,
      )
      .join("");

    const rowsHtml = mappings
      .map((m) => {
        const currentAvailBadge = m.current_service_present
          ? m.current_service_available
            ? '<span style="color:#15803d;font-weight:700;">Available</span>'
            : '<span style="color:#b91c1c;font-weight:700;">Unavailable</span>'
          : '<span style="color:#b45309;font-weight:700;">Absent</span>';
        const best = m.best_candidate;
        const suggestedText =
          m.outcome === "exact_ok"
            ? '<span style="color:#15803d;">Matched</span>'
            : best
              ? `<strong>${escapeHtml(String(best.service_id))}</strong> (${escapeHtml(best.service_name)})`
              : '<span style="color:#64748b;">No candidate</span>';
        const confColors = { high: "#15803d", medium: "#b45309", low: "#b91c1c", none: "#64748b" };
        const confBadge = `<span style="color:${confColors[m.confidence] || "#334155"};font-weight:700;text-transform:uppercase;">${escapeHtml(m.confidence)}</span>`;
        const selectId = `mapSelect_${escapeHtml(m.product_id)}`;
        const actionHtml =
          m.outcome === "exact_ok"
            ? `<select id="${selectId}" style="font-size:11px;max-width:160px;"><option value="">Change manually…</option>${serviceOptions}</select>
               <button type="button" onclick="window.examStoreAdmin?.applyVtugateServiceMapping?.('${escapeHtml(m.product_id)}','manual_select',document.getElementById('${selectId}')?.value)" style="font-size:11px;padding:3px 7px;">Set</button>`
            : `${best ? `<button type="button" onclick="window.examStoreAdmin?.applyVtugateServiceMapping?.('${escapeHtml(m.product_id)}','approve_suggestion','${escapeHtml(String(best.service_id))}')" style="font-size:11px;padding:3px 7px;background:#15803d;color:#fff;">Approve ${escapeHtml(String(best.service_id))}</button>` : ""}
               <button type="button" onclick="window.examStoreAdmin?.applyVtugateServiceMapping?.('${escapeHtml(m.product_id)}','reject_suggestion','${escapeHtml(String(best?.service_id || ""))}')" style="font-size:11px;padding:3px 7px;background:#64748b;color:#fff;">Reject</button>
               <select id="${selectId}" style="font-size:11px;max-width:150px;"><option value="">Select manually…</option>${serviceOptions}</select>
               <button type="button" onclick="window.examStoreAdmin?.applyVtugateServiceMapping?.('${escapeHtml(m.product_id)}','manual_select',document.getElementById('${selectId}')?.value)" style="font-size:11px;padding:3px 7px;">Apply</button>`;
        return `<tr>
          <td><strong>${escapeHtml(m.name)}</strong><br><span style="color:#64748b;font-size:11px;">${escapeHtml(m.category)}${m.network ? " • " + escapeHtml(m.network) : ""}</span></td>
          <td>${escapeHtml(String(m.current_service_id ?? "—"))} (${currentAvailBadge})</td>
          <td>${suggestedText}</td>
          <td>${confBadge}<br><span style="font-size:11px;color:#475569;">${escapeHtml(m.reason)}</span></td>
          <td>${actionHtml}</td>
        </tr>`;
      })
      .join("");

    const historyHtml = history
      .slice(0, 10)
      .map((h) => {
        const canRevert =
          (h.status === "approved" || h.status === "auto_applied") &&
          h.previous_service_id;
        return `<tr>
          <td style="font-size:11px;">${escapeHtml(String(h.created_at || "").slice(0, 19).replace("T", " "))}</td>
          <td>${escapeHtml(String(h.previous_service_id ?? "—"))} → <strong>${escapeHtml(String(h.new_service_id ?? "—"))}</strong></td>
          <td><span style="font-weight:700;">${escapeHtml(String(h.status))}</span> (${escapeHtml(String(h.match_confidence))})</td>
          <td style="font-size:11px;">${escapeHtml(String(h.match_reason || ""))}</td>
          <td>${canRevert ? `<button type="button" onclick="window.examStoreAdmin?.applyVtugateServiceMapping?.('${escapeHtml(String(h.product_id))}','revert_mapping','${escapeHtml(String(h.previous_service_id))}','${escapeHtml(String(h.id))}')" style="font-size:11px;padding:2px 6px;background:#b45309;color:#fff;">Revert</button>` : "—"}</td>
        </tr>`;
      })
      .join("");

    el.style.display = "block";
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>VTUGATE Flexible Service Mappings (${mappings.length})</strong>
        <button type="button" onclick="document.getElementById('storeVtugateMappingManager').style.display='none'" style="font-size:11px;padding:2px 8px;">Close</button>
      </div>
      <div style="overflow:auto;max-height:260px;margin-bottom:10px;">
        <table class="payment-table" style="font-size:12px;">
          <thead><tr><th>Product</th><th>Current ID</th><th>Suggested</th><th>Match Explanation</th><th>Actions</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="5">No mappings to review.</td></tr>'}</tbody>
        </table>
      </div>
      <details>
        <summary style="cursor:pointer;font-weight:700;font-size:12px;">Mapping History (${history.length})</summary>
        <div style="overflow:auto;max-height:200px;margin-top:6px;">
          <table class="payment-table" style="font-size:11px;">
            <thead><tr><th>Time</th><th>Change</th><th>Status</th><th>Reason</th><th>Revert</th></tr></thead>
            <tbody>${historyHtml || '<tr><td colspan="5">No mapping history yet.</td></tr>'}</tbody>
          </table>
        </div>
      </details>
    `;
  }

  async function loadVtugateServiceMappings() {
    const btn = document.getElementById("loadVtugateMappingsBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Loading…";
    }
    try {
      const data = await callAdminFunction("store-admin-actions", {
        action: "list_mapping_suggestions",
      });
      renderVtugateMappingManager(data);
    } catch (err) {
      setProductStatus(err.message || "Failed to load service mappings.", "#b91c1c");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Service Mappings";
      }
    }
  }

  async function applyVtugateServiceMapping(productId, mode, serviceId, historyId) {
    if ((mode === "approve_suggestion" || mode === "manual_select") && !serviceId) {
      setProductStatus("Please select a service ID first.", "#b45309");
      return;
    }
    try {
      const data = await callAdminFunction("store-admin-actions", {
        action: "apply_service_mapping",
        product_id: productId,
        mode,
        service_id: serviceId ? Number(serviceId) : null,
        history_id: historyId || null,
      });
      setProductStatus(
        `Mapping updated (${data.mode}): ${data.previous_service_id ?? "—"} → ${data.new_service_id ?? "unchanged"}.`,
        "#15803d",
      );
      await loadVtugateServiceMappings();
    } catch (err) {
      setProductStatus(err.message || "Failed to update service mapping.", "#b91c1c");
    }
  }

  window.examStoreAdmin = {
    load: loadExamStoreAdmin,
    saveSettings: saveStoreSettings,
    toggleWalletPause,
    openLogsModal,
    closeLogsModal,
    applyLogsFilters,
    resetLogsFilters,
    refreshLogs,
    nextLogsPage,
    prevLogsPage,
    renderProducts: renderProductsTable,
    renderConflicts: renderConflictsTable,
    reviewVtugateDataPlan,
    resolveVtugateConflict,
    checkDataCatalogue,
    checkEducationCatalogue,
    loadVtugateServiceMonitor,
    refreshVtugateServices,
    loadVtugateServiceMappings,
    applyVtugateServiceMapping,
    copyCatalogueDiagnosticJson,
    previewVtugateBulkActivation,
    repriceVtugateZeroMarkupPreview,
    applyVtugateZeroMarkupReprice,
    applyVtugateBulkActivation,
    syncDataCatalog,
    renderOrders: renderOrdersTable,
    renderWallets: renderWalletsTable,
    renderDeposits: renderDepositsTable,
    onOrderSearchInput,
    searchOrders: searchOrdersFromBackend,
  };
})();
