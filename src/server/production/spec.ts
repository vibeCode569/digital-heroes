// Template spec + design document types (PRD §06, §07).
// A Template.spec defines the canvas, the printable area, and (for variable
// data) named placeholders. A Design doc is the element tree the editor saves.
// All geometry is in millimetres with origin at the top-left of the canvas.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type TextAlign = 'left' | 'center' | 'right';

export interface Placeholder {
  key: string; // maps to a CSV column
  label: string;
  rect: Rect; // where variable text is fitted
  fontMin: number; // pt
  fontMax: number; // pt
  align: TextAlign;
}

export interface TemplateSpec {
  widthMm: number;
  heightMm: number;
  printArea: Rect; // the only region artwork may occupy
  dpi: number;
  bleedMm: number;
  placeholders?: Placeholder[];
}

// ---- Design document (editor source) ----

export interface TextElement {
  id: string;
  type: 'text';
  text: string;
  rect: Rect;
  fontSize: number; // pt
  fontFamily: string;
  color: string; // #hex
  align: TextAlign;
  rotation: number; // degrees
}

export interface ImageElement {
  id: string;
  type: 'image';
  assetId: string; // uploaded logo/asset
  rect: Rect;
  rotation: number;
}

export type DesignElement = TextElement | ImageElement;

export interface DesignDoc {
  templateId: string;
  elements: DesignElement[];
  // optional background color
  background?: string;
}
