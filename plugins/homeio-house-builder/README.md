# Home.io House Builder

A Claude plugin that builds a 3D model of your house for [Home.io](https://apps.apple.com/app/id6823824273), the app
that shows your smart home live on a 3D model of your home.

Give Claude your floor plans, a sketch with a few measurements, or a room-by-room description. It builds the house,
shows it to you in 3D in your browser, and gives you a `.homeio` file to open in the app. No 3D software is needed.

Install it in Claude Code:

```
/plugin install homeio-house-builder --marketplace Skotch116/home-io-house-builder
```

Then ask: "Build my house for Home.io", and attach what you have.

- `skills/build-my-house/SKILL.md`: how Claude does it.
- `skills/build-my-house/scripts/house_builder.js`: the builder (no dependencies; runs in a browser and in Node).
- `skills/build-my-house/scripts/build.mjs`: `node build.mjs house.json out`.
- `skills/build-my-house/examples/example_house.json`: a complete example.

Bringing a model into Home.io needs Home.io Pro.
