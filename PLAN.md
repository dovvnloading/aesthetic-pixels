# AFTERTIDE — Production reboot

**Status:** specification, not a finished game. **Source of truth:** this repository. **Priority:** real surfing, extraordinary visual identity, endless calm exploration, reliable delivery. The current Canvas 2D reconstruction is a disposable reference, not the production rendering architecture.

## 1. Creative direction and non-negotiables

Create an original, top-down/oblique pixel-3D surfing game that feels like a living coastal painting. The water is the protagonist. The player reads swells, catches a moving wave, trims across its face, carves, climbs toward the lip, drops back down and exits naturally. Paddling and floating between rides should also feel peaceful. No compulsory objectives, combat, timers, survival meters, grind, or intrusive scores. No generic dashboard aesthetic.

Visual benchmark: a polished premium indie game with high-end art direction, not an unsupported AAA quality claim. Develop original style frames based on coastal aerial photography, surf illustration, carefully clustered pixel art and painterly lighting. Study actual surfing for posture and wave behavior. Do not copy protected assets. Establish a distinct color script, world scale, character proportions, foam vocabulary and consistent pixel grid before expanding content.

**Reject immediately:** repeating sine stripes as the ocean, circular islands, boat-like automatic movement, blobs for a surfer, random visual noise, blurry upscaling, disconnected foam, generic glass cards, ugly placeholder assets in release screenshots, and claiming quality based on feature count.

## 2. Actual surfing simulation

Use a fixed 60 Hz simulation with interpolation for rendering. Express positions and speeds in world meters and seconds. Keep world, camera and screen coordinates separate.

- Model directional swell groups with wavelength, period, amplitude, phase and travel direction. Use a smooth height field for open water and a separate breaking-wave model for shore and reef breaks. Sample height, normal, local water velocity and the wave-face tangent.
- Generate bathymetry that refracts and shoals swells, then triggers breaking as wave height approaches local depth. Model a traveling peak, shoulder, crest, face, lip, pocket and dissipating whitewater. Prioritize visually legible, stable wave behavior over expensive fluid simulation.
- Implement states: float, paddle, approach, catch, pop-up, ride, kick-out, gentle wipeout and recovery. Catching requires aligning with a suitable moving swell and matching speed within a generous window. Optional auto-catch assistance preserves cozy accessibility.
- During rides, project velocity onto the wave face. Gravity down the slope, rail direction, wave advection, drag and controllable pump impulses produce acceleration. No unlimited speed boost. Use lean, yaw and smooth rail engagement; preserve momentum through turns. Climbing the face trades speed for height, descending restores speed. Whitewater reduces speed; a successful kick-out returns to floating.
- Give riders readable crouch, lean, extension, paddle and recovery animations. Board pitch/roll follows surface and rider weight; contact shadows and spray follow actual board position and rail forces.
- Inputs: keyboard and gamepad, touch drag/virtual analog with dead zone. Separate paddle/trim/pump from steering. Tune camera look-ahead, turn acceleration and assistance for readability. Support reduced-motion, configurable sensitivity and a relaxed auto-ride mode.
- Instrument state transitions, slope, velocity, wave-relative speed, contact and frame time in a development-only overlay. Add deterministic tests for catch eligibility, state transitions, energy bounds, steering response, recovery, timestep independence and seeded replay.

**First gameplay gate:** a playable single-break sandbox. A player must visibly catch a moving crest, travel along its face, change line and speed, then exit. Record a continuous ride from paddle to recovery. If it looks or feels like a boat, fix the model before adding world features.

## 3. Ocean rendering and art pipeline

Use TypeScript + Vite + Three.js/WebGL2 with a custom rendering pipeline. Keep React, if used, confined to overlays; do not rerender UI every game tick. Preserve an accessible unsupported-GPU state rather than silently substituting a lower-quality game.

- Camera: near-top-down orthographic, explore 50–65 degrees downward. Keep rider and upcoming wave simultaneously visible. Use slow damped follow and modest directional look-ahead. Select angle and zoom using real style captures.
- Render opaque water with layered depth color, bathymetric attenuation, restrained surface normals, Fresnel reflectance, stylized directional specular highlights, shallows/caustics, deep-water gradients and wave-linked foam. The actual wave displacement drives shading and rider contact. Avoid unrelated screen-space texture sliding over the wave geometry.
- Breaking crests need a recognizable bright lip, readable steep face, dark trough, asymmetric shoulder and foam rolling behind the advancing break. Generate coherent foam fields in world space; advect, stretch and fade them with flow. Spawn small localized spray particles at breaking lips and engaged rails. No evenly distributed confetti.
- Render the world to a controlled low-resolution target, then upscale with nearest sampling and integer scaling where possible. Test a range of base pixel densities; choose one that retains expressive silhouettes on mobile and large displays. Quantize shading selectively, use stable world-space dither where appropriate, and control temporal shimmer. Render text/UI at native resolution.
- Use palette families rather than global hue filters: clear midday turquoise and blue, warm sunlit shallows, peach/violet dusk, silver moonlit waters, foggy morning and subdued storm light. Establish consistent luminance separation between surfer, crest, reef and shoreline. Transition lighting gradually; keep night playable.
- Create original low-poly/pixel-compatible surfer, board, palms, rocks, reefs, coastal trees, birds and marine life with strong silhouettes. Use intentional highlights and contact shadows. Avoid asset-library collage. Establish art specs for dimensions, pixel scale, material response and animation.
- Postprocessing: subtle atmospheric scattering, limited bloom on bright highlights, optional vignette, restrained color grading. No heavy chromatic aberration, smeared DOF, aggressive film grain or effects masking poor underlying art.

### Visual development deliverables

Commit reference notes and original style studies, a palette sheet, surfer silhouette tests, wave cross-section/foam diagrams, and matched-angle captures. Choose one coherent visual direction instead of mixing unrelated aesthetics. Compare a clear midday ride, sunset ride and night ride at the same composition. Review at native screen size and pixel zoom. Lock the core ocean, character and camera before generating multiple biomes.

## 4. Endless procedural world

- Deterministic seeded generator: world coordinates, integer hash, hierarchical regions and spatially stable chunks. Stream a bounded ring ahead of the rider, recycle behind, and rebase local rendering coordinates to prevent floating-point drift. Use one shared environmental field for wave orientation, bathymetry, shore contours and color.
- Coastlines: irregular headlands, coves, beaches, reef shelves, rock outcrops, sandbars, channels and island chains. Build layered contours from correlated noise, erosion-inspired shaping and constraints; derive beach width from slope. Prevent harsh chunk seams, perfect circles, evenly spaced decorations and abrupt shore color boundaries.
- Curate region grammar: sheltered lagoon, tropical reef, rugged point break, temperate coastal forest, open-ocean swells and moonlit shoals. Treat regions as combinations of geography, wave behavior, color and ecology, not simply palette swaps. Blend transitions over distance.
- Place vegetation by terrain suitability with clustered distributions, minimum spacing and canopy variation. Place wildlife in plausible habitat, animate in groups where appropriate, and avoid crossing land. Keep moments rare enough to feel special.
- Ensure a recurring supply of catchable waves and safe exit routes. Never strand the player in dead water or an impassable generated coastline. Build seeded regression cases for difficult terrain, region transitions and long trips.
- Persist seed, preferences, unlocked cosmetic boards and optional discovery journal locally. Save versioned records and recover from invalid data. Do not require an account or backend for the core game.

## 5. Sound, interface and comfort

Compose layered generative sea ambience: swell rhythm, shore break, wind, occasional distant birds, board hiss and dynamically filtered surf spray. Mix based on ride state and environmental proximity; avoid harsh loops and clipping. Audio begins only after user interaction, with mute and volume controls.

Use restrained editorial typography, original iconography and a minimal contextual HUD. The ocean fills the screen; controls should fade when not needed. Introduce a short interactive surf tutorial rather than a wall of instructions. Pause, settings and photo mode must work from keyboard and touch. Photo mode hides overlays, allows safe camera adjustments, exports a clean image and restores the prior play state. Respect reduced motion, keyboard navigation, focus visibility, safe areas, contrast, and comfortable touch targets. No unnecessary menu layers.

## 6. Implementation architecture

Suggested structure (adapt only with documented rationale):

- src/sim/: fixed-step clock, wave field, break model, rider/board dynamics, input, camera, replay.
- src/render/: renderer, pixel pipeline, ocean meshes and shaders, foam, lighting, character, effects.
- src/world/: seed, bathymetry, terrain generation, region rules, chunk lifecycle, placement.
- src/audio/: ambient mixer and event-driven surf audio.
- src/ui/: launch, tutorial, settings, minimal HUD, photo and optional journal.
- tests/: physics, deterministic generation, input, persistence, regression seeds and browser smoke tests.
- docs/: art bible, performance budget, architecture decisions, QA matrix, screenshots and evidence.

Separate simulation, generation and GPU resources so each is testable. Use a lockfile, strict TypeScript, linting, automated tests, production build and GitHub Actions. Preserve the repository's AGPL-3.0 license and document asset provenance.

## 7. Milestones and hard gates

| Stage | Deliverable | Exit condition |
|---|---|---|
| 0. Foundation | Preserve baseline, scaffold reproducible project, CI, art bible, style studies | Fresh checkout builds; first branch and commits verified remotely |
| 1. Surf lab | Single authored break, physically meaningful riding, rider and camera | Recorded paddle/catch/carve/exit; controls evaluated; no boat-like movement |
| 2. Visual vertical slice | One exceptional coastal scene, production ocean, foam, character, lighting and UI | Manual screenshot review across three lighting states and two form factors; fix defects before expansion |
| 3. Procedural expansion | Streamed regions, coastline/bathymetry, wildlife, coherent weather | Seeded regression tests, seam review, wave accessibility and bounded resources |
| 4. Cozy finish | Audio, onboarding, relaxed assist, photo mode, settings, persistence | Complete input and accessibility smoke checks; clean onboarding and restart |
| 5. Release candidate | Tuned rendering, performance, endurance, visual QA, docs | All mandatory QA evidence, CI and repository verification; unresolved blockers listed |

Do not jump to Stage 3 because it is easier to add biomes than to perfect Stage 2. Keep each gate reviewable and reversible. If a gate fails, iterate at that gate; do not hide deficiencies behind more features. The user may explicitly revise scope or approve a lower gate, but record that decision.

## 8. Visual QA: mandatory evidence, not assertion

Capture actual running builds, never generated mockups presented as gameplay. Each capture must record commit, seed, location/time, camera, resolution and quality preset. Keep matched before/after views; attach actual PNGs or stable artifact links to the PR. Verify visual issues at full size, not thumbnails alone.

Minimum matrix:
- Desktop 1920x1080 and 2560x1440; smaller laptop 1366x768; portrait 390x844 and landscape 844x390.
- Midday, dusk, moonlight; clear and rough water; close reef, point break, open water and region boundary.
- Float, catch, pop-up, trim, hard carve, lip approach, kick-out, wipeout/recovery.
- Fresh launch, tutorial, play, pause, settings, photo, resume, resize and reload.
- Fixed-seed snapshots at known simulation ticks, plus short motion recordings: a full ride, camera follow, wave crest movement, foam decay, region crossing and lighting transition.

Review composition, wave readability, rider silhouette and board contact, palette harmony, pixel consistency, terrain transitions, water repetition, occlusion, screen edge/UI overlap, particle density, camera jitter, aliasing and temporal shimmer. Log defects with capture, seed, severity, expected behavior, owner/next action and retest evidence. Fix all critical and major visual/gameplay defects before release. Use screenshot diffs as regression aids, not substitutes for art judgment. Establish approved golden images only after human review.

### Performance and functional verification

Targets, not claims: 60 fps on a representative desktop at the default preset and a playable 30 fps fallback on a representative mobile device; report device, browser, actual median and p95 frame times. Adaptive internal resolution and particle/shadow budgets must preserve the art style. Record draw calls, GPU timing if available, resource counts, memory growth and chunk residency. Run a 30-minute streamed session, repeated region crossings, and repeated pause/resume and photo exports; investigate increasing memory/resource counts. Handle WebGL context loss, hidden tabs, orientation changes, audio denial and unsupported hardware gracefully. Test Chromium, Firefox, Safari and mobile where available; explicitly mark untested platforms. Never label inferred mobile compatibility as tested.

## 9. Repository delivery — mandatory

The previous private preview did not establish a reproducible repository delivery. Prevent recurrence:

1. Inspect remote main, preserve existing files/history, and start a named implementation branch (e.g. feat/production-reboot). Do not overwrite history or delete the prototype without a reviewable replacement.
2. Commit scaffolding early, push immediately, and verify the remote commit and branch. Commit every cohesive milestone; push after each gate rather than at the end.
3. Keep source, lockfile, configuration, original assets/provenance, tests, documentation and reproducible run/build instructions in GitHub. Do not commit node_modules, credentials or transient caches.
4. Run checks from a fresh checkout of the remote branch. Publish CI results and capture visual evidence tied to that exact commit. A private workspace, deployment bundle or live URL alone is never completion.
5. Open a PR with a scope summary, test commands/results, actual screenshots/recordings, remaining defects and known limitations. Merge only through the agreed review process. Never force-push main.
6. At handoff provide repository/branch/PR/commit links, verified remote SHA, instructions, preview (if available), what was and was not tested. Distinguish a prototype, vertical slice, release candidate and finished release honestly.
7. If repository writes, runtime, browser or deployment tools are unavailable, disclose that immediately. Do not claim a push, visual QA, build or deployment that was not verified. Do not continue consuming substantial time on ephemeral changes that cannot be delivered.

## 10. Definition of done

A fresh checkout builds and runs; the core experience unmistakably resembles surfing; the ocean and rider have a distinctive, coherent visual identity; the world streams deterministically without obvious repetition or seams; movement is calm yet skillful; the interface and audio support immersion; visual and functional gates are documented with real evidence; source and verified commits exist on GitHub; known limitations are explicit.

No feature count, speculative description, private preview or claim of maximal effort substitutes for these conditions.

**Immediate next implementation task:** Stage 0, then the single-break surf lab. No further feature breadth until the surf feel and a genuinely beautiful vertical slice pass their gates.
