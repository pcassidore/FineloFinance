import "@fontsource-variable/manrope";
import "./style.css";
import "./couple.css";
export const metadata = {
  title: "Finelo • Finanças do casal",
  description: "Acompanhe suas contas e metas compartilhadas.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
