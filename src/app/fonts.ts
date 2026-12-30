import localFont from "next/font/local";

/**
 * The site's typefaces, kept in src/assets/fonts. Not next/font/google: that downloads them during
 * every build, which fails at random when Google answers with an unexpected font URL.
 * next/font needs literal values here, so the character ranges are repeated.
 */
const geistSans = localFont({
  variable: "--font-geist-sans",
  src: "../assets/fonts/geist-latin.woff2",
  weight: "100 900",
  display: "swap",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
const geistMono = localFont({
  variable: "--font-geist-mono",
  src: "../assets/fonts/geist-mono-latin.woff2",
  weight: "100 900",
  display: "swap",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
// No fallback face: Arial would take over the Latin letters before the next family is tried.
const bangla = localFont({
  variable: "--font-bangla",
  src: [
    { path: "../assets/fonts/hind-siliguri-bengali-400.woff2", weight: "400", style: "normal" },
    { path: "../assets/fonts/hind-siliguri-bengali-500.woff2", weight: "500", style: "normal" },
    { path: "../assets/fonts/hind-siliguri-bengali-600.woff2", weight: "600", style: "normal" },
    { path: "../assets/fonts/hind-siliguri-bengali-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1, U+11DF0-11DF1" }],
});
// Its Latin letters, for text set in Bangla first ([lang="bn"] in globals.css).
const banglaLatin = localFont({
  variable: "--font-bangla-latin",
  src: [
    { path: "../assets/fonts/hind-siliguri-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../assets/fonts/hind-siliguri-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../assets/fonts/hind-siliguri-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../assets/fonts/hind-siliguri-latin-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
// The admin panel and dashboard faces (globals.css, html:has([data-panel])). Not preloaded: the
// marketing pages never use them.
const inter = localFont({
  variable: "--font-inter",
  src: "../assets/fonts/inter-latin.woff2",
  weight: "100 900",
  display: "swap",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
const jakarta = localFont({
  variable: "--font-jakarta",
  src: "../assets/fonts/plus-jakarta-sans-latin.woff2",
  weight: "500 700",
  display: "swap",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});

export const fontVariables = [geistSans, geistMono, bangla, banglaLatin, inter, jakarta].map((f) => f.variable).join(" ");
