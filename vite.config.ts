import { defineConfig } from 'vite'

// Relative asset paths, so the built site works from any folder: a GitHub Pages project site
// (username.github.io/repo/) as well as a domain's root.
export default defineConfig({
  base: './',
})
