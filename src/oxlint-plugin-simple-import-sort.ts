// Bundled rather than a dependency: it declares ESLint as a required peer, so npm and pnpm would install ESLint for
// every project that lints with Oxlint. The plugin itself imports nothing from ESLint.
export { default } from "eslint-plugin-simple-import-sort"
