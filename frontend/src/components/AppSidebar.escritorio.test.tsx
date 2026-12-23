/**
 * O atalho "Escritório" no menu (EscritorioHS B, 15/10/2026).
 *
 * Tranca que ele existe para os DOIS papéis — o escritório é da empresa
 * inteira, e o CEO é `colaborador` — e que abre em aba nova com
 * `noopener`: o escritório é outro site, e passar por `NavLink` o trataria
 * como rota interna do SPA, caindo no 404 do próprio HS.OS.
 */
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ESCRITORIO_URL } from "@/lib/escritorio";

const papel = vi.hoisted(() => ({ atual: "colaborador" as string }));
const guardi = vi.hoisted(() => ({ tem: false }));
const estudio = vi.hoisted(() => ({ pode: false }));

vi.mock("@/contexts/auth-context", () => ({
  useAuthContext: () => ({ role: papel.atual, profile: null, user: { id: "u", email: "a@x.com" }, signOut: async () => {} }),
}));
vi.mock("@/components/NotificationsProvider", () => ({ useNotificationsContext: () => ({ unreadCount: 0 }) }));
vi.mock("@/hooks/use-user-status", () => ({
  useUserStatus: () => ({ status: null, setUserStatus: async () => {}, clearUserStatus: async () => {} }),
}));
vi.mock("@/hooks/use-branding", () => ({
  useBranding: () => ({ branding: { companyName: "HS.OS" } }),
  useThemedLogo: () => null,
  useThemedMark: () => null,
}));
vi.mock("@/hooks/use-tem-guardi", () => ({ useTemGuardi: () => guardi.tem }));
vi.mock("@/hooks/use-acesso-estudio", () => ({ useAcessoAoEstudio: () => ({ pode: estudio.pode, admin: false, instalado: true }) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));

import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";

function montar() {
  return render(
    <MemoryRouter>
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  papel.atual = "colaborador";
  guardi.tem = false;
  estudio.pode = false;
});

describe.each(["colaborador", "administrador"])("menu do %s", (role) => {
  it("Estúdio só para quem usa, logo depois de Super agentes (#2801)", () => {
    papel.atual = role;
    estudio.pode = true;
    montar();
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs.indexOf("/estudio")).toBe(hrefs.indexOf("/agents") + 1);
  });

  it("sem acesso, nada de Estúdio no menu", () => {
    papel.atual = role;
    montar();
    expect(document.querySelector('a[href="/estudio"]')).toBeNull();
  });

  it("tem o link Escritório, externo e em aba nova", () => {
    papel.atual = role;
    montar();
    const link = screen.getByRole("link", { name: /Escritório/ });
    expect(link).toHaveAttribute("href", ESCRITORIO_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel") ?? "").toContain("noopener");
  });

  it("o Escritório vem logo depois do Chat", () => {
    papel.atual = role;
    montar();
    const nomes = screen.getAllByRole("link").map((l) => l.textContent?.trim());
    expect(nomes[nomes.indexOf("Chat") + 1]).toBe("Escritório");
  });
});

/**
 * "Agenda" (09/11/2026) é dos lembretes do Guardi: no menu de quem não tem
 * Guardi ela abriria só para dizer "Você ainda não tem Guardi.". E entrar
 * no menu não pode empurrar o Escritório de perto do Chat.
 */
describe.each(["colaborador", "administrador"])("Agenda no menu do %s", (role) => {
  it("aparece só para quem tem Guardi, sem tirar o Escritório do lado do Chat", () => {
    papel.atual = role;
    guardi.tem = true;
    montar();
    const nomes = screen.getAllByRole("link").map((l) => l.textContent?.trim());
    expect(nomes.slice(nomes.indexOf("Chat"), nomes.indexOf("Chat") + 3)).toEqual(["Chat", "Escritório", "Agenda"]);
  });

  it("some para quem não tem Guardi", () => {
    papel.atual = role;
    montar();
    expect(screen.queryByRole("link", { name: /Agenda/ })).toBeNull();
  });
});

/**
 * Menu do dia a dia + "Mais" (PK-45, 08/12/2026). O que custaria: o trilho
 * voltar a ter 15 itens e o "Mais" deixar de acender quando a página aberta
 * está dentro dele — a pessoa perde onde está.
 */
import { paginaNoMais } from "@/components/AppSidebar";

describe.each(["colaborador", "administrador"])("trilho do %s", (role) => {
  it("tem o botão Mais e no máximo 7 links", () => {
    papel.atual = role;
    guardi.tem = true;
    montar();
    expect(screen.getByRole("button", { name: /Mais/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link").length).toBeLessThanOrEqual(7);
    expect(screen.queryByRole("link", { name: /War room|Automações|Arenas/ })).toBeNull();
  });
});

describe("paginaNoMais", () => {
  const mais = [{ items: [{ title: "Skills", url: "/skills", icon: () => null }, { title: "C", url: "/settings?tab=x", icon: () => null }] }];
  it("acende para página do Mais, inclusive com querystring na URL do item", () => {
    expect(paginaNoMais(mais, "/skills")).toBe(true);
    expect(paginaNoMais(mais, "/settings")).toBe(true);
    expect(paginaNoMais(mais, "/chat")).toBe(false);
  });
});

/**
 * Sistemas HS (PK-45, 4.2). O que custaria: link de outro sistema abrindo
 * como rota do SPA (404 do HS.OS) ou sem `noopener`.
 */
import { SUITE_HS } from "@/lib/suite-hs";

describe("Sistemas HS", () => {
  it("tem o botão no trilho dos dois papéis", () => {
    for (const r of ["colaborador", "administrador"]) {
      papel.atual = r;
      const { unmount } = montar();
      expect(screen.getByRole("button", { name: /Sistemas HS/ })).toBeInTheDocument();
      unmount();
    }
  });
  it("só domínios da HS, em https", () => {
    for (const s of SUITE_HS) expect(s.url).toMatch(/^https:\/\/[a-z]+\.healthsafetytech\.com$/);
  });
});
