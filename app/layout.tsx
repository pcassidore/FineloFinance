import "@fontsource-variable/manrope";
import "./style.css";
import "./couple.css";
import "./appearance.css";
export const metadata = {
  title: "Finelo • Finanças do casal",
  description: "Acompanhe suas contas e metas compartilhadas.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{const m=localStorage.getItem("finelo:theme");document.documentElement.dataset.theme=(m==="light"||m==="dark")?m:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}catch{}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
