# Development log

## Handoff

Overbeat is a local-first Chrome extension on the `main` branch. Studio supports vocal timing, Mix & Master, in-place ad-lib recording and per-clip edits. The vocal warm-up was removed at the user's request. Keep automated playback muted and use synthetic inputs. Preserve original audio and compatibility with saved projects.

The next priority is checking whether vocal delay remains constant throughout a real song. Compare the beginning and end of a take with wired headphones, then Bluetooth. The existing timing tools correct a constant offset. Hardware results are still unverified.

### Where to start

- Follow the [README](README.md) to install dependencies, build and test. There is no backend or secret configuration.
- Capture runs through `src/popup.tsx`, `src/background.ts`, `src/offscreen.ts` and `public/recorder.js`. Project state and storage live in `src/model.ts` and `src/db.ts`.
- The dashboard starts at `src/studio.tsx`. Editing and alignment controls live in `src/Editor.tsx` and `src/Timing.tsx`. See `src/audio/timing.ts` for latency estimation and matching.
- Preview and export share `src/audio/render.ts` and `src/audio/master.ts`. Update `src/validate.ts` alongside changes to the saved mix format. Check [TESTING.md](TESTING.md) for remaining manual checks.

## Implemented

- Vite multi-entry React/TypeScript build, local MV3 scripts and waveform icon. Popup and dashboard share preferences. Worker obtains tab stream IDs. A visible setup page handles microphone authorization.
- Offscreen capture with restored tab playback, optional mic monitoring, badge, countdown, pause, device-end handlers and stop watchdog. One AudioWorklet writes stereo tab and mono mic float PCM in two-second blocks at the shared AudioContext sample rate. IndexedDB transactions commit each block with project counters. An incomplete take with committed audio appears as recovered.
- Local Home, practice activity, albums, Library, presets, Settings, project archive import/export and Studio. WaveSurfer displays decimated audio peaks. Edits refer to intervals in source seconds. Extra vocal takes are copied on save and are independent of the source project. Save explicitly before leaving the editor.
- Offline preview and export share one signal graph. Magic Mix measures above-threshold RMS and peaks. A final peak check attenuates over-range mixes. Browser DSP provides filtering, dynamics and spatial effects. Custom DSP provides gating, experimental autocorrelation, scale targeting and windowed pitch shifting. MP3 uses @breezystack/lamejs. Original vocal export bypasses mix edits.
- Automated fixture tests and manual release checklist. The browser integration suite uses synthetic inputs in a test-only extension page. Test recordings are not shipped.

## Limits and next steps

1. Verify real Chrome tabCapture, microphone grants, device interruption, quota failure and a five-minute clock test using TESTING.md. These remain manual. Device clock compensation is left to Web Audio. New takes use reported latency by default. Existing recordings support device estimates, manual offsets and optional shared-signal correlation. A single offset cannot repair changing delay. Test with real hardware and Bluetooth. Full-mix mastering uses active RMS, stereo-linked compression and offline sample-peak limiting. No integrated LUFS or true-peak measurement is provided.
2. Pitch processing is experimental. It may misread octaves, introduce grain artifacts or affect consonants. The plot compares estimates with targets, not verified output. No automatic key detection, melody scoring or pitch consistency score.
3. Recording streams to storage at about 35 MB/min at 48 kHz. An abrupt exit can lose the pending block and outstanding writes. The editor, export and backups use whole recordings in memory. Long sessions, large ZIPs or many layers can exhaust memory. Processing can block the interface. Move DSP and encoding to workers and add bounded streaming exports next.
4. Preview is rendered after edits on Play. Cancel during offline rendering discards its result after rendering. Timeline length stays fixed. Undo/redo retains 60 session-only snapshots including playhead and selection. Named cues are saved with the mix. Same-track phrase edits in src/audio/arrange.ts reuse the source samples, so source intervals may repeat and need not be in chronological order. A stale Studio save is rejected when the stored name or mix has changed. Unsaved edits trigger a warning on navigation.
5. Ad-libs use src/Adlib.tsx and public/adlib.js to record a microphone layer against the project clock. Save explicitly to persist the layer. Clip boundaries stay in source seconds. Optional shift (seconds), gain (dB) and muted fields affect playback and export. Existing backups default to unchanged clips. A metronome, automatic silence marking, sidechain ducking, custom chain ordering, optional cover images and higher-quality post-recording denoising remain planned. Input noise suppression and a track gate are available. Insights count saved take duration including silence, not verified singing time.
6. Backups are unencrypted trusted local archives. The importer validates track structure and samples and accepts original uncompressed Overbeat archives up to 512 MiB. The extension has no server restore or cloud sync. Files generated under dist are ignored by Git and regenerated with npm run build.

## Verification history

TypeScript, production build and eleven unit tests passed. Muted Edge tests covered offscreen startup, synthetic recording, pause and resume, consecutive sessions, layer persistence, undo/redo, mastering and timing controls, backup restore, and decoded WAV, MP3 and isolated lead exports. A separate 305-second capture with a silent tab and synthetic microphone verified stored frame counts. Physical microphone and live YouTube results remain unverified.
