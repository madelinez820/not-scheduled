# Not Scheduled

You are in Apollo 8 on Christmas Eve 1968, with the crew's real voices, and the Earth is about to come up: find the colour film, get to a clear window and take the photograph.

[![The Earth just above the Moon's edge, seen through the side window of an Apollo cabin, with a Hasselblad loaded with black and white film in front of it](screenshot.png)](recordings/demo/full-run-2-find-the-film-and-take-the-photograph.mp4)

**[▶ Watch the demo](recordings/demo/full-run-2-find-the-film-and-take-the-photograph.mp4)** (1:42, with sound)

## Run it

You need [Node](https://nodejs.org) 20.19 or newer and a browser with WebGL 2.

```
npm install
npm run dev
```

Open the address it prints. Wear headphones. It loads about 75 MB, then plays in real time for two and a half minutes.

- Drag to look around. Click a window to float to it.
- "Raise camera", line the Earth up in the ring, then "Shutter". The f-number sets how much light gets in.
- Click a loose magazine to read its label, then "Load it". You start with black and white.
- Keys: space raises the camera and fires, Escape lowers it, the arrows look around.

When the tape runs out you see your frames on a light table beside the real ones. "Save both" makes one picture of yours next to Bill Anders'.

## How it works

**Where everything is.** NASA rebuilt this exact flight in 2013 from the crew's photographs. Their film shows the ship's position, height and roll on screen, second by second. I read those numbers off, turned them into a path, and checked them by taking Anders' picture again from the same spot. At 75:48:39 into the flight, the hills on the horizon, the Earth's size and its place in the frame line up with his.

**The Moon** is the real ground. Heights come from lunar orbiter measurements and brightness from orbiter photographs, cut into tiles that get finer close to you. Only the tiles your view can see are drawn. The light uses a formula made for dusty, airless ground, which is why it looks flat and does not darken at the edge.

**The cabin** is the Smithsonian's 3D scan of a real Apollo command module. The scan's photographs already had museum lighting, so it needed new light. The ship flew nose down, so the Moon always sat in the same place around the nose, however the ship rolled. That means the light could be worked out once, slowly and properly, in Blender, and stored. Light is only let in through the five windows.

**The photograph** is not a screenshot. Pressing the shutter draws the view again through a 250 mm lens, 2,048 pixels square, and averages many slightly shifted exposures. Then it is treated as film: how the emulsion answers to light, grain, the glow round bright things, fog on the window, and the blurred window frame if you left it in shot. Black and white and colour film behave differently.

**The clock** is the tape. The picture asks the sound card what second it is, so the voices and the Earth cannot drift apart.

The scripts that made every file are in `tools/`, with the Blender file for the camera. The cabin's Blender files are over GitHub's 100 MB limit, so only the scripts that build them are here. You don't need any of it, or Blender, to run the game.

## What is real and what is not

Real: the voices and their timing, the flight path, the Moon's hills and large craters, the cabin's surfaces, the two photographs, the film types and the settings.

Not real, or not certain:

- The cabin is Apollo 11's *Columbia*, not Apollo 8's. They were the same model of ship, but details differ.
- The Earth is cut out of Anders' own colour frame, so it does not turn.
- The orbiter pictures stop at about 100 metres a pixel. Smaller craters are made up.
- I modelled the camera, the magazines and their labels from museum photographs, and filled the gap round the hatch.
- Borman and Lovell are only voices. You are alone in the cabin.
- Nobody wrote down the second the black and white frame was taken. "About 75:47:37" is my estimate from where the Earth is in it, so the page never scores you against it. Accounts also differ on who pressed the shutter for that one.
- In the real cabin Lovell passed Anders the film. Here you find it yourself.

## What doesn't work yet

- 75 MB is a lot to wait for on a slow connection.
- It has been tried in Chrome on one Linux PC, on a fast and a slow graphics chip, and at phone size there. It has not been tried on a real phone, or in Safari or Firefox.
- Slow computers get a softer picture.
- The scan is blurry very close up.
- There is no way to turn the camera on its side, which is how Anders held it.

## Three ideas for taking it further

1. **Lovell's window.** Two players on one tape, one hunting for the film and passing it across the cabin.
2. **The next pass.** The Earth came up again on every orbit. Let people pick a later one, with nothing on the tape to warn them.
3. **A print by post.** Send your frame off as a real square print with its mission time on the back.

## What inspired it

- [Earthrise: The 45th Anniversary](https://svs.gsfc.nasa.gov/4129), NASA's reconstruction by Ernie Wright. It is a film you watch. Here you have the camera, and you can miss it.
- [The Apollo 8 Flight Journal](https://apollojournals.org/afj/ap08fj/16day4_orbit4.html), which has the words spoken and the story of the photographs.
- Frank Borman's line on the tape: "Hey, don't take that, it's not scheduled."

## Sources and licences

| What | From | Terms |
|---|---|---|
| Voices, flight path | [NASA SVS 4129](https://svs.gsfc.nasa.gov/4129) | NASA, public domain |
| AS08-14-2383 and AS08-13-2329 | [Apollo Flight Journal film scans](https://apollojournals.org/afj/ap08fj/16day4_orbit4.html) | NASA, public domain |
| Moon heights, close | SLDEM2015, [PDS Geosciences Node](https://pds-geosciences.wustl.edu) | NASA and JAXA data, public |
| Moon brightness, close | [LROC WAC mosaics](https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/DATA/MDR/WAC_EMP/), NASA/GSFC/Arizona State University | public |
| Moon, far | [NASA SVS 4720, CGI Moon Kit](https://svs.gsfc.nasa.gov/4720) | NASA, public domain |
| Cabin and hatch | Apollo 11 command module *Columbia*: [interior](https://sketchfab.com/3d-models/apollo-11-command-module-interior-11b6ad900ab7423ea9d3bd7790eedcea) and [hatch](https://sketchfab.com/3d-models/none-2ca7ae8bcc7e481684d532bf33ae0708), Smithsonian Digitization Program Office, scanned with Autodesk | CC0 |
| Lettering | [Routed Gothic](https://webonastick.com/fonts/routed-gothic/) by Darren Embry | SIL Open Font License |
| Drawing | [three.js](https://threejs.org) | MIT |

NASA and the Smithsonian have not endorsed this.
