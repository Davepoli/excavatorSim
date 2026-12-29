# Blackpine Creek

A single-player, browser-based creek restoration simulator. This is a fictional forest clearing and a hand-built model inspired by the [330F listed by Zeppelin](https://zeppelin.sk/produkt/pasovy-bager-cat-326-pasove-bagre/pasovy-bager-cat-330f-pasove-bagre). The playable machine uses a 2 m³ bucket and roughly 10 m of reach.

## Play

Open **Blackpine Creek - Wildlife.html** in a WebGL 2 browser. The standalone file includes the code, fonts, sound effects and textures, so it works offline. A mouse and keyboard give the most control. For touch, use the arrows to drive, drag to orbit, pinch to zoom and tap to scoop or place. Landscape orientation works best on small screens.

**Logged Valley** is the default difficulty. The clearing starts dry, with stumps, stripped logs and isolated stands. Click the difficulty name above Blackpine Creek or choose **Esc → New game** to switch to **Forest Creek** (Classic). Choosing a mode only takes effect when you start a new game. Save first to keep your current valley.

From the starting position, press **B** for the dam guide. Click the mint ring to excavate the bank. Wait for the bucket to fill, then click the highlighted amber ring to place the soil. Repeat five times to run the ridge across the stream. **Space** performs the next indicated stroke while guidance is on. The game starts at **0.5×**. Press **1** to return to normal speed. Use **−** and **+** for 0.25× through 10×. Above 1× the environment speeds up while the controls stay at normal speed. Zoom out in survey view to see water spread into the upstream forest. To drain the pond, excavate the ridge and move the spoil away from the flow.

In Logged Valley the starter dam leaves most of the east bank dry. Press **V** to survey the ridges. Each contour marks a 25 cm change in elevation. Toggle **Contours** to see the ground without the lines. Look for low passes about five metres upstream of the dam. Cut east through the first ridge and use the spoil to close the spill channel at the dam’s eastern end. Drive across the crest and dig through the old logging track to connect the second hollow. Leave shallow margins and banks above the waterline.

| Input | Action |
| --- | --- |
| Click terrain or water | Swing, scoop, then click a destination to empty the bucket |
| 2 / 3 / 4 | Choose Auto, Soil or Water |
| W / S, A / D | Drive and turn the tracks |
| Q / E | Swing the upper carriage |
| R / F | Raise or lower the boom |
| T / G | Extend or retract the stick |
| Y / H | Open or curl the bucket |
| Space | Assisted stroke at the teeth, or the next guide action |
| Drag, scroll | Orbit or look around, zoom |
| C / V | Cycle orbit, cab and survey views / toggle survey |
| B | Toggle the starter dam guide |
| L | Switch between bucket work and timber |
| J / K | Rotate a lifted trunk |
| − / + or X / 1 | Slow down / speed up / normal speed |
| M | Toggle game sound |
| ? / Esc | Controls / pause menu with save, load and difficulty selection |

### Moving soil, water and timber

Click near the middle of the intended scoop. The assisted stroke opens the bucket beyond that point, enters teeth first, draws back toward the tracks and curls before lifting. The normal stroke covers up to 2.86 m in soil or 3.68 m in water. Strokes shorten close to the tracks. Only material intercepted by the moving 1.38 m cutting edge enters the bucket. A stationary bucket stays at its current load. A thin layer, a low water level or an interrupted cut can leave a partial load.

**Auto** collects water where it is deeper than 12 cm. The starter dam guide uses soil. Choose **Soil** to cut the bed underwater, or **Water** to scoop even from a shallow pool. Click a bank to pour. Water leaves the source, carries suspended silt and spreads across the receiving terrain. Shallow scoops may only partly fill the bucket. Empty the bucket before switching materials.

For manual scooping, lower the teeth into the bank with F and use G or H while cutting. Lift with R, swing using Q or E and hold Y to release. Use T to extend if the tipped bucket remains too steep. The arm and bucket can also push timber. Use **V** then **L** for an overhead view of reachable trees. Click an amber trunk or stump to uproot it. Once it settles, click a mint marker to hook it. Rotate with **J / K**, then click a destination to place it or press **Space** to release. Trees lose support after excavation or sustained flooding. Wetland species tolerate longer floods. Logs drift in deep water and restrict flow where they lodge against the bed.

### Saving and sound

Finish the current stroke and press **Esc → Save**, type a name, then choose **Save game**. Each save is a new snapshot, even if the name is reused. Choose **Esc → Load** and select a thumbnail to open that valley. The list shows names, dates, restoration progress, wetland area and in-game times. Save first to keep changes to the current valley. The trash icon asks for confirmation before removing a named save.

Snapshots include difficulty, bank recovery, terrain, water, bucket contents, wildlife, tree positions, tracks, camera settings, the dam guide and simulation speed. Older saves open in Forest Creek. Legacy quicksaves appear as **Previous quicksave** or **Original valley** and keep their original data. Their restoration scores are recalculated under the current rules. Saves use browser storage on this device. Stay in the same browser and at the same address. The local server and standalone file have separate storage. Clearing site data removes local saves.

Press **M** to enable audio. Engine pitch and load follow the controls. Hydraulics, travel, soil, splashes and wildlife have separate sounds. Nearby current and height changes drive the stream and rapids mix. The cab filters exterior sounds. Pause and hidden tabs mute the game.

## Level progression

Select the chart beside the level name or press **Esc** for the three meters and live goals. Each category has a maximum contribution. The level is complete when all six conditions are met together. You can continue playing after completion.

| Category | Maximum | Targets for full credit |
| --- | --- | --- |
| Wetland | 35 points | 700 m² of land that was initially dry and now holds over 5.5 cm of water |
| Plants | 35 points | 120 established bank flowers and 120 reeds (10 points each), plus 3 mature new trees still standing (15 points) |
| Wildlife | 30 points | 4 mallards settled on the water and 40 branch deliveries to beaver dams with brush still in place (15 points each) |

Partial progress counts proportionally. For example, flooding 500 m² earns 25 points. When water recedes, plants die, trees fall or ducks fly off, progress can drop. The eagle does not earn points.

**Logged Valley** tracks growth separately on each half-metre patch. Water on newly flooded land moistens nearby low banks up to 3 m away. Earthmoving clears the affected patch, deep flooding drowns growth and drained soil gradually loses cover. A patch with sustained moisture takes at least six simulated minutes to recover fully. The shoreline recovery reading reflects both the area of viable habitat and the maturity of its cover.

The first mallard pair needs 35 m² and 12% shoreline recovery. After their arrival, beavers can start work once the valley has held 75 m² of new wetland for 85 simulated seconds. The eagle can return after beavers arrive and shoreline recovery reaches 35%. Further mallard pairs can join at 45% and 75% recovery. Flowers and reeds need 105 simulated seconds at 90 m² and local growth on their patch. Each cluster takes another 78 seconds or more to establish. Falling below the area thresholds before establishment runs the corresponding timers back down.

**Forest Creek** retains the original timing. Mallards arrive at 15 m². Five accumulated simulated seconds at or above 45 m² bring a pair of beavers. After 32 accumulated seconds at or above 90 m², flowers and reeds begin growing. They count once established and healthy.

In both settings, alder and willow seeds require **50% overall restoration**, at least 60 m² of wetland and exposed damp shore. Losing those conditions interrupts germination. In Logged Valley, seeds also need recovering soil and 36 continuous simulated seconds to sprout. Trees need a further 260 seconds to mature. In Forest Creek these periods are 12 and 98 seconds. A rising pool can drown seedlings. New trees are at least 4.5 m apart with a limit of nine living sites. Losing a tree frees space for a replacement. Earlier saves keep established trees.

Select **Eagle**, **Ducks** or **Beavers** below the objective as each species arrives. Drag to orbit and scroll to zoom. Click the activity label or press **Esc** to return.

- Mallard pairs seek shallow, sheltered feeding sites. They dabble, tip up, watch for danger and fly to safer water. The feeding and group behavior draw on the [Cornell Lab's mallard footage](https://academy.allaboutbirds.org/a-couple-of-mallards-dabble-and-feed-on-aquatic-vegetation/).
- A white-tailed eagle watches from real shoreline trees, makes low fishing passes and may retreat if its perch falls or the machine comes close. See [RSPB](https://www.rspb.org.uk/birds-and-wildlife/white-tailed-eagle/) and the [Leibniz Institute for Zoo and Wildlife Research](https://www.izw-berlin.de/de/pressemitteilung/white-tailed-eagles-no-competitors-for-fishermen.html).
- Beavers survey the current and look for branches on nearby fallen trees before starting a fresh cut. Both workers share a supply of 4 to 24 loads per tree, depending on its size. The crown thins as they work, and the stripped trunk stays in the valley. They may leave wood behind if it drifts out of reach or work moves to another site. The follow view counts loads taken from the current source, and the pause screen separates beaver cuts from flood losses. Beavers add brush and mud to low spots. They can widen, raise or repair their dams and work on up to four sites when suitable reaches remain. They also browse and rest. For real beaver behavior, see the [Missouri Department of Conservation](https://mdc.mo.gov/blogs/discover-nature-notes/leave-it-beaver) and [Beaver Trust](https://beavertrust.org/beaver-basics/beaver-impacts/).

## Model limits

The simulation uses metres and seconds. Water flows between cells on a 181 by 181 grid with 0.5 m spacing, fixed upstream discharge and an open downstream boundary. Soil is transferred by volume. Steep cuts slump locally, moisture changes traction and rutting, and suspended silt is a visual tracer. The excavator uses kinematic linkages and an assisted inverse-kinematics path. The dirt particles are visual. The tracked chassis samples ground height, slope and wetness. Contact, machinery, forest ecology, dam stability and time are simplified for play. Wildlife uses habitat thresholds and individual behavior rules. Tree stress, growth and construction are accelerated. A trunk is a rigid segment, branches do not each have a collision body, and fish are shown during fishing without simulating a population. Bucket volume is tracked as a single material, with a visual surface and particles. This model cannot predict safe or effective real-world water retention projects.

## Development

From this directory use Node 20+, npm and Python 3.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the local game](http://127.0.0.1:8173/). The build writes the offline file to the sibling output/game directory.

The renderer and dynamic terrain are in world.js. hydro.js advances water, soil, silt and ruts. machine.js builds the 3D assembly. operator.js handles tracks, hydraulic control and digging. timber.js handles trunk motion. forest.js and ecology.js populate and restore the valley. recovery.js models local bank moisture and growth. dust.js draws windblown soil from tracks and impacts. beavers.js, eagle.js and mallards.js drive wildlife. sound.js mixes the audio. restoration.js calculates the live score and saves.js manages named snapshots. game.js and hud.js handle the player interface.

## Assets

The embedded sound effects are original Sound generations, edited into short effects and crossfaded loops for Web Audio.

[Three.js](https://threejs.org/) uses the MIT license. Inter and Barlow Condensed use the SIL Open Font License. Notices are embedded in the offline file. Terrain textures by Poly Haven are [CC0](https://polyhaven.com/license) — [Brown Mud 02](https://polyhaven.com/a/brown_mud_02), [Forest Ground 04](https://polyhaven.com/a/forest_ground_04), [Grass Path 2](https://polyhaven.com/a/grass_path_2), and [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02). The game is an independent simulation with no manufacturer endorsement.
