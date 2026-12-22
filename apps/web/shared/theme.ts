export type Theme = "dark" | "light" | "system";

/** The theme a `theme` cookie asks for. Dark unless the reader chose otherwise. */
export const themeOf = (cookie?: string): Theme =>
  cookie === "light" || cookie === "system" ? cookie : "dark";
