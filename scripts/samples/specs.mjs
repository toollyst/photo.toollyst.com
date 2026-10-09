// The samples on Home (designs 18–21), as made: each from an Unsplash photo
// (pinned by id, at a working width), what was asked when an AI made it, and
// each moment as the run script that did it. `pnpm samples:make` makes them
// again; see make.mjs.

export const SAMPLES = [
  {
    id: 'rooftop-party-poster',
    name: 'Rooftop party poster',
    made: 'ai',
    photo: { unsplash: 'uOJzVF8SBbw', width: 1200, by: 'Vladyslav Tobolenko' },
    photoName: 'rooftop.jpg',
    asked:
      'Turn this into a poster for our rooftop party, Friday 24 Oct at 7 PM, Saigon.',
    moments: [
      {
        label: 'Poster size, warmer light',
        say: 'First a 4:5 poster frame, and the evening light warmed up.',
        steps: ['Crop 4:5', 'Golden hour'],
        code: `
  await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0, y: 0.06, width: 1, height: 0.8333 } } });
  await photo.applyRecipe({ recipeId: 'golden-hour' });
  return 'ok';`,
      },
      {
        label: 'The party’s name',
        say: 'Now the name, big, up in the sky where it reads.',
        steps: ['Shade the sky', 'Title'],
        code: `
  const shade = await photo.addLayer({ toolId: 'layer:gradient', values: { shape: 'linear', from: '#1a0f2e', to: 'transparent', angle: 180, reach: 55, mix: 'multiply', opacity: 70 }, layerId: null });
  const title = await photo.addLayer({ toolId: 'layer:text', values: { text: 'ROOFTOP\\nSESSIONS', font: 'g:Bebas Neue', weight: 400, color: '#ffd9a8', align: 'left', lineHeight: 0.86, letterSpacing: 2, position: 'free', placement: { x: 0.07, y: 0.05, width: 0.7, height: 0.3, rotation: 0 } }, layerId: null });
  return { shade, title };`,
      },
      {
        label: 'Date and place',
        say: 'Last, the date and the city, small and calm.',
        steps: ['Date', 'Place'],
        code: `
  const date = await photo.addLayer({ toolId: 'layer:text', values: { text: 'FRIDAY 24 OCT · 7 PM', font: 'g:Montserrat', weight: 700, color: '#ffffff', letterSpacing: 18, position: 'free', placement: { x: 0.07, y: 0.37, width: 0.55, height: 0.035, rotation: 0 } }, layerId: null });
  const place = await photo.addLayer({ toolId: 'layer:text', values: { text: 'SAIGON', font: 'g:Montserrat', weight: 400, color: '#ffd9a8', letterSpacing: 40, position: 'free', placement: { x: 0.07, y: 0.42, width: 0.2, height: 0.025, rotation: 0 } }, layerId: null });
  return { date, place };`,
      },
    ],
  },
  {
    id: 'portrait-black-and-white',
    name: 'Portrait, black and white',
    made: 'hand',
    photo: { unsplash: 'HlGWFvZOJWY', width: 1200, by: 'Long Chung' },
    photoName: 'portrait.jpg',
    moments: [
      {
        label: 'Crop 4:5',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0, y: 0.1, width: 1, height: 0.8333 } } });`,
      },
      {
        label: 'Black & White',
        code: `await photo.addTool({ toolId: 'black-and-white', values: { look: 'bw' } });`,
      },
      {
        label: 'Adjust Light & Color',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { contrast: 10, highlights: -45, shadows: 18, whites: -10 } });`,
      },
      {
        label: 'Quote',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'Light is the first thing I fix.', font: 'g:Playfair Display', weight: 400, color: '#f2f2f2', align: 'right', position: 'free', fit: 'wrap', size: 4.4, lineHeight: 1.2, placement: { x: 0.58, y: 0.08, width: 0.36, height: 0.2, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'spring-menu',
    name: 'Spring menu',
    made: 'ai',
    photo: { unsplash: 'yrixrOjBvbE', width: 1600, by: 'Alexander von Schulz' },
    photoName: 'spring-table.jpg',
    asked: 'Make a spring menu card for our café with this table photo.',
    moments: [
      {
        label: 'Brighter, fresher color',
        say: 'The table first: a little more light and fresher greens.',
        steps: ['Adjust light', 'Fresh color'],
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { exposure: 12, shadows: 25, vibrance: 22, temperature: 6 } });`,
      },
      {
        label: 'A paper panel',
        say: 'Then a paper panel on the right, so the menu reads over the photo.',
        steps: ['Panel'],
        code: `return await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'rect', fill: '#f7f2e8', opacity: 94, radius: 4, placement: { x: 0.56, y: 0.12, width: 0.38, height: 0.76, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'The menu',
        say: 'And the menu on it: the title, three dishes and their prices.',
        steps: ['Title', 'Dishes'],
        code: `
  const title = await photo.addLayer({ toolId: 'layer:text', values: { text: 'Spring Menu', font: 'g:Playfair Display', weight: 700, color: '#2f4a2c', align: 'center', position: 'free', placement: { x: 0.6, y: 0.2, width: 0.3, height: 0.11, rotation: 0 } }, layerId: null });
  const layerId = title.layerId;
  await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'line', stroke: '#2f4a2c', strokeWidth: 0.25, placement: { x: 0.69, y: 0.355, width: 0.12, height: 0.001, rotation: 0 } }, layerId });
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'Pea & mint soup — 9\\nAsparagus tart — 12\\nRhubarb fizz — 6', font: 'g:Lora', weight: 400, size: 4.4, lineHeight: 1.9, color: '#3b3a33', align: 'center', position: 'free', fit: 'wrap', placement: { x: 0.58, y: 0.41, width: 0.34, height: 0.28, rotation: 0 } }, layerId });
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'SERVED DAILY · 11–3', font: 'g:Montserrat', weight: 700, size: 2.2, letterSpacing: 20, color: '#56693a', align: 'center', position: 'free', fit: 'wrap', placement: { x: 0.58, y: 0.75, width: 0.34, height: 0.06, rotation: 0 } }, layerId });
  return layerId;`,
      },
    ],
  },
  {
    id: 'logo-mark',
    name: 'Logo mark',
    made: 'hand',
    photo: { unsplash: 'nDd3dIkkOLo', width: 1600, by: 'NordWood Themes' },
    photoName: 'mug.jpg',
    moments: [
      {
        label: 'Crop 1:1',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0, y: 0, width: 0.6669, height: 1 } } });`,
      },
      {
        label: 'Ring',
        code: `await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'ellipse', fill: 'transparent', stroke: '#1f2a37', strokeWidth: 0.55, opacity: 88, blend: 'multiply', placement: { x: 0.335, y: 0.585, width: 0.14, height: 0.14, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Initials',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'ts', font: 'g:DM Serif Display', weight: 400, color: '#1f2a37', opacity: 88, blend: 'multiply', position: 'free', placement: { x: 0.37, y: 0.618, width: 0.07, height: 0.06, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Name',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'TIDE STUDIO', font: 'g:Montserrat', weight: 700, letterSpacing: 30, color: '#1f2a37', opacity: 80, blend: 'multiply', position: 'free', placement: { x: 0.33, y: 0.745, width: 0.15, height: 0.014, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'autumn-sale',
    name: 'Autumn sale',
    made: 'ai',
    photo: { unsplash: 'nRh6KyiBMQ8', width: 1600, by: 'Susan Jones' },
    photoName: 'leaves.jpg',
    asked: 'An autumn sale post for our shop: 30% off, this weekend only.',
    moments: [
      {
        label: 'Square, richer leaves',
        say: 'A square post first, with the leaves a little richer.',
        steps: ['Crop 1:1', 'Warm color'],
        code: `
  await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0.2, y: 0, width: 0.6667, height: 1 } } });
  await photo.addTool({ toolId: 'adjust-colors', values: { contrast: 10, vibrance: 18, temperature: 12 } });`,
      },
      {
        label: 'The offer',
        say: 'Now the offer on a dark round, right in the middle.',
        steps: ['Round', 'Sale words'],
        code: `
  const round = await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'ellipse', fill: '#2a1408', opacity: 88, placement: { x: 0.2, y: 0.2, width: 0.6, height: 0.6, rotation: 0 } }, layerId: null });
  const layerId = round.layerId;
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'AUTUMN SALE', font: 'g:Montserrat', weight: 700, letterSpacing: 24, color: '#ffd59e', position: 'free', placement: { x: 0.3, y: 0.32, width: 0.4, height: 0.05, rotation: 0 } }, layerId });
  await photo.addLayer({ toolId: 'layer:text', values: { text: '30%', font: 'g:Anton', weight: 400, color: '#ffffff', position: 'free', placement: { x: 0.3, y: 0.39, width: 0.4, height: 0.2, rotation: 0 } }, layerId });
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'OFF EVERYTHING', font: 'g:Montserrat', weight: 700, letterSpacing: 16, color: '#ffffff', position: 'free', placement: { x: 0.32, y: 0.6, width: 0.36, height: 0.04, rotation: 0 } }, layerId });
  return layerId;`,
      },
      {
        label: 'This weekend only',
        say: 'Last, when: a small tilted tag for this weekend.',
        steps: ['Tag'],
        code: `
  const tag = await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'rect', fill: '#b8410a', radius: 50, placement: { x: 0.55, y: 0.72, width: 0.3, height: 0.08, rotation: -6 } }, layerId: null });
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'THIS WEEKEND ONLY', font: 'g:Montserrat', weight: 700, letterSpacing: 6, color: '#ffffff', position: 'free', placement: { x: 0.58, y: 0.745, width: 0.24, height: 0.03, rotation: -6 } }, layerId: tag.layerId });`,
      },
    ],
  },
  {
    id: 'story-cover',
    name: 'Story cover',
    made: 'hand',
    photo: { unsplash: 'HO2C99B7dl4', width: 1200, by: 'Polina Shirokova' },
    photoName: 'city-walk.jpg',
    moments: [
      {
        label: 'Crop 9:16',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '9:16', area: { x: 0.15, y: 0, width: 0.703, height: 1 } } });`,
      },
      {
        label: 'Film Effect',
        code: `await photo.addTool({ toolId: 'film-effect', values: { look: 'film', amount: 65, grain: 25, vignette: 20 } });`,
      },
      {
        label: 'Issue number',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'NO. 04', font: 'g:Montserrat', weight: 700, letterSpacing: 30, color: '#ffffff', shadow: true, position: 'free', placement: { x: 0.08, y: 0.05, width: 0.26, height: 0.025, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Title',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'City\\nWalks', font: 'g:DM Serif Display', weight: 400, color: '#fff4e0', align: 'left', lineHeight: 0.95, shadow: true, position: 'free', placement: { x: 0.08, y: 0.72, width: 0.6, height: 0.2, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'event-ticket',
    name: 'Event ticket',
    made: 'ai',
    photo: { unsplash: 'NYrVisodQ2M', width: 1600, by: 'Yvette de Wit' },
    photoName: 'concert.jpg',
    asked:
      'A ticket for our concert night: Saturday 8 Nov, doors at 8, Hall 2.',
    moments: [
      {
        label: 'Square, deeper night',
        say: 'A square post, and the crowd a touch darker so the ticket stands out.',
        steps: ['Crop 1:1', 'Darker'],
        code: `
  await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0.17, y: 0, width: 0.6669, height: 1 } } });
  await photo.addTool({ toolId: 'adjust-colors', values: { exposure: -12, contrast: 12, highlights: -10 } });`,
      },
      {
        label: 'The ticket',
        say: 'Then a ticket: the ready-made one, with your night on it.',
        steps: ['Ticket', 'Your words'],
        code: `
  const made = await photo.addReadyMade({ presetId: 'ticket' });
  const [, path, words] = made.added;
  await photo.transform({ ids: [made.layerId], to: [0.12, 0.3, 0.76, 0.42] });
  await photo.setValues({ stepId: words.stepId, values: { text: 'NIGHT SOUNDS', placement: { x: 0.2, y: 0.435, width: 0.6, height: 0.12, rotation: 0 } } });
  const layerId = made.layerId;
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'ADMIT ONE', font: 'g:Montserrat', weight: 700, letterSpacing: 40, color: '#7c2d12', position: 'free', placement: { x: 0.36, y: 0.39, width: 0.28, height: 0.03, rotation: 0 } }, layerId });
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'SAT 8 NOV · DOORS 8 PM · HALL 2', font: 'g:Montserrat', weight: 700, letterSpacing: 8, color: '#1f2937', position: 'free', placement: { x: 0.24, y: 0.6, width: 0.52, height: 0.035, rotation: 0 } }, layerId });
  const line = await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'line', stroke: '#7c2d12', strokeWidth: 0.3, dash: 'dashed', placement: { x: 0.24, y: 0.58, width: 0.52, height: 0.001, rotation: 0 } }, layerId });
  return layerId;`,
      },
    ],
  },
  {
    id: 'lavender-study',
    name: 'Lavender study',
    made: 'hand',
    photo: { unsplash: 'nD9tEn63suc', width: 1600, by: 'Antony BEC' },
    photoName: 'lavender.jpg',
    moments: [
      {
        label: 'Crop 4:5',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0.25, y: 0, width: 0.5336, height: 1 } } });`,
      },
      {
        label: 'Adjust Light & Color',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { exposure: 6, contrast: -8, highlights: -20, blacks: 18, vibrance: 14, temperature: -6, tint: 10 } });`,
      },
      {
        label: 'Add Film Grain',
        code: `await photo.addTool({ toolId: 'add-grain', values: { amount: 22, size: 1.5 } });`,
      },
      {
        label: 'Caption',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'lavender study, no. 2', font: 'g:Cormorant Garamond', weight: 400, color: '#fdf4ff', shadow: true, position: 'free', placement: { x: 0.2, y: 0.88, width: 0.6, height: 0.06, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'opening-night',
    name: 'Opening night',
    made: 'ai',
    photo: { unsplash: 'JNTSoyb_bbw', width: 1600, by: 'Jessica Pamp' },
    photoName: 'gallery.jpg',
    asked:
      'An invite for our gallery’s opening night, Thursday 13 Nov, 6–9 PM.',
    moments: [
      {
        label: 'Portrait frame, calm tones',
        say: 'A portrait frame that keeps the white wall for the words, in calm black and white.',
        steps: ['Crop 4:5', 'Black & white'],
        code: `
  await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0.22, y: 0, width: 0.5605, height: 1 } } });
  await photo.addTool({ toolId: 'black-and-white', values: { look: 'bw' } });
  await photo.addTool({ toolId: 'adjust-colors', values: { contrast: 14, whites: 12 } });`,
      },
      {
        label: 'The invitation',
        say: 'Then the invitation on the wall, with one warm accent.',
        steps: ['Title', 'Details', 'Accent'],
        code: `
  const title = await photo.addLayer({ toolId: 'layer:text', values: { text: 'Opening\\nNight', font: 'g:Playfair Display', weight: 700, color: '#141414', align: 'left', lineHeight: 0.95, position: 'free', placement: { x: 0.07, y: 0.035, width: 0.42, height: 0.15, rotation: 0 } }, layerId: null });
  const layerId = title.layerId;
  await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'rect', fill: '#d9480f', placement: { x: 0.07, y: 0.198, width: 0.07, height: 0.006, rotation: 0 } }, layerId });
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'THURSDAY 13 NOV · 6–9 PM', font: 'g:Montserrat', weight: 700, letterSpacing: 14, color: '#141414', align: 'left', position: 'free', placement: { x: 0.07, y: 0.215, width: 0.42, height: 0.022, rotation: 0 } }, layerId });
  return layerId;`,
      },
    ],
  },
  {
    id: 'warm-profile',
    name: 'Warm profile',
    made: 'hand',
    photo: { unsplash: 'liy0P6AmGPM', width: 1200, by: 'Ben Tofan' },
    photoName: 'profile.jpg',
    moments: [
      {
        label: 'Crop 1:1',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0, y: 0.14, width: 1, height: 0.6667 } } });`,
      },
      {
        label: 'Adjust Light & Color',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { exposure: 8, shadows: 22, saturation: 14, temperature: 22 } });`,
      },
      {
        label: 'Add Vignette',
        code: `await photo.addTool({ toolId: 'add-vignette', values: { amount: 25, softness: 80 } });`,
      },
    ],
  },
];
