import animate from "tailwindcss-animate";

const color = (name: string) => `hsl(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "media",
  content: [
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        border: color("border"),
        input: color("input"),
        ring: color("ring"),
        background: color("background"),
        foreground: color("foreground"),
        primary: {DEFAULT: color("primary"), foreground: color("primary-foreground")},
        secondary: {DEFAULT: color("secondary"), foreground: color("secondary-foreground")},
        muted: {DEFAULT: color("muted"), foreground: color("muted-foreground")},
        accent: {DEFAULT: color("accent"), foreground: color("accent-foreground")},
        destructive: {DEFAULT: color("destructive"), foreground: color("destructive-foreground")},
        card: {DEFAULT: color("card"), foreground: color("card-foreground")},
        popover: {DEFAULT: color("popover"), foreground: color("popover-foreground")},
        success: color("success"),
        warning: color("warning"),
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [
    animate
  ],
}
