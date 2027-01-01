# Blackpine Creek

A single-player, browser-based creek restoration simulator. This is a fictional forest clearing and a hand-built model inspired by the [330F listed by Zeppelin](https://zeppelin.sk/produkt/pasovy-bager-cat-326-pasove-bagre/pasovy-bager-cat-330f-pasove-bagre). Choose between the heavy CAT 330F and a compact CAT 308. Both machines use simplified dimensions and working ranges for play.

## Play

Open **Blackpine Creek - Wildlife.html** in a WebGL 2 browser. The standalone file includes the code, fonts, sound effects and textures, so it works offline. A mouse and keyboard give the most control. For touch, use the arrows to drive, drag to orbit, pinch to zoom and tap to scoop or place. Landscape orientation works best on small screens.

**Logged Valley** is the default difficulty. The clearing starts dry, with stumps, stripped logs and isolated stands. Click the difficulty name above Blackpine Creek or choose **Esc → New game** to switch to **High Valley** (Expert) or **Forest Creek** (Classic). Choosing a mode only takes effect when you start a new game. Save first to keep your current valley.

The expanded 104 × 104 m map has a working strip along the west bank. Drive with **W/S** and turn with **A/D**. Use **V** to survey, drag to pan, and press **O** for the whole creek. Press **V** to return to the machine. The survey meter shows the change in surface storage since startup, all incoming surface water and discharge at the downstream edge. Hover over the terrain to read elevation or water depth and speed.

### Creek supply

| Valley | New game | Earlier save | Peak summer drought reduction |
|---|---:|---:|---:|
| Forest Creek | 1.65 m³/s | 1.75 m³/s | 30% |
| Logged Valley | 1.05 m³/s | 1.15 m³/s | 35% |
| High Valley | 0.86 m³/s | 0.96 m³/s | 40% |

These are upstream rates before storms and drought. Very early Logged Valley saves from before the hillside springs keep 1.75 m³/s. Less flow means longer waits for large ponds to fill. In High Valley, try widening a shallow inlet by one bucket width if water backs up beside it.

### Recovering a dry stream

In Logged Valley and High Valley, press **I** or select **Springs** to track either of two optional headwaters. They sit about 43–44 m from the starting position, up the logged slopes west of the creek. The tracker shows distance, groundwater depth and the condition of each bank. Both levels can be completed without reopening a spring.

1. Drive along the west bank, then turn uphill through the logging cut. Look for dark, damp soil and the blue ring. Park off the winding gully, about 7–8 m downhill with the 330F or 4–5 m with the 308.
2. Dig through the damp patch until the first drops seep out. Press **3** to keep removing soil below water. Shape a basin about 5 m across with sloping sides, a shallow shelf and at least 15 m² below the water table. Check the pond width and moisture with **I**. A narrow pit admits little water.
3. When the amber rings appear, grade an outlet from the pond downhill toward the creek. Reposition along the bank for the lower cuts. Dump spoil at least 4 m off the stream bed. Check the contours for humps that could hold back the flow.
4. Watch how far the trickle travels. Dry gravel absorbs some water. Protect the banks as they recover and allow time for the pond to refill. The tracker reports delivery to the creek in litres per second after eight seconds of continuous flow. A blockage or drying bed can break the connection.
5. Press **I** to stop tracking or choose the other spring. With the 330F, press **B** for directions back to the starter dam.

A sustained pond can raise its own willow at 35% local bank cover and an alder at 62%, provided there is a suitable exposed rim. Under ideal conditions the rim takes about 21 simulated minutes to recover fully. These pioneer trees can appear before the main 50% restoration threshold. They help the spring retain moisture and sustain flow, but they do not count toward the three new trees in the restoration goals. Digging away their roots or flooding them can remove that benefit.

Press **I** to see how much water the banks have stored. A broad pond with established roots can retain some recharge that would have drained deeper. In summer drought the bank slowly feeds that water back into the exposed spring. A full pond or a sealed spring bed limits the release.

Press **U** to compare **Spring discharge** at the sources with **Connected outlets** near the creek. The outlet gauge includes passing runoff and water leaving the ponds. Water can take time to arrive, soak into gravel or stay behind a blockage. The two readings can include the same water, so do not add them together.

### Weather, seasons and drying ponds

Click the clock or press **U** to see air temperature, the next two events and their totals in millimetres, creek and spring flows, snow storage and ice cover. Snow totals show the water released on melting. The forecast gives time remaining at the selected speed. Opening the panel pauses the simulation. At 1×, spring lasts 18 minutes, summer 24, autumn 18 and winter 20. At the default 0.5× these times double. Older saves finish the current year with 20-minute seasons at 1×, then switch to the new calendar at the next spring thaw. The daylight clock makes two complete cycles in one seasonal year. **U** also shows how long until the next change of light.

- **Spring** starts with snowmelt after the first winter. New valleys get their first light rain after about 4–6 minutes at 1×.
- **Summer** has brief showers (0.9–1.6 mm), thunderstorms (3–5 mm) and rare heavy downpours (6–9 mm). Summer storms raise the creek according to their intensity, with a smaller upstream surge than in spring or autumn. A hot interval around mid-summer tests how well ponds hold water. Evaporation increases and stream inflow weakens. At 1× the two main bursts leave roughly 16–19 minutes without rain in the middle of summer. A brief shower may also pass at the start or end of the season. Loaded games keep the two fronts already in their forecast. After several dry minutes the clock shows **Dry spell**, then **Drought** at 80% intensity. Press **U** for the intensity and time until rain. The alert ends when rain starts. Soil and creek supply take longer to recover.
- **Autumn** alternates steady rain with brighter, longer breaks. Storms bring gusts and delayed surges that can flood low banks or knock down damaged trees.
- **Winter** brings a blizzard once per full winter, about 7–10 minutes in at 1×. Wind drives snow across the valley, visibility drops and snow builds up on the banks, trees and fallen wood. The tracks compress snow and fresh snowfall softens their marks. Check **U** for the forecast and snow depth.
- **Ice** grows fastest on shallow, sheltered ponds. Strong currents can keep the middle of the creek open. Snow insulates established ice. Press **V** and hover over the water to check thickness and cracking. The tracks can lose traction, crack the sheet and break through. The heavier 330F can break a sheet that holds the 308. A bucket or lowered blade can open a lane. Pieces bob and drift with the current. Still water can freeze over again.
- The weather pattern is inspired by [Slovak seasonal conditions](https://www.shmu.sk/sk/?page=1064). Timing and amounts are tuned for play. Rain falls across the whole map.
- New Logged Valley and High Valley starts have a slightly wider cut. Loggers leave 20 loose logs, with some near each headwater. Eleven young alders along the creek provide forage for beavers. Saved valleys keep their original trees, timber and any dams you built. Dry, undisturbed patches show cracks. Wind, tracks and bucket work lift dust on exposed soil. Surface wetness, snow and returning plants suppress it.
- Morning mist drifts across water, damp hollows and recovering banks. It thickens over restored ponds, fades with warmth and wind, and disappears in survey view. These effects read existing moisture and weather data. They do not consume additional water.
- Autumn leaves catch against submerged timber and reduce leakage until faster water clears them. Snow collects through winter, loses a little to sublimation and melts in spring. Broadleaf trees develop pale blossoms and golden catkins as snow retreats. Flowering peaks in mid-spring and fades before summer.
- Rain wets banks, seeps into the hillsides and collects in excavations. During a storm, saturated or compacted ground sheds more runoff. Soil can absorb incoming rain under shallow films. As standing water grows from 2 to 20 mm deep, more of the rain goes directly into the pool. Cuts deeper than 12 cm collect the full rainfall. Shade reduces evaporation. Pools with an inlet may refill faster than they lose water.
- Dry ground absorbs water into its pores. Once the ground is wet, a little water can still percolate through the top 60 cm beneath a pond. Deeper pools over sand or gravel lose more. A buried clay layer, a packed liner or a high water table slows the loss. This extra downward flow adds less than 1 mm of loss in 20 simulated minutes, even over gravel. Water draining near a hillside spring can recharge its reserve.
- Press **V** and hover over the ground or a pond. Soil moisture is the fraction of the shallow store that is full. The loss rate is evaporation plus seepage in millimetres per simulated hour, measured over the last soil update. It excludes incoming rain, currents, spring flow and losses to the special gravel beds.

### Following winter conditions

Use **V** over dry land to read ground frost and loose snow. Wind moves snow into hollows and the lee of obstacles. Drive forward with the 308 blade in **Grade** or **Push** to move loose snow into a windrow. That patch releases more meltwater in spring. A thick blanket insulates the ground, so a nearby bare patch can be harder to dig. Frozen soil reduces the bite of the 308 more than the 330F. During thaw, wet cuts slump more readily and tracks lose grip.

Ducks move to open pools or leave if there is nowhere to land. Eagles need open water for a fishing pass. In autumn a beaver carries cuttings to a nearby pool. Follow the colony to see the stored load count. In winter the pair slows down, feeds from its cache and concentrates on repairs.

During storms, wind drives rain across the valley. Look for splashes on the cab roof and rings on open water. After a shower, the surface sheen and canopy drips fade over about 85 seconds at 1×. Cool, still air favours mist. High and Cinematic add subtle heat shimmer above distant dry ground. Survey view suppresses nearby spray and shimmer for clear terrain readings.

### Monitoring one pond

Press **9** or select **Ponds** in survey view. Tap water. The pale outline shows the connected pool being measured. A click here places a gauge and the bucket stays still. **Find gauge** returns to the measuring point. Press **9** to close the panel and keep recording, even when working elsewhere. Selecting a different pool starts a fresh record.

- The gauge reports stored volume, area and water level relative to the valley datum. A negative level is possible. The chart keeps up to one game year of readings at 12-second intervals. The change in centimetres compares the latest level with the first point on the visible chart.
- Inflow and outflow measure water crossing the outline, including spillways. Seepage includes water soaking into the bed and leaking out through dam cores. Groundwater includes springs, returning seepage and arrivals through dam cores. Rain and snowmelt are measured together.
- Storage change also includes changes to the measured area and your bucket work. The gauge approximates a pond using connected water within 6.5 cm of the gauge elevation. A flowing reach may show just part of a stream. Joined pools may become one reading. A dry gauge resumes when that point refills.
- Try watching a lined pond through a hot summer, then compare the drawdown in a similar unlined cut. A shrinking outline is easiest to see from **Overview**.

### Inspecting the ecosystem

Press **0** or open **Ponds → Ecosystem** and tap a pool or creek. The outline follows the selected water. Press **9** for the separate water budget. Exploring different habitats leaves your gauge and level history in place.

- The upper readings average conditions inside the outline. Plant, algae and insect bars show relative abundance. Fish and amphibian numbers count the simulated animals and eggs in this water. Select a highlighted count to zoom in and select it again to cycle through sightings. Ice, vegetation or murky water can hide animals.
- **Both ways**, **To inlet** and **To outlet** show where a fish can travel from the pool. **Local reach** connects to some of the original creek but neither valley boundary. **Isolated** means there is no passable route to the creek. Watch for shallow riffles, ice, sharp drops, strong currents and timber dams. A bypass can restore passage. A pool without fish can be an excellent frog nursery.
- At **1×**, allow several minutes of stable water for insects and vegetation to develop. In a warm, calm pool the earliest frog arrivals are around 5½ minutes. Eggs need at least another 4⅓ minutes to hatch and the earliest new adults take about 16 minutes from laying. Cold slows development. Evening calls depend on the clock, temperature and nearby active frogs.
- Fish swim between connected cells, move upstream in staggered spring runs and seek deeper water in winter or heat. Spring spawning starts only after at least 7 minutes of play with the food chain and requires suitable food, temperature, oxygen and a mate. Juveniles mature in 27 minutes. The default 0.5× rate doubles these real-time waits.
- Ducks graze local plants and insects. Eagles and herons remove fish when they catch one. Watch for **Heron** and **Deer** beside the other wildlife cameras during visits. Quiet, unfrozen banks give them a chance to stay.
- Try keeping a sunny shallow pool and a shaded, flowing one through summer. Compare oxygen, algae, insects and visitors after several minutes. These are simplified gameplay estimates. Restoration scoring uses the same criteria as before.

### Following groundwater

Press **V** and hover over the bank. **Water table** measures depth below the local bed or height above it. **Below ground** shows the net lateral movement into or out of this cell. **Groundwater inflow** is the part that actually reaches the surface. Rates are in millimetres per simulated hour, sampled about every four simulated seconds.

Try two hillside ponds after rain. Compact clay over one pond and leave the other permeable. Inspect a downslope cut again after the weather clears. A new seep needs both stored water and enough pressure to reach the cut. A lining can protect the surface pond while reducing recharge below. The two tracked springs retain their dedicated catchments. Smaller seeps can form elsewhere without adding map markers.

### Trying the winter preview

Open [High Valley in winter](http://127.0.0.1:8173/?expert&compact&winter) in a new tab. Hold **W** to drive the 308 into the shallow frozen pool just ahead. The blizzard starts after 20 simulated seconds, about 40 seconds at the default 0.5×. Use **M** for sound. Remove `compact` from the address to test the 330F. The preview pool is only added to a fresh High Valley winter start. Loading a save restores its terrain and calendar.

The [University of Alaska Fairbanks ice road manual](https://aidc.uaf.edu/media/1580/ice-road-manual_final.pdf#page=28) informed the progression from initial cracks to breakthrough. The game approximates ice as a sheet on the water grid and tunes strength and growth for play. Never use the simulator to judge real ice safety.

### Finding clay and lining a pond

1. Press **6** to enter the clay survey. Orange shows native clay within about 1.1 m of the surface. Brighter orange means less material to strip. A shallow seam lies on the starting bank, upstream of the parked excavator. Hover in survey view to check the surface mixture and depth. Press **6** again to hide the overlay, or **V** to leave survey view.
2. Remove topsoil, sand and gravel separately. Dig into the exposed clay with either machine. The bucket reports the dominant material and shows clay purity on clay-rich loads. Hover over the load name for the breakdown. Cutting through a seam mixes the materials, which weakens a lining.
3. Haul the clay to your pond. Select **Spread** or press **5** with soil loaded. Click within reach to lay a thin layer inside the ring. A full pass is about 15 cm deep in the middle and tapers at the rim. Overlap the edges and cover the banks up to your intended waterline. Leave the eye of a spring open if you want it to keep feeding the pond. Select **Pile** for a mound.
4. Drive over the lining to pack it or skim it with the 308 blade in **Grade**. A low blade can remove material. Use **6** to inspect your work. Turquoise shows placed clay, brighter where the seal is stronger. Hover for clay thickness, packing and the local seal. Uncovered gravel can still leak.
5. The seal measures extra local resistance to seepage. A pond can still evaporate, overflow or drain through gaps. Settling silt also helps over time. Scouring, regrading or digging the lining away opens leaks again. Choose **Soil** to recut a submerged patch.

### Building dams

From the starting position in the 330F, press **B** for the dam guide. Click the mint ring to excavate the bank. Wait for the bucket to fill, then click the highlighted amber ring to place the soil. Repeat five times to run the ridge across the stream. **Space** performs the next indicated stroke while guidance is on. The game starts at **0.5×**. Press **1** to return to normal speed. Use **−** and **+** for 0.25× through 10×. Above 1× the environment speeds up while the controls stay at normal speed. Zoom out in survey view to see water spread into the upstream forest. To drain the pond, excavate the ridge and move the spoil away from the flow.

In Logged Valley the starter dam leaves most of the east bank dry. Press **V** to survey the ridges. Each contour marks a 25 cm change in elevation. Toggle **Contours** to see the ground without the lines. Look for low passes about five metres upstream of the dam. Cut east through the first ridge and use the spoil to close the spill channel at the dam’s eastern end. Drive across the crest and dig through the old logging track to connect the second hollow. Leave shallow margins and banks above the waterline.

| Input | Action |
| --- | --- |
| Click terrain or water | Swing, scoop, then click a destination to empty the bucket |
| 2 / 3 / 4 | Choose Auto, Soil or Water |
| 5 | Toggle Pile and Spread with soil loaded |
| 6 | Enter survey and toggle the clay overlay |
| 7 | Inspect stressed sections of earth and timber dams, or close inspection |
| 8 | Enter manual thumb mode or switch back to assisted timber |
| 9 | Monitor a pond or hide the gauge panel |
| 0 | Inspect an ecosystem or hide the habitat panel |
| Space in thumb mode | Close or open the jaws |
| W / S, A / D | Drive and turn the tracks |
| U | Open the weather forecast |
| Q / E | Swing the upper carriage |
| R / F | Raise or lower the boom |
| T / G | Extend or retract the stick |
| Y / H | Open or curl the bucket |
| Space | Assisted stroke at the teeth, or the next guide action |
| Drag, scroll | Orbit or look around, zoom |
| C / V | Cycle orbit, cab and survey views / toggle survey |
| O | Whole-creek overview or return to the machine in survey view |
| Shift + V | Inspect woodland and compare the original valley with today’s landscape |
| I | Inspect and track a hillside spring |
| N | Choose an excavator |
| Z | Cycle the CAT 308 front blade through Up, Grade and Push |
| B | Toggle the starter dam guide on the 330F |
| L | Switch between bucket work and timber |
| J / K | Rotate a lifted trunk |
| − / + or X / 1 | Slow down / speed up / normal speed |
| M | Toggle game sound |
| Shift + P | Toggle performance readings (hidden by default) |
| ? / Esc or P | Controls / pause menu with graphics, saves and difficulty selection |

### Choosing graphics quality

Open **Pause → Graphics**, pick a preset and choose **Resume**. You can switch while digging or carrying timber. The same choice applies to new and existing valleys in this browser. Graphics preferences use local browser storage and stay separate from the save files. If storage is blocked, the choice lasts until you reload.

The clock starts at 09:00. A full cycle takes **40 minutes at 1×**, 80 minutes at the default 0.5× or 10 minutes at 4×. The dial moves more slowly from 08:00 to 16:00 to give you more working light. A dashboard hour takes three minutes during that interval and one minute outside it at 1×. The water and weather simulations run at the selected speed throughout.

At 1× the average cycle gives you 25 minutes of full daylight, three minutes of dusk, nine minutes of darkness and three minutes of dawn. Summer brings earlier sunrises and later sunsets. Winter brings longer nights and a lower sun. Press **U** for the countdown to the next change. Both machines light the work area at dusk. **Daylight only** keeps the valley lit without changing the clock or animal behaviour.

On a calm morning, zoom out in orbit view to see wisps above wet ground and open water blend into wider patches along the creek. Survey mode clears the mist for inspection. Dawn and dusk favour visits from deer and herons, feeding mallards and active beaver colonies. A perched eagle roosts overnight unless disturbed. Listen for frogs around inhabited ponds on warm evenings.

The main view, shadows and water reflections each draw the forest sections they can see. All presets keep the canopy shape and wind. Distant trunks, stumps and gravel gradually lose small details between 20 and 34 metres on Performance, 30 and 48 metres on High, and 42 and 66 metres on Cinematic. Water, timber and wildlife keep simulating across the whole valley.

| Preset | 3D pixel budget | Active shadow map | Normal water reflection | Ground cover and weather |
|---|---|---|---|---|
| Performance | 1280 × 720 | 1024², every other frame | 320 × 192 every 6 frames | Simpler distant plants, half the rain and snow particles |
| High | 2.35 million pixels | 2048², every frame | 640 × 384 every 4 frames | Full nearby detail and weather, lighter overview |
| Cinematic | 2560 × 1440 | 3072², every frame | 960 × 576 every 2 frames | Full plant detail in overview and full weather |

Looking uphill can take the creek completely out of view. If the camera sees no water or ice, the renderer skips the water surface, mirror and underwater screen copy. The first frame back over the creek refreshes the reflection. Water can still rise, drain or freeze while you work elsewhere.

In quiet scenes, shadows can go up to twice as many frames between updates. Moving the excavator, felling a tree or a strong gust restores the active rate. A small, distant patch of water can also reuse its reflection for up to twice the normal interval when the camera is steady. Turning the camera or zooming manually refreshes visible water immediately.

The three presets share a single directional shadow map and a small contact map under logs, stones and trunks. Performance updates the 256² contact map up to four times per second, High uses 384² at seven updates and Cinematic uses 512² at ten. Tracks and bucket contacts follow each frame. Mist and blowing dust share one draw call, with wider spacing on Performance.

All three presets hide buried objects from reflections. Submerged stones, branches and stumps remain visible through clear water. Fine ripples soften reflected trees and timber. As you cross a dam, the reflection camera blends the surface heights of nearby ponds so the image shifts gradually. Each pond keeps its own water level. At the waterline, a narrow shadow and calmer reflections help show where logs, stones and reeds enter the water. Ripples, wakes and foam continue moving around them.

Look down into a **sunlit shallow pool** from the cab or orbit camera. Moving bands of light cross the bed and fade in shade, muddy water or ice. Deep water softens details and mutes warm colours. Try stirring the bed with the bucket, then watch the gravel reappear as the sediment settles.

**High** and **Cinematic** bend the view of submerged wood and stones with the ripples. Cinematic adds finer bands of light. **Performance** moves the bed textures and uses one light pattern to avoid copying the screen. Browsers that cannot copy depth use the same lightweight effect. Survey mode keeps the terrain and measurement overlays steady.

Watch a spillway from the downstream bank. Foam follows the current away from the drop, then thins in slower water. Moving timber, tracks and the bucket leave wakes. The colour of a muddy plume follows the sediment and disturbance in the water. Spray, foam and swirls rebuild when you load a save. Use **V** for measured water depth and speed.

For the clearest view of gusts, lower the camera beside a grassy bank in Forest Creek or a restored part of the valley as a storm approaches. Watch the treetops and grass lean in sequence and catch the light as each gust passes. Willows bend farther than conifers and snow weighs down the foliage. Look toward the low sun to see light through leaves. Bulrushes also lean downstream and straighten as the current slows or the water freezes. **Performance** keeps the main gusts and samples currents four times a second. **High** adds more variation and **Cinematic** adds fine flutter. These effects use the existing weather and water data and work with older saves.

When leaves block the excavator or an animal you are watching, they fade around the subject. **High** and **Cinematic** use the browser’s existing multisample anti-aliasing for a smoother transition. **Performance** uses a lighter fade with fine grain. All presets fall back to that version when multisampling is unavailable. Switch presets during play to compare the same view.

**Whitewater** follows the current over spillways and around rocks and timber. Watch where each drop meets the pool. Patches of foam drift across the join and droplets skip over the surface. Stronger falls lift a low mist. Reflections soften on steep drops and the water thins against the banks.

**Boulders** slow the approaching current and send more water around their sides. Look for foam against the upstream face and two small swirls around a calmer patch downstream. Raise the water to see it spill over the top. Large natural rocks use their shape on the half-metre water grid. Small gravel stays decorative. A rock lifted and set down with the thumb uses the same dam reinforcement rules as before. Use **V** to compare flow speeds either side of a boulder. The fine swirls are visual effects.

**Sunbeams** are easiest to see from low down, looking towards the sun through gaps in the trees on a misty morning or as clouds clear after rain. The effect fades in strong wind or overcast weather and switches off at night and in survey view. Performance skips the effect entirely. High and Cinematic reuse the sun’s shadow map and trace the light at up to 320 × 180 and 560 × 315 respectively on a 16∶9 screen. Cinematic takes more samples to soften the shafts. Switch **Sunbeams** off in **Pause → Graphics** to keep your other detail settings. Use **Shift + P** to compare frame times from the same viewpoint.

The pixel budgets are for a 16∶9 display. The game keeps the window’s aspect ratio and respects device limits. Camera changes can trigger an earlier reflection update. Shadows and weather particles are visual only. All presets use identical terrain, water flow, snowfall, plant growth, wildlife and excavation rules.

For an **Intel UHD laptop with a Core i7 and 12 GB of RAM**, start with **Performance** and **Automatic resolution** enabled. The design target is 30–40 FPS at 1×. Recognized Intel UHD and HD graphics start on Performance. Other or unidentified graphics start on High. A saved preference takes priority. The optional **Lens vignette** shades the edges of the scene without moving the camera or aim point.

### Checking performance

Press **Shift + P** to show or hide the readings. FPS and the 95th percentile frame time (p95) describe the last second of play. A lower p95 means fewer long frames. Water step and Forest sync show average CPU milliseconds per displayed frame, including frames with no water step. GPU drawing time is excluded from those two readings.

The percentage shows the 3D drawing scale relative to the selected preset’s cap. With automatic resolution enabled, Performance steps down below 33 FPS and recovers above 42 FPS. High and Cinematic use 48 and 56 FPS. Sustained slow rendering can reduce each dimension to 92%, 84% or 76%. A steady recovery brings detail back gradually. Controls, text, simulation grids and physics use their usual resolution and timing. For a fixed-resolution comparison, add `&fixed` to an existing query, for example `/?expert&compact&fixed&perf`. The `perf` option starts with the readings visible. The readings switch is temporary.

### Using the CAT 308 front blade

Select **Up**, **Grade** or **Push** under the bucket controls, or press **Z** to cycle through them. The 2.34 m blade follows the tracks when the cab swings. Drive forward with **W** to move soil. The selected button lights up when the blade is cutting. Stopping or backing up leaves the soil in place.

- **Up** raises the cutting edge for travel.
- **Grade** skims high spots and spreads loose soil into nearby dips. Approach a pond edge on the slope you want to keep. Make short, overlapping passes along the bank. Add a bucket of soil ahead of the blade if a hollow needs more fill.
- **Push** takes a shallow cut about 12 cm below track level. For a small dam, start a few metres back from a narrow stream. Push bank soil toward the channel, raise the blade when the ridge reaches your intended line, then reverse. Repeat beside the first pass to close any gaps. Watch the upstream water level in Survey.

To clear a bank, use **Grade** to push loose logs and sweep up fallen branches. Approach the middle of a log to move it straight ahead or catch an end to turn it. Even in **Up**, the steel can catch timber taller than the raised edge.

To uproot a stump, select **Push** and drive forward into the base. The tracks slow under load. Larger stumps resist longer, while wet or undercut roots give way sooner. The stump breaks free, leaving a hollow and pushing the loosened soil ahead. Lowering in place or backing away does not pry out a stump. Use the bucket for standing trees.

The blade can work while the bucket carries water or soil. Its lift cylinder compensates for bumps within its travel. A heavy push slows the tracks and the sides of a wet ridge can slump. A named save keeps the blade position, uprooted stumps and displaced branches. Changing machines starts the compact excavator with its blade raised.

### Inspecting and repairing a dam

Press **7** from the machine or choose **Dams** in survey view. Finish any bucket stroke and leave Timber or the starter guide first. Select a dot to inspect that part of the crest. Pan and zoom as usual. **Find most stressed section** centers the camera on the section with the highest combination of pressure, wear and overflow. While inspecting, tapping terrain selects a section and Space is disabled. Press **7** again to work in survey view or **V** to return to the machine.

- Green marks show low stress. Amber marks show elevated pressure or wear. Red marks indicate at least 60% wear. The game alerts you when the highest wear reaches 28% and 60%. Wear is local and can recede. It is not a countdown to the loss of an entire dam.
- Upstream and downstream readings are water elevations in metres relative to the valley datum. A negative elevation is possible. **To crest** measures the remaining rise before overtopping. **Over crest** shows how far upstream water stands above that point.
- Flow estimates apply to the selected section. Earth seepage moves water through fill and leaves suspended fines upstream. A timber marker estimates how much current passes through gaps and over the selected trunk. Local scour shows recent bed lowering. Inspect neighbouring sections to find a bypass.
- A thin ridge of sand or gravel saturates faster than a wide, compacted clay core. Widen the downstream shoulder with soil. Add and compact clay on the pond side. Grade a side outlet to divert overflow from a low point. Reinspect the crest to see the actual change in flow.
- Long periods of strong pressure can dislodge a woven bundle or turn the unbraced end of a trunk. Soil, brush and mud help hold it. Reposition timber or let an established beaver colony weave into a new opening.

Wear follows simulated time. At 1× even continuous maximum stress needs at least 25 minutes for the first earth wear warning, and about 54 minutes for the second. Moderate flows take longer and low pressure allows recovery. Existing surface erosion, moving water, floating logs and machine damage still operate independently. Digging through a dam can drain it immediately.

### Watching the creek reshape its banks

A narrow spillway concentrates the current. Watch for muddy water below a drop or beside a weak abutment. The jet scours a pool and wears away the sides of the opening. A widening leak can drain a wetland. Spread the overflow across a wider crest, reinforce the ends, and leave grass and living roots in place where possible. If the water exposes too much of a tree’s root plate, the tree can fall.

Press **V** and hover over the opening or the bed just downstream. **Flow speed** measures the current in m/s. **Net scour** shows how far the bed has dropped and **Net silt** shows how much it has risen, in centimetres since the last local earthwork.

**Erosion rate** (amber) and **Deposition rate** (green) show how fast the bed has recently fallen or risen, in millimetres per simulated minute. They update roughly every two simulation seconds at all locations. An old scour hole can have a zero rate or be filling with silt. Reshaping that spot resets the local readings. Loading a save preserves bed change and starts a fresh rate measurement.

**Esc** shows total volumes eroded and deposited throughout the valley. Soil can settle more than once, remain in the water, travel in the bucket or leave through the downstream boundary.

### Moving soil, water and timber

Stop the tracks, finish the current stroke, empty the bucket and release any timber. Press **N** or click the machine name to switch in place. The CAT 330F carries 2.0 m³ and accepts scoop targets about 3.3–9.5 m away. The CAT 308 carries 0.35 m³ and works about 2.1–6 m away. It turns faster, fits closer to a bank and has a shallower fording limit. Switching ends the guide and timber mode.

Click near the middle of the intended scoop. The assisted stroke opens the bucket beyond that point, enters teeth first, draws back toward the tracks and curls before lifting. The 330F stroke covers up to 2.86 m in soil or 3.68 m in water. The 308 covers about 1.82 m or 2.34 m respectively. Strokes shorten close to the tracks. Only material intercepted by the moving cutting edge enters the bucket. A stationary bucket stays at its current load. A thin layer, a low water level or an interrupted cut can leave a partial load.

**Auto** collects water where it is deeper than 12 cm. The starter dam guide uses soil. Choose **Soil** to cut the bed underwater, or **Water** to scoop even from a shallow pool. Click a bank to pour. Water leaves the source, carries suspended silt and spreads across the receiving terrain. Shallow scoops may only partly fill the bucket. Empty the bucket before switching materials.

For manual scooping, lower the teeth into the bank with F and use G or H while cutting. Lift with R, swing using Q or E and hold Y to release. Use T to extend if the tipped bucket remains too steep.

To push a loose log, lower the bucket beside it and tap **Q** or **E**. Push near the middle to slide the log sideways or near an end to pivot it. Both machines check the teeth, side plates and curved back during manual swings and automatic digging. Trunks transfer the push to their neighbours and support wood stacked above them. The contact model follows the main stem, so protruding branches can still pass through the steel or other branches.

Use **V** then **L** for an overhead view of reachable trees. Click an amber trunk or stump to uproot it. Once it settles, click a mint marker to hook it. Rotate with **J / K**, then click a destination to place it or press **Space** to release. The translucent preview shows how the trunk will sit over the terrain or a pile before it settles. Red means the target is out of reach. Trees lose support after excavation or sustained flooding. Wetland species tolerate longer floods.

### Using the hydraulic thumb

1. Empty the bucket and press **8**, or select **Thumb** beside **Timber**. The yellow thumb stays folded against the stick while you dig and opens for timber work. Assisted lifts close it automatically. Use **R/F** for the boom, **T/G** for the stick, **Y/H** to angle the bucket and **Q/E** to swing.
2. Position the open jaws around a loose log, fork or rock. A green ring marks a piece between the jaws. Click or press **Space** to close the thumb. If the thumb closes empty, open it and approach again.
3. Lift slowly and use **J/K** to turn the load. A heavy trunk held near one end can slip. Try a central grip or use the 330F. Lower the load and click again or press **Space** to release. A dropped fork can drift into a gap. Rocks placed near the ends of a log help brace it.
4. Press **8** to return to assisted placement or **L** to leave Timber mode. Release the load before changing machines.

The grip checks the space between the bucket and tines. The attachment uses a simplified weight and leverage estimate. Logs use the timber contact solver. Released forks resume floating or sliding, and stones settle onto the terrain. Individual teeth and rocks do not have full rigid-body contact.

### Building a log dam

1. Use **Grade** on the CAT 308 and drive forward with **W** to gather several trunks. A straight push through the middle keeps them together.
2. Choose a narrow, shallow reach. Lay a long log across the downstream side, with its ends braced against the banks. Loose wood in deep water can float away.
3. Tuck two shorter pieces against the upstream face, low enough to close the gap beneath the long log. Place a second long trunk on top. Watch for drift and reposition pieces that roll clear.
4. Find the small forked branches on the bank just upstream. With the CAT 308 in **Grade**, sweep them into the current. Use **Push** for a deeper pass if the blade skips over them. The current can carry forks into gaps between the logs. Pieces that miss can wash downstream. Open the restoration report to see how many have caught.
5. Water still seeps through openings and spills over a low crest. Lifting a supporting log can release trapped branches and drain the pool. In High Valley, a settled pile of at least two logs you moved can earn dam credit after holding a measurable pool for 15 simulated seconds.

Once beavers arrive, they check your log dams for leaks, including on flowing side streams. They give a leaking structure priority over starting a new dam. Follow **Beavers** to watch them gather limbs, wedge brush into openings and carry mud from the upstream bed. They check the gap again before delivery, so you can keep working alongside them. The report counts the bundles still in place.

The simulation uses flow through an opening as a cue for repairs. This approximates the response to running water described by [Baker and Hill in their chapter on beavers](https://www.aphis.usda.gov/sites/default/files/baker-and-hill-beaver-chapter.pdf). Each gap can support up to three bundles. A scouting pair can place fourteen bundles per adopted dam. After settlement, the available openings, wood and workforce determine the scale of repairs. Beavers still need a supply of wood, and a wide channel may need more logs from you.

### Saving and sound

Finish the current stroke and press **Esc → Save**. Type a name and choose **Save game** to create a separate snapshot, even if another valley has that name. To continue in the same slot, select **Overwrite** beside the exact save and confirm the name and date. **Current** marks the save you most recently loaded or wrote. Overwriting replaces that snapshot, so create a new save first if you want to keep both versions.

Choose **Esc → Load** and select a thumbnail to open a valley. Save first to keep changes to the current game. The trash icon asks for confirmation before removing a named save.

#### Where saves live

Running `npm start` in the `creek` directory starts a local server and creates a per-user SQLite database on first launch. New saves are marked **Disk**. Reopening the game in another browser or changing the port still uses the same database. Clearing browser data leaves disk saves intact. Anyone with access to this local server on the computer can open its saves.

Older **Browser** entries remain available in the original browser profile at the original address. In **Esc → Load**, choose **Copy to disk** to create a SQLite copy while keeping the original. Overwrite and delete affect only the selected entry. The standalone HTML file and static sites use browser storage exclusively. Clearing site data can remove those saves. There is no autosave or cloud sync.

The launcher prints the database location on startup. To back up all disk saves, stop the server and copy this file somewhere safe.

| Platform | Default file |
| --- | --- |
| macOS | `~/Library/Application Support/Blackpine Creek/saves.sqlite` |
| Windows | `%LOCALAPPDATA%\Blackpine Creek\saves.sqlite` |
| Linux | `$XDG_DATA_HOME/blackpine-creek/saves.sqlite` or `~/.local/share/blackpine-creek/saves.sqlite` |

You can select a different file with `npm start -- --database "/absolute/path/to/saves.sqlite"`. Keep it outside the repository. A fresh clone uses the existing per-user database on that computer.

#### Save compatibility

Version 17 keeps the time of day aligned with the faster light cycle. Earlier saves resume at the same hour and minute, even in a winter preview. Saving and loading again retains the new timing. The seasonal calendar, forecast and elapsed simulation time are preserved.

Version 16 stores the original creek setting, drought response and bank reserves. Loading and resaving an older valley keeps its inlet and its original flood reference. The stronger summer response eases in over at least 90 simulated seconds at peak drought. Banks begin without extra water and accumulate reserves as you play.

Version 15 stores forest growth, tree stress, nests, timber decay, soil enrichment and the forest inspection view. Older valleys keep their established trees, partial growth and timber positions. Trees without a recorded birth date show **Pre-existing**. The forest clock starts when you resume and advances only during play. To keep a snapshot for an older version, save under a new name.

Version 14 adds the food web, population ages, spawning and visitor timers, plus the selected habitat. Earlier versions start with a small resident population in suitable stretches of the original creek. Newly flooded ground begins with no established aquatic plants or insects. The upgrade never simulates past seasons. You can save the upgraded valley under a new name to retain the old snapshot.

Version 13 stores colony projects, family relationships, ages, lodge construction, abandoned structures and the pond gauge with its level history. Earlier saves keep their existing workers, projects, stores, terrain and weather. Habitat surveys begin on resuming play. No births or construction are applied for time before the upgrade or while the game is closed.

Version 12 adds local snow distribution, soil frost and thaw, beaver food stores, thumb loads, placed rocks and mobile groundwater. Older saves distribute their existing snow evenly and start with no extra frost, food or groundwater reserves. Recharge begins as you play. No old excavation or flooding is replayed. Saved trees retain their current stress. Version 15 extends flood stress across seasons for intact trees. Excavation can still undermine a tree immediately.

Version 11 saves preserve local saturation, wear, timber movement history, repair cooldowns and the selected dam inspection point. Versions without those records start with zero wear. The first survey uses the saved terrain, logs and water levels. Existing soil records keep their composition. Loading does not apply damage for earlier seasons or time spent away.

Version 10 saves keep ice thickness, cracks, drifting pieces and compressed snow. Older saves with ice use the stored cover and water depth to estimate an initial thickness. The simulation keeps existing terrain, water and weather timing. A pending midwinter snowfall becomes a blizzard. A snowfall already underway finishes as scheduled.

Version 9 saves store the excavator's soil mixture, placement mode, deposited layers and compaction. Older saves keep their existing heights, water, weather and load volume. The game regenerates native layers underneath the saved terrain, preserves recorded sediment and treats unidentified above-grade fill and old soil loads as topsoil. It cannot infer the original composition of backfilled cuts. Save in a separate slot if you plan to switch back to an older branch.

Version 8 saves store the weather schedule, random generator position, snowpack, soil moisture, leaf mats and storm state. Earlier saves keep pending showers and their current terrain and water. If the old schedule has ended, expect a shower in 60–120 seconds at 1×, or snow in winter. Existing forecasts keep the event types and timing. Older summer storms use the new rainfall limits for their remaining duration. Water already on the ground stays in place on load. New events use the seasonal windows. Saves without ice start with open water that freezes gradually in the cold. The season follows elapsed simulation time. Loading does not apply past storms, drying or snow accumulation. Save again to store the upgraded state. Use a new name to keep the previous slot intact.

Version 7 snapshots preserve suspended sediment in the creek and bucket, local changes to the bed and cumulative erosion totals. Older saves start with zero sediment and keep their saved terrain. The new flow rules apply when play resumes.

Snapshots also include difficulty, the selected excavator, rain and aquifer state, spring tracking, pioneer trees, bank recovery, terrain, water, bucket contents, wildlife, tree positions, tracks, camera settings, the dam guide and simulation speed. The game rechecks working dams and channels from the loaded terrain and flow. Earlier 90 m maps retain their excavations in the centre of the expanded terrain. Logged Valley saves from before version 5 use their original flow and terrain without the spring projects. Legacy quicksaves appear as **Previous quicksave** or **Original valley** and keep their original data. Their restoration scores are recalculated under the current rules.

#### Sound

Press **M** to enable audio. Engine pitch and load follow the controls. Hydraulics, travel, soil, splashes and wildlife have separate sounds. Nearby current and height changes drive the stream and rapids mix. Rain taps follow the showers. The cab filters exterior sounds. Pause and hidden tabs mute the game.

## Level progression

Select the chart beside the level name or press **Esc** for the three meters and live goals. Each category has a maximum contribution. All the targets for your difficulty must hold together. You can continue playing after completion.

| Category | Maximum | Targets for full credit |
| --- | --- | --- |
| Wetland | 35 points | 700 m² of newly flooded land with over 5.5 cm of water, or 900 m² and six working structures in High Valley |
| Plants | 35 points | 120 established bank flowers and 120 reeds (10 points each), plus 3 mature new trees still standing (10 points) and established gentle banks (5 points). In Forest Creek the trees earn all 15 remaining points. |
| Wildlife | 30 points | 4 mallards settled on the water and 40 branch deliveries to beaver dams with brush still in place (15 points each) |

The game scores the entire valley together. You can concentrate on one bank or connect several ponds. In Forest Creek and Logged Valley, new wetland earns all 35 water points. In High Valley, area earns up to 17 points. Six working structures earn up to 18 more.

**High Valley** requires at least two separate dams and one channel. Choose any combination of dams and channels for the remaining three. A dam has to back up water behind your soil or timber. You can use the main creek or an already flowing side stream. For a channel, open an inlet from a pool through a bank into new shallows, or bring a hillside spring to the creek. Each structure must work for 15 simulated seconds to earn credit. Closely spaced cuts may register as one structure. A breach or dry inlet can cost points. Check the chart for pending work.

In both logged levels, plant and wildlife points scale with the fraction of the wetland area target reached. For the last five plant points, keep 90 m² of gently sloping shore in Logged Valley or 120 m² in High Valley. Use **Grade** just above the waterline and give the soil time to recover. Any bank can contribute. Ground cover starts counting toward that target at 40% local recovery and earns full area at 80%. Check the Plants line in the restoration report.

Recovering banks contribute up to four early plant points, tapering away as the other plant goals fill. When water recedes, plants die, trees fall or ducks fly off, progress can drop. The eagle does not earn points.

Each logged landscape tracks growth separately on each half-metre patch. Water on newly flooded land moistens nearby low banks up to 3 m away. Earthmoving clears the affected patch, deep flooding drowns growth and drained soil gradually loses cover. A patch with sustained moisture takes at least six simulated minutes to recover fully, or thirteen on the stripped tributaries. The shoreline recovery reading reflects both the area of viable habitat and the maturity of its cover.

In both logged levels the first mallard pair needs 35 m² and 12% shoreline recovery. Beavers follow the mallards. Logged Valley needs 75 m² for 85 simulated seconds. High Valley needs 270 m², two working dams and one working channel for 85 simulated seconds. The eagle can return after beavers arrive and shoreline recovery reaches 35%. Further mallard pairs can join at 45% and 75% recovery. Flowers and reeds need 105 simulated seconds at 90 m² and local growth on their patch. In Logged Valley they wait for beavers to arrive. In High Valley a first pond can grow plants independently. Seeds disperse every three simulated seconds, and clusters of the same kind need at least 82 cm between them. Each cluster takes another 78 seconds or more to establish. The clearing stays mostly open as it recovers. About 45% of potential new shrub sites can grow, and they need exposed ground and at least 48% local recovery. Falling below the area thresholds before establishment runs the corresponding timers back down.

**Forest Creek** retains the original timing. Mallards arrive at 15 m². Five accumulated simulated seconds at or above 45 m² bring a pair of beavers. After 32 accumulated seconds at or above 90 m², flowers and reeds begin growing. They count once established and healthy.

### Forest succession and inspection

Press **Shift + V** or choose **Forest** in survey view. Select a trunk, fallen log or patch of ground. **Find new growth** cycles through seedlings and young stands. The inspector counts trees and deadwood within 6 m. Water readings average the ground within 3 m. **Compare** shows the original valley and your current landscape. Drag the divider to compare the same spot or click the map to inspect it. Water area includes the original stream and all pools deeper than 5.5 cm. The restoration meter counts new wetland only.

- **Banks.** Floodplain willow and alder seeds require 50% restoration, 60 m² of wetland and exposed damp soil. In favourable weather a seed needs 144 seconds to sprout on logged terrain or 48 in Forest Creek. A rising pool interrupts germination. These pioneers share seven living sites across both banks, with attempts every four to seven simulated minutes. New sites are at least 7 m apart on logged terrain and 5 m apart in Forest Creek. Older stands keep their trees and any seeds already germinating. If you have seven or more, new seeding waits for a vacancy. A sapling needs at least 47 minutes of favourable growth to establish. The special hillside spring pioneers can still appear earlier.
- **Woodland.** Once the restoration and area thresholds are met, nearby trees can seed open patches on either bank and farther up the slopes. Pine favours drier high ground, willow favours wet banks and alder tolerates more shade. Compacted tracks, steep cuts, shade and flooding can prevent new growth. The simulation allows up to 100 additional growing sites. A year takes 80 minutes at 1×. Look for young woodland around year three and taller stands over five to ten favourable years.
- **Deadwood.** A prolonged flood can kill a pine while a nearby willow survives. Standing dead trunks may host nests before falling. Damp fallen wood develops fungi, loses branches and enriches the soil beneath it. Deep immersion and winter cold slow decay. Logs keep a solid core. Brush packed against a log slows its deterioration. Water pressure and poor support can still dislodge timber.
- **Water.** Roots help exposed soil absorb rain and resist scour. Shade cools water and slows evaporation. In summer, roots use accessible groundwater. Woodland near a spring helps its existing reserves last longer between storms.

### Watching wildlife

Select **Eagle**, **Ducks** or **Beavers** below the objective as each species arrives. Drag to orbit and scroll to zoom. Click the activity label or press **Esc** to return.

- Mallard pairs seek shallow, sheltered feeding sites. They dabble, tip up, watch for danger and fly to safer water. The feeding and group behavior draw on the [Cornell Lab's mallard footage](https://academy.allaboutbirds.org/a-couple-of-mallards-dabble-and-feed-on-aquatic-vegetation/).
- A white-tailed eagle watches from real shoreline trees, makes low fishing passes and may retreat if its perch falls or the machine comes close. See [RSPB](https://www.rspb.org.uk/birds-and-wildlife/white-tailed-eagle/) and the [Leibniz Institute for Zoo and Wildlife Research](https://www.izw-berlin.de/de/pressemitteilung/white-tailed-eagles-no-competitors-for-fishermen.html).
- Beavers survey the current and look for branches on nearby fallen trees before starting a fresh cut. Both workers share a supply of 4 to 24 loads per tree, depending on its size. The crown thins as they work, and the stripped trunk stays in the valley. They may leave wood behind if it drifts out of reach or work moves to another site. The follow view counts loads taken from the current source, and the pause screen separates beaver cuts from flood losses. Beavers add brush and mud to low spots. They can widen, raise or repair their dams and start up to four independent dams before settlement. They also browse and rest. For real beaver behavior, see the [Missouri Department of Conservation](https://mdc.mo.gov/blogs/discover-nature-notes/leave-it-beaver) and [Beaver Trust](https://beavertrust.org/beaver-basics/beaver-impacts/).

### Watching a colony grow

Select **Beavers** to open **Colony inspection**. The simulation keeps running. Choose an adult, helper or kit to follow it. **Next beaver** cycles through everyone, and **Next family** appears when a second family forms.

- **View site** shows a bank the scouts are testing. The percentage tracks their checks. **Find lodge** becomes available when the family commits to a site. The counter then shows timber deliveries out of twelve. The distance and compass direction are relative to the excavator.
- The blue marker shows where the family approaches the lodge. Drag to orbit and scroll to zoom. **Follow beaver** returns to the selected animal. If the family leaves the site, the camera follows the animal automatically.
- **Habitat** explains problems such as an entrance shallower than 24 cm, a flooded or disturbed shelf, a strong current or a shortage of wood. **Nearby wood** estimates cuttings within 17 m at the last survey. **Winter stores** counts actual deliveries to the cache. **Dam sites** includes log barriers the family has patched.
- Close the panel with **×** for an unobstructed view. **Colony** opens it again. Press **Esc** to return to the machine. Saving while watching keeps your camera and panel settings. Older saves without a lodge start with scouting once the beavers arrive.

These times are in active play at 1×.

1. **Settlement**. The first pair looks for a quiet pond, at least 32 cm of water near a building shelf and nearby food and wood. A scout must repeatedly confirm the site for about two minutes. Twelve timber deliveries and four mud transfers form a lodge over several more minutes. A moving machine can interrupt work. Watch for visits to the entrance and the submerged winter cache.
2. **Engineering**. Look for low secondary dams on shallow flowing outlets and short canals toward forage on gentle banks. These cuts and their spoil change real ground. Existing log dams can attract repairs. A family has roughly 12 minutes to recover from serious habitat loss before seeking a new home. Abandoned brush begins to loosen after another 15 minutes, then loses up to one bundle every 4½ minutes. Structural timber weakens over years.
3. **Families**. A completed lodge needs 20 minutes of good shelter and supplies before a spring birth. Kits follow adults and begin helping after 40 minutes. Once two offspring have each reached a full year they can move together to a suitable site at least 24 m away. A game year lasts 80 minutes. Keep a second pond healthy for several years to see this happen.

A family needs enough food to grow. The simulation also limits the valley to ten beavers for performance. Lodges and kits give no automatic restoration points. The existing habitat and dam delivery goals still apply.

## Model limits

The simulation uses metres and seconds. Water flows between cells on a 209 by 209 grid with 0.5 m spacing and an open downstream boundary. The upstream rates are listed under [Creek supply](#creek-supply). Impoundments consume the available inflow as storage increases. Larger basins fill more slowly, and downstream discharge recovers as the crest starts spilling. Each spring is a local head-dependent seep fed by regional groundwater and rainfall. Light showers deliver 2.7–4.2 mm in spring and 2–3.6 mm in autumn. In those seasons thunderstorms bring 8–15 mm and rare heavy storms bring 24–38 mm. Summer has the lower amounts described above. Snow storage is a valley-wide water equivalent. These are accelerated gameplay settings. Spring flow enters only at the exposed pond. The flow meter counts that input once, even when it later crosses the stream gauge. Soil is transferred by volume. Steep cuts slump locally and moisture changes traction and rutting.

The shallow soil store varies from 3 mm in bedrock to 34 mm in peat. Topsoil holds 14 mm. This store drains gradually and can contribute to nearby spring reserves. Water entering the shallow aquifer can travel to adjacent cells, return to the surface or drain out of the model slowly. The two perched springs, the gravel beds in their channels, traffic compaction and vegetation influence water retention. Each half-metre cell tracks vertical material contacts and up to ten separate deposits. Further deposits combine the oldest two by volume. Excavation, grading and bank collapse move mixtures. Suspended erosion products become fine silt. Compaction changes resistance without shrinking the grid. A single connected mobile layer sits above a terrain-derived datum. The two original springs retain local reserves and regional supply. This simplified model does not resolve fractures, deep aquifers or underground tunnels.

The sediment model moves one class of fine soil with the same currents as the water. A small background supply enters upstream. Fast water and drops can detach more soil, especially from bare cuts. Each local change in bed height adds or removes the corresponding volume in suspension. Fines settle in slow water, gradually raising pond beds. A renewed current can lift them again. The model approximates erosion resistance from the original flow, vegetation and depth of scour. Rates are tuned for gameplay. Brief clouds around the tracks and bucket are visual effects.

The dam simulation searches local ridges of deposited material along four axes. It samples up to 3.5 m along a grid axis on either side, or roughly 5 m diagonally. Very broad embankments, dry banks or a vanished difference in water level can leave no active marker. Saturation is a local response to exposure. Seepage transfers water between opposite sides of a loaded ridge. Internal erosion lowers the surface and adds sediment at the outlet. Subsurface cavities and individual timber joints are outside this model.

The excavator uses kinematic linkages and an assisted inverse-kinematics path. The dirt particles are visual. The tracked chassis samples ground height, slope and wetness. Its centre can travel up to 36 m east or west and 45 m north or south of the map centre. Assisted targets must stay at least 2 m inside the map edge. Contact, machinery, forest ecology, dam stability and time are simplified for play. Wildlife uses habitat thresholds and individual behavior rules. Tree stress, growth and construction are accelerated. Trunks use rigid segments. Loose forks slide, drift and lodge as individual pieces. The smaller twigs still attached to a crown share the trunk’s motion. Fish are individual agents. Plant and insect abundance, oxygen and temperature are local estimates. The food web is bounded for performance, with up to 96 fish and 16 frog colonies. Bucket volume is tracked as a single material, with a visual surface and particles. This model cannot predict safe or effective real-world water retention projects.

## Development

From this directory use Node 20+, npm and Python 3.8+ with the standard sqlite3 module. The local server and its integration test need loopback networking. If your Python command is `python`, you can run `python server.py` directly.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the local game](http://127.0.0.1:8173/) or [start High Valley with the CAT 308](http://127.0.0.1:8173/?expert&compact). The build writes the offline file to the sibling output/game directory.

The renderer and dynamic terrain are in world.js. waterSurface.js shades moving water and waterMotion.js carries foam and wakes. hydro.js advances water, soil and ruts. erosion.js moves and deposits sediment. damStability.js and timberStress.js track loaded sections, and damSurvey.js displays them. bankCover.js estimates protection from vegetation. tributaries.js handles springs and rainfall. weather.js schedules the seasons and storms, soilWater.js tracks local moisture and losses, groundwater.js routes recharge, winterGround.js handles snow and frost, thumb.js handles manual gripping, forecast.js prepares the weather report and atmosphere.js draws snow, mist and leaves. headwaters.js and survey.js guide exploration. projects.js measures working dams and side channels. fleet.js switches excavators and machine.js builds the 3D assembly. operator.js handles tracks, hydraulic control and digging. blade.js moves soil along the compact blade’s cutting edge. timber.js and logContact.js handle trunk motion and collisions. brush.js handles loose branches, and logDams.js measures openings for beaver repairs. forest.js and ecology.js populate and restore the valley. woodland.js tracks succession and decay, grove.js renders new stands, and forestPanel.js handles inspection and comparison. recovery.js models local bank moisture and growth. dust.js draws windblown soil from tracks and impacts. beavers.js and territories.js drive beaver behavior. colonyPanel.js displays family and shelter conditions. eagle.js and mallards.js drive birds. pond.js samples pond budgets and pondSurvey.js displays the gauge. sound.js mixes the audio. restoration.js calculates the live score and saves.js manages named snapshots. game.js and hud.js handle the player interface.

## Assets

The embedded sound effects are original Sound generations, edited into short effects and crossfaded loops for Web Audio.

[Three.js](https://threejs.org/) uses the MIT license. Inter and Barlow Condensed use the SIL Open Font License. Notices are embedded in the offline file. Terrain textures by Poly Haven are [CC0](https://polyhaven.com/license) — [Brown Mud 02](https://polyhaven.com/a/brown_mud_02), [Forest Ground 04](https://polyhaven.com/a/forest_ground_04), [Grass Path 2](https://polyhaven.com/a/grass_path_2), and [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02). The game is an independent simulation with no manufacturer endorsement.
