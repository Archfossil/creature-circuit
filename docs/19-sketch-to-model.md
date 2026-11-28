# Sketch to model: how a creature gets made

**Status: agreed in November 2026, not yet tried.** The first run is the Cindercub family (Cindercub, Blazmane, Pyrothane). Expect this page to change after that.

Creatures move from code-built placeholders to real 3D models, one family at a time. Each starts as a drawing in the sketchbook and ends as a small model file the game loads. Any creature without a model keeps its code-built look, so nothing breaks while the work goes on.

Two rules shape every step:

- **Phones first.** The finished model has to run smoothly on a phone. Detail like fur and scales is painted into the texture, not modelled. ([Graphics setting](../src/render/scenery.ts): phones default to Fast.)
- **Nothing heavy runs on our machines.** The AI steps run on free hosted services. Our own computers only run Blender, which works fine on the processor.

## The steps

| # | Step | Who | Tool | Output |
|---|---|---|---|---|
| 1 | Sketch | You | Paper and pencil | Photo of the drawing |
| 2 | Concept sheet | Claude | This chat | Written sheet: colours, materials, what changes per stage |
| 3 | Colour | You, with a prompt from Claude | Sketch-to-image AI, or hand colouring | One clean, coloured, shaded image |
| 4 | 3D model | You, with settings from Claude | Hosted image-to-3D | A raw `.glb` model |
| 5 | Optimise | Script (Claude writes it) | Blender | A light, textured `.glb` |
| 6 | Rig and animate | Claude, checked by you | Blender | `.glb` with a skeleton and 4 animations |
| 7 | Into the game | Claude | The game's code | Creature appears in battles, the map and the Codex |

### 1. Sketch

The drawing is the design. Everything after it tries to keep it, so make it easy to read.

- One creature per page, full body, nothing cut off at the edges.
- **Three-quarter or front view, standing neutrally.** Not mid-leap, not curled up.
- **Hold the legs, arms, tail and wings a little away from the body.** Limbs pressed against the body get fused into one lump by the 3D tool, and can't be animated afterwards.
- Firm outlines. Shading is optional, since step 3 adds it.
- Jot notes on the page for anything that must survive, such as "glowing tail tip" or "mane is fire, not fur".
- A family's three stages can share a page if each is drawn separately and in full.
- Photograph it flat-on, in even daylight, with no shadow of the phone across it.

Upload the photo in a Claude Code chat.

### 2. Concept sheet (Claude)

From the photo, Claude writes a short sheet for each creature:

- Its colours as hex values, checked against its type so a Fire creature reads as Fire at a glance.
- What it's made of, part by part: short fur, plated scales, smooth skin, crystal, flame.
- What has to be recognisable from a distance, in a small battle view on a phone.
- How it changes from stage to stage, so the family reads as one line.
- The prompt and settings for step 3.

Claude can read your drawings but can't draw or paint. The sheet is words and numbers, and you're the judge of whether it matches what you meant.

### 3. Colour

The 3D tools need a coloured, shaded image on a plain background. A bare pencil drawing gives a flat, lumpy model. Two ways to get there:

**A. Sketch-to-image AI (recommended).** A "lineart ControlNet" keeps your lines and paints over them. Use a free hosted version, such as a ControlNet lineart or scribble space on Hugging Face. Paste in the photo and Claude's prompt, and keep the strength high so your shapes win. Generate a few, then pick the one truest to the drawing. Ask for a plain white or grey background.

**B. Colour it yourself.** Use markers, or a free app such as Krita on a computer or ibisPaint on a phone. It's slower, but it keeps your style exactly.

**Check before moving on:** the creature is whole, centred and alone on a plain background, with its limbs clear of its body, and it still looks like your drawing.

### 4. 3D model

Use a hosted image-to-3D tool. Upload the step 3 image and download a `.glb`.

| Tool | Licence | Notes |
|---|---|---|
| **TRELLIS** (Microsoft) | MIT: fine to sell | First choice. Free hosted spaces on Hugging Face |
| Hunyuan3D-2 (Tencent) | Its own community licence, which at the time of writing **excludes the EU, the UK and South Korea** | Good quality, but don't ship its models in a worldwide Steam release without re-checking the licence |
| Meshy, Tripo | Free tiers with monthly limits | Check what each free tier lets you sell |

Free hosted spaces have queues and daily limits, so a family is an evening's work, not ten minutes. Name the files by species id: `cindercub-raw.glb`.

**Check:** turn the model round in a viewer, such as the Windows 3D Viewer or https://gltf-viewer.donmccurdy.com. The back and underside are guessed by the tool. Small mistakes get fixed in step 5. A badly wrong one means going back to step 3 with a clearer image.

### 5. Optimise (Blender script)

The raw model is far too heavy, often over 100,000 triangles with a 2048-pixel texture. One script, run as `blender -b -P tools/creature_optimise.py -- cindercub-raw.glb`, does all of this:

1. Turns the model to face +Z, stands it on the ground, and scales it to the game's size. A stage 2 creature is about 1.2 units tall, the same as today's placeholders.
2. Cuts it down to the triangle budget below, keeping the silhouette.
3. Bakes the original's detail (fur strands, scale edges, wrinkles) into a fresh texture and a normal map, so the light model still looks detailed.
4. Exports a `.glb` with WebP textures and compressed geometry.

**Budgets per creature:**

| | Stage 1 | Stage 2 | Stage 3, Apex, Legendary |
|---|---|---|---|
| Triangles | 2,500 | 3,500 | 5,000 |
| Texture (colour + normal) | 512 px | 512 px | 1024 px |
| File size | under 250 KB | under 300 KB | under 450 KB |
| Bones | up to 24 | up to 24 | up to 32 |

Two creatures and two trainers on screen stay under 20,000 triangles, which a phone handles easily. On the Fast setting, phones load the textures at half size.

### 6. Rig and animate

The game needs four animations, each a short loop or clip:

- **Idle:** breathing and a little sway. It plays all the time, so it has to be subtle.
- **Attack:** a lunge or rear-up. The game moves the creature across the arena itself, so this is just the body's motion.
- **Hit:** a flinch.
- **Faint:** a slump.

Each body shape (quad, lion, lizard, bird, serpent and so on) gets one skeleton template, built once in Blender and reused for every creature of that shape. A new creature only needs its template fitted, not rigged from scratch. The pilot family uses the quad template. Making it is part of the pilot.

### 7. Into the game

Each model lives at `public/assets/creatures/<species-id>.glb`.

- The game loads a creature's model when it's first needed, and keeps showing the code-built look until the model arrives, or if there isn't one.
- Battles, the follower on the map, and the Codex portraits all use the model.
- Hit flashes, type colours and attack effects keep working as they do now.
- A checklist (like [08-creature-checklist.md](08-creature-checklist.md)) tracks every species through the steps: sketch, sheet, colour, model, optimised, rigged, in game.

This code isn't written yet. It's built during the pilot.

## The pilot: Cindercub family

1. You sketch Cindercub, Blazmane and Pyrothane and upload the photos.
2. Claude writes the three concept sheets and the step 3 prompts.
3. You run steps 3 and 4 on one creature first (Cindercub), and share the coloured image and raw model.
4. Claude writes the optimise script and the quad skeleton, and wires model loading into the game.
5. We check it on a phone in a battle, then do Blazmane and Pyrothane.
6. We fix this page with what we learned: the times, the budgets, and which tools held up.

**Questions the pilot answers:** how long one family really takes, whether TRELLIS keeps the drawings' character, and whether 3,500 triangles with a baked texture reads well at battle-camera distance on a phone.
