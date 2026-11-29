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
    ["JAMB", "/jamb/", "book"],
    ["WAEC", "/waec/", "book"],
    ["NECO", "/neco/", "book"],
    ["NABTEB", "/nabteb/", "book"]
  ];

  var practiceNavigation = [
    ["Mock Exams", "/mock-exams/", "exam"],
    ["UTME Challenge 2027", "/weekly-utme-challenge/", "challenge"],
    ["AI Tutor", "/ai-tutor/", "sparkle"]
  ];

  var exploreNavigation = [
    ["Articles & Resources", "/articles/", "book"],
    ["Exam Tips & Guides", "/how-to-prepare-for-jamb/", "exam"]
  ];

  var desktopNavigation = [
    ["Home", "/", "home"],
    ["JAMB", "/jamb/", "book"],
    ["WAEC", "/waec/", "book"],
    ["NECO", "/neco/", "book"],
    ["NABTEB", "/nabteb/", "book"],
    ["Mock Exams", "/mock-exams/", "exam"],
    ["UTME Challenge 2027", "/weekly-utme-challenge/", "challenge"],
    ["AI Tutor", "/ai-tutor/", "sparkle"],
    ["Articles & Resources", "/articles/", "book"],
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
    arrow: '<path d="M4 12h15"/><path d="m13 5 7 7-7 7"/>'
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

  function mobileLinkMarkup(item, currentPath) {
    var current = currentPath && currentPath === item[1];
    return '<a class="seo-mobile-nav__link" href="' + escapeHtml(item[1]) + '"' +
      (current ? ' aria-current="page"' : "") + ">" +
      navigationIconMarkup(item[2], "seo-mobile-nav__icon") +
      "<span>" + escapeHtml(item[0]) + "</span>" +
      "</a>";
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
            mobileLinkMarkup(["Home", "/", "home"], currentPath) +
            '<div class="seo-mobile-nav__section">' +
              '<p class="seo-mobile-nav__section-label">Study</p>' +
              '<div class="seo-mobile-nav__grid">' +
                studyNavigation.map(function (item) {
                  return mobileLinkMarkup(item, currentPath);
                }).join("") +
              "</div>" +
            "</div>" +
            '<div class="seo-mobile-nav__section">' +
              '<p class="seo-mobile-nav__section-label">Practice &amp; Test</p>' +
              '<div class="seo-mobile-nav__grid">' +
                practiceNavigation.map(function (item) {
                  return mobileLinkMarkup(item, currentPath);
                }).join("") +
              "</div>" +
            "</div>" +
            '<div class="seo-mobile-nav__section">' +
              '<p class="seo-mobile-nav__section-label">Explore</p>' +
              '<div class="seo-mobile-nav__grid">' +
                exploreNavigation.map(function (item) {
                  return mobileLinkMarkup(item, currentPath);
                }).join("") +
              "</div>" +
            "</div>" +
            '<section class="seo-mobile-download" aria-labelledby="seo-mobile-download-title">' +
              '<div class="seo-mobile-download__copy">' +
                '<h2 id="seo-mobile-download-title">Download App</h2>' +
                "<p>Practice on the go with the ExamPilot Android app.</p>" +
              "</div>" +
              '<a class="seo-mobile-download__button" href="/download/"' +
                (currentPath === "/download/" ? ' aria-current="page"' : "") + ">" +
                "<span>Download Now</span>" +
                navigationIconMarkup("download", "seo-mobile-download__icon") +
              "</a>" +
            "</section>" +
          "</div>" +
        "</nav>" +
      "</header>";

    var button = element.querySelector(".seo-menu-toggle");
    var mobileNav = element.querySelector("#public-mobile-nav");
    var mobileNavCloseTimer;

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
      sameAs: [
        "https://youtube.com/@exampilotng1"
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
            '<div><h2>Resources</h2><ul>' +
              '<li><a href="/jamb/cbt/">JAMB CBT Practice</a></li>' +
              '<li><a href="/jamb/syllabus/">JAMB Syllabus</a></li>' +
              '<li><a href="/jamb/practice-questions/">Practice Questions</a></li>' +
              '<li><a href="/jamb/brochure/">Brochure &amp; Courses</a></li>' +
              '<li><a href="/student.html">Sign In / Register</a></li>' +
              '<li><a href="/terms.html">Terms &amp; Policies</a></li>' +
              '<li><a href="mailto:support@exampilot.com.ng">Support &amp; Contact</a></li>' +
            "</ul></div>" +
          "</div>" +
          '<div class="seo-footer__bottom"><span>© ' + new Date().getFullYear() + ' ExamPilot · <a href="/terms.html" style="color:inherit;text-decoration:underline;">Terms &amp; Policies</a> · <a href="mailto:support@exampilot.com.ng" style="color:inherit;text-decoration:underline;">support@exampilot.com.ng</a></span><span>Study smarter. Prepare with purpose.</span></div>' +
        "</div>" +
      "</footer>";
  }

  ensureGoogleAnalytics();
}(window, document));
