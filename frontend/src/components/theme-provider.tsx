import { ThemeProvider as NextThemesProvider } from "next-themes";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      // Claro por padrão desde 09/12/2026 (Design System da H&S). Quem já
      // escolheu o escuro guardou "dark" em `hsos-theme` e continua nele.
      // "Sistema" existe para o tema do app do celular (Eu → Tema).
      enableSystem
      storageKey="hsos-theme"
    >
      {children}
    </NextThemesProvider>
  );
}