/**
 * Resolves once the faces of the report sheets are loaded. The interface face (IBM Plex) loads first, so `document.fonts.ready` alone can
 * settle before the browser has asked for the report faces, and a sheet fitted at that moment is measured in a fallback face.
 * Fonts are a refinement: a face that cannot load never rejects.
 */
const FACES = ['400 10px "Source Sans 3"', '600 10px "Source Sans 3"', '600 10px "Source Serif 4"'];
export async function reportFontsReady() {
  try {
    if (!document.fonts) return;
    await Promise.all(FACES.map((f) => document.fonts.load(f)));
    await document.fonts.ready;
  } catch { /* laid out in the fallback face */ }
}
