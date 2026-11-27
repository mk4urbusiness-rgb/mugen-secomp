import type { Cookie } from '../types'

const k = (name: string, provider: string, category: Cookie['category'], purpose: string, duration: string): Cookie => ({ name, provider, category, purpose, duration })

export const cookies: Cookie[] = [
  // Necessary
  k('JSESSIONID', 'Your website (Java)', 'necessary', 'Keeps the user session on the server.', 'Session'),
  k('PHPSESSID', 'Your website (PHP)', 'necessary', 'Keeps the user session on the server.', 'Session'),
  k('csrftoken', 'Your website', 'necessary', 'Protects forms against cross-site request forgery.', '1 year'),
  k('__cf_bm', 'Cloudflare', 'necessary', 'Distinguishes humans from bots.', '30 minutes'),
  k('cf_clearance', 'Cloudflare', 'necessary', 'Remembers that a security challenge was passed.', '1 year'),
  k('__stripe_mid', 'Stripe', 'necessary', 'Fraud prevention for card payments.', '1 year'),
  k('__stripe_sid', 'Stripe', 'necessary', 'Fraud prevention for card payments.', '30 minutes'),
  k('rzp_device_id', 'Razorpay', 'necessary', 'Fraud prevention and checkout continuity for payments.', '1 year'),
  k('OptanonConsent', 'OneTrust', 'necessary', 'Stores the visitor\'s cookie choices.', '1 year'),
  k('OptanonAlertBoxClosed', 'OneTrust', 'necessary', 'Remembers that the cookie banner was closed.', '1 year'),
  k('CookieConsent', 'Cookiebot', 'necessary', 'Stores the visitor\'s cookie choices.', '1 year'),
  k('secomp_consent', 'Secomp consent banner', 'necessary', 'Stores the visitor\'s cookie choices and the notice version.', '6 months'),
  // Functional
  k('intercom-id-*', 'Intercom', 'functional', 'Recognises returning visitors in the support chat.', '9 months'),
  k('intercom-session-*', 'Intercom', 'functional', 'Keeps the support chat conversation going.', '1 week'),
  k('lang', 'Your website', 'functional', 'Remembers the chosen language.', 'Session'),
  k('__hssrc', 'HubSpot', 'functional', 'Detects whether the browser was restarted.', 'Session'),
  k('YSC', 'YouTube (Google)', 'functional', 'Tracks views of embedded videos.', 'Session'),
  // Analytics
  k('_ga', 'Google Analytics', 'analytics', 'Distinguishes unique visitors.', '2 years'),
  k('_ga_*', 'Google Analytics', 'analytics', 'Keeps the session state for Google Analytics 4.', '2 years'),
  k('_gid', 'Google Analytics', 'analytics', 'Distinguishes visitors over 24 hours.', '24 hours'),
  k('_gat', 'Google Analytics', 'analytics', 'Throttles the request rate.', '1 minute'),
  k('_hjSessionUser_*', 'Hotjar', 'analytics', 'Identifies the visitor across Hotjar sessions.', '1 year'),
  k('_hjSession_*', 'Hotjar', 'analytics', 'Holds the current session data for heatmaps and recordings.', '30 minutes'),
  k('_clck', 'Microsoft Clarity', 'analytics', 'Identifies the visitor for session recordings.', '1 year'),
  k('_clsk', 'Microsoft Clarity', 'analytics', 'Connects page views into one session recording.', '1 day'),
  k('mp_*_mixpanel', 'Mixpanel', 'analytics', 'Tracks product usage events.', '1 year'),
  k('amplitude_id_*', 'Amplitude', 'analytics', 'Tracks product usage events.', '10 years'),
  k('ajs_anonymous_id', 'Segment', 'analytics', 'Anonymous ID for event tracking.', '1 year'),
  k('__hstc', 'HubSpot', 'analytics', 'Tracks visitors across sessions.', '6 months'),
  k('__hssc', 'HubSpot', 'analytics', 'Tracks the current session.', '30 minutes'),
  k('hubspotutk', 'HubSpot', 'analytics', 'Tracks the visitor\'s identity for form submissions.', '6 months'),
  // Marketing
  k('_gcl_au', 'Google Ads', 'marketing', 'Measures ad conversions.', '90 days'),
  k('IDE', 'Google DoubleClick', 'marketing', 'Shows and measures targeted ads.', '13 months'),
  k('NID', 'Google', 'marketing', 'Remembers preferences and personalises ads.', '6 months'),
  k('_fbp', 'Meta (Facebook)', 'marketing', 'Delivers and measures Meta ads.', '90 days'),
  k('fr', 'Meta (Facebook)', 'marketing', 'Delivers and measures Meta ads.', '90 days'),
  k('_ttp', 'TikTok', 'marketing', 'Measures and improves TikTok ads.', '13 months'),
  k('li_sugr', 'LinkedIn', 'marketing', 'Probabilistic identity matching for ads.', '90 days'),
  k('bcookie', 'LinkedIn', 'marketing', 'Browser identifier for LinkedIn ads and plugins.', '1 year'),
  k('MUID', 'Microsoft Advertising', 'marketing', 'Identifies the browser for Bing ads.', '13 months'),
  k('_pin_unauth', 'Pinterest', 'marketing', 'Measures Pinterest ad conversions.', '1 year'),
  k('VISITOR_INFO1_LIVE', 'YouTube (Google)', 'marketing', 'Estimates bandwidth and tracks embedded video views.', '6 months'),
]
