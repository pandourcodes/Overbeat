# Privacy

Overbeat has no backend, tracking, analytics, advertising, or remote audio processing. Scripts and encoders are bundled. The source website and browser operate independently.

- **activeTab** reads the selected page title after invocation. **tabCapture** requests that tab's audio. **offscreen** keeps an extension document alive while the popup closes. Microphone access requires a separate visible browser permission.
- Microphone setup briefly opens and immediately releases the input. A local flag remembers a successful check. Capture begins from an explicit Start action. Browser noise suppression and echo cancellation, when selected, can change the microphone signal before capture. Monitoring is off by default. Use headphones to prevent feedback.
- Studio opens the mic after Start ad-lib and releases it on completion or discard. Ad-libs stay in the open editor until you save the project. Voice input is never routed to speakers during ad-lib recording.
- IndexedDB holds audio, page titles, dates, timing and project edits. Extension local storage holds preferences, microphone ID and custom presets. The extension does not inject scripts into other sites. Data is local and is not independently encrypted. Anyone with access to the profile may access recordings.
- Stop before managing projects. Delete a project from its Library menu or delete saved recordings from Settings. Clearing extension data or removing the extension can erase projects and settings. Files already exported or backed up remain wherever you saved them. Browser storage can run out or be cleared. Keep separate backups.
