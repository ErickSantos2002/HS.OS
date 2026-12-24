import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";

import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CascaDoApp } from "@/celular/CascaDoApp";
import EncaminharDialog from "@/components/chat/EncaminharDialog";
import LimparConversaDialog from "@/components/chat/LimparConversaDialog";
import { AuthProvider } from "@/components/AuthGuard";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ThemeProvider } from "@/components/theme-provider";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FileSystemProvider } from "@/contexts/FileSystemContext";
import { setQueryClientForSender } from "@/lib/chat-sender";
import { definirQueryClientDoRealtime } from "@/lib/realtime";
import { useVersionCheck } from "@/hooks/use-version-check";

import ChatPage from "./pages/ChatPage";
import AgentsPage from "./pages/AgentsPage";
import AgentDetailPage from "./pages/AgentDetailPage";
import TeamsPage from "./pages/TeamsPage";
import OrganogramaPage from "./pages/OrganogramaPage";

import SessionsPage from "./pages/SessionsPage";
import SettingsPage from "./pages/SettingsPage";
import SkillsPage from "./pages/SkillsPage";
import WarRoomPage from "./pages/WarRoomPage";
import LoginPage from "./pages/LoginPage";
import AuthCallbackPage from "./pages/AuthCallbackPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import ResultsPage from "./pages/ResultsPage";
import KnowledgeBasePage from "./pages/KnowledgeBasePage";
import AgendaPage from "./pages/AgendaPage";
import PendenciasPage from "./pages/PendenciasPage";
import { useIsMobile } from "@/hooks/use-mobile";
import WikiHtmlPreviewPage from "./pages/WikiHtmlPreviewPage";
import MonitoringPage from "./pages/MonitoringPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import PublicArtifactPage from "./pages/PublicArtifactPage";
import ArtifactsPage from "./pages/ArtifactsPage";
import PublicLiveArtifactPage from "./pages/PublicLiveArtifactPage";

// ProfilePage removed – merged into SettingsPage
// ChannelsPage merged into ChatPage
import NotFound from "./pages/NotFound";

// Fora do pacote inicial, para não pesar no primeiro acesso (trancado por estudio-peso.test.ts).
// O PWA ainda guarda o da lista em segundo plano; o do editor, não (globIgnores no vite.config.ts).
const EstudioPage = lazy(() => import("./pages/EstudioPage"));
const EditorDeVideoPage = lazy(() => import("./pages/EditorDeVideoPage"));

const queryClient = new QueryClient();
setQueryClientForSender(queryClient);
// O tempo real ressincroniza por aqui depois de uma reconexão: não há replay
// de evento perdido, então quem volta precisa refazer as buscas.
definirQueryClientDoRealtime(queryClient);

// Home: redirect everyone to /chat as the default entry point
function HomePage() {
  return <Navigate to="/chat" replace />;
}

const App = () => {
  useVersionCheck();
  return (
  <QueryClientProvider client={queryClient}>
    <ErrorBoundary>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AuthProvider>
              <FileSystemProvider>
              <Routes>
                {/* Public routes */}
                <Route path="/login" element={<LoginPage />} />
                {/* Volta do login com Microsoft — troca o ticket pelo token. */}
                <Route path="/auth/callback" element={<AuthCallbackPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/artifact/:id" element={<PublicArtifactPage />} />
                <Route path="/p/:slug" element={<PublicLiveArtifactPage />} />
                <Route path="/wiki-html-preview" element={<WikiHtmlPreviewPage />} />

                {/* War room — exige login como qualquer tela, mas sem
                    AppLayout: é uma tela cheia para espelhar na TV. */}
                {/* ⚠️ Sem `ProtectedRoute` de propósito: a TV não faz login e
                    seria redirecionada para /login antes de o token na URL ser
                    lido. Quem autoriza é `GET /warroom/feed` — a tela sozinha
                    não mostra dado nenhum. */}
                <Route path="/warroom" element={<WarRoomPage />} />

                {/* O wizard de /setup foi aposentado — ver src/_legado/setup/.
                    Ele era o onboarding do cliente da dn.ia (contratar VPS na
                    Hostinger com cupom, publicar no Lovable, rodar instalador);
                    nada disso se aplica aqui. Sem ele e sem o OnboardingGate,
                    o login cai direto no /chat. */}

                {/* Protected routes inside layout */}
                <Route
                  path="/*"
                  element={
                    <ProtectedRoute>
                        {/* No celular, `/` e `/chat` são o app próprio
                            (src/celular/, spec 2026-11-03); o resto, o AppLayout. */}
                        <CascaDoApp>
                        <Routes>
                          <Route path="/" element={<HomePage />} />
                          <Route path="/chat" element={<ChatPage />} />
                          {/* Tasks, Arenas e Automações aposentadas em 09/12/2026 (item 5.1
                              do cartão 2880, PK-46): telas sem uso (0 linhas desde sempre).
                              O endereço antigo cai no chat em vez do "não encontrado". */}
                          <Route path="/tasks" element={<Navigate to="/chat" replace />} />
                          <Route path="/arenas/*" element={<Navigate to="/chat" replace />} />
                          <Route path="/automacoes" element={<Navigate to="/chat" replace />} />
                          <Route
                            path="/agents"
                            element={
                              // O mapa da frota é visão do time — quem existe,
                              // quem lidera, quem fala com quem — e fica aberto.
                              // O que é administração mora em `/agents/:id` e no
                              // `AgentDetailPanel`, e esses são do administrador:
                              // ali estão custo, crons e os sete arquivos, que
                              // são o prompt de sistema do agente.
                              <ProtectedRoute allowedRoles={["administrador", "colaborador"]}>
                                <AgentsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/agents/:agentId"
                            element={
                              <ProtectedRoute allowedRoles={["administrador"]}>
                                <AgentDetailPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/organograma"
                            element={
                              <ProtectedRoute allowedRoles={["administrador", "colaborador"]}>
                                <OrganogramaPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/teams"
                            element={
                              <ProtectedRoute allowedRoles={["administrador", "colaborador"]}>
                                <TeamsPage />
                              </ProtectedRoute>
                            }
                          />
                          
                          <Route
                            path="/sessions"
                            element={
                              <ProtectedRoute allowedRoles={["administrador", "colaborador"]}>
                                <SessionsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/skills"
                            element={
                              <ProtectedRoute allowedRoles={["administrador", "colaborador"]}>
                                <SkillsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/settings"
                            element={
                              <ProtectedRoute>
                                <SettingsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/results"
                            element={
                              <ProtectedRoute>
                                <ResultsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/base-de-conhecimento"
                            element={
                              <ProtectedRoute>
                                <KnowledgeBasePage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/pendencias"
                            element={
                              <ProtectedRoute allowedRoles={["administrador"]}>
                                <PendenciasPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/agenda"
                            element={
                              <ProtectedRoute>
                                <AgendaPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/artefatos"
                            element={
                              <ProtectedRoute>
                                <ArtifactsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/artefatos/:id"
                            element={
                              <ProtectedRoute>
                                <ArtifactsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route path="/estudio/editar/:projeto" element={<Suspense fallback={null}><EditorDeVideoPage /></Suspense>} />
                          <Route path="/estudio/*" element={<Suspense fallback={null}><EstudioPage /></Suspense>} />
                          <Route path="/dnos" element={<Navigate to="/settings?tab=hsos" replace />} />

                          <Route
                            path="/monitoring"
                            element={
                              <ProtectedRoute allowedRoles={["administrador"]}>
                                <MonitoringPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/analytics"
                            element={
                              <ProtectedRoute allowedRoles={["administrador"]}>
                                <AnalyticsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route path="/documentation" element={<Navigate to="/settings?tab=documentation" replace />} />
                          <Route path="/manual" element={<Navigate to="/settings?tab=manual" replace />} />
                          <Route path="/mission-control" element={<Navigate to="/settings?tab=hsos" replace />} />
                          <Route path="/users" element={<Navigate to="/settings?tab=users" replace />} />
                          <Route path="/profile" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
                          <Route path="*" element={<NotFound />} />
                        </Routes>
                        </CascaDoApp>
                    </ProtectedRoute>
                  }
                />
              </Routes>
              {/* Seletor do "Encaminhar" — um só, para desktop e celular (spec 2026-11-27). */}
              <EncaminharDialog />
              <LimparConversaDialog />
              </FileSystemProvider>
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </QueryClientProvider>
  );
};

export default App;
