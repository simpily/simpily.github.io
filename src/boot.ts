// The entry point: open the loading screen's title first, while the page is still free to animate,
// then load and build the city (main.ts), which keeps the page busy for a moment.
import { openLoader } from './loader'

openLoader().then(() => import('./main'))
