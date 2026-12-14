# Development log

## Implemented

- Vite multi-entry React/TypeScript build, local MV3 scripts and waveform icon. Popup and dashboard share preferences. Worker obtains tab stream IDs. A visible setup page handles microphone authorization.
- Offscreen capture with restored tab playback, optional mic monitoring, badge, countdown, pause, device-end handlers and stop watchdog. One AudioWorklet writes stereo tab and mono mic float PCM in two-second blocks at the shared AudioContext sample rate. IndexedDB transactions commit each block with project counters. An incomplete take with committed audio appears as recovered.
- Local Home, practice activity, albums, Library, presets, Settings, project archive import/export and Studio. WaveSurfer displays decimated audio peaks. Edits refer to intervals in source seconds. Extra vocal takes are copied on save and are independent of the source project. Save explicitly before leaving the editor.
- Offline preview and export share one signal graph. Magic Mix measures above-threshold RMS and peaks. A final peak check attenuates over-range mixes. Browser DSP provides filtering, dynamics and spatial effects. Custom DSP provides gating, experimental autocorrelation, scale targeting and windowed pitch shifting. MP3 uses @breezystack/lamejs. Original vocal export bypasses mix edits.
- Automated fixture tests and manual release checklist. The browser integration suite uses synthetic inputs in a test-only extension page. Test recordings are not shipped.

## Limits and next steps

1. Verify real Chrome tabCapture, microphone grants, device interruption, quota failure and a five-minute clock test using TESTING.md. These remain manual. Device clock compensation is left to Web Audio. Latency adjustment is manual. There is no automatic loopback calibration.
2. Pitch processing is experimental. It may misread octaves, introduce grain artifacts or affect consonants. The plot compares estimates with targets, not verified output. No automatic key detection, melody scoring or pitch consistency score.
3. Recording streams to storage at about 35 MB/min at 48 kHz. An abrupt exit can lose the pending block and outstanding writes. The editor, export and backups use whole recordings in memory. Long sessions, large ZIPs or many layers can exhaust memory. Processing can block the interface. Move DSP and encoding to workers and add bounded streaming exports next.
4. Preview is rendered after edits on Play. Cancel during offline rendering discards its result after rendering. Timeline length stays fixed. Undo/redo is session-only. A stale Studio save is rejected when the stored name or mix has changed. Unsaved edits trigger a warning on navigation.
5. Layering uses separately recorded takes. Punch-in recording, metronome, automatic silence marking, sidechain ducking, custom chain ordering, optional cover images and higher-quality post-recording denoising remain planned. Input noise suppression and a track gate are available. Insights count saved take duration including silence, not verified singing time.
6. Backups are unencrypted trusted local archives. The importer validates track structure and samples and accepts original uncompressed Overbeat archives up to 512 MiB. The extension has no server restore or cloud sync. Files generated under dist are ignored by Git and regenerated with npm run build.
Verified TypeScript, production build, three DSP tests, Edge offscreen startup, synthetic recording, pause and resume, second session, layer persistence, undo/redo, and decoded WAV, MP3 and isolated lead exports.
