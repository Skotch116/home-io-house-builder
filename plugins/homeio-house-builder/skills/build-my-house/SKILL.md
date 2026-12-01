---
name: build-my-house
description: Build a 3D model of the user's own house for the Home.io smart-home app from their floor plans, sketches, photos or a description, and hand them a .homeio file to open in the app. Use when someone asks to make, build, model or update their house, home, apartment or floor plan for Home.io ("build my house for Home.io", "turn this floor plan into a Home.io model", "add a window to my Home.io house").
---

# Build a house for Home.io

Home.io shows a person's smart home on a 3D model of their house. This skill turns what they know about their house
into that model: you write the house down as a small JSON file (rooms as rectangles, doors, windows, roof), a script
builds the 3D model from it, and the person opens the resulting `.homeio` file in Home.io. No 3D software is needed.

## What to ask for

Work from whatever the person has, best first:

1. Floor plans with dimensions, or a scale (a builder's plan, a listing's floor plan, an appraisal sketch).
2. A hand sketch with a few measured walls.
3. A description room by room ("the living room is about 16 by 14, the kitchen is behind it").

Also useful, ask once: a photo of the front and one other side (roof shape, siding, colors, garage), ceiling heights,
which side faces the street, and their room names as their smart home has them (Apple Home or Home Assistant), so
accessories land in the right rooms on their own.

If there is no dimension and no scale anywhere, say so and ask for one measured wall. Do not invent a house.

## How to write the house down

Write `house.json`. Lengths are in the units you name (`"ft"`, `"m"`, `"in"` or `"cm"`); the script converts.

**The frame.** Stand in the street looking at the front of the house. `x` grows to your right. `z` grows toward you,
so the front wall has the largest `z` and the back yard has the smallest. Put one back corner of the house at
`[0, 0]`. Every floor uses the same frame, so a room upstairs sits over the room below it at the same numbers.

**Rooms** are rectangles `[x0, z0, x1, z1]`, measured to the middle of the walls. An L-shaped room is two rectangles
in its `rects`. Rooms must not overlap, and rooms that share a wall share that edge exactly: the script draws a wall
on every edge between two rooms and around the outside. `kind` is `indoor` (the default), `garage`, `porch`
(a slab with posts, under the roof) or `patio` (a slab, open to the sky). Room names must differ on a floor.

**Openings** sit at a point on a wall: `"at": [x, z]` is the middle of the opening and it lands on the nearest wall of
that floor. Kinds: `door` (an outside door gets a leaf Home.io can open with a real lock or sensor), `garage`,
`window`, `slider`, and `opening` (a doorway between rooms; every room needs one, or it has no way in). `width`,
`sill` and `head` are optional. Mark the front door `"front": true` so the house faces the right way in the app.

**Everything else** is optional: `stairs` (a rectangle and the direction they climb, `+x`, `-x`, `+z` or `-z`; the
script cuts the hole in the floor above), `counters` (kitchen cabinet runs, the only fittings: no furniture, the
person adds that in the app), `chimneys`, and the `site` (lawn margin, driveway, walks).

**Looks.** `exterior.walls` is `siding`, `brick`, `stucco` or `stone`; `exterior.roof` is `roof_shingle`,
`roof_slate` or `roof_clay`; colors are `#RRGGBB` (wall and roof colors tint the texture, so white keeps its natural
color). `roof.type` is `gable`, `hip` or `flat`, `roof.pitch` is rise over run (0.5 is a 6-in-12 roof; most houses
are 0.33 to 0.67). Pick the type from the photos. `hip` follows any outline, with valleys where wings meet, and is the
safe choice when you can't see the roof. `gable` puts the main ridge along the biggest part of the house; a wing that
sticks out gets a cross gable, and a bump of a step or two gets a small hip. `roof.ridge` (`x` or `z`) turns the main
ridge if it came out the wrong way. A room's
`floor` is one of Home.io's floors: `oak_natural`, `oak_honey`, `white_oak`, `walnut`, `gray_wash`, `wood_light`,
`herringbone`, `vinyl_plank`, `hex_tile`, `white_tile`, `stone_tile`, `checkerboard`, `concrete`, `concrete_light`,
`carpet_beige`, `carpet_gray`, `carpet_light`.

`examples/example_house.json` is a complete two-story house with a garage and a porch. Read it before writing one.

## Build it

With a shell and Node 18 or later (the paths are inside this skill's folder):

```bash
node scripts/build.mjs house.json out
```

It writes three files into `out/` and prints what is wrong, if anything:

- `<Name>.homeio`: the file for Home.io.
- `<Name> preview.html`: the house in 3D in any browser, with floor buttons and a Download button.
- `<Name>.usdz`: the plain model, for anything else.

Without a shell (a chat with artifacts only): make one HTML page from `scripts/preview_template.html`, with the whole
text of `scripts/house_builder.js` in place of `/*BUILDER*/`, the house JSON in place of `/*SPEC*/null`, and the
house's name in place of `__TITLE__`. The page builds the house in the browser and its Download button saves the
`.homeio` file.

## Check it before handing it over

1. Fix every line under "To fix" and build again. The usual ones: two rooms overlap, an opening is not on a wall, a
   stair is too short for its climb.
2. Look at the preview, the Whole House and each floor. Check against the plans: every room is there and the right
   shape, every room has a way in, windows and doors are on the right walls, the stairs climb the right way, the
   garage door faces the driveway, the roof looks like the photos.
3. Show the person the preview and ask what is off before they bring it into the app.

## Hand it over

Give them the `.homeio` file and these steps:

1. Send the file to the iPhone, iPad or Mac that has Home.io (AirDrop, Files or Mail).
2. Open it and choose Home.io. It asks before adding the house.
3. Accessories go to their rooms by name. Any that land wrong can be moved in Edit Model.

Bringing in a model needs Home.io Pro. In the app they can still repaint any surface, change a room's floor, add
furniture and plants, and link a door or the garage door to a real sensor.

Tell them plainly what you measured from their plans and what you guessed (ceiling heights, the roof, colors,
anything you could not read). A confident wrong wall is worse than a listed guess.

## Changing a house later

Keep `house.json`. Change it, build again, and they open the new file. Home.io adds it as another house; they can
remove the old one in Manage Floor Plans. Accessories find their rooms again by room name, so keep room names the same.

## Limits, so you can say so

- Walls run square to each other; an angled wall or a curved one has to be squared off.
- One roof shape for the whole house; dormers, turrets and mixed roofs are not drawn.
- Stairs are one straight run; a U-shaped or L-shaped stair is drawn as a straight one in the same space.
- Basements and attics are not drawn yet.
- The `.homeio` file holds only the house and its room names: no address, no accessories, no account details.
