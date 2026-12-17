import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        sidebar: { DEFAULT: "#012B3D", hover: "#0A3A50", line: "#1C4A5E" },
        canvas: "#F8FAFC",
        line: "#E2E8F0",
        // Brand blue from the Nimble logo
        primary: { DEFAULT: "#0069B4", dark: "#00548F", ink: "#004A80", soft: "#E3F0FA" },
        // Brand teal from the Nimble logo
        info: { DEFAULT: "#0F7F86", ink: "#0B5F65", soft: "#DDF3F2" },
        brand: { yellow: "#F2C512", green: "#7CC47F" },
        success: { DEFAULT: "#10B981", soft: "#D1FAE5" },
        warning: { DEFAULT: "#F59E0B", soft: "#FEF3C7" },
        danger: { DEFAULT: "#E11D48", soft: "#FFE4E6" },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
