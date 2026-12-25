import "@fontsource-variable/inter";
import "./style.css";
export const metadata = {
  title: "Mahadev Mushroom Farm | Farm Management",
  icons: { icon: "/logo.png" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
