# Home.io House Builder

A Claude plugin that builds a 3D model of your own house for [Home.io](https://apps.apple.com/app/id6823824273), the
app that shows your smart home live on a 3D model of your home.

Give Claude your floor plans, a sketch with a few measurements, or a room-by-room description. It writes the house
down, builds it, shows it to you in 3D in your browser, and gives you a `.homeio` file to open in the app. No 3D
software is needed.

## Install

**Claude Code**

```
/plugin install homeio-house-builder --marketplace Skotch116/home-io-house-builder
```

**The Claude app (claude.ai or desktop)**

Download `build-my-house.zip` from this page and add it under Settings > Capabilities > Skills.

## Use it

Say "Build my house for Home.io" and attach what you have. The more of this you give it, the closer the house:

- a floor plan of every floor with dimensions or a scale
- a photo of the front and one other side
- your room names as your smart home has them, so accessories land in the right rooms

Claude shows you a 3D preview first. When it looks right, send the `.homeio` file to your iPhone, iPad or Mac and open
it with Home.io. Bringing a model into Home.io needs Home.io Pro.

## What it can and can't draw

- Any number of floors, rooms as rectangles (an L-shaped room is two), doors, windows, sliders, a garage, porches,
  patios, straight stairs, kitchen counters, chimneys, a driveway and walks.
- Hip, gable or flat roofs. A hip roof follows any outline; a gable roof gets cross gables over wings.
- Walls run square to each other. Angled and curved walls, dormers, basements and U-shaped stairs are not drawn yet.
- No furniture: you add that in the app.

The `.homeio` file holds only the house and its room names: no address, no accessories, no account details.

## What's inside

- `plugins/homeio-house-builder/skills/build-my-house/SKILL.md`: how Claude does it.
- `scripts/house_builder.js`: the builder. No dependencies; runs in a browser and in Node 18 or later.
- `scripts/build.mjs`: `node build.mjs house.json out` writes the `.homeio`, a `.usdz` and a 3D preview page.
- `examples/example_house.json`: a complete two-story example.

MIT license. Not affiliated with Anthropic or Apple.
