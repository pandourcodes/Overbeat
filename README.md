# Overbeat

A local Chrome 116+ extension for recording tab audio and microphone vocals on a shared timeline. This is a development build. Use material you have permission to record.

## Install

1. From a fresh checkout, install Node.js 24 and run `npm ci` followed by `npm run build` in the project folder. This creates **dist**.
2. Open `chrome://extensions`, enable Developer mode, click **Load unpacked** and choose **dist (inside your checkout)**. Pin Overbeat.
3. Click Overbeat and choose **Set up microphone**. Click **Allow microphone** on the visible Record page and approve the browser prompt. If denied, check the extension’s site settings and your operating system’s microphone access.
4. Put on headphones. Play an authorized source in an ordinary browser tab, open Overbeat on **that tab**, and choose **Start recording**. For countdowns keep the popup open until recording starts. The badge indicates recording or pause. Reopen the popup to stop or use the dashboard sidebar.
5. Open **My Library** or **Open Studio**. Use **Save** for changes before navigating away. Takes themselves save automatically. Reloading or uninstalling the extension while recording interrupts capture.

The browser may block internal pages, protected media or other restricted tabs. There is no media downloader or capture workaround. The selected tab keeps playing during pause. Both recorded channels omit paused time.

A microphone marked “tested” worked during setup, but the browser may ask again.

## Line up a late vocal

New takes use the browser's input and output latency estimates unless you have a fixed offset. In Studio, select Lead vocal and use **Match backing audio** if some music reached the microphone. It compares several sections of shared audio and leaves the track alone when the result is ambiguous. Headphones often isolate the backing track completely. In that case try **Use device estimate**, loop a short phrase, then use −10 ms to move a late voice earlier or +10 ms to move an early voice later. Save the project to keep the change.

For a better measurement, record a short section of varied music with one earcup near the mic at a comfortable level. Keep mic monitoring off. Use Match backing audio on that take, then **Use for new takes** to store the fixed value. Recalibrate after changing devices. Settings lets you turn automatic estimates back on. Timing shifts affect the whole track and never quantize notes.

## Mix and master

Use **Mix & Master** for automatic balance, vocal processing and Natural mastering. For a hand-built mix, use the Mastering buttons alone. Natural and Punchy apply active-section RMS leveling, linked stereo compression and a −1.2 dBFS sample-peak ceiling. Punchy aims for a louder mix. Adjust Master output for final level. Full-mix exports use the selected mastering style. Stems skip mastering and original vocals stay untouched. Undo restores your previous settings.


- Click a track to select it. Drag on audio to mark a range or drag the ruler to seek. **Trim** keeps only the selection on that track. Delete leaves a gap. Split cuts at the cursor. Fades span the selected range. Restore clips brings the track back.
- Negative alignment moves vocals earlier. For manual calibration record a click near the microphone, compare its position on both waveforms, and set the opposite difference in Settings for new takes. Reported device latencies are estimates.
- Play renders the current mix locally. Changes pause playback. Use **Bypass FX** to compare with the same volume and edits. Use Undo to compare Magic Mix against your prior settings. Magic Mix measures active levels and peaks, then adjusts levels and applies a vocal chain. It replaces existing vocal effects.
- Choose a preset in the vocal panel, edit it and save a new preset. Uncheck an effect to bypass it. Pitch tools are experimental and work best with clean single voices.
- To add a harmony, record another take, open the first project, then choose **Layer vocals from another take**. A copy fits the current timeline. Align and save before deleting the source.
- Export the mix, instrumental, processed vocal bus, or original mono lead. Mix follows mute/solo. Processed stems include master gain and peak protection. WAV is 16-bit PCM. MP3 uses the bundled LAME encoder. Export uses saved or current edits regardless of preview bypass. Effect tails end at the recording boundary.
- Back up projects through Settings or the Library actions menu. Backups contain original audio, layers and edits. Import only trusted Overbeat ZIP files. Keep copies outside the browser profile.

## Development

Continuing in a new chat or on another machine? Start with the [project handoff](DEVELOPMENT.md). The repository contains the code and tests. Your takes live in the browser profile. Export project backups before moving to another profile or uninstalling the extension.

```sh
npm ci
npm run check
npm run build
npm test
npm run test:browser
npm run test:capture
```

For development, run `npm run dev` in a separate terminal to watch files and rebuild dist. Reload the unpacked extension after changes. No server is needed. The browser suite requires a built dist and an extension-capable Chromium browser. It defaults to Windows Edge. Set BROWSER_PATH to override the executable. The browser suite launches a temporary muted headless profile, creates a real offscreen document for a startup check and uses a separate extension page with synthetic input streams for recording and export tests.

The capture suite uses an isolated browser profile, an allowlisted test extension, a zero-volume local tab and a synthetic microphone. It checks the worker, offscreen recorder and saved channel lengths on source closure. Set CAPTURE_SECONDS to 305 for the endurance check. The temporary browser flags are test-only and do not change installed browser settings. Both test suites explicitly mute browser output.

See [development notes](DEVELOPMENT.md), [manual tests](TESTING.md) and [privacy](PRIVACY.md).
