/* The shared AI contract lives in the web app (web/src/shared/ai) so both sides validate the same shapes.
   Requires `npm ci` in web/ as well (it resolves zod from there). */
export * from '../../web/src/shared/ai/index.ts';
