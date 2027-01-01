# Blackpine Creek — Realism Roadmap

The goal is a landscape that continues evolving while you work on the next creek. A restored valley should retain water through drought, weather heavy rain, survive winter and recover during the spring thaw.

## Development order

| Priority | Feature | Status | Difficulty |
|---|---|---|---|
| 1 | Dam stability and progressive failures | In main | High |
| 2 | Winter wildlife and frozen ground | In main | Medium |
| 3 | Hydraulic thumb and improved timber handling | In main | Medium |
| 4 | Connected groundwater | Shallow layer in main | Very high |
| 5 | Advanced beaver colonies and lodges | Colonies, pond monitor and inspection in main | High |
| 6 | Living food chain | Three phases and inspection in main | High |
| 7 | Multi-year forest succession | Three phases and inspection in main | High |
| 8 | Visual realism and performance | Phases 1 and 2, atmosphere 1–6, water and excavation visuals, waterline contacts and underwater optics in main. Forest visibility and distant mist in main. Adaptive water and shadows on the feature branch | High |
| 9 | Excavator traction, sinking and recovery | Basic track physics implemented | High |
| 10 | Long-term ecosystem scoring | Current habitat scoring implemented | Medium |

Keep the existing engine and use a separate branch for major physics changes. Preserve old saves without applying wear for time played before a feature existed.

## Creek flow and restoration difficulty

The first three changes are in main. Playtest them through summer before changing scores or terrain. Keep both hillside springs optional.

1. **Smaller starting creek.** For new games use 1.65 m³/s in Forest Creek, 1.05 in Logged Valley and 0.86 in High Valley. Keep earlier saves on their original supply, including the initial water depths used for wetland credit. A smaller supply slows filling. The outlet and surrounding ridges still determine how much a pond can hold.
2. **Summer drought.** Let peak drought reduce upstream supply by 30%, 35% and 40% respectively. Ease into these reductions and retain previous rain, evaporation, erosion and storm settings. Show the effect on creek flow in the forecast.
3. **Restored tributaries.** Build on the existing shallow groundwater, forest cover and spring reservoirs. Broad ponds with recovering banks retain some of the recharge that would have drained deeper. Release that reserve gradually during drought at the spring itself. Show the difference between spring discharge and measured flow arriving through a working channel. Each spring feeds its own stretch of creek. Check a dry cut, a plugged outlet, one restored spring, two springs and a mid-drought save.
4. **Delayed wetland credit, proposed.** Give newly flooded land 70% of its water credit immediately, 20% after sustained flooding and the final 10% after surviving a meaningful dry period. Count stable shallow habitat too. Choose timing after testing player-built ponds, natural floods and old saves. Keep current scoring during this trial.
5. **More varied banks, proposed.** Try a few natural gravel ridges, shallow depressions and higher banks, especially in High Valley. Retain open travel routes and multiple ways to connect water. Apply changed terrain only to fresh starts and test both sides independently.

This work complements the longer-term assessment in section 9 and the shallow groundwater in section 3. A deeper aquifer remains a separate experiment.

## Visual realism and performance

Keep the existing WebGL renderer. On High, aim for 60 FPS during normal play, with 45 FPS as a practical lower target on the test machine. Measure a mature, restored High Valley as well as a fresh clearing. Check digging, cab and survey views, winter, and accelerated time. Compare like-for-like frame times with resolution held constant before evaluating automatic scaling.

All five phases are visual. Graphics quality must leave the simulation clock, water solver, erosion, collisions, wildlife, forest succession and save format alone. Load existing saves and compare identical input sequences against the previous build.

### Phase 1 — Performance optimization (in main)

- Move timber positions and normals to the GPU for the main view, reflections and shadows. Keep the beaver cut, rooted stump, stripped branches and decaying wood aligned with the simulated timber.
- Reduce distant forest rendering work without removing trees, wildlife habitat or interactable objects.
- Profile water simulation time separately from drawing. Consider a worker later only if measured savings justify the cost and deterministic step ordering is preserved.
- Adapt the 3D drawing resolution gradually under sustained load. Keep the interface sharp and restore detail when there is headroom.
- Offer optional frame time, resolution and CPU diagnostics. Leave them hidden during normal play.

### Forest visibility and distant mist (in main)

1. **Group nearby objects.** Use 12 m forest sections for drawing. Keep one continuous simulation with the same tree identities, beaver cuts, timber transforms and stone positions.
2. **Check each view separately.** Skip sections outside the camera, with room for swaying branches. Let the reflection and shadow cameras see their own sections. A displaced tree, log or rock must remain visible after it leaves its original section.
3. **Simplify distant wood and gravel.** Retain close detail and the shape of the canopy. Ease fine details away with distance, earlier on Performance and later on Cinematic. Keep full physics at all distances.
4. **Preserve morning mist while zooming out.** Blend nearby wisps into wider, softer patches over the actual creek and damp banks. Keep wind, weather and thaw responses. Leave survey readings clear.

In Chrome at 1280 × 720 on Performance, a close view of a fresh High Valley submitted 62,576 tree, stump and gravel triangles, down from 262,376. The whole main view dropped from 672,244 to 471,798 triangles, with 90 draw calls instead of 82. Measure frame time separately on the Intel UHD laptop before claiming an FPS improvement.

For regression checks, hold distance detail constant and compare the same view with section culling enabled and disabled. Cab, close, six orbit angles, wide and survey matched pixel for pixel on all three presets in a fresh and a restored valley. Recheck moved logs, beaver harvest, pond reflections and live preset switches after changes to the forest renderer.

### Adaptive water and shadows · `codex/adaptive-water-shadows`

1. **Check for visible water.** Use the current drawn surface, including floodwater, isolated puddles, ice and the edges of newly dug ponds. Skip dry sections and skip the reflection, surface draw and underwater screen copy when the whole water surface is outside the view. Keep the simulation and wet ground active.
2. **Reuse shadows in quiet scenes.** Keep the preset resolution. Refresh more often during machine work, falling timber, strong wind and sudden changes of light. Stagger expensive passes on integrated graphics.
3. **Match reflections to the view.** Spend less time on a distant sliver of water in a steady view. Preserve the normal cadence at the water’s edge. Refresh the mirror, depth, water level and projection together on return, camera changes and graphics switches.

Check old valleys, both machines, cab, orbit, survey, fast camera turns, flooded banks, draining channels and ice. Compare dry and waterside views against the same frames on main. Keep the Lenovo Intel UHD target and the existing presets, save format and physics.

In a calm uphill view of a restored High Valley, the Mac Chrome test at 1920 × 1080 on High dropped from about 6.7 ms to 5.3 ms per frame. Over 120 frames it skipped all 30 mirror refreshes and 120 underwater copies. Looking back over the pond kept all 30 mirror refreshes. This benchmark includes display buffer updates and rendering, with the simulation held still. Repeat the test on the Lenovo before estimating battery or frame rate gains.

**Later work.** Consider a selectable frame rate limit for lower heat and power use, visibility limits in dense weather, less frequent updates for unchanged vegetation and worker threads for suitable calculations. Profile each separately before changing the simulation.

### Phase 2 — Graphics presets (in main, moved up from Phase 5)

- Use a Lenovo IdeaPad with Core i7, integrated Intel UHD Graphics and 12 GB of shared system RAM as the minimum hardware target. Aim for 30–40 FPS at 1× with Performance at 1280 × 720. Validate on the laptop in a mature valley, during excavation and during a blizzard before treating the target as met.
- Start recognized Intel UHD and HD graphics on Performance. Let the player override the choice in **Pause → Graphics**. Keep the preference in this browser, separate from saved valleys.
- Offer Performance, High and Cinematic. Scale 3D resolution, shadow detail and refresh rate, reflections, distant ground cover and weather particles. Leave the interface, nearby tools, terrain and all interactive objects intact.
- Allow automatic resolution adjustment and an optional lens vignette. Keep the camera and pointer aligned at every scale.
- Compare each preset and mid-session switches against the same saved valley and inputs. Give future effects a low-cost path on Performance.

### Atmospheric improvements in priority order

Restoration should change the feel of the valley. New pools catch the evening light, mist gathers over recovered wetlands and a returning canopy shades the banks. This sequence draws on phases 3–5. The impact ratings are estimates of what players will notice. The cost ratings describe expected rendering work.

**First three improvements in main**

1. **Dynamic sunlight and day cycle** · 10/10 impact · low to medium cost. Follow the saved clock from warm sunrise through bright midday to orange reflections at dusk. Move shadows with the sun, lengthen them in winter and let clouds shade the valley gradually as storms approach. Keep nights playable with moonlight, automatic excavator work lights and an option to skip night lighting without advancing the simulation.
2. **Atmospheric fog and morning mist** · 9.5/10 · low to medium. Layer distance haze and drifting low mist. Collect cool morning vapour above the creek, damp hollows and new ponds. Make it stronger around healthy wetlands and let sunlight, warmth and wind disperse it. Keep survey tools clear.
3. **Ambient light and contact shadows** · 9/10 · medium to high. Ground logs, stones, tree trunks, tracks and the bucket with local occlusion. Let canopy shade and reflected colours from water and vegetation soften the light in the cab and the forest. Use a small shared ground map and a single shadow-casting light on integrated graphics.

**Dry clearings and summer contrast in main**

New logged starts have a thinner stand, 11 young riverside alders and 20 loose logs. Earlier saves retain their timber layouts. New bank willows and alders share seven living sites, with wider spacing between them. Dry crusts crack, the tracks lift dust and passing wind carries loose fines. Moist banks and returning vegetation suppress dust and support mist. Two main rain groups leave a longer mid-summer dry interval. Existing forecasts finish as queued.

**Seasonal light and wildlife**

- At 1× the 80-minute year contains two 40-minute light cycles. The reference cycle has 25 minutes of daylight, three of dusk, nine of darkness and three of dawn. Sample the season at each horizon crossing to lengthen summer evenings and winter nights. Keep excavator and water timing independent of the dashboard dial.
- Time the existing wetland mist to local sunrise and let warmth, wind and dry weather disperse it. Use the same light cycle for animal activity and calls. Graphics preferences stay local to the display.
- Preserve the old clock reading and queued weather on first load. The forecast shows time to the next light change at the current speed.

**Weather atmosphere in main**

4. **Dynamic weather atmosphere** · 9/10 · medium. An approaching storm brings a low cloud bank, gusts and a distant roll of thunder. Wind drives rain across the valley, heavy rain reduces visibility and drops hit the soil, pond surface and cab roof. Wet paint, damp ground, mist and canopy drips linger after rain. Drought adds subtle ground shimmer on High and Cinematic. Blizzards retain windblown snow, with mist and drips at thaw. These visual effects do not add water to the simulation. Performance uses fewer impact points and skips the shimmer.

**Sunbeams in main**

5. **Sunbeams through trees** · 9/10 · GPU cost varies by preset. Trace morning and post-rain light through the existing directional shadow map. High takes 16 samples per ray and Cinematic takes 40 with distance attenuation. Soften both at reduced resolution and use scene depth to hide shafts behind nearby objects. Skip the effect on Performance, at night, in severe weather and during survey. Keep the optional switch local to this browser. Check actual frame times on the Lenovo before revisiting the default.

**Living vegetation in main**

6. **Translucent foliage and realistic wind** · 8.5/10 · low to medium. Keep the existing camera fade and anchored stems. Use the same air movement in the foreground, distant trees, new growth and reflections.

   1. **Directional wind.** Follow the smoothed wind that drives clouds and rain, including changes between weather fronts.
   2. **Travelling gusts.** Sweep waves across the grass and canopy in world space. Keep the pattern in place when the camera moves.
   3. **Species differences.** Give conifers restrained movement, willows flexible hanging tips, alders a lighter flutter and grass a quicker response. Keep roots, bark, logs and dams rigid.
   4. **Translucency.** Let low sunlight illuminate thin leaves and grasses from behind. Respect shadows, passing clouds, snow and night.
   5. **Current-responsive reeds.** Bend original and returning bulrushes with the local flow. Relax them when water recedes, a pool calms or ice forms.
   6. **Weather response.** Strengthen motion ahead of storms and in gusts. Reduce movement under snow and in calm air. Leave tree failure, growth, water and saved weather unchanged.

   **Checks.** Test wind reversals, high and low flows, the same stand at sunrise and at night, a blizzard and a restored bank. Switch presets during play. On Performance keep the main gust, simplify flutter, limit reed sampling and reuse the existing light and shadow passes. Validate on the target Lenovo before claiming the frame rate.

**Still open**

After underwater optics, continue with seasonal detail, surface materials and camera effects. Follow these with machine traction and recovery, then long-term scoring.

7. **Seasonal particles** · 7/10 · low. Drift pollen, seeds and autumn leaves through the air. Link insects to local mosquito and dragonfly populations, shake snow from branches and lift dust from dry ground.
8. **Cinematic optics** · 7/10 · medium to high. Add restrained glare, rain on cab windows, working wipers, lens droplets, colour grading, optional depth of field and exposure adaptation when entering forest shade.

### Phase 3 — Materials and lighting (in progress)

- Improve normal and roughness maps for clay, wet mud, gravel and excavator metal. Add procedural variation to break up repeating textures.
- Follow atmospheric improvements 1 and 3 with HDR environment lighting and natural colour grading.

### Phase 4 — Water and excavation realism

- **Calm water.** Water-specific ripples blend wind and current. Fine ripples soften tree outlines in sheltered pools. Blend nearby surface heights by distance and depth when the shared mirror refreshes. Widen the search on dry banks. Reproject the shared mirror for changes in water level along slopes. Clip against local soil, snow and water to hide buried objects. Keep trapped leaves on the water surface. The aiming ring, survey overlays, camera foliage fade and wildlife ripple overlays stay out of the mirror.
- **Waterline contacts.** Use the same height correction for the water and nearby reflected objects. Read the shared mirror’s depth to shade the contact line and reduce ripple distortion there. Retain the single camera and preset refresh intervals.
- **Underwater optics** in main
  1. **Refraction.** Bend the view through clear water. Keep objects aligned where they enter the water. Give moving streams stronger distortion than sheltered pools. Protect dry banks, above-water objects and survey overlays.
  2. **Visibility and absorption.** Keep shallow gravel and wood legible. Reduce contrast and warm colours with the distance light travels through water. Use current suspended sediment and bucket disturbance to obscure the bed, then reveal it as the water clears.
  3. **Caustics.** Project soft, moving sunlight patterns onto the bed and submerged objects. Favour clear, sunlit shallows. Suppress them in shade, muddy water, storms, at night and under ice.

  **Graphics presets.** Performance distorts the creek bed textures and uses one light pattern. High and Cinematic reuse the current view’s colour and depth at the active drawing resolution, with two and three light patterns respectively. Keep the lighter version available when the browser cannot copy depth. Survey mode bypasses these effects. No changes to the water solver or saved data.

  **Checks.** Test partial submersion in two ponds, muddy water, ice, old saves, canvas resizing, live preset changes and survey tools. Check frame times on the target Intel UHD laptop.
- **Moving water.** Follow the existing discharge field. Surface obstacles shed small opposing swirls. Tracks, bucket movement and moving logs leave short wakes. Downhill flow over a drop produces spray and foam that travels downstream and fades. Dry banks and frozen cells clear the trail.
- **Earthworks.** Use measured suspended sediment and local disturbance for muddy plumes. Draw irregular wet clods and smaller loose grains using the bucket’s existing particle pool.
- **Performance and persistence.** Update foam and wakes up to 6, 10 or 14 times per second on Performance, High and Cinematic. Limit spray to nearby drops. Rebuild transient effects on load. The simulation, physics and save format stay independent of these effects.
- **Field checks.** Compare calm ponds against a flowing breach, survey overlays, winter ice, old saves and the view from the cab. The single mirror approximates reflections when multiple ponds sit at different heights. Validate frame time on the Lenovo before raising the Performance budget.

### Phase 5 — Living forest atmosphere (in progress)

- Morning mist, drifting dust, sunbeams, camera foliage fading and living vegetation are in main. Seasonal particles should extend the existing mosquito and dragonfly displays with pollen, seed drift, airborne autumn leaves and falling clumps of snow.
- Vary atmospheric effects with the weather and season.

## Multi-year forest succession in main

### Phase 1 — Natural forest regeneration

- Start with grass, moss, flowers and reeds. Let shrubs, seedlings, young woodland and a taller canopy develop over successive years.
- Disperse seed from nearby trees. Let local moisture, soil, elevation, light and competition select species across either bank, restored gullies and logged slopes. Keep new trees off submerged ground.
- Aim for shrubs and pioneers in the first year, young woodland around year three and an established wetland forest after five to ten favourable years. A game year lasts 80 minutes at 1×. Keep the existing early bank recovery and spring pioneers.

### Phase 2 — Living soil and decomposing timber

- Let fallen wood decay over years, host visible fungi on damp sites, and gradually enrich soil where it rests. Standing dead trees provide nesting sites.
- Keep existing abandonment and pressure damage. Abandoned beaver brush already loosens after about 15 minutes. Age the structural wood much more slowly, allowing maintenance and support to offset weakening. Preserve player-built dams and their repair history on load.

### Phase 3 — Forest and water interaction

- Established roots improve rain infiltration and stabilize banks. Shade cools streams and reduces evaporation. Summer water uptake draws from actual reserves.
- Retain more recharge near mature trees to help tributaries through dry periods. Never create water. Let prolonged flooding favour flood-tolerant species and gradually replace less tolerant trees.

### Forest inspection and comparison

- Open **Forest** in survey view or press **Shift + V**. Select a tree, log or patch of woodland to see species, age, health, limiting conditions, deadwood, soil and local water retention. **Find new growth** cycles through emerging trees.
- Use **Compare** to slide between the original valley and the current landscape. Version 15 stores inspection state, tree ages, decay and organic enrichment. Start new processes when an older save resumes, without replaying elapsed years.

## Beaver colonies and pond monitoring

### Phase 1 — Lodges and territory

- Scout the whole valley for protected pools with a deep approach, a shallow building shelf and accessible wood. Confirm that water persists before settling.
- Build a visible lodge in stages with salvaged limbs, woody supports and mud. Swim through a submerged entrance, rest at home, store autumn cuttings underwater and feed from the cache through winter.
- Concentrate activity around dawn and dusk. Retreat from a working excavator and resume interrupted deliveries when it leaves.

### Phase 2 — Water engineering

- Recheck leaks in player timber, use alternating brush angles and pack mud on the upstream side. Repair draining habitat before looking for expansion sites.
- Survey artificial ponds and restored tributaries in any direction. Maintain swimming depth with small secondary dams where they will help. Let local wood, safe water, workforce and territory govern work after settlement.
- Reuse fallen crowns before cutting live trees. Excavate short, shallow transport canals toward remote forage on gentle banks, leaving spoil beside the cut. Protect existing dams and avoid digging frozen ground.
- After prolonged abandonment let unsupported brush deteriorate gradually. Keep player earthworks and timber subject to the existing erosion and stability models.

### Phase 3 — Growing families

- After sustained good habitat, shelter and sufficient food, raise kits in spring. Let them follow adults, grow into helpers and eventually seek another viable territory.
- Give colonies separate homes, work areas and food stores. Let prolonged drought, loss of food or destruction of a lodge force relocation after time to repair.
- Keep all three phases slow. Use **Next beaver** to switch between family members. Preserve ongoing work, food, families and timers in version 13. Older saves start observing conditions when played again. Keep existing restoration weights and give no automatic points for moving in or having kits.

### Colony inspection in main

- Open **Beavers** to see each family member’s activity, lodge progress, entrance depth, winter stores, nearby wood, dam sites and signs of habitat stress.
- Use **View site** during scouting and **Find lodge** after settlement begins. Mark the entrance, follow individual beavers and switch between families. Restore the view with the save while leaving the simulation and scoring unchanged.

### Pond monitoring and summer drought

- Press **9** in Survey or from the machine. Select a connected pool and track volume, level history, net change, inflow, outflow including spill, seepage and evaporation while working elsewhere. Save the observation with the valley.
- Make the dry spell and drought visible beside the clock and in the forecast. Keep existing rain, heat and evaporation tuning.
- Compare a lined and an unlined pond through repeated storms, a dry summer and thaw. Check a draining lodge, an abandoned dam and a restored side creek. Treat changing shorelines and merged ponds as changing measurement areas.

## Living food chain in main

### Phase 1 — Water quality and aquatic life

- Track temperature, oxygen and clarity across the entire valley. Let shade, depth, current, ice, suspended sediment and seasonal heat influence conditions gradually.
- Grow aquatic plants, algae and insect larvae. Let adult mosquitoes and dragonflies emerge near established shallows. Give warm, stagnant water and shaded, flowing pools different outcomes.

### Phase 2 — Fish and amphibians

- Keep fish in the water between hunts. Allow movement up and down passable channels, including bypasses around dams, and movement into deep refuges during drought and winter.
- Allow spawning, juvenile growth and gradual losses when water quality declines. Keep newly dug, isolated ponds fishless until a route opens.
- Breed frogs in suitable seasonal pools. Follow eggs through tadpoles to adults, with predation and drying affecting survival. Listen for evening calls.

### Phase 3 — Predators and seasonal visitors

- Let mallards eat local insects and aquatic plants. Have eagles take real fish and herons stalk prey along shallow edges.
- Give wildlife time to settle, breed, retreat and return. Seasonal conditions, disturbance, food supply and ice influence visits. Let deer visit quiet drinking spots.

### Ecosystem inspection

- Press **0** or open **Ponds → Ecosystem**. Select a highlighted animal count to locate a sighting. Keep the water budget on **9** recording independently. Save populations, life stages, visitor activity and the selected habitat in version 14.
- Extend the pond monitor to show temperature, oxygen, water clarity, vegetation, insects, fish, frogs, migration access and habitat condition. Let players compare a connected pool and an isolated one, and explain what limits recovery.
- Preserve existing terrain, colony work, water histories and restoration scores. Start new ecological processes on loading an older save, without replaying missed years. Keep the pace slow and check persistence across seasons.

### Subsequent work, one feature at a time

1. Visual realism and performance in the five phases above.
2. Excavator physics, including sinking, track slip, weight transfer and mud recovery.
3. Long-term scoring for surviving drought, storms, winter and thaw.

## Recently merged into main

Winter wildlife, hydraulic thumbs and connected shallow groundwater are in main. Version 12 saves preserve those systems.

**Tree stability** — A tree with fully submerged, intact roots now takes about 12% longer to fall. Roots bridge 10% of gradual local scour, up to 3.5 cm. Fresh excavation keeps its full effect.

### 1. Winter wildlife, snow and frozen ground

- Freeze exposed ground gradually. Let snow insulate the soil, make frozen earth break into larger clods, and give the 330F more cutting power than the 308. During thaw, soften wet banks and reduce traction.
- Keep ducks near open water or let them leave. Let eagles choose clear fishing lanes. Have beavers cache food in autumn and concentrate on feeding and urgent repairs in winter.
- Let wind shift finite snow into sheltered hollows and behind obstacles. Let the 308 blade push snow. Melt each patch into its own catchment.
- Check a blizzard, a midwinter save and a spring thaw. Track the water in snow throughout.

### 2. Hydraulic thumb and timber handling

- Fit both machines with an opening, closing thumb. Grip logs, individual forks and rocks at the bucket, turn and place the load, and let heavy or off-centre loads slip.
- Combine timber, rocks, brush and clay to reinforce dams. Keep assisted timber placement available.
- Test release over a pile and in flowing water, machine switching and a save during a lift.

### 3. Connected groundwater

- Route infiltrated water slowly between neighbouring cells across the whole valley. Let material, roots, compaction and local head control exchange. Clay lining should favour surface storage. Permeable ground can recharge a downslope spring.
- Let new seeps emerge away from marked springs and let deep excavation intercept the water table. Show the water table and local gains and losses in survey.
- Compare unlined and lined ponds through storms and drought. Verify the combined water budget and protect old saves from sudden drainage.

Later refinements include sorting sediment by grain size, undercut bank failures, persistent track compaction, decaying timber, before-and-after valley views and seasonal performance reports.

## Dam stability and progressive failures

**In main** — Press **7** or choose **Dams** in survey view. Inspect a marked section, check the pressure on its crest, then use **Find most stressed section** to locate vulnerable places. Wear depends on sustained water pressure, overflow, bracing and materials. The first alert appears at 28% wear and the second at 60%. Loading an older valley starts the new wear history at zero.

**Design goals and checks**

- Move small amounts of water through permeable fill. Track local saturation and weakening. Sand and gravel should leak more than compacted clay.
- Let narrow, steep, saturated sections weaken first. An overflowing low point should gradually cut down and widen, carrying lost earth into the sediment system.
- Let an excavated side spillway divert high flows. Compare the same dam with and without a bypass. Give players time to widen a bank, repair a notch or compact a clay core.
- Account for pressure, support at both log ends, trapped branches and packed mud. Let sustained loads loosen individual pieces, expose new openings and attract beaver repairs.
- Show upstream and downstream levels, remaining height before overflow, estimated leakage, active scour, material condition and weak points in a dam inspection view.
- Test short floods, prolonged overflow, reinforced crests and repairs over several seasons. Check water and soil conservation, tilted side creeks, old saves and resuming mid-failure.

**Remaining refinements** — Test more dam shapes, especially wide terraces and adjoining ponds. The current model samples local sections across raised fill and individual handled logs. It estimates through-flow and gradual surface loss. Deeper aquifers, underground cavities and interlocking timber joints remain future work.

## 1. Erosion and sedimentation

**In main** — Fast currents, falling water, vegetation and exposed roots interact. Transport and deposition use a single fine sediment class. Survey shows recent erosion rates and cumulative bed changes. Future work includes grain sorting and more detailed bank collapse.

- Fast water gradually excavates soil beneath waterfalls.
- Water leaking around a dam slowly widens the opening.
- Mud settles at the bottom of calm ponds.
- Sediment accumulates behind dams, creating shallow wetlands.
- Exposed roots destabilize trees.
- Grass and established vegetation protect soil against erosion.

Water can erode the foot of a dam and leave a local breach. The game accelerates these processes. [Beaver Restoration Guidebook](https://www.fws.gov/sites/default/files/documents/The-Beaver-Restoration-Guidebook-v2.02_0.pdf#page=106)

## 2. More intelligent beavers

The three phases above extend the existing pair, dam repairs and seasonal food stores. The initial pair can still work on the original channel before settlement. Once housed, each family can choose work in its own territory. Transport canals and lodges use the existing terrain and water grid.

Real beavers also reinforce dams using differently oriented branches and concentrate mud on the upstream side. [Beaver construction research](https://your.kingcounty.gov/dnrp/library/2020/kcr3130/kcr3130.pdf#page=79)

## 3. Real groundwater simulation

**In main** — Pools lose water gradually through evaporation and infiltration. Each cell has a shallow moisture store. A wet lining slows further seepage. Compacted tracks shed more storm runoff, while exposed pools lose more to evaporation. Some deeper drainage near the two spring sites can replenish their reserves. The existing tributary gravel can still absorb a weak stream.

**Bank reserves in main** — Each restored bank can hold up to 18 m³ of that drainage and contribute up to 18 L/s to its spring during summer drought. Compare actual spring and outlet readings with **U**. Watch bank storage with **I**. Test a dry year before adjusting the limits.

**Next steps**

- The shallow layer moves recharge between neighbouring cells. Survey shows local table depth, lateral exchange and return flow. Test the delay between filling a hillside pond and seeing a seep emerge below.
- Add a second, deeper aquifer and compare the effect of long dry spells on both banks.
- Separate a bare logging clearing from the compacted paths through it. Let roots restore pore space over time, and account for water consumed by trees.
- Use the pond monitor to compare inflow, surface outflow, seepage, groundwater return and evaporation through repeated storms and droughts. A spillway contributes to surface outflow.
- Keep changes slow enough to work on another creek without returning to a suddenly empty pond. Compare an isolated, dry pit with a shaded pond and a spring-fed pool over an entire season.

| Ground condition | Proposed behavior |
|---|---|
| Dry logged hillside | Rain runs off quickly |
| Bare muddy soil | Some infiltration |
| Grass-covered ground | Slower runoff |
| Established forest | Improved infiltration and soil structure |
| Saturated hillside | Small springs appear naturally |
| Prolonged drought | Springs weaken and ponds shrink |

You could eventually create a new spring somewhere completely unexpected through successful restoration.

## 4. More realistic excavator physics

**Partly implemented** — Tracks react to slopes, moisture and ice. Bucket resistance depends on materials. The 308 blade pushes timber and grades soil. Timber mode assists with lifting. Both machines have an articulated hydraulic thumb. Press **8** to switch between manual gripping and assisted Timber mode.

- Individual continuous tracks with suspension and terrain contact.
- Sliding sideways on steep muddy slopes.
- Tracks sinking into soft ground.
- Machine rocking while lifting heavy loads.
- Reduced hydraulic speed under heavy loads.
- Ability to use the bucket to pull yourself out of mud.
- Improve contact between the individual thumb teeth and irregular loads. The first version uses a grip region and an estimated load limit.
- Different buckets for grading, trenching and excavation.

**Playtest** — Brace the ends of a trunk with placed rocks and compare its dam inspection readings before and after the lift.

## 5. Different underground materials

**In main** — Uneven native layers affect bucket and blade resistance, bank collapse, water storage, infiltration and scour. Sediment settles as silt. Tracks and the 308 grading blade pack deposited clay.

- **6** opens the clay survey. Check the depth to native clay and look for gaps in a placed lining.
- The bucket keeps its mixture during excavation, transport, placement and saves. **5** switches between piling and spreading. Purity, thickness and compaction determine the local seal.
- Wet pond beds now allow slow vertical seepage through the top 60 cm. Sand and gravel drain more freely than clay. The water table, pond depth and packing affect the rate.
- Water can still evaporate or escape through a gap. Fine sediment gradually seals a bed. Recutting or scouring it exposes the underlying material.
- Future work includes tracking individual sediment grain sizes in moving water and water movement across multiple aquifer depths.

| Material | Excavation | Water retention |
|---|---|---|
| Topsoil | Easy | Moderate |
| Sand | Easy, collapses | Poor |
| Gravel | Medium | Poor |
| Clay | Sticky, heavy | Excellent |
| Peat | Soft, unstable | High |
| Bedrock | Extremely difficult | Depends on fractures |

You might discover that your newly excavated pond keeps draining because you reached gravel. You would need to find clay elsewhere, transport it and line the pond.

## 6. Dynamic weather and seasons

**In main** — Weather recurs indefinitely. A saved random sequence controls the spacing, duration and intensity of each event. Older saves resume with their existing showers or receive a fresh shower if the old schedule has ended. The forecast opens with **U** or a click on the clock.


- Light rain lasting several minutes.
- Occasional intense thunderstorms.
- Extended dry periods.
- Morning fog above restored wetlands.
- Seasonal changes in foliage.
- Autumn leaf accumulation that helps seal dams.
- Snowmelt and spring flooding.
- Storm damage and fallen trees.
- Rare extreme floods testing everything you built.

**Longer summer in main.** At 1×, spring lasts 18 minutes, summer 24, autumn 18 and winter 20. Weather, sun angle, spawning and the forecast share a calendar. The extra four summer minutes extend the dry interval between rain events. Older saves retain their current season and forecast, then change calendars at the start of spring. The year, animal maturation and tree growth clocks keep their previous lengths.

The current seasonal cycle lasts 80 minutes at 1×. Reservoirs lose water slowly between storms. Snow loses a small amount to sublimation before the spring thaw. Spring brings blossoms, summer has brief showers around a sustained hot spell and autumn alternates rain with sunny periods. Each winter brings a blizzard. Snow builds up and insulates ice. Frost, water depth and current affect ice growth. Track loads can fracture the sheet, releasing floating pieces before the water refreezes. The forecast shows temperature, event totals, snow depth and ice cover. High flows can wash leaves out of log dams. Keep monitoring how much earth a rare flood removes from player-built spillways.

### Winter refinements in main

- Keep ducks on open water and give eagles clear fishing lanes. Let beavers use winter food caches and reduce construction under thick ice.
- Freeze exposed soil gradually, raising bucket resistance until thaw. Let snow insulate the ground.
- Redistribute a finite snowpack into windblown drifts and sheltered hollows. Melt each patch into its own catchment.

## 7. A living food chain

The three food chain phases connect wildlife to local food supplies. Forest succession adds nesting sites, fungi and timber decay.

Wildlife should depend on actual habitat quality.

- Mosquitoes and dragonflies around shallow wetlands.
- Frogs breeding in seasonal pools.
- Fish migrating upstream where possible.
- Ducks feeding on aquatic vegetation and insects.
- Herons hunting in shallow water.
- Eagles hunting fish.
- Deer visiting quiet watering areas.

Some species could disappear again if you disturb their habitat.

## 8. Long-term ecological succession

The woodland model above extends bank recovery and seedling survival. Approximate progression under favourable conditions follows.

| Time after restoration | Visible changes |
|---|---|
| First days | Wet soil, muddy pools |
| Weeks | Grass, moss, insects |
| Months | Flowers, reeds, frogs |
| 1 year | Shrubs and young willows |
| 3 years | Young woodland |
| 5–10 years | Established wetland forest |

You could park the excavator, accelerate ecological time and watch the valley transform.

## 9. Better restoration scoring

**Partly implemented** — Current scoring awards 35 points for water, 35 for plants and 30 for wildlife. High Valley also checks functioning dams and channels within the water score. Trial the delayed 70/20/10 split above within wetland credit first. The following full-year assessment spanning drought, storms, winter and spring snowmelt is a separate longer-term proposal.

| Measurement | Weight |
|---|---:|
| Water retained during drought | 25% |
| Groundwater recovery | 20% |
| Native vegetation recovery | 20% |
| Wildlife diversity | 15% |
| Stream connectivity | 10% |
| Erosion resistance | 10% |

A restored valley should remain healthy even after rainfall stops.

---

**My vision for the game** is that eventually you can turn off the excavator, sit beside the creek you restored, hear frogs and birds, watch beavers maintain your original dam, and realize the ecosystem can now sustain itself without your intervention.

That would be the real victory condition.
