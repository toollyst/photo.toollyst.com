import { msg } from '@photo/editor/i18n';

import type { Sample } from './types';

/**
 * What Claude made in the desktop app, step by step, as it was recorded
 * (docs/samples.md). Each step's picture is `photo/replays/<id>/NN.webp` in
 * the assets repository. Made from the recordings; the words are as said.
 */
const RECORDED: readonly Sample[] = [
  {
    id: 'dusk-house',
    kind: 'photo',
    title: msg('A listing photo at dusk'),
    request: msg(
      'Our listing photo was shot on a grey, gloomy afternoon. Turn it into the twilight hero shot buyers click on: a dusk sky, the lights on inside, the house glowing.',
    ),
    width: 2160,
    height: 1439,
    widest: 1.5,
    credit: [
      {
        by: 'Cara Denison',
        from: 'Pexels',
        url: 'https://www.pexels.com/photo/35345685/',
        license: 'pexels',
      },
      {
        by: 'Jim Luo',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/h8j7V1accWE',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the house'),
        say: msg(
          'Opening your listing photo: a white brick house under a flat grey sky, the whole picture cold and blue-green.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Open the dusk sky'),
        say: msg(
          'Opening the evening sky you sent too: violet clouds over a warm band at the horizon. It goes in behind the house.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Replace the sky'),
        say: msg(
          'Sky Replacement puts your dusk sky in as layers to change by hand: one sky mask, the new sky, the house taking on its colour and light. Looking close, the bare trees on the right still hold the grey sky between their branches.',
        ),
        tool: 'replace_sky',
      },
      {
        name: msg('Sky through the branches'),
        say: msg(
          'The sky model took each bare tree as one solid shape. On trees a retoucher masks by brightness: inside a box round the trees on the right and the tree line on the left, the mask adds what is lighter than the branches (the old sky measured about half bright, the twigs about a fifth). The edge round the house is tightened too, so the roof no longer glows.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Glow at the horizon'),
        say: msg(
          "The sky photo's warm band lay below the house's horizon, hidden under the lawn. Moved down at its own shape, it now glows behind the trees on the right. The clouds overhead looked like a storm, so on the sky alone they are lighter, softer and bluer.",
        ),
        tool: 'set_values, add_layer · adjust',
      },
      {
        name: msg('Evening on the house'),
        say: msg(
          'The house and garden still had afternoon light. On everything but the sky (the same sky mask, turned round) the light goes down a little and cooler, so the windows will be the brightest part.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Lights on inside'),
        say: msg(
          'Nine windows lit from inside: on the glass only, crisp at the frames, brighter and warm, with a warm overlay that keeps the blinds, the wreath and the sashes. The garage stays dark, as it would at dusk.',
        ),
        tool: 'add_layer · adjust, board, fill, select_area',
      },
      {
        name: msg('Lamps on, lawn out of the dark'),
        say: msg(
          'The two lamps by the garage doors and the lantern on its post are lit: warm light round each, fading over the white wall. The lawn had gone almost black, so a gradient from the front gives back a little light and colour.',
        ),
        tool: 'add_layer · adjust, board, fill, select_area',
      },
      {
        name: msg('Check the listing'),
        say: msg(
          "Checked the whole picture. It points at two light edges by the bay window and a dormer: looked at close, that is the new window light against the blue wall, meant. A third in the branches on the right is soft twigs against the glow, with no grey rim of the old sky. The seam at the right edge is the sky's own glow fading out. No sky left between the trees.",
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'beauty-retouch',
    kind: 'photo',
    title: msg('Beauty retouch for a campaign'),
    request: msg(
      "This is the hero shot for our skincare campaign. Retouch it to print-ad standard: clear, even skin that still looks like real skin, brighter eyes, and a warmer studio backdrop. Don't change her face.",
    ),
    width: 1443,
    height: 2160,
    widest: 0.67,
    credit: [
      {
        by: 'Gus Tu Njana',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/BOW0zIGpUGI',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the portrait'),
        say: msg(
          'Opening the portrait: soft window light, a grey-green backdrop, a few red spots and some blotchy redness on the cheeks and nose.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Heal the spots'),
        say: msg(
          'Spot healing takes away the passing blemishes, a red spot by the nostril, one beside the nose, one on the chin and one on the neck, each filled with the skin texture right round it. Her freckles and the mole by her lip stay: they are her.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Even the skin'),
        say: msg(
          'The face model finds her skin, keeping out the eyes, brows and lips, and evens its tone by half: the blotchy redness on the cheeks and nose settles, while most of the fine texture, the pores and freckles, stays so it still reads as skin.',
        ),
        tool: 'reshape_face',
      },
      {
        name: msg('Brighter eyes'),
        say: msg(
          'The people model finds the coloured part of her eyes and the whites, each as a soft-edged live mask. The irises get a little more light and colour, the whites get brighter and lose their red, so the eyes catch the light without looking edited.',
        ),
        tool: 'add_layer · adjust, select_area, set_values',
      },
      {
        name: msg('A warm backdrop'),
        say: msg(
          "The grey-green backdrop turns a warm sand. It is recoloured, not painted over: in Color blend through the background model's mask, so the wall keeps its own light and grain and the colour stops cleanly at her hair and shoulders. A soft light behind her head lifts her off it, as a background light in the studio would.",
        ),
        tool: 'add_layer · board, fill, select_area',
      },
      {
        name: msg('Sculpt with light'),
        say: msg(
          "Dodge and burn, the way a retoucher shapes a face: soft strokes of light down the forehead, the bridge of the nose, the tops of the cheekbones and the chin, and soft shade under the cheekbones, so the face reads with more depth. Her features don't move.",
        ),
        tool: 'add_layer · dodge',
      },
      {
        name: msg('Finish the colour'),
        say: msg(
          "Her hair had taken on the backdrop's green and the film's cast: through the people model's hair mask it turns back to a warm brown, flyaways included. Then a last, light grade on the whole picture, a little warmer and with a touch more contrast, so her skin looks healthy against the warm backdrop.",
        ),
        tool: 'add_layer · hue, adjust, select_area',
      },
      {
        name: msg('Check the result'),
        say: msg(
          "A last look: nothing clipped and the skin's highlights keep their detail. The check points at three small spots, both eyes and an earring, where colours jump at an edge. Looked at close up, they are her lashes over brighter whites and the earring's stones on warmer skin, with no rim of the old backdrop anywhere, so the file is ready for print.",
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'product-ad',
    kind: 'photo',
    title: msg('A serum launch ad'),
    request: msg(
      'Turn this plain shot of our serum bottle into the launch ad for the website: put our name on the blank label, give it warm late-afternoon window light, and add the headline. It has to be good enough to go live.',
    ),
    width: 2160,
    height: 1440,
    widest: 1.5,
    credit: [
      {
        by: 'Avtar Singh',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/MkuwnDkT1s0',
        license: 'unsplash',
      },
    ],
    compare: true,
    steps: [
      {
        name: msg('Open the bottle'),
        say: msg(
          'Opening your bottle: amber glass with a black dropper and a blank paper label, on a stone block against a flat beige wall.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Name on the label'),
        say: msg(
          'The label is blank, so I set your name on it: ATELIER 07 in a fine serif, the product in small spaced capitals, the size at the foot, all centered in the paper.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('A warmer, deeper room'),
        say: msg(
          'Now the room around it: a little darker, warmer and with more contrast, only behind the bottle, found by the subject model, so the product keeps its own light and color.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Window light'),
        say: msg(
          'Sunlight through a window: a grid of warm panes and dark frames on a layer of its own, laid over the room in soft light so it warms the wall and the stone, and kept off the bottle by the same subject mask.',
        ),
        tool: 'add_layer · pattern, set_values',
      },
      {
        name: msg('Light at an angle'),
        say: msg(
          "Straight on, the grid looks printed. I turn the whole light layer in perspective, as a smart object, so the panes fall long and slanted from a window up on the left, its corners well past the picture's so the light never ends inside the frame.",
        ),
        tool: 'reshape',
      },
      {
        name: msg('Soft shadows'),
        say: msg(
          'Real window shadows are never razor sharp, so I blur everything on the light layer a little.',
        ),
        tool: 'add_layer · blur',
      },
      {
        name: msg('Falloff to the corners'),
        say: msg(
          'A soft vignette lets the light fall off toward the corners, so the eye goes to the bottle first.',
        ),
        tool: 'add_layer · vignette',
      },
      {
        name: msg('The headline'),
        say: msg(
          "The headline goes in the open wall on the left, in the label's serif so the ad and the bottle speak with one voice.",
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('The product line'),
        say: msg(
          "Under it, the product and size in small bold capitals, spaced wide like the label, lined up with the headline's left edge.",
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Look: the copy sits in a shadow'),
        say: msg(
          "Checked the ad by numbers: the headline reads at only 2.1 to 1 and the product line at 2.4, because a window frame's shadow runs through the copy. Rather than paint light behind the words, I slide the whole light layer up and to the right, so the copy sits in one clear pane and the frame's shadow falls between it and the bottle.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('Look: a rim round the dropper'),
        say: msg(
          "Up close, the dropper's cap has a thin light rim: the subject model's edge runs a pixel or two outside the cap, so the room's darkening stops short and leaves a ring of the old, brighter wall. I make the darkening's mask a live one, everything but the subject, and refine its edge so it snaps to the cap's own edge in the photo.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('Final check'),
        say: msg(
          "Checked it again: no text past its box or low on contrast, no rim round the bottle, and the label's ink reads crisp on the paper. The wall and stone glow warm in the window's light, the bottle keeps its own clean light, and the ad is ready for the site.",
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'eiffel-crowd',
    kind: 'photo',
    held: 'Recorded with Generative Fill, which the app no longer has',
    title: msg('The Eiffel Tower without the crowd'),
    request: msg(
      'Our travel campaign needs this classic Eiffel Tower view, but people keep walking through the park. Clear them off the path so it reads as a quiet early morning, and keep the tower, the trees and the city behind exactly as they are.',
    ),
    width: 1600,
    height: 1067,
    widest: 1.5,
    credit: [
      {
        by: 'Kamilla Isalieva',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/2-RqGgckAI8',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the view'),
        say: msg(
          'Opening your photo: the tower behind a winter park, a gravel path across the lawn, and a handful of people walking along it.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Find the walkers on the left'),
        say: msg(
          'The object model finds the two women and the man on the left path from a box round each. I widen the selection a little so their shadows and soft edges go too.',
        ),
        tool: 'select_area, selection',
      },
      {
        name: msg('Take them away'),
        say: msg(
          'Generative Fill on the selection, asked to remove the three and keep everything else: it draws what was behind them, the hedge, the gravel and the street beyond, in the light around it.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Find the couple on the right'),
        say: msg(
          'The same for the two walking on the right: a box round each, the selection widened a little.',
        ),
        tool: 'select_area, selection',
      },
      {
        name: msg('Take them away too'),
        say: msg(
          'Generative Fill again, asked to remove the two: the hedge runs on, the gravel path is clear, and the white car they hid is whole again.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Pick the cleaner one'),
        say: msg(
          'Generative Fill made two variations. In the second the gravel meets the hedge more cleanly where the path turns, so I keep that one; the other stays in the layer.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Find the small ones'),
        say: msg(
          'Two small ones are left: the pigeon on the path at the left and the one standing at the hedge on the right. The object model finds each from a box.',
        ),
        tool: 'select_area, selection',
      },
      {
        name: msg('Remove them'),
        say: msg(
          'Small against plain gravel and hedge, so the remove model fills each from what is right round it.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Find the two at the edge'),
        say: msg(
          'Two more walk at the right edge, behind the trees. The object model finds them from a box.',
        ),
        tool: 'select_area, selection',
      },
      {
        name: msg('Take them away at the edge'),
        say: msg(
          'At the edge there is little round them to fill from, so Generative Fill again, asked to remove the two: the pavement and the wall behind the trees come back.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look closer'),
        say: msg(
          "Up close on the left: the hedge, the gravel and the street behind are whole again, the lamp post and the bare tree the three hid included. One thing is left: a green sleeve and hand, raised with a phone, floating over the street by the white van; it was someone's arm reaching past them.",
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Box the sleeve'),
        say: msg('A small box round the sleeve and the hand.'),
        tool: 'select_area',
      },
      {
        name: msg('Take the sleeve away'),
        say: msg(
          'Generative Fill on the box, asked to remove the sleeve: the white car and the street behind it close up.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look at the right'),
        say: msg(
          "Close up on the right of the path: the car, the hedge and the gravel run on, but two dark smudges are left low on the path, where the couple's feet cast their shadows.",
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Stamp the shadows out'),
        say: msg(
          'Clone Stamp, three thin strokes along the smudges, copying the clean gravel a few pixels above them.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Stamp the left too'),
        say: msg(
          "The same on the left: a straight dark streak where the three walkers' shadows were, stamped over with the gravel just below it, and a dark speck by the tree at the right edge.",
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look again'),
        say: msg(
          'The whole park once more, with no one left on the path and nothing left where they were.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Clear the haze'),
        say: msg(
          'The tower sits in a grey winter haze that flattens it. Dehaze takes the haze of distance out and a little clarity gives the ironwork back its edges, without touching the colours of the lawn.',
        ),
        tool: 'add_layer · presence',
      },
      {
        name: msg('Early morning light'),
        say: msg(
          'For an early morning, the light gets warmer: gold in the highlights on the tower, the clouds and the lawn, and a cool blue kept in the shadows, as under a low sun.',
        ),
        tool: 'add_layer · color-grading',
      },
      {
        name: msg('Lead the eye'),
        say: msg(
          'A soft vignette darkens the corners a little, so the eye runs up the empty path to the tower.',
        ),
        tool: 'add_layer · vignette',
      },
      {
        name: msg('Check the result'),
        say: msg(
          'A last look in numbers. It flags a mild halo in three places, twice on the tower and once across the bridge; up close the ironwork has no bright rim against the sky, only the crisper edges the dehaze gave it, and the street where the man stood runs on clean, so I leave them. The tones keep their detail.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'neon-night',
    kind: 'photo',
    title: msg('A night alley, cleaned up'),
    request: msg(
      'This alley at night is our hero image for a travel campaign, but it came out dark and grainy. Rescue it: clean, bright enough to see the street, and the neon glowing like it did that night.',
    ),
    width: 2160,
    height: 1440,
    widest: 1.5,
    credit: [
      {
        by: 'Hiep Duong',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/Z0aBm6359Oo',
        license: 'unsplash',
      },
    ],
    compare: true,
    steps: [
      {
        name: msg('Open the night shot'),
        say: msg(
          'Opening your shot: a narrow alley lit only by neon, most of it lost in the dark, the shadows full of grain.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Clean the grain'),
        say: msg(
          'First the grain, before anything brightens it: the denoise model takes the noise and the blocky compression out of the dark at 60%, so the rolled shutters and brick keep their texture and the street still looks like a photo.',
        ),
        tool: 'add_layer · denoise',
      },
      {
        name: msg('Out of the dark'),
        say: msg(
          'Now the dark can come up: shadows lifted so the shutters, walls and pavement appear, the blacks held deep and the bright signs held back, then the whole picture a little brighter. Still a night.',
        ),
        tool: 'add_layer · tone, adjust',
      },
      {
        name: msg('The street and the right side'),
        say: msg(
          'Looked again: the near pavement and the houses on the right were still sunk. A soft brush lifts their shadows by hand, only there, as a retoucher dodges.',
        ),
        tool: 'add_layer · tone',
      },
      {
        name: msg('Make the neon glow'),
        say: msg(
          'The neon should glow as it did on the night. A copy of the picture keeps only its brightest lights, blurred wide, and is screened back over the street: the signs bloom and spill colour onto the walls.',
        ),
        tool: 'layer, add_layer · levels, blur, set_values',
      },
      {
        name: msg('Night colour'),
        say: msg(
          "A colour grade for a night that still reads as night: shadows a little deeper and blue-teal, the highlights pushed toward the neon's magenta, so the green and pink lights pull apart instead of muddying.",
        ),
        tool: 'add_layer · color-grading',
      },
      {
        name: msg('Check the result'),
        say: msg(
          'Checked by its numbers: nothing is burnt to white and half the picture is still night-dark, as it should be. It flags rims along edges across much of the picture, most on the rolled shutter at the left and the balconies at the top right.',
        ),
        tool: 'check',
      },
      {
        name: msg('Look closer'),
        say: msg(
          "Zoomed in on the shutter and the balconies beside the photo as it came: what it counts are the shutter's own ridges, the wires and the sign's letters, brighter now. No new rim or fringe runs along any edge, so nothing to fix.",
        ),
        tool: 'render_photo',
      },
    ],
  },
  {
    id: 'desert-still',
    kind: 'photo',
    title: msg('A film still from a road trip'),
    request: msg(
      'Make this road trip snapshot look like a still from a film: wide cinema frame, a real film grade, grain, and an English subtitle line from the scene.',
    ),
    width: 2160,
    height: 1215,
    widest: 1.78,
    credit: [
      {
        by: 'Maxence Amé',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/q-SVTxLkFUk',
        license: 'unsplash',
      },
    ],
    compare: true,
    steps: [
      {
        name: msg('Open the snapshot'),
        say: msg(
          'Opening your snapshot: a dusty track across badlands, a car small in the middle, a big pale sky over flat mesas.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('A 16:9 frame'),
        say: msg(
          'First a 16:9 frame, the shape of a screen: the empty top of the sky goes and the scrub below the track stays, so the car rides in the lower third with ground under it.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Cinema bars'),
        say: msg(
          'Two black bars on one layer matte the frame down to 2.39:1, the widescreen of a feature film; the picture under them stays whole, so the bars can move later.',
        ),
        tool: 'add_layer · shape, layer',
      },
      {
        name: msg('Film grade'),
        say: msg(
          'Under the bars, a film grade: the bright sky pulled down and cooled so the clouds get weight, deeper blacks, warm sand in the midtones and highlights against teal shadows, and a little colour taken out, as on film stock.',
        ),
        tool: 'add_layer · tone, adjust, color-grading, set_values, move',
      },
      {
        name: msg('Sun and grain'),
        say: msg(
          'A low sun high in the corner flares across the lens: a soft halo and the long horizontal streak of a cinema lens. Fine grain goes over the whole picture, as on 35 mm film. Both stay under the bars.',
        ),
        tool: 'add_layer · lens-flare, grain, move',
      },
      {
        name: msg('The subtitle'),
        say: msg(
          'The subtitle goes in the lower bar, as a cinema print shows it: one short line in plain white, set small and centred so it reads at a glance without covering the picture.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the frame'),
        say: msg(
          'Checked by its numbers: the subtitle sits inside the bar and reads clearly on the black, and nothing is burnt to white. It flags rims along edges across the ground.',
        ),
        tool: 'check',
      },
      {
        name: msg('Look closer'),
        say: msg(
          'Zoomed in on the car and the scrub beside the snapshot as it came: the grade has made the brush darker and the sand warmer, as a film grade does, but no rim or fringe runs along any edge. Nothing to fix.',
        ),
        tool: 'render_photo',
      },
    ],
  },
  {
    id: 'lighthouse-sky',
    kind: 'photo',
    title: msg('Sunset over the lighthouse'),
    request: msg(
      'The sky in my lighthouse photo came out flat grey. Give it the purple sunset from my other shot, and make the pier look like it is really in that light.',
    ),
    width: 1745,
    height: 2160,
    widest: 1.25,
    credit: [
      {
        by: 'conner bowe',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/JOXBKxiZEU8',
        license: 'unsplash',
      },
      {
        by: 'Jim Luo',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/h8j7V1accWE',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the lighthouse'),
        say: msg(
          'Opening your lighthouse photo: a white tower at the end of a long pier, shot low with a shallow focus, so the tower and the far shore are soft under a flat, grey sky.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Open the sunset'),
        say: msg(
          'Opening your sunset shot too: a sky full of purple clouds with an orange band low down, over the dark roofs of a town. Its sky is what goes in, the orange band low on the horizon where a sunset sits.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Sky replaced, its sunset on the horizon'),
        say: msg(
          'The swap: the sky model finds the grey sky and the sunset fills it through one live mask. Then I move the new sky down, as you would drag it in Photoshop, so its orange band lies just above the horizon instead of being cut off below the frame.',
        ),
        tool: 'replace_sky, set_values',
      },
      {
        name: msg('Look: the sky model missed parts'),
        say: msg(
          'Check points at a grey rim beside the tower, and looking closer, region by region, there is more: the sky model left a wedge of the old sky over the railing and a pale band along the horizon, and it took the tops of the posts and the cable as sky. So I build the mask the way a retoucher would: all the sky down to the far shore, less its dark tones softly, since the posts and cable are out of focus, less the tower, found by the objects model.',
        ),
        tool: 'check, select_area',
      },
      {
        name: msg('The pier in the dusk light'),
        say: msg(
          "Now the sky is dusk but the pier is still lit like a grey noon. The sky's own light, blurred and multiplied over everything but the sky, was faint, so I raise it until the pier, the sea and the far shore sit under the purple.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('The sky in the same soft focus'),
        say: msg(
          "The pasted sky was sharp, cloud by cloud, behind a tower the lens left soft. The sky is farther than the tower, so it can't be sharper: a lens blur on the sky layer alone puts it in the same depth of field.",
        ),
        tool: 'add_layer · blur',
      },
      {
        name: msg('The sunset on the water'),
        say: msg(
          "Side by side with your photo, the sea and the far shore were still a cold grey under an orange horizon. Water near the horizon takes the sky's color, so I add a layer shown wherever the sky is not: the sunset's orange in soft light, strongest at the horizon and gone before the near pier. The tower and the rail catch it too.",
        ),
        tool: 'add_layer · board, add_layer · fill',
      },
      {
        name: msg('Final check'),
        say: msg(
          "Checked the whole picture: no halo around the tower or the posts, nothing flattened. The check points at three soft changes, on the horizon left and right and in the clouds above the pier. Looked at close up, they are the new sky's own glow and clouds; where the sky meets the sea the edge is crisp, with no seam. The sky runs behind the tower's legs and the railing, and the pier, the sea and the lighthouse sit in the sunset's light, so it reads as one evening.",
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'old-portrait',
    kind: 'photo',
    title: msg('Old portrait restored'),
    request: msg(
      "An old portrait of a little girl, scanned with its card mount and the archive's colour chart. Restore it: just the photo, the dust and specks gone, the grain cleaned up, big enough to print, and the faded contrast back.",
    ),
    width: 1509,
    height: 2160,
    widest: 0.7,
    credit: [
      {
        by: 'Prints & Photographs Division',
        from: 'Library of Congress',
        url: 'https://www.loc.gov/resource/cph.3f05976',
        license: 'no-known-restrictions',
        held: true,
      },
    ],
    compare: true,
    steps: [
      {
        name: msg('Open the scan'),
        say: msg(
          'Opening the scan: the print sits on a dark card, with a colour chart and a label under it.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Just the print'),
        say: msg(
          'Cropping to the print itself, just inside its edge, so the card, the chart and the label go.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Dust and specks'),
        say: msg(
          'Looking closely at the wall behind her, there are white dust spots and a few dark specks from the old print. I heal each one from the paper texture around it.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look: a ring is left'),
        say: msg(
          'Compared it closely: the biggest dust spot left a faint ring, and two small marks were still at the top. I go over them again with a wider brush.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Grain cleaned up'),
        say: msg(
          "The scan is full of paper grain and JPEG blocks. The denoise model on this computer takes them out at 50%, so the print's own texture stays on her skin and in the folds of the dress.",
        ),
        tool: 'add_layer · denoise',
      },
      {
        name: msg('Look: specks on her face'),
        say: msg(
          'With the grain gone, a few white specks show on her forehead, under her eye, on her cheek and on her nose, and a dark mark on the wall. I heal them too, with a small brush so her skin keeps its shading.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Four times bigger'),
        say: msg(
          'The print is only 521 × 746 px, too small to print. The upscale model on this computer makes it 4× (2084 × 2984 px), drawing real hair, lace and pearls instead of blur.',
        ),
        tool: 'add_layer · upscale',
      },
      {
        name: msg('Faded contrast back'),
        say: msg(
          'The print has faded to a flat beige: no real black, no clean white. Auto tone measures the picture and sets the exposure, blacks, whites and contrast, leaving the white balance alone so the warm sepia stays.',
        ),
        tool: 'copy_to_all_photos',
      },
      {
        name: msg('Look: too dark'),
        say: msg(
          'Looked at it: Auto counted the pale wall as too bright and pulled the whole print down, so her face went grey and the white dress dull. I ease the exposure back, from -28 to -8.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('The dress and the hair'),
        say: msg(
          "Auto pushed the whites to +60, so the white dress went flat with no folds, and her hair is one solid black. I take the whites down to +15 and the highlights to -30 so the folds and the lace come back, and lift the blacks from -55 to -25 so the strands and the ribbon's shadow show while the print keeps its depth.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('Look: specks in the shadows'),
        say: msg(
          'With the contrast back, eight small dark specks stand out on the wall and at the left edge. A last pass of spot healing on its own layer takes them out.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look closer'),
        say: msg(
          'The check flags edges at her ear, her mouth and her hand. Zoomed in beside the scan: the ear and mouth are just drawn crisper by the upscale, with no fringe, but the model left a pale blotch on the back of her hand that the print never had. I heal that one spot.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Final check: ready to print'),
        say: msg(
          'Checked it as an 8 × 10 inch print: 261 dpi, enough to print well, where the scan alone would have given 65. The edges it still names are the ear, mouth and hand looked at just now; the specks are gone, the contrast is back, and the sepia is still warm.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'cathedral-panorama',
    kind: 'photos',
    title: msg('Cathedral panorama'),
    request: msg(
      "Three overlapping shots of the cathedral in Gatchina, because it didn't fit in one. Stitch them into a single picture of the whole cathedral, from the steps to the crosses on the domes.",
    ),
    width: 904,
    height: 1080,
    widest: 1.33,
    credit: [
      ...[1, 2, 3].map((n) => ({
        by: 'Artem Topchiy',
        from: 'Wikimedia Commons' as const,
        url: `https://commons.wikimedia.org/wiki/File:2012-07-11_${encodeURIComponent(`Гатчинский_Павловский_собор_(исходный_файл_для_панорамы_${n})`)}.jpg`,
        license: 'cc-by-sa-3.0' as const,
        changed: msg(
          'three shots stitched and corrected, shared under the same license',
        ),
      })),
    ],
    steps: [
      {
        name: msg('The lower shot'),
        say: msg(
          'Opening the first shot: the entrance, the steps and the cars; the domes are cut off at the top.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('The middle shot'),
        say: msg(
          'The second: the facade and the three green domes, from a step further back.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('The top shot'),
        say: msg('The third: the domes and their crosses against the clouds.'),
        tool: 'open_file',
      },
      {
        name: msg('Stitched into one'),
        say: msg(
          'Stitching the three on the middle shot: the app finds the corners they share, lines them up and blends the seams so the light matches.',
        ),
        tool: 'add_layer · panorama',
      },
      {
        name: msg('Look: ragged edges'),
        say: msg(
          'Looked at it: the whole cathedral is there, crosses to cars, but the three shots leave empty notches at the edges. I crop to the biggest rectangle all of them fill.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Towers stand straight'),
        say: msg(
          'Shot looking up, the towers lean in toward the top. Upright measures the vertical lines and straightens them, zooming just enough that no empty edge shows.',
        ),
        tool: 'add_layer · lens-correction',
      },
      {
        name: msg('Final check'),
        say: msg(
          'Checked it: one 3870 × 4624 px picture of the whole cathedral, with no seams or empty edges, that prints at 280 dpi on A3.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'noodle-brand',
    kind: 'design',
    title: msg("A noodle shop's identity"),
    request: msg(
      "We're opening a hand-pulled noodle shop in Seoul called Kettle & Knot. Make us a logo and a brand sheet: the mark, the name, a round badge for stamps and stickers, an app icon and our colors. The sign maker needs a vector file and the app needs its icons.",
    ),
    width: 1080,
    height: 675,
    widest: 1.6,
    credit: 'no photo',
    steps: [
      {
        name: msg('A sheet for the brand'),
        say: msg(
          "A 1600 × 1000 sheet in a warm rice-paper color, the ground the brand will mostly sit on: bags, menus, the shop's walls.",
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('Draw the bowl'),
        say: msg(
          "The mark starts with the bowl: a circle cut to its lower half with Pathfinder's Intersect, and a rounded rim across its top, in a deep chili red.",
        ),
        tool: 'add_layer · shape, combine_shapes',
      },
      {
        name: msg('Tie the knot'),
        say: msg(
          "The knot is a noodle lifted out of the bowl and tied in a loop, drawn with the pen as one curve with round ends: the shop's name in a single line.",
        ),
        tool: 'add_layer · path',
      },
      {
        name: msg('One mark'),
        say: msg(
          "Outline Stroke turns the noodle's line into a filled shape so Unite can join it to the bowl and rim as one path. A thin band knocked out of the bowl with Subtract gives it the broth line. One clean shape scales from a stamp to a sign.",
        ),
        tool: 'path_ops, combine_shapes, add_layer · shape …',
      },
      {
        name: msg('The name'),
        say: msg(
          'Under the mark, KETTLE & KNOT in Oswald, tall and condensed like a noodle-bar sign, in an ink black, and a wide-spaced line in the red: HAND-PULLED NOODLES · SEOUL.',
        ),
        tool: 'add_layer · board, text, layer',
      },
      {
        name: msg('Round badge'),
        say: msg(
          "For stamps and stickers: a red disc with the mark in cream, and the shop's line set round it on a circle with Type on a Path, HAND-PULLED NOODLES across the top.",
        ),
        tool: 'add_layer · shape, text, layer, move_into_layer …',
      },
      {
        name: msg('App icon'),
        say: msg(
          'The app icon: the mark in cream on a rounded red tile, 256 px on the sheet so its exports land on the standard icon sizes.',
        ),
        tool: 'add_layer · shape, layer, move_into_layer …',
      },
      {
        name: msg('Brand colors'),
        say: msg(
          'The four colors become global swatches, Kettle Red, Broth Ink, Kraft and Rice Paper, linked to every layer that uses them, so changing one later changes the whole sheet. Chips with their names and hex values for the printer.',
        ),
        tool: 'swatches, add_layer · board, shape, text, layer',
      },
      {
        name: msg('Check it'),
        say: msg(
          "Checked by its numbers: nothing crowds an edge or covers anything else, every line of type reads on what it sits on, the badge's ring included, and only the brand's colors are used.",
        ),
        tool: 'check',
      },
      {
        name: msg('Vector file for the sign'),
        say: msg(
          'The sign maker gets an SVG with no pixels in it: the mark, the badge and the type are all vector paths, so the logo cuts or prints sharp at any size.',
        ),
        tool: 'export',
      },
      {
        name: msg('Icon sizes'),
        say: msg(
          'The app icon becomes an asset of its own, drawn alone on clear, set to export at 128, 256, 512 and 1024 px, each drawn again at its size so the edges stay crisp.',
        ),
        tool: 'slices',
      },
      {
        name: msg('Export the icons'),
        say: msg(
          'One export gives the four icon files, each exactly its size, ready for the app stores and the website.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'magazine-cover',
    kind: 'design',
    title: msg('A fashion magazine cover'),
    request: msg(
      'Turn this studio shot into the autumn cover of our fashion magazine, LUSTRE: the masthead behind her head like the big titles do it, a few cover lines, ready for print.',
    ),
    width: 810,
    height: 1080,
    widest: 0.75,
    credit: [
      {
        by: 'Anton K Wibowo',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/4zEx6ApowrE',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the shot'),
        say: msg(
          'Opening the studio shot: she sits on a white seamless in a brown tee and black trousers, plenty of white space above and to her left.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Cover format'),
        say: msg(
          "Cropped to the cover's 3:4, tighter on her, so she fills the page and her head comes up into the space where the masthead goes.",
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('A warm backdrop'),
        say: msg(
          'The cold white seamless takes a warm stone colour that matches her tee. It multiplies over the background only, so the floor shadows under her stay.',
        ),
        tool: 'add_layer · fill, set_values, layer',
      },
      {
        name: msg('Masthead behind her'),
        say: msg(
          'LUSTRE goes across the top in Playfair Display Black, as big as the page allows and low enough to meet her hair. Its layer is masked to everything but her, from the subject model, so her head comes in front of the letters, as on the big fashion covers.',
        ),
        tool: 'add_layer · text, set_values, layer',
      },
      {
        name: msg('Cover lines'),
        say: msg(
          "The cover lines go in the open stone space to her left, where nothing of her is covered: the lead story big in Montserrat Black, a line of Lora under it, a second story in her tee's brown, and the issue and season small at the foot.",
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Print grade'),
        say: msg(
          'A light grade on the photograph alone, under the type: a little more contrast and warmth so the tee and the gold chain read richly in print, while the black of the masthead stays pure.',
        ),
        tool: 'add_layer · adjust, move',
      },
      {
        name: msg('Ready for print'),
        say: msg(
          'At 8 × 10 inches the photo would print at only 282 dpi. The upscale model draws it twice as large with real detail in the hair, knit and chain, and the type is drawn again at the new size, sharp as type should be.',
        ),
        tool: 'add_layer · upscale',
      },
      {
        name: msg('Look: a pale rim round her hair'),
        say: msg(
          "Close up, a pale rim shows round her hair against the black letters and the stone: the white seamless still caught in the hair's soft edge. Both masks become live areas of 'not her' pulled a little into the hair, so the letters and the backdrop colour reach right under its edge.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('Check the cover'),
        say: msg(
          'A last look in numbers: every line sits inside the page and reads clearly against the backdrop, and at 8 × 10 inches the cover now prints at over 500 dpi.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'album-cover',
    kind: 'design',
    title: msg('An album cover'),
    request: msg(
      'Our band SALT STATIC needs the cover for the new record, Low Tide Hymns. Use this portrait, make it graphic: two-tone, a printed texture, bold type, square for the streaming services and the vinyl.',
    ),
    width: 1080,
    height: 1080,
    widest: 1.0,
    credit: [
      {
        by: 'Jeremie Aubut',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/mXu1SpzHq6w',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the portrait'),
        say: msg(
          'Opening the portrait: a man in profile, white roll-neck, against a plain white wall.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Square'),
        say: msg(
          'Cropped square for the streaming services and the sleeve, with room above his head and his shoulders running off the bottom edge.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Two-tone'),
        say: msg(
          "A gradient map turns the photo into the record's colours: deep navy in the shadows, a hot coral through the middle and pale peach in the light.",
        ),
        tool: 'add_layer · gradient-map',
      },
      {
        name: msg('A printed backdrop'),
        say: msg(
          'The white wall becomes solid coral with a fine halftone of darker dots on its own layer, masked to the background so he stays clean, like a screen-printed sleeve.',
        ),
        tool: 'add_layer · fill, pattern, set_values, layer',
      },
      {
        name: msg('A low sun'),
        say: msg(
          "A big mustard sun goes behind his head on the background's mask, so his profile cuts across it.",
        ),
        tool: 'add_layer · shape, set_values, layer',
      },
      {
        name: msg('Bold type'),
        say: msg(
          "The band's name goes over the top of the sun in Anton, a tall condensed face, bent into an arc that follows the circle, in the navy of his hair; the record's title sits small and widely spaced in the corner.",
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Print grain'),
        say: msg(
          'Fine grain over everything, so the flat colours feel printed on a sleeve rather than drawn on a screen.',
        ),
        tool: 'add_layer · grain',
      },
      {
        name: msg('Check the cover'),
        say: msg('Checking it in numbers before it goes out.'),
        tool: 'check',
      },
      {
        name: msg('Look: two lines to move'),
        say: msg(
          "The check found the band's name 2.5% from the top edge, too close for a sleeve's trim, so it comes down a little; and the small title at 2.9:1 against the dots, so it turns cream, a touch larger, into the clear corner on the right. The name crossing the sun is meant.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('Big enough for the stores'),
        say: msg(
          'Distributors ask for at least 3000 × 3000 px; the photo is 2400. The upscale model draws it twice as large with real detail, and the type and dots are drawn again at the new size.',
        ),
        tool: 'add_layer · upscale',
      },
      {
        name: msg('Check again'),
        say: msg(
          'Checked again: the name clears the edge, the title reads in its corner, and at 4800 px the cover prints at 400 dpi on a 12-inch sleeve. The only thing left is the name over the sun, which is the design.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'magazine-spread',
    kind: 'design',
    title: msg('A home magazine spread'),
    request: msg(
      "We're Quiet Rooms, a small home magazine. Lay out a two-page A4 spread for this flat in Lisbon: the photo on the left page, the story on the right, colors taken from the room. It goes to print, so a PDF.",
    ),
    width: 1080,
    height: 764,
    widest: 1.41,
    credit: [
      {
        by: 'Puscas Adryan',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/2cfj0Y5ch00',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('The spread'),
        say: msg(
          "Two A4 pages side by side at 200 ppi, named 48 and 49, on a warm paper color. The room's photo fills page 48 to the edges.",
        ),
        tool: 'open_file, new_canvas, guides …',
      },
      {
        name: msg('Colors from the room'),
        say: msg(
          "The eyedropper on the photo itself: the shelf's oak, the walnut of the throw's shadow, the olive of the pots, the sand of the wall, kept as four global swatches in a 'Room' group.",
        ),
        tool: 'sample, swatches',
      },
      {
        name: msg('The headline'),
        say: msg(
          "A spaced olive kicker, 'Room to breathe' in DM Serif Display, an italic standfirst in Lora, an oak rule, and folios with the photo credit on both pages.",
        ),
        tool: 'add_layer · text, shape, layer',
      },
      {
        name: msg('The story'),
        say: msg(
          'The story set in Lora, 9.7 pt on 14.5, in a first column threaded into a second, as Illustrator threads text: it runs on wherever the first one ends.',
        ),
        tool: 'add_layer · text, shape, layer',
      },
      {
        name: msg('Paragraph styles'),
        say: msg(
          "Named styles, as Photoshop's: 'Body' with space after each paragraph, 'Crosshead' in olive Montserrat capitals with room above, and a 'Lead-in' character style on the opening words.",
        ),
        tool: 'swatches',
      },
      {
        name: msg('Pull quote'),
        say: msg(
          "Her line, in olive DM Serif, set into the second column with Text Wrap: the story's lines step around it.",
        ),
        tool: 'add_layer · text, layer',
      },
      {
        name: msg('Look again'),
        say: msg(
          "Looking at the page: 'A corner for reading' was stranded at the foot of the first column, its paragraph in the next. The column made a line shorter carries the heading over; the quote's box fitted to its two lines.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('Check'),
        say: msg(
          'Checked by its numbers: nothing past its frame, nothing over the type, every line readable on its paper.',
        ),
        tool: 'check',
      },
      {
        name: msg('Print PDF'),
        say: msg(
          'Exported as a PDF of two A4 pages, 210 × 297 mm, one per artboard: the type as vector outlines, the photo at full resolution.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'volt-3d',
    kind: 'design',
    title: msg('A 3D esports logo'),
    request: msg(
      'Our esports team VOLT needs a logo: a shield with a lightning bolt and the name, then a 3D version with a glow for the stream overlay. Give me the overlay as a PNG with a clear background.',
    ),
    width: 2160,
    height: 2160,
    widest: 1.0,
    credit: 'no photo',
    steps: [
      {
        name: msg('A clear canvas'),
        say: msg(
          'A 2160 px square with a clear background, so the overlay file can sit over any stream.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('The flat logo'),
        say: msg(
          'First the flat logo: a heater shield drawn with the pen in electric blue with a silver rim (the shield grown evenly all round, under it), a yellow bolt with a dark edge across it, and VOLT in Anton italic on a slanted banner at its foot. A navy backdrop behind, only to judge it on.',
        ),
        tool: 'add_layer · board, shape, path, text, path_ops, set_values, layer',
      },
      {
        name: msg('Into 3D'),
        say: msg(
          '3D and Materials: the silver rim extruded with a rounded bevel, the blue shield and the bolt mapped onto its front with Map Art, so both stay their own editable shapes. The banner is extruded with a classic bevel and VOLT mapped onto it, italic kept, at the same turn and light, so they read as one object.',
        ),
        tool: 'group_into_layer, set_hidden, set_values',
      },
      {
        name: msg('Glow'),
        say: msg(
          'The badge and the name go into one layer, Logo, and it gets an electric-blue outer glow: pale blue at the edge, deeper blue, then clear. At normal blend, so in the overlay file it stays a light of its own over the stream.',
        ),
        tool: 'group_into_layer, set_values',
      },
      {
        name: msg('Check it'),
        say: msg(
          "Checked by its numbers: nothing is cut off at the edges. The one overlap it names is the banner over the shield's foot, which is the design: the name crosses the tip as a badge's ribbon does. The logo sits in the middle of the square with room for the glow.",
        ),
        tool: 'check',
      },
      {
        name: msg('Backdrop off'),
        say: msg(
          'The navy backdrop was only there to judge the logo on; it is hidden, so what is left is the logo and its glow on clear.',
        ),
        tool: 'set_hidden',
      },
      {
        name: msg('Overlay file'),
        say: msg(
          "Saved as a PNG with a clear background, 2160 px square: the 3D faces, the bevels and the glow's soft edge kept, ready to drop over the stream.",
        ),
        tool: 'add_layer · encode, export',
      },
    ],
  },
  {
    id: 'takeout-box',
    kind: 'design',
    title: msg('The brand on a takeout box'),
    request: msg(
      'Our noodle bar Kettle & Knot is launching takeaway. Put the brand on this plain kraft box so it looks printed, front and side, for the menu site and to show the printer.',
    ),
    width: 864,
    height: 1080,
    widest: 1.5,
    credit: [
      {
        by: 'Kelly Sikkema',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/5R5Trsu1aIM',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the box'),
        say: msg(
          'Opening your photo: a plain kraft takeout box with a wire handle, shot on a pale grey table, the front face turned to us and one side in shade.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('The front label'),
        say: msg(
          "The label is laid out flat on one spot of the picture, the shape of the front face: a red seal with K&K, the name in Oswald, the line and the year small under it. Then that spot, the layer's own area as in a smart object, is pinned to the face's four corners in perspective, and the layer multiplies onto the kraft so the board's fibres and shading show through the ink.",
        ),
        tool: 'add_layer · board, text, shape, set_values, reshape …',
      },
      {
        name: msg('The side'),
        say: msg(
          "The side face gets one line running up it, HOT · FRESH · HAND-PULLED, laid out the same way and pinned to that face's corners, which lean much harder away from us.",
        ),
        tool: 'add_layer · board, text, set_values, reshape …',
      },
      {
        name: msg('Warm it'),
        say: msg(
          'The table and wall lean cold blue next to the kraft, so I warm the whole picture a little and lift the contrast so the box reads as the warm thing in a calm room.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Crop for the menu'),
        say: msg(
          "Then a 4:5 crop round the box for the menu site's product tiles. The labels stay on the box's faces: the crop changes the frame, not where they sit.",
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Check it'),
        say: msg(
          "I check the result by its numbers, reading each line where it lands on the box. Nothing overlaps and the name reads, but the small lines don't: the red tagline is only 1.3:1 on this mid-brown kraft, the year 3.4:1, the side line 2.8:1. Small red type on kraft is the classic trap; on press it would come out muddy.",
        ),
        tool: 'check',
      },
      {
        name: msg('Fix the small lines'),
        say: msg(
          'On kraft, small type needs the darkest ink and a little more size. The tagline and the year move to the near-black ink of the name, set in its condensed face and larger, so they read without crowding it, and the side line goes to the same ink. Red stays only on the seal, which is big enough to carry it.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Check again'),
        say: msg(
          'Checked again: every line now reads where it sits on the box, and nothing overlaps or crowds the edges of the faces. The labels are still live type on their own layers, flat as designed, so the artwork can go to the printer as it is.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'ink-poster',
    kind: 'design',
    title: msg('A pencil portrait as a tour poster'),
    request: msg(
      'This is my pencil portrait. Our band wants it as the tour poster, screen printed in three inks, and the printer needs a vector file. Keep it looking like my drawing.',
    ),
    width: 864,
    height: 1080,
    widest: 1.23,
    credit: [
      {
        by: 'Andrés Gómez',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/RP7cgKNW2-g',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the scan'),
        say: msg(
          'Opening your scan: a shaded pencil portrait on a sketchbook page, photographed at an angle, with the rings at the top and a grey cast on the paper.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Straighten the page'),
        say: msg(
          "The page leans about 8°. I level it along the sketchbook's top edge, as with the ruler tool, and crop off the empty corners the turn leaves.",
        ),
        tool: 'straighten',
      },
      {
        name: msg('Crop to the drawing'),
        say: msg(
          'A square crop round the portrait, losing the rings and the page edge; the hair runs off the sides, as it will on the poster.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Poster shape'),
        say: msg(
          "Then the poster's shape: the canvas grows to 4:5 below the drawing, leaving a band of paper at the foot for the band's name and the date.",
        ),
        tool: 'canvas_size',
      },
      {
        name: msg('Clean the scan'),
        say: msg(
          "Before tracing, the scan becomes clean ink on white: the paper's grey taken out, the paper set to white and the pencil darker, and the pencil's grain smoothed so the trace follows your strokes instead of every speck of graphite.",
        ),
        tool: 'add_layer · black-white, levels, median',
      },
      {
        name: msg('Trace to vector'),
        say: msg(
          "Image Trace turns the drawing into flat vector shapes in four tones, paper, light, mid and dark, one compound path each, the way a screen printer separates a drawing into inks. The strokes keep the drawing's hand.",
        ),
        tool: 'trace',
      },
      {
        name: msg('Paper is the stock'),
        say: msg(
          "The paper isn't an ink, so I take the traced paper shape out and put a cream stock color under the drawing as its own layer: the file now holds only the inks, over the paper they print on.",
        ),
        tool: 'remove, add_layer · fill, move …',
      },
      {
        name: msg('Three inks'),
        say: msg(
          'Recolor Artwork maps the light, mid and dark tones to three inks, coral, deep teal and navy, so the poster prints as three screens on cream stock.',
        ),
        tool: 'recolor',
      },
      {
        name: msg('The type'),
        say: msg(
          'In the band at the foot: SALT STATIC in Anton, wide-spaced in the navy ink, and the tour line under it in Montserrat in the teal, so the type prints with the same screens and adds no fourth ink.',
        ),
        tool: 'add_layer · board, text, layer',
      },
      {
        name: msg('Check it'),
        say: msg(
          'Checked by its numbers: the type sits clear of the drawing and the edges, both lines read on the cream, and the only colors are the stock and the three inks.',
        ),
        tool: 'check',
      },
      {
        name: msg('Vector file for the printer'),
        say: msg(
          'The printer gets a PDF/X-4 with no pixels in it: the stock, the three inks and the type are all vector paths, so it prints sharp at any poster size from this one file, and each ink is a flat color to separate onto its own screen.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'quiet-woods',
    kind: 'design',
    title: msg('A double-exposure book cover'),
    request: msg(
      'Design the cover for our novel The Quiet Woods: a double exposure of this profile portrait and the misty forest, on a pale paper cover, the title in a quiet serif.',
    ),
    width: 1728,
    height: 2160,
    widest: 1.5,
    credit: [
      {
        by: 'Kyle Glenn',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/SrASYZZpyjw',
        license: 'unsplash',
      },
      {
        by: 'Noah Blaine Clark',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/iU04dYsP810',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('Open the portrait'),
        say: msg(
          'Opening the profile portrait: black and white, her hair long and dark against a grey wall.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Open the forest'),
        say: msg(
          'Opening the misty forest: dark pines rising out of low cloud. It goes inside her silhouette.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Pale paper'),
        say: msg(
          "The grey wall becomes the cover's pale paper: a cream fill on a layer masked to everywhere she is not, her silhouette from the subject model turned inside out. Round her hair its edge is worked out again strand by strand with Select and Mask, so no grey of the old wall is left as a glow round her head; on the light sweater against the light wall it is left as the model drew it.",
        ),
        tool: 'add_layer · board, fill, select_area, selection',
      },
      {
        name: msg('The forest inside her'),
        say: msg(
          'The forest goes in turned round, so its tall dark pines stand in her hair and the mist drifts toward her face. Its layer screens it over her: her dark hair shows the forest, her light skin stays. Its live mask is her silhouette from the subject model, minus her face from the people model, so her profile stays clear.',
        ),
        tool: 'add_layer · image, reshape, set_values, select_area',
      },
      {
        name: msg('Fade into the paper'),
        say: msg(
          'Her sweater and the ends of her hair dissolve downward into the paper: the same cream on a layer whose mask is a gradient, full at the foot and gone by the top of her sweater, so the figure floats on the cover.',
        ),
        tool: 'add_layer · board, fill',
      },
      {
        name: msg('One palette'),
        say: msg(
          'A colour grade ties the two photos into one: deep pine green in the shadows, a soft moss in the midtones and a warm cream in the highlights, matching the paper.',
        ),
        tool: 'add_layer · color-grading',
      },
      {
        name: msg('Set the title'),
        say: msg(
          'The title goes in the open paper above her head in Cormorant Garamond, a light serif that keeps the cover quiet, the same deep green as the pines; A NOVEL sits small and widely spaced at the foot.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the cover'),
        say: msg(
          "A last look: both lines of type sit inside the cover on the open paper and read clearly. The check notes the forest's box under the title, but the forest only shows inside her; and it points at three edges in her hair, which up close are the pines themselves showing through it, with no grey rim where she meets the paper.",
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'harbour-flyer',
    kind: 'design',
    title: msg('A concert flyer for print'),
    request: msg(
      "We run a free summer concert at the old pier lighthouse. Make an A5 flyer for the print shop with this photo: the name big, the date, the line-up and the details in two columns, and a 'free entry' badge. They want a PDF/X-4 with 3 mm bleed.",
    ),
    width: 1540,
    height: 2160,
    widest: 0.71,
    credit: [
      {
        by: 'conner bowe',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/JOXBKxiZEU8',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('The page and the photo'),
        say: msg(
          'An A5 page at 300 ppi with 3 mm bleed on every side, a two-column grid 8 mm inside the trim, and the lighthouse photo placed in a frame that runs out to the bleed at the top.',
        ),
        tool: 'open_file, new_canvas, guides …',
      },
      {
        name: msg('The name and the date'),
        say: msg(
          'The name set big in Playfair Display, deep navy against the pale sky; a spaced kicker above it; the date, time and place in Montserrat capitals under the photo, with a short amber rule.',
        ),
        tool: 'add_layer · text, shape, layer',
      },
      {
        name: msg('The story in two columns'),
        say: msg(
          'The copy as one story in Lora: it fills the left column and runs on into the right one (threaded text). The line-up sits on a tab stop, so the acts line up after their bold times and a line that wraps hangs under its act.',
        ),
        tool: 'add_layer · text, shape, layer',
      },
      {
        name: msg('The badge'),
        say: msg(
          "A round amber 'Free entry' badge on the photo, in the open water left of the pier, tilted a little like a sticker, so it leaves the type alone.",
        ),
        tool: 'add_layer · shape, text, layer',
      },
      {
        name: msg('The foot'),
        say: msg(
          'A navy band out to the bleed at the foot, with the address and what to know in one line.',
        ),
        tool: 'add_layer · shape, text, layer',
      },
      {
        name: msg('No word alone'),
        say: msg(
          "Looked at the columns: two paragraphs end on one word alone, 'lamp.' and 'crew.'. Their last words are set to No Break, so each takes its neighbours down to the last line with it.",
        ),
        tool: 'text_style',
      },
      {
        name: msg('Check it'),
        say: msg(
          'Checked by its numbers: the whole story fits its two columns, nothing runs off the page or into the bleed, and the type reads clearly on its ground. Nothing to fix.',
        ),
        tool: 'check',
      },
      {
        name: msg('PDF/X-4 for the printer'),
        say: msg(
          'Saved as PDF/X-4: the type and shapes as vectors, the photo as an image, sRGB with the output intent set, the trim box 3 mm inside the bleed.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'campaign-sets',
    kind: 'design',
    title: msg('One post per trip'),
    request: msg(
      "We're a small travel company, Wander Lines. Our spring campaign needs one Instagram post per trip: Paris, the desert, the forest cabins and the city nights, each with its own photo, name and price. Same design for all four, and check they all read well.",
    ),
    width: 864,
    height: 1080,
    widest: 0.8,
    credit: [
      {
        by: 'Kamilla Isalieva',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/2-RqGgckAI8',
        license: 'unsplash',
      },
      {
        by: 'Maxence Amé',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/q-SVTxLkFUk',
        license: 'unsplash',
      },
      {
        by: 'Kyle Glenn',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/SrASYZZpyjw',
        license: 'unsplash',
      },
      {
        by: 'Hiep Duong',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/Z0aBm6359Oo',
        license: 'unsplash',
      },
    ],
    steps: [
      {
        name: msg('The template'),
        say: msg(
          "A 1080 × 1350 post: the trip's photo over the top two thirds, fading into a navy panel for the words. The four trip photos are opened beside it.",
        ),
        tool: 'open_file, new_canvas, add_layer · image, shape …',
      },
      {
        name: msg('The words'),
        say: msg(
          "The brand in spaced capitals at the top; on the panel a sun-yellow kicker, the trip's name in DM Serif Display, the price line, and a yellow 'Book by 31 May' button.",
        ),
        tool: 'add_layer · text, shape, layer',
      },
      {
        name: msg('Make it a template'),
        say: msg(
          "Three variables, as Photoshop's Image › Variables: the photo is a picture variable, the name and price text variables. Your trip sheet pasted in makes a data set a row; here the desert one is applied.",
        ),
        tool: 'variables',
      },
      {
        name: msg('Check every version'),
        say: msg(
          'Each data set applied in turn and checked by its numbers: on three of the four the white brand name sits on a bright sky, at 1.2 to 2 to 1 contrast, too faint to read.',
        ),
        tool: 'variables, check',
      },
      {
        name: msg('Shade the name'),
        say: msg(
          'A soft navy shade down from the top edge, under the brand and over the photo, the same in every version: the sky still shows through it.',
        ),
        tool: 'add_layer · shape, layer, move',
      },
      {
        name: msg('Check again'),
        say: msg(
          'All four versions checked again: nothing to fix, every line of type reads on its photo.',
        ),
        tool: 'variables, check',
      },
      {
        name: msg('One post per trip'),
        say: msg(
          'Exported as Data Sets as Files: four 1080 × 1350 PNGs in one ZIP, one per trip, each named after its data set.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'coffee-year',
    kind: 'design',
    title: msg('A year in coffee, in charts'),
    request: msg(
      "Here are our 2026 numbers from the spreadsheet: 184,250 cups in total, cups by month, where the beans came from, and oat milk's share by quarter. Make an Instagram infographic for our year in coffee, in our colors: espresso brown, burnt orange and teal on cream.",
    ),
    width: 864,
    height: 1080,
    widest: 0.8,
    credit: 'no photo',
    steps: [
      {
        name: msg('A post to fill'),
        say: msg(
          "An Instagram portrait post, 1080 × 1350, on a warm cream like the cafés' cups.",
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('Title'),
        say: msg(
          "OUR 2026 IN COFFEE in Archivo Black across the top, the roaster's name under it in wide-spaced burnt orange, and the handle at the foot.",
        ),
        tool: 'add_layer · board, text, graph, layer',
      },
      {
        name: msg('The big number'),
        say: msg(
          "The year's headline number first, 184,250 in burnt orange as large as the width allows, with what it counts beside it.",
        ),
        tool: 'add_layer · board, text, graph, layer',
      },
      {
        name: msg('Cups a month'),
        say: msg(
          'The months go in as a column graph straight from the pasted sheet: a value over every column, written as typed, so September reads 16.0 like the rest, and the axis in four even steps.',
        ),
        tool: 'add_layer · board, text, graph, layer',
      },
      {
        name: msg('Where the beans came from'),
        say: msg(
          "The origins as a pie in the brand's colors, each share written on its wedge; on the dark brown and teal wedges the numbers turn white so they read.",
        ),
        tool: 'add_layer · board, text, graph, layer',
      },
      {
        name: msg('Oat milk'),
        say: msg(
          "Oat milk's share as a teal line rising quarter by quarter, its axis set by hand from 0 to 40% so the climb isn't exaggerated.",
        ),
        tool: 'add_layer · board, text, graph, layer',
      },
      {
        name: msg('Check it'),
        say: msg(
          'Checked by its numbers: nothing runs out of its box or crowds an edge and nothing covers anything, but four small lines are too faint for their size: the orange roaster line reads at 3:1 and the grey section labels at 4.4:1, where small type needs 4.5:1.',
        ),
        tool: 'check',
      },
      {
        name: msg('Deepen the small type'),
        say: msg(
          'The lines the check named go a shade deeper in the same families: the orange line to a deep rust (5:1), the labels to a darker taupe (5.2:1). The big number keeps its bright orange; at its size 3:1 is plenty.',
        ),
        tool: 'check, set_values',
      },
      {
        name: msg('Check again'),
        say: msg(
          "Checked again: no findings. Every word reads on the cream, the graphs' numbers included.",
        ),
        tool: 'check',
      },
      {
        name: msg('Ready to post'),
        say: msg(
          "Saved at 1080 × 1350, Instagram's own portrait size, so it is posted as it is, not scaled.",
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'noodle-pattern',
    kind: 'design',
    title: msg('A repeat pattern for takeout paper'),
    request: msg(
      'Kettle & Knot needs a repeat pattern for its takeout paper and tote bags: little bowls of noodles, chopsticks, star anise, in our red, ink and kraft. Cream paper for the takeout, the colors reversed for the totes. The printer wants a seamless tile of each at 300 ppi.',
    ),
    width: 2160,
    height: 1045,
    widest: 2.07,
    credit: 'no photo',
    steps: [
      {
        name: msg('Two tiles'),
        say: msg(
          'Two 2400 px square pages with a gap between them, one per colorway; at 300 ppi each is an 8-inch tile.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('The motif'),
        say: msg(
          "The motif, drawn in vector: two red bowls cut from circles, a big one and a small one turned the other way so the repeat doesn't march in rows, each with chopsticks lifting wavy noodles and a curl of steam, and star anise, scallion rings and dots spread round them. It all sits inside a 600 px square of the paper's color, so one repeat is exactly that square and nothing is cut at its edge.",
        ),
        tool: 'add_layer · board, shape, path, layer, combine_shapes …',
      },
      {
        name: msg('Reverse colorway'),
        say: msg(
          'For the totes, a copy on the second page with Recolor Artwork swapping red and cream: cream bowls on red, the ink and kraft kept.',
        ),
        tool: 'layer, transform, recolor',
      },
      {
        name: msg('Make the patterns'),
        say: msg(
          'Each motif becomes a pattern swatch and fills its page, tiled brick by row, half a tile along, so the big bowls never stack in columns. 2400 px holds four repeats across and four rows down, two full brick periods, so each page tiles seamlessly.',
        ),
        tool: 'swatches, remove, add_layer · shape …',
      },
      {
        name: msg('Name and resolution'),
        say: msg(
          'Each page is named for its colorway and the document is set to 300 ppi, so the files say they are 8 inches square.',
        ),
        tool: 'artboards, guides',
      },
      {
        name: msg('Check it'),
        say: msg(
          "Checked by its numbers: no findings, and only the brand's red, cream, ink and kraft in the pages, with the grey of the gap between them.",
        ),
        tool: 'check',
      },
      {
        name: msg('Tiles for the printer'),
        say: msg(
          'One export gives both tiles, a 2400 × 2400 PNG per colorway at 300 ppi. Measured: each repeats pixel for pixel every 600 px across and 1200 px down, and its right edge runs on into its left, its bottom into its top, so it tiles with no seam at any size the printer runs.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'shop-listing',
    kind: 'photos',
    title: msg('Shop photos on white'),
    request: msg(
      'I sell handmade mugs online as Hearth & Glaze. These are three phone shots on my table at home. The marketplace wants square photos on pure white, the product about 85% of the frame. Make all three match, and set it up so I can do the next batch myself.',
    ),
    width: 2160,
    height: 720,
    widest: 3.0,
    credit: [
      {
        by: 'Annie Spratt',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/n42ogaQn32o',
        license: 'unsplash',
      },
      {
        by: 'Maria Cortes',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/sLXRjF-btew',
        license: 'unsplash',
      },
      {
        by: 'John Forson',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/cmQ13SkCZmc',
        license: 'unsplash',
      },
    ],
    compare: true,
    steps: [
      {
        name: msg('The shots'),
        say: msg(
          'The three mugs opened, and a line-up sheet beside them that shows each listing photo as it changes: wood tables, a plant, a wall, all at different sizes.',
        ),
        tool: 'open_file, new_canvas, add_layer · image',
      },
      {
        name: msg('Record: start'),
        say: msg(
          "An action named 'Shop listing, white' starts recording on the speckled mug: every edit from here is kept as a step to play on the other photos and on the next batch.",
        ),
        tool: 'actions',
      },
      {
        name: msg('Onto white'),
        say: msg(
          "The on-device model finds the mug, looking again up close since it is small in the shot, and fills everything else with pure white. Its edge is snapped to the photo's own edges and cleaned of the old background, so the rim and handle come out clean; a soft contact shadow keeps it standing.",
        ),
        tool: 'add_layer · cutout',
      },
      {
        name: msg('Square, 85%'),
        say: msg(
          'Center subject makes the frame a square around the mug with a 7.5% margin on every side, so the mug fills 85% of it, standing on the bottom margin so every mug sits on the same line.',
        ),
        tool: 'add_layer · framing',
      },
      {
        name: msg('Sharp at full size'),
        say: msg(
          "Framed tight, this phone shot is only 955 px square. Upscale 2× runs on the device and draws real glaze and speckle detail, so the 2000 px listing isn't a blur.",
        ),
        tool: 'add_layer · upscale',
      },
      {
        name: msg('Keep the action'),
        say: msg(
          'Recording stopped: the action keeps three steps, Cutout, Center subject and Upscale, on this device for every batch to come.',
        ),
        tool: 'actions',
      },
      {
        name: msg('Play it on the rest'),
        say: msg(
          'The action played on the floral and the black mug, each one edit you can undo. The model finds each mug, so the same three steps fit three different photos.',
        ),
        tool: 'actions',
      },
      {
        name: msg('Check the white'),
        say: msg(
          'Measured, not eyeballed: every corner and side of all three reads #ffffff, 255 255 255. Only the middle of the bottom edge reads 254, where the soft shadow under the mug fades out, which marketplaces allow.',
        ),
        tool: 'sample',
      },
      {
        name: msg('Listing files'),
        say: msg(
          'Exported the three mugs the same way: 2000 × 2000 JPEG, sRGB, sharpened for screen, named hearth-glaze-01 to 03, in one ZIP.',
        ),
        tool: 'export_photos',
      },
    ],
  },
  {
    id: 'wedding-book',
    kind: 'photos',
    title: msg('A wedding album'),
    request: msg(
      'I shoot weddings. These are my four favourite frames from this season, from four different couples. Give them one signature look so they sit together, credit them to my studio, Juno Park Photography, and lay them out as a square photo book I can send to the lab.',
    ),
    width: 2160,
    height: 600,
    widest: 3.6,
    credit: [
      {
        by: 'Jakob Owens',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/mLIurLmSRAY',
        license: 'unsplash',
      },
      {
        by: 'Jakob Owens',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/SiniLJkXhMc',
        license: 'unsplash',
      },
      {
        by: 'Ben Atkins',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/B4qVLPOvZzc',
        license: 'unsplash',
      },
      {
        by: 'Ben Atkins',
        from: 'Unsplash',
        url: 'https://unsplash.com/photos/D36BWP11w0Y',
        license: 'unsplash',
      },
    ],
    compare: true,
    steps: [
      {
        name: msg('The four picks'),
        say: msg(
          'Opening the four frames from the shoot folder, and a proof sheet that places each one as a live image, so the whole set is seen together as the look goes on.',
        ),
        tool: 'open_file, new_canvas, add_layer · image',
      },
      {
        name: msg('Base on the manor'),
        say: msg(
          'The look is built on the manor frame, the most neutral light of the four: the Portraits profile for skin, contrast eased, highlights brought down to keep the lace, shadows opened, and the blacks lifted for a soft matte film finish.',
        ),
        tool: 'add_layer · adjust, tone',
      },
      {
        name: msg('The color'),
        say: msg(
          'Color mixer: greens turned toward olive and quieted, yellows and blues held back, so lawns and trees stop shouting. Color grading: cool teal in the shadows, warm cream in the highlights, a touch of warmth through the midtones.',
        ),
        tool: 'add_layer · mixer, color-grading',
      },
      {
        name: msg('The finish'),
        say: msg(
          'A soft rounded vignette to hold the eye on the couple, and fine gray grain, as film would leave it.',
        ),
        tool: 'add_layer · vignette, grain',
      },
      {
        name: msg('Sync the set'),
        say: msg(
          'Sync Settings from the manor frame to the other three: profile, tone, presence, white balance, color and effects, never the crop. Each photo takes it as its own change, one undo each.',
        ),
        tool: 'copy_to_all_photos',
      },
      {
        name: msg('One by eye'),
        say: msg(
          "The palm frame was shot later at dusk and sits darker than the rest; on it alone, exposure up a third of the way and the shadows opened a little more, so the couple's faces read beside the others.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('Credit the studio'),
        say: msg(
          'Creator and copyright set to Juno Park Photography on all four, with keywords, so every file exported from them carries the credit.',
        ),
        tool: 'set_metadata',
      },
      {
        name: msg('The book'),
        say: msg(
          'A 12 × 12 inch square book at 300 ppi for the lab: the veil frame across the cover with the title in light italic Cormorant Garamond on the bright veil, the studio name in small tracked capitals at its foot; one photo to a page inside, on the same warm paper as the proof sheet.',
        ),
        tool: 'book_photos',
      },
      {
        name: msg('Proof the book'),
        say: msg(
          'The PDF saved beside the photos and opened back: each page comes in as it will print. Laid out as the lab will bind it, the cover on its own and then the pages as open spreads, to check the cover type, the margins and the paper colour together before it is sent.',
        ),
        tool: 'open_file, new_canvas, add_layer · image, set_values',
      },
    ],
  },
];

/** The samples the site shows: those not held back until recorded again. */
export const SAMPLES: readonly Sample[] = RECORDED.filter(
  (sample) => !sample.held,
);
