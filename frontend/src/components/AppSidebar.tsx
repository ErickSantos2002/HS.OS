import { useEffect, useState } from "react";
import { NavLink } from "@/components/NavLink";
import { useBranding, useThemedLogo, useThemedMark } from "@/hooks/use-branding";
import { useTheme } from "next-themes";
import logoClaro from "@/assets/hs-os-logo.png";
import marcaClara from "@/assets/hs-mark.png";
import marcaEscura from "@/assets/hs-mark.png";
import { useAuthContext } from "@/contexts/auth-context";
import type { AppRole } from "@/hooks/use-auth";
import { APP_VERSION, formatBuildDate } from "@/lib/app-version";
import { VERSAO_ATUAL } from "@/data/changelog";
import { useNovidades } from "@/components/novidades/NovidadesProvider";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MessageSquare,
  BookOpen,
  Bot,
  Settings,
  Zap,
  Radio,
  BarChart2,
  MonitorPlay,
  Swords,
  Plug,
  Puzzle,
  User,
  LogOut,
  ChevronUp,
  Check,
  X as XIcon,
  ListChecks,
  Building2,
  CalendarClock,
  Inbox,
  MoreHorizontal,
  LayoutGrid,
  Network,
} from "lucide-react";
import { SUITE_HS } from "@/lib/suite-hs";
import { useLocation, useNavigate } from "react-router-dom";
import { useNotificationsContext } from "@/components/NotificationsProvider";
import { useUserStatus } from "@/hooks/use-user-status";
import { UserStatusBadge } from "@/components/UserStatusBadge";
import { USER_STATUS_PRESETS } from "@/lib/user-status";
import { ESCRITORIO_URL } from "@/lib/escritorio";
import { useTemGuardi } from "@/hooks/use-tem-guardi";

interface NavItem {
  title: string;
  url: string;
  icon: React.ElementType;
  /** Outro site: abre em aba nova por `<a>`, não navega pelo router. */
  external?: boolean;
}

interface NavGroup {
  label?: string;
  items: NavItem[];
}

/*
 * Menu do dia a dia + "Mais" (PK-45, item 4.1 do cartão 2880).
 *
 * Eram 7 itens para o colaborador e 15 para o admin, em três grupos — o que
 * se usa todo dia disputava espaço com War room e Automações. Agora o trilho
 * tem só o do dia, e o resto vai num "Mais" agrupado, que abre de lado. Se a
 * página aberta está dentro do "Mais", o botão fica aceso, para a pessoa não
 * perder onde está.
 */
interface Menu {
  dia: NavItem[];
  mais: NavGroup[];
}

const menuColaborador: Menu = {
  dia: [
    { title: "Chat", url: "/chat", icon: MessageSquare },
    // O escritório virtual (WorkAdventure) é da empresa inteira — por isso
    // está nos dois menus. Spec 2026-10-15-escritoriohs-b.
    { title: "Escritório", url: ESCRITORIO_URL, icon: Building2, external: true },
    { title: "Conhecimento", url: "/base-de-conhecimento", icon: BookOpen },
    { title: "Artefatos Vivos", url: "/artefatos", icon: Radio },
    // Para o colaborador esta página é o mapa da frota, em leitura: clicar
    // num agente abre o `AgentResumoPanel`, não o `AgentDetailPanel`.
    { title: "Super agentes", url: "/agents", icon: Bot },
  ],
  mais: [
    {
      items: [
        { title: "Organograma", url: "/organograma", icon: Network },
        { title: "Tasks", url: "/tasks", icon: ListChecks },
        { title: "Arenas", url: "/arenas", icon: Swords },
      ],
    },
  ],
};

const menuAdmin: Menu = {
  dia: [
    { title: "Chat", url: "/chat", icon: MessageSquare },
    { title: "Escritório", url: ESCRITORIO_URL, icon: Building2, external: true },
    // Fila do administrador: o que os agentes trouxeram (spec 2026-11-30).
    { title: "Pendências", url: "/pendencias", icon: Inbox },
    { title: "Super agentes", url: "/agents", icon: Bot },
    { title: "Conhecimento", url: "/base-de-conhecimento", icon: BookOpen },
    { title: "Artefatos Vivos", url: "/artefatos", icon: Radio },
  ],
  mais: [
    {
      label: "Agentes",
      items: [
        { title: "Skills", url: "/skills", icon: Puzzle },
        { title: "Conectores", url: "/settings?tab=integrations", icon: Plug },
        { title: "Analytics", url: "/analytics", icon: BarChart2 },
        { title: "Organograma", url: "/organograma", icon: Network },
      ],
    },
    {
      label: "Ferramentas",
      items: [
        { title: "Tasks", url: "/tasks", icon: ListChecks },
        { title: "Automações", url: "/automacoes", icon: Zap },
        { title: "Arenas", url: "/arenas", icon: Swords },
        // Abre em aba separada: a war room é uma tela cheia que fica espelhada
        // na TV, não uma seção que se navega dentro do app.
        { title: "War room", url: "/warroom", icon: MonitorPlay },
      ],
    },
    {
      label: "Sistema",
      items: [{ title: "Configurações", url: "/settings", icon: Settings }],
    },
  ],
};

/** A página aberta está dentro do "Mais"? (acende o botão) */
export function paginaNoMais(mais: NavGroup[], pathname: string): boolean {
  return mais.some((g) => g.items.some((it) => !it.external && pathname.startsWith(it.url.split("?")[0])));
}

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { branding } = useBranding();
  const themedLogo = useThemedLogo();
  const themedMark = useThemedMark();
  const { resolvedTheme } = useTheme();
  const [isLight, setIsLight] = useState(resolvedTheme === "light");

  useEffect(() => {
    const t = setTimeout(() => setIsLight(resolvedTheme === "light"), 1000);
    return () => clearTimeout(t);
  }, [resolvedTheme]);
  const { role, profile, user, signOut } = useAuthContext();
  const { unreadCount } = useNotificationsContext();
  const { status: userStatus, setUserStatus, clearUserStatus } = useUserStatus();

  const navigate = useNavigate();
  const { abrirNovidades } = useNovidades();

  const temGuardi = useTemGuardi();
  // "Agenda" é dos lembretes do Guardi: só aparece para quem tem um. Entra
  // depois de Chat e Escritório (o Escritório logo depois do Chat é trancado
  // por teste), no primeiro grupo dos dois menus.
  const menu = role === "administrador" ? menuAdmin : menuColaborador;
  const dia: NavItem[] = temGuardi
    ? [...menu.dia.slice(0, 2), { title: "Agenda", url: "/agenda", icon: CalendarClock }, ...menu.dia.slice(2)]
    : menu.dia;
  const { pathname } = useLocation();
  const maisAceso = paginaNoMais(menu.mais, pathname);

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  const displayName = profile?.full_name || user?.email || "";

  const renderNavItem = (item: NavItem) => {
    const isChatItem = item.url === "/chat";
    const showBadge = isChatItem && unreadCount > 0;
    // For querystring routes, NavLink "to" needs path only; matching uses pathname.
    const [path] = item.url.split("?");
    const classes = `flex items-center gap-3 ${collapsed ? "justify-center px-0" : "px-3"} py-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors duration-150 ${collapsed ? "" : "border-l-2 border-transparent"}`;

    if (item.external) {
      return (
        <SidebarMenuItem key={item.url}>
          <SidebarMenuButton asChild className={collapsed ? "!w-full !max-w-none mx-auto justify-center" : ""}>
            <a href={item.url} target="_blank" rel="noopener noreferrer" className={classes} title={collapsed ? item.title : undefined}>
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="text-sm flex-1">{item.title}</span>}
            </a>
          </SidebarMenuButton>
        </SidebarMenuItem>
      );
    }

    return (
      <SidebarMenuItem key={item.url}>
        <SidebarMenuButton asChild className={collapsed ? "!w-full !max-w-none mx-auto justify-center" : ""}>
          <NavLink
            to={item.url}
            end={path === "/"}
            className={classes}
            activeClassName={collapsed ? "bg-primary/10 text-primary font-semibold" : "bg-primary/10 text-primary !border-primary font-semibold"}
          >
            <span className="relative">
              <item.icon className="h-4 w-4 shrink-0" />
              {showBadge && collapsed && (
                <span className="absolute -top-1.5 -right-1.5 h-2.5 w-2.5 rounded-full bg-destructive" />
              )}
            </span>
            {!collapsed && (
              <>
                <span className="text-sm flex-1">{item.title}</span>
                {showBadge && (
                  <span className="min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold px-1">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon" className="border-r border-border">
      <SidebarHeader className={collapsed ? "p-2" : "p-4"}>
        <div className="flex items-center justify-center gap-2">
          {collapsed ? (
            <img
              src={themedMark || "/icons/icon-192.png"}
              alt={branding.companyName || "HS.OS"}
              className="h-9 w-9 object-contain shrink-0 rounded-md"
            />
          ) : themedLogo ? (
            <img
              src={themedLogo}
              alt={branding.companyName || "HS.OS"}
              className="h-[42px] w-auto object-contain shrink-0"
            />
          ) : isLight ? (
            <img
              src={logoClaro}
              alt={branding.companyName || "HS.OS"}
              className="h-9 w-auto object-contain shrink-0"
            />

          ) : (
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
              <Zap className="h-4 w-4 text-primary-foreground" />
            </div>
          )}
        </div>
      </SidebarHeader>


      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {dia.map(renderNavItem)}
              <SidebarMenuItem>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SidebarMenuButton
                      className={`${collapsed ? "!w-full !max-w-none mx-auto justify-center px-0" : "px-3 border-l-2 border-transparent"} flex items-center gap-3 py-2 rounded-lg ${maisAceso ? "bg-primary/10 text-primary font-semibold" : "text-muted-foreground"} hover:text-foreground hover:bg-secondary`}
                      title={collapsed ? "Mais" : undefined}
                    >
                      <MoreHorizontal className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="text-sm flex-1 text-left">Mais</span>}
                    </SidebarMenuButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="right" align="start" className="w-56">
                    {menu.mais.map((g, gi) => (
                      <div key={g.label ?? gi}>
                        {gi > 0 && <DropdownMenuSeparator />}
                        {g.label && <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground/70">{g.label}</DropdownMenuLabel>}
                        {g.items.map((it) => (
                          <DropdownMenuItem key={it.url} onClick={() => navigate(it.url)} className="gap-2">
                            <it.icon className="h-4 w-4" />
                            {it.title}
                          </DropdownMenuItem>
                        ))}
                      </div>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SidebarMenuButton
                      className={`${collapsed ? "!w-full !max-w-none mx-auto justify-center px-0" : "px-3 border-l-2 border-transparent"} flex items-center gap-3 py-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary`}
                      title={collapsed ? "Sistemas HS" : undefined}
                    >
                      <LayoutGrid className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="text-sm flex-1 text-left">Sistemas HS</span>}
                    </SidebarMenuButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="right" align="start" className="w-72">
                    <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
                      Outros sistemas — abrem em aba nova
                    </DropdownMenuLabel>
                    {SUITE_HS.map((sis) => (
                      <DropdownMenuItem key={sis.url} asChild>
                        <a href={sis.url} target="_blank" rel="noopener noreferrer" className="flex items-start gap-2 cursor-pointer">
                          <sis.icone className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
                          <span className="flex flex-col leading-tight">
                            <span className="text-sm">{sis.nome}</span>
                            <span className="text-[11px] text-muted-foreground">{sis.descricao}</span>
                          </span>
                        </a>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-4 space-y-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 w-full rounded-lg px-2 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
              <div className="relative h-7 w-7 shrink-0">
                <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center overflow-hidden ring-1 ring-primary/30">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt={displayName} className="h-full w-full object-cover" />
                  ) : (
                    <User className="h-3.5 w-3.5 text-primary" />
                  )}
                </div>
                <UserStatusBadge emoji={userStatus?.emoji ?? null} label={userStatus?.label} className="h-3.5 w-3.5" />
              </div>

              {!collapsed && (
                <>
                  <span className="truncate text-xs flex-1 text-left flex flex-col leading-tight">
                    <span className="truncate">{displayName}</span>
                    {userStatus && (
                      <span className="truncate text-[10px] text-muted-foreground">
                        {userStatus.emoji} {userStatus.label}
                      </span>
                    )}
                  </span>
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                </>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60">
            <div className="px-2 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground font-display">
              Status
            </div>
            <div className="max-h-60 overflow-y-auto px-1">
              {USER_STATUS_PRESETS.map((preset) => {
                const active = userStatus?.label === preset.label;
                return (
                  <button
                    key={preset.id}
                    onClick={() => void setUserStatus(preset)}
                    className={`w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors ${active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-secondary"}`}
                  >
                    <span className="text-base leading-none w-5 text-center" aria-hidden>
                      {preset.emoji}
                    </span>
                    <span className="flex-1 truncate text-left">{preset.label}</span>
                    {active && <Check className="h-3.5 w-3.5 text-primary" />}
                  </button>
                );
              })}
              {userStatus && (
                <button
                  onClick={() => void clearUserStatus()}
                  className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <XIcon className="h-3.5 w-3.5" />
                  <span>Limpar status</span>
                </button>
              )}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/settings?tab=profile")}>
              <User className="h-4 w-4 mr-2" />
              Meu Perfil
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
              <LogOut className="h-4 w-4 mr-2" />
              Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {!collapsed && (
          <div className="space-y-1.5">
            <div className="glass-card px-3 py-2 flex items-center gap-2">
              <div className="relative">
                <div className="h-2 w-2 rounded-full bg-success" />
                <div className="absolute inset-0 h-2 w-2 rounded-full bg-success animate-ping opacity-40" />
              </div>
              <span className="text-[10px] text-muted-foreground font-mono">Gateway Online</span>
            </div>
            {/* Versão clicável — abre o "O que há de novo?". A versão é a do
                changelog; o build (data + commit) fica no title. */}
            <button
              type="button"
              onClick={abrirNovidades}
              className="w-full px-3 py-1 flex items-center justify-between rounded-md text-[10px] text-muted-foreground/70 font-mono hover:text-foreground hover:bg-muted/40 transition-colors"
              title={`Ver novidades · build ${APP_VERSION} · ${formatBuildDate()}`}
            >
              <span>HS.OS</span>
              <span className="truncate">v{VERSAO_ATUAL}</span>
            </button>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
