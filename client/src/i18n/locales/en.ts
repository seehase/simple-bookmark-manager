export const en = {
  // Common
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.close': 'Close',
  'common.delete': 'Delete',
  'common.rename': 'Rename',
  'common.loading': 'Loading...',
  'common.docs': 'Docs',
  'common.github': 'GitHub',
  'common.disclaimer': 'Disclaimer',
  'common.language': 'Language',

  // Auth
  'auth.subtitle': 'Simple Bookmark Manager',
  'auth.description':
    'Self-hosted visual bookmark manager with multi-board lists, drag-and-drop organization, quick links, and cross-device sync.',
  'auth.signIn': 'Sign In',
  'auth.createAccount': 'Create Account',
  'auth.username': 'Username',
  'auth.password': 'Password',
  'auth.inviteCode': 'Invite Code',
  'auth.invitePlaceholder': 'Paste your invite code',
  'auth.verifying': 'Verifying...',
  'auth.pleaseWait': 'Please wait...',
  'auth.powNotice': 'Protected by privacy-friendly local proof-of-work (no third-party tracking).',
  'auth.githubRepo': 'GitHub Repository',

  // Landing Page
  'landing.badge': '100% Free · Open Source · No Ads · No Tracking · No Email Required',
  'landing.headline': 'All your bookmarks on one clean, visual board.',
  'landing.subheadline':
    'Stop digging through nested browser folders. Arrange your daily links into drag-and-drop lists, boards, and quick links—completely free, with no ads, no tracking, and no email address required.',
  'landing.tryDemo': 'Try Live Demo',
  'landing.launchDemo': 'Launch Interactive Demo',
  'landing.viewGithub': 'View on GitHub',
  'landing.bullet1': '100% free & MIT open source',
  'landing.bullet2': 'No ads, no analytics, no tracking',
  'landing.bullet3': 'No email required — username only',
  'landing.bullet4': 'Try the live demo — no sign-up needed',
  'landing.previewTitle': 'See SBM in Action',
  'landing.previewSub':
    'A fast, clutter-free start page with light & dark themes, customizable column grids, and instant search.',
  'landing.tryBoardCta': 'Try this board yourself in the Interactive Demo',
  'landing.featuresTitle': 'Built for Everyday Speed',
  'landing.featuresSub':
    'Everything you need to curate your web—without bloat, subscriptions, or vendor lock-in.',
  'landing.offlineTitle': 'Offline Start Page Export (Static HTML)',
  'landing.offlineDesc':
    'Export any board or all boards as a single self-contained HTML file with embedded icons and instant offline filtering — ready to open from disk (file://) with zero dependencies.',
  'landing.backToBookmarks': 'Back to Bookmarks',
  'landing.signedInAs': 'Signed in as {username}',
  'landing.openMyBookmarks': 'Open My Bookmarks',
  'landing.footer':
    '100% Free & Open Source (MIT) · No Ads · No Tracking · No Email Required · Uses only strictly necessary session & CSRF cookies when signed in.',

  // TopBar & Menu
  'topbar.searchPlaceholder': 'Search bookmarks or press Enter to search web (/)',
  'topbar.newList': 'New List',
  'topbar.quickLinks': 'Quick Links',
  'topbar.add': 'Add',
  'topbar.settings': 'Settings',
  'topbar.findBrokenLinks': 'Find Broken Links',
  'topbar.checkingLinks': 'Checking links...',
  'topbar.manageUsers': 'Manage Users',
  'topbar.refreshIconCache': 'Refresh Icon Cache',
  'topbar.helpDocs': 'Help & Docs',
  'topbar.showStartPage': 'Show Start Page',
  'topbar.about': 'About & Disclaimer',
  'topbar.signOut': 'Sign Out',
  'topbar.exportHtml': 'Export HTML',

  // Settings
  'settings.title': 'Settings',
  'settings.tabAppearance': 'Appearance',
  'settings.tabPreferences': 'Preferences',
  'settings.tabImportExport': 'Import / Export',
  'settings.tabInvites': 'Invites',
  'settings.theme': 'Theme',
  'settings.themeSystem': 'System',
  'settings.themeLight': 'Light',
  'settings.themeDark': 'Dark',
  'settings.columns': 'Desktop Columns',
  'settings.listBorders': 'List borders',
  'settings.listTitleSize': 'List title font size',
  'settings.bookmarkTitleSize': 'Bookmark title font size',
  'settings.showQuickLinks': 'Show quick links on top of all boards',
  'settings.sortLinks': 'Sort all links & quick links',
  'settings.sortManual': 'Manual (Drag & Drop)',
  'settings.sortAsc': 'Alphabetical (A–Z)',
  'settings.sortDesc': 'Alphabetical (Z–A)',
  'settings.newBookmarkPos': 'Add new bookmarks at',
  'settings.posTop': 'Top of list',
  'settings.posBottom': 'Bottom of list',
  'settings.openLinksIn': 'Open links in',
  'settings.openNewTab': 'New Tab',
  'settings.openCurrentTab': 'Current Tab',
  'settings.defaultBoard': 'Default startup board',
  'settings.boardLast': 'Last board visited',
  'settings.boardFirst': 'First board',
  'settings.searchEngine': 'Web search fallback',
  'settings.exportOffline': 'Export Offline Start Page',

  // Export Offline HTML Modal
  'exportHtml.title': 'Export Offline Start Page',
  'exportHtml.description':
    'Downloads a single self-contained HTML file with no top bar, editing controls, or external dependencies — ready to open directly from disk (file://) as a fast local start page.',
  'exportHtml.scope': 'Scope',
  'exportHtml.boardPrefix': 'Board: {title}',
  'exportHtml.allBoards': 'All Boards ({count})',
  'exportHtml.theme': 'Theme',
  'exportHtml.themeAuto': 'Auto (System)',
  'exportHtml.includeQuickLinks': 'Include Quick Links bar',
  'exportHtml.includeSearch': 'Include offline filter / search bar',
  'exportHtml.embedIcons': 'Embed cached icons inline (100% offline)',
  'exportHtml.openNewTab': 'Open links in new tab',
  'exportHtml.download': 'Download HTML',

  // Help & Legal
  'help.title': 'Help & Documentation',
  'help.loading': 'Loading documentation...',
  'help.error': 'Could not load documentation page.',
  'legal.loading': 'Loading...',
  'legal.error': 'This legal page is not available.',
} as const;

export type TranslationKey = keyof typeof en;
export type TranslationDict = Record<TranslationKey, string>;
