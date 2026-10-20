import { msg } from '@photo/editor/i18n';

import type { Sample } from './types';

/**
 * What Claude made in the desktop app, step by step, as it was recorded
 * (docs/samples.md). Each step's picture is `photo/replays/<id>/NN.webp` in
 * the assets repository. Made from the recordings; the words are as said.
 */
export const SAMPLES: readonly Sample[] = [
  {
    id: 'rooftop',
    kind: 'design',
    title: msg('Rooftop party poster'),
    request: msg(
      'Turn this into a poster for our rooftop party, Friday 24 Oct at 7 PM, Saigon.',
    ),
    width: 864,
    height: 1080,
    widest: 0.8,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening your rooftop photo.'),
        tool: 'open_file',
      },
      {
        name: msg('Crop 4:5'),
        say: msg(
          'A 4:5 poster frame first. I keep the open sky for the title and the crowd under the canopy.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Warmer evening light'),
        say: msg(
          'The light is already golden. I warm it a little more and lift the colors, so it feels like the party starts at sunset.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Title: Rooftop Party'),
        say: msg("Now the party's name, big, up in the open sky."),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check: title on the sky'),
        say: msg(
          'Checked it: the cream title nearly vanishes into the bright sky.',
        ),
        tool: 'check',
      },
      {
        name: msg('Shade from the top'),
        say: msg(
          'A dark shade from the top of the sky, so a light title can read on it.',
        ),
        tool: 'add_layer · gradient',
      },
      {
        name: msg('Shade falls from the top'),
        say: msg(
          'It came in from the side. I turn it to fall straight from the top and soften it, so the skyline still glows.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Shade under the title'),
        say: msg(
          'The shade went on top of the title. I move it under, so the name sits on the dark.',
        ),
        tool: 'move',
      },
      {
        name: msg('Date: Friday 24 Oct, 7 PM'),
        say: msg(
          'The date under it, small and calm, in the warm color of the canopy.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Place: Saigon'),
        say: msg("And the city, a touch bigger, in the title's cream."),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check again: all clear'),
        say: msg(
          'Checked once more: the title reads now, and nothing touches the edges. Done.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'spring-menu',
    kind: 'design',
    title: msg('Spring menu card'),
    request: msg(
      'A spring menu card for our café: five dishes with prices, warm and simple.',
    ),
    width: 1080,
    height: 720,
    widest: 1.5,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg(
          'Opening the table photo: flowers and a wooden bowl on the left, utensils on the right.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Softer, warmer light'),
        say: msg(
          'Lifting the light a little and warming it, so it reads as a spring morning.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('A paper card for the menu'),
        say: msg(
          'A cream card over the busy right side, where the menu will sit. The flowers stay in view.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('Title: Spring Menu'),
        say: msg('The title in a soft serif, dark brown like the wood.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Five dishes'),
        say: msg('The five dishes, one per line, with room between them.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Prices'),
        say: msg('Prices in their own column on the right, on the same lines.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the card'),
        say: msg(
          'Checking the card: everything fits, but the light green prices are a little faint on the paper.',
        ),
        tool: 'check',
      },
      {
        name: msg('Deeper green prices'),
        say: msg('A deeper green so the prices read as clearly as the dishes.'),
        tool: 'set_values',
      },
      {
        name: msg('Check again'),
        say: msg(
          'Checked again: every line reads clearly and nothing spills off the card.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'autumn-sale',
    kind: 'design',
    title: msg('Autumn sale story'),
    request: msg(
      'An Instagram story for our autumn sale: 30% off everything this weekend.',
    ),
    width: 608,
    height: 1080,
    widest: 1.5,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening the leaves photo from the folder you gave me.'),
        tool: 'open_file',
      },
      {
        name: msg('Crop to a story'),
        say: msg(
          'A tall 9:16 story frame, centred on the big orange maple leaf.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Richer colour'),
        say: msg('A little more warmth and colour so the leaves glow.'),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Shade for the words'),
        say: msg(
          'A dark shade rising from the bottom, so the sale words can sit on the busy leaves.',
        ),
        tool: 'add_layer · gradient',
      },
      {
        name: msg('The offer: 30% off'),
        say: msg(
          'The offer itself, big and cream-coloured, in the darker lower half.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Autumn sale'),
        say: msg('What it is, in small spaced letters above the offer.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('When: this weekend'),
        say: msg(
          'When, right under the offer: this weekend only, on everything.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the story'),
        say: msg('Checking the story: are the words readable on the leaves?'),
        tool: 'check',
      },
      {
        name: msg('Story size'),
        say: msg(
          'The crop is only 600 px wide; stories are 1080 × 1920, so I resized it to that. The words are drawn at the new size, so they stay sharp.',
        ),
        tool: 'add_layer · resize',
      },
      {
        name: msg('Check again'),
        say: msg(
          'Checked at full size: 1080 × 1920, every line readable, nothing near the edges.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'portrait',
    kind: 'photo',
    title: msg('Moody black-and-white portrait'),
    request: msg(
      'Make this portrait black and white and moody, but keep the face soft and bright.',
    ),
    width: 720,
    height: 1080,
    widest: 0.667,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg(
          'Opening the portrait. Hard window light from the left, a warm wall behind.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Black & white, skin kept light'),
        say: msg(
          'Black and white, choosing how light each color turns. Skin is mostly red and yellow, so I lift those and the face stays bright.',
        ),
        tool: 'add_layer · black-white',
      },
      {
        name: msg('Deeper shadows, calmer window'),
        say: msg(
          'For the mood: the bright window comes down, and the shadow side of the room goes deeper.',
        ),
        tool: 'add_layer · tone',
      },
      {
        name: msg('Edges fall away'),
        say: msg('A soft vignette, so the eye goes to the face first.'),
        tool: 'add_layer · vignette',
      },
      {
        name: msg('Look closer at the face'),
        say: msg(
          'A closer look at the face: the skin stays light and smooth, the glasses keep their edge.',
        ),
        tool: 'render_photo',
      },
    ],
  },
  {
    id: 'ring-logo',
    kind: 'design',
    title: msg('Bakery ring logo'),
    request: msg(
      'A round logo for our bakery, Hearth & Crumb: simple, and it has to work in one colour.',
    ),
    width: 1080,
    height: 1080,
    widest: 1.0,
    steps: [
      {
        name: msg('A blank square'),
        say: msg(
          'A 1080 × 1080 square on warm cream, the colour of flour and paper bags.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('The ring'),
        say: msg(
          'One bold ring in dark brown: the shape people will remember.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('A fine inner ring'),
        say: msg('A thin ring just inside, like the edge of a stamp.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The name'),
        say: msg('The name across the middle in a warm serif.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('A small star above'),
        say: msg(
          'A small eight-point star above the name, a spark from the oven.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('What it is'),
        say: msg('BAKERY in small spaced capitals under the name.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the logo'),
        say: msg(
          'Checking the logo: everything inside the ring, nothing touching, clear contrast.',
        ),
        tool: 'check',
      },
      {
        name: msg('As a vector file'),
        say: msg(
          'Saved as SVG: the rings, the star and the lettering are all vector shapes, so a printer can scale it to any size in one colour.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'jazz-ticket',
    kind: 'design',
    title: msg('Jazz night ticket'),
    request: msg(
      'A ticket for our jazz night at The Blue Room: Friday 14 November, doors at 8, £12, with a tear-off stub.',
    ),
    width: 1080,
    height: 410,
    widest: 2.634,
    steps: [
      {
        name: msg('A ticket-shaped canvas'),
        say: msg(
          'A long 2000 × 760 canvas in deep night blue, the shape of a ticket.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('A gold record'),
        say: msg(
          'A gold disc on the right of the main part, like a record or a spotlight: the one picture the ticket needs.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg("The record's grooves"),
        say: msg(
          'A thin dark ring for the grooves, so the disc starts to read as a record.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The centre hole'),
        say: msg(
          "A small hole in the middle, in the ticket's blue, finishes the record.",
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('Title: Jazz Night'),
        say: msg('The title big on the left in tall cream capitals.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Where'),
        say: msg('The venue under the title, in gold to tie it to the record.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('When'),
        say: msg('The day and the doors on one line below.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('Try to line up the left edge'),
        say: msg(
          "The venue line starts further in. Align says the three boxes already share a left edge, so the gap is inside the venue's box.",
        ),
        tool: 'align',
      },
      {
        name: msg('Fit the box to the words'),
        say: msg(
          "The venue's letters sat centred in a box wider than they are; narrowing the box to the words brings them to the shared edge.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('The tear line'),
        say: msg('A dotted line across the ticket where the stub tears off.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The price on the stub'),
        say: msg(
          'The price big on the stub, in gold, so the door staff see it at a glance.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Admit one'),
        say: msg(
          'ADMIT ONE under the price, small and spaced, as tickets say it.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check the ticket'),
        say: msg(
          'Checking the ticket: words readable, nothing crossing the tear line or the edges.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'backpack',
    kind: 'photo',
    title: msg('Store listing photo'),
    request: msg(
      'Make this backpack photo a store listing: pure white background, the bag centred, 4:5 for the shop.',
    ),
    width: 864,
    height: 1080,
    widest: 0.8,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening your backpack photo.'),
        tool: 'open_file',
      },
      {
        name: msg('Background to white'),
        say: msg(
          'The model finds the backpack and turns everything around it pure white. A soft shadow underneath keeps it standing, not floating.',
        ),
        tool: 'add_layer · cutout',
      },
      {
        name: msg('Centre it, 4:5'),
        say: msg(
          'Now a 4:5 frame around the bag, with the same white margin on every side, so it sits in the middle like the rest of the shop.',
        ),
        tool: 'add_layer · framing',
      },
      {
        name: msg('Check: the white and the edges'),
        say: msg(
          'Checked the colours: the corners are pure white, but the shadow runs into the bottom edge, so it looks cut off.',
        ),
        tool: 'sample',
      },
      {
        name: msg('More room below'),
        say: msg(
          'A wider margin gives the shadow room to fade out before the edge.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Check again: still grey below'),
        say: msg(
          'Still grey at the very bottom: the shadow itself spreads too far, so more margin alone does not fix it.',
        ),
        tool: 'sample',
      },
      {
        name: msg('A tighter shadow'),
        say: msg(
          'A tighter, crisper shadow: it still grounds the bag but fades out well before the edge.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Check again: all clear'),
        say: msg(
          'Checked again: pure white all round, the bag centred, and the shadow fades out before the edge.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'headshot',
    kind: 'photo',
    title: msg('Warm LinkedIn headshot'),
    request: msg(
      'Polish my headshot for LinkedIn: natural skin, a little less orange, and a square crop.',
    ),
    width: 1080,
    height: 1080,
    widest: 1.0,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening your headshot.'),
        tool: 'open_file',
      },
      {
        name: msg('Check: the skin colour'),
        say: msg(
          'Measured the cheeks and forehead: the skin leans strongly yellow-orange (b* around 30–36), so the warmth is real, not just the light.',
        ),
        tool: 'sample',
      },
      {
        name: msg('Natural skin'),
        say: msg(
          'Found one face. Smoothing the skin naturally: blemishes and redness even out, the pores and the beard stay.',
        ),
        tool: 'reshape_face',
      },
      {
        name: msg('Less orange skin'),
        say: msg(
          "Took the orange out of the skin tone only: the skin colour itself, a little less saturated and a touch lighter. The white shirt and grey wall don't move.",
        ),
        tool: 'add_layer · point-color',
      },
      {
        name: msg('Check: skin and shirt'),
        say: msg(
          'Skin is now a natural warm tone (b* about 24). But the white shirt reads cold blue-grey, and it was like that from the start.',
        ),
        tool: 'sample',
      },
      {
        name: msg('A whiter shirt'),
        say: msg(
          'Took the blue out of the shirt only, so it reads white. The skin stays where it is.',
        ),
        tool: 'add_layer · point-color',
      },
      {
        name: msg('Check: the skin lost warmth'),
        say: msg(
          'The shirt is white now, but the skin dropped to b* 17: the shirt fix reached the skin too, and it looks grey.',
        ),
        tool: 'sample',
      },
      {
        name: msg('Narrower shirt fix'),
        say: msg(
          'Narrowed the shirt fix to colours close to the shirt, so the skin is out of its reach.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Square crop'),
        say: msg(
          'A square crop from the top of the photo, with the face in the upper middle and the shoulders in.',
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Check: the square'),
        say: msg(
          'Checked the square: 1200 × 1200, nothing clipped or crowding an edge, no blown or crushed tones, and the shirt is the whitest thing in it.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'gallery',
    kind: 'photo',
    title: msg('Clear the gallery'),
    request: msg(
      'Clear the two people on the right, so the painting has room.',
    ),
    width: 1080,
    height: 757,
    widest: 1.43,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening the gallery photo.'),
        tool: 'open_file',
      },
      {
        name: msg('Find the people'),
        say: msg(
          'Four people found, left to right. The two you want gone are 3 (the man with the leaflet) and 4 (the woman at the far right).',
        ),
        tool: 'get_scene',
      },
      {
        name: msg('Select person 3'),
        say: msg('Selecting person 3 exactly, hair and jacket included.'),
        tool: 'select_area',
      },
      {
        name: msg('Add person 4'),
        say: msg('Adding person 4 to the selection.'),
        tool: 'select_area',
      },
      {
        name: msg('A little wider'),
        say: msg(
          'Widening the selection a little so no outline is left behind.',
        ),
        tool: 'selection',
      },
      {
        name: msg('Remove them'),
        say: msg(
          'The remove model paints in what was behind them: the white wall, the bench and the stone floor.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look: something left behind'),
        say: msg(
          "Looked closer at the right: the woman's boots weren't part of her outline, so they're still standing on the floor, with a smear above them.",
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Remove the boots'),
        say: msg(
          'Removing the boots and the smear with the same model, in a box around them.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look again: two traces'),
        say: msg(
          'Closer again: the boots are gone, but her dark reflection still runs down the floor, and a faint curl of his ponytail is left on the wall.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Remove the reflection'),
        say: msg(
          'Removing the reflection, so the floor only reflects the people who are still there.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Heal the curl'),
        say: msg(
          'Healing the curl on the wall from the clean white around it.',
        ),
        tool: 'retouch',
      },
      {
        name: msg('Look: all clear'),
        say: msg(
          'Looked once more: the wall, the bench end and the floor run on clean. The right side is empty, the painting has room.',
        ),
        tool: 'render_photo',
      },
    ],
  },
  {
    id: 'alps',
    kind: 'photo',
    title: msg('Alpine postcard'),
    request: msg(
      'Turn this into a postcard: let the sunset glow, keep the grass natural, and write Greetings from the Alps on it.',
    ),
    width: 1080,
    height: 720,
    widest: 1.5,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening the lake photo.'),
        tool: 'open_file',
      },
      {
        name: msg('Check: light and colour'),
        say: msg(
          'Measured it: the photo is on the dark side (tone 35 of 100), the sunset pink is soft and the grass is a deep olive green.',
        ),
        tool: 'check',
      },
      {
        name: msg('Warm the sky'),
        say: msg(
          'A light and colour layer for the sky: warmer, more vivid, a little brighter.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Only on the sky'),
        say: msg(
          'The sky model finds the sky, so that layer only touches the sky. The grass stays as it was.',
        ),
        tool: 'select_area',
      },
      {
        name: msg('Check: the glow'),
        say: msg(
          "The sky glows now and the grass didn't move. But 2% by the sun has gone pure white, and the lake still mirrors the old, duller sky.",
        ),
        tool: 'check',
      },
      {
        name: msg("Keep the sun's colour"),
        say: msg(
          'Took the extra brightness back out of the sky layer. The glow now comes from warmth and vividness, so the sun keeps its colour.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Warm the lake'),
        say: msg(
          'A second light and colour layer for the lake, so the water mirrors the warmer sky.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg("Pick the water's colours"),
        say: msg(
          "Picking the water by its colours: the pinks, mauves and slate blues the lake reflects. Green grass doesn't match.",
        ),
        tool: 'select_area',
      },
      {
        name: msg('Only inside the lake'),
        say: msg(
          "Those colours are in the sky too, so the mask keeps only what's inside a box around the lake.",
        ),
        tool: 'select_area',
      },
      {
        name: msg('Check: water and grass'),
        say: msg(
          'Compared before and after: the lake is rosier now, matching the sky, and the grass beside it measures the same green as before.',
        ),
        tool: 'sample',
      },
      {
        name: msg('Write the greeting'),
        say: msg(
          'Greetings from the Alps in a flowing script, white, across the open sky above the peaks.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check: the postcard'),
        say: msg(
          'Checked the whole card: the greeting fits its box and reads clearly against the sky, nothing is cut at the edges, and the sun keeps its colour.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'night-market',
    kind: 'photo',
    title: msg('Night market, print-ready'),
    request: msg(
      'I want to print this street food shot at A3: make it big enough, and clean.',
    ),
    width: 1080,
    height: 667,
    widest: 1.62,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening the night market photo.'),
        tool: 'open_file',
      },
      {
        name: msg('Check: A3 print'),
        say: msg(
          'At A3 this photo would print at only 74 dpi, which looks soft. Making it 4× larger would bring it to 296 dpi.',
        ),
        tool: 'check',
      },
      {
        name: msg('Look: the blocks'),
        say: msg(
          'Up close, the face and the shirt show blocky JPEG compression and smudged detail from the night shot. A plain stretch would make those blocks 4× bigger.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Make it 4× larger'),
        say: msg(
          "The upscale model on this Mac makes it 4× larger. It draws new detail instead of stretching pixels, so the blocks don't come along.",
        ),
        tool: 'add_layer · upscale',
      },
      {
        name: msg('Look: clean, a little waxy'),
        say: msg(
          'Same spot, 4× larger: the blocks are gone and the stripes are crisp. But the skin has turned a little smooth and waxy, too clean for a night street.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('A little film grain'),
        say: msg(
          'A fine grain over the whole photo gives the skin and the dark back some texture, so it reads as a photo again, not a painting.',
        ),
        tool: 'add_layer · grain',
      },
      {
        name: msg('Check: is the grain there?'),
        say: msg(
          'Measured the cheek at full size: the texture spread is 22.1 with the grain and 22.1 without. At 4× size, that grain is too faint to do anything.',
        ),
        tool: 'sample',
      },
      {
        name: msg('More grain'),
        say: msg(
          'Raised the grain to 30, enough to give the skin texture back at print size.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Check: A3 again'),
        say: msg(
          'Checked once more: 5600 × 3456 now prints A3 at 296 dpi, close to the 300 a print shop asks for, and the cheek shows fine grain (spread 22.6) instead of wax.',
        ),
        tool: 'check',
      },
    ],
  },
  {
    id: 'badge',
    kind: 'design',
    title: msg('Coffee roaster badge'),
    request: msg(
      'A round badge for our coffee roastery, Hill & Hearth, est. 2019. Dark green and cream, as an SVG.',
    ),
    width: 1080,
    height: 1080,
    widest: 1.0,
    steps: [
      {
        name: msg('A square canvas'),
        say: msg(
          'A 1200 × 1200 canvas with a transparent background, so the badge can sit on anything.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('The green disc'),
        say: msg('A dark green disc filling the canvas, with a thin margin.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('A cream ring'),
        say: msg('A thin cream ring just inside the edge.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('A circle for the name'),
        say: msg(
          'An invisible circle for the name to run along, between the ring and the middle.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The name'),
        say: msg("The roastery's name in spaced capitals, cream on green."),
        tool: 'add_layer · text',
      },
      {
        name: msg('Run it round the circle'),
        say: msg(
          "Now the name runs round that circle, Illustrator's Type on a Path.",
        ),
        tool: 'layer',
      },
      {
        name: msg('Look: name upside down'),
        say: msg(
          'Looked at it: the circle starts at the right and runs clockwise, so Hill & Hearth hangs upside down along the bottom. The name should sit on top.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Name centred on top'),
        say: msg(
          'Centring the name and moving where it starts, so its middle lands at the top of the circle and it reads left to right.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('A circle for the bottom line'),
        say: msg(
          "A second invisible circle, a little wider, so the bottom line's letters stand inside it in the same band as the name.",
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('Coffee Roasters'),
        say: msg(
          'Coffee Roasters, a size smaller, set to run backwards along its circle and centred at the bottom so it reads the right way up.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Round the bottom'),
        say: msg('Coffee Roasters goes onto the wider circle.'),
        tool: 'layer',
      },
      {
        name: msg('A hill'),
        say: msg('For the middle, a hill: a cream triangle.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('A second hill'),
        say: msg('A smaller hill overlapping it on the right, for a ridge.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('Bases on one line'),
        say: msg(
          "Looking at it, the small hill's base sits lower than the big one's. Lifting it so both stand on the same line.",
        ),
        tool: 'set_values',
      },
      {
        name: msg('One mark'),
        say: msg(
          "Joining the two hills into one shape, Pathfinder's Unite, so the mark is a single clean path in the SVG.",
        ),
        tool: 'combine_shapes',
      },
      {
        name: msg('Est. 2019'),
        say: msg(
          'Est. 2019 under the mark, in the same cream, lighter and spaced.',
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Check'),
        say: msg(
          "Checked the layout: the mountain's peak reaches into the space the name's arc spans, and the mark sits a little right of centre. The disc 2 px from the edge is meant: it fills the badge.",
        ),
        tool: 'check',
      },
      {
        name: msg('Centre the middle'),
        say: msg(
          'Moving the mountain and the date together, down and a touch left, so they sit in the middle of the badge with room under the name.',
        ),
        tool: 'transform',
      },
      {
        name: msg('Look: clear of the name'),
        say: msg(
          'Looked closer: the overlap left is the empty corners of their boxes; the peak stands well clear of the letters, so it stays.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Date back in the middle'),
        say: msg(
          'Looking again, the date moved left with the mountain and is now off centre. Centring it on the badge.',
        ),
        tool: 'align',
      },
      {
        name: msg('As an SVG'),
        say: msg(
          'Saved it as an SVG: the disc, ring, mountain and all three lines of type come out as vector paths.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'fox',
    kind: 'design',
    title: msg('Fox vector sticker'),
    request: msg(
      'Turn this fox into a flat vector sticker, with an SVG I can send to the printer.',
    ),
    width: 1080,
    height: 824,
    widest: 1.31,
    steps: [
      {
        name: msg('Open the photo'),
        say: msg('Opening the fox photo.'),
        tool: 'open_file',
      },
      {
        name: msg('Only the fox'),
        say: msg(
          'A sticker is the fox alone, so the model takes the snowy background away, with a clean edge for cutting.',
        ),
        tool: 'add_layer · cutout',
      },
      {
        name: msg('Trace to vector'),
        say: msg(
          'Image Trace turns what shows into flat filled shapes, eight colours at most, like a sticker printer wants.',
        ),
        tool: 'trace',
      },
      {
        name: msg('Look: the eyes'),
        say: msg(
          'Looked closer: the eye in shade came out as one flat dark shape, without the shine the other eye keeps.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Remove that trace'),
        say: msg('Removing that trace to try again with more colours.'),
        tool: 'remove',
      },
      {
        name: msg('Trace again, 14 colours'),
        say: msg(
          'Tracing again with up to fourteen colours, so the shaded eye gets its own shades.',
        ),
        tool: 'trace',
      },
      {
        name: msg('Look: the eye again'),
        say: msg(
          "Looked again: the shaded eye now has the right shape but is still one flat dark, its amber iris gone. More colours won't bring it back, so it gets drawn by hand.",
        ),
        tool: 'render_photo',
      },
      {
        name: msg('The iris'),
        say: msg(
          'An amber iris in that eye, in the brown sampled from the other eye.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('The pupil'),
        say: msg('A dark pupil in the middle of it.'),
        tool: 'add_layer · shape',
      },
      {
        name: msg('A catchlight'),
        say: msg(
          'A small cream catchlight at the top left, where the other eye catches the light.',
        ),
        tool: 'add_layer · shape',
      },
      {
        name: msg('First SVG: too heavy'),
        say: msg(
          'Saved a first SVG and looked inside: 2.6 MB, because the photo itself is still in it, underneath the trace. A printer wants only the shapes.',
        ),
        tool: 'export',
      },
      {
        name: msg('A clear canvas'),
        say: msg(
          'A transparent canvas the same size as the photo, for the shapes alone.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('Only the shapes over'),
        say: msg(
          'Copying just the layers across, the traced shapes and the drawn eye, and leaving the photo and its cut-out behind.',
        ),
        tool: 'copy_to_all_photos',
      },
      {
        name: msg('The sticker SVG'),
        say: msg(
          'Saved the sticker as an SVG again: 0.9 MB of filled paths only, no picture inside, ready to send to the printer.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'chart',
    kind: 'design',
    title: msg('Bakery sales chart'),
    request: msg(
      "A post for our bakery's Instagram: loaves sold each month this half-year against last year. Our colours are deep blue and warm yellow.",
    ),
    width: 864,
    height: 1080,
    widest: 0.8,
    steps: [
      {
        name: msg('A post-sized canvas'),
        say: msg(
          "A 1080 × 1350 canvas, Instagram's tall post, in a warm flour white.",
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('The headline'),
        say: msg('The headline across the top in deep blue.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('What it shows'),
        say: msg('A line under it saying what the bars count.'),
        tool: 'add_layer · text',
      },
      {
        name: msg('The chart'),
        say: msg(
          "Illustrator's Column Graph from the numbers, last year in yellow and this year in blue.",
        ),
        tool: 'add_layer · graph',
      },
      {
        name: msg('Check'),
        say: msg(
          'Checked it: nothing overlaps or runs out, and the text reads clearly on the flour white. But nothing says how much better this year is, and the bottom is empty.',
        ),
        tool: 'check',
      },
      {
        name: msg('The takeaway'),
        say: msg(
          "June's number as the takeaway, 1,480 against 1,010 is 47% more, on a yellow band at the bottom.",
        ),
        tool: 'add_layer · text',
      },
      {
        name: msg('Line it up'),
        say: msg(
          "Looking at it, the yellow band sits centred while the headline, the line under it and the chart all start at the left margin. Aligning its left edge to the headline's.",
        ),
        tool: 'align',
      },
      {
        name: msg('Saved for Instagram'),
        say: msg(
          'Checked once more, nothing to fix, and saved it at full size for the post; the chart stays editable if the numbers change.',
        ),
        tool: 'export',
      },
    ],
  },
  {
    id: 'series',
    kind: 'photos',
    title: msg('Portrait series'),
    request: msg(
      'Three portraits from different shoots for my portfolio page. Make them feel like one series, then put them side by side.',
    ),
    width: 1080,
    height: 450,
    widest: 2.4,
    steps: [
      {
        name: msg('First portrait'),
        say: msg(
          'Opening the first portrait: a bright, warm smile against a city.',
        ),
        tool: 'open_file',
      },
      {
        name: msg('Second portrait'),
        say: msg('The second: grey street light, cool and flat.'),
        tool: 'open_file',
      },
      {
        name: msg('Third portrait'),
        say: msg('The third: dark, by a window, with a teal cast.'),
        tool: 'open_file',
      },
      {
        name: msg('Check: far apart'),
        say: msg(
          'Measured all three: the dark one averages 26 with a fifth of it crushed to black, the bright one 52, the street one 39 and grey-blue. They need one light and one colour.',
        ),
        tool: 'check',
      },
      {
        name: msg('A look on the street portrait'),
        say: msg(
          'Starting the series look on the middle one: warmer, a little more contrast, colours eased back.',
        ),
        tool: 'add_layer · adjust',
      },
      {
        name: msg('Teal and amber'),
        say: msg(
          'A soft colour grade: teal in the shadows, amber in the highlights, the same film-like split for every frame.',
        ),
        tool: 'add_layer · color-grading',
      },
      {
        name: msg('Same look on all three'),
        say: msg(
          'Copying that look, the warmth, contrast and colour grade, onto the other two portraits.',
        ),
        tool: 'copy_to_all_photos',
      },
      {
        name: msg('Match their brightness'),
        say: msg(
          "Lightroom's Match Total Exposures: setting each one's exposure so it comes out as bright as the street portrait.",
        ),
        tool: 'copy_to_all_photos',
      },
      {
        name: msg('Look: smile too dark'),
        say: msg(
          'Looked at the first portrait: matching pulled it down a lot because its big pale sky counted as light, and now her face is muddy.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Ease it back up'),
        say: msg(
          'Easing her exposure back up, from -37 to -15, so the face is bright again while the frame still sits with the others.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Look: still teal'),
        say: msg(
          'Looked at the third: its window light was cyan to begin with, so with the teal shadows on top it reads cold next to the others.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Warm the third'),
        say: msg(
          'Warming it further and nudging the tint toward magenta, to take the cyan out of his skin.',
        ),
        tool: 'set_values',
      },
      {
        name: msg('Check: one set'),
        say: msg(
          'Measured again: all three now share the warm highlights and teal shadows, with their light within a few points of each other.',
        ),
        tool: 'check',
      },
      {
        name: msg('A wide page'),
        say: msg(
          'A wide 2400 × 1000 canvas in a warm off-white for the portfolio strip.',
        ),
        tool: 'new_canvas',
      },
      {
        name: msg('The first in'),
        say: msg('Placing portrait 1 on the page, filling a tall frame.'),
        tool: 'add_layer · image',
      },
      {
        name: msg('The second in'),
        say: msg('Placing portrait 2 on the page, filling a tall frame.'),
        tool: 'add_layer · image',
      },
      {
        name: msg('The third in'),
        say: msg('Placing portrait 3 on the page, filling a tall frame.'),
        tool: 'add_layer · image',
      },
      {
        name: msg('Side by side'),
        say: msg(
          'Laying the three out in a row with even gaps, left to right.',
        ),
        tool: 'arrange',
      },
      {
        name: msg('Look: hair cut off'),
        say: msg(
          'Looked at the page: the first frame cuts through her hair at its right edge and leaves empty rooftops on the left.',
        ),
        tool: 'render_photo',
      },
      {
        name: msg('Crop around her'),
        say: msg(
          "Cropping the first portrait to the frame's shape around her, so the frame centres on her face.",
        ),
        tool: 'add_layer · crop',
      },
      {
        name: msg('Saved for the site'),
        say: msg(
          'Saved the strip as a full-size image for the portfolio page; the three portraits stay editable underneath.',
        ),
        tool: 'export',
      },
    ],
  },
];
