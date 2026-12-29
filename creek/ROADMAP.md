# Blackpine Creek — Realism Roadmap

I think the biggest opportunity now is making **the landscape evolve independently of you**. You build something, leave to restore another creek, and return later to discover how nature has changed your work.

I'd prioritize these improvements.

## 1. Erosion and sedimentation ⭐

This would be my next major update.

- Fast water gradually excavates soil beneath waterfalls.
- Water leaking around a dam slowly widens the opening.
- Mud settles at the bottom of calm ponds.
- Sediment accumulates behind dams, creating shallow wetlands.
- Exposed roots destabilize trees.
- Grass and established vegetation protect soil against erosion.

A poorly constructed dam could gradually undermine itself and collapse. These are documented failure mechanisms in real restoration structures. [Beaver Restoration Guidebook](https://www.fws.gov/sites/default/files/documents/The-Beaver-Restoration-Guidebook-v2.02_0.pdf#page=106)

## 2. More intelligent beavers

Currently, our beavers have construction limits and fairly predictable work cycles. I would give them more independent motivations.

- **Build a lodge** in a sufficiently deep, protected pond.
- Create smaller secondary dams to maintain swimming depth.
- Dig transportation canals to reach distant trees.
- Prefer nearby suitable trees and available fallen branches.
- Store food underwater for winter.
- Become more active around dusk and dawn.
- Temporarily retreat when the excavator approaches.
- Abandon unsuitable territory.
- Establish a growing family if conditions remain favorable.

Real beavers also reinforce dams using differently oriented branches and concentrate mud on the upstream side. [Beaver construction research](https://your.kingcounty.gov/dnrp/library/2020/kcr3130/kcr3130.pdf#page=79)

I'd also remove our fixed 14-bundle limit eventually and let hydraulic conditions determine when construction stops.

## 3. Real groundwater simulation

**In main** — Pools lose water gradually through evaporation and infiltration. Each cell has a shallow moisture store. A wet lining slows further seepage. Compacted tracks shed more storm runoff, while exposed pools lose more to evaporation. Some deeper drainage near the two spring sites can replenish their reserves. The existing tributary gravel can still absorb a weak stream.

**Next steps**

- Model groundwater moving between neighbouring cells with a delay. A pond that leaks into permeable ground could feed a spring downslope days later.
- Track the water table under both banks. Let a pond gain water from the ground or lose it depending on the difference in water levels.
- Separate a bare logging clearing from the compacted paths through it. Let roots restore pore space over time, and account for water consumed by trees.
- Show a pond's net gain or loss over time, separating inflow, overflow, seepage and evaporation. Test the same pit through repeated storms and droughts.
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

- Individual continuous tracks with suspension and terrain contact.
- Sliding sideways on steep muddy slopes.
- Tracks sinking into soft ground.
- Machine rocking while lifting heavy loads.
- Reduced hydraulic speed under heavy loads.
- Bucket resistance depending on soil composition.
- Ability to use the bucket to pull yourself out of mud.
- Functional hydraulic thumb attachment for gripping logs, rocks and branches.
- Different buckets for grading, trenching and excavation.

**The hydraulic thumb would be especially useful now that timber construction is possible.**

## 5. Different underground materials

**Implemented on the soil layers branch** — Uneven native layers affect bucket and blade resistance, bank collapse, water storage, infiltration and scour. Sediment settles as silt. Tracks and the 308 grading blade pack deposited clay.

- **6** opens the clay survey. Check the depth to native clay and look for gaps in a placed lining.
- The bucket keeps its mixture during excavation, transport, placement and saves. **5** switches between piling and spreading. Purity, thickness and compaction determine the local seal.
- Wet pond beds now allow slow vertical seepage through the top 60 cm. Sand and gravel drain more freely than clay. The water table, pond depth and packing affect the rate.
- Water can still evaporate or escape through a gap. Fine sediment gradually seals a bed. Recutting or scouring it exposes the underlying material.
- Future work includes tracking individual sediment grain sizes in moving water and delayed lateral seepage between cells.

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

The current seasonal cycle lasts 80 minutes at 1×. Reservoirs lose water slowly between storms. Snow loses a small amount to sublimation before the spring thaw. Spring brings blossoms, summer has brief showers around a sustained hot spell and autumn alternates rain with sunny periods. Each winter brings a blizzard. Snow builds up and insulates ice. Frost, water depth and current affect ice growth. Track loads can fracture the sheet, releasing floating pieces before the water refreezes. The forecast shows temperature, event totals, snow depth and ice cover. High flows can wash leaves out of log dams. Keep monitoring how much earth a rare flood removes from player-built spillways.

## 7. A living food chain

Wildlife should depend on actual habitat quality.

- Mosquitoes and dragonflies around shallow wetlands.
- Frogs breeding in seasonal pools.
- Fish migrating upstream where possible.
- Ducks feeding on aquatic vegetation and insects.
- Herons hunting in shallow water.
- Eagles hunting fish.
- Deer visiting quiet watering areas.
- Dead trees providing nesting opportunities.
- Fungi and decomposing timber enriching soil.

Some species could disappear again if you disturb their habitat.

## 8. Long-term ecological succession

I'd introduce a separate ecological timescale.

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

I would gradually replace the current scoring system with these measurements.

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

## My recommended development order

| Priority | Feature | Difficulty |
|---|---|---|
| 1 | Erosion and sedimentation | High |
| 2 | Dam stability and progressive failures | High |
| 3 | Hydraulic thumb and improved timber handling | Medium |
| 4 | Clay, gravel and geological layers | Medium |
| 5 | Dynamic groundwater | Very high |
| 6 | Beaver lodges, canals and territory | High |
| 7 | Weather, droughts and seasons | High |
| 8 | Ecological succession and food chain | Very high |

I would keep our existing engine and improve these systems incrementally, with separate Git branches for major physics changes.

**My vision for the game** is that eventually you can turn off the excavator, sit beside the creek you restored, hear frogs and birds, watch beavers maintain your original dam, and realize the ecosystem can now sustain itself without your intervention.

That would be the real victory condition.
