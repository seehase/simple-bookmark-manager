# Plan: Landing Page Offline Start Page Highlight & Logged-In Start Page Toggle

## Goal

1. Highlight the **Offline Start Page Export (Static HTML)** feature on the Landing Page across all 5 supported languages (`en`, `de`, `fr`, `es`, `nl`).
2. Allow logged-in users to open the **Start / Welcome Page** at any time — from both the **User Menu** and a left-aligned button in the **About & Disclaimer** modal — and switch straight back to their bookmarks without signing out.

## Changes

1. **i18n Dictionaries (`client/src/i18n/locales/{en,de,fr,es,nl}.ts`)**:
   - Add keys for `topbar.showStartPage`, `landing.backToBookmarks`, `landing.signedInAs`, `landing.openMyBookmarks`, `landing.offlineTitle`, and `landing.offlineDesc`.
2. **Landing Page (`client/src/components/LandingPage.tsx`)**:
   - Add the **Offline Start Page Export (Static HTML)** highlight card.
   - Accept optional `currentUser?: UserPublic | null` and `onBackToBookmarks?: () => void`.
   - When signed in: show a **Back to Bookmarks** button in the top bar and replace the Sign In / Create Account card with a **"Signed in as `<username>` → Open My Bookmarks"** card.
3. **App, TopBar, WorkspaceView & AboutModal (`App.tsx`, `TopBar.tsx`, `WorkspaceView.tsx`, `Modals.tsx`)**:
   - Add `showStartPage` state in `App.tsx`.
   - Add **Show Start Page** to the User Menu in `TopBar.tsx`.
   - Add a left-aligned **Show Start Page** button in `AboutModal`'s footer bar (next to the right-aligned Close button).
4. **Verification**:
   - Run `npm run lint`, `npm run build`, and `npm run test:coverage`.
   - Leave all changes uncommitted as instructed.
