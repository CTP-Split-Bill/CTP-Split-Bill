// CI typechecks before any build, when the git-ignored next-env.d.ts does not
// exist yet, so the types for image imports (logo.svg) are named here too.
/// <reference types="next/image-types/global" />

// Global styles are loaded by Next.js; TypeScript only needs to recognize the
// side-effect import when noUncheckedSideEffectImports is enabled.
declare module "*.css" {}
