# Release checklist

Run `npm test`, `npm run build`, `npm run test:browser` and `npm run test:capture`. These use generated audio, a muted temporary browser profile and fake microphone input. Live hardware and protected-page behavior still require manual testing.

## Manual tests

- [ ] Drag a volume slider, change a second one and undo once. Verify only the second change reverted. Test Ctrl+Y, Ctrl+Shift+Z, branching after undo and native text editing in the project name.
- [ ] Mark a chorus, preview it once, cut and paste a phrase, undo, and duplicate it. Check that the saved section and audio survive a backup round trip.

- [ ] Select a phrase, record an ad-lib with headphones and confirm it stops at the selection end. Check early stop and discard. Split a lead phrase, move its header, adjust gain, mute and fade it. Check undo, save, reload, backup import and full mix export. Verify the original vocal export remains unchanged.

- [ ] Make a short calibration take with varied backing music reaching the microphone. Match backing audio, save the offset for new takes, and verify a second take with the same devices. Check that a clean, isolated voice does not receive a spurious match.
- [ ] Compare Natural, Punchy and Off at matched playback volume. Check that full-mix export preserves timing and that stems skip mastering.

These are live checks to run before relying on a session. Use headphones, authorized audio and a disposable browser profile for interruption tests.

- [ ] Deny microphone access in Record. Confirm a clear explanation and no persistent input. Enable it through browser settings. Select a specific mic and verify its meter responds.
- [ ] Play a normal YouTube karaoke video. Click Start, verify audible backing, REC badge and both meters. Sing, then leave silence. Export original lead and instrumental separately. Check for independent signals with monitoring off.
- [ ] Repeat with a Short and another website playing audio. Try a restricted browser page. Verify a readable error or browser restriction and no capture of another page.
- [ ] Close the popup, change tabs and keep recording for five minutes. Compare sharp clicks at both ends for drift. Pause ten seconds, resume, stop from the sidebar. Verify paused time is absent, badge and microphone indicator clear, and the next recording starts without extension reload.
- [ ] Close the source tab during capture and repeat with a disconnected microphone. Check that capture ends and saved audio opens. Interrupt the extension after several chunks and verify the recovered entry after reopening.
- [ ] In a disposable low-quota profile test a write failure during capture. Confirm capture stops, the error is visible and earlier chunks remain readable. Never fill your main system drive for this test.
- [ ] Play and seek. Adjust alignment, solo, mute, channel levels and master gain. Verify pitch, EQ, gate, echo, gain, pan, reverb and compression by ear against bypass. Compare Magic Mix with undo. Test region loop, trim, split, delete, fades and redo.
- [ ] Save, close Chrome, restart and reopen. Check waveforms, project name, album, favourites, settings and clip positions. Duplicate, add a harmony, export a backup, import and play the copy. Cancel a deletion before testing confirmed deletion.
- [ ] Export WAV and MP3 at different bitrates. Replay each in a separate player, compare duration, stereo placement, edits and effects. Verify original lead still contains deleted segments. Cancel encoding and check that no partial file is downloaded.
