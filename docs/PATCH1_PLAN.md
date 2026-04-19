# Project "Connect" - V1-Patch1: UX Polish & Small Features

## Overview
This patch addresses the friction points discovered during real-life testing of Connect V1. It reorganizes the layout for true responsive multitasking (chatting while on a video call) and introduces standard Quality of Life (QoL) features like media staging, multiline inputs, emojis, and link parsing.

---

## Phase 1: Layout Restructuring (Mobile & Desktop) - [COMPLETED]
**Goal:** Allow users to use the text chat and video call simultaneously without the video burying the chat out of view.

- [x] **Task 1.1: Desktop Split-Screen**
  - Sub-task: Refactor the main container in `Chat.tsx` to conditionally use a side-by-side (`flex-row`) layout when a call is active.
  - Sub-task: Allocate 50-60% width to the video feed and the remaining width to the chat panel.
- [x] **Task 1.2: Mobile Sticky Video**
  - Sub-task: Keep mobile layout as `flex-col`, but lock the video feed to the top of the screen (sticky/fixed height).
  - Sub-task: Ensure the chat feed can independently scroll underneath the video so typing and reading remain possible.

---

## Phase 2: Media Staging & Voice Note UX - [COMPLETED]
**Goal:** Prevent accidental media sends and allow image/GIF captions.

- [x] **Task 2.1: Image/GIF Preview & Staging**
  - Sub-task: Add local states (`stagedImage`, `imagePreviewUrl`).
  - Sub-task: Modify the file input handler to show a preview box above the chat input instead of instantly uploading to Supabase.
  - Sub-task: Add a "Discard" (X) button to clear the preview.
- [x] **Task 2.2: Image Captions**
  - Sub-task: Modify `sendMessage` to upload the staged image *and* the typed text simultaneously.
  - Sub-task: Save the typed text into the `content` database column so it acts as a caption for the image bubble.
- [x] **Task 2.3: Voice Note Cancel/Trash Option**
  - Sub-task: Update the active recording overlay UI to include a red "Discard" button.
  - Sub-task: Write a `cancelRecording()` function that stops the microphone tracks and clears the buffer without uploading.

---

## Phase 3: Input & Core Chat Enhancements - [COMPLETED]
**Goal:** Bring the text inputs up to modern messaging standards.

- [x] **Task 3.1: Auto-resizing Multiline Textarea**
  - Sub-task: Replace the standard `<input type="text">` with a `<textarea>` that grows dynamically up to ~4-5 lines as the user types.
  - Sub-task: Bind `Enter` to submit the message, and `Shift+Enter` to insert a new line.
- [x] **Task 3.2: Native Emoji Picker & GIF Support**
  - Sub-task: Add an emoji trigger button inside the text input area.
  - Sub-task: Integrate a native emoji picker layout to append emojis to the text string.
  - Sub-task: Integrated GIPHY API for sending animated GIFs.
- [x] **Task 3.3: Clickable URLs in Chat**
  - Sub-task: Implement a regex parser during `renderMessageContent` to wrap URLs in `<a>` tags naturally so they become clickable links.

---

## Phase 4: Audio Cues & Aesthetic Polish

- [x] **Task 4.1: Message Grouping (UI cleanup)**
  - Sub-task: Group consecutive messages sent within 1-2 minutes from the same user.
  - Sub-task: Hide redundant names and timestamps to save vertical space.
  - Sub-task: Adjust border-radiuses to link adjacent bubbles visually (like iMessage).
- [x] **Task 4.2: Ringtone for Incoming Calls**
  - Sub-task: Load an `.mp3` or `.webm` ringtone into the `public/` folder.
  - Sub-task: Play the sound on loop when the `call-request` WebRTC signal is received, stopping when accepted or rejected.
- [x] **Task 4.3: General Bubble UI & Aesthetic Polish**
  - Sub-task: Soften borders, refine padding, and polish the dark-mode color contrasts throughout the chat UI to look strictly premium.