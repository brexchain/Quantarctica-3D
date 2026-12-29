# AAA Antarctica Exploration — Multi-Session Agent Roadmap

## Token-Saving Resume Protocol (Read First on Every New Session)
1. Read **only this file** first to find the active `[NEXT]` task and `Last Checkpoint`.
2. Inspect **only the target files** listed on that task (avoid whole-repo scans or rereading unrelated modules).
3. Complete **1–2 atomic tasks per session** max before verifying.
4. Keep edits surgical (`replace_file_content` / `multi_replace_file_content`).
5. Always end a turn by co-executing `compile_applet` and `lint_applet`, updating task statuses below (`[DONE]` / `[NEXT]`), and refreshing `Last Checkpoint`.

## Last Checkpoint
- **Date**: 2026-12-29
- **Last Completed**: Added Alpine Ski **Easy / Normal** difficulty modes (defaulting to Easy) with gentler speed/steering, glowing 3D emerald optimal-trajectory lane ribbon, and live obstacle/quest warnings. Added a mid-slope **Ice Anomaly Portal** (`u = 0.62`) that warps players directly into **Qinling Station (China · near McMurdo)**, **Neumayer III (Live Cam · Germany)**, or **McMurdo Station (Live Cam · USA)**. Redesigned **Ski & Fly Hub (`AlpineHubModal.tsx`)** to be **map-first** with floating **Play / Easy / Normal / Ski / Fly / Chain Route** controls on the Antarctica map, numbered multi-stop route chaining for continuous station-to-station runs, and details/quest briefing below the map.
- **Next Task**: **Task 4.2** — Render live discovered-station markers, completed Alpine Track badges, and glowing connecting corridors directly on the full Antarctica continent view in `stationWalkScene.ts`.
- **Build Status**: Verified cleanly with co-executed `compile_applet` + `lint_applet`.

---

## Phase 1 — Live Atmosphere, Weather & Presentation (Quickest Visual Leap)
- [DONE] **1.1** Station Walk atmospheric sky shader (sun disc, Mie horizon glow, 22° ice-crystal halo, parhelia sundogs), camera-relative katabatic spindrift/snow particles, live Open-Meteo fog/overcast/wind-speed response.
  - *Files*: `src/scene/stationWalkScene.ts`
- [DONE] **1.2** Wire `weatherByStation[stationId]` into `StationWalkView` + add clean **Photo Mode** (`H` key / button) hiding HUD overlays.
  - *Files*: `src/components/StationWalkView.tsx`
- [DONE] **1.3** Sync live Open-Meteo weather mood (wind speed, cloud cover, visibility fog, storm intensity) into `alpineRunScene.ts` spindrift particles & sky tinting.
  - *Files*: `src/scene/alpineRunScene.ts`, `src/components/AlpineRunView.tsx`, `src/App.tsx`
- [DONE] **1.4** Add subtle post-processing / polar color-grading & atmospheric horizon haze preset selector (`Live Weather`, `Clear Day`, `Alpenglow`, `Blizzard`, `Polar Night + Aurora`) accessible from Photo Mode & top bar.
  - *Files*: `src/scene/stationWalkScene.ts`, `src/components/StationWalkView.tsx`

## Phase 2 — Real High-Res Elevation & Imagery Pipeline
- [DONE] **2.1** Create compact static DEM/relief loader interface (`src/services/elevationProvider.ts`) supporting real tile/grid fallback so REMA / BedMachine grids drop in without rewriting scenes.
  - *Files*: `src/services/elevationProvider.ts` (new), `src/scene/textures.ts`
- [TODO] **2.2** Pre-bake or stream compressed **BedMachine Antarctica** subglacial bedrock + ice thickness lookup grid for exact bedrock/ice-sheet elevation queries at all 63 stations.
  - *Files*: `public/data/` (new asset), `src/data/antarcticaData.ts`
- [DONE] **2.3** Upgrade `stationWalkScene.ts` coastal/ridge shading with triplanar-style rock strata & slope-driven **snow micro-glint specular shimmer** (shader `onBeforeCompile` or custom detail normal).
  - *Files*: `src/scene/stationWalkScene.ts`
- [DONE] **2.4** Add subtle **subsurface cyan ice scattering** shading for ice walls, glacier shelves, and crevasse rims in `stationWalkScene.ts` and `alpineRunScene.ts`.
  - *Files*: `src/scene/stationWalkScene.ts`, `src/scene/alpineRunScene.ts`

## Phase 3 — Spatial Audio & Sensory Feedback
- [DONE] **3.1** Build shared Web Audio polar soundscape engine (`src/utils/polarAudio.ts`) with wind-speed-modulated howling katabatic wind, creaking ice-shelf ambience, and subtle turbine hum.
  - *Files*: `src/utils/polarAudio.ts` (new)
- [DONE] **3.2** Wire crunching snow footsteps + wind shelter attenuation into `StationWalkView` (mute toggle in top strip).
  - *Files*: `src/components/StationWalkView.tsx`, `src/scene/stationWalkScene.ts`
- [DONE] **3.3** Upgrade `alpineAudio.ts` with edge-carving snow hiss, altitude-reactive wingsuit wind roar, and VHF radio crackle bursts for story dispatches.
  - *Files*: `src/utils/alpineAudio.ts`, `src/scene/alpineRunScene.ts`
- [DONE] **3.4** Add Snowcat diesel/tread audio & Twin Otter prop hum + muffled cabin acoustics in FPV cockpit mode.
  - *Files*: `src/scene/polarScene.ts`, `src/utils/polarAudio.ts`

## Phase 4 — Seamless Transitions & Persistent 3D Expedition Map
- [DONE] **4.1** Replace abrupt Atlas ↔ Station Walk switch with smooth camera zoom-swoop fade transition overlay and progress chip.
  - *Files*: `src/App.tsx`, `src/components/TransitionCurtain.tsx` (new)
- [NEXT] **4.2** Render live discovered-station markers, completed Alpine Track badges, and glowing connecting corridors directly on the full Antarctica continent view in `stationWalkScene.ts`.
  - *Files*: `src/scene/stationWalkScene.ts`, `src/data/alpineTracks.ts`
- [TODO] **4.3** Unify local checkpoint saving (`src/services/expeditionProgress.ts`) tracking discovered stations, walked stops, track medals, Easter eggs, and story logs (ready for future Firebase cloud sync).
  - *Files*: `src/services/expeditionProgress.ts` (new)

## Phase 5 — Hero Station Architecture & Enterable Interiors
- [TODO] **5.1** Add detailed architectural upgrades + warm glowing interior window emissives & beacon lights for flagship bases: **McMurdo, South Pole, Neumayer III, Troll, Halley VI, Concordia, Marambio**.
  - *Files*: `src/scene/stationWalkScene.ts`, `src/data/stationWalkData.ts`
- [TODO] **5.2** Build reusable lightweight interior room module (`src/scene/stationInterior.ts`) with ops desk, mission briefing wall map, lab gear, bunk alcove, and warm lighting.
  - *Files*: `src/scene/stationInterior.ts` (new)
- [TODO] **5.3** Add "Enter Base" door triggers at **Neumayer III, Troll, and South Pole** with instant exterior ↔ interior switching & muffled wind acoustics.
  - *Files*: `src/components/StationWalkView.tsx`, `src/scene/stationInterior.ts`

## Phase 6 — Living Ecosystem & Iconic Landmarks
- [TODO] **6.1** Add animated wandering/huddling penguins, basking Weddell seals, and soaring skuas near coastal stations in `stationWalkScene.ts`.
  - *Files*: `src/scene/stationWalkScene.ts`, `src/scene/polarWildlife.ts` (new)
- [TODO] **6.2** Add dramatic polar wonders near real coordinates: **Blood Falls**, **Mt. Erebus lava glow**, **Historic Scott/Shackleton huts**, and calving coastal icebergs.
  - *Files*: `src/data/antarcticaData.ts`, `src/scene/stationWalkScene.ts`
- [TODO] **6.3** Add collectible **Field Notes & Easter Eggs** inside Station Walk grounds (linked to `expeditionProgress.ts`).
  - *Files*: `src/data/stationFacts.ts` (new), `src/components/StationWalkView.tsx`

## Phase 7 — Tactile Vehicles & Action Physics
- [TODO] **7.1** Add Snowcat suspension pitch/roll, dynamic snow tracks, and rooster-tail spray particles in `polarScene.ts`.
  - *Files*: `src/scene/polarScene.ts`, `src/scene/polarVehicle.ts`
- [TODO] **7.2** Add Twin Otter banking feel, landing-ski snow puffs, and turbulence bumpiness scaled by live wind speed.
  - *Files*: `src/scene/polarScene.ts`
- [TODO] **7.3** Polish Alpine Ski & Wingsuit feel: ski carving spray ribbons, speed lines / dynamic FOV boost, subtle terrain-proximity camera shake, and smooth crevasse/rescue recovery fade.
  - *Files*: `src/scene/alpineRunScene.ts`

## Phase 8 — Episodic Campaign & Rescue Missions
- [TODO] **8.1** Define 6-chapter campaign data (`src/data/campaign.ts`) chaining Station Walk briefings → Snowcat/Twin Otter legs → Alpine Ski/Wingsuit rescues across Antarctica.
  - *Files*: `src/data/campaign.ts` (new)
- [TODO] **8.2** Add compact collapsible **Mission Objective Tracker** pill + radio dispatch banner across Atlas, Station Walk, and Alpine Run views.
  - *Files*: `src/components/MissionTrackerPill.tsx` (new), `src/App.tsx`

## Phase 9 — Performance, LOD & Controller Support
- [TODO] **9.1** Add distance-based LOD terrain switching & `InstancedMesh` consolidation for station props/rocks/flags to lock 60 fps on mobile & laptops.
  - *Files*: `src/scene/stationWalkScene.ts`
- [TODO] **9.2** Add optional Gamepad API controller hook (`src/utils/useGamepad.ts`) for Snowcat, Twin Otter, Station Walk, and Alpine Ski/Wingsuit.
  - *Files*: `src/utils/useGamepad.ts` (new)

## Phase 10 — Cloud Persistence & Final Polish (Optional)
- [TODO] **10.1** Optionally connect Firebase Auth + Firestore to sync `expeditionProgress.ts` logs, medals, and photo postcards across devices.
- [TODO] **10.2** Final polish pass: responsive mobile layout audit, accessibility shortcuts, Tour update showcasing finished AAA features.
