/* The post renderer, shared by the Look previews, the editor, the preview and the export.
   Pure parts (text, layout, color, palette, notes) are unit-tested; draw, fonts, scenes and fontAvailability need a
   browser. Only call the browser parts from client components, after mount. */
export * from './color';
export * from './layout';
export * from './text';
export * from './palette';
export * from './notes';
export { drawSlide, photoPixels, sizeCanvas, context2d, isTainted, type Photo, type RenderNote, type Slide, type DrawOptions } from './draw';
export { ExportFailure, corsBlocked, loadImage, renderSlideBlob, type ExportProblem } from './export';
export { fontsReady, loadFont, FONT_SAMPLE } from './fonts';
export { sceneImage, SCENES, type Scene } from './scenes';
export { availableFonts, fontAvailable } from './fontAvailability';
