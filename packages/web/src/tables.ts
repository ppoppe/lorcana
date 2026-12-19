/** Pickable table backgrounds: plain CSS, so nothing copyrighted is shipped. The board reads one CSS variable (--table-bg). */
export interface TableTheme { id: string; label: string; css: string; mat?: string } // `mat`: an image (in public/tables/, a wide strip: about 3.6:1) under your half of the table

const MATS = `${import.meta.env.BASE_URL}tables/`;

export const TABLES: TableTheme[] = [
  { id: "night", label: "Midnight", css: "radial-gradient(ellipse at 50% 50%,#26364f,#121a26)" },
  { id: "loki", label: "Loki", css: "radial-gradient(ellipse at 50% 50%,#1b3a30,#08140f)", mat: "loki.webp" },
  { id: "panther", label: "Black Panther", css: "radial-gradient(ellipse at 50% 50%,#1c1530,#05040a)", mat: "black-panther.webp" },
  { id: "cap", label: "Captain America", css: "radial-gradient(ellipse at 50% 50%,#1d2c40,#080d15)", mat: "cap-shield.webp" },
  { id: "ironman", label: "Iron Man", css: "radial-gradient(ellipse at 50% 50%,#2a1a1a,#0a0606)", mat: "iron-man.webp" },
  { id: "spiderman", label: "Spider-Man", css: "radial-gradient(ellipse at 50% 50%,#2a1618,#060405)", mat: "spider-man.webp" },
  { id: "felt", label: "Green felt", css: "repeating-linear-gradient(45deg,#ffffff06 0 2px,#0000 2px 4px),radial-gradient(ellipse at 50% 50%,#2c7a4b,#0f3a22)" },
  { id: "wood", label: "Wood", css: "repeating-linear-gradient(90deg,#0000 0 38px,#0003 38px 40px),repeating-linear-gradient(0deg,#ffffff08 0 3px,#0000 3px 9px),linear-gradient(135deg,#7a5230,#4a2f19)" },
  { id: "royal", label: "Royal", css: "radial-gradient(circle at 50% 50%,#5b3a8f,#1f1236)" },
  { id: "ocean", label: "Ocean", css: "repeating-radial-gradient(circle at 50% 120%,#ffffff0d 0 14px,#0000 14px 28px),linear-gradient(180deg,#1d6f9a,#0a2e4d)" },
  { id: "sunset", label: "Sunset", css: "linear-gradient(180deg,#ff9a62,#c2467a 55%,#2b1b4d)" },
  { id: "stars", label: "Stars", css: "radial-gradient(#ffffffcc 1px,#0000 1.5px) 0 0/60px 60px,radial-gradient(#ffffff77 1px,#0000 1.5px) 30px 30px/60px 60px,radial-gradient(ellipse at 50% 40%,#2a2f6b,#07091f)" },
  { id: "slate", label: "Slate", css: "linear-gradient(160deg,#3a3f47,#1c1f24)" },
];

const KEY = "lorcana.table";
export const loadTable = (): string => { try { const id = localStorage.getItem(KEY); return TABLES.some((t) => t.id === id) ? (id as string) : "night"; } catch { return "night"; } };
export const saveTable = (id: string): void => { try { localStorage.setItem(KEY, id); } catch { /* private mode: just don't remember */ } };
export const tableCss = (id: string): string => (TABLES.find((t) => t.id === id) ?? (TABLES[0] as TableTheme)).css;
/** Safari before 14 (old iPads) cannot decode WebP: a canvas only exports WebP when the browser supports it. Those get the .jpg copies. */
export const WEBP = ((): boolean => { try { return document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp"); } catch { return false; } })();
export const matUrl = (id: string): string | undefined => { const m = TABLES.find((t) => t.id === id)?.mat; return m ? MATS + (WEBP ? m : m.replace(/\.webp$/, ".jpg")) : undefined; };
