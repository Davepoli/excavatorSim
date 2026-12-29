# Blackpine Creek

A single-player, browser-based creek restoration simulator. This is a fictional forest clearing and a hand-built model inspired by the [330F listed by Zeppelin](https://zeppelin.sk/produkt/pasovy-bager-cat-326-pasove-bagre/pasovy-bager-cat-330f-pasove-bagre). The playable machine uses a 2 m³ bucket and roughly 10 m of reach.

## Play

Open **Blackpine Creek.html** in a WebGL 2 browser. The standalone file includes the code, fonts and textures, so it works offline. A mouse and keyboard give the most control. For touch, use the arrows to drive, drag to orbit, pinch to zoom and tap to scoop or place. Landscape orientation works best on small screens.

From the starting position, press **B** for the dam guide. Click the mint ring to excavate the bank. Wait for the bucket to fill, then click the highlighted amber ring to place the soil. Repeat five times to run the ridge across the stream. **Space** performs the next indicated stroke while guidance is on. Press **X** to accelerate the water and wildlife. Zoom out in survey view to see water spread into the upstream forest. To drain the pond, excavate the ridge and move the spoil away from the flow.

| Input | Action |
| --- | --- |
| Click terrain | Aim, swing and scoop. Click again to unload |
| W / S, A / D | Drive and turn the tracks |
| Q / E | Swing the upper carriage |
| R / F | Raise or lower the boom |
| T / G | Extend or retract the stick |
| Y / H | Open or curl the bucket |
| Space | Assisted stroke at the teeth, or the next guide action |
| Drag, scroll | Orbit or look around, zoom |
| C / V | Cycle orbit, cab and survey views / toggle survey |
| B | Toggle the starter dam guide |
| X / M | Cycle 1×, 4× and 10× environmental time / toggle sound |
| ? / Esc | Controls / pause menu with local save, load and restart |

For manual scooping, lower the teeth into the bank with F and use G or H while cutting. Lift with R, swing using Q or E and hold Y to release. Use T to extend if the tipped bucket remains too steep. Finishing an assisted stroke unlocks saving. Saving writes one slot to browser storage. Keep using the same browser and address, since the local server and standalone file have different storage.

## Level progression

The wetland score counts initially dry cells with more than 5.5 cm of standing water. Ducks arrive at 15 m². Five accumulated seconds above 45 m² bring beavers. They build a second barrier upstream from both sides of the creek. After 20 accumulated seconds above 90 m², wetland plants start growing. Reach 120 m² with regrowth to complete the level. Play can continue afterwards.

## Model limits

The simulation uses metres and seconds. Water flows between cells on a 181 by 181 grid with 0.5 m spacing, fixed upstream discharge and an open downstream boundary. Soil is transferred by volume. Steep cuts slump locally, moisture changes traction and rutting, and suspended silt is a visual tracer. The excavator uses kinematic linkages and an assisted inverse-kinematics path. The dirt particles are visual. The tracked chassis samples ground height, slope and wetness. Contact, machinery, forest ecology, dam stability and time are simplified for play. Wildlife follows scripted habitat thresholds. This model cannot predict safe or effective real-world water retention projects.

## Development

From this directory use Node 20+, npm and Python 3.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the local game](http://127.0.0.1:8173/). The build writes the offline file to the sibling output/game directory.

The renderer and dynamic terrain are in world.js. hydro.js advances water, soil, silt and ruts. machine.js builds the 3D assembly. operator.js handles tracks, hydraulic control and digging. forest.js and ecology.js populate and restore the valley. game.js and hud.js handle the player interface.

## Assets

[Three.js](https://threejs.org/) uses the MIT license. Inter and Barlow Condensed use the SIL Open Font License. Notices are embedded in the offline file. Terrain textures by Poly Haven are [CC0](https://polyhaven.com/license) — [Brown Mud 02](https://polyhaven.com/a/brown_mud_02), [Forest Ground 04](https://polyhaven.com/a/forest_ground_04), [Grass Path 2](https://polyhaven.com/a/grass_path_2), and [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02). The game is an independent simulation with no manufacturer endorsement.
