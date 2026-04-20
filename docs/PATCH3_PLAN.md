# Patch 3 - Mobile UX & Profile Management

This document outlines the implementation plan for improving mobile responsiveness, refining the auto-reconnect UI aesthetics, and introducing a dedicated Profile menu for account management directly within the main interface.

## Phase 1: Refined Auto-Reconnect UI
**Goal**: Enhance the aesthetic of connection controls.
- [ ] **Task 1.1**: Replace the basic HTML checkboxes in `Chat.tsx` and `VideoCall.tsx` with modern, iOS-style toggle switches using Tailwind CSS.
- [ ] **Task 1.2**: Ensure toggles accurately reflect the `autoReconnect` state and trigger the same logic.

## Phase 2: Profile & Logout Dropdown
**Goal**: Centralize account management and make it accessible on all devices.
- [ ] **Task 2.1**: Replace the plain text email display in the Chat header with an interactive Profile avatar/button.
- [ ] **Task 2.2**: Implement a dropdown menu (popover) containing the user's email and a "Logout" button.
- [ ] **Task 2.3**: Remove the redundant and hidden desktop-only logout button from `src/app/page.tsx`.

## Phase 3: Mobile Header Responsiveness
**Goal**: Prevent UI clipping and overflow in header sections on small screens.
- [ ] **Task 3.1**: Update Chat header containers to use flex-wrapping or stack vertically (`flex-col` to `sm:flex-row`) when screen widths shrink.
- [ ] **Task 3.2**: Update VideoCall top bar containers to ensure layout integrity on narrow screens.

## Phase 4: Mobile Input & Popover Fixes
**Goal**: Improve the usability of bottom utility widgets on mobile.
- [ ] **Task 4.1**: Anchor Emoji and GIF popovers to structural bounds to prevent them from stretching off-screen (e.g., dynamic width or `right-0`).
- [ ] **Task 4.2**: Adjust padding and margins in the Chat input bar so the textarea is not excessively squished by utility buttons (GIF, Image, Mic).

## Phase Completion Summary
*Pending implementation updates.*