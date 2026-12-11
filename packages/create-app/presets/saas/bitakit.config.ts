import { defineBitaKit } from '@bitakit/discovery';

export default defineBitaKit({
  // Installing a package never adds endpoints by itself: the app says which package operations
  // the browser may call. The settings plugin's operations load and save a person's and an
  // organization's settings. (Your own plugins need no line: their operations say `expose`.)
  server: { publish: ['server-settings.*'] },
});
