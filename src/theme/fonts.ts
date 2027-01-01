/**
 * The site's typefaces, in one place.
 *
 * Three families, all self-hosted from @fontsource and bundled by Vite, so no
 * visitor's browser asks a font CDN for anything:
 *
 *   Doto        the dot-matrix display face. Headings, nav, buttons, the
 *               DotMatrixText component. This is the site's signature.
 *   Space Mono  everything you actually read: body copy, card text, form
 *               fields, tables.
 *   Noto Emoji  the emoji someone picked for a category or a list, printed in
 *               the ink of the text around them instead of in full colour.
 *
 * The names are set once, in src/index.css (--font-matrix, --font-body); this
 * file only loads the font files. If you change a family, change it there, swap
 * the imports below, and see src/theme/README.md for the two drawings that name
 * Space Mono themselves. Imported once, from src/main.tsx.
 */

// The weights the site actually uses. Each file declares its subsets (latin,
// latin-ext; Space Mono adds vietnamese) by unicode-range, so the browser
// fetches only the subsets a page needs.
import '@fontsource/doto/400.css';
import '@fontsource/doto/500.css';
import '@fontsource/doto/600.css';
import '@fontsource/doto/700.css';
import '@fontsource/doto/800.css';
import '@fontsource/doto/900.css';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import '@fontsource/space-mono/400-italic.css';
import '@fontsource/space-mono/700-italic.css';
// Emoji drawn in one ink. Split by unicode-range, so a page with none of them
// fetches nothing.
import '@fontsource/noto-emoji/400.css';
