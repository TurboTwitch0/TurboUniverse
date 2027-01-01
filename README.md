# TurboUniverse

A cinematic home for Turbo’s websites and apps, with a responsive collection manager and an installable progressive web app.

## Publish on Vercel

Import **TurboTwitch0/TurboUniverse**, choose the **main** branch, and keep the project root at **./**. The checked-in `vercel.json` selects Vite, builds with `npm run build`, serves `dist/`, and routes API requests to a Node.js 24 serverless function. No custom start command is needed.

The public site works immediately without environment variables: the project catalog, cinematic story, search, filters, AI studio, metadata export, and the installable app are available. Collection changes are hidden until owner storage is connected.

To enable owner editing and persistent uploads:

1. In your Vercel project, open **Storage**, create a **private Vercel Blob** store, and connect it to the project. This provides `BLOB_READ_WRITE_TOKEN`.
2. In **Settings → Environment Variables**, add `TURBO_ADMIN_KEY` with a long random value (at least 32 characters). Keep both values private; never use a `VITE_` prefix for these server credentials.
3. Redeploy. Open **Manage collection** on the site and enter your owner key. Visitors can explore; only the signed-in owner can add or remove projects.

Cloud uploads allow a combined cover and project file size below 4 MB per submission to fit Vercel’s function request limit. Larger projects can be added as hosted links. The local development server retains its larger upload limit. Uploaded files and per-project metadata persist in Blob across deployments; deleting a starter project persists too.

If Vercel reports that the repository has no requested branch or commit, verify that GitHub has a commit on `main` before importing it. Workspace files alone are not available to Vercel until committed and pushed.

## Run

Use Node.js 24. The TurboHome importer also requires Python 3.

```sh
npm ci
npm run dev
```

The development frontend uses port 5173 and proxies the API on port 3001. For a production build, run `npm run build` followed by `npm start`; the Node server serves both the website and API on port 3001.

## Your collection

Search from the home page to preview up to four matching worlds. Select a suggestion by touch or mouse, or use the arrow keys and Enter. Escape closes the suggestions and keeps your draft. Press Enter without a selection or choose **Search** to see all matches in **My collection**. The home search leaves the current filters and address alone until you submit. A full search starts with all types and categories.

Exact names appear first, followed by names that start with the query, other title matches, and matches in descriptions or categories. Spaces, punctuation, and accents in a name are optional. You can change the sort order or narrow the results with filters. Press **Ctrl+K** or **Command+K** to focus collection search. Share the resulting address to keep the query, filters, and sort order.

The collection opens as a list on screens up to 700 pixels wide and a grid on wider screens. Switch between **Grid view** and **List view** at any time. The browser remembers your choice across tabs and visits when local storage is available. With storage blocked, the choice lasts for the current page session.

The collection starts with TurboHome and its imported project links. Add website/app links, upload cover images and project files, or bulk-import JSON or one URL per line. Search the collection, narrow it by project type or category, and sort the results to find your next world. Open project details, download uploaded files, and export project metadata. Uploading an archive stores a downloadable copy; importing a link opens the original website. Interface Foundry is separately bundled from its reviewed public source, as described below.

During local development, project metadata and uploads persist in `data/`, which is ignored by Git. Keep this directory when restarting or upgrading. `DATA_DIR` can select another local storage location. Vercel deployments use private Blob storage instead. Project-list exports contain importable links under `projects` and metadata for uploaded files and covers under `uploadedProjectReferences`; `includesFiles: false` makes the limit explicit. File-only projects remain in those references rather than blocking the import of other links. Download original project files from their details and add files/covers separately when restoring, or back up local `data/` or your Blob store to retain the originals.

Each project has a short introduction to help you choose where to explore. Existing imported placeholder descriptions receive the new copy without replacing owner-written descriptions. Popular destinations also have direct **Open** links, and a shared world URL opens that project’s details in TurboUniverse. Keyboard navigation, visible focus, and reduced-motion support keep the experience comfortable across devices.

Curated destinations match stable record IDs or verified URLs, so an unrelated import with a familiar title keeps its own identity. Collection and showcase retries retain keyboard focus through loading, including failed and empty responses. Dated link notices identify the exact destinations found unavailable or requesting Google sign-in on November 30, 2026; the original links remain available, and replacement URLs do not inherit those observations. Local AI failures before output restore one draft without duplicating its question; partial replies stay readable with a clear follow-up message.

The cinematic story is a creative introduction to Turbo’s work, rather than a factual personal biography.

The default is Space + Light with a professional white, black, and blue palette. Dark mode uses near-black surfaces and an icy blue accent. The artwork and centered TurboUniverse title fill the first screen below the header. Scroll down or choose **Begin exploring** for display controls, search, shortcuts and featured worlds. **Find your next world** opens the collection directly. Grid cards show website and app names over their covers. List rows pair the name with a thumbnail. Earth mode uses landscapes, and uploaded covers take precedence in both modes. Popular worlds follow the orbital showcase and Neptune discovery section. Cinematic background images are compressed, hosted locally, and available offline.

## Orbital discovery

The home page’s project stage presents real curated worlds with original CSS perspective, orbital lighting, and a focused center card. Use Previous/Next, the named world selectors, Left/Right/Home/End while focused in the stage, or a horizontal touch swipe. There is no autoplay. Launch, save, details, and category actions use the real collection. Device reduced-motion preferences and the appearance motion switch disable transitions and pointer lighting; vertical scrolling and pinch zoom remain available on touch devices.

The duplicate TurboStudy import was consolidated into Orbit Study. Its former shared ID and device-saved/recent IDs resolve to the original Orbit Study record so existing links and preferences keep working.

## Your launchpad

The Space + Light identity uses a consistent cobalt, ink, mist, and cyan palette, the existing lightning mark, rounded components, and Space Grotesk typography. The home page’s live collection preview prioritizes the verified popular destinations; its star controls save real projects, its category paths open the filtered collection, and its AI starter opens an editable prompt without starting a model download. Empty, loading, and retry states use the same visual system. Motion follows the device preference and the appearance control.

The home page’s **Your shortcuts** panel puts up to four saved or recently explored worlds within reach, with direct Open links and project previews. It appears only after you save or explore a world. Opening details or launching a project from a card, including **Popular worlds**, adds it to **Recently viewed**. This row keeps up to six worlds in the collection. Scroll horizontally to reach the rest on smaller screens. Reopening a world moves it to the front. Reloading keeps the list when browser storage is available. **Clear recent** clears that history without changing saved worlds. Only project IDs stay in this browser, and browsing still works when storage is blocked. Unpublished projects have GitHub source links with **Setup pending** labels.

Recent visits use fresh device history before each change. Supported Web Locks serialize saved and recent changes across tabs; absent or denied locks use an ordered per-page fallback. Browser localStorage caches can lag across renderer processes, so these shortcut lists remain best effort across tabs even when locks are available. If recent-history storage fails, that history stays available for the current visit until reload. Storage recovery does not copy a temporary list over another tab’s permanent history; reload reads the permanent list again.

## Free on-device AI

Open **AI studio** at `/#ai`. You can draft a question, try an editable starter or explore **Sample tour** without downloading a model. The tour uses labeled prewritten replies. **Free local AI** generates real replies in a worker on your device. It requires HTTPS or localhost, enough available memory and a supported browser. No account, API key or paid inference service is needed.

| Processor | Model | Approximate download | Input and reply limits |
| --- | --- | --- | --- |
| CPU | Qwen3 0.6B Q4_K_M via wllama | 400 MB including the selected WebAssembly runtime | Up to 1,400 input tokens and 320 generated tokens |
| WebGPU | Qwen2.5 0.5B Instruct via WebLLM | 300 MB | Up to 1,200 UTF-8 input bytes and 192 reply tokens |

**CPU** works without a graphics adapter. It uses single-threaded WebAssembly SIMD and needs Web Workers and Web Crypto. It can be slower than WebGPU. **WebGPU** uses the available graphics adapter and selects the appropriate half- or full-precision variant. Allow roughly 1 GB of working memory, potentially more during loading. Device policies and browser limits can still prevent a model from running.

### Download, resume or open a local file

- Select a processor and choose **Download free model**. Opening a page, checking the browser, switching processors or writing a draft never starts a model download. The app never downloads a second model as a fallback.
- CPU downloads use five pinned data packages from the npm registry. Where site storage is available, the browser keeps each verified part. **Cancel download** stops work. **Resume download** reuses verified parts, even after a reload. On browsers with Web Locks, a second tab waits and reuses parts saved by the first. Cancelling the waiting tab leaves the active download alone. If locking is unavailable, simultaneous downloads can repeat work. A storage failure still allows a session in memory.
- **Load saved model** checks the saved CPU parts without requesting missing weights. If a part is damaged, choose **Resume download** to repair it. Offline use also requires the app and runtime to be cached. After a runtime update you may need one online visit to load the new files.
- To use your own copy, choose **CPU → Use local file** and select the exact [Qwen3-0.6B-Q4_K_M.gguf](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf) file (397 MB). The app verifies the file on your device. It never uploads the file or copies it into the model cache. Select it again after unloading.
- **Unload model** frees the worker and its memory. To recover disk space, unload the CPU model and choose **Model details → Remove saved model**. This leaves conversations and the offline catalog intact. WebGPU files are cached separately by WebLLM when supported.

### Writing and privacy

**Calculate** works in either local mode even before loading a model. Enter two numbers with an operation such as `12 × 8`, `0.1 + 0.2` or `What is 5 divided by 3?`. The calculator uses exact arithmetic for addition, subtraction, multiplication and division. It accepts signed numbers with up to 15 integer digits and six decimal places. Long or repeating decimals are displayed as reduced fractions. The chat and text export label these results **Local calculator**. Requests for explanations, word problems and longer expressions go to the selected model when it is ready.

In CPU mode, **Think before replying** gives the model a short reasoning step within its 320-token budget. The chat displays the answer. Chat starts with this option on. Writing, Studying, Coding and Brainstorming start in the faster mode. You can change the setting for each activity during your visit. Check important facts and answers to word problems in either mode.

Each activity keeps a separate draft and conversation. Enter adds a line. Ctrl or Command + Enter submits the current prompt. **Expand chat** gives the transcript the full screen. Use Escape or **Exit expanded chat** to return without losing your draft.

The local editor accepts up to 6,000 characters. The selected model’s input limit still applies. Long prompts can take several minutes on slower devices. For faster replies, ask about one section at a time. CPU mode uses the loaded model’s tokenizer and shows its progress while reading the prompt. Oversized prompts are rejected before generation. The latest question is passed in full with as many of the last three complete exchanges as fit. Neither model can browse the web or access your accounts.

**Stop reply** keeps any text already generated. If you stop before the first word, the question returns to the editor. Replies that stop early carry a label in the chat and export. **Draft a follow-up** prepares an editable request to continue. The same context limits apply to follow-ups.

One reply can run at a time. Leaving a workspace stops its reply while keeping the loaded model available. Loading times out after five minutes of inactivity. Generation times out after 90 seconds without processing updates or output.

Prompts and replies stay on the device. This tab can recover the last 40 messages per activity from session storage. If you reload during a reply, the editor restores an unanswered question. Any partial answer stays in the conversation with an **Interrupted** label. Reload the model to continue. With storage disabled, drafts and chat stay in memory. **Save chat as text** exports the current transcript. **Clear chat** removes the current activity’s conversation and draft.

### Model sources

The CPU model is the Unsloth quantization of Qwen3 0.6B, revision `50968a4468ef4233ed78cd7c3de230dd1d61a56b`. The 396,705,472-byte GGUF has SHA-256 `ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a`. The [TriPilot manifest](https://www.npmjs.com/package/tripilot-model-qwen/v/0.1.0-alpha.1) describes the five consecutive byte ranges. The downloader verifies each compressed package before decompression, reads only the weight payload and checks its SHA-256. Cached parts and selected files are checked against the same pinned ranges. No package scripts or code from the model downloads are executed.

Both [wllama](https://github.com/ngxson/wllama) runtime variants are served from the app’s own origin. [WebLLM](https://webllm.mlc.ai/docs/user/advanced_usage.html) obtains its model and runtime from Hugging Face and MLC. The site build contains no model weights. See the [license notices](public/local-ai-notices.txt).

## AI (Chromebooks)

Open **AI (Chromebooks)** at `/#chromebooks`. **Check this browser** reports CPU and WebGPU support without downloading weights. A Chromebook without WebGPU can use CPU mode when permitted. The page shares the loaded engine with AI studio and keeps its own conversations, drafts and a prewritten example. No extension or app installation is needed. Managed Chromebooks may restrict browser capabilities, downloads or storage. Physical school-managed devices have not been tested.

## Current project destinations

TurboChat, TurboGames, TurboStocks, TurboBrowser, Orbit Study, and EVOVO use verified existing app links. Orbit Study is live at **studyorbitv1.vercel.app** and EVOVO at **evovo.vercel.app**. The separate **Turbo Browser Desktop** app entry opens the verified public v0.4.0 release, including the Windows x64 installer, SHA-256 checksums, and source. The original browser-inspired website remains available. TurboWatch retains its GitHub source link and a **Setup pending** label: its hosted preview requires access, and public playback/accounts are not verified. The hub does not claim that protected preview is a fully public service. Existing project IDs remain stable, with the duplicate StudyOrbit ID retained as an alias for saved and shared links.

TurboBrowser Discover is a separate public Sites app at https://turbobrowser-discover.papudesi.chatgpt.site, alongside the existing TurboBrowser website and Desktop release. TurboGemini360 Studio opens the owner-provided app link at https://turbogemini360.vercel.app/. Its source and setup instructions remain available at https://github.com/TurboTwitch0/TurboGemini360V1. The catalog includes 40 entries. Existing public destinations for Desktop, Interface Foundry, and EVOVO remain unchanged.

TurboGames now offers eight genre filters alongside its library filters: Action, Adventure & RPG, Arcade, Puzzle & Strategy, Racing, Sports, Horror, and Rhythm. Searches, sorting, saved favorites, and shared genre URLs remain available; for example, `https://turbogames.vercel.app/?view=all&genre=racing` opens Racing.

## Interface Foundry

The navigation and Design collection entry open the complete Interface Foundry app at **/interface-foundry/**. It includes five workflow tabs with full skill text, copy and Markdown downloads, three interactive visual directions, a Basic/Designed comparison, editable browser-saved notes with search, export and undo, locally tailored prompts, and the full source toolkit ZIP. Notes remain temporary when browser storage is unavailable; unreadable saved collections are preserved until an explicit confirmed reset. A detected change from another tab keeps its saved data intact and this tab’s edits temporary/exportable, with a confirmed reload action. This local-storage check is best effort, not atomic cross-tab synchronization. The ZIP contains the original skills, templates, CLI, examples, tests, documentation, and MIT license; downloading it does not install or execute anything.

The build uses the reviewed public revision recorded in `vendor/interface-foundry.upstream.json`. All 57 vendored source files are checked against their recorded SHA-256 hashes before the original dependency-free build runs. The emitted app adds a subpath base URL and footer links back to the hub, its MIT license, and `provenance.json`. Its assets and skill data stay local to this route. Missing Foundry files return 404, and the hub service worker bypasses this namespace so it cannot replace the offline hub shell.

The embedded skill reader keeps its Close, Copy, and Download controls visible while the larger text scrolls independently. Clicking its inner padding keeps it open; a backdrop click or Escape still closes it. A queued close event preserves focus if you have already moved to another control. Its winter canvas and panels follow the hub’s light or dark appearance. These hub-owned enhancements live in `integrations/interface-foundry/` and appear in the build provenance. Original upstream files, skill downloads, and the complete source ZIP stay unchanged. The mobile hub menu focuses its first destination on opening, and Escape returns focus to the menu toggle.

To update Foundry, review a new public upstream revision, replace the vendored files and their hash manifest together, then run the production build, `npm test`, and `npm run test:foundry`. Keep upstream hosting metadata excluded. This integration does not change the private Sites wrapper or deploy or configure the separate Foundry Vercel project.

Main sections have shareable addresses: `/#collection`, `/#story`, and `/#ai`. Reloading and browser Back/Forward retain the selected section. The search shortcut opens the collection directly. Project details include **Keep exploring**, with up to three related public destinations; setup-pending projects are excluded.

AI replies have **Copy reply** controls, with a selectable text field if clipboard access is unavailable. Use **Ctrl/Command + Enter** to submit a prompt; plain Enter adds a new line. The sample tour remains explicitly prewritten, and local AI requires an explicit model download, a saved model or a verified local file.

## Make it your atmosphere

Choose **Earth** or **Space**, then **Light** or **Dark** in the appearance bar. Earth uses brighter landscape backgrounds. Signature blue is the default palette; select Seasonal colors for season-specific accents. Backgrounds and the T orbit follow the time of year. **Appearance options** also offers hemisphere selection, seasonal previews, and motion control. Preferences stay on your device, and reduced-motion settings are respected. Older saved settings migrate to the new Space + Light default while retaining their season, hemisphere, and motion choices.

The restored T orbit has clickable project satellites. Tap the T or **Spin the universe** to discover a random real project. Star projects to save them on this device, then use the **Saved** filter to find them again. Saved worlds work for visitors too and do not change the public collection.

The **New Year edition** runs January 1–7 each year on the visitor’s local calendar. Choose **Launch fireworks** on the homepage for a new burst of color. With motion turned off on the device or in Appearance options, **Change firework colors** switches the still illustration instead. The regular homepage returns at midnight on January 8 without changing saved preferences.

The **winter and Christmas edition** replaces the plain page canvas with snowy blue and evergreen colors, frosted panels, Christmas lights, and snow-covered trees. Snowfall stays in view as you scroll through every section. The cinematic Space and Earth hero backgrounds remain available. Pause or resume the snowfall from the winter banner. Hide decorations there and restore them with **Show Christmas** in the appearance bar or **Appearance options → Winter decorations**; both choices persist on your device. Automatic winter runs November–February in the north and May–August in the south, with manual season previews taking priority. “Always on” keeps winter available all year. Snow pauses in background tabs and follows device and site motion preferences.

## Update announcements

Each build automatically emits `dist/release.json` with a release ID and a fixed publication timestamp. The site announces that update for exactly 48 hours from that timestamp. Reloading or visiting late never extends the window. Dismissing an announcement hides that release on your device while allowing the next release to appear. The banner also expires while a page stays open and can read cached release metadata offline.

Vercel uses its Git commit ID to distinguish updates; other builds use the local commit or a source fingerprint. Publishing the next code update automatically creates its announcement without editing dates or adding a backend job.

## Import TurboHome

With the local server running:

```sh
python3 scripts/import-turbohome.py --dry-run --output /tmp/turbo-projects.json
python3 scripts/import-turbohome.py
```

The importer reads publicly accessible pages within the supplied TurboHome directory, follows its internal navigation, and registers the linked projects without fetching or copying those external sites. Repeated runs skip projects already in the collection. It uses the inherited proxy and verified TLS; `sites.google.com` must be allowed by the environment network policy. Private or sign-in-only pages require public access before they can be imported.

## Install the app

Use **Get the app** for device instructions. Browsers that support installation offer a native install prompt. Safari supports Share → Add to Home Screen. Installation requires HTTPS or localhost. The production service worker retains the shell, deferred AI screen interfaces, local artwork, and last successful project list for offline browsing. The prewritten AI Sample tour works offline after the initial visit; the CPU model can run offline after the app, selected runtime and verified weights are available locally. Adding, removing, uploading, and opening external websites require a connection. Failed or malformed collection refreshes retain the last loaded worlds and offer Retry. Unusable status-200 payloads cannot replace a valid offline collection, and upgrades skip poisoned snapshots; intentionally empty collections remain valid. Service worker upgrades carry the last offline collection into the new cache. Cross-tab fetches keep the newest complete valid snapshot; slow cache writes do not delay live browsing. This is a progressive web app, not an App Store or Play Store package.

Offline page updates save the required entry files and deferred screens before replacing the last complete cached page. Interrupted downloads, a mismatched release manifest, or denied cache writes retain that working page. Online navigation continues while the worker prepares its offline snapshot, and existing hashed files remain available to open tabs.

## Validate

```sh
npm run build
npm test
python3 scripts/import-turbohome.test.py
node scripts/smoke.mjs
node scripts/smoke-vercel.mjs
node scripts/smoke-features.mjs
npm run test:discovery
npm run test:home-search
npm run test:link-checks
node scripts/smoke-ai.mjs
npm run test:radio
node scripts/smoke-launchpad.mjs
node scripts/smoke-owner-session.mjs
npm run test:project-dialog
npm run test:collection-focus
npm run test:foundry
```

Production dependency maintenance uses `npm audit --omit=dev`. The lockfile includes patched Multer and body-parser versions. A narrow override keeps the Blob SDK’s OIDC configuration helper on its patched 0.3.x line until the upstream dependency pin advances; the Blob SDK API stays unchanged.

Real inference checks are separate from the normal test suite and daily refresh. Run them after building. They download hundreds of megabytes unless you provide a verified local model file.

- `npm run test:local-ai` selects the WebGPU test on a real adapter or the CPU test otherwise.
- `npm run test:cpu-ai` checks the public CPU download, cancellation, resume, worker upgrade, offline reload, repair and cache removal in an isolated Chromium profile.
- `CPU_MODEL_PATH=/path/to/Qwen3-0.6B-Q4_K_M.gguf npm run test:cpu-ai` uses a local file without downloading weights. Both CPU paths check real replies, prompt limits, stopping, transcript export, unloading and reuse between pages.
- Set `CPU_AI_FULL_CONTEXT=1` for `npm run test:cpu-ai` to read and answer a 1,400-token question offline. This optional check can take several minutes.
- `npm run test:webgpu-ai` explicitly requires a working WebGPU adapter. It uses a persistent isolated browser profile under the work directory and verifies real replies with outside requests blocked after loading.

The browser checks use Playwright and installed Chromium (`CHROMIUM_PATH` can override its location), start isolated servers, and leave your collection unchanged. Build first. Feature checks cover all eight seasonal appearances, calendar rollover, hemisphere selection, saved-world persistence, orbit interactions, announcement expiry, and mobile layout. The API tests use temporary storage and exercise real HTTP requests, persistence, validation, and multipart uploads.

The local server binds to loopback for a single-owner development workflow. The separate Vercel handler uses private Blob storage and owner authentication for public hosting. Its automated tests use a simulated Blob service; live Blob access is verified after you connect your store and deploy.

## Daily GitHub refresh

The **Daily catalog refresh** GitHub Actions workflow checks public TurboHome links daily at **9 a.m. America/Chicago**, respecting daylight saving time. It also supports **Actions → Daily catalog refresh → Run workflow**. GitHub may delay scheduled runs.

The job appends new catalog projects after passing discovery tests, site tests, and the production build. Existing IDs, URLs, descriptions, covers, featured settings, and owner storage are preserved. Matching titles prevent stale TurboHome deployment links from duplicating curated projects. Unavailable, sign-in-only, empty, or incomplete discovery leaves the catalog unchanged and fails the run. No-change runs create no commits or announcements.

Validated catalog additions are committed to the default branch. Automatic Git deployments are currently disabled on the existing Vercel project, so publishing those source changes requires a manual deployment through its authorized owner. GitHub Actions and repository write permission must be enabled; branch rules may block automated pushes. The existing release banner announces deployed changes.

### Christmas radio and full-page atmosphere

The Christmas edition uses an original compressed snowy-pine landscape, ornaments, lights, and snowfall across the hub routes. Light mode has a bright winter sky and frosted-paper surfaces; dark mode uses a night sky and evergreen panels. Signature blue and Seasonal evergreen/gold remain distinct palette choices. Existing season previews, hemisphere, hidden decorations, paused snow, and reduced-motion settings remain respected. Interface Foundry receives the matching theme through hub-owned integration CSS/JS; pinned upstream source and toolkit downloads remain unchanged.

Christmas radio loads no audio or third-party player until a visitor selects Play. Two original bell arrangements play offline: Jingle Bells by J. Pierpont (Library of Congress: https://www.loc.gov/item/2023812429/) and Deck the Halls, based on the traditional Welsh melody Nos Galan. Both can start directly from the collapsed radio, and the minimized local player keeps Play/Pause and Hide within one row. Five familiar holiday recordings use official YouTube videos in a visible player with controls and ordinary official-video links. Playback status follows the real audio context/player events. Minimizing radio or hiding seasonal decorations keeps the same source, track position, and volume in a persistent compact player. The separate Hide button removes all floating controls while local bells continue; the header music button restores the player in place even with seasonal decorations hidden. Hiding a video pauses it and cancels deferred automatic playback; restoring never resumes a video until Play is selected. Pause, mute, Stop, and reopening stay available while browsing hub routes. YouTube retains the same visible video player at least 200×200; only the playlist and details collapse. Stop, changing tracks, and actual page unmount clean up playback. Volume, mute, selected track, repeat, and the hidden-player setting are remembered locally; reloading never starts music automatically. Local bells offer a keyboard-accessible seek bar and optional repeat. Supported browsers also expose local-track metadata and Play, Pause, Stop, and seek actions through native media controls, including while floating controls are hidden. A device audio interruption pauses the player accurately; Play can resume or recreate its audio context. “Pause & hide” silences playback before hiding, while ordinary Hide keeps local bells running. The header stays in view when scrolling and marks active playback with a small green dot. Third-party availability depends on the network, region, and device policies; unavailable embeds offer retry, an official link, and the local bell alternative. No recordings are downloaded or rehosted, no lyrics are shown, and no paid service is used.

### New browser apps · November 15, 2026

LaunchLab (https://launch-lab-indol.vercel.app/), TurboManager (https://sites.google.com/view/turbomanager/full-page-embed), and TurboFocus (https://sites.google.com/view/turbofocus/full-page-embed) are included as Apps in Tools. Their stable IDs use the catalog importer's canonical URL identity. Existing collection records remain unchanged, and repeated imports or Google Sites home/full-page aliases do not add duplicates. All use the existing local cover artwork, search, filters, saved worlds, and external launch controls.

The destinations block framing, so they open in ordinary new tabs. Their source HTML is public without sign-in; TurboUniverse does not copy the apps or change their hosting/audience. LaunchLab's published Vercel URL is recorded in the existing local Launch Lab workspace README and deployment record; no Sites hosting metadata exists in that checkout. Integration checks cover the hub entry points and destinations, rather than claiming every external workflow or school network has been tested.

## Maintenance records

The [November 23 maintenance record](docs/maintenance-2026-11-23.md) lists the hub and companion-app repairs, validation, published source revisions, and remaining access/deployment limits. Earlier persistence and recovery work is recorded in [November 21 maintenance](docs/maintenance-2026-11-21.md).
