// The light version only has the first one.
const urls = import.meta.glob<string>('/src/assets/icons/*.svg', {
  eager: true,
  import: 'default',
  query: '?url',
});

/** By file name. The groups match those of the themes. */
export const iconGroups = [
  {
    name: 'Everyday',
    icons: {
      sorty: 'Sorty',
      glass: 'Clear Glass',
      onyx: 'Onyx',
      dots: 'Dot Matrix',
      geo: 'Four Shapes',
      paper: 'Cut Paper',
      blueprint: 'Blueprint',
    },
  },
  {
    name: 'Kids',
    icons: {
      raccoon: 'Raccoon',
      duck: 'Rubber Duck',
      rocket: 'Rocket',
      crayon: 'Crayon',
      blocks: 'Shape Sorter',
    },
  },
  {
    name: 'Teens',
    icons: {
      chrome: 'Liquid Chrome',
      sticker: 'Sticker',
      cassette: 'Mixtape',
      holo: 'Holo Card',
      pixel: 'Pixel',
    },
  },
  {
    name: 'Twenties',
    icons: {
      vinyl: 'Vinyl',
      toast: 'Toast',
      ghost: 'Lost File',
      cat: 'Cat in a Box',
      bento: 'Bento',
      plane: 'Paper Plane',
    },
  },
  {
    name: 'Work',
    icons: {
      titanium: 'Titanium',
      tabs: 'Index Tabs',
      drawer: 'Cabinet',
      folder: 'Folder',
      tray: 'Tray',
    },
  },
  {
    name: 'Timeless',
    icons: {
      books: 'Bookshelf',
      pen: 'Fountain Pen',
      letter: 'Sealed Letter',
      compass: 'Compass',
    },
  },
] as const;

export function iconUrl(id: string): string {
  return urls[`/src/assets/icons/${id}.svg`] ?? '';
}
