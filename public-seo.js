(function (window, document) {
  "use strict";

  var ROOT = "https://exampilot.com.ng";
  var GA_MEASUREMENT_ID = "G-SJ14FWR89F";
  var LOGO = "/assets/logo/logo-compact.svg";
  var LIGHT_LOGO = "/assets/logo/logo-mono-light.svg";
  var SYMBOL = "/assets/logo/logo-symbol.svg";
  var FAVICON = "/assets/logo/favicon.svg";
  var APPLE_TOUCH_ICON = "/assets/logo/apple-touch-icon.png";
  var OG_IMAGE = "/assets/logo/og-image.png";

  function ensureGoogleAnalytics() {
    if (window._epGA4Initialized) {
      return;
    }
    window._epGA4Initialized = true;
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== "function") {
      window.gtag = function () {
        window.dataLayer.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", GA_MEASUREMENT_ID);
    }
    var existingScript = document.querySelector('script[src*="googletagmanager.com/gtag/js?id="]');
    if (!existingScript) {
      var script = document.createElement("script");
      script.async = true;
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_MEASUREMENT_ID);
      var head = document.head || document.getElementsByTagName("head")[0] || document.documentElement;
      if (head) {
        head.appendChild(script);
      }
    }
  }

  function trackEvent(eventName, params) {
    try {
      if (typeof window.gtag === "function") {
        window.gtag("event", eventName, params || {});
      }
    } catch (_) {}
  }

  var studyNavigation = [
    ["JAMB", "/jamb/", "jamb"],
    ["WAEC", "/waec/", "waec"],
    ["NECO", "/neco/", "neco"],
    ["NABTEB", "/nabteb/", "nabteb"]
  ];

  var practiceNavigation = [
    ["Mock Exams", "/mock-exams/", "clipboard"],
    ["UTME Challenge 2027", "/weekly-utme-challenge/", "trophy"],
    ["AI Tutor", "/ai-tutor/", "sparkle"]
  ];

  var exploreNavigation = [
    ["About ExamPilot", "/about/", "book"],
    ["FAQ", "/faq/", "lightbulb"],
    ["Articles & Resources", "/articles/", "article"],
    ["Exam Tips & Guides", "/how-to-prepare-for-jamb/", "lightbulb"]
  ];

  var servicesNavigation = [
    ["Store Overview", "/store/", "ticket"],
    ["Airtime Recharge", "/airtime-recharge/", "phone"],
    ["Data Bundles", "/data-bundles/", "wifi"],
    ["WAEC Result Checker PIN", "/waec-result-checker-pin/", "ticket"],
    ["JAMB ePIN", "/jamb-epin/", "jamb"],
    ["NABTEB PIN", "/nabteb-pin/", "ticket"]
  ];

  var desktopNavigation = [
    ["Home", "/", "home"],
    ["About", "/about/", "book"],
    ["Store", "/store/", "ticket"],
    ["FAQ", "/faq/", "lightbulb"],
    ["JAMB", "/jamb/", "book"],
    ["WAEC", "/waec/", "book"],
    ["NECO", "/neco/", "book"],
    ["NABTEB", "/nabteb/", "book"],
    ["Mock Exams", "/mock-exams/", "exam"],
    ["UTME Challenge 2027", "/weekly-utme-challenge/", "challenge"],
    ["AI Tutor", "/ai-tutor/", "sparkle"],
    ["Articles & Resources", "/articles/", "book"],
    ["Airtime Recharge", "/airtime-recharge/", "phone"],
    ["Data Bundles", "/data-bundles/", "wifi"],
    ["WAEC Result Checker PIN", "/waec-result-checker-pin/", "ticket"],
    ["JAMB ePIN", "/jamb-epin/", "jamb"],
    ["NABTEB PIN", "/nabteb-pin/", "ticket"],
    ["Exam Tips & Guides", "/how-to-prepare-for-jamb/", "exam"],
    ["Download App", "/download/", "download"]
  ];

  var mobileNavigationIcons = {
    home: '<path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9"/><path d="M9 21v-7h6v7"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5v14A2.5 2.5 0 0 1 6.5 17H20"/>',
    exam: '<path d="M8 3h8l4 4v14H4V3z"/><path d="M16 3v5h5"/><path d="M8 13h8M8 17h8"/>',
    challenge: '<path d="m12 3 2.6 5.3 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.2 5.9-.9z"/>',
    sparkle: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    arrow: '<path d="M4 12h15"/><path d="m13 5 7 7-7 7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    userPlus: '<circle cx="9" cy="8" r="4"/><path d="M2 20a7 7 0 0 1 14 0"/><path d="M19 8v6M16 11h6"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
    wifi: '<path d="M5 9a11 11 0 0 1 14 0"/><path d="M8 12a6.5 6.5 0 0 1 8 0"/><path d="M11 15a2 2 0 0 1 2 0"/><path d="M12 19h.01"/>',
    ticket: '<path d="M2 9a2 2 0 0 0 0 4v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0 0-4V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 2v2M13 6v2M13 10v2M13 14v2M13 18v2"/>',
    graduation: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
    jamb: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>',
    waec: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"/><path d="m9.5 12 2 2 3.5-4"/>',
    neco: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h8M8 11h6"/>',
    nabteb: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    practice: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4V8z"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    explore: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    article: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8M8 9h2"/>',
    lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>'
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  }

  function resolveUrl(path) {
    return new URL(path || "/", ROOT + "/").href;
  }

  function linkMarkup(label, href, currentPath) {
    var current = currentPath && currentPath === href;
    return '<a href="' + escapeHtml(href) + '"' +
      (current ? ' aria-current="page"' : "") + ">" +
      escapeHtml(label) + "</a>";
  }

  function navigationIconMarkup(name, className) {
    return '<svg class="' + className + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      mobileNavigationIcons[name] +
      "</svg>";
  }

  function navigationLinkMarkup(item, currentPath, className) {
    var current = currentPath && currentPath === item[1];
    return '<a class="' + className + (item[1] === "/download/" ? " seo-primary-nav__link--download" : "") +
      '" href="' + escapeHtml(item[1]) + '"' +
      (current ? ' aria-current="page"' : "") + ">" +
      navigationIconMarkup(item[2], className + "__icon") +
      "<span>" + escapeHtml(item[0]) + "</span>" +
      "</a>";
  }

  function mobileLinkMarkup(item, currentPath, linkClass) {
    var current = currentPath && currentPath === item[1];
    return '<a class="' + linkClass + '" href="' + escapeHtml(item[1]) + '"' +
      (current ? ' aria-current="page"' : "") + ">" +
      navigationIconMarkup(item[2], "seo-mobile-nav__icon") +
      '<span class="seo-mobile-nav__label">' + escapeHtml(item[0]) + "</span>" +
      "</a>";
  }

  function mobileDropdownMarkup(panelId, label, iconName, items, currentPath) {
    return '<div class="seo-mobile-nav__group">' +
      '<button class="seo-mobile-nav__trigger" type="button" aria-expanded="false" aria-controls="' + escapeHtml(panelId) + '">' +
        navigationIconMarkup(iconName, "seo-mobile-nav__icon") +
        '<span class="seo-mobile-nav__label">' + escapeHtml(label) + "</span>" +
        navigationIconMarkup("chevron", "seo-mobile-nav__chevron") +
      "</button>" +
      '<div class="seo-mobile-nav__panel" id="' + escapeHtml(panelId) + '" hidden>' +
        items.map(function (item) {
          return mobileLinkMarkup(item, currentPath, "seo-mobile-nav__sublink");
        }).join("") +
      "</div>" +
    "</div>";
  }

  function renderHeader(target, options) {
    var element = typeof target === "string" ? document.querySelector(target) : target;
    var settings = options || {};

    if (!element) {
      throw new Error("Public SEO header target was not found.");
    }

    var currentPath = settings.currentPath || "";
    var desktopLinks = desktopNavigation.map(function (item) {
      return navigationLinkMarkup(item, currentPath, "seo-primary-nav__link");
    }).join("");

    element.innerHTML =
      '<header class="seo-header">' +
        '<div class="seo-container seo-header__inner">' +
          '<a class="seo-brand" href="/" aria-label="ExamPilot home">' +
            '<img class="ep-logo" src="' + escapeHtml(settings.logo || LIGHT_LOGO) + '" alt="ExamPilot">' +
          "</a>" +
          '<a class="seo-cta seo-cta--primary seo-header__cta" href="/student.html"' +
            (currentPath === "/student.html" ? ' aria-current="page"' : "") + ">" +
            "<span>Start Practicing</span>" +
            navigationIconMarkup("arrow", "seo-header__action-icon") +
          "</a>" +
          '<button class="seo-menu-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="public-mobile-nav">' +
            '<svg class="seo-menu-toggle__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false">' +
              '<path class="seo-menu-toggle__bars" d="M4 6h16M4 12h16M4 18h16"/>' +
              '<path class="seo-menu-toggle__close" d="m6 6 12 12M18 6 6 18"/>' +
            "</svg>" +
            '<span class="seo-menu-toggle__label">Menu</span>' +
          "</button>" +
          '<nav class="seo-primary-nav" aria-label="Primary navigation">' +
            desktopLinks +
          "</nav>" +
        "</div>" +
        '<nav class="seo-mobile-nav" id="public-mobile-nav" aria-label="Mobile navigation" data-open="false" hidden>' +
          '<div class="seo-mobile-nav__inner">' +
            '<div class="seo-mobile-nav__auth-row">' +
              mobileLinkMarkup(["Sign In", "/student.html", "user"], currentPath, "seo-mobile-nav__auth seo-mobile-nav__auth--outline") +
              mobileLinkMarkup(["Register", "/student.html#register", "userPlus"], currentPath, "seo-mobile-nav__auth seo-mobile-nav__auth--solid") +
            "</div>" +
            mobileLinkMarkup(["Home", "/", "home"], currentPath, "seo-mobile-nav__row") +
            mobileDropdownMarkup("seo-mobile-panel-study", "Study", "graduation", studyNavigation, currentPath) +
            mobileDropdownMarkup("seo-mobile-panel-practice", "Practice & Test", "practice", practiceNavigation, currentPath) +
            mobileDropdownMarkup("seo-mobile-panel-explore", "Explore", "explore", exploreNavigation, currentPath) +
            mobileDropdownMarkup("seo-mobile-panel-services", "Services", "ticket", servicesNavigation, currentPath) +
            mobileLinkMarkup(["Download App", "/download/", "download"], currentPath, "seo-mobile-nav__row seo-mobile-nav__row--download") +
          "</div>" +
        "</nav>" +
      "</header>";

    var button = element.querySelector(".seo-menu-toggle");
    var mobileNav = element.querySelector("#public-mobile-nav");
    var dropdownTriggers = mobileNav.querySelectorAll(".seo-mobile-nav__trigger");
    var mobileNavCloseTimer;

    function collapseMobileDropdowns() {
      dropdownTriggers.forEach(function (trigger) {
        var panelId = trigger.getAttribute("aria-controls");
        var panel = panelId ? document.getElementById(panelId) : null;
        trigger.setAttribute("aria-expanded", "false");
        if (panel) {
          panel.hidden = true;
        }
      });
    }

    function setMobileNavOpen(open, restoreFocus) {
      window.clearTimeout(mobileNavCloseTimer);
      button.setAttribute("aria-expanded", String(open));
      button.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
      button.querySelector(".seo-menu-toggle__label").textContent = open ? "Close" : "Menu";
      mobileNav.dataset.open = String(open);
      if (open) {
        mobileNav.hidden = false;
        window.requestAnimationFrame(function () {
          if (button.getAttribute("aria-expanded") === "true") {
            mobileNav.dataset.open = "true";
          }
        });
      } else {
        collapseMobileDropdowns();
        mobileNavCloseTimer = window.setTimeout(function () {
          if (button.getAttribute("aria-expanded") === "false") {
            mobileNav.hidden = true;
          }
        }, 220);
      }
      if (restoreFocus) {
        button.focus();
      }
    }

    button.addEventListener("click", function () {
      var isOpen = button.getAttribute("aria-expanded") === "true";
      setMobileNavOpen(!isOpen, isOpen);
    });

    dropdownTriggers.forEach(function (trigger) {
      trigger.addEventListener("click", function () {
        var isExpanded = trigger.getAttribute("aria-expanded") === "true";
        var panelId = trigger.getAttribute("aria-controls");
        var panel = panelId ? document.getElementById(panelId) : null;
        trigger.setAttribute("aria-expanded", String(!isExpanded));
        if (panel) {
          panel.hidden = isExpanded;
        }
      });
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 760 && button.getAttribute("aria-expanded") === "true") {
        setMobileNavOpen(false, false);
      }
    });

    mobileNav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        setMobileNavOpen(false, false);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && button.getAttribute("aria-expanded") === "true") {
        setMobileNavOpen(false, true);
      }
    });
  }

  function renderBreadcrumbs(target, items) {
    var element = typeof target === "string" ? document.querySelector(target) : target;

    if (!element) {
      throw new Error("Public SEO breadcrumb target was not found.");
    }

    if (!Array.isArray(items) || !items.length) {
      throw new Error("Public SEO breadcrumbs require at least one item.");
    }

    element.innerHTML =
      '<nav class="seo-breadcrumbs" aria-label="Breadcrumb">' +
        "<ol>" +
          items.map(function (item, index) {
            var isCurrent = index === items.length - 1;
            if (isCurrent) {
              return '<li aria-current="page">' + escapeHtml(item.label) + "</li>";
            }
            return "<li>" + linkMarkup(item.label, item.href) + "</li>";
          }).join("") +
        "</ol>" +
      "</nav>";
  }

  function upsertMeta(attribute, value, content) {
    if (!content) {
      return;
    }

    var selector = "meta[" + attribute + '="' + value.replace(/"/g, '\\"') + '"]';
    var element = document.head.querySelector(selector);

    if (!element) {
      element = document.createElement("meta");
      element.setAttribute(attribute, value);
      document.head.appendChild(element);
    }

    element.setAttribute("content", content);
  }

  function setCanonical(href) {
    var canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = resolveUrl(href);
  }

  function ensureBrandLinks() {
    var favicon = document.head.querySelector('link[rel="icon"]');
    if (!favicon) {
      favicon = document.createElement("link");
      favicon.rel = "icon";
      favicon.type = "image/svg+xml";
      document.head.appendChild(favicon);
    }
    favicon.href = FAVICON;

    var appleIcon = document.head.querySelector('link[rel="apple-touch-icon"]');
    if (!appleIcon) {
      appleIcon = document.createElement("link");
      appleIcon.rel = "apple-touch-icon";
      document.head.appendChild(appleIcon);
    }
    appleIcon.href = APPLE_TOUCH_ICON;
  }

  function setMetadata(options) {
    var settings = options || {};
    var title = String(settings.title || "").trim();
    var description = String(settings.description || "").trim();
    var canonical = settings.canonical || "/";
    var robots = settings.robots || "index,follow";
    var image = settings.image || OG_IMAGE;
    var absoluteImage = resolveUrl(image);
    var absoluteCanonical = resolveUrl(canonical);

    if (!title || !description) {
      throw new Error("Public SEO metadata requires a title and description.");
    }

    document.title = title;
    ensureBrandLinks();
    upsertMeta("name", "description", description);
    upsertMeta("name", "robots", robots);
    upsertMeta("property", "og:type", "website");
    upsertMeta("property", "og:site_name", "ExamPilot");
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:url", absoluteCanonical);
    upsertMeta("property", "og:image", absoluteImage);
    upsertMeta("property", "og:image:alt", "ExamPilot");
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:image", absoluteImage);
    upsertMeta("name", "twitter:image:alt", "ExamPilot");
    setCanonical(canonical);
  }

  function addStructuredData(data) {
    if (!data || typeof data !== "object" || !data["@type"]) {
      throw new Error("Structured data requires an object with an @type.");
    }

    var script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(data);
    document.head.appendChild(script);
    return script;
  }

  function organizationData() {
    return {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": ROOT + "/#organization",
      name: "ExamPilot",
      url: ROOT + "/",
      logo: resolveUrl("/assets/logo/logo-compact.svg"),
      email: "support@exampilot.com.ng",
      contactPoint: [
        {
          "@type": "ContactPoint",
          telephone: "+2349155371499",
          contactType: "customer support",
          email: "support@exampilot.com.ng",
          availableLanguage: ["en"]
        }
      ],
      sameAs: [
        "https://youtube.com/@exampilotng1",
        "https://whatsapp.com/channel/0029VbEVryL3GJOpGf7Dre2U"
      ]
    };
  }

  function websiteData() {
    return {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "ExamPilot",
      url: ROOT + "/",
      publisher: { "@id": ROOT + "/#organization" }
    };
  }

  function webpageData(options) {
    var settings = options || {};
    return {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: settings.name,
      url: resolveUrl(settings.url || "/"),
      description: settings.description,
      isPartOf: { "@id": ROOT + "/#website" },
      publisher: { "@id": ROOT + "/#organization" }
    };
  }

  function breadcrumbData(items) {
    return {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: (items || []).map(function (item, index) {
        return {
          "@type": "ListItem",
          position: index + 1,
          name: item.label,
          item: resolveUrl(item.href || "/")
        };
      })
    };
  }

  window.ExamPilotPublicSEO = {
    addStructuredData: addStructuredData,
    breadcrumbData: breadcrumbData,
    ensureGoogleAnalytics: ensureGoogleAnalytics,
    organizationData: organizationData,
    renderBreadcrumbs: renderBreadcrumbs,
    renderFooter: renderFooter,
    renderHeader: renderHeader,
    setMetadata: setMetadata,
    trackEvent: trackEvent,
    websiteData: websiteData,
    webpageData: webpageData,
    gaMeasurementId: GA_MEASUREMENT_ID,
    assets: {
      favicon: FAVICON,
      logo: LOGO,
      lightLogo: LIGHT_LOGO,
      ogImage: OG_IMAGE,
      symbol: SYMBOL
    }
  };

  function renderFooter(target) {
    var element = typeof target === "string" ? document.querySelector(target) : target;

    if (!element) {
      throw new Error("Public SEO footer target was not found.");
    }

    element.innerHTML =
      '<footer class="seo-footer">' +
        '<div class="seo-container">' +
          '<div class="seo-footer__grid">' +
            '<div class="seo-footer__brand">' +
              '<a class="seo-brand" href="/" aria-label="ExamPilot home">' +
                '<img class="ep-logo" src="' + LIGHT_LOGO + '" alt="ExamPilot">' +
              "</a>" +
              '<p class="seo-footer__description">Nigeria\'s premier exam preparation platform for JAMB, WAEC, NECO, and NABTEB with focused CBT practice, AI tutoring, and syllabus guidance.</p>' +
              '<div class="seo-footer__contact">' +
                '<a class="seo-footer__email" href="mailto:support@exampilot.com.ng" aria-label="Email ExamPilot Support">' +
                  '<svg class="seo-footer__icon seo-footer__icon--email" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>' +
                  '<span>support@exampilot.com.ng</span>' +
                '</a>' +
                '<a class="seo-footer__email" href="https://wa.me/2349155371499" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp ExamPilot Support">' +
                  '<span>WhatsApp Support: 09155371499</span>' +
                '</a>' +
                '<a class="seo-footer__email" href="https://whatsapp.com/channel/0029VbEVryL3GJOpGf7Dre2U" target="_blank" rel="noopener noreferrer" aria-label="Official ExamPilot WhatsApp Channel">' +
                  '<span>Official WhatsApp Channel (Updates)</span>' +
                '</a>' +
              '</div>' +
              '<div class="seo-footer__social" aria-label="Official Social Channels">' +
                '<a class="seo-footer__social-link" href="https://youtube.com/@exampilotng1" target="_blank" rel="noopener noreferrer" aria-label="ExamPilot on YouTube" title="ExamPilot on YouTube">' +
                  '<svg class="seo-footer__icon seo-footer__icon--youtube" viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">' +
                    '<path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>' +
                  '</svg>' +
                  '<span class="seo-sr-only">ExamPilot on YouTube</span>' +
                '</a>' +
              '</div>' +
            "</div>" +
            '<div><h2>Exams</h2><ul>' +
              '<li><a href="/jamb/">JAMB (UTME)</a></li>' +
              '<li><a href="/waec/">WAEC (WASSCE)</a></li>' +
              '<li><a href="/neco/">NECO (SSCE)</a></li>' +
              '<li><a href="/nabteb/">NABTEB (NBC/NTC)</a></li>' +
            "</ul></div>" +
            '<div><h2>Features</h2><ul>' +
              '<li><a href="/mock-exams/">CBT Mock Exams</a></li>' +
              '<li><a href="/ai-tutor/">AI Study Tutor</a></li>' +
              '<li><a href="/daily-challenge/">Daily Challenge</a></li>' +
              '<li><a href="/novels/">Literature Library</a></li>' +
            "</ul></div>" +
            '<div><h2>Services</h2><ul>' +
              '<li><a href="/store/">Store Overview</a></li>' +
              '<li><a href="/airtime-recharge/">Airtime Recharge</a></li>' +
              '<li><a href="/data-bundles/">Data Bundles</a></li>' +
              '<li><a href="/waec-result-checker-pin/">WAEC Result Checker PIN</a></li>' +
              '<li><a href="/jamb-epin/">JAMB ePIN</a></li>' +
              '<li><a href="/nabteb-pin/">NABTEB PIN</a></li>' +
            "</ul><h2>Resources &amp; Legal</h2><ul>" +
              '<li><a href="/about/">About ExamPilot</a></li>' +
              '<li><a href="/faq/">FAQ</a></li>' +
              '<li><a href="/jamb/cbt/">JAMB CBT Practice</a></li>' +
              '<li><a href="/jamb/syllabus/">JAMB Syllabus</a></li>' +
              '<li><a href="/jamb/practice-questions/">Practice Questions</a></li>' +
              '<li><a href="/jamb/brochure/">Brochure &amp; Courses</a></li>' +
              '<li><a href="/student.html">Sign In</a></li>' +
              '<li><a href="/student.html#register">Register</a></li>' +
              '<li><a href="/privacy/">Privacy Policy</a></li>' +
              '<li><a href="/refund-policy/">Refund Policy</a></li>' +
              '<li><a href="/terms.html">Terms &amp; Conditions</a></li>' +
              '<li><a href="/contact/">Contact &amp; Support</a></li>' +
            "</ul></div>" +
          "</div>" +
          '<div class="seo-footer__bottom"><span>© ' + new Date().getFullYear() + ' ExamPilot · <a href="/about/" style="color:inherit;text-decoration:underline;">About</a> · <a href="/faq/" style="color:inherit;text-decoration:underline;">FAQ</a> · <a href="/privacy/" style="color:inherit;text-decoration:underline;">Privacy</a> · <a href="/refund-policy/" style="color:inherit;text-decoration:underline;">Refund Policy</a> · <a href="/terms.html" style="color:inherit;text-decoration:underline;">Terms</a> · <a href="mailto:support@exampilot.com.ng" style="color:inherit;text-decoration:underline;">support@exampilot.com.ng</a></span><span>Study smarter. Prepare with purpose.</span></div>' +
        "</div>" +
      "</footer>";
  }

  ensureGoogleAnalytics();
}(window, document));
