(() => {
  'use strict';

  const config = window.safwatMarketingConfig || {};
  const preferenceKey = 'safwat-snap-marketing-v1';
  // The previous card could be dismissed without making a privacy choice.
  const entranceKey = 'safwat-entrance-dismissed-v2';
  const denialKey = preferenceKey + '-session-denial';
  const analyticsGrant = 'allow-analytics-v1';
  const landingUrl = location.href;
  const snapScript = 'https://sc-static.net/scevent.min.js';
  const tiktokEndpoint = 'https://analytics.tiktok.com/i18n/pixel/events.js';
  const tiktokScript = tiktokEndpoint + '?sdkid=' + encodeURIComponent(config.tiktokPixelId) + '&lib=ttq';
  let preference;
  let entranceOpened = false;
  let currentPage;
  let lastSentPage;
  let initialized = false;
  let googleInitialized = false;
  let analyticsInitialized = false;
  let lastAnalyticsPage;
  const recentContacts = new Map();
  const contactRepeatWindowMs = 1000;
  const recentContactKey = preferenceKey + '-recent-contact';
  let consentRevision = 0;

  const hasGrant = () => preference === 'allow' || preference === analyticsGrant;
  try {
    preference = localStorage.getItem(preferenceKey);
    entranceOpened = localStorage.getItem(entranceKey) === '1' ||
      hasGrant() || preference === 'deny';
  } catch {
    preference = 'deny';
  }
  try {
    if (sessionStorage.getItem(denialKey) === 'deny') preference = 'deny';
  } catch {}

  const allowed = () => hasGrant() && !window.navigator?.globalPrivacyControl;
  const localReview = config.reviewMeasurement === true &&
    (location.origin === 'https://localhost:8898' || location.hostname === '127.0.0.1');
  const hostedReview = config.reviewMeasurement === true &&
    location.origin === "https://safwat-project02-review.safwat-alengaz.workers.dev";
  const requestsAnalyticsConsent = !!config.googleAnalyticsId || localReview || hostedReview;
  const collectorAllowed = () => requestsAnalyticsConsent &&
    preference === analyticsGrant && allowed() && navigator.doNotTrack !== '1';
  const analyticsAllowed = () => !!config.googleAnalyticsId && collectorAllowed();
  function loadScript(src, mayLoad = allowed, retry = true) {
    const script = document.createElement('script');
    script.async = true;
    script.src = src;
    if (retry) script.onerror = () => {
      script.remove();
      // Keep SDK commands already queued. Retry the script, never the events.
      window.setTimeout(() => {
        if (mayLoad()) loadScript(src, mayLoad, false);
      }, 1000);
    };
    document.head.append(script);
  }

  function preloadScript(src) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'script';
    link.href = src;
    document.head.append(link);
  }

  function dispatch(platform, send) {
    try {
      send();
    } catch (error) {
      console.warn('Safwat measurement failed for ' + platform, error);
    }
  }

  function initializeSnap(pixelId) {
    const snaptr = function () {
      if (snaptr.handleRequest) snaptr.handleRequest.apply(snaptr, arguments);
      else snaptr.queue.push(arguments);
    };
    snaptr.queue = [];
    window.snaptr = snaptr;
    loadScript(snapScript);
    snaptr('init', pixelId);
  }

  function googlePageContext() {
    const url = currentPage ? new URL(currentPage.replace(/^\//, ''), document.baseURI) : new URL(location.href);
    return { page_location: url.origin + url.pathname, page_referrer: '' };
  }

  function whenRouteMatches(path, canSend, send, retries = 8) {
    if (path !== currentPage || !canSend()) return;
    // Flutter can report the new route before updating browser history.
    // Pixel SDKs read the real URL when building the event.
    const normalize = (pathname) => pathname.replace(/\/$/, '');
    if (normalize(new URL(googlePageContext().page_location).pathname) !== normalize(new URL(location.href).pathname)) {
      if (retries) window.setTimeout(() => whenRouteMatches(path, canSend, send, retries - 1), 25);
      return;
    }
    send();
  }

  function initializeGoogle(tagId) {
    if (!allowed() || googleInitialized) return;
    googleInitialized = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      ad_storage: 'denied', ad_user_data: 'denied',
      ad_personalization: 'denied', analytics_storage: 'denied',
    });
    window.gtag('set', 'ads_data_redaction', true);
    window.gtag('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted' });
    window.gtag('js', new Date());
    window.gtag('config', tagId, {
      allow_ad_personalization_signals: false,
      page_location: landingUrl,
    });
    loadScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(tagId), allowed);
  }

  function sendAnalytics(event) {
    if (!analyticsAllowed()) return;
    dispatch('Google Analytics', () => {
      initializeGoogle(config.googleAdsTagId || config.googleAnalyticsId);
      if (!analyticsInitialized) {
        window.gtag('consent', 'update', { analytics_storage: 'granted' });
        window.gtag('config', config.googleAnalyticsId, {
          ...googlePageContext(),
          groups: 'safwat_analytics',
          send_page_view: event === 'page_view',
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
        });
        analyticsInitialized = true;
        // The GA4 config sends the first view. Only later routes need a manual event.
        if (event === 'page_view') return;
      }
      window.gtag('event', event, { ...googlePageContext(), send_to: config.googleAnalyticsId });
    });
  }

  function initializeTikTok(pixelId) {
    window.TiktokAnalyticsObject = 'ttq';
    const queue = window.ttq = window.ttq || [];
    queue.methods = [
      'page', 'track', 'identify', 'instances', 'debug', 'on', 'off',
      'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie',
    ];
    queue.setAndDefer = (target, method) => {
      target[method] = (...args) => target.push([method, ...args]);
    };
    for (const method of queue.methods) queue.setAndDefer(queue, method);
    queue.instance = (id) => {
      const instance = queue._i[id] || [];
      for (const method of queue.methods) queue.setAndDefer(instance, method);
      return instance;
    };
    queue._i = { [pixelId]: Object.assign([], { _u: tiktokEndpoint }) };
    queue._t = { [pixelId]: Date.now() };
    queue._o = { [pixelId]: {} };
    queue.page();
    // Keep the command queue available immediately while Flutter settles the
    // initial browser URL, before the TikTok SDK attaches its history listener.
    window.setTimeout(() => {
      if (allowed()) loadScript(tiktokScript);
    }, 150);
  }

  function initialize() {
    if (initialized) return;
    initialized = true;
    if (config.snapPixelId) dispatch('Snapchat', () => initializeSnap(config.snapPixelId));
    if (config.googleAdsTagId) dispatch('Google Ads', () => initializeGoogle(config.googleAdsTagId));
    if (config.tiktokPixelId) dispatch('TikTok', () => initializeTikTok(config.tiktokPixelId));
  }

  // First-party analytics uses the existing analytics consent and route hooks.
  const collectorEndpoint = 'https://ajkxaivtcwsefazfyqfm.supabase.co/functions/v1/safwat-v2-ingest';
  const collectorRoutes = new Set(['/', '/works', '/apartments', '/buildings', '/properties',
    '/properties/king-fahd-building', '/properties/mb-246', '/properties/mb-254', '/villas/ranouna-200',
    '/tours', '/about', '/contact', '/privacy']);
  const collectorProperties = new Set(['/properties', '/properties/king-fahd-building',
    '/properties/mb-246', '/properties/mb-254', '/villas/ranouna-200']);
  const sourceUrl = new URL(landingUrl);
  const sourceParams = sourceUrl.searchParams;
  // The loopback harness may exercise the approved payload with vendor traffic intercepted.
  const collectorEnabled = sourceUrl.origin === 'https://safwatalengaz.com' || localReview || hostedReview;
  const cmsPropertyRoute = path => /^\/properties\/[a-z][a-z0-9-]{0,48}$/.test(path || '') &&
    !/^\/properties\/(listings|preview|media|index|ranouna-200)$/.test(path);
  const collectorQa = localReview || hostedReview || sourceParams.get('safwat_measurement_qa') === '1';
  const campaignSource = (() => {
    const source = sourceParams.get('utm_source')?.toLowerCase();
    if (['google', 'snapchat', 'tiktok'].includes(source)) return source;
    if (sourceParams.has('gclid') || sourceParams.has('gbraid') || sourceParams.has('wbraid')) return 'google';
    if (sourceParams.has('ttclid')) return 'tiktok';
    if (sourceParams.has('ScCid') || sourceParams.has('sccid')) return 'snapchat';
    return source || document.referrer ? 'other' : 'direct';
  })();
  let collectorPage;
  let journey;
  const journeyKey = 'safwat-measurement-journey-v1';
  const attributionSlug = (value) => /^[a-z][a-z0-9-]{0,39}$/.test(value || '') ? value : null;
  function acquisition() {
    const source = sourceParams.get('utm_source')?.toLowerCase();
    const medium = sourceParams.get('utm_medium')?.toLowerCase();
    const paid = ['cpc', 'ppc', 'paid_search', 'paid_social'].includes(medium);
    let referrer = '';
    try { referrer = new URL(document.referrer).hostname; } catch {}
    if (['gclid', 'gbraid', 'wbraid'].some(key => sourceParams.has(key)) || source === 'google' && paid) return 'google_ads';
    if (sourceParams.has('ttclid') || source === 'tiktok' && paid) return 'tiktok_ads';
    if (sourceParams.has('ScCid') || sourceParams.has('sccid') || source === 'snapchat' && paid) return 'snapchat_ads';
    if (source === 'google' && medium === 'organic' || /(^|\.)google\.(com|com\.sa|sa)$/.test(referrer)) return 'google_organic';
    if (['facebook', 'fb', 'meta'].includes(source) || /(^|\.)facebook\.com$/.test(referrer)) return 'facebook_meta';
    if (source === 'instagram' || /(^|\.)instagram\.com$/.test(referrer)) return 'instagram';
    if (source === 'whatsapp' || /(^|\.)whatsapp\.com$/.test(referrer) || referrer === 'wa.me') return 'whatsapp_referral';
    return source || referrer && referrer !== location.hostname ? 'other_referral' : 'direct_or_unknown';
  }

  function readJourney() {
    if (!journey) {
      try { journey = JSON.parse(sessionStorage.getItem(journeyKey + (collectorQa ? '-qa' : ''))); } catch {}
    }
    return journey && typeof journey.id === 'string' && Date.now() - journey.last < 1800000 ? journey : null;
  }

  function clearJourney() {
    journey = null;
    collectorPage = null;
    recentContacts.clear();
    try {
      sessionStorage.removeItem(journeyKey);
      sessionStorage.removeItem(journeyKey + '-qa');
      for (const channel of ['phone', 'whatsapp']) sessionStorage.removeItem(recentContactKey + '-' + channel);
    } catch {}
  }

  function collectIndependent(types, path) {
    if (!collectorEnabled || !collectorAllowed() || !entranceOpened || !(collectorRoutes.has(path) || cmsPropertyRoute(path)) || !crypto.randomUUID) return false;
    const previousJourney = readJourney();
    journey = previousJourney || {id: crypto.randomUUID(), landing: path, acquisition: acquisition(), source: campaignSource,
      campaign: attributionSlug(sourceParams.get('utm_campaign')), content: attributionSlug(sourceParams.get('utm_content'))};
    const previousPath = journey.page !== path ? journey.page : journey.previous;
    journey.previous = previousPath;
    journey.page = path;
    journey.last = Date.now();
    try { sessionStorage.setItem(journeyKey + (collectorQa ? '-qa' : ''), JSON.stringify(journey)); } catch {}
    const timestamp = new Date().toISOString();
    const body = types.map((type) => ({
      event_id: crypto.randomUUID(),
      event_type: type,
      event_timestamp: timestamp,
      page_path: path,
      campaign_source: journey.source,
      session_id: journey.id,
      landing_path: journey.landing,
      previous_path: previousPath ?? null,
      acquisition: journey.acquisition,
      utm_source: ['google', 'snapchat', 'tiktok'].includes(campaignSource) ? campaignSource : null,
      utm_medium: ['cpc', 'ppc', 'paid_search', 'paid_social', 'social', 'organic', 'referral'].includes(sourceParams.get('utm_medium')) ? sourceParams.get('utm_medium') : null,
      utm_campaign: journey.campaign,
      utm_content: journey.content,
      consent_state: 'allow',
      test_event_flag: collectorQa,
    }));
    void deliverIndependent(JSON.stringify(body));
    return true;
  }

  async function deliverIndependent(body) {
    const revision = consentRevision;
    for (const delay of [0, 750, 2000]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (revision !== consentRevision || !collectorAllowed()) return;
      try {
        const response = await fetch(collectorEndpoint, {
          method: 'POST', headers: {'Content-Type': 'text/plain;charset=UTF-8'},
          credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, body,
        });
        if (response.status < 500 && response.status !== 429) return;
      } catch {
        // Retrying the original body preserves the idempotency identifiers.
      }
    }
  }

  function collectIndependentPage() {
    if (collectorPage === currentPage) return;
    const types = ['website_page_view'];
    if (collectorAllowed() && !readJourney()) types.unshift('landing_page_view');
    if ((collectorProperties.has(currentPage) || cmsPropertyRoute(currentPage))) types.push('property_page_view', 'property_details_view');
    if (collectIndependent(types, currentPage)) {
      collectorPage = currentPage;

    }
  }

  if (collectorEnabled) {
    // Flutter mounts native video elements dynamically and may retarget media events.
    const recordedVideos = new WeakSet();
    setInterval(() => {
      if (!collectorAllowed() || document.hidden || !(collectorProperties.has(currentPage) || cmsPropertyRoute(currentPage) || currentPage === '/tours')) return;
      for (const video of document.querySelectorAll('video')) {
        if (video.paused || video.currentTime <= 0 || recordedVideos.has(video)) continue;
        if (collectIndependent(['video_play'], currentPage)) recordedVideos.add(video);
      }
    }, 150);
  }

  function sendPage() {
    if (!entranceOpened || !currentPage) return;
    collectIndependentPage();
    if (analyticsAllowed() && lastAnalyticsPage !== currentPage) {
      lastAnalyticsPage = currentPage;
      sendAnalytics('page_view');
    }
    if (lastSentPage === currentPage) return;
    if (allowed()) {
      initialize();
      if (config.snapPixelId) whenRouteMatches(currentPage, allowed, () => {
        dispatch('Snapchat', () => window.snaptr('track', 'PAGE_VIEW'));
      });
    } else return;
    lastSentPage = currentPage;
  }

  window.safwatMarketing = {
    allowed,
    showWelcome: () => !entranceOpened,
    dismissWelcome() {
      if (entranceOpened) return;
      entranceOpened = true;
      try { localStorage.setItem(entranceKey, '1'); } catch {}
      sendPage();
    },
    privacyState: () => {
      if (navigator.globalPrivacyControl) return 'blocked';
      if (preference === analyticsGrant) return 'allow';
      if (preference === 'allow' && requestsAnalyticsConsent) return 'allow-ads';
      return preference || 'unset';
    },
    setAllowed(value) {
      if (value && navigator.globalPrivacyControl) return;
      if (!value) clearJourney();
      const nextPreference = value ? (requestsAnalyticsConsent ? analyticsGrant : 'allow') : 'deny';
      if (preference !== nextPreference) consentRevision++;
      preference = nextPreference;
      let saved = false;
      try {
        localStorage.setItem(preferenceKey, preference);
        saved = true;
      } catch {
        if (!value) {
          try { localStorage.removeItem(preferenceKey); } catch {}
        }
      }
      try {
        if (value) sessionStorage.removeItem(denialKey);
        else if (!saved) {
          sessionStorage.setItem(denialKey, 'deny');
          saved = true;
        }
      } catch {}
      if (value) sendPage();
      else if ((initialized || googleInitialized) && saved) {
        // Reload to unload the already-running SDKs and their automatic listeners.
        location.reload();
      }
    },
    page(path) {
      currentPage = path;
      sendPage();
    },
    contact(channel) {
      if (!entranceOpened || (channel !== 'phone' && channel !== 'whatsapp')) return;
      if (!allowed()) return;
      const now = Date.now();
      const key = recentContactKey + '-' + channel;
      let previous = recentContacts.get(channel);
      if (!previous) {
        try { previous = JSON.parse(sessionStorage.getItem(key)); } catch {}
      }
      const elapsed = now - previous?.time;
      if (previous?.path === currentPage && elapsed >= 0 && elapsed < contactRepeatWindowMs) return;
      const contact = { path: currentPage, time: now };
      recentContacts.set(channel, contact);
      try { sessionStorage.setItem(key, JSON.stringify(contact)); } catch {}
      collectIndependent([channel === 'phone' ? 'phone_button_click' : 'whatsapp_button_click'], currentPage);
      initialize();
      if (config.snapPixelId) dispatch('Snapchat', () => {
        window.snaptr('track', channel === 'phone' ? 'CUSTOM_EVENT_1' : 'CUSTOM_EVENT_2');
      });
      if (config.tiktokPixelId) {
        dispatch('TikTok', () => window.ttq.track('Contact'));
        dispatch('TikTok', () => window.ttq.track(channel === 'phone' ? 'PhoneClick' : 'WhatsAppClick'));
      }
      const label = channel === 'phone' ? config.googleAdsPhoneLabel : config.googleAdsWhatsAppLabel;
      if (config.googleAdsTagId && label) {
        dispatch('Google Ads', () => {
          initializeGoogle(config.googleAdsTagId);
          window.gtag('event', 'conversion', {
            send_to: config.googleAdsTagId + '/' + label,
          });
        });
      }
      sendAnalytics(channel === 'phone' ? 'phone_click' : 'whatsapp_click');
    },
  };

  window.addEventListener('storage', (event) => {
    if (event.storageArea !== localStorage ||
        (event.key !== preferenceKey && event.key !== null)) return;
    if (preference !== event.newValue) consentRevision++;
    preference = event.newValue;
    if (!collectorAllowed()) clearJourney();
    if (analyticsInitialized && !analyticsAllowed()) {
      location.reload();
    } else if (allowed() && entranceOpened) {
      initialize();
      sendPage();
    } else if (initialized || googleInitialized) {
      location.reload();
    }
  });
  if (entranceOpened && allowed()) {
    // Flutter normalizes deep-link URLs. Fetch the SDKs early but defer their
    // automatic history listeners until the first measured Flutter route.
    if (config.snapPixelId) preloadScript(snapScript);
    if (config.tiktokPixelId) preloadScript(tiktokScript);
    if (config.googleAdsTagId) dispatch('Google Ads', () => initializeGoogle(config.googleAdsTagId));
  }
})();
