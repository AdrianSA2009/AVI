import type { Metadata } from "next";
import { Roboto_Condensed } from "next/font/google";
import "@mantine/core/styles.css";
import "./globals.css";
import "./chat.css";
import "./states.css";
import "./design.css";
import { SplashScreen } from "@/components/splash-screen";
import { MantineProvider } from "@mantine/core";

const robotoCondensed = Roboto_Condensed({
  variable: "--font-roboto-condensed",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ruang Isyarat | Prototipe Translasi SIBI",
  description: "Prototipe antarmuka translasi dua arah SIBI dan Bahasa Indonesia.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${robotoCondensed.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <MantineProvider
          theme={{
            colors: {
              brick: [
                "#fff1ef",
                "#fbe2de",
                "#f6cbc5",
                "#eeada5",
                "#e18b80",
                "#b85a4e",
                "#8c2f24",
                "#74261e",
                "#5c1e18",
                "#461811",
              ],
              evergreen: [
                "#e2f2eb",
                "#c7efdf",
                "#a9e4d1",
                "#75c9b0",
                "#3fa88d",
                "#167861",
                "#005047",
                "#003c36",
                "#073b34",
                "#062f2a",
              ],
            },
            primaryColor: "evergreen",
            primaryShade: { light: 6, dark: 5 },
            fontFamily: "var(--font-roboto-condensed), sans-serif",
            headings: {
              fontFamily: "var(--font-roboto-condensed), sans-serif",
              fontWeight: "600",
            },
            defaultRadius: "sm",
            components: {
              Button: {
                defaultProps: { radius: "sm" },
                styles: {
                  root: {
                    fontWeight: 600,
                  },
                },
              },
            },
          }}
        >
          <SplashScreen />
          {children}
        </MantineProvider>
      </body>
    </html>
  );
}
